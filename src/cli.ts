#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import type { SetActivity } from "@xhayper/discord-rpc";
import { buildActivity } from "./activity.js";
import { autostartEnabled, autostartFile, disableAutostart, enableAutostart, isEphemeralInstall } from "./autostart.js";
import { openBrowser } from "./browser.js";
import { assetBaseUrl, ConfigError, discordClientId, loadConfig, writeDefaultConfig, type Config } from "./config.js";
import { isOffline, runDaemon } from "./daemon.js";
import { runningPid } from "./lock.js";
import { configureLog, errorMessage } from "./log.js";
import { APP_NAME, APP_TITLE, T3_SCOPE, VERSION } from "./meta.js";
import { appDir, configPath, logPath } from "./paths.js";
import { startInBackground, stopRunning } from "./service.js";
import { T3Client } from "./t3/client.js";
import { collectState, ProjectNames } from "./t3/collect.js";
import { mcpUrlFor, resolveOrigin } from "./t3/discovery.js";
import { login } from "./t3/login.js";
import { forgetServer, hasTokens, serverKeyFor, StoredOAuthProvider } from "./t3/oauth.js";

const HELP = `${APP_NAME} ${VERSION}
Discord Rich Presence for T3 Code.

Usage:
  ${APP_NAME} setup              One-step install: sign in, start now and at every sign-in
  ${APP_NAME} login              Connect to T3 Code (opens your browser once; read-only access)
  ${APP_NAME} start              Run the presence (Ctrl+C to stop)
  ${APP_NAME} stop               Stop the running presence
  ${APP_NAME} status             Show connection status and a preview of the card
  ${APP_NAME} autostart on|off   Start automatically when you sign in to your computer
  ${APP_NAME} config [init]      Show the config, or create a starter config file
  ${APP_NAME} logout             Forget the stored T3 Code sign-in
  ${APP_NAME} uninstall          Stop it, remove autostart and delete its data

Options:
  --verbose      More detailed logs
  -h, --help     Show this help
  -v, --version  Show the version
`;

const out = (line = "") => process.stdout.write(`${line}\n`);

function previewCard(activity: SetActivity | null): void {
  if (!activity) {
    out("  (no card: nothing is running and the idle card has timed out)");
    return;
  }
  const elapsed = activity.startTimestamp
    ? `${Math.max(0, Math.round((Date.now() - Number(activity.startTimestamp)) / 1000))}s elapsed`
    : null;
  const lines = [
    "Playing T3 Code",
    activity.details ?? "",
    activity.state ?? "",
    elapsed,
    `large image: ${activity.largeImageKey}  "${activity.largeImageText}"`,
    `small image: ${activity.smallImageKey}  "${activity.smallImageText}"`,
    ...(activity.buttons ?? []).map((b) => `[ ${b.label} ]`),
  ].filter((l): l is string => Boolean(l));
  const width = Math.max(...lines.map((l) => l.length));
  out(`  ┌${"─".repeat(width + 2)}┐`);
  for (const l of lines) out(`  │ ${l.padEnd(width)} │`);
  out(`  └${"─".repeat(width + 2)}┘`);
}

async function cmdLogin(config: Config): Promise<number> {
  const mcpUrl = mcpUrlFor(resolveOrigin(config));
  out(`Connecting to T3 Code at ${serverKeyFor(mcpUrl)} (scope: ${T3_SCOPE}, read-only)…`);
  await login(mcpUrl, { openBrowser, print: out });
  out("✔ Connected. This app can only read thread status; it cannot start, message or stop threads.");
  out(`  Revoke it any time in T3 Code → Settings → Sharing & access.`);
  out("");
  out(`Next: \`${APP_NAME} setup\` to start it now and at every sign-in.`);
  return 0;
}

