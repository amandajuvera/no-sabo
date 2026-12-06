#!/bin/bash
# Builds the optimized version of the app, only when the code changed since the last build.
set -euo pipefail
cd "$(dirname "$0")/.."

REV="$(git rev-parse HEAD 2>/dev/null || echo none)"
if [ -n "$(git status --porcelain -- src package.json 2>/dev/null)" ]; then REV="$REV-dirty"; fi

if [ -f .next/BUILD_ID ] && [ "$(cat .next/.nosabo-rev 2>/dev/null)" = "$REV" ] && [[ "$REV" != *-dirty ]]; then
  echo "La versión rápida ya está al día."
  exit 0
fi

echo "Preparando la versión rápida (solo cuando hay cambios, tarda un minuto)…"
node node_modules/next/dist/bin/next build
echo "$REV" > .next/.nosabo-rev
