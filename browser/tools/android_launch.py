"""Install a trusted local APK on a disposable Android emulator and verify Workspace."""

import argparse
from contextlib import contextmanager
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time

from android_ui import PACKAGE, activate_vault, run, screen
from browser import WORK
from components import IDENTITY
from qualification import dispatch, verified

WORKSPACE_PAGE = f"chrome-extension://{IDENTITY['workspace']['id']}/index.html"
VAULT_PAGE = f"chrome-extension://{IDENTITY['vault']['id']}/index.html"
ABIS = {"arm64": "arm64-v8a", "x86_64": "x86_64"}


def verify(receipt):
    apk, data = verified(receipt, "android", ABIS, ".apk")
    cpu = data["cpu"]
    tag = data["chromium"]["tag"]
    product = data["version"]
    tools = WORK / "android/src/third_party"
    sdk = tools / "android_sdk/public/build-tools"
    signers = [p for p in sdk.glob("*/apksigner") if re.fullmatch(r"\d+(?:\.\d+)*", p.parent.name)]
    if not signers:
        raise RuntimeError("Sync the Android checkout before verifying an APK")
    signer = max(signers, key=lambda p: tuple(map(int, p.parent.name.split("."))))
    run(signer, "verify", apk, timeout=120, env={**os.environ, "JAVA_HOME": str(tools / "jdk/current")})
    info = run(tools / "android_build_tools/aapt2/cipd/aapt2", "dump", "badging", apk)
    package = next((line for line in info.splitlines() if line.startswith("package: ")), "")
    if (not package.startswith(f"package: name='{PACKAGE}' ") or f" versionName='{product}'" not in package
            or "application-label:'REZICS Browser'" not in info.splitlines()
            or f"native-code: '{ABIS[cpu]}'" not in info.splitlines()):
        raise ValueError("Unexpected package, version, label or ABI")
    return apk, cpu, {"tag": tag, "source": data["source"], "upstream": data["chromium"]["commit"],
                      "target": f"android-{cpu}-startup"}


@contextmanager
def debug_port(adb):
    port = run(*adb, "forward", "tcp:0", "localabstract:chrome_devtools_remote")
    if not port.isdecimal() or not 0 < int(port) < 65536:
        raise RuntimeError("ADB did not allocate a local port")
    try:
        yield port
    finally:
        run(*adb, "forward", "--remove", f"tcp:{port}")


def workspace_tab(port, tag):
    # Android sometimes exposes only the renderer surface to UI Automator.
    # Read target metadata on the disposable device without attaching to a page.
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
    dismissed = set()
    while time.monotonic() < deadline:
        # /dev/tty needs a terminal even when the builder is non-interactive.
        try:
            state = screen(run(*adb, "shell", "-tt", "uiautomator", "dump", "/dev/tty"))
        except subprocess.CalledProcessError as exc:
            if exc.returncode != 137:
                raise
            state = None
        if isinstance(state, tuple) and state not in dismissed:
            dismissed.add(state)
            run(*adb, "shell", "input", "tap", *map(str, state))
        elif state == "web-view":
            with debug_port(adb) as port:
                state = workspace_tab(port, tag)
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


def check_fill(adb, tag):
    """Exercise the native extension menu without exporting the test credentials."""
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Install Node.js and the Vault workspace dependencies")
    script = Path(__file__).with_name("android_fill.mjs")
    child = {k: v for k, v in os.environ.items() if k not in ("GH_TOKEN", "GITHUB_TOKEN", "DEBUG", "PWDEBUG")}
    before = crashes(adb)
    with debug_port(adb) as port:
        if workspace_tab(port, tag) != "ready":
            raise RuntimeError("Expected one Workspace tab on the verified APK")
        with subprocess.Popen([node, script, port, WORKSPACE_PAGE, VAULT_PAGE], text=True,
                              stdout=subprocess.PIPE, env=child) as helper:
            try:
                for phase in ("workspace", "manager", "other", "block", "reload", "confirm", "recover", "signup", "retry", "returning"):
                    if helper.stdout.readline().strip() != phase:
                        raise RuntimeError(f"Vault fixture did not reach {phase}")
                    print(f"Android Vault action · {phase}", flush=True)
                    activate_vault(adb, phase)
                if helper.stdout.readline().strip() != "verified" or helper.wait(timeout=15):
                    raise RuntimeError("Vault could not confirm a single fill without submission")
            finally:
                if helper.poll() is None:
                    helper.kill()
    if crashes(adb) - before:
        raise RuntimeError("App crash while checking Vault")
    print("Android Vault site controls, document change, recovery, sign-up, retry and sign-in verified.", flush=True)


