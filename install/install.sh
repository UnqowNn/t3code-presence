#!/bin/sh
# T3 Code Discord Presence installer for macOS and Linux.
#   curl -fsSL https://raw.githubusercontent.com/UnqowNn/t3code-presence/main/install/install.sh | sh
# Installs t3code-presence from npm, then runs `t3code-presence setup`
# (sign in once, start now and at every sign-in).
set -eu

PACKAGE=t3code-presence

step() { printf '\033[36m==> %s\033[0m\n' "$1"; }
fail() { printf '\033[31m%s\033[0m\n' "$1" >&2; exit 1; }

printf '\n\033[33mT3 Code Discord Presence\033[0m\n\n'

if ! command -v node >/dev/null 2>&1; then
  if [ "$(uname -s)" = "Darwin" ] && command -v brew >/dev/null 2>&1; then
    step "Installing Node.js (Homebrew)"
    brew install node
  else
    fail "Node.js 20 or newer is required: https://nodejs.org (or your package manager), then run this again."
  fi
fi

major=$(node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 20 ] || fail "Node.js $(node -v) is too old; 20 or newer is required."
step "Node.js $(node -v) found"

step "Installing $PACKAGE from npm"
if ! npm install -g "$PACKAGE"; then
  fail "npm could not install globally (permissions?). Set a user prefix:
  npm config set prefix ~/.npm-global && export PATH=~/.npm-global/bin:\$PATH
then run this again."
fi

# setup opens a browser and reads the terminal, so give it the real terminal even under `curl | sh`.
step "Running setup"
if [ -r /dev/tty ]; then
  "$PACKAGE" setup </dev/tty
else
  "$PACKAGE" setup
fi
