"""Check a trusted APK update on a fresh disposable Android emulator."""

import os
from pathlib import Path
import re
import shutil
import subprocess

from android_launch import (PACKAGE, WORKSPACE_PAGE, crashes, debug_port, install, launch,
                            options, run, stop, verify, workspace_tab)
from artifacts import digest
from components import IDENTITY
from qualification import dispatch
from updates.check import version

VAULT_PAGE = f"chrome-extension://{IDENTITY['vault']['id']}/index.html"


def installed(adb, apk):
    # Same-tag product builds have the same version name and package ID.
    path = run(*adb, "shell", "pm", "path", PACKAGE).removeprefix("package:")
    if (not re.fullmatch(r"/data/app/[a-zA-Z0-9_./=+~-]+/base\.apk", path)
            or run(*adb, "shell", "sha256sum", path, timeout=90).split()[0] != digest(apk)):
        raise RuntimeError("The emulator does not have the expected APK")


def inspect(adb, helper, tag, before, *, restart):
    if launch(adb, tag, before, restart=restart) != "ready":
        raise RuntimeError("Launch failed. Qualify startup separately.")
    with debug_port(adb) as port:
        if workspace_tab(port, tag) != "ready":
            raise RuntimeError("Expected a single REZICS Workspace on the verified build")
        print(port, file=helper.stdin, flush=True)
        outcome = helper.stdout.readline().strip()
    if crashes(adb) - before or outcome not in ("ok", "workspace", "account", "vault"):
        raise RuntimeError("Inconclusive upgrade. Inspect the local emulator.")
    return outcome


def upgrade(adb, previous, before, current, after):
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Install Node.js and the Vault workspace dependencies")
    child = {k: v for k, v in os.environ.items() if k not in ("GH_TOKEN", "GITHUB_TOKEN")}
    script = Path(__file__).with_suffix(".mjs")
    with subprocess.Popen([node, script, WORKSPACE_PAGE, VAULT_PAGE], text=True, env=child,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as helper:
        install(adb, previous)
        installed(adb, previous)
        history = crashes(adb)
        for restart in (False, True):
            if inspect(adb, helper, before, history, restart=restart) != "ok":
                raise RuntimeError("Baseline could not restore its own profile")
            stop(adb)
        installed(adb, previous)
        print("Baseline restored. Updating the same disposable profile.", flush=True)
        install(adb, current, replace=True)
        installed(adb, current)
        result = inspect(adb, helper, after, history, restart=True)
        helper.stdin.close()
        if helper.wait(timeout=15):
            raise RuntimeError("Upgrade helper did not shut down cleanly")
    return "upgraded" if result == "ok" else result


def main():
    args = options(upgrade=True)
    cpu, data = args.cpu, args.data
    old, previous_cpu, previous = verify(args.upgrade_from)
    before, after = previous["tag"], data["tag"]
    if (cpu != previous_cpu or version(before) > version(after)
            or (before == after and previous["source"] == data["source"])):
        raise ValueError("Choose a different baseline with the same ABI without downgrading Chromium")
    print(f"Checking Android {cpu} {before} to {after}", flush=True)
    result = upgrade(args.adb, old, before, args.apk, after)
    print(f"Android {cpu} {after} {result}", flush=True)
    if args.gh:
        dispatch(args.gh, os.environ.copy(), {
            **data, "target": "android-upgrade", "cpu": cpu, "outcome": result,
            "previous_tag": before, "previous_source": previous["source"],
        })
    if result != "upgraded":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
