"""Build a Stable candidate from trusted product sources without changing the pin."""

import argparse
import os
from pathlib import Path
import re
import shutil
import sys

import browser
from desktop_upgrade import upgrade
from qualification import dispatch
from updates.check import TAGS, check, fetch, version


def resolve(requested):
    if requested:
        version(requested)
        revision = fetch(f"{TAGS}{requested}?format=JSON")["commit"]
        if not re.fullmatch("[a-f0-9]{40}", revision):
            raise ValueError("Invalid upstream tag revision")
        return requested, revision
    report = {"releases": {}}
    if check(report) != "ready":
        return None
    return report["candidate"], report["revision"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    browser.android_options(parser)
    parser.add_argument("--upgrade-from", type=Path, help="Check a desktop upgrade from a local build.json")
    parser.add_argument("--jobs", type=int, default=12)
    parser.add_argument("--version", help="Reproduce an exact tag instead of checking for a newer Stable")
    parser.add_argument("--report", action="store_true", help="Send the outcome to the dev issue workflow")
    parser.set_defaults(command="build", archive=True)
    args = parser.parse_args()
    if args.android_cpu and not args.android:
        parser.error("--android-cpu requires --android")
    if args.android and args.upgrade_from:
        parser.error("Run android_upgrade.py separately on a fresh emulator")
    if args.jobs < 1 or (args.android and sys.platform != "linux"):
        parser.error("Use at least one job and build Android on Linux")
    gh = shutil.which("gh")
    if args.report and not gh:
        parser.error("Reporting requires the GitHub CLI")
    env = os.environ.copy()
    for name in ("GH_TOKEN", "GITHUB_TOKEN"):
        os.environ.pop(name, None)
    source = browser.git(browser.REPO, "rev-parse", "HEAD")

    def clean():
        return (browser.git(browser.REPO, "rev-parse", "HEAD") == source and
                not browser.git(browser.REPO, "status", "--porcelain"))

    if not clean():
        parser.error("Use a clean checkout of the trusted product sources")
    candidate = resolve(args.version)
    if candidate is None:
        return
    tag, revision = candidate
    if args.android:
        args.android_cpu = args.android_cpu or "arm64"
        target = "android-" + browser.ANDROID_CPUS[args.android_cpu]
    else:
        target = {"linux": "linux", "win32": "win", "darwin": "mac"}[sys.platform]
    data = {"source": source, "target": target, "tag": tag, "upstream": revision}

    def stage(name):
        data["outcome"] = name
        print(f"{target} {tag} {name}", flush=True)

    src = browser.prepare(args.android)
    try:
        stage("sync")
        marker = src.parent / "synced"
        if (not marker.exists() or marker.read_text().strip() != f"{tag} {revision}" or
                not src.exists() or browser.git(src, "rev-parse", "HEAD") != revision):
            browser.sync(src, args.android, tag, revision, stage)
        receipt = browser.build(src, args, tag, revision, stage)
    except Exception:
        if args.report and clean():
            dispatch(gh, env, data)
        raise
    if not clean():
        raise RuntimeError("Product checkout changed during compilation. Discard the result.")
    stage("built")
    if args.report:
        dispatch(gh, env, data)
    if args.upgrade_from:
        upgrade(args.upgrade_from, receipt, gh if args.report else None, env)


if __name__ == "__main__":
    main()
