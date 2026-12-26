#!/bin/sh
# Assemble a signed development app before notarization or packaging.
set -eu
cd "$(dirname "$0")/.."
app="$1"
test -d "$app/Contents/MacOS"
: "${APPLE_DEVELOPMENT_TEAM:?Set APPLE_DEVELOPMENT_TEAM}"
: "${APPLE_SIGNING_IDENTITY:?Set APPLE_SIGNING_IDENTITY}"
: "${VAULT_HOST_PROFILE:?Set the host provisioning profile path}"
ruby apple-provider/configure.rb macos
xcodebuild -project gen/macos/VaultProvider.xcodeproj -target VaultProvider \
    -configuration Release -sdk macosx "CONFIGURATION_BUILD_DIR=$PWD/gen/macos/build"
mkdir -p "$app/Contents/PlugIns"
/usr/bin/ditto gen/macos/build/VaultProvider.appex "$app/Contents/PlugIns/VaultProvider.appex"
/usr/bin/plutil -replace VaultProviderGroup -string "${VAULT_PROVIDER_GROUP:-group.app.rezics.vault}" "$app/Contents/Info.plist"
cp "$VAULT_HOST_PROFILE" "$app/Contents/embedded.provisionprofile"
/usr/bin/codesign --force --options runtime --sign "$APPLE_SIGNING_IDENTITY" \
    --entitlements gen/macos/VaultHost.entitlements "$app"
/usr/bin/codesign --verify --deep --strict "$app"
