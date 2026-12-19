"""Send the configured action to Chromium in the fixture's private X server."""

import ctypes
import os
from pathlib import Path

if not Path(os.environ["XAUTHORITY"]).parent.name.startswith("xvfb-run."):
    raise RuntimeError("Run through xvfb-run")

x11 = ctypes.CDLL("libX11.so.6")
keys = ctypes.CDLL("libXtst.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
display = ctypes.c_void_p(x11.XOpenDisplay(None))
if not display:
    raise RuntimeError("No private X display")

root = x11.XDefaultRootWindow(display)
# Xvfb has no window manager to focus the foreground browser window.
x11.XWarpPointer(display, 0, root, 0, 0, 0, 0, 320, 240)
actual = ctypes.c_ulong()
child = ctypes.c_ulong()
coords = [ctypes.c_int() for _ in range(5)]
x11.XQueryPointer(display, root, ctypes.byref(actual), ctypes.byref(child), *(ctypes.byref(v) for v in coords))
if not child.value:
    raise RuntimeError("Missing browser window")
x11.XSetInputFocus(display, child, 2, 0)
x11.XSync(display, 0)
chord = [x11.XKeysymToKeycode(display, x11.XStringToKeysym(name)) for name in (b"Alt_L", b"Shift_L", b"v")]
for key in chord:
    keys.XTestFakeKeyEvent(display, key, 1, 15)
for key in reversed(chord):
    keys.XTestFakeKeyEvent(display, key, 0, 15)
x11.XSync(display, 0)
x11.XCloseDisplay(display)
