"""Exercise the packaged webview and SQLite store inside desktop.sh's disposable X server."""

import ctypes
import json
import os
import re
import secrets
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib


@contextmanager
def running(binary):
    process = subprocess.Popen([binary])
    try:
        yield process
    finally:
        process.terminate()
        process.wait(timeout=10)


def nodes(node):
    # A WebKit repaint can remove a child between the count and the lookup.
    # Skip that slot and let the next control scan read the current tree.
    if node is None:
        return
    yield node
    for index in range(node.get_child_count()):
        yield from nodes(node.get_child_at_index(index))


def find_accessible(label, roles, matches):
    deadline = time.monotonic() + 15
    last_error = None
    while time.monotonic() < deadline:
        try:
            for item in nodes(Atspi.get_desktop(0)):
                role = item.get_role_name()
                if role not in roles:
                    continue
                name = item.get_name() or ""
                if not name and role in ("paragraph", "static", "status bar", "section", "text") and item.get_text_iface():
                    name = Atspi.Text.get_text(item, 0, -1) or ""
                if matches(name):
                    return item, name
        except GLib.Error as error:
            # An invalidated AT-SPI object may raise instead of returning None.
            # Repeat only the read. Never repeat the action on the control.
            last_error = error
        time.sleep(0.2)
    raise RuntimeError("Missing control " + label) from last_error


def control(label, role, prefix=False):
    roles = (role,) if isinstance(role, str) else role
    item, _ = find_accessible(label, roles, lambda name: name.startswith(label) if prefix else name == label)
    return item


def fill(label, value, role="password text"):
    field = control(label, role)
    if not field.grab_focus():
        raise RuntimeError("Could not focus " + label)
    time.sleep(0.2)
    shift = x11.XKeysymToKeycode(display, 0xffe1)
    for char in value:
        shifted = char.isupper() or char in ":_"
        if shifted:
            keys.XTestFakeKeyEvent(display, shift, 1, 0)
        base = {":": ";", "_": "-"}.get(char, char.lower())
        key = x11.XKeysymToKeycode(display, ord(base))
        keys.XTestFakeKeyEvent(display, key, 1, 0)
        keys.XTestFakeKeyEvent(display, key, 0, 0)
        if shifted:
            keys.XTestFakeKeyEvent(display, shift, 0, 0)
        x11.XFlush(display)
        time.sleep(0.015)


def click(label):
    if not control(label, ("button", "toggle button")).do_action(0):
        raise RuntimeError("Could not activate " + label)
    time.sleep(0.2)


def pairing_code():
    control("Continue in browser", "button")
    _, text = find_accessible(
        "device code", ("static", "paragraph", "text"), lambda name: re.fullmatch("[A-F0-9]{12}", name.strip())
    )
    return text.strip()


def pair_with_web(vault):
    # The parent owns a synthetic account. Exchange the fixture inputs over private pipes.
    request = json.loads(sys.stdin.readline())
    with running(vault):
        click("Use local profile")
        click("Connect to a server")
        fill("Vault server URL", request["sync"], "entry")
        click("Continue")
        print(pairing_code(), flush=True)
        fill("Master password", request["password"])
        click("Unlock")
        control("Synthetic login", "button", prefix=True)
        click("New item")
        fill("Title", "nativecopy", "entry")
        click("Save")
        control("nativecopy", "heading")
        print("Native item saved", flush=True)
        # Only after Chromium sees nativecopy does it send the reply.
        control("webreply", "button", prefix=True)
    with running(vault):
        fill("Master password", request["password"])
        click("Unlock")
        control("nativecopy", "button", prefix=True)
        click("Settings")
        click("Change master password")
        fill("Master password", request["password"])
        fill("New master password", request["next"])
        fill("Repeat master password", request["next"])
        click("Change master password")
        control("Master password changed.", ("static", "paragraph", "status bar"))
        click("Settings")
        click("New item")
        fill("Title", "nativeupdate", "entry")
        click("Save")
        control("nativeupdate", "heading")
        control("Synced", ("static", "paragraph", "status bar"))
    print("Ready for offline restart", flush=True)
    if sys.stdin.readline().strip() != "offline":
        raise RuntimeError("The fixture did not stop the sync service")
    with running(vault):
        fill("Master password", request["next"])
        click("Unlock")
        control("nativeupdate", "button", prefix=True)
        for name in ("firstoffline", "secondoffline"):
            click("New item")
            fill("Title", name, "entry")
            click("Save")
            control(name, "heading")
        control("Offline · 2", ("static", "paragraph", "status bar"))
    with running(vault):
        fill("Master password", request["next"])
        click("Unlock")
        control("firstoffline", "button", prefix=True)
        control("secondoffline", "button", prefix=True)
        control("Offline · 2", ("static", "paragraph", "status bar"))
        print("Queue reopened", flush=True)
        if sys.stdin.readline().strip() != "online":
            raise RuntimeError("The fixture did not start the sync service")
        click("Sync now")
        control("Synced", ("static", "paragraph", "status bar"))


if __name__ == "__main__":
    if not Path(os.environ["HOME"]).name.startswith("vault-desktop-"):
        raise RuntimeError("Launch through desktop.sh")
    subprocess.run([
        "gdbus", "call", "-e", "-d", "org.a11y.Bus", "-o", "/org/a11y/bus",
        "-m", "org.freedesktop.DBus.Properties.Set", "org.a11y.Status", "IsEnabled", "<true>",
    ], check=True)
    registry = next(p for p in ("/usr/libexec/at-spi2-registryd", "/usr/lib/at-spi2-core/at-spi2-registryd") if Path(p).exists())
    with running(registry):
        time.sleep(0.5)
        Atspi.init()
        x11 = ctypes.CDLL("libX11.so.6")
        keys = ctypes.CDLL("libXtst.so.6")
        x11.XOpenDisplay.restype = ctypes.c_void_p
        display = ctypes.c_void_p(x11.XOpenDisplay(None))
        if not display:
            raise RuntimeError("No private X display")
        vault = "apps/vault/src-tauri/target/debug/rezics-vault"
        if sys.argv[1:] == ["--pair"]:
            pair_with_web(vault)
            sys.exit(0)
        password = secrets.token_hex(12)
        with running(vault):
            click("Use local profile")
            fill("New master password", password)
            fill("Repeat master password", password)
            click("Create a local profile")
            _, recovery = find_accessible(
                "recovery code", ("static", "paragraph", "text", "section"), lambda text: text.strip().startswith("RV1-")
            )
            click("I saved the code")
            fill("Last four characters", recovery.strip()[-4:])
            click("Confirm recovery code")
            control("Create your first vault", "heading")
        with running(vault):
            fill("Master password", password)
            click("Unlock")
            control("Create your first vault", "heading")
            click("Lock")
            control("Unlock", "button")
        print("Passed · Linux Tauri local profile, process restart, unlock and lock")
