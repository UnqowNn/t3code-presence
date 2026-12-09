import { activeState, ACTIVE_STATUSES, idleState, pickFocus, topLevel, type PresenceState } from "../state.js";
import type { T3Client } from "./client.js";

export interface CollectOptions {
  idleTimeoutMs: number;
  now?: number;
}

/** One poll: works out what the card should say right now. Two or three local MCP calls. */
export async function collectState(t3: T3Client, opts: CollectOptions): Promise<PresenceState> {
  const now = opts.now ?? Date.now();
  const active = await t3.listThreads({ statuses: ACTIVE_STATUSES, limit: 25 });
  const { focus, activeCount } = pickFocus(active);
  if (focus) {
    const head = await t3.readThreadHead(focus.threadId);
    return activeState(focus, head, activeCount);
  }
  if (opts.idleTimeoutMs <= 0) return { kind: "hidden" };
  const recent = topLevel(await t3.listThreads({ limit: 5 }));
  return idleState(recent[0], now, opts.idleTimeoutMs);
}

/** Caches project names for a minute; only used when `showProject` is on. */
export class ProjectNames {
  private names = new Map<string, string>();
  private fetchedAt = 0;

  async get(t3: T3Client, projectId: string | null): Promise<string | null> {
    if (!projectId) return null;
    if (Date.now() - this.fetchedAt > 60_000 || !this.names.has(projectId)) {
      this.names = await t3.listProjects();
      this.fetchedAt = Date.now();
    }
    return this.names.get(projectId) ?? null;
  }
}
