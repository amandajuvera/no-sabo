#!/bin/bash
# Builds "Sí Sé.app" (the menu bar app) into ~/Applications.
#   bash mac-app/build-app.sh            # skips the build if nothing changed
#   bash mac-app/build-app.sh --force    # always rebuild
#
# Rebuilding changes the app's signature, and macOS then asks for Full Disk Access again,
# so this only rebuilds when the app's own files change.
set -euo pipefail
cd "$(dirname "$0")"
HERE="$(pwd)"
REPO="$(cd .. && pwd)"
APP="$HOME/Applications/Sí Sé.app"
PLIST="$APP/Contents/Info.plist"

[ "$(uname)" = "Darwin" ] || { echo "La app de la barra de menú solo funciona en macOS."; exit 1; }
command -v swiftc >/dev/null || { echo "Falta swiftc. Instala las herramientas de Apple con: xcode-select --install"; exit 1; }

HASH="$(cat main.swift icon.png build-app.sh | shasum -a 256 | cut -c1-16)"
CURRENT_PATH="$PATH"
if [ "${1:-}" != "--force" ] && [ -f "$PLIST" ] \
  && [ "$(plutil -extract NoSaboBuildHash raw -o - "$PLIST" 2>/dev/null)" = "$HASH" ] \
  && [ "$(plutil -extract NoSaboRepo raw -o - "$PLIST" 2>/dev/null)" = "$REPO" ]; then
  echo "La app de la barra de menú ya está al día."
  exit 0
fi

echo "Compilando la app de la barra de menú…"
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT
swiftc -O -swift-version 5 "$HERE/main.swift" -o "$BUILD/NoSabo"

# App icon from icon.png
mkdir "$BUILD/AppIcon.iconset"
for size in 16 32 128 256 512; do
  sips -z $size $size icon.png --out "$BUILD/AppIcon.iconset/icon_${size}x${size}.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) icon.png --out "$BUILD/AppIcon.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$BUILD/AppIcon.iconset" -o "$BUILD/AppIcon.icns"

# Quit the running copy (it stops its server) before replacing it
if pgrep -x NoSabo >/dev/null; then
  for old in "Sí Sé" "Sí Sabo" "No Sabo"; do osascript -e "quit app \"$old\"" >/dev/null 2>&1 || true; done
  sleep 2
  pkill -x NoSabo || true
fi

mkdir -p "$HOME/Applications"
rm -rf "$APP"
# Earlier names of the app: remove old copies so there's only one
rm -rf "$HOME/Applications/No Sabo.app" "$HOME/Applications/Sí Sabo.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BUILD/NoSabo" "$APP/Contents/MacOS/NoSabo"
cp "$BUILD/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"

cat > "$PLIST" << 'PLISTEOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Sí Sé</string>
  <key>CFBundleDisplayName</key><string>Sí Sé</string>
  <key>CFBundleIdentifier</key><string>app.nosabo.menubar</string>
  <key>CFBundleExecutable</key><string>NoSabo</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLISTEOF
# Where the project lives and the PATH that finds node/npm/brew (values may contain any characters)
plutil -insert NoSaboRepo -string "$REPO" "$PLIST"
plutil -insert NoSaboPath -string "$CURRENT_PATH" "$PLIST"
plutil -insert NoSaboBuildHash -string "$HASH" "$PLIST"
plutil -lint "$PLIST" >/dev/null

codesign --force --sign - "$APP" >/dev/null 2>&1
echo "Listo: $APP"
