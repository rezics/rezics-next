"""Install a trusted local APK on a disposable Android emulator and verify Workspace."""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
import xml.etree.ElementTree as ET

from artifacts import digest
from browser import WORK
from candidate import dispatch
from updates.check import version

PACKAGE = "org.rezics.browser"
ABIS = {"arm64": "arm64-v8a", "x86_64": "x86_64"}


def run(*args, timeout=30, env=None):
    result = subprocess.run(args, stdout=subprocess.PIPE, text=True, env=env, timeout=timeout, check=True)
    return result.stdout.strip()


def verify(receipt):
    data = json.loads(receipt.read_text())
    cpu = data["cpu"]
    tag = data["chromium"]["tag"]
    version(tag)
    if (data["target"] != "android" or cpu not in ABIS or data["channel"] != "local-development"
            or data["modified"] is not False or not re.fullmatch(r"[\w.-]+\.apk", data["artifact"])
            or not all(re.fullmatch("[a-f0-9]{40}", sha) for sha in (data["source"], data["chromium"]["commit"]))):
        raise ValueError("Expected a clean Android development build")
    apk = receipt.parent / data["artifact"]
    if apk.is_symlink() or digest(apk) != data["sha256"]:
        raise ValueError("APK does not match the local build receipt")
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
    return None


def crashes(adb):
    # ApplicationExitInfo includes old runs and child processes. Match only the
    # package's main process with REASON_CRASH or REASON_CRASH_NATIVE.
    history = run(*adb, "shell", "dumpsys", "activity", "exit-info", PACKAGE)
    return set(re.findall(
        rf"(?m)^\s*timestamp=([^\n]+)\n\s*process={re.escape(PACKAGE)} reason=[45] \(APP CRASH",
        history,
    ))


def launch(adb):
    before = crashes(adb)
    started = run(*adb, "shell", "am", "start", "-W", "-a", "android.intent.action.MAIN",
                  "-c", "android.intent.category.LAUNCHER", "-p", PACKAGE, timeout=120)
    # Activity Manager can exit 0 even when it explicitly reports a timeout.
    if not re.search(rf"^Activity: {re.escape(PACKAGE)}/", started, re.M):
        raise RuntimeError("Activity Manager did not confirm the REZICS activity")
    if "Status: timeout" in started.splitlines():
        return "launch-timeout"
    if "Status: ok" not in started.splitlines():
        raise RuntimeError("Activity Manager did not confirm a successful launch")
    print("Waiting for Workspace. Resolve any first-launch prompts on the emulator.", flush=True)
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        # /dev/tty needs a terminal even when the builder is non-interactive.
        state = screen(run(*adb, "shell", "-tt", "uiautomator", "dump", "/dev/tty"))
        if crashes(adb) - before:
            return "app-crash"
        if state:
            return state
        time.sleep(2)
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
    outcome = launch(adb)
    print(f"Android {cpu} {data['tag']} {outcome}", flush=True)
    if args.report:
        dispatch(gh, os.environ.copy(), {**data, "outcome": outcome})
    if outcome != "ready":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
