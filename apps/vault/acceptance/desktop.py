"""Exercise the packaged webview and SQLite store inside desktop.sh's disposable X server."""

import ctypes
import os
import secrets
import subprocess
import time
from contextlib import contextmanager
from pathlib import Path

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi


@contextmanager
def running(binary):
    process = subprocess.Popen([binary])
    try:
        yield process
    finally:
        process.terminate()
        process.wait(timeout=10)


def nodes(node):
    yield node
    for index in range(node.get_child_count()):
        yield from nodes(node.get_child_at_index(index))


def control(label, role):
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        for item in nodes(Atspi.get_desktop(0)):
            if item.get_role_name() == role and item.get_name() == label:
                return item
        time.sleep(0.2)
    raise RuntimeError("Missing control " + label)


def fill(label, value):
    field = control(label, "password text")
    if not field.grab_focus():
        raise RuntimeError("Could not focus " + label)
    time.sleep(0.2)
    for char in value:
        key = x11.XKeysymToKeycode(display, ord(char))
        keys.XTestFakeKeyEvent(display, key, 1, 0)
        keys.XTestFakeKeyEvent(display, key, 0, 0)
        x11.XFlush(display)
        time.sleep(0.015)


def click(label):
    if not control(label, "button").do_action(0):
        raise RuntimeError("Could not activate " + label)
    time.sleep(0.2)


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
        password = secrets.token_hex(12)
        with running(vault):
            fill("New master password", password)
            fill("Repeat master password", password)
            click("Create a local profile")
            click("I saved the code")
            control("Create your first vault", "heading")
        with running(vault):
            fill("Master password", password)
            click("Unlock")
            control("Create your first vault", "heading")
            click("Lock")
            control("Unlock", "button")
        print("Passed · Linux Tauri local profile, process restart, unlock and lock")
