"""Register the unpacked Linux development browser for the current user."""

import argparse
import os
from pathlib import Path
import sys
import tempfile


def entry(root=None):
    system = root is None
    # The desktop file format unescapes strings once before parsing Exec.
    # Keep the field code outside the quoted executable argument.
    path = "/usr/bin/rezics-browser" if system else str(root / "chrome")
    if not path.isprintable() or "=" in path or "%" in path:
        raise ValueError("Choose an installation path without controls, '=' or '%'.")
    quoted = "".join(("\\" + ch if ch in '\\"$`' else ch) for ch in path)
    executable = quoted.replace("\\", "\\\\")
    icon = "org.rezics.browser" if system else str(root / "rezics-browser.svg").replace("\\", "\\\\")
    return f"""[Desktop Entry]
Type=Application
Name=REZICS Browser{" (Preview)" if system else ""}
GenericName=Web Browser
Exec="{executable}" -- %U
Icon={icon}
StartupWMClass=Org.rezics.browser
Terminal=false
Categories=Network;WebBrowser;
MimeType=text/html;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;x-scheme-handler/rezics-browser;
X-Rezics-Channel=local-development
""".encode("utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("install", "remove"))
    args = parser.parse_args()
    if sys.platform != "linux" or os.geteuid() == 0:
        parser.error("Run as the desktop user on Linux.")
    root = Path(__file__).resolve().parent
    home = Path(os.environ.get("XDG_DATA_HOME", ""))
    if not home.is_absolute():
        home = Path.home() / ".local/share"
    launcher = home / "applications/org.rezics.browser.desktop"
    expected = entry(root)
    if launcher.is_symlink() or (launcher.exists() and (
            not launcher.is_file() or launcher.stat().st_uid != os.geteuid() or
            launcher.read_bytes() != expected)):
        parser.error(f"Leaving a different or modified desktop entry intact: {launcher}")
    if args.action == "remove":
        launcher.unlink(missing_ok=True)
        print(f"Launcher removed. The browser and profile are unchanged: {root}")
        return
    if not (root / "rezics-browser.svg").is_file() or not (root / "chrome").is_file() or not os.access(root / "chrome", os.X_OK):
        parser.error("Run desktop.py from the unpacked browser archive.")
    if not launcher.exists():
        launcher.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=launcher.parent) as temp:
            staged = Path(temp) / launcher.name
            staged.write_bytes(expected)
            os.link(staged, launcher)
    print(f"Desktop launcher: {launcher}")


if __name__ == "__main__":
    main()
