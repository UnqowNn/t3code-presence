import fs from "node:fs";
import path from "node:path";
import type { Config } from "../config.js";
import { DEFAULT_T3_ORIGIN } from "../meta.js";
import { t3Home } from "../paths.js";

/**
 * The desktop app records the address of its local server in
 * `<T3CODE_HOME>/userdata/server-runtime.json`. Only `origin` is read.
 */
export function runtimeOrigin(home: string = t3Home()): string | undefined {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home, "userdata", "server-runtime.json"), "utf8")) as {
      origin?: unknown;
    };
    if (typeof raw.origin !== "string") return undefined;
    const url = new URL(raw.origin);
    // Only ever talk to a server on this machine when auto-detecting.
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

/** Resolves the T3 Code origin: config → runtime file → default desktop port. */
export function resolveOrigin(config: Pick<Config, "t3Url">, home?: string): string {
  if (config.t3Url) return new URL(config.t3Url).origin;
  return runtimeOrigin(home) ?? DEFAULT_T3_ORIGIN;
}

export function mcpUrlFor(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/mcp`;
}
