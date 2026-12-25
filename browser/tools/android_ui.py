"""Native controls on the verified disposable Android emulator."""

import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "org.rezics.browser"


def run(*args, timeout=30, env=None):
    result = subprocess.run(args, stdout=subprocess.PIPE, text=True, env=env, timeout=timeout, check=True)
    return result.stdout.strip()


def nodes(xml):
    # uiautomator can emit diagnostics around the XML. Never print or retain
    # the hierarchy, which could include information from another app.
    first, last = xml.find("<hierarchy"), xml.rfind("</hierarchy>")
    if first == -1 or last <= first:
        return []
    try:
        root = ET.fromstring(xml[first:last + len("</hierarchy>")])
    except ET.ParseError:
        return []
    return [node for node in root.iter("node") if node.get("package") == PACKAGE]


def center(target):
    bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", target.get("bounds", ""))
    if bounds:
        x, y, right, bottom = map(int, bounds.groups())
        if x < right and y < bottom:
            return (x + right) // 2, (y + bottom) // 2
    return None


def screen(xml):
    elements = nodes(xml)
    labels = {node.get(key) for node in elements for key in ("text", "content-desc")}
    if "Aw, Snap!" in labels and "Reload" in labels:
        return "tab-crash"
    # Only dismiss these two native education prompts on the disposable device.
    # Never act on a system permission dialog or a label inside web content.
    prefix = PACKAGE + ":id/"
    if any(n.get("resource-id") == prefix + "notification_permission_rationale_title" for n in elements):
        targets = [n for n in elements if n.get("resource-id") == prefix + "negative_button"
                   and n.get("enabled") == "true" and n.get("clickable") == "true"]
        return center(targets[0]) if len(targets) == 1 else None
    if "A new look for easy access to your essentials" in labels:
        targets = [n for n in elements if n.get("text") == "Got it" and n.get("enabled") == "true"
                   and n.get("clickable") == "true" and n.get("resource-id", "").startswith(prefix)]
        return center(targets[0]) if len(targets) == 1 else None
    if "Pin site" in labels and "Add server" in labels:
        return "ready"
    # A toolbar marks the renderer as visible. The caller still checks
    # package, engine, single new-tab URL and title before accepting it.
    if "Web View" in labels and any(n.get("resource-id") == prefix + "menu_button" for n in elements):
        return "web-view"
    return None


def activate_vault(adb, phase):
    """Act only on identified REZICS controls for the expected offline fixture."""
    menu = {"workspace": "REZICS Workspace", "manager": "REZICS Vault"}.get(phase)
    host = "other.example.invalid" if phase in ("other", "signup", "retry", "returning") else "login.example.invalid"
    toolbar = "extensions_menu_button"
    toggle = "extensions_menu_site_settings_toggle"
    reload_button = "extensions_menu_reload_button"
    item = "extensions_menu_item_title"

    def tap(resource, *, allowed=None):
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            try:
                elements = nodes(run(*adb, "shell", "-tt", "uiautomator", "dump", "/dev/tty"))
            except subprocess.CalledProcessError as exc:
                if exc.returncode != 137:
                    raise
                continue

            def find(name, text=None):
                matches = [n for n in elements if n.get("resource-id") == PACKAGE + ":id/" + name
                           and (text is None or n.get("text") == text)]
                return matches[0] if len(matches) == 1 else None

            if menu:
                # Only the app menu can return to a draft without requesting site access.
                if resource == "menu_item_text" and find(resource, "REZICS Account") is None:
                    continue
            elif resource == toolbar:
                address = find("url_bar")
                url = address.get("text", "") if address is not None else ""
                if url.removeprefix("https://").removesuffix(". Connection is not secure") != host + "/signin":
                    continue
            else:
                switch = find(toggle)
                label = find(toggle + "_text", "Allow extensions on " + host)
                if (label is None or switch is None or switch.get("enabled") != "true"
                        or switch.get("checked") != str(allowed).lower()):
                    continue
                if resource == item and find(reload_button) is not None:
                    continue
            label = "REZICS Vault" if resource == item else menu if resource == "menu_item_text" else None
            target = find(resource, label)
            if target is None or target.get("enabled") != "true":
                continue
            point = center(target)
            if point:
                run(*adb, "shell", "input", "tap", *map(str, point))
                return
        raise RuntimeError(f"No unique native {resource} for {phase}")

    if menu:
        tap("menu_button")
        tap("menu_item_text")
        return
    tap(toolbar)
    if phase == "block":
        tap(toggle, allowed=True)
    if phase == "reload":
        tap(toggle, allowed=False)
        tap(reload_button, allowed=True)
    tap(item, allowed=phase != "block")
