import type { Phase } from "./i18n.js";
import { familyOf, type Family } from "./models.js";
import { phaseFromItem, type ActivityItemLike } from "./phase.js";

/** Thread statuses that mean work is in progress (from T3 Code's `t3_thread_list`). */
export const ACTIVE_STATUSES = ["preparing", "queued", "starting", "running", "waiting"] as const;

export interface ThreadSummaryLike {
  threadId: string;
  projectId?: string | null;
  status: string;
  model?: string | null;
  providerInstanceId?: string | null;
  relationshipToParent?: string | null;
  parentThreadId?: string | null;
  updatedAt: string;
}

export interface RunLike {
  runId: string;
  status?: string | null;
  model?: string | null;
  providerInstanceId?: string | null;
  startedAt?: string | null;
}

export interface ThreadHeadLike {
  thread: {
    status: string;
    pendingRequestCount?: number | null;
    activeRunId?: string | null;
    model?: string | null;
    providerInstanceId?: string | null;
  };
  recentRuns: RunLike[];
  items: ActivityItemLike[];
}

/** Another agent the focused thread is working alongside, drawn next to its mark. */
export interface Companion {
  /** "parallel": another top-level thread is running; "subagent": the focused thread's own child. */
  kind: "parallel" | "subagent";
  family: Family;
}

export type PresenceState =
  | {
      kind: "active";
      phase: Phase;
      model: string | null;
      providerInstanceId: string | null;
      family: Family;
      startedAt: number | null;
      /** Other top-level threads that are also working. */
      othersActive: number;
      companion: Companion | null;
      projectId: string | null;
    }
  | {
      kind: "idle";
      model: string | null;
      providerInstanceId: string | null;
      family: Family;
      idleSince: number;
      projectId: string | null;
    }
  | { kind: "hidden" };

const STATUS_PRIORITY: Record<string, number> = {
  waiting: 4,
  running: 3,
  starting: 2,
  preparing: 2,
  queued: 1,
};

function isActive(status: string): boolean {
  return (ACTIVE_STATUSES as readonly string[]).includes(status);
}

function time(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Top-level threads only: subagent threads belong to a parent that is already shown. */
export function topLevel<T extends ThreadSummaryLike>(threads: T[]): T[] {
  return threads.filter((t) => !t.relationshipToParent);
}

const byPriority = (a: ThreadSummaryLike, b: ThreadSummaryLike): number => {
  const p = (STATUS_PRIORITY[b.status] ?? 0) - (STATUS_PRIORITY[a.status] ?? 0);
  if (p !== 0) return p;
  return (time(b.updatedAt) ?? 0) - (time(a.updatedAt) ?? 0);
};

/**
 * Picks the thread the card should describe: one waiting on the user first (that is what
 * the user most needs to know), then the most recently active.
 */
export function pickFocus<T extends ThreadSummaryLike>(threads: T[]): { focus: T | undefined; activeCount: number } {
  const active = topLevel(threads).filter((t) => isActive(t.status));
  const sorted = [...active].sort(byPriority);
  return { focus: sorted[0], activeCount: active.length };
}

/**
 * A provider's built-in subagents (Claude's Agent tool, for example) are mirrored into T3 Code
 * without runs of their own, so their status stays "idle" even while they work. Each step they
 * take does bump `updatedAt`, so recent activity is what marks them as running.
 */
export const SUBAGENT_RECENT_MS = 30_000;

/**
 * Who the focused thread is "talking to": a running subagent of its own first, otherwise
 * the next most relevant top-level thread running in parallel.
 */
export function companionOf(focus: ThreadSummaryLike, threads: ThreadSummaryLike[], now = Date.now()): Companion | null {
  const others = threads.filter((t) => t.threadId !== focus.threadId);
  const child = others
    .filter((t) => t.parentThreadId === focus.threadId)
    .filter((t) => isActive(t.status) || now - (time(t.updatedAt) ?? 0) < SUBAGENT_RECENT_MS)
    .sort(byPriority)[0];
  if (child) return { kind: "subagent", family: familyOf(child.providerInstanceId, child.model) };
  const other = topLevel(others.filter((t) => isActive(t.status))).sort(byPriority)[0];
  if (other) return { kind: "parallel", family: familyOf(other.providerInstanceId, other.model) };
  return null;
}

export function phaseOf(head: ThreadHeadLike): Phase {
  const { status, pendingRequestCount } = head.thread;
  if ((pendingRequestCount ?? 0) > 0) return "waiting_approval";
  if (status === "waiting") return "waiting_input";
  if (status === "queued") return "queued";
  if (status === "preparing" || status === "starting") return "starting";
  return phaseFromItem(head.items[head.items.length - 1]);
}

export function activeState(
  focus: ThreadSummaryLike,
  head: ThreadHeadLike,
  activeCount: number,
  companion: Companion | null = null,
): PresenceState {
  const run =
    head.recentRuns.find((r) => r.runId === head.thread.activeRunId) ??
    head.recentRuns.find((r) => r.status === "running") ??
    head.recentRuns[0];
  const model = run?.model ?? head.thread.model ?? focus.model ?? null;
  const providerInstanceId = run?.providerInstanceId ?? head.thread.providerInstanceId ?? focus.providerInstanceId ?? null;
  const own = phaseOf(head);
  // While a subagent works, that is what the thread is doing, unless it is waiting on the user.
  const delegating = companion?.kind === "subagent" && own !== "waiting_approval" && own !== "waiting_input";
  return {
    kind: "active",
    phase: delegating ? "delegating" : own,
    model,
    providerInstanceId,
    family: familyOf(providerInstanceId, model),
    startedAt: time(run?.startedAt),
    othersActive: Math.max(0, activeCount - 1),
    companion,
    projectId: focus.projectId ?? null,
  };
}

/** After work stops, an "Idle" card is kept for `idleTimeoutMs`, then hidden. */
export function idleState(
  lastUsed: ThreadSummaryLike | undefined,
  now: number,
  idleTimeoutMs: number,
): PresenceState {
  if (!lastUsed || idleTimeoutMs <= 0) return { kind: "hidden" };
  const idleSince = time(lastUsed.updatedAt) ?? now;
  if (now - idleSince > idleTimeoutMs) return { kind: "hidden" };
  return {
    kind: "idle",
    model: lastUsed.model ?? null,
    providerInstanceId: lastUsed.providerInstanceId ?? null,
    family: familyOf(lastUsed.providerInstanceId, lastUsed.model),
    idleSince,
    projectId: lastUsed.projectId ?? null,
  };
}
