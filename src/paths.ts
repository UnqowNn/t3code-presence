import os from "node:os";
import path from "node:path";

export function appDir(): string {
  const override = process.env.T3CODE_PRESENCE_HOME;
  return override && override.trim() !== "" ? override : path.join(os.homedir(), ".t3code-presence");
}

export const configPath = (): string => path.join(appDir(), "config.json");
export const authPath = (): string => path.join(appDir(), "auth.json");
export const logPath = (): string => path.join(appDir(), "presence.log");
export const lockPath = (): string => path.join(appDir(), "presence.pid");

/** T3 Code's data directory (same rule as the `t3` CLI: T3CODE_HOME, else ~/.t3). */
export function t3Home(): string {
  const override = process.env.T3CODE_HOME;
  return override && override.trim() !== "" ? override : path.join(os.homedir(), ".t3");
}
