#!/bin/bash
# Builds "Sí Sé.app" into mac-app/build/.
#   bash mac-app/build.sh                     # this Mac's chip, ad-hoc signed, to try it locally
#   bash mac-app/build.sh --universal 1.2 7   # Apple Silicon + Intel, version 1.2 (build 7), unsigned (release.sh signs it)
set -euo pipefail
cd "$(dirname "$0")"

UNIVERSAL=0
if [ "${1:-}" = "--universal" ]; then UNIVERSAL=1; shift; fi
VERSION="${1:-1.0}"
BUILD_NUMBER="${2:-1}"
OUT="build"
APP="$OUT/Sí Sé.app"

[ "$(uname)" = "Darwin" ] || { echo "Sí Sé for Mac only builds on macOS."; exit 1; }
command -v xcrun >/dev/null || { echo "Install Apple's developer tools first: xcode-select --install"; exit 1; }

rm -rf "$OUT"
mkdir -p "$OUT"
SDK="$(xcrun --show-sdk-path --sdk macosx)"

compile() { # compile <arch>
  echo "Compiling for $1…"
  xcrun swiftc -O -parse-as-library -swift-version 5 -sdk "$SDK" -target "$1-apple-macos13.0" \
    Sources/*.swift -o "$OUT/SiSe-$1"
}

if [ "$UNIVERSAL" = "1" ]; then
  compile arm64
  compile x86_64
  lipo -create "$OUT/SiSe-arm64" "$OUT/SiSe-x86_64" -output "$OUT/SiSe"
else
  ARCH="$(uname -m)"
  compile "$ARCH"
  mv "$OUT/SiSe-$ARCH" "$OUT/SiSe"
fi

# App icon from icon.png
mkdir -p "$OUT/AppIcon.iconset"
for size in 16 32 128 256 512; do
  sips -z $size $size icon.png --out "$OUT/AppIcon.iconset/icon_${size}x${size}.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) icon.png --out "$OUT/AppIcon.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$OUT/AppIcon.iconset" -o "$OUT/AppIcon.icns"

# The bundle
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$OUT/SiSe" "$APP/Contents/MacOS/SiSe"
cp "$OUT/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
cp Info.plist "$APP/Contents/Info.plist"
plutil -replace CFBundleShortVersionString -string "$VERSION" "$APP/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$BUILD_NUMBER" "$APP/Contents/Info.plist"
plutil -lint "$APP/Contents/Info.plist" >/dev/null

if [ "$UNIVERSAL" = "0" ]; then
  codesign --force --sign - "$APP" # ad-hoc, enough to run on this Mac
fi
echo "Built: mac-app/$APP (version $VERSION, build $BUILD_NUMBER)"
