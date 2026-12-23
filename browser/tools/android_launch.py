"""Install a trusted local APK on a disposable Android emulator and verify Workspace."""

import argparse
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
import xml.etree.ElementTree as ET

from browser import WORK
from components import IDENTITY
from qualification import dispatch, verified

PACKAGE = "org.rezics.browser"
WORKSPACE_PAGE = f"chrome-extension://{IDENTITY['workspace']['id']}/index.html"
ABIS = {"arm64": "arm64-v8a", "x86_64": "x86_64"}


def run(*args, timeout=30, env=None):
    result = subprocess.run(args, stdout=subprocess.PIPE, text=True, env=env, timeout=timeout, check=True)
    return result.stdout.strip()


def verify(receipt):
    apk, data = verified(receipt, "android", ABIS, ".apk")
    cpu = data["cpu"]
    tag = data["chromium"]["tag"]
    tools = WORK / "android/src/third_party"
    sdk = tools / "android_sdk/public/build-tools"
    signers = [p for p in sdk.glob("*/apksigner") if re.fullmatch(r"\d+(?:\.\d+)*", p.parent.name)]
    if not signers:
        raise RuntimeError("Sync the Android checkout before verifying an APK")
    signer = max(signers, key=lambda p: tuple(map(int, p.parent.name.split("."))))
    run(signer, "verify", apk, timeout=120, env={**os.environ, "JAVA_HOME": str(tools / "jdk/current")})
    info = run(tools / "android_build_tools/aapt2/cipd/aapt2", "dump", "badging", apk)
    package = next((line for line in info.splitlines() if line.startswith("package: ")), "")
    if (not package.startswith(f"package: name='{PACKAGE}' ") or f" versionName='{tag}'" not in package
            or "application-label:'REZICS Browser'" not in info.splitlines()
            or f"native-code: '{ABIS[cpu]}'" not in info.splitlines()):
        raise ValueError("Unexpected package, version, label or ABI")
    return apk, cpu, {"tag": tag, "source": data["source"], "upstream": data["chromium"]["commit"],
                      "target": f"android-{cpu}-startup"}


def screen(xml):
    # uiautomator can emit diagnostics around the XML. Never print or retain
    # the hierarchy, which could include information from another app.
    first, last = xml.find("<hierarchy"), xml.rfind("</hierarchy>")
    if first == -1 or last <= first:
        return None
    try:
        root = ET.fromstring(xml[first:last + len("</hierarchy>")])
    except ET.ParseError:
        return None
    labels = {node.get(key) for node in root.iter("node") if node.get("package") == PACKAGE
              for key in ("text", "content-desc")}
    if "Aw, Snap!" in labels and "Reload" in labels:
        return "tab-crash"
    if "Pin site" in labels and "Add server" in labels:
        return "ready"
    if "Web View" in labels and "REZICS Browser menu" in labels:
        return "web-view"
    return None


def workspace_tab(adb, tag):
    # Android sometimes exposes only the renderer surface to UI Automator.
    # Read target metadata on the disposable device without attaching to a page.
    port = run(*adb, "forward", "tcp:0", "localabstract:chrome_devtools_remote")
    if not port.isdecimal() or not 0 < int(port) < 65536:
        raise RuntimeError("ADB did not allocate a local port")

    def metadata(path):
        connection = http.client.HTTPConnection("127.0.0.1", int(port), timeout=3)
        try:
            connection.request("GET", path)
            reply = connection.getresponse()
            limit = 512 * 1024
            body = reply.read(limit + 1)
            if reply.status != 200 or len(body) > limit:
                return None
            return json.loads(body)
        finally:
            connection.close()

    try:
        version = metadata("/json/version")
        if (not isinstance(version, dict) or version.get("Android-Package") != PACKAGE
                or version.get("Browser") != f"Chrome/{tag}"):
            return None
        targets = metadata("/json/list")
        if not isinstance(targets, list) or not all(isinstance(t, dict) for t in targets):
            return None
        pages = [t for t in targets if t.get("type") == "page"]
        if len(pages) != 1 or pages[0].get("url") != "chrome://newtab/":
            return None
        title = pages[0].get("title")
        if title == "New tab · Personal":
            return "ready"
        if title == WORKSPACE_PAGE:
            return "internal-title"
        return None
    except (OSError, http.client.HTTPException, ValueError):
        return None
    finally:
        run(*adb, "forward", "--remove", f"tcp:{port}")


