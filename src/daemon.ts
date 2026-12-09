import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { buildActivity } from "./activity.js";
import { assetBaseUrl, discordClientId, type Config } from "./config.js";
import { DiscordPresence } from "./discord.js";
import { errorMessage, log } from "./log.js";
import { acquireLock, releaseLock, runningPid } from "./lock.js";
import { T3Client } from "./t3/client.js";
import { collectState, ProjectNames } from "./t3/collect.js";
import { mcpUrlFor, resolveOrigin } from "./t3/discovery.js";
import { hasTokens, LoginRequiredError, serverKeyFor, StoredOAuthProvider } from "./t3/oauth.js";

const OFFLINE_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENOTFOUND", "UND_ERR_SOCKET"]);

/** Walks an error's cause chain looking for a refused/reset connection (T3 Code not running). */
export function isOffline(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 5; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && OFFLINE_CODES.has(code)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export function isAuthError(err: unknown): boolean {
  return err instanceof LoginRequiredError || err instanceof UnauthorizedError;
}

export async function runDaemon(config: Config): Promise<number> {
  const clientId = discordClientId(config);
  if (!clientId) {
    log.error("No Discord application id configured. Set `discordClientId` in the config (see README).");
    return 1;
  }
  if (!acquireLock()) {
    log.error(`Another instance is already running (pid ${runningPid()}).`);
    return 1;
  }

  const discord = new DiscordPresence(clientId);
  const projects = new ProjectNames();
  const idleTimeoutMs = config.idleTimeoutMinutes * 60_000;
  let t3: T3Client | undefined;
  let lastProblem: string | undefined;
  let stopping = false;
  let wake: (() => void) | undefined;

  const problem = (key: string, message: string) => {
    if (lastProblem !== key) log.warn(message);
    lastProblem = key;
  };

  const stop = () => {
    if (stopping) return;
    stopping = true;
    log.info("Stopping…");
    wake?.();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.on("SIGHUP", stop);

  async function tick(): Promise<number> {
    try {
      if (!t3) {
        const mcpUrl = mcpUrlFor(resolveOrigin(config));
        const serverKey = serverKeyFor(mcpUrl);
        if (!hasTokens(serverKey)) {
          problem("login", `Not signed in to T3 Code at ${serverKey}. Run \`t3code-presence login\`.`);
          discord.set(null);
          return 30_000;
        }
        const client = new T3Client(mcpUrl, new StoredOAuthProvider(serverKey));
        await client.connect();
        t3 = client;
        log.info(`Connected to T3 Code at ${serverKey}.`);
        lastProblem = undefined;
      }

      const state = await collectState(t3, { idleTimeoutMs });
      const projectName =
        config.showProject && state.kind !== "hidden" ? await projects.get(t3, state.projectId) : null;
      discord.set(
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
      return config.pollIntervalMs;
    } catch (err) {
      await t3?.close();
      t3 = undefined;
      if (isOffline(err)) {
        // T3 Code is closed: let go of Discord entirely and just watch for it to open again.
        await discord.pause();
        problem("offline", "T3 Code is closed; presence paused until it opens.");
        return 3_000;
      }
      discord.set(null);
      if (isAuthError(err)) {
        problem("auth", "T3 Code sign-in expired or was revoked. Run `t3code-presence login`.");
        return 30_000;
      }
      problem(`error:${errorMessage(err)}`, `T3 Code request failed: ${errorMessage(err)}`);
      return 10_000;
    }
  }

  log.info("t3code-presence started. Press Ctrl+C to stop.");
  try {
    while (!stopping) {
      const delay = await tick();
      if (stopping) break;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, delay);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      wake = undefined;
    }
  } finally {
    await discord.close();
    await t3?.close();
    releaseLock();
  }
  return 0;
}
