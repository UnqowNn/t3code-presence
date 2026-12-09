import { activeState, ACTIVE_STATUSES, companionOf, idleState, pickFocus, topLevel, type PresenceState } from "../state.js";
import type { T3Client } from "./client.js";

export interface CollectOptions {
  idleTimeoutMs: number;
  now?: number;
}

/** One poll: works out what the card should say right now. Two or three local MCP calls. */
export async function collectState(t3: T3Client, opts: CollectOptions): Promise<PresenceState> {
  const now = opts.now ?? Date.now();
  // Subagent threads are included only to see which thread is talking to one; they are never
  // the focus and never counted as parallel work.
  const active = await t3.listThreads({ statuses: ACTIVE_STATUSES, limit: 40, includeSubagents: true });
  const { focus, activeCount } = pickFocus(active);
  if (focus) {
    // Built-in subagents report "idle" while working, so also look at the most recently updated.
    const recent = await t3.listThreads({ limit: 10, includeSubagents: true });
    const known = new Set(active.map((t) => t.threadId));
    const threads = [...active, ...recent.filter((t) => !known.has(t.threadId))];
    const head = await t3.readThreadHead(focus.threadId);
    return activeState(focus, head, activeCount, companionOf(focus, threads, now));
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
