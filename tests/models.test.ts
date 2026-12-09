import { describe, expect, it } from "vitest";
import { familyOf, prettyModel, providerLabel } from "../src/models.js";

describe("prettyModel", () => {
  it.each([
    ["claude-opus-5-5", "Claude Opus 5.5"],
    ["claude-haiku-5-5", "Claude Haiku 5.5"],
    ["claude-3-5-sonnet-20241022", "Claude 3.5 Sonnet"],
    ["claude-sonnet-4-5[1m]", "Claude Sonnet 4.5"],
    ["gpt-6-luna", "GPT-6 Luna"],
    ["gpt-5.1-codex", "GPT-5.1 Codex"],
    ["gpt-4o", "GPT-4o"],
    ["gemini-2.5-pro", "Gemini 2.5 Pro"],
    ["gemini-4-hydrogen", "Gemini 4 Hydrogen"],
    ["o3", "o3"],
    ["o4-mini", "o4 mini"],
    ["anthropic/claude-opus-5-5", "Claude Opus 5.5"],
  ])("%s → %s", (slug, expected) => {
    expect(prettyModel(slug)).toBe(expected);
  });

  it("handles missing models", () => {
    expect(prettyModel(null)).toBe("Unknown model");
    expect(prettyModel("")).toBe("Unknown model");
  });
});

describe("familyOf", () => {
  it("prefers the model id", () => {
    expect(familyOf("codex", "claude-opus-5-5")).toBe("claude");
    expect(familyOf("claudeAgent", "gpt-6-luna")).toBe("openai");
    expect(familyOf(null, "gemini-4-hydrogen")).toBe("gemini");
  });

  it("falls back to the provider instance", () => {
    expect(familyOf("antigravity", "some-new-model")).toBe("gemini");
    expect(familyOf("codex-work", null)).toBe("openai");
    expect(familyOf("cursor", "auto")).toBe("cursor");
    expect(familyOf("opencode", "qwen3")).toBe("opencode");
    expect(familyOf("mystery", "mystery-1")).toBe("generic");
  });
});

describe("providerLabel", () => {
  it("names known harnesses", () => {
    expect(providerLabel("claudeAgent")).toBe("Claude Code");
    expect(providerLabel("codex")).toBe("Codex");
    expect(providerLabel("antigravity")).toBe("Antigravity");
    expect(providerLabel(null)).toBe("T3 Code");
    expect(providerLabel("custom")).toBe("Custom");
  });
});