async function cmdStatus(config: Config): Promise<number> {
  const origin = resolveOrigin(config);
  const mcpUrl = mcpUrlFor(origin);
  const signedIn = hasTokens(serverKeyFor(mcpUrl));
  const pid = runningPid();
  out(`${APP_NAME} ${VERSION}`);
  out(`  T3 Code server : ${origin}`);
  out(`  Signed in      : ${signedIn ? "yes" : `no (run \`${APP_NAME} setup\`)`}`);
  out(`  Discord app id : ${discordClientId(config) ?? "not set (see README)"}`);
  out(`  Presence       : ${pid ? `running (pid ${pid})` : "not running"}`);
  out(`  Autostart      : ${autostartEnabled() ? "on" : "off"}`);
  out(`  Config         : ${configPath()}`);
  out(`  Log            : ${logPath()}`);
  if (!signedIn) return 0;

  const t3 = new T3Client(mcpUrl, new StoredOAuthProvider(serverKeyFor(mcpUrl)));
  try {
    await t3.connect();
    const state = await collectState(t3, { idleTimeoutMs: config.idleTimeoutMinutes * 60_000 });
    const projectName =
      config.showProject && state.kind !== "hidden" ? await new ProjectNames().get(t3, state.projectId) : null;
    out("");
    out("Card preview:");
    previewCard(
      buildActivity(state, {
        language: config.language,
        showElapsed: config.showElapsed,
        showParallelCount: config.showParallelCount,
        projectName,
        buttons: config.buttons,
        assetBaseUrl: assetBaseUrl(config),
        animated: config.animated,
      }),
    );
  } catch (err) {
    out("");
    out(`Could not read T3 Code: ${errorMessage(err)}`);
    return 1;
  } finally {
    await t3.close();
  }
  return 0;
}

function cmdAutostart(arg: string | undefined): number {
  if (arg === "on") {
    if (isEphemeralInstall()) {
      out(`This copy runs from the npx cache, which can be deleted at any time.`);
      out(`Install it first: npm install -g ${APP_NAME}, then run \`${APP_NAME} autostart on\`.`);
      return 1;
    }
    const file = enableAutostart();
    out(`✔ Autostart on. It will start hidden when you sign in (${file}).`);
    return 0;
  }
  if (arg === "off") {
    out(disableAutostart() ? "✔ Autostart off." : "Autostart was not enabled.");
    return 0;
  }
  out(`Autostart is ${autostartEnabled() ? "on" : "off"} (${autostartFile()}).`);
  out(`Use \`${APP_NAME} autostart on\` or \`${APP_NAME} autostart off\`.`);
  return 0;
}

function cmdConfig(config: Config, arg: string | undefined): number {
  if (arg === "init") {
    out(writeDefaultConfig() ? `✔ Created ${configPath()}` : `${configPath()} already exists.`);
    return 0;
  }
  out(`# ${configPath()}`);
  out(JSON.stringify(config, null, 2));
  return 0;
}

function cmdLogout(config: Config): number {
  const key = serverKeyFor(mcpUrlFor(resolveOrigin(config)));
  out(forgetServer(key) ? `✔ Forgot the sign-in for ${key}.` : `No stored sign-in for ${key}.`);
  out("  To revoke it on the T3 Code side too: Settings → Sharing & access.");
  return 0;
}

