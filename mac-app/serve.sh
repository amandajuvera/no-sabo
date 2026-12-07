#!/bin/zsh
# Started by the Sí Sabo menu bar app (output goes to ~/Library/Logs/NoSabo.log).
# Gets the database running, applies new migrations, builds the app if the code changed, then serves it.
set -e
cd "${0:A:h}/.."
PORT="${NOSABO_PORT:-3000}"

echo ""
echo "==> [$(date '+%Y-%m-%d %H:%M:%S')] Iniciando Sí Sabo"

if command -v brew >/dev/null 2>&1 && brew list postgresql@17 >/dev/null 2>&1; then
  brew services start postgresql@17 >/dev/null 2>&1 || true
  PGBIN="$(brew --prefix postgresql@17)/bin"
  for _ in {1..30}; do "$PGBIN/pg_isready" -q && break; sleep 1; done
fi

npm run --silent db:migrate
./mac-app/build-web.sh

echo "==> Sirviendo en http://localhost:$PORT"
exec node node_modules/next/dist/bin/next start -p "$PORT"
