#!/bin/bash
# One-command local setup for No Sabo on a Mac, plus the first iMessage sync.
#
#   bash setup-mac.sh +15551234567 "Mamá"       # chat id from: node mac-sync/sync.mjs list
#   SINCE=2026-06-01 bash setup-mac.sh          # sync further back (default: 2026-11-01)
#
# Safe to run again: every step skips what's already done.

set -euo pipefail
cd "$(dirname "$0")"

CHAT="${1:-}"
LABEL="${2:-Family}"
SINCE="${SINCE:-2026-11-01}"
PORT=3000

step() { printf "\n\033[1;33m==> %s\033[0m\n" "$1"; }
die()  { printf "\n\033[1;31m✗ %s\033[0m\n\n" "$1"; exit 1; }

# ---- requirements ----
[ -n "$CHAT" ] || { echo 'Usage: bash setup-mac.sh <chat id> "<label>"   (find the chat id with: node mac-sync/sync.mjs list)'; exit 1; }
command -v node >/dev/null || die "Node is not installed. Install it with: brew install node"
command -v brew >/dev/null || die "Homebrew is not installed. Get it from https://brew.sh, then run this again."

# ---- database ----
step "Setting up the local database (Postgres)"
brew list postgresql@17 >/dev/null 2>&1 || brew install postgresql@17
brew services start postgresql@17 >/dev/null
PGBIN="$(brew --prefix postgresql@17)/bin"
for _ in $(seq 1 30); do "$PGBIN/pg_isready" -q && break; sleep 1; done
"$PGBIN/pg_isready" -q || die "Postgres didn't start. Try: brew services restart postgresql@17"
"$PGBIN/createdb" nosabo 2>/dev/null && echo "Created database 'nosabo'" || echo "Database 'nosabo' already exists"

# ---- dependencies ----
step "Installing app dependencies"
npm install --no-audit --no-fund

# ---- settings ----
step "Writing settings (.env.local)"
[ -f .env.local ] || cp .env.example .env.local
set_env() { # set_env KEY VALUE  (replace or append)
  if grep -q "^$1=" .env.local; then sed -i '' "s|^$1=.*|$1=$2|" .env.local; else echo "$1=$2" >> .env.local; fi
}
get_env() { grep "^$1=" .env.local | head -1 | cut -d= -f2- || true; }

set_env DATABASE_URL "postgres://localhost:5432/nosabo"
[ -n "$(get_env INGEST_TOKEN)" ] || set_env INGEST_TOKEN "$(openssl rand -hex 24)"

if [ -z "$(get_env ANTHROPIC_API_KEY)" ]; then
  echo
  echo "Paste your Anthropic API key (from https://console.anthropic.com/settings/keys) and press Enter."
  echo "It won't show while you paste. Press Enter without pasting to skip."
  read -rs KEY; echo
  [ -n "$KEY" ] && set_env ANTHROPIC_API_KEY "$KEY"
fi
if [ -n "$(get_env ANTHROPIC_API_KEY)" ]; then
  set_env DETECTOR claude
  echo "Using the real detector (Claude)."
else
  set_env DETECTOR mock
  echo "No API key: using mock mode, which only understands the sample chat. Run this again with a key later."
fi
chmod 600 .env.local

# ---- tables ----
step "Creating tables"
npm run db:migrate

# ---- start the app ----
step "Starting No Sabo on http://localhost:$PORT"
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  die "Something is already running on port $PORT. Close it (or the old 'npm run dev' window) and run this again."
fi
LOG=".nosabo-dev.log"
npx next dev -p $PORT > "$LOG" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
for _ in $(seq 1 60); do curl -s -o /dev/null "http://localhost:$PORT" && break; sleep 1; done
curl -s -o /dev/null "http://localhost:$PORT" || { tail -20 "$LOG"; die "The app didn't start (log above)."; }
echo "Running."

# ---- iMessage sync ----
step "Syncing your chat with $LABEL ($CHAT) since $SINCE"
node mac-sync/sync.mjs setup --chat "$CHAT" --label "$LABEL" --url "http://localhost:$PORT" \
  --token "$(get_env INGEST_TOKEN)" --since "$SINCE"
node mac-sync/sync.mjs sync

open "http://localhost:$PORT/dashboard"
printf "\n\033[1;32m✓ Done! Your dashboard is open in the browser.\033[0m\n"
echo "No Sabo keeps running while this window is open. Press Ctrl+C to stop it."
echo "To sync automatically every night: node mac-sync/sync.mjs install-daily"
wait $SERVER
