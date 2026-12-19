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

chord = [x11.XKeysymToKeycode(display, x11.XStringToKeysym(name)) for name in (b"Alt_L", b"Shift_L", b"v")]
for key in chord:
    keys.XTestFakeKeyEvent(display, key, 1, 15)
for key in reversed(chord):
    keys.XTestFakeKeyEvent(display, key, 0, 15)
x11.XCloseDisplay(display)
