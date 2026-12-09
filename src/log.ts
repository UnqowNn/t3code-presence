import fs from "node:fs";
import { appDir, logPath } from "./paths.js";

type Level = "debug" | "info" | "warn" | "error";

const MAX_LOG_BYTES = 1_000_000;

const settings = { verbose: false, console: true, file: false };

export function configureLog(opts: { verbose?: boolean; console?: boolean; file?: boolean }): void {
  Object.assign(settings, opts);
}

function rotateIfNeeded(file: string): void {
  try {
    if (fs.statSync(file).size > MAX_LOG_BYTES) fs.renameSync(file, `${file}.1`);
  } catch {
    // No log file yet.
  }
}

function write(level: Level, message: string): void {
  if (level === "debug" && !settings.verbose) return;
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${message}`;
  if (settings.console) console.error(line);
  if (settings.file) {
    try {
      fs.mkdirSync(appDir(), { recursive: true });
      const file = logPath();
      rotateIfNeeded(file);
      fs.appendFileSync(file, `${line}\n`);
    } catch {
      // Logging must never take the presence down.
    }
  }
}

export const log = {
  debug: (m: string) => write("debug", m),
  info: (m: string) => write("info", m),
  warn: (m: string) => write("warn", m),
  error: (m: string) => write("error", m),
};

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}
