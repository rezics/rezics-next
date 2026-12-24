"""Package a trusted native development archive as an unsigned Fedora preview."""

import argparse
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import tarfile
import tempfile

from artifacts import NOTICES, digest, require
from browser import ROOT, WORK
from desktop import entry
from qualification import verified

NAME = "rezics-browser-preview"
FILENAME = re.compile(rf"{NAME}-((?:[0-9]+\.){{3}}[0-9]+)-([1-9][0-9]*)\.(x86_64|aarch64)\.rpm")
EXECUTABLES = {"chrome", "chrome_crashpad_handler", "rezics-browser-agent", "rezics-browser-remote"}


def stage(archive, receipt, data, sources):
    def regular(member, directory):
        path = Path(member.name)
        if (not path.parts or path.parts[0] != "rezics-browser" or ".." in path.parts
                or not (member.isdir() or member.isfile())):
            raise ValueError("Expected ordinary files in a Linux browser archive")
        mode = 0o755 if member.isdir() or str(path.relative_to("rezics-browser")) in EXECUTABLES else 0o644
        return tarfile.data_filter(member, directory).replace(mode=mode)

    with tarfile.open(archive, "r:gz") as bundle:
        bundle.extractall(sources, filter=regular)
    runtime = sources / "rezics-browser"
    require(runtime, [*EXECUTABLES, "resources.pak", "icudtl.dat", "locales/en-US.pak",
                      "NativeMessagingHosts/org.rezics.browser.agent.json",
                      "NativeMessagingHosts/org.rezics.browser.remote.json"])
    # Use Chromium's user namespace sandbox. Never install a privileged helper.
    (runtime / "chrome_sandbox").unlink()
    (runtime / "desktop.py").unlink()
    (runtime / "rezics-browser.svg").rename(sources / "mark.svg")
    launcher = sources / "org.rezics.browser.desktop"
    launcher.write_bytes(entry())
    subprocess.run(["desktop-file-validate", launcher], check=True)
    for name in NOTICES:
        path = receipt.parent / name
        if path.is_symlink() or not path.is_file() or digest(path) != data.get("notices", {}).get(name):
            raise ValueError(f"Missing or modified {name}. Rebuild the native archive.")
        shutil.copyfile(path, sources / name)
    (sources / "build.json").write_text(json.dumps(data, indent=2) + "\n")


def verify_payload(rpm, sources):
    """Require SHA-256 parity even when the distribution changes its build hooks."""
    runtime = sources / "rezics-browser"
    expected = {f"/usr/lib64/rezics-browser/{path.relative_to(runtime)}": digest(path)
                for path in runtime.rglob("*") if path.is_file()}
    expected.update({f"/usr/share/licenses/{NAME}/{name}": digest(sources / name) for name in NOTICES})
    expected[f"/usr/share/doc/{NAME}/build.json"] = digest(sources / "build.json")
    expected["/usr/share/applications/org.rezics.browser.desktop"] = digest(sources / "org.rezics.browser.desktop")
    expected["/usr/share/icons/hicolor/scalable/apps/org.rezics.browser.svg"] = digest(sources / "mark.svg")
    rows = subprocess.check_output(["rpm", "-qp", "--queryformat",
                                    "[%{FILENAMES}\\t%{FILEDIGESTS}\\n]", rpm], text=True)
    actual = dict(row.split("\t") for row in rows.splitlines() if not row.endswith("\t"))
    if expected != actual:
        raise ValueError("RPM contents differ from the staged build")


def package(receipt, release):
    cpu = platform.machine()
    if platform.system() != "Linux" or cpu not in ("x86_64", "aarch64") or os.geteuid() == 0:
        raise ValueError("Use an unprivileged native Linux builder")
    if not 1 <= release <= 2147483647:
        raise ValueError("Use a positive RPM release number")
    archive, data = verified(receipt, "linux", {cpu}, ".tar.gz")
    tag = data["chromium"]["tag"]
    product = data["version"]
    output = WORK / "packages"
    if not re.fullmatch(r"[/a-zA-Z0-9_.+-]+", str(output)):
        raise ValueError("Use a simple absolute REZICS_BROWSER_WORK path for RPM macros")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as directory:
        top = Path(directory)
        sources = top / "SOURCES"
        sources.mkdir()
        stage(archive, receipt, data, sources)
        subprocess.run(["rpmbuild", "-bb", "--define", f"_topdir {top}",
                        "--define", f"_tmppath {top}", "--define", f"browser_version {tag}",
                        "--define", f"product_version {product}",
                        "--define", f"browser_release {release}", ROOT / "config" / f"{NAME}.spec"], check=True)
        rpm = top / "RPMS" / cpu / f"{NAME}-{tag}-{release}.{cpu}.rpm"
        verify_payload(rpm, sources)
        destination = output / rpm.name
        # A different build of the same tag must have a new release number.
        os.link(rpm, destination)
        return destination


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path, help="Trusted Linux build.json")
    parser.add_argument("--release", required=True, type=int, help="Increasing number within this Chromium tag")
    args = parser.parse_args()
    print(package(args.receipt, args.release))
