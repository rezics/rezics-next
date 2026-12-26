#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
set --
for arch in $ARCHS; do
    case "$PLATFORM_NAME/$arch" in
        iphoneos/arm64) target=aarch64-apple-ios ;;
        iphonesimulator/arm64) target=aarch64-apple-ios-sim ;;
        iphonesimulator/x86_64) target=x86_64-apple-ios ;;
        macosx/arm64) target=aarch64-apple-darwin ;;
        macosx/x86_64) target=x86_64-apple-darwin ;;
        *) echo "Unsupported extension architecture" >&2; exit 1 ;;
    esac
    cargo build --locked --release -p vault-provider --target "$target" --target-dir "$DERIVED_FILE_DIR/rust"
    set -- "$@" "$DERIVED_FILE_DIR/rust/$target/release/libvault_provider.a"
done
xcrun lipo -create "$@" -output "$DERIVED_FILE_DIR/libvault_provider.a"
