#!/bin/bash
# Makes the Sí Sé download: builds for Apple Silicon + Intel, signs with your Developer ID,
# has Apple notarize it, and puts SiSe.dmg in public/download/ (served by the website).
#
#   bash mac-app/release.sh 1.0 1        # version 1.0, build 1 (raise the build number each release)
#
# One-time setup:
#   1. A "Developer ID Application" certificate in your keychain
#      (Xcode > Settings > Accounts > Manage Certificates > + > Developer ID Application)
#   2. Save notarization credentials (it asks for an app-specific password from appleid.apple.com):
#        xcrun notarytool store-credentials sise-notary --apple-id YOUR_APPLE_ID --team-id YOUR_TEAM_ID
set -euo pipefail
cd "$(dirname "$0")"

VERSION="${1:?Usage: bash mac-app/release.sh <version> <build number>, for example: bash mac-app/release.sh 1.0 1}"
BUILD_NUMBER="${2:?Add a build number too, for example: bash mac-app/release.sh 1.0 1}"
PROFILE="${NOTARY_PROFILE:-sise-notary}"
APP="build/Sí Sé.app"
DMG="build/SiSe.dmg"
die() { printf "\n\033[1;31m✗ %s\033[0m\n\n" "$1"; exit 1; }

IDENTITY="${SIGN_IDENTITY:-$(security find-identity -v -p codesigning | sed -n 's/.*"\(Developer ID Application: .*\)"/\1/p' | head -1)}"
[ -n "$IDENTITY" ] || die "No “Developer ID Application” certificate found. In Xcode: Settings > Accounts > Manage Certificates > + > Developer ID Application."
xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1 \
  || die "Notarization isn't set up. Run once: xcrun notarytool store-credentials $PROFILE --apple-id YOUR_APPLE_ID --team-id YOUR_TEAM_ID"
echo "Signing as: $IDENTITY"

./build.sh --universal "$VERSION" "$BUILD_NUMBER"

echo "Signing the app…"
codesign --force --options runtime --timestamp --sign "$IDENTITY" "$APP"
codesign --verify --strict --verbose=1 "$APP"

echo "Notarizing the app (a few minutes)…"
ditto -c -k --keepParent "$APP" build/SiSe-app.zip
xcrun notarytool submit build/SiSe-app.zip --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$APP"

echo "Making the disk image…"
rm -rf build/dmg && mkdir -p build/dmg
cp -R "$APP" build/dmg/
ln -s /Applications build/dmg/Applications
hdiutil create -volname "Sí Sé" -srcfolder build/dmg -ov -format UDZO "$DMG" >/dev/null
codesign --force --timestamp --sign "$IDENTITY" "$DMG"

echo "Notarizing the disk image…"
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$DMG"
spctl --assess --type open --context context:primary-signature --verbose "$DMG" || true

mkdir -p ../public/download
cp "$DMG" ../public/download/SiSe.dmg
printf "\n\033[1;32m✓ Sí Sé %s is ready: public/download/SiSe.dmg\033[0m\n" "$VERSION"
echo "Publish it: git add public/download/SiSe.dmg && git commit -m \"Sí Sé for Mac $VERSION\" && git push"
