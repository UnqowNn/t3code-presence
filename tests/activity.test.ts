import type { Phase } from "../src/i18n.js";
import { describe, expect, it } from "vitest";
import { buildActivity, fitText, type CardOptions } from "../src/activity.js";
import type { PresenceState } from "../src/state.js";

const opts: CardOptions = { language: "en", showElapsed: true, showParallelCount: true, buttons: [] };

const active: PresenceState = {
  kind: "active",
  phase: "thinking",
  model: "claude-opus-5-5",
  providerInstanceId: "claudeAgent",
  family: "claude",
  startedAt: 1_765_300_000_000,
  othersActive: 2,
  companion: null,
  projectId: "p1",
};

describe("buildActivity", () => {
  it("shows phase, model and parallel work", () => {
    expect(buildActivity(active, opts)).toEqual({
      type: 0,
      details: "Thinking",
      state: "Claude Opus 5.5 · +2 more running",
      startTimestamp: 1_765_300_000_000,
      largeImageKey: "claude",
      largeImageText: "Claude Opus 5.5 via Claude Code",
      smallImageKey: "phase-thinking",
      smallImageText: "Thinking",
      buttons: undefined,
    });
  });

  it("keeps the project private unless a name is passed in", () => {
    expect(buildActivity(active, opts)?.state).not.toContain("p1");
    expect(buildActivity(active, { ...opts, projectName: "randevux" })?.state).toBe(
      "Claude Opus 5.5 · randevux · +2 more running",
    );
  });

  it("respects the elapsed and parallel toggles", () => {
    const a = buildActivity(active, { ...opts, showElapsed: false, showParallelCount: false });
    expect(a?.startTimestamp).toBeUndefined();
    expect(a?.state).toBe("Claude Opus 5.5");
  });

  it("translates to Turkish", () => {
    const a = buildActivity({ ...active, phase: "waiting_approval" }, { ...opts, language: "tr" });
    expect(a?.details).toBe("Onay bekliyor");
    expect(a?.state).toBe("Claude Opus 5.5 · +2 paralel görev");
    expect(a?.smallImageKey).toBe("phase-waiting");
  });

  it("uses animated artwork when an asset base is set", () => {
    const a = buildActivity(active, { ...opts, assetBaseUrl: "https://example.com/assets/" });
    expect(a?.largeImageKey).toBe("https://example.com/assets/anim/claude-thinking.gif");
    expect(a?.smallImageKey).toBe("https://example.com/assets/anim/phase-thinking.gif");
  });

  it("moves the large mark with the phase", () => {
    const base = { ...opts, assetBaseUrl: "https://example.com/assets" };
    const key = (phase: Phase) => buildActivity({ ...active, phase }, base)?.largeImageKey;
    expect(key("editing")).toBe("https://example.com/assets/anim/claude-editing.gif");
    expect(key("running_command")).toBe("https://example.com/assets/anim/claude-command.gif");
    expect(key("waiting_input")).toBe("https://example.com/assets/anim/claude-waiting.gif");
    expect(key("reading")).toBe("https://example.com/assets/anim/claude-working.gif");
    const idle = buildActivity(
      { kind: "idle", model: "gpt-6-luna", providerInstanceId: "codex", family: "openai", idleSince: 0, projectId: null },
      base,
    );
    expect(idle?.largeImageKey).toBe("https://example.com/assets/anim/t3code-idle.gif");
  });

  it("shows two marks talking when there is a companion", () => {
    const base = { ...opts, assetBaseUrl: "https://example.com/assets" };
    const key = (s: PresenceState, o: CardOptions = base) => buildActivity(s, o)?.largeImageKey;
    const sub = { ...active, companion: { kind: "subagent", family: "gemini" } } as const;
    const duo = { ...active, companion: { kind: "parallel", family: "openai" } } as const;
    expect(key(sub)).toBe("https://example.com/assets/anim/sub-claude-gemini.gif");
    // Pairs are unordered: the file name sorts the two families.
    expect(key(duo)).toBe("https://example.com/assets/anim/duo-claude-openai.gif");
    expect(buildActivity(duo, base)?.details).toBe("Thinking · Parallel");
    expect(buildActivity(duo, { ...base, language: "tr" })?.details).toBe("Düşünüyor · Paralel");
    expect(buildActivity({ ...duo, phase: "waiting_approval" }, base)?.details).toBe("Waiting for approval");
    expect(buildActivity(sub, base)?.details).toBe("Thinking");
    expect(key({ ...duo, family: "openai", companion: { kind: "parallel", family: "claude" } })).toBe(
      "https://example.com/assets/anim/duo-claude-openai.gif",
    );
    // Waiting on the user wins; hiding the parallel count hides the parallel pair too.
    expect(key({ ...sub, phase: "waiting_approval" })).toBe("https://example.com/assets/anim/claude-waiting.gif");
    expect(key(duo, { ...base, showParallelCount: false })).toBe("https://example.com/assets/anim/claude-thinking.gif");
    // Static artwork has no pairs.
    expect(key(sub, { ...base, animated: false })).toBe("https://example.com/assets/claude.png");
  });

  it("falls back to stills when animation is off", () => {
    const a = buildActivity(active, { ...opts, assetBaseUrl: "https://example.com/assets", animated: false });
    expect(a?.largeImageKey).toBe("https://example.com/assets/claude.png");
  });

  it("renders the idle card and clears when hidden", () => {
    const idle = buildActivity(
      { kind: "idle", model: "gpt-6-luna", providerInstanceId: "codex", family: "openai", idleSince: 0, projectId: null },
      opts,
    );
    expect(idle).toMatchObject({ details: "Idle", state: "Last used GPT-6 Luna", largeImageKey: "t3code" });
    expect(idle?.startTimestamp).toBeUndefined();
    expect(buildActivity({ kind: "hidden" }, opts)).toBeNull();
  });

  it("passes up to two buttons", () => {
    const buttons = [
      { label: "One", url: "https://a.example" },
      { label: "Two", url: "https://b.example" },
      { label: "Three", url: "https://c.example" },
    ];
    expect(buildActivity(active, { ...opts, buttons })?.buttons).toHaveLength(2);
  });
});

describe("fitText", () => {
  it("enforces Discord's 2-128 character bounds", () => {
    expect(fitText("x".repeat(200))).toHaveLength(128);
    expect(fitText("x").length).toBeGreaterThanOrEqual(2);
    expect(fitText("  a   b  ")).toBe("a b");
  });
});
