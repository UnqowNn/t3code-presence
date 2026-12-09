import type { SetActivity } from "@xhayper/discord-rpc";
import type { Phase } from "./i18n.js";
import { strings, type Lang } from "./i18n.js";
import { prettyModel, providerLabel, type Family } from "./models.js";
import type { Companion, PresenceState } from "./state.js";

export interface CardOptions {
  language: Lang;
  showElapsed: boolean;
  showParallelCount: boolean;
  /** Resolved project name, only passed when the user enabled `showProject`. */
  projectName?: string | null;
  buttons: Array<{ label: string; url: string }>;
  /**
   * When set, images are served from this HTTPS folder: `<base>/anim/<key>.gif` when `animated`,
   * else `<base>/<key>.png`. Without it, Discord asset keys (static uploads) are used.
   */
  assetBaseUrl?: string;
  animated?: boolean;
}

/** Card image keys. They match the files in assets/ and the Discord app's Art Assets. */
export const FAMILY_ASSET: Record<Family, string> = {
  claude: "claude",
  openai: "openai",
  gemini: "gemini",
  cursor: "cursor",
  opencode: "opencode",
  generic: "t3code",
};

export function phaseAsset(phase: Phase): string {
  switch (phase) {
    case "thinking":
      return "phase-thinking";
    case "editing":
      return "phase-editing";
    case "running_command":
      return "phase-command";
    case "waiting_approval":
    case "waiting_input":
      return "phase-waiting";
    case "idle":
      return "phase-idle";
    default:
      return "phase-working";
  }
}

/** Discord rejects details/state shorter than 2 or longer than 128 characters. */
export function fitText(text: string, max = 128): string {
  const t = text.replace(/\s+/g, " ").trim();
  const sized = t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
  return sized.length < 2 ? `${sized}  ` : sized;
}

/**
 * Large image key. Animated artwork has one loop per family and phase (`claude-thinking`), so the
 * model's mark itself moves the way the phase feels; static uploads only exist per family.
 */
/**
 * Which pair the card shows, if any. Waiting on the user outranks a companion; hiding the
 * parallel count hides the parallel pair too. Drives both the artwork and the "Parallel" tag.
 */
export function shownCompanion(
  phase: Phase,
  companion: Companion | null,
  opts: Pick<CardOptions, "showParallelCount">,
): Companion["kind"] | null {
  if (!companion || phase === "waiting_approval" || phase === "waiting_input") return null;
  if (companion.kind === "parallel" && opts.showParallelCount === false) return null;
  return companion.kind;
}

export function largeAsset(
  family: Family,
  phase: Phase,
  opts: Pick<CardOptions, "assetBaseUrl" | "animated" | "showParallelCount">,
  companion: Companion | null = null,
): string {
  const key = FAMILY_ASSET[family];
  if (!opts.assetBaseUrl || opts.animated === false) return key;
  // Two marks talking: parent and its subagent, or two threads running side by side.
  const pair = shownCompanion(phase, companion, opts);
  if (pair && companion) {
    const other = FAMILY_ASSET[companion.family];
    return pair === "subagent" ? `sub-${key}-${other}` : `duo-${[key, other].sort().join("-")}`;
  }
  return `${key}-${phaseAsset(phase).slice("phase-".length)}`;
}

function imageResolver(opts: CardOptions): (key: string) => string {
  const base = opts.assetBaseUrl?.replace(/\/+$/, "");
  if (!base) return (key) => key;
  return opts.animated === false ? (key) => `${base}/${key}.png` : (key) => `${base}/anim/${key}.gif`;
}

function joinParts(parts: Array<string | null | undefined | false>): string {
  return parts.filter((p): p is string => typeof p === "string" && p.length > 0).join(" · ");
}

/** Turns the computed presence state into a Discord activity, or null to clear the card. */
export function buildActivity(state: PresenceState, opts: CardOptions): SetActivity | null {
  if (state.kind === "hidden") return null;
  const t = strings(opts.language);
  const model = prettyModel(state.model);
  const provider = providerLabel(state.providerInstanceId);
  const project = opts.projectName ?? null;
  const buttons = opts.buttons.length > 0 ? opts.buttons.slice(0, 2) : undefined;
  const image = imageResolver(opts);

  if (state.kind === "idle") {
    return {
      type: 0,
      details: fitText(t.phase.idle),
      state: fitText(joinParts([t.lastUsed(model), project])),
      largeImageKey: image(largeAsset("generic", "idle", opts)),
      largeImageText: fitText(t.appIdle),
      smallImageKey: image(phaseAsset("idle")),
      smallImageText: fitText(t.phase.idle),
      buttons,
    };
  }

  const more = opts.showParallelCount && state.othersActive > 0 ? t.moreRunning(state.othersActive) : null;
  const parallel = shownCompanion(state.phase, state.companion, opts) === "parallel";
  return {
    type: 0,
    details: fitText(parallel ? `${t.phase[state.phase]} · ${t.parallel}` : t.phase[state.phase]),
    state: fitText(joinParts([model, project, more])),
    startTimestamp: opts.showElapsed && state.startedAt ? state.startedAt : undefined,
    largeImageKey: image(largeAsset(state.family, state.phase, opts, state.companion)),
    largeImageText: fitText(t.via(model, provider)),
    smallImageKey: image(phaseAsset(state.phase)),
    smallImageText: fitText(t.phase[state.phase]),
    buttons,
  };
}
