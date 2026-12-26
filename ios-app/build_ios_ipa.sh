#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
IOS_DIR="$ROOT_DIR/ios-app"
DIST_DIR="$ROOT_DIR/dist"
APP_VERSION="${APP_VERSION:-2.6.0}"

echo "==> [1/5] Syncing web assets into ios-app/Resources/www..."
rm -rf "$IOS_DIR/Resources/www" "$IOS_DIR/build"
mkdir -p "$IOS_DIR/Resources/www" "$IOS_DIR/Resources/Assets.xcassets/AppIcon.appiconset" "$DIST_DIR"
cp -R "$ROOT_DIR/public/." "$IOS_DIR/Resources/www/"

echo "==> [2/5] Generating 1024x1024 glossy iOS AppIcon..."
ICON_BIN="$IOS_DIR/build/gen_icon"
mkdir -p "$IOS_DIR/build"
clang -O2 -fobjc-arc -framework Cocoa "$ROOT_DIR/macos-app/gen_icon.m" -o "$ICON_BIN"
"$ICON_BIN" "$IOS_DIR/Resources/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png"

cat > "$IOS_DIR/Resources/Assets.xcassets/Contents.json" <<'EOF'
{ "info": { "author": "xcode", "version": 1 } }
EOF

cat > "$IOS_DIR/Resources/Assets.xcassets/AppIcon.appiconset/Contents.json" <<'EOF'
{
  "images": [
    {
      "filename": "AppIcon-1024.png",
      "idiom": "universal",
      "platform": "ios",
      "size": "1024x1024"
    }
  ],
  "info": { "author": "xcode", "version": 1 }
}
EOF

echo "==> [3/5] Generating Xcode project via XcodeGen..."
cd "$IOS_DIR"
xcodegen generate

echo "==> [4/5] Building iOS arm64 Release app (unsigned for Sideloadly / AltStore / TrollStore)..."
xcodebuild \
  -project "$IOS_DIR/172MixCarPlayer.xcodeproj" \
  -scheme 172MixCarPlayer \
  -configuration Release \
  -sdk iphoneos \
  -arch arm64 \
  -derivedDataPath "$IOS_DIR/build/DerivedData" \
  CODE_SIGN_IDENTITY="" \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGNING_ALLOWED=NO \
  build

echo "==> [5/5] Packaging Payload into unsigned IPA..."
APP_PATH="$IOS_DIR/build/DerivedData/Build/Products/Release-iphoneos/172MixCarPlayer.app"
STAGE="$IOS_DIR/build/ipa-stage"
rm -rf "$STAGE"
mkdir -p "$STAGE/Payload"
cp -R "$APP_PATH" "$STAGE/Payload/"

IPA_OUT="$DIST_DIR/172Mix-CarPlayer-iOS-v${APP_VERSION}.ipa"
rm -f "$IPA_OUT"
(cd "$STAGE" && zip -qry "$IPA_OUT" Payload)
ls -lh "$IPA_OUT"
echo "iOS IPA built -> $IPA_OUT"
