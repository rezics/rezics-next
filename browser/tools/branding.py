"""Render local Browser inputs into the same reversible patch queue as native code."""

from contextlib import contextmanager
import json
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def release(value):
    if not isinstance(value, str) or not re.fullmatch(r"(?:0|[1-9][0-9]{0,4})(?:\.(?:0|[1-9][0-9]{0,4})){2}", value):
        raise ValueError("Expected a three-part REZICS Browser release")
    if max(map(int, value.split("."))) > 65535:
        raise ValueError("Version exceeds a Windows version field")
    return value


def product_version():
    return release(json.loads((ROOT / "apps/browser/package.json").read_text(encoding="utf-8"))["version"])


def engine_version(src):
    # Stable candidates may be newer than the repository pin. Use the same
    # checkout as Chromium's process_version target.
    fields = subprocess.check_output(["git", "show", "HEAD:chrome/VERSION"], cwd=src)
    version = re.fullmatch(rb"MAJOR=(\d+)\s+MINOR=(\d+)\s+BUILD=(\d+)\s+PATCH=(\d+)\s*", fields)
    if not version:
        raise ValueError("Unexpected Chromium version file")
    return b".".join(version.groups())


@contextmanager
def native_patches(src, patches):
    # Generate against git's upstream objects, never against a previously
    # branded working tree. Saving the exact diff also makes unpatch independent
    # of the renderer, current mark and product release.
    with tempfile.TemporaryDirectory(dir=src.parent) as tmp:
        stage = Path(tmp)
        version = product_version().encode("ascii")
        queue = []
        for patch in patches:
            if patch.name == "012-browser-release.patch":
                original = patch.read_bytes()
                patch = stage / patch.name
                tuple_version = version.replace(b".", b",") + b",0"
                stamped = original.replace(b"@REZICS_VERSION@", version)
                stamped = stamped.replace(b"@REZICS_VERSION_TUPLE@", tuple_version)
                patch.write_bytes(stamped.replace(b"@REZICS_ENGINE@", engine_version(src)))
            queue.append(patch)
        subprocess.run(["node", ROOT / "browser/tools/brand.mjs", src, stage], cwd=ROOT, check=True)
        diff = subprocess.run(["git", "diff", "--no-index", "--no-prefix", "--binary", "--no-ext-diff",
                               "a", "b"], cwd=stage, stdout=subprocess.PIPE)
        if diff.returncode != 1 or not diff.stdout.startswith(b"diff --git a/"):
            raise ValueError("Unable to prepare native Browser resources")
        resources = stage / "900-product-resources.patch"
        resources.write_bytes(diff.stdout)
        yield [*queue, resources]
