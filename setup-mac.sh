#!/bin/bash
# FOR DEVELOPERS: runs the Sí Sé website on this Mac (database, settings, dev server).
# People who just want to use Sí Sé download the Mac app from the website instead.
#
#   bash setup-mac.sh
#
# To point the Mac app at this local copy:
#   defaults write app.sise.mac ServerURL http://localhost:3000 && bash mac-app/build.sh && open "mac-app/build/Sí Sé.app"
# (and back to the real site: defaults delete app.sise.mac ServerURL)

set -euo pipefail
cd "$(dirname "$0")"

PORT=3000

step() { printf "\n\033[1;33m==> %s\033[0m\n" "$1"; }
die()  { printf "\n\033[1;31m✗ %s\033[0m\n\n" "$1"; exit 1; }

# ---- requirements ----
command -v node >/dev/null || die "No tienes Node. Instálalo con: brew install node"
command -v brew >/dev/null || die "No tienes Homebrew. Instálalo desde https://brew.sh y vuelve a correr esto."

# ---- database ----
step "Preparando la base de datos (Postgres)"
brew list postgresql@17 >/dev/null 2>&1 || brew install postgresql@17
brew services start postgresql@17 >/dev/null
PGBIN="$(brew --prefix postgresql@17)/bin"
for _ in $(seq 1 30); do "$PGBIN/pg_isready" -q && break; sleep 1; done
"$PGBIN/pg_isready" -q || die "Postgres no arrancó. Prueba: brew services restart postgresql@17"
"$PGBIN/createdb" nosabo 2>/dev/null && echo "Base de datos 'nosabo' creada" || echo "La base de datos 'nosabo' ya existe"

# ---- dependencies ----
step "Instalando la app"
npm install --no-audit --no-fund

# ---- settings ----
step "Guardando la configuración (.env.local)"
[ -f .env.local ] || cp .env.example .env.local
set_env() { # set_env KEY VALUE  (replace or append)
  if grep -q "^$1=" .env.local; then sed -i '' "s|^$1=.*|$1=$2|" .env.local; else echo "$1=$2" >> .env.local; fi
}
get_env() { grep "^$1=" .env.local | head -1 | cut -d= -f2- || true; }

set_env DATABASE_URL "postgres://localhost:5432/nosabo"
[ -n "$(get_env INGEST_TOKEN)" ] || set_env INGEST_TOKEN "$(openssl rand -hex 24)"
[ -n "$(get_env BETTER_AUTH_SECRET)" ] || set_env BETTER_AUTH_SECRET "$(openssl rand -hex 32)"
set_env BETTER_AUTH_URL "http://localhost:$PORT"

if [ -z "$(get_env ANTHROPIC_API_KEY)" ]; then
  echo
  echo "Pega tu API key de Anthropic (de https://console.anthropic.com/settings/keys) y presiona Enter."
  echo "No se va a ver mientras la pegas. Presiona Enter sin pegar nada para saltarte este paso."
  read -rs KEY; echo
  [ -n "$KEY" ] && set_env ANTHROPIC_API_KEY "$KEY"
fi
if [ -n "$(get_env ANTHROPIC_API_KEY)" ]; then
  set_env DETECTOR claude
  echo "Usando el detector de verdad (Claude)."
else
  set_env DETECTOR mock
  echo "Sin API key: modo de prueba, que solo entiende el chat de ejemplo. Vuelve a correr esto con una key después."
fi
chmod 600 .env.local

# ---- tables ----
step "Creando las tablas"
npm run db:migrate

# ---- start the app ----
step "Iniciando Sí Sé (modo desarrollo) en http://localhost:$PORT"
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  die "Ya hay algo corriendo en el puerto $PORT. Ciérralo y vuelve a correr esto."
fi
( sleep 6 && open "http://localhost:$PORT" ) &
exec npx next dev -p $PORT
