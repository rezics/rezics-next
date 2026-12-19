#!/bin/sh
# Isolate the test profile, display and accessibility bus from all interactive desktop sessions.
set -eu
cd "$(dirname "$0")/../../.."
mkdir -p .temp
home=$(mktemp -d "$PWD/.temp/vault-desktop-XXXXXXXX")
trap 'rm -rf -- "$home"' EXIT
mkdir -m 700 "$home/run"
# Start the bus inside Xvfb so activated GTK services inherit the private display.
env -i HOME="$home" XDG_RUNTIME_DIR="$home/run" PATH="$PATH" LANG=C.UTF-8 \
    LIBGL_ALWAYS_SOFTWARE=1 WEBKIT_DISABLE_DMABUF_RENDERER=1 GDK_BACKEND=x11 \
    NO_AT_BRIDGE=0 GTK_MODULES=atk-bridge \
    xvfb-run -a dbus-run-session -- python3 apps/vault/acceptance/desktop.py "$@"
