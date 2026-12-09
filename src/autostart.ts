import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LABEL = "dev.t3code-presence";

/** Absolute path of the CLI entry (dist/cli.js), which sits next to this module. */
export function cliScriptPath(): string {
  // import.meta.url is this file (autostart.js), not the CLI: resolve the sibling.
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "cli.js");
}

/** npx installs into a throwaway cache; autostart must point at a stable install. */
export function isEphemeralInstall(script: string = cliScriptPath()): boolean {
  return /[\\/]_npx[\\/]/.test(script);
}

function windowsStartupFile(): string {
  const appData = process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming");
  return path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "t3code-presence.vbs");
}

function macPlist(): string {
  return path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
}

function linuxDesktopFile(): string {
  const base = process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config");
  return path.join(base, "autostart", "t3code-presence.desktop");
}

export function autostartFile(): string {
  if (process.platform === "win32") return windowsStartupFile();
  if (process.platform === "darwin") return macPlist();
  return linuxDesktopFile();
}

const vbsQuote = (s: string) => `""${s.replace(/"/g, '""')}""`;
const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function autostartContents(node: string, script: string, platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32") {
    // Runs hidden (window style 0) at sign-in; logs go to ~/.t3code-presence/presence.log.
    return [
      "' Created by t3code-presence. Remove with: t3code-presence autostart off",
      'Set shell = CreateObject("WScript.Shell")',
      `shell.Run "${vbsQuote(node)} ${vbsQuote(script)} start --background", 0, False`,
      "",
    ].join("\r\n");
  }
  if (platform === "darwin") {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array>
    <string>${xmlEscape(node)}</string><string>${xmlEscape(script)}</string><string>start</string><string>--background</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
</dict></plist>
`;
  }
  const q = (s: string) => `"${s.replace(/(["\\`$])/g, "\\$1")}"`;
  return `[Desktop Entry]
Type=Application
Name=T3 Code Discord Presence
Exec=${q(node)} ${q(script)} start --background
X-GNOME-Autostart-enabled=true
NoDisplay=true
`;
}

export function enableAutostart(): string {
  const file = autostartFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, autostartContents(process.execPath, cliScriptPath()));
  if (process.platform === "darwin") {
    try {
      execFileSync("launchctl", ["load", "-w", file], { stdio: "ignore" });
    } catch {
      // Loaded at next sign-in anyway.
    }
  }
  return file;
}

export function disableAutostart(): boolean {
  const file = autostartFile();
  if (!fs.existsSync(file)) return false;
  if (process.platform === "darwin") {
    try {
      execFileSync("launchctl", ["unload", "-w", file], { stdio: "ignore" });
    } catch {
      // Not loaded.
    }
  }
  fs.rmSync(file);
  return true;
}

export function autostartEnabled(): boolean {
  return fs.existsSync(autostartFile());
}