async function cmdSetup(config: Config): Promise<number> {
  out(`${APP_TITLE} ${VERSION}: setup`);
  out("");

  // `npx t3code-presence setup` runs from a throwaway cache: install for real, then hand over.
  if (isEphemeralInstall()) {
    out(`[1/4] Installing ${APP_NAME} globally (npm install -g)…`);
    const win = process.platform === "win32";
    const install = spawnSync(win ? "npm.cmd" : "npm", ["install", "-g", `${APP_NAME}@${VERSION}`], {
      stdio: "inherit",
      shell: win,
    });
    if (install.status !== 0) {
      out(`Could not install globally. Run \`npm install -g ${APP_NAME}\` yourself, then \`${APP_NAME} setup\`.`);
      return 1;
    }
    const handover = spawnSync(win ? `${APP_NAME}.cmd` : APP_NAME, ["setup"], { stdio: "inherit", shell: win });
    return handover.status ?? 1;
  }
  out("[1/4] Installed ✔");

  const mcpUrl = mcpUrlFor(resolveOrigin(config));
  if (hasTokens(serverKeyFor(mcpUrl))) {
    out("[2/4] Already connected to T3 Code ✔");
  } else {
    out("[2/4] Connecting to T3 Code (read-only). Your browser will open…");
    try {
      await login(mcpUrl, { openBrowser, print: (l) => out(`      ${l}`) });
      out("      Connected ✔");
    } catch (err) {
      out("");
      out(
        isOffline(err)
          ? "T3 Code is not running. Open the T3 Code app, then run setup again."
          : `Sign-in failed: ${errorMessage(err)}`,
      );
      out(`Run \`${APP_NAME} setup\` again when you are ready; finished steps are skipped.`);
      return 1;
    }
  }

  const file = enableAutostart();
  out(`[3/4] Starts by itself when you sign in to your computer ✔`);
  out(`      (${file})`);

  // Restart so a running copy picks up a new version or config.
  await stopRunning();
  const pid = await startInBackground();
  if (!pid) {
    out(`[4/4] Could not start it in the background. Try \`${APP_NAME} start --verbose\` to see why.`);
    return 1;
  }
  out(`[4/4] Running in the background ✔ (pid ${pid})`);
  out("");
  out("All set. Open Discord and start a thread in T3 Code: the card shows up on your profile.");
  out("No card? In Discord: Settings → Activity Privacy → turn on \"Share your detected activities\".");
  out(`Check it any time with \`${APP_NAME} status\`. Remove it with \`${APP_NAME} uninstall\`.`);
  return 0;
}

async function cmdStop(): Promise<number> {
  const pid = await stopRunning();
  out(pid ? `✔ Stopped (pid ${pid}).` : "It is not running.");
  return 0;
}

async function cmdUninstall(config: Config): Promise<number> {
  const pid = await stopRunning();
  if (pid) out(`✔ Stopped (pid ${pid}).`);
  if (disableAutostart()) out("✔ Autostart removed.");
  forgetServer(serverKeyFor(mcpUrlFor(resolveOrigin(config))));
  fs.rmSync(appDir(), { recursive: true, force: true });
  out(`✔ Deleted ${appDir()} (sign-in, config, log).`);
  out("");
  out("Last steps:");
  out(`  npm uninstall -g ${APP_NAME}`);
  out("  T3 Code → Settings → Sharing & access: revoke the t3code-presence grant");
  return 0;
}

export async function main(argv: string[]): Promise<number> {
  const flags = new Set(argv.filter((a) => a.startsWith("-")));
  const [command, arg] = argv.filter((a) => !a.startsWith("-"));

  if (flags.has("-v") || flags.has("--version")) {
    out(VERSION);
    return 0;
  }
  if (!command || command === "help" || flags.has("-h") || flags.has("--help")) {
    out(HELP);
    return 0;
  }

  const background = flags.has("--background");
  configureLog({ verbose: flags.has("--verbose"), console: !background, file: command === "start" });

  let config: Config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(err.message);
      return 1;
    }
    throw err;
  }

  switch (command) {
    case "setup":
      return cmdSetup(config);
    case "login":
      return cmdLogin(config);
    case "start":
      return runDaemon(config);
    case "stop":
      return cmdStop();
    case "status":
      return cmdStatus(config);
    case "autostart":
      return cmdAutostart(arg);
    case "config":
      return cmdConfig(config, arg);
    case "logout":
      return cmdLogout(config);
    case "uninstall":
      return cmdUninstall(config);
    default:
      console.error(`Unknown command: ${command}\n`);
      out(HELP);
      return 1;
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(`Error: ${errorMessage(err)}`);
    process.exitCode = 1;
  },
);
