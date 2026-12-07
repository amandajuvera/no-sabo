#!/bin/bash
# One-command setup and update for Sí Sé on a Mac. Installs everything and puts the
# Sí Sé app in ~/Applications; it lives in the menu bar and starts Sí Sé for you.
#
#   bash setup-mac.sh          # install or update, then open the menu bar app
#   DEV=1 bash setup-mac.sh    # developers: run in this Terminal window with live reload
#
# Safe to run again: every step skips what's already done.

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
if [ "${DEV:-}" = "1" ]; then
  # Development mode: runs here, reloads on code changes, slower pages
  step "Iniciando Sí Sé (modo desarrollo) en http://localhost:$PORT"
  if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
    die "Ya hay algo corriendo en el puerto $PORT. Sal de Sí Sé en la barra de menú y vuelve a correr esto."
  fi
  ( sleep 6 && open "http://localhost:$PORT" ) &
  exec npx next dev -p $PORT
fi

step "Preparando la versión rápida"
./mac-app/build-web.sh

step "Instalando la app Sí Sé (barra de menú)"
./mac-app/build-app.sh

# Something already on the port? If it's an old Sí Sé server from this folder (an old Terminal
# window, or one left behind by an earlier version of the app), stop it. Otherwise, say what it is.
if ! pgrep -x NoSabo >/dev/null; then
  for pid in $(lsof -tiTCP:$PORT -sTCP:LISTEN 2>/dev/null); do
    cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"
    if [ "$cwd" = "$(pwd)" ]; then
      echo "Cerrando un servidor viejo de Sí Sé…"
      kill "$pid" 2>/dev/null || true
    else
      die "El puerto $PORT lo está usando otro programa: $(ps -p "$pid" -o comm= 2>/dev/null) (en ${cwd:-otra carpeta}). Ciérralo y vuelve a correr esto."
    fi
  done
  for _ in $(seq 1 10); do lsof -tiTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 1; done
fi
open "$HOME/Applications/Sí Sé.app"

printf "\n\033[1;32m✓ ¡Listo! Sí Sé está en tu barra de menú (el globito de arriba a la derecha).\033[0m\n"
echo "Se abre solo en tu navegador en unos segundos. Ya puedes cerrar Terminal."
echo
echo "• Para abrirlo después: busca “Sí Sé” en Spotlight (⌘ espacio), o activa “Abrir al iniciar sesión” en su menú."
echo "• La primera vez, macOS te va a pedir activar “Sí Sé” en Acceso total al disco, para leer el chat que elijas."
echo "• Para actualizar: cd ~/no-sabo && git pull && bash setup-mac.sh"
