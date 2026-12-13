# Changelog

## 0.2.0

**One-command install.** No more cloning and building.

- Windows: `irm https://raw.githubusercontent.com/UnqowNn/t3code-presence/main/install/install.ps1 | iex` (installs Node.js too if it is missing)
- macOS / Linux: `curl -fsSL https://raw.githubusercontent.com/UnqowNn/t3code-presence/main/install/install.sh | sh`
- Already have Node.js: `npx t3code-presence setup`

New commands:

- `setup`: signs in to T3 Code, turns on autostart and starts the presence in the background, in one go. Safe to run again: finished steps are skipped and a running copy is restarted.
- `stop`: stops the running presence.
- `uninstall`: stops it, removes autostart and deletes its sign-in, config and log.

Fixes:

- A Discord that is restarting or updating could accept the connection and never answer, freezing every later card update. Discord calls now time out after 10 seconds and reconnect.

## 0.1.0

First release: live model and status card, dot-matrix animations, parallel threads and subagents, read-only OAuth, autostart, English and Turkish cards.
