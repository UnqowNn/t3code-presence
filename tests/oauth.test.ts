import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authPath } from "../src/paths.js";
import {
  forgetServer,
  hasTokens,
  isReadOnlyGrant,
  LoginRequiredError,
  pinReadOnlyScope,
  serverKeyFor,
  StoredOAuthProvider,
} from "../src/t3/oauth.js";

describe("scope pinning", () => {
  it("replaces whatever scope the SDK chose with the read-only scope", () => {
    const url = new URL(
      "http://127.0.0.1:3773/oauth/mcp/authorize?response_type=code&scope=orchestration%3Aread+orchestration%3Aoperate&state=x",
    );
    const pinned = pinReadOnlyScope(url);
    expect(pinned.searchParams.get("scope")).toBe("orchestration:read");
    expect(pinned.searchParams.get("state")).toBe("x");
  });

  it("accepts only read-only grants", () => {
    expect(isReadOnlyGrant("orchestration:read")).toBe(true);
    expect(isReadOnlyGrant(undefined)).toBe(true);
    expect(isReadOnlyGrant("orchestration:read orchestration:operate")).toBe(false);
    expect(isReadOnlyGrant("orchestration:operate")).toBe(false);
  });
});

describe("StoredOAuthProvider", () => {
  let home: string;
  const previous = process.env.T3CODE_PRESENCE_HOME;

  beforeAll(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "t3presence-"));
    process.env.T3CODE_PRESENCE_HOME = home;
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.T3CODE_PRESENCE_HOME;
    else process.env.T3CODE_PRESENCE_HOME = previous;
  });

  it("requests only the read-only scope in its metadata", () => {
    const p = new StoredOAuthProvider("http://127.0.0.1:3773", { redirectUrl: "http://127.0.0.1:5000/callback" });
    expect(p.clientMetadata).toMatchObject({
      scope: "orchestration:read",
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      redirect_uris: ["http://127.0.0.1:5000/callback"],
    });
  });

  it("stores tokens per server and forgets them", () => {
    const key = serverKeyFor("http://127.0.0.1:3773/mcp");
    const p = new StoredOAuthProvider(key);
    p.saveCodeVerifier("verifier");
    p.saveTokens({ access_token: "abc", token_type: "Bearer" });
    expect(hasTokens(key)).toBe(true);
    expect(hasTokens("http://127.0.0.1:9999")).toBe(false);
    expect(p.tokens()?.access_token).toBe("abc");
    expect(() => p.codeVerifier()).toThrow(); // Cleared once tokens arrive.
    expect(fs.existsSync(authPath())).toBe(true);
    expect(forgetServer(key)).toBe(true);
    expect(hasTokens(key)).toBe(false);
  });

  it("refuses to start a browser sign-in from the background", async () => {
    const p = new StoredOAuthProvider("http://127.0.0.1:3773");
    await expect(p.redirectToAuthorization(new URL("http://127.0.0.1:3773/authorize"))).rejects.toBeInstanceOf(
      LoginRequiredError,
    );
  });

  it("pins the scope on the URL handed to the browser", async () => {
    let seen: URL | undefined;
    const p = new StoredOAuthProvider("http://127.0.0.1:3773", { onAuthorizationUrl: (u) => void (seen = u) });
    await p.redirectToAuthorization(new URL("http://127.0.0.1:3773/authorize?scope=a+b"));
    expect(seen?.searchParams.get("scope")).toBe("orchestration:read");
  });
});
