import http from "node:http";
import type { AddressInfo } from "node:net";
import { discoverOAuthServerInfo, registerClient, UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { APP_NAME, T3_SCOPE, VERSION } from "../meta.js";
import { T3Client } from "./client.js";
import { forgetServer, isReadOnlyGrant, serverKeyFor, StoredOAuthProvider } from "./oauth.js";

const LOGIN_TIMEOUT_MS = 10 * 60_000;

function page(title: string, body: string, ok: boolean): string {
  const accent = ok ? "#22c55e" : "#ef4444";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>
:root{color-scheme:light dark;--bg:#0b0d12;--fg:#e8eaf0;--muted:#9aa3b2;--card:#141821}
@media (prefers-color-scheme:light){:root{--bg:#f6f7fb;--fg:#11131a;--muted:#5b6475;--card:#fff}}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
.card{background:var(--card);padding:32px 36px;border-radius:16px;max-width:420px;margin:16px;box-shadow:0 10px 40px #0003;border-top:4px solid ${accent}}
h1{font-size:20px;margin:0 0 8px}p{margin:0;color:var(--muted)}</style></head>
<body><div class="card"><h1>${title}</h1><p>${body}</p></div></body></html>`;
}

interface CallbackResult {
  code: string;
}

function waitForCallback(
  server: http.Server,
  expectedState: () => string | undefined,
  expectedIssuer: string,
): Promise<CallbackResult> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for approval in the browser.")), LOGIN_TIMEOUT_MS);
    server.on("request", (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname !== "/callback") {
        res.writeHead(404).end();
        return;
      }
      const send = (status: number, ok: boolean, title: string, body: string) => {
        res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        res.end(page(title, body, ok));
      };
      const error = url.searchParams.get("error");
      const state = url.searchParams.get("state");
      const code = url.searchParams.get("code");
      const iss = url.searchParams.get("iss");
      if (!state || state !== expectedState()) {
        send(400, false, "Sign-in failed", "The response did not match this sign-in attempt. Start again from the terminal.");
        return; // Keep waiting: this was not our redirect.
      }
      clearTimeout(timer);
      if (error) {
        send(400, false, "Access not granted", "T3 Code did not approve the connection. You can close this tab.");
        reject(new Error(`T3 Code denied the request (${error}).`));
        return;
      }
      if (iss && iss.replace(/\/+$/, "") !== expectedIssuer) {
        send(400, false, "Sign-in failed", "The response came from an unexpected server.");
        reject(new Error("Authorization response came from an unexpected issuer."));
        return;
      }
      if (!code) {
        send(400, false, "Sign-in failed", "No authorization code was returned.");
        reject(new Error("No authorization code was returned."));
        return;
      }
      send(200, true, "Connected to T3 Code", "Discord presence can now read your T3 Code status. You can close this tab.");
      resolve({ code });
    });
  });
}

export interface LoginOptions {
  openBrowser: (url: string) => void;
  print: (line: string) => void;
}

/**
 * Interactive sign-in: registers this app with T3 Code, opens the consent page,
 * receives the code on a one-shot loopback server and stores the tokens.
 */
export async function login(mcpUrl: string, opts: LoginOptions): Promise<void> {
  const serverKey = serverKeyFor(mcpUrl);
  const server = http.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  try {
    const { port } = server.address() as AddressInfo;
    const redirectUrl = `http://127.0.0.1:${port}/callback`;
    const provider = new StoredOAuthProvider(serverKey, {
      redirectUrl,
      onAuthorizationUrl: (url) => {
        opts.print("Approve the connection in your browser. If it did not open, visit:");
        opts.print(`  ${url.toString()}`);
        opts.print("");
        opts.print("If the page asks for a sign-in code: in T3 Code open Settings → Sharing & access");
        opts.print("(or run `t3 auth pairing create`), create a one-time code and paste it there.");
        opts.print("Treat that code like a password.");
        opts.openBrowser(url.toString());
      },
    });
    // Fresh registration each time: the loopback port changes between runs.
    provider.invalidateCredentials("all");

    // Register ourselves, asking only for the read-only scope. Left to itself the SDK would
    // register with every scope the server supports.
    const info = await discoverOAuthServerInfo(mcpUrl);
    const registration = await registerClient(info.authorizationServerUrl, {
      metadata: info.authorizationServerMetadata,
      clientMetadata: provider.clientMetadata,
      scope: T3_SCOPE,
    });
    provider.saveClientInformation(registration);

    const callback = waitForCallback(server, () => provider.expectedState, serverKey);
    callback.catch(() => undefined); // Observed below; avoid an unhandled rejection meanwhile.

    const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), { authProvider: provider });
    const client = new Client({ name: APP_NAME, version: VERSION }, { capabilities: {} });
    try {
      await client.connect(transport);
      await client.close();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) throw err;
      const { code } = await callback;
      await transport.finishAuth(code);
    }

    const granted = new StoredOAuthProvider(serverKey).tokens();
    if (!granted?.access_token) throw new Error("T3 Code did not return an access token.");
    if (!isReadOnlyGrant(granted.scope)) {
      forgetServer(serverKey);
      throw new Error(`T3 Code granted more than read-only access (${granted.scope}); the token was discarded.`);
    }

    // Prove the stored credentials work with a real read.
    const t3 = new T3Client(mcpUrl, new StoredOAuthProvider(serverKey));
    await t3.connect();
    try {
      await t3.listThreads({ limit: 1 });
    } finally {
      await t3.close();
    }
  } finally {
    server.close();
  }
}