def check_reader(adb, tag):
    """Revoke the fixture grants, interrupt the process and check a fresh request."""
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Install Node.js and the Vault workspace dependencies")

    def exercise(phase):
        with debug_port(adb) as port:
            if workspace_tab(port, tag) != "ready":
                raise RuntimeError("Expected one Workspace tab on the verified APK")
            script = Path(__file__).with_name("reader.mjs")
            subprocess.run([node, script, "--android", port, phase], timeout=300, check=True)

    before = crashes(adb)
    exercise("review")
    # Do not background first. That would hide a delayed preference write.
    run(*adb, "shell", "am", "force-stop", PACKAGE)
    if launch(adb, tag, before, restart=True) != "ready":
        raise RuntimeError("Workspace did not reopen after revocation")
    exercise("restart")
    if crashes(adb) - before:
        raise RuntimeError("App crash while checking site revocation")


def options(upgrade=False):
    parser = argparse.ArgumentParser(description="Check an APK upgrade on a disposable emulator." if upgrade else __doc__)
    parser.add_argument("receipt", type=Path, help="Path to the trusted archive's build.json")
    if upgrade:
        parser.add_argument("--upgrade-from", type=Path, required=True, help="Earlier trusted Android build.json")
    else:
        parser.add_argument("--fill", action="store_true", help="Check Vault and the native site switch offline")
        parser.add_argument("--reader", action="store_true", help="Also check reader consent and revocation interactively")
    parser.add_argument("--emulator", required=True, help="Serial of a fresh, disposable emulator")
    parser.add_argument("--report", action="store_true", help="Report a confirmed result to the dev issue workflow")
    args = parser.parse_args()
    if not re.fullmatch(r"emulator-\d+", args.emulator):
        parser.error("Select a local disposable Android emulator explicitly")
    gh = shutil.which("gh")
    if args.report and not gh:
        parser.error("Reporting requires the GitHub CLI")
    # A replacement emulator can reuse a serial. Bind this run to one transport.
    devices = run("adb", "devices", "-l")
    transport = re.findall(rf"^{re.escape(args.emulator)}\s+device\s+.*\btransport_id:(\d+)\b", devices, re.M)
    if len(transport) != 1:
        parser.error("Select one connected Android emulator with current SDK Platform-Tools")
    adb = ("adb", "-t", transport[0])

    def prop(name):
        return run(*adb, "shell", "getprop", name)

    if prop("ro.kernel.qemu") != "1" or prop("sys.boot_completed") != "1":
        parser.error("Wait for a local emulator to finish booting")
    apk, cpu, data = verify(args.receipt)
    if prop("ro.product.cpu.abi") != ABIS[cpu]:
        parser.error("Use the emulator's primary ABI. Translation cannot qualify a native build.")
    if run(*adb, "shell", "pm", "list", "packages", "-u", PACKAGE):
        parser.error("Use a fresh emulator. An existing install or profile will not be replaced.")
    if "chrome-command-line" in run(*adb, "shell", "ls", "/data/local/tmp").splitlines():
        parser.error("Use a clean emulator without Chromium command-line overrides")
    args.adb = adb
    args.gh = gh if args.report else None
    args.apk, args.cpu, args.data = apk, cpu, data
    return args


def install(adb, apk, *, replace=False):
    if "Success" not in run(*adb, "install", "-r" if replace else "-R", apk, timeout=240).splitlines():
        raise RuntimeError("APK installation failed")


def stop(adb):
    run(*adb, "shell", "input", "keyevent", "KEYCODE_HOME")
    time.sleep(2)
    run(*adb, "shell", "am", "force-stop", PACKAGE)


def main():
    args = options()
    adb, data = args.adb, args.data
    install(adb, args.apk)
    before = crashes(adb)
    outcome = launch(adb, data["tag"], before)
    if outcome == "ready":
        print("Workspace opened. Backgrounding and restarting the disposable browser.", flush=True)
        stop(adb)
        outcome = launch(adb, data["tag"], before, restart=True)
    print(f"Android {args.cpu} {data['tag']} {outcome}", flush=True)
    if args.gh:
        dispatch(args.gh, os.environ.copy(), {**data, "outcome": outcome})
    if outcome != "ready":
        raise SystemExit(1)
    if args.fill:
        check_fill(adb, data["tag"])
    if args.reader:
        check_reader(adb, data["tag"])


if __name__ == "__main__":
    main()
