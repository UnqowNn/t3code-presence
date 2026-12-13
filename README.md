<p align="center">
  <img src="assets/anim/t3code.gif" width="112" alt="">
</p>

<h1 align="center">T3 Code Discord Presence</h1>

<p align="center">
  Show what your coding agent is doing in T3 Code as a Discord activity card:<br>
  the model you're using, what it's doing right now and how long it has been at it.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/t3code-presence"><img src="https://img.shields.io/npm/v/t3code-presence?color=c9a227&label=npm" alt="npm"></a>
  <a href="https://github.com/UnqowNn/t3code-presence/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/UnqowNn/t3code-presence/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></a>
  <img src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-555" alt="Windows, macOS, Linux">
</p>

<p align="center">
  <a href="README.tr.md">Türkçe</a> ·
  <a href="#install">Install</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#configuration">Configuration</a>
</p>

---

<p align="center">
  <img src="assets/anim/claude.gif" width="104" alt="Claude">
  <img src="assets/anim/openai.gif" width="104" alt="GPT / Codex">
  <img src="assets/anim/gemini.gif" width="104" alt="Gemini">
  <img src="assets/anim/cursor.gif" width="104" alt="Cursor">
  <img src="assets/anim/opencode.gif" width="104" alt="OpenCode">
  <br>
  <img src="assets/anim/phase-thinking.gif" width="56" alt="Thinking">
  <img src="assets/anim/phase-working.gif" width="56" alt="Working">
  <img src="assets/anim/phase-editing.gif" width="56" alt="Editing">
  <img src="assets/anim/phase-command.gif" width="56" alt="Running commands">
  <img src="assets/anim/phase-waiting.gif" width="56" alt="Waiting for approval">
  <img src="assets/anim/phase-idle.gif" width="56" alt="Idle">
</p>

Each card pairs a **model mark** (large image) with a **status badge** (small image). Both are dot-matrix animations: the large one changes with the model, the badge with what the agent is doing. The model mark reacts to the phase too: it sparks while thinking, types line by line while editing, gets scanned while a command runs and sends out an amber pulse while it waits for you.

<p align="center">
  <img src="assets/anim/claude-thinking.gif" width="80" alt="Thinking">
  <img src="assets/anim/claude-working.gif" width="80" alt="Working">
  <img src="assets/anim/claude-editing.gif" width="80" alt="Editing">
  <img src="assets/anim/claude-command.gif" width="80" alt="Running commands">
  <img src="assets/anim/claude-waiting.gif" width="80" alt="Waiting for approval">
  <img src="assets/anim/claude-idle.gif" width="80" alt="Idle">
</p>

```
Playing T3 Code
Editing code                          ← what the agent is doing right now
Claude Opus 5.5 · +1 more running     ← model, other threads working in parallel
12:34 elapsed                         ← time since this run started
```

## Features

- **Live status.** The card follows the agent as it works: *Thinking*, *Reading files*, *Editing code*, *Running commands*, *Searching the codebase*, *Researching the web*, *Waiting for approval*, *Idle*…
- **Changes with the model.** Claude, GPT/Codex, Gemini, Cursor and OpenCode each get their own animated mark and a readable model name (`claude-opus-5-5` → *Claude Opus 5.5*). Switch models mid-thread and the card follows.
- **Dot-matrix animations.** Original, seamlessly looping artwork rendered from code, no vendor logos. Marks are lit 3D shapes drawn as a halftone of springy dots, nudged by a flow field and an invisible wandering cursor, with a soft glow. 6 marks × 6 phases, tuned for the ~80 px Discord actually shows.
- **Parallel work.** When several threads run at once, the card shows the one that needs you first (an approval), otherwise the most recent, plus `+N more running`. The image then shows both models on a diagonal, passing a packet of light back and forth.
- **Subagents.** While a thread runs a subagent, its mark is drawn with the subagent's mark small below it, sending work down and getting results back. Subagents are never counted as parallel work.

