import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { autostartContents, cliScriptPath, isEphemeralInstall } from "../src/autostart.js";
import { assetBaseUrl, ConfigError, parseConfig } from "../src/config.js";
import { isOffline } from "../src/daemon.js";
import { mcpUrlFor, resolveOrigin, runtimeOrigin } from "../src/t3/discovery.js";

describe("parseConfig", () => {
  it("applies privacy-first defaults", () => {
    expect(parseConfig({})).toMatchObject({
      language: "en",
      showProject: false,
      showElapsed: true,
      idleTimeoutMinutes: 10,
      pollIntervalMs: 4000,
      buttons: [],
    });
  });

  it("lets the environment override the file", () => {
    const c = parseConfig({ language: "en" }, { T3CODE_PRESENCE_LANG: "tr", T3CODE_PRESENCE_CLIENT_ID: "123456789012345678" });
    expect(c.language).toBe("tr");
    expect(c.discordClientId).toBe("123456789012345678");
  });

  it("lets assetBaseUrl be switched off", () => {
    expect(assetBaseUrl(parseConfig({ assetBaseUrl: false }))).toBeUndefined();
    expect(assetBaseUrl(parseConfig({ assetBaseUrl: "https://cdn.example/a" }))).toBe("https://cdn.example/a");
    expect(() => parseConfig({ assetBaseUrl: "http://insecure.example" })).toThrow(ConfigError);
  });

  it("rejects bad values with a readable message", () => {
    expect(() => parseConfig({ pollIntervalMs: 10 })).toThrow(ConfigError);
    expect(() => parseConfig({ discordClientId: "abc" })).toThrow(/discordClientId/);
    expect(() => parseConfig({ buttons: [{ label: "x", url: "javascript:alert(1)" }] })).toThrow(ConfigError);
  });
});

describe("discovery", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "t3home-"));
  fs.mkdirSync(path.join(home, "userdata"));
  const runtime = path.join(home, "userdata", "server-runtime.json");

  it("reads the local server origin from the runtime file", () => {
    fs.writeFileSync(runtime, JSON.stringify({ origin: "http://127.0.0.1:4000", port: 4000 }));
    expect(runtimeOrigin(home)).toBe("http://127.0.0.1:4000");
    expect(resolveOrigin({}, home)).toBe("http://127.0.0.1:4000");
  });

  it("never auto-connects to a non-local origin", () => {
    fs.writeFileSync(runtime, JSON.stringify({ origin: "https://evil.example" }));
    expect(runtimeOrigin(home)).toBeUndefined();
    expect(resolveOrigin({}, home)).toBe("http://127.0.0.1:3773");
  });

  it("prefers an explicit URL", () => {
    expect(resolveOrigin({ t3Url: "https://t3.my-host.ts.net/" }, home)).toBe("https://t3.my-host.ts.net");
    expect(mcpUrlFor("http://127.0.0.1:3773")).toBe("http://127.0.0.1:3773/mcp");
  });
});

describe("autostart", () => {
  it("launches the CLI entry, not the autostart module itself", () => {
    expect(path.basename(cliScriptPath())).toBe("cli.js");
  });

  it("quotes paths with spaces for the Windows startup script", () => {
    const vbs = autostartContents("C:\\Program Files\\nodejs\\node.exe", "C:\\Users\\Me\\app\\cli.js", "win32");
    expect(vbs).toContain('shell.Run """C:\\Program Files\\nodejs\\node.exe"" ""C:\\Users\\Me\\app\\cli.js"" start --background", 0, False');
  });

  it("escapes the macOS plist", () => {
    expect(autostartContents("/usr/bin/node", "/a&b/cli.js", "darwin")).toContain("<string>/a&amp;b/cli.js</string>");
  });

  it("detects npx cache installs", () => {
    expect(isEphemeralInstall("C:\\Users\\Me\\AppData\\Local\\npm-cache\\_npx\\abc\\cli.js")).toBe(true);
    expect(isEphemeralInstall("/usr/lib/node_modules/t3code-presence/dist/cli.js")).toBe(false);
  });
});

describe("isOffline", () => {
  it("finds connection errors in the cause chain", () => {
    const err = new TypeError("fetch failed", { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) });
    expect(isOffline(err)).toBe(true);
    expect(isOffline(new Error("boom"))).toBe(false);
  });
});
