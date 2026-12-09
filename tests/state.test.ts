import { describe, expect, it } from "vitest";
import { phaseFromItem } from "../src/phase.js";
import { activeState, companionOf, idleState, phaseOf, pickFocus, type ThreadHeadLike, type ThreadSummaryLike } from "../src/state.js";

const thread = (over: Partial<ThreadSummaryLike>): ThreadSummaryLike => ({
  threadId: "t",
  status: "running",
  model: "claude-opus-5-5",
  providerInstanceId: "claudeAgent",
  relationshipToParent: null,
  updatedAt: "2026-12-09T18:00:00.000Z",
  ...over,
});

const head = (over: Partial<ThreadHeadLike["thread"]> = {}, items: ThreadHeadLike["items"] = []): ThreadHeadLike => ({
  thread: { status: "running", pendingRequestCount: 0, activeRunId: "r2", ...over },
  recentRuns: [
    { runId: "r2", status: "running", model: "gpt-6-luna", providerInstanceId: "codex", startedAt: "2026-12-09T18:00:00.000Z" },
    { runId: "r1", status: "completed", model: "claude-opus-5-5", startedAt: "2026-12-09T17:00:00.000Z" },
  ],
  items,
});

describe("phaseFromItem", () => {
  it.each([
    [{ type: "reasoning" }, "thinking"],
    [{ type: "assistant_message" }, "writing"],
    [{ type: "command_execution" }, "running_command"],
    [{ type: "file_change" }, "editing"],
    [{ type: "web_search" }, "browsing"],
    [{ type: "dynamic_tool", title: "Read C:\\secret\\file.ts" }, "reading"],
    [{ type: "dynamic_tool", title: "Searched foo in src" }, "searching"],
    [{ type: "dynamic_tool", title: "Edit src/app.ts" }, "editing"],
    [{ type: "dynamic_tool", title: null }, "using_tools"],
    [{ type: "something_new" }, "working"],
  ] as const)("%o → %s", (item, phase) => {
    expect(phaseFromItem(item)).toBe(phase);
  });

  it("defaults to working without items", () => {
    expect(phaseFromItem(undefined)).toBe("working");
  });
});

describe("pickFocus", () => {
  it("prefers a thread waiting on the user, then the most recent", () => {
    const threads = [
      thread({ threadId: "a", status: "running", updatedAt: "2026-12-09T18:05:00.000Z" }),
      thread({ threadId: "b", status: "waiting", updatedAt: "2026-12-09T18:00:00.000Z" }),
      thread({ threadId: "c", status: "running", updatedAt: "2026-12-09T18:09:00.000Z" }),
      thread({ threadId: "d", status: "completed" }),
    ];
    expect(pickFocus(threads)).toMatchObject({ focus: { threadId: "b" }, activeCount: 3 });
    expect(pickFocus(threads.filter((t) => t.threadId !== "b")).focus?.threadId).toBe("c");
  });

  it("ignores subagent threads", () => {
    const res = pickFocus([thread({ threadId: "s", relationshipToParent: "subagent" })]);
    expect(res).toEqual({ focus: undefined, activeCount: 0 });
  });
});

describe("phaseOf", () => {
  it("reports pending approvals first", () => {
    expect(phaseOf(head({ pendingRequestCount: 2 }, [{ type: "reasoning" }]))).toBe("waiting_approval");
  });
  it("maps queue and start-up statuses", () => {
    expect(phaseOf(head({ status: "queued" }))).toBe("queued");
    expect(phaseOf(head({ status: "starting" }))).toBe("starting");
    expect(phaseOf(head({ status: "waiting" }))).toBe("waiting_input");
  });
  it("uses the newest item while running", () => {
    expect(phaseOf(head({}, [{ type: "reasoning" }, { type: "command_execution" }]))).toBe("running_command");
  });
});

describe("activeState", () => {
  it("takes the model and start time from the active run", () => {
    const state = activeState(thread({ projectId: "p1" }), head(), 3);
    expect(state).toEqual({
      kind: "active",
      phase: "working",
      model: "gpt-6-luna",
      providerInstanceId: "codex",
      family: "openai",
      startedAt: Date.parse("2026-12-09T18:00:00.000Z"),
      othersActive: 2,
      companion: null,
      projectId: "p1",
    });
  });
});

describe("companionOf", () => {
  const focus = thread({ threadId: "main" });
  /** Long after every fixture's updatedAt, so only status decides. */
  const later = Date.parse("2026-12-10T00:00:00.000Z");

  it("prefers the focused thread's own running subagent", () => {
    const threads = [
      focus,
      thread({ threadId: "other", model: "gpt-6-luna", providerInstanceId: "codex" }),
      thread({ threadId: "kid", parentThreadId: "main", relationshipToParent: "subagent", model: "gemini-3-pro", providerInstanceId: "gemini" }),
    ];
    expect(companionOf(focus, threads, later)).toEqual({ kind: "subagent", family: "gemini" });
  });

  it("falls back to a parallel top-level thread", () => {
    const threads = [
      focus,
      thread({ threadId: "kid", parentThreadId: "main", relationshipToParent: "subagent", status: "completed" }),
      thread({ threadId: "foreign-kid", parentThreadId: "x", relationshipToParent: "subagent" }),
      thread({ threadId: "other", model: "gpt-6-luna", providerInstanceId: "codex" }),
    ];
    expect(companionOf(focus, threads, later)).toEqual({ kind: "parallel", family: "openai" });
  });

  it("treats an idle-looking subagent that just took a step as running", () => {
    const now = Date.parse("2026-12-09T18:00:10.000Z");
    const kid = (updatedAt: string) =>
      thread({ threadId: "kid", parentThreadId: "main", relationshipToParent: "subagent", status: "idle", updatedAt });
    expect(companionOf(focus, [focus, kid("2026-12-09T18:00:00.000Z")], now)).toEqual({ kind: "subagent", family: "claude" });
    expect(companionOf(focus, [focus, kid("2026-12-09T17:58:00.000Z")], now)).toBeNull();
  });

  it("reports delegating while a subagent works, unless waiting on the user", () => {
    const sub = { kind: "subagent", family: "claude" } as const;
    expect(activeState(focus, head(), 1, sub)).toMatchObject({ phase: "delegating" });
    expect(activeState(focus, head({ pendingRequestCount: 1 }), 1, sub)).toMatchObject({ phase: "waiting_approval" });
  });

  it("is null when the focused thread works alone", () => {
    expect(companionOf(focus, [focus, thread({ threadId: "done", status: "completed" })], later)).toBeNull();
  });
});

describe("idleState", () => {
  const now = Date.parse("2026-12-09T18:05:00.000Z");
  it("shows idle within the timeout", () => {
    expect(idleState(thread({ status: "completed" }), now, 10 * 60_000)).toMatchObject({ kind: "idle", family: "claude" });
  });
  it("hides after the timeout, without threads, or when disabled", () => {
    expect(idleState(thread({}), now, 60_000)).toEqual({ kind: "hidden" });
    expect(idleState(undefined, now, 60_000)).toEqual({ kind: "hidden" });
    expect(idleState(thread({}), now, 0)).toEqual({ kind: "hidden" });
  });
});
