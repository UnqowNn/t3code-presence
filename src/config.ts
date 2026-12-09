import fs from "node:fs";
import { z } from "zod";
import { DEFAULT_ASSET_BASE_URL, DEFAULT_DISCORD_CLIENT_ID } from "./meta.js";
import { appDir, configPath } from "./paths.js";

const ButtonSchema = z.object({
  label: z.string().min(1).max(32),
  url: z.url({ protocol: /^https?$/ }),
});

export const ConfigSchema = z.object({
  /** Discord application id. Defaults to the bundled "T3 Code" application. */
  discordClientId: z
    .string()
    .regex(/^\d{17,21}$/, "must be a Discord application id (17-21 digits)")
    .optional(),
  /** T3 Code server origin, e.g. http://127.0.0.1:3773. Auto-detected when unset. */
  t3Url: z.url({ protocol: /^https?$/ }).optional(),
  /** Card language. */
  language: z.enum(["en", "tr"]).default("en"),
  /** Show the project name on the card. Off by default: only the model and status are shown. */
  showProject: z.boolean().default(false),
  /** Show the elapsed time of the current run. */
  showElapsed: z.boolean().default(true),
  /** Show how many other threads are running at the same time. */
  showParallelCount: z.boolean().default(true),
  /** Minutes to keep an "Idle" card after the last run. 0 hides the card as soon as work stops. */
  idleTimeoutMinutes: z.number().min(0).max(1440).default(10),
  /** How often T3 Code is polled, in milliseconds. */
  pollIntervalMs: z.number().int().min(2000).max(60_000).default(4000),
  /** Up to two link buttons on the card. */
  buttons: z.array(ButtonSchema).max(2).default([]),
  /** HTTPS folder holding the artwork (`anim/<key>.gif` and `<key>.png`) instead of Discord asset keys. */
  assetBaseUrl: z.union([z.url({ protocol: /^https$/ }), z.literal(false)]).optional(),
  /** Use the animated dot-matrix artwork (needs an asset URL). false uses the still images. */
  animated: z.boolean().default(true),
});

export type Config = z.infer<typeof ConfigSchema>;

export class ConfigError extends Error {
  override name = "ConfigError";
}

/** Reads the config file (if any), then applies environment overrides. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  let raw: unknown = {};
  const file = configPath();
  if (fs.existsSync(file)) {
    try {
      raw = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (err) {
      throw new ConfigError(`${file} is not valid JSON: ${(err as Error).message}`);
    }
  }
  return parseConfig(raw, env);
}

export function parseConfig(raw: unknown, env: NodeJS.ProcessEnv = {}): Config {
  const base = typeof raw === "object" && raw !== null ? { ...(raw as Record<string, unknown>) } : {};
  if (env.T3CODE_PRESENCE_CLIENT_ID) base.discordClientId = env.T3CODE_PRESENCE_CLIENT_ID;
  if (env.T3CODE_PRESENCE_T3_URL) base.t3Url = env.T3CODE_PRESENCE_T3_URL;
  if (env.T3CODE_PRESENCE_LANG) base.language = env.T3CODE_PRESENCE_LANG;

  const result = ConfigSchema.safeParse(base);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new ConfigError(`Invalid configuration:\n${issues}`);
  }
  return result.data;
}

export function discordClientId(config: Config): string | undefined {
  return config.discordClientId ?? (DEFAULT_DISCORD_CLIENT_ID || undefined);
}

/** HTTPS folder for the artwork, or undefined to use Discord asset keys (`assetBaseUrl: false`). */
export function assetBaseUrl(config: Config): string | undefined {
  if (config.assetBaseUrl === false) return undefined;
  return config.assetBaseUrl ?? DEFAULT_ASSET_BASE_URL;
}

/** Writes a starter config file without overwriting an existing one. Returns false if one exists. */
export function writeDefaultConfig(): boolean {
  const file = configPath();
  if (fs.existsSync(file)) return false;
  fs.mkdirSync(appDir(), { recursive: true });
  const starter = {
    language: "en",
    showProject: false,
    showElapsed: true,
    showParallelCount: true,
    idleTimeoutMinutes: 10,
    pollIntervalMs: 4000,
    buttons: [],
  };
  fs.writeFileSync(file, `${JSON.stringify(starter, null, 2)}\n`);
  return true;
}
