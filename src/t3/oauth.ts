import crypto from "node:crypto";
import fs from "node:fs";
import type { OAuthClientProvider, OAuthDiscoveryState } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { APP_TITLE, REPO_URL, T3_SCOPE } from "../meta.js";
import { appDir, authPath } from "../paths.js";

/** Thrown when a background process would need the user to sign in again. */
export class LoginRequiredError extends Error {
  override name = "LoginRequiredError";
  constructor() {
    super("Sign-in to T3 Code is required. Run `t3code-presence login`.");
  }
}

interface ServerRecord {
  clientInformation?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
  tokensSavedAt?: number;
  codeVerifier?: string;
  discoveryState?: OAuthDiscoveryState;
}

interface Store {
  version: 1;
  servers: Record<string, ServerRecord>;
}

function readStore(): Store {
  try {
    const data = JSON.parse(fs.readFileSync(authPath(), "utf8")) as Store;
    if (data && data.version === 1 && typeof data.servers === "object") return data;
  } catch {
    // Missing or unreadable: start empty.
  }
  return { version: 1, servers: {} };
}

function writeStore(store: Store): void {
  fs.mkdirSync(appDir(), { recursive: true, mode: 0o700 });
  const file = authPath();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // Not supported on every filesystem (e.g. Windows ACLs); the file lives in the user's profile.
  }
}

function update(serverKey: string, fn: (record: ServerRecord) => void): void {
  const store = readStore();
  const record = store.servers[serverKey] ?? {};
  fn(record);
  store.servers[serverKey] = record;
  writeStore(store);
}

/** Tokens are stored per T3 Code server origin. */
export function serverKeyFor(mcpUrl: string): string {
  return new URL(mcpUrl).origin;
}

export function hasTokens(serverKey: string): boolean {
  return Boolean(readStore().servers[serverKey]?.tokens?.access_token);
}

export function forgetServer(serverKey: string): boolean {
  const store = readStore();
  if (!store.servers[serverKey]) return false;
  delete store.servers[serverKey];
  writeStore(store);
  return true;
}

/**
 * The MCP SDK picks the scope from the server's `scopes_supported` before the client's own
 * (SEP-835), which would ask T3 Code for write access. Every consent URL goes through this
 * to pin the request to the read-only scope.
 */
export function pinReadOnlyScope(authorizationUrl: URL): URL {
  const url = new URL(authorizationUrl);
  url.searchParams.set("scope", T3_SCOPE);
  return url;
}

/** True when a granted scope string contains nothing beyond the read-only scope. */
export function isReadOnlyGrant(scope: string | undefined): boolean {
  if (scope === undefined || scope.trim() === "") return true; // Server granted what was requested.
  return scope
    .split(/\s+/)
    .filter(Boolean)
    .every((s) => s === T3_SCOPE);
}

export interface ProviderOptions {
  /** Loopback redirect used during `login`. */
  redirectUrl?: string;
  /** Called with the consent URL during `login`. Without it, a sign-in request throws LoginRequiredError. */
  onAuthorizationUrl?: (url: URL) => void | Promise<void>;
}

/**
 * OAuth client for T3 Code's MCP endpoint: dynamic client registration + PKCE,
 * public client (no secret), read-only scope, credentials kept in ~/.t3code-presence/auth.json.
 */
export class StoredOAuthProvider implements OAuthClientProvider {
  private lastState: string | undefined;

  constructor(
    private readonly serverKey: string,
    private readonly opts: ProviderOptions = {},
  ) {}

  get redirectUrl(): string {
    return this.opts.redirectUrl ?? "http://127.0.0.1/callback";
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: APP_TITLE,
      client_uri: REPO_URL,
      redirect_uris: [this.redirectUrl],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: T3_SCOPE,
    };
  }

  state(): string {
    this.lastState = crypto.randomBytes(24).toString("base64url");
    return this.lastState;
  }

  /** The `state` sent with the most recent authorization request. */
  get expectedState(): string | undefined {
    return this.lastState;
  }

  private record(): ServerRecord {
    return readStore().servers[this.serverKey] ?? {};
  }

  clientInformation(): OAuthClientInformationMixed | undefined {
    return this.record().clientInformation;
  }

  saveClientInformation(info: OAuthClientInformationMixed): void {
    update(this.serverKey, (r) => {
      r.clientInformation = info;
    });
  }

  tokens(): OAuthTokens | undefined {
    return this.record().tokens;
  }

  saveTokens(tokens: OAuthTokens): void {
    update(this.serverKey, (r) => {
      r.tokens = tokens;
      r.tokensSavedAt = Date.now();
      delete r.codeVerifier;
    });
  }

  async redirectToAuthorization(url: URL): Promise<void> {
    if (!this.opts.onAuthorizationUrl) throw new LoginRequiredError();
    await this.opts.onAuthorizationUrl(pinReadOnlyScope(url));
  }

  saveCodeVerifier(codeVerifier: string): void {
    update(this.serverKey, (r) => {
      r.codeVerifier = codeVerifier;
    });
  }

  codeVerifier(): string {
    const verifier = this.record().codeVerifier;
    if (!verifier) throw new Error("No PKCE code verifier saved; start `t3code-presence login` again.");
    return verifier;
  }

  invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery"): void {
    update(this.serverKey, (r) => {
      if (scope === "all" || scope === "client") delete r.clientInformation;
      if (scope === "all" || scope === "tokens") {
        delete r.tokens;
        delete r.tokensSavedAt;
      }
      if (scope === "all" || scope === "verifier") delete r.codeVerifier;
      if (scope === "all" || scope === "discovery") delete r.discoveryState;
    });
  }

  saveDiscoveryState(state: OAuthDiscoveryState): void {
    update(this.serverKey, (r) => {
      r.discoveryState = state;
    });
  }

  discoveryState(): OAuthDiscoveryState | undefined {
    return this.record().discoveryState;
  }
}
