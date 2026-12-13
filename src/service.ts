import { spawn } from "node:child_process";
import { cliScriptPath } from "./autostart.js";
import { runningPid } from "./lock.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Arguments that start the presence detached, the same way autostart does at sign-in. */
export function backgroundArgs(script: string = cliScriptPath()): string[] {
  return [script, "start", "--background"];
}

/**
 * Starts the presence as a hidden, detached process that outlives this terminal.
 * Resolves with its pid once it holds the lock, or undefined if it did not come up.
 */
export async function startInBackground(timeoutMs = 5_000): Promise<number | undefined> {
  const existing = runningPid();
  if (existing) return existing;
  const child = spawn(process.execPath, backgroundArgs(), { detached: true, stdio: "ignore", windowsHide: true });
  child.on("error", () => undefined);
  child.unref();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(250);
    const pid = runningPid();
    if (pid) return pid;
    if (child.exitCode !== null) return undefined;
  }
  return runningPid();
}

/** Stops a running instance. Returns the pid that was stopped, if there was one. */
export async function stopRunning(timeoutMs = 5_000): Promise<number | undefined> {
  const pid = runningPid();
  if (!pid) return undefined;
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return undefined;
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && runningPid() === pid) await sleep(200);
  return pid;
}