def crashes(adb):
    # ApplicationExitInfo includes old runs and child processes. Match only the
    # package's main process with REASON_CRASH or REASON_CRASH_NATIVE.
    history = run(*adb, "shell", "dumpsys", "activity", "exit-info", PACKAGE)
    return set(re.findall(
        rf"(?m)^\s*timestamp=([^\n]+)\n\s*process={re.escape(PACKAGE)} reason=[45] \(APP CRASH",
        history,
    ))


def launch(adb, tag, before, *, restart=False):
    started = run(*adb, "shell", "am", "start", "-W", "-a", "android.intent.action.MAIN",
                  "-c", "android.intent.category.LAUNCHER", "-p", PACKAGE, timeout=120)
    # Activity Manager can exit 0 even when it explicitly reports a timeout.
    if not re.search(rf"^Activity: {re.escape(PACKAGE)}/", started, re.M):
        raise RuntimeError("Activity Manager did not confirm the REZICS activity")
    if "Status: timeout" in started.splitlines():
        return "launch-timeout"
    if "Status: ok" not in started.splitlines():
        raise RuntimeError("Activity Manager did not confirm a successful launch")
    if restart:
        if "LaunchState: COLD" not in started.splitlines():
            raise RuntimeError("Activity Manager did not confirm a cold restart")
        print("Waiting for the restored Workspace.", flush=True)
    else:
        print("Waiting for Workspace. Resolve any first-launch prompts on the emulator.", flush=True)
    deadline = time.monotonic() + 90
    internal_titles = 0
    while time.monotonic() < deadline:
        # /dev/tty needs a terminal even when the builder is non-interactive.
        try:
            state = screen(run(*adb, "shell", "-tt", "uiautomator", "dump", "/dev/tty"))
        except subprocess.CalledProcessError as exc:
            if exc.returncode != 137:
                raise
            state = None
        if state == "web-view":
            state = workspace_tab(adb, tag)
        if crashes(adb) - before:
            return "app-crash"
        if state in ("ready", "tab-crash"):
            return state
        internal_titles = internal_titles + 1 if state == "internal-title" else 0
        time.sleep(2)
    # A loading tab can transiently show its URL. Require the known restored
    # error title across several reads at the end of the entire observation.
    if restart and internal_titles >= 3:
        return "restore-error"
    raise RuntimeError("No conclusive Workspace result. Check the emulator screen and local logs.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path, help="Path to the trusted archive's build.json")
    parser.add_argument("--emulator", required=True, help="Serial of a fresh, disposable emulator")
    parser.add_argument("--report", action="store_true", help="Report a confirmed result to the dev issue workflow")
    args = parser.parse_args()
    if not re.fullmatch(r"emulator-\d+", args.emulator):
        parser.error("Select a local disposable Android emulator explicitly")
    gh = shutil.which("gh")
    if args.report and not gh:
        parser.error("Reporting requires the GitHub CLI")
    adb = ("adb", "-s", args.emulator)

    def prop(name):
        return run(*adb, "shell", "getprop", name)

    if prop("ro.kernel.qemu") != "1" or prop("sys.boot_completed") != "1":
        parser.error("Wait for a local emulator to finish booting")
    apk, cpu, data = verify(args.receipt)
    if prop("ro.product.cpu.abi") != ABIS[cpu]:
        parser.error("Use the emulator's primary ABI. Translation cannot qualify a native build.")
    if run(*adb, "shell", "pm", "list", "packages", PACKAGE):
        parser.error("Use a fresh emulator. An existing install or profile will not be replaced.")
    if "chrome-command-line" in run(*adb, "shell", "ls", "/data/local/tmp").splitlines():
        parser.error("Use a clean emulator without Chromium command-line overrides")
    if "Success" not in run(*adb, "install", apk, timeout=240).splitlines():
        raise RuntimeError("APK installation failed")
    before = crashes(adb)
    outcome = launch(adb, data["tag"], before)
    if outcome == "ready":
        print("Workspace opened. Backgrounding and restarting the disposable browser.", flush=True)
        run(*adb, "shell", "input", "keyevent", "KEYCODE_HOME")
        time.sleep(2)
        run(*adb, "shell", "am", "force-stop", PACKAGE)
        outcome = launch(adb, data["tag"], before, restart=True)
    print(f"Android {cpu} {data['tag']} {outcome}", flush=True)
    if args.report:
        dispatch(gh, os.environ.copy(), {**data, "outcome": outcome})
    if outcome != "ready":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
