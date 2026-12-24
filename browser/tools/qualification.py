"""Verify local development receipts and dispatch typed native results."""

import json
import re
import subprocess

from artifacts import digest
from branding import release
from updates.check import version


def verified(receipt, target, cpus, suffix):
    data = json.loads(receipt.read_text())
    version(data["chromium"]["tag"])
    release(data["version"])
    if (data["target"] != target or data["cpu"] not in cpus or data["channel"] != "local-development"
            or data["modified"] is not False or not re.fullmatch(r"[\w.-]+" + re.escape(suffix), data["artifact"])
            or not all(re.fullmatch("[a-f0-9]{40}", sha) for sha in (data["source"], data["chromium"]["commit"]))):
        raise ValueError(f"Expected a clean {target} development build for this platform")
    artifact = receipt.parent / data["artifact"]
    if artifact.is_symlink() or not artifact.is_file() or digest(artifact) != data["sha256"]:
        raise ValueError("Artifact does not match the local build receipt")
    return artifact, data


def dispatch(gh, env, data):
    # Send only typed metadata. Local paths, logs, build products and errors stay on the host.
    subprocess.run(
        [gh, "workflow", "run", "browser-native-result.yml", "--repo", "rezics/rezics-next",
         "--ref", "dev", "--json"], env=env, input=json.dumps(data), text=True, check=True,
    )
