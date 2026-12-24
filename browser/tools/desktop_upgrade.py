"""Open an offline profile created by an earlier trusted desktop archive."""

import argparse
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
from zipfile import ZipFile

from artifacts import MAC_BINARIES
from browser import WORK
from qualification import dispatch, verified
from updates.check import version

EXECUTABLE = {"linux": "chrome", "win": "chrome.exe", "mac": MAC_BINARIES / "REZICS Browser"}
OUTCOMES = {"upgraded", "workspace", "account", "vault"}


def unpack(receipt, target, directory):
    windows = target == "win"
    archive, data = verified(receipt, target, {platform.machine().lower()}, ".zip" if windows else ".tar.gz")
    directory.mkdir()
    if windows:
        with ZipFile(archive) as bundle:
            bundle.extractall(directory)
    else:
        if not hasattr(tarfile, "data_filter"):
            raise RuntimeError("Use a Python release with tarfile extraction filters")
        with tarfile.open(archive, "r:gz") as bundle:
            bundle.extractall(directory, filter="data")
    binary = directory / "rezics-browser" / EXECUTABLE[target]
    if not binary.is_file() or not binary.resolve().is_relative_to(directory):
        raise ValueError("Browser missing from the local archive")
    return binary, data


def upgrade(previous, receipt, gh, env):
    target = {"linux": "linux", "win32": "win", "darwin": "mac"}[sys.platform]
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Install Node.js and the Vault workspace dependencies")
    WORK.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="upgrade-", dir=WORK) as temp:
        root = Path(temp)
        old, base = unpack(previous, target, root / "previous")
        new, current = unpack(receipt, target, root / "current")
        before, after = base["chromium"]["tag"], current["chromium"]["tag"]
        if version(before) > version(after) or (before == after and base["source"] == current["source"]):
            raise ValueError("Choose a different baseline without downgrading Chromium")
        print(f"Checking {target} {before} ({base['source'][:12]}) to {after} ({current['source'][:12]})", flush=True)
        child = {k: v for k, v in env.items() if k not in ("GH_TOKEN", "GITHUB_TOKEN")}
        check = Path(__file__).with_suffix(".mjs")
        result = subprocess.run([node, check, root / "profile", old, before, new, after, current["version"]],
                                env=child, timeout=420, stdout=subprocess.PIPE, text=True)
    outcome = result.stdout.strip()
    if result.returncode or outcome not in OUTCOMES:
        raise RuntimeError("No conclusive profile upgrade result. Inspect the local builder.")
    print(f"Desktop upgrade {target} {outcome}", flush=True)
    if gh:
        dispatch(gh, env, {
            "target": f"{target}-upgrade", "outcome": outcome, "cpu": current["cpu"],
            "tag": after, "upstream": current["chromium"]["commit"], "source": current["source"],
            "previous_tag": before, "previous_source": base["source"],
        })
    if outcome != "upgraded":
        raise SystemExit(1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path, help="Current desktop build.json")
    parser.add_argument("--upgrade-from", type=Path, required=True, help="Earlier desktop build.json")
    parser.add_argument("--report", action="store_true", help="Dispatch a confirmed result to the dev workflow")
    args = parser.parse_args()
    gh = shutil.which("gh") if args.report else None
    if args.report and not gh:
        parser.error("Reporting requires the GitHub CLI")
    upgrade(args.upgrade_from, args.receipt, gh, os.environ.copy())


if __name__ == "__main__":
    main()
