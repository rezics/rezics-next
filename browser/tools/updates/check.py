"""Read-only Chromium Stable discovery and patch preflight."""

import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
PLATFORMS = ("Linux", "Windows", "Mac", "Android")
DASH = "https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform={}&num=1"
TAGS = "https://chromium.googlesource.com/chromium/src/+/refs/tags/"


def version(value):
    if not re.fullmatch(r"(?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){3}", value):
        raise ValueError("Expected a four-part Chromium version")
    return tuple(map(int, value.split(".")))


def fetch(url):
    for delay in (2, 5, None):
        try:
            with urlopen(url, timeout=20) as response:
                return json.loads(response.read().removeprefix(b")]}'\n"))
        except (URLError, TimeoutError, json.JSONDecodeError):
            if delay is None:
                raise
            time.sleep(delay)


def check(report):
    pin = (ROOT / "chromium.pin").read_text().strip()
    pinned = version(pin)
    report["pin"] = pin
    hashes = {}
    for platform in PLATFORMS:
        report["stage"] = f"{platform} Stable discovery"
        release, = fetch(DASH.format(platform))
        if release["platform"] != platform or release["channel"] != "Stable":
            raise ValueError(f"Unexpected channel or platform for {platform}")
        value = release["version"]
        version(value)
        revision = release["hashes"]["chromium"]
        if not re.fullmatch("[a-f0-9]{40}", revision) or hashes.setdefault(value, revision) != revision:
            raise ValueError(f"Missing or inconsistent Chromium revision for {value}")
        report["releases"][platform] = value
        print(f"{platform} Stable {value} ({revision})")

    candidate = max(hashes, key=version)
    if version(candidate) <= pinned:
        print(f"Keeping {pin}. Latest Stable across all platforms is {candidate}.")
        return "current"

    report.update(stage="upstream tag verification", candidate=candidate, revision=hashes[candidate])
    if fetch(f"{TAGS}{candidate}?format=JSON")["commit"] != hashes[candidate]:
        raise ValueError(f"ChromiumDash and refs/tags/{candidate} disagree")

    report["stage"] = "ordered patch check"
    subprocess.run(
        [sys.executable, "tools/browser.py", "check", "--version", candidate],
        cwd=ROOT, check=True, timeout=20 * 60,
    )
    return "ready"


if __name__ == "__main__":
    report = {"stage": "pin validation", "releases": {}}
    status = "failed"
    try:
        status = check(report)
    finally:
        print(f"Stable check {status} at {report['stage']}")
        if output := os.environ.get("GITHUB_OUTPUT"):
            with open(output, "a") as stream:
                print(f"status={status}", file=stream)
                print(f"report={json.dumps(report)}", file=stream)
