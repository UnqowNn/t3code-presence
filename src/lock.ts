import fs from "node:fs";
import { appDir, lockPath } from "./paths.js";

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Returns the pid of a running instance, if any. */
export function runningPid(): number | undefined {
  try {
    const pid = Number.parseInt(fs.readFileSync(lockPath(), "utf8").trim(), 10);
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid && isAlive(pid)) return pid;
  } catch {
    // No lock file.
  }
  return undefined;
}

/** Single-instance lock. Returns false when another instance is running. */
export function acquireLock(): boolean {
  if (runningPid() !== undefined) return false;
  fs.mkdirSync(appDir(), { recursive: true });
  fs.writeFileSync(lockPath(), String(process.pid));
  return true;
}

export function releaseLock(): void {
  try {
    if (fs.readFileSync(lockPath(), "utf8").trim() === String(process.pid)) fs.rmSync(lockPath());
  } catch {
    // Already gone.
  }
}
