"""Rehearse a signed DNF update between two trusted local Fedora snapshots."""

import argparse
import os
from pathlib import Path
import platform
import select
import shutil
import sqlite3
import subprocess
import tempfile

from artifacts import digest
from browser import WORK
from linux_rpm import FILENAME, NAME
from updates.check import version

INSTALL = ("bin/rezics-browser", "lib64/rezics-browser", "share/applications/org.rezics.browser.desktop",
           "share/icons/hicolor/scalable/apps/org.rezics.browser.svg", f"share/doc/{NAME}", f"share/licenses/{NAME}")
CONFIG = """[preview]
name=REZICS Browser preview
baseurl=file:///snapshot
gpgkey=file:///signer.asc
enabled=1
pkg_gpgcheck=1
repo_gpgcheck=1
skip_if_unavailable=0
includepkgs=rezics-browser-preview
"""


def release(repo):
    rpm, = repo.glob("*.rpm")
    match = FILENAME.fullmatch(rpm.name)
    if not match or match[3] != platform.machine() or not rpm.is_file() or rpm.is_symlink():
        raise ValueError("Expected a single native preview RPM in each snapshot")
    return match[1], int(match[2])


def isolate(root, key):
    # A writable overlay on /usr alone would inherit host-owned database locks.
    # Give RPM its own snapshot and DNF an empty history. Inherit installed
    # dependencies and triggers, never the host's network or user directories.
    for directory in ["var", "dnf", "rpm", "work", *[Path("usr", path).parent for path in INSTALL]]:
        (root / directory).mkdir(exist_ok=True, parents=True)
    db = "/usr/lib/sysimage/rpm/rpmdb.sqlite"
    source = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    target = sqlite3.connect(root / "rpm/rpmdb.sqlite")
    try:
        source.backup(target)
    finally:
        source.close()
        target.close()
    (root / "preview.repo").write_text(CONFIG)
    return [
        "bwrap", "--new-session", "--unshare-all", "--die-with-parent", "--uid", "0", "--gid", "0",
        "--overlay-src", "/usr", "--overlay", root / "usr", root / "work", "/usr",
        "--bind", root / "rpm", "/usr/lib/sysimage/rpm", "--bind", root / "dnf", "/usr/lib/sysimage/libdnf5",
        "--overlay-src", "/etc", "--tmp-overlay", "/etc",
        "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
        "--symlink", "usr/bin", "/bin", "--symlink", "usr/sbin", "/sbin",
        "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp", "--tmpfs", "/run", "--tmpfs", "/root",
        "--bind", root / "var", "/var", "--ro-bind", root / "preview.repo", "/repos/preview.repo",
        "--ro-bind", key, "/signer.asc", "--clearenv", "--setenv", "PATH", "/usr/bin:/bin:/usr/sbin",
        "--setenv", "HOME", "/root", "--setenv", "LANG", "C.UTF-8", "--chdir", "/",
    ]


def transaction(sandbox, repo, action):
    print(f"DNF {action} {NAME}", flush=True)
    command = [*sandbox, "--ro-bind", repo, "/snapshot", "dnf5", "--no-plugins", "--setopt=reposdir=/repos",
               "--setopt=install_weak_deps=0", "--setopt=clean_requirements_on_remove=0", "--repo=preview",
               "--refresh", "--assumeyes", action, NAME]
    subprocess.run(command, check=True, timeout=240)
    query = [*sandbox, "rpm", "-q", "--queryformat", "%{VERSION}-%{RELEASE}", NAME]
    result = subprocess.run(query, text=True, capture_output=True, timeout=30)
    if action == "remove":
        if result.returncode != 1 or "is not installed" not in result.stdout:
            raise RuntimeError("Preview still registered or RPM query failed")
        return
    tag, number = release(repo)
    if result.returncode or result.stdout != f"{tag}-{number}":
        raise RuntimeError("Expected release was not installed")
    subprocess.run([*sandbox, "rpm", "-V", NAME], check=True, timeout=60)


def rehearse(root, previous, current, key):
    before, first = release(previous)
    after, second = release(current)
    if (version(before), first) >= (version(after), second):
        raise ValueError("Expected a newer Chromium tag or package release")
    if not key.read_bytes().startswith(b"-----BEGIN PGP PUBLIC KEY BLOCK-----"):
        raise ValueError("Provide the trusted armored public certificate")
    sandbox = isolate(root, key)
    transaction(sandbox, previous, "install")
    home = root / "home"
    home.mkdir()
    profile = home / "profile"
    binary = root / "usr" / INSTALL[0]
    env = {"HOME": str(home), "LANG": "C.UTF-8", "PATH": os.environ["PATH"]}
    script = Path(__file__).with_name("desktop_upgrade.mjs")
    command = ["node", script, profile, binary, before, binary, after, "--installed"]
    with subprocess.Popen(command, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as child:
        try:
            if not select.select([child.stdout], [], [], 240)[0] or child.stdout.readline() != "closed\n":
                raise RuntimeError("Could not establish a closed, working baseline")
            transaction(sandbox, current, "upgrade")
            outcome, _ = child.communicate("installed\n", timeout=240)
            if child.returncode or outcome.strip() != "upgraded":
                raise RuntimeError("The upgraded browser failed profile verification")
        finally:
            if child.poll() is None:
                child.kill()

    def files():
        return {p.relative_to(profile): digest(p) for p in profile.rglob("*") if p.is_file() and not p.is_symlink()}

    protected = files()
    transaction(sandbox, current, "remove")
    if not protected or protected != files() or any(os.path.lexists(root / "usr" / path) for path in INSTALL):
        raise RuntimeError("Removal changed profile data or left installation files")
    print(f"Verified installation, upgrade {before}-{first} to {after}-{second}, and removal")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--upgrade-from", type=Path, required=True, help="Earlier signed repository directory")
    parser.add_argument("current", type=Path, help="New signed repository directory")
    parser.add_argument("--key", type=Path, required=True, help="Independently trusted public certificate")
    args = parser.parse_args()
    if os.geteuid() == 0 or not shutil.which("bwrap"):
        parser.error("Run as an ordinary Fedora user with bubblewrap installed")
    WORK.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=WORK, prefix="dnf-") as directory:
        rehearse(Path(directory), args.upgrade_from.resolve(), args.current.resolve(), args.key.resolve())
