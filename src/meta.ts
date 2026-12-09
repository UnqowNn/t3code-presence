import { createRequire } from "node:module";

export const APP_NAME = "t3code-presence";
export const APP_TITLE = "T3 Code Discord Presence";

/** package.json sits one level above both src/ and dist/. */
export const VERSION: string = (() => {
  try {
    return (createRequire(import.meta.url)("../package.json") as { version: string }).version;
  } catch {
    return "0.0.0-dev";
  }
})();

/** Public repository, used for the OAuth client_uri and the docs links. */
export const REPO_URL = "https://github.com/UnqowNn/t3code-presence";

/**
 * Discord application that owns the activity card ("Playing T3 Code").
 * Users can override it with `discordClientId` in the config or T3CODE_PRESENCE_CLIENT_ID.
 */
export const DEFAULT_DISCORD_CLIENT_ID = "1281469923566293143";

/**
 * Where the card artwork is served from (this repository's assets/ folder through jsDelivr).
 * Discord loads `anim/<key>.gif` from here and animates it. `assetBaseUrl: false` in the config
 * switches to asset keys uploaded to the Discord application instead.
 *
 * Pinned to the commit that last changed the artwork, not `@main`: Discord and jsDelivr cache
 * images by URL, so a new commit means a new URL and nobody sees a stale picture. After
 * re-rendering the assets, commit them, then point ASSET_REV at that commit.
 */
const ASSET_REV = "29bb97e";
export const DEFAULT_ASSET_BASE_URL: string | undefined = `https://cdn.jsdelivr.net/gh/UnqowNn/t3code-presence@${ASSET_REV}/assets`;

/** The only OAuth scope requested from T3 Code. Read-only: it cannot start, message or stop threads. */
export const T3_SCOPE = "orchestration:read";

export const DEFAULT_T3_ORIGIN = "http://127.0.0.1:3773";
