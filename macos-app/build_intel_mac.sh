#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MAC_DIR="$ROOT_DIR/macos-app"
DIST_DIR="$ROOT_DIR/dist"
BUILD_TMP="$MAC_DIR/build"

APP_NAME="172Mix 车机音乐台"
APP_VERSION="2.6.0"
BUNDLE_ID="com.mix172.carplayer.mac"
APP_BUNDLE="$DIST_DIR/${APP_NAME}.app"
DMG_PATH="$DIST_DIR/172Mix-CarPlayer-Intel-Mac-v${APP_VERSION}.dmg"

echo "==> [1/6] Preparing build directories..."
rm -rf "$BUILD_TMP" "$APP_BUNDLE" "$DMG_PATH"
mkdir -p "$BUILD_TMP" "$DIST_DIR"
mkdir -p "$APP_BUNDLE/Contents/MacOS"
mkdir -p "$APP_BUNDLE/Contents/Resources/bin"
mkdir -p "$APP_BUNDLE/Contents/Resources/app"

echo "==> [2/6] Compiling native Intel x86_64 Cocoa application..."
clang \
  -O2 \
  -fobjc-arc \
  -target x86_64-apple-macos12.0 \
  -framework Cocoa \
  -framework WebKit \
  -framework MediaPlayer \
  -framework UniformTypeIdentifiers \
  "$MAC_DIR/172MixMacApp.m" \
  -o "$APP_BUNDLE/Contents/MacOS/172MixMacApp"

echo "==> [3/6] Generating glossy AppIcon.icns..."
ICON_BIN="$BUILD_TMP/gen_icon"
ICON_PNG="$BUILD_TMP/AppIcon-1024.png"
ICONSET_DIR="$BUILD_TMP/AppIcon.iconset"
mkdir -p "$ICONSET_DIR"
clang -O2 -fobjc-arc -target x86_64-apple-macos12.0 -framework Cocoa "$MAC_DIR/gen_icon.m" -o "$ICON_BIN"
"$ICON_BIN" "$ICON_PNG"

for sz in 16 32 128 256 512; do
  sips -z "$sz" "$sz" "$ICON_PNG" --out "$ICONSET_DIR/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -z "$sz2" "$sz2" "$ICON_PNG" --out "$ICONSET_DIR/icon_${sz}x${sz}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET_DIR" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"

echo "==> [4/6] Bundling standalone Intel x86_64 Node runtime & web/server assets..."
NODE_REAL="$(python3 -c 'import os, shutil; print(os.path.realpath(shutil.which("node")))')"
echo "    Node binary: $NODE_REAL"
file "$NODE_REAL" | grep -q "x86_64" || { echo "ERROR: Node binary is not x86_64!"; exit 1; }
cp "$NODE_REAL" "$APP_BUNDLE/Contents/Resources/bin/node"
chmod +x "$APP_BUNDLE/Contents/Resources/bin/node"

cp "$ROOT_DIR/server.mjs" "$APP_BUNDLE/Contents/Resources/app/server.mjs"
cp "$ROOT_DIR/package.json" "$APP_BUNDLE/Contents/Resources/app/package.json"
cp -R "$ROOT_DIR/public" "$APP_BUNDLE/Contents/Resources/app/public"

echo "==> [5/6] Writing Info.plist & ad-hoc signing..."
cat > "$APP_BUNDLE/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh_CN</string>
  <key>CFBundleDisplayName</key>
  <string>${APP_NAME}</string>
  <key>CFBundleExecutable</key>
  <string>172MixMacApp</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>${APP_NAME}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${APP_VERSION}</string>
  <key>CFBundleVersion</key>
  <string>8</string>
  <key>LSArchitecturePriority</key>
  <array>
    <string>x86_64</string>
  </array>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
  </dict>
</dict>
</plist>
EOF

codesign --force --deep --sign - "$APP_BUNDLE"

echo "==> [6/6] Packaging Intel Mac DMG installer..."
DMG_STAGE="$BUILD_TMP/dmg-stage"
rm -rf "$DMG_STAGE"
mkdir -p "$DMG_STAGE"
cp -R "$APP_BUNDLE" "$DMG_STAGE/"
ln -s /Applications "$DMG_STAGE/Applications"

hdiutil create \
  -volname "172Mix 车机音乐台 Intel Mac" \
  -srcfolder "$DMG_STAGE" \
  -ov \
  -format UDZO \
  "$DMG_PATH" >/dev/null

echo ""
echo "Intel Mac build complete!"
echo "   APP: $APP_BUNDLE"
echo "   DMG: $DMG_PATH"
file "$APP_BUNDLE/Contents/MacOS/172MixMacApp"
file "$APP_BUNDLE/Contents/Resources/bin/node"
ls -lh "$DMG_PATH"
