export type Family = "claude" | "openai" | "gemini" | "cursor" | "opencode" | "generic";

/** Exact display names for slugs the generic formatter gets wrong. */
const MODEL_OVERRIDES: Record<string, string> = {
  "gpt-4o": "GPT-4o",
  "gpt-4o-mini": "GPT-4o mini",
  "codex-mini-latest": "Codex Mini",
};

const UPPERCASE_TOKENS = new Set(["gpt", "ai", "xl", "rl"]);

/** Strips decorations T3 Code and providers append to model ids (dates, context tags, "latest"). */
function cleanSlug(slug: string): string {
  return slug
    .trim()
    .toLowerCase()
    .replace(/\[[^\]]*\]$/, "") // claude-opus-5-5[1m]
    .replace(/^[a-z0-9.-]+\//, "") // provider/model
    .replace(/-(\d{8}|\d{4}-\d{2}-\d{2})$/, "") // -20250219 / -2025-02-19
    .replace(/-latest$/, "");
}

/**
 * Turns a model slug into a readable name:
 * claude-opus-5-5 → Claude Opus 5.5, gpt-6-luna → GPT-6 Luna, gemini-2.5-pro → Gemini 2.5 Pro.
 */
export function prettyModel(slug: string | null | undefined): string {
  if (!slug || slug.trim() === "") return "Unknown model";
  const clean = cleanSlug(slug);
  const override = MODEL_OVERRIDES[clean];
  if (override) return override;
  if (/^o\d/.test(clean)) return clean.replace(/-/g, " "); // o3, o4-mini

  const tokens = clean.split(/[-_\s]+/).filter(Boolean);
  const words: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (/^\d+(\.\d+)*$/.test(token)) {
      // Join runs of bare numbers into a version: 5-5 → 5.5, 3-5 → 3.5.
      let version = token;
      while (i + 1 < tokens.length && /^\d+$/.test(tokens[i + 1]!) && tokens[i + 1]!.length <= 2) {
        version += `.${tokens[++i]}`;
      }
      const prev = words[words.length - 1];
      if (prev === "GPT") words[words.length - 1] = `GPT-${version}`;
      else words.push(version);
      continue;
    }
    if (UPPERCASE_TOKENS.has(token)) words.push(token.toUpperCase());
    else words.push(token.charAt(0).toUpperCase() + token.slice(1));
  }
  return words.join(" ") || slug;
}

/** Which brand a thread belongs to, from the model id first and the provider instance second. */
export function familyOf(providerInstanceId: string | null | undefined, model: string | null | undefined): Family {
  const m = (model ?? "").toLowerCase();
  if (m.startsWith("claude")) return "claude";
  if (/^(gpt|o\d|codex|chatgpt)/.test(m)) return "openai";
  if (m.startsWith("gemini") || m.startsWith("gemma")) return "gemini";

  const p = (providerInstanceId ?? "").toLowerCase();
  if (p.startsWith("claude")) return "claude";
  if (p.startsWith("codex") || p.startsWith("openai")) return "openai";
  if (p.startsWith("antigravity") || p.startsWith("gemini")) return "gemini";
  if (p.startsWith("cursor")) return "cursor";
  if (p.startsWith("opencode")) return "opencode";
  return "generic";
}

const PROVIDER_LABELS: Array<[RegExp, string]> = [
  [/^claude/i, "Claude Code"],
  [/^codex/i, "Codex"],
  [/^antigravity/i, "Antigravity"],
  [/^gemini/i, "Gemini CLI"],
  [/^cursor/i, "Cursor"],
  [/^opencode/i, "OpenCode"],
];

/** Human name of the agent harness T3 Code drives ("Claude Code", "Codex", "Antigravity"…). */
export function providerLabel(providerInstanceId: string | null | undefined): string {
  const id = providerInstanceId ?? "";
  for (const [pattern, label] of PROVIDER_LABELS) if (pattern.test(id)) return label;
  if (id === "") return "T3 Code";
  return id.charAt(0).toUpperCase() + id.slice(1);
}
