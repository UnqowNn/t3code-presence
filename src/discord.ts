import { Client, type SetActivity } from "@xhayper/discord-rpc";
import { errorMessage, log } from "./log.js";

/** Discord allows 5 activity updates per 20 s; stay well under it. */
const MIN_UPDATE_INTERVAL_MS = 4_500;
const MAX_RETRY_MS = 60_000;

/** A Discord that is restarting or updating can accept the socket and then never answer. */
const CALL_TIMEOUT_MS = 10_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Rejects if `p` has not settled in `ms`, so one silent call cannot freeze every later update. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Keeps one Discord RPC connection alive and pushes only changed activities, throttled.
 * Discord not running is normal: it retries quietly with backoff.
 */
export class DiscordPresence {
  private client: Client | undefined;
  private ready = false;
  private desired: SetActivity | null = null;
  private lastSentKey: string | undefined;
  private lastSentAt = 0;
  private retryAt = 0;
  private retryDelay = 2_000;
  private flushing = false;
  private dirty = false;
  private announcedWaiting = false;
  private closed = false;

  constructor(private readonly clientId: string) {}

  get isConnected(): boolean {
    return this.ready;
  }

  /** Sets what the card should show; null clears it. Safe to call on every poll. */
  set(activity: SetActivity | null): void {
    this.desired = activity;
    void this.flush();
  }

  private async connect(): Promise<boolean> {
    if (this.ready) return true;
    if (Date.now() < this.retryAt) return false;
    const client = new Client({ clientId: this.clientId, transport: { type: "ipc" } });
    client.on("disconnected", () => {
      if (this.client !== client) return;
      log.info("Discord disconnected; will reconnect.");
      this.reset();
    });
    try {
      await withTimeout(client.login(), CALL_TIMEOUT_MS, "Discord login");
      this.client = client;
      this.ready = true;
      this.lastSentKey = undefined;
      this.retryDelay = 2_000;
      this.announcedWaiting = false;
      log.info("Connected to Discord.");
      return true;
    } catch (err) {
      void client.destroy().catch(() => undefined);
      if (!this.announcedWaiting) {
        log.info(`Discord is not reachable yet (${errorMessage(err)}); retrying in the background.`);
        this.announcedWaiting = true;
      }
      this.retryAt = Date.now() + this.retryDelay;
      this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_MS);
      return false;
    }
  }

  private reset(): void {
    const client = this.client;
    this.client = undefined;
    this.ready = false;
    this.lastSentKey = undefined;
    void client?.destroy().catch(() => undefined);
  }

  private async flush(): Promise<void> {
    if (this.flushing) {
      this.dirty = true;
      return;
    }
    this.flushing = true;
    try {
      do {
        this.dirty = false;
        if (this.closed) return;
        // Nothing to show and not connected: no reason to open a connection just to clear it.
        if (this.desired === null && !this.ready) return;
        if (!(await this.connect())) return;
        if (JSON.stringify(this.desired) === this.lastSentKey) return;

        const wait = MIN_UPDATE_INTERVAL_MS - (Date.now() - this.lastSentAt);
        if (wait > 0) await sleep(wait);
        if (this.closed || !this.client?.user) return;

        const activity = this.desired;
        const key = JSON.stringify(activity);
        if (key === this.lastSentKey) continue;
        if (activity) await withTimeout(this.client.user.setActivity(activity), CALL_TIMEOUT_MS, "setActivity");
        else await withTimeout(this.client.user.clearActivity(), CALL_TIMEOUT_MS, "clearActivity");
        this.lastSentKey = key;
        this.lastSentAt = Date.now();
        log.debug(activity ? `Card: ${activity.details} | ${activity.state}` : "Card cleared.");
      } while (this.dirty);
    } catch (err) {
      log.warn(`Discord update failed: ${errorMessage(err)}`);
      this.reset();
    } finally {
      this.flushing = false;
    }
  }

  /**
   * Clears the card and drops the Discord connection, but stays usable: the next `set()` with an
   * activity connects again. Used while T3 Code is closed, so nothing of this app shows in Discord.
   */
  async pause(): Promise<void> {
    this.desired = null;
    const client = this.client;
    if (!client) return;
    if (this.ready) await client.user?.clearActivity().catch(() => undefined);
    if (this.client === client) this.reset();
  }

  async close(): Promise<void> {
    this.closed = true;
    const client = this.client;
    if (client && this.ready) {
      await client.user?.clearActivity().catch(() => undefined);
    }
    this.reset();
  }
}