<p align="center">
  <img src="assets/anim/duo-claude-openai.gif" width="80" alt="Claude and GPT working in parallel">
  <img src="assets/anim/sub-claude-claude.gif" width="80" alt="Claude with a subagent">
  <img src="assets/anim/sub-openai-gemini.gif" width="80" alt="GPT with a Gemini subagent">
</p>

- **Official, read-only integration.** Connects through T3 Code's own MCP endpoint with OAuth and asks only for the `orchestration:read` scope. It cannot start, message or stop threads.
- **Follows T3 Code.** With autostart on it waits quietly in the background: the moment T3 Code opens, the card appears; when T3 Code closes, it clears the card and disconnects from Discord until T3 Code is back.
- **Private by default.** Only the model and the status are shown. Prompts, file names, thread titles and project names are never sent to Discord.
- **Quiet and resilient.** Waits for T3 Code and Discord to start, reconnects on its own and hides the card after a configurable idle time.
- **English and Turkish** cards.

## Requirements

- [T3 Code](https://t3.codes) desktop app (or a `t3 serve` server) on the same machine
- Discord desktop app
- Node.js 20 or newer (the Windows installer adds it for you if it is missing)

## Install

**Windows** (PowerShell):

```powershell
irm https://raw.githubusercontent.com/UnqowNn/t3code-presence/main/install/install.ps1 | iex
```

**macOS / Linux**:

```bash
curl -fsSL https://raw.githubusercontent.com/UnqowNn/t3code-presence/main/install/install.sh | sh
```

**Already have Node.js?**

```bash
npx t3code-presence setup
```

That's it. Setup does four things, and you can run it again any time (finished steps are skipped):

1. Installs the `t3code-presence` command (from npm).
2. Opens your browser once so you can approve **read-only** access in T3 Code.
3. Turns on autostart, so it starts hidden every time you sign in to your computer.
4. Starts it in the background right now.

Open T3 Code before running setup. To remove everything later: `t3code-presence uninstall`.

<details>
<summary>Install from source</summary>

```bash
git clone https://github.com/UnqowNn/t3code-presence.git
cd t3code-presence
npm install && npm run build && npm install -g .
t3code-presence setup
```

`npm install -g .` links the command to this folder, so keep the folder where it is (autostart points at it).

</details>

### About signing in

Setup (or `login`) opens T3 Code's consent page in your browser. If the page asks for a **sign-in code**, create a one-time code in T3 Code under **Settings → Sharing & access** (or run `t3 auth pairing create --scope orchestration:read --ttl 10m`) and paste it there. Treat that code like a password. Then choose **Read only** and approve.

The sign-in lasts 30 days. When it expires, the card disappears and the log asks you to run `login` again. You can revoke access at any time in **Settings → Sharing & access**.

## Commands

| Command | What it does |
| --- | --- |
| `setup` | One-step install: sign in, autostart, start in the background |
| `login` | Connect to T3 Code (read-only OAuth) |
| `start` | Run the presence in the foreground (`--verbose` for detailed logs) |
| `stop` | Stop the running presence |
| `status` | Show connection status and a preview of the card in your terminal |
| `autostart on` / `off` | Start hidden at sign-in (Windows Startup folder, macOS LaunchAgent, Linux XDG autostart) |
| `config` / `config init` | Print the effective config / create a starter config file |
| `logout` | Forget the stored sign-in |
| `uninstall` | Stop it, remove autostart and delete its sign-in, config and log |

## Privacy

| Sent to Discord | Never sent |
| --- | --- |
| Model name and its provider (e.g. *Claude Opus 5.5 via Claude Code*) | Prompts, replies, reasoning |
| A generic status (e.g. *Editing code*) | File names, paths, commands, search terms |
| Run start time, number of parallel runs | Thread titles |
| Project name, **only if you turn on `showProject`** | Anything from your repositories |

How the status is worked out: the app asks T3 Code for the newest activity item of the running thread with `maxCharsPerItem: 1`, so message and tool text is not returned. It looks at the item's type (`reasoning`, `command_execution`…) and, for tool calls, the first word of the tool label ("Read", "Edit", "Searched"…) to pick a generic phase. That label stays in memory on your machine for one poll.

Credentials are stored in `~/.t3code-presence/auth.json`, readable only by your user on macOS and Linux.

## Configuration

`~/.t3code-presence/config.json` (create a starter file with `t3code-presence config init`):

| Key | Default | Description |
| --- | --- | --- |
| `language` | `"en"` | Card language: `"en"` or `"tr"` |
| `showProject` | `false` | Also show the project name |
| `showElapsed` | `true` | Show the elapsed time of the current run |
| `showParallelCount` | `true` | Show `+N more running` |
| `idleTimeoutMinutes` | `10` | Keep an *Idle* card this long after work stops; `0` hides it right away |
| `pollIntervalMs` | `4000` | How often T3 Code is checked (2000–60000) |
| `buttons` | `[]` | Up to two `{ "label", "url" }` link buttons |
| `animated` | `true` | Animated artwork; `false` uses still images |
| `discordClientId` | bundled app | Use your own Discord application |
| `assetBaseUrl` | this repo via jsDelivr | HTTPS folder with `anim/<key>.gif` and `<key>.png`; `false` uses Discord Art Assets |
| `t3Url` | auto | T3 Code server origin; auto-detected from the desktop app, defaults to `http://127.0.0.1:3773` |

Environment variables override the file: `T3CODE_PRESENCE_CLIENT_ID`, `T3CODE_PRESENCE_T3_URL`, `T3CODE_PRESENCE_LANG`, `T3CODE_PRESENCE_HOME` (data folder).

### Using your own Discord application

1. Create an application at <https://discord.com/developers/applications>. Its name is what Discord shows after "Playing".
2. Put its **Application ID** in `discordClientId`.

The artwork is loaded from `assetBaseUrl` (by default this repository through jsDelivr), so nothing has to be uploaded to Discord. Discord only animates images it loads from a URL. If you would rather use uploaded **Art Assets**, set `"assetBaseUrl": false` and upload the stills from [`assets/`](assets) with their file names as keys (`claude`, `openai`, `gemini`, `cursor`, `opencode`, `t3code`, `phase-thinking`, `phase-working`, `phase-editing`, `phase-command`, `phase-waiting`, `phase-idle`); the card is then static.

## How it works

```
T3 Code (local server) ──MCP over HTTP, OAuth, orchestration:read──▶ t3code-presence ──IPC──▶ Discord
        t3_thread_list (active threads, all projects)
        t3_thread_read (newest activity item, no text)
```

Every few seconds the app lists active threads across all projects, picks the one to show, reads its newest activity item and updates Discord. Discord updates are de-duplicated and throttled to stay inside Discord's rate limit.

## Troubleshooting

- **`status` says "Signed in: no".** Run `t3code-presence login`.
- **The card does not show up.** Check that Discord's *Settings → Activity Privacy → Share your detected activities with others* is on, and that the Discord desktop app (not the browser version) is running. Then look at `~/.t3code-presence/presence.log`.
- **"Another instance is already running".** Autostart already started it. Use `t3code-presence status` to see the pid.
- **T3 Code runs on another port or machine.** Set `t3Url`. OAuth needs `https://` or `localhost`.

## Development

```bash
npm install
npm run check        # typecheck + tests + build
npm run assets       # re-render assets/anim/*.gif, assets/*.png and docs/*.png
npm run playground   # build docs/playground.html: the same engine live, with sliders
node dist/cli.js status
```

## Disclaimer

This is a community project. It is not made, endorsed or supported by the T3 Code team, Discord, Anthropic, OpenAI, Google, Cursor or OpenCode. The card artwork consists of original dot-matrix marks, not the vendors' logos. Product names are used only to describe which model is in use.

## License

[MIT](LICENSE)
