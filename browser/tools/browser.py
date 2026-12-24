"""Manage the REZICS Browser Chromium source, ordered patches and native builds."""

import argparse
import base64
import concurrent.futures
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import urlopen
from artifacts import ANDROID_CPUS, MAC_BINARIES, MAC_RESOURCES, archive
from components import components, hosts
from branding import native_patches

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
WORK = Path(os.environ.get("REZICS_BROWSER_WORK", REPO / ".temp/browser")).resolve()
DEPOT = WORK / "depot_tools"
UPSTREAM = "https://chromium.googlesource.com/chromium/src"
PIN = (ROOT / "chromium.pin").read_text().strip()
PATCHES = sorted((ROOT / "patches").glob("*.patch"))
WINDOWS = sys.platform == "win32"
MAC = sys.platform == "darwin"


def run(*args, cwd=ROOT, capture=False, **kwargs):
    return subprocess.run([str(a) for a in args], cwd=cwd, text=True, check=True,
                          stdout=subprocess.PIPE if capture else None, **kwargs).stdout


def git(path, *args):
    return run("git", *args, cwd=path, capture=True).strip()


def changes(patch):
    data = patch.read_text(encoding="utf-8")
    paths = re.findall(r"^diff --git a/(\S+) b/(\S+)$", data, re.M)
    if not paths or len(paths) != len(re.findall(r"^diff --git ", data, re.M)):
        raise ValueError(f"Expected simple Chromium source paths in {patch}")
    for pair in paths:
        for path in pair:
            if not re.fullmatch(r"[\w./+-]+", path) or path.startswith("/") or ".." in path.split("/"):
                raise ValueError(f"Unsafe source path: {path}")
    return paths


def tree_files():
    if not PATCHES:
        raise ValueError("No Chromium patches")
    return sorted({old for patch in PATCHES for old, _ in changes(patch)})


def apply(src, patches=PATCHES, reverse=False):
    for patch in patches:
        print("Reverting" if reverse else "Applying", patch.name, flush=True)
        run("git", "apply", "--whitespace=nowarn", *(["-R"] if reverse else []), patch, cwd=src)


def check(version):
    """Check exactly the upstream files touched by the patch series, even on small runners."""
    def fetch(path):
        url = f"{UPSTREAM}/+/refs/tags/{version}/{path}?format=TEXT"
        for delay in (1, 3, None):
            try:
                with urlopen(url, timeout=45) as response:
                    data = base64.b64decode(response.read(), validate=True)
                dest = src / path
                dest.parent.mkdir(exist_ok=True, parents=True)
                dest.write_bytes(data)
                return
            except (URLError, TimeoutError, ValueError) as error:
                if delay is None:
                    raise RuntimeError(f"Unable to read {url}") from error
                time.sleep(delay)

    with tempfile.TemporaryDirectory(dir=WORK) as stage:
        src = Path(stage)
        git(src, "init", "-q")
        with concurrent.futures.ThreadPoolExecutor(6) as pool:
            list(pool.map(fetch, tree_files()))
        apply(src)
        print(f"All {len(PATCHES)} patches applied to Chromium {version}")


def tool(name, *args, cwd):
    exe = shutil.which(name, path=str(DEPOT))
    if not exe:
        raise FileNotFoundError(f"Missing depot_tools command {name}. Run sync first.")
    run(exe, *args, cwd=cwd)


def bootstrap():
    rev = (ROOT / "depot_tools.pin").read_text().strip()
    if not re.fullmatch(r"[0-9a-f]{40}", rev):
        raise ValueError("Invalid depot_tools revision")
    if not DEPOT.exists():
        git(WORK, "init", "-q", str(DEPOT))
        git(DEPOT, "remote", "add", "origin", "https://chromium.googlesource.com/chromium/tools/depot_tools.git")
    if subprocess.run(["git", "rev-parse", "--verify", "--quiet", "HEAD"], cwd=DEPOT, capture_output=True, text=True).stdout.strip() != rev:
        git(DEPOT, "fetch", "--depth=1", "origin", rev)
        git(DEPOT, "checkout", "--detach", rev)
    if not WINDOWS and not (DEPOT / "python3_bin_reldir.txt").exists():
        tool("ensure_bootstrap", cwd=DEPOT)


def signature(src):
    diff = run("git", "diff", "--no-ext-diff", "--binary", "HEAD", cwd=src, capture=True, encoding="utf-8")
    return hashlib.sha256(diff.encode("utf-8")).hexdigest()


def revert(src):
    # Never discard hand edits. Reverse exactly the previously installed series,
    # even when a newer downstream patch set has already been checked out.
    state = src.parent / ".rezics-patches"
    if state.exists():
        if signature(src) != (state / "signature").read_text():
            raise RuntimeError("Chromium edits differ from the last applied series. Preserve and review them first.")
        apply(src, sorted(state.glob("*.patch"), reverse=True), reverse=True)
        shutil.rmtree(state)
    if git(src, "diff", "--name-only", "HEAD"):
        raise RuntimeError("Refusing to replace local Chromium edits")


def refresh_plan(previous, current):
    # Replaying a header can invalidate thousands of object files. Keep an
    # unchanged patch in place if it commutes with every earlier change.
    before = {p.name: p for p in previous}
    after = {p.name: p for p in current}
    touched = set()
    replay = set()
    for name in sorted(before.keys() | after.keys()):
        old, new = before.get(name), after.get(name)
        files = {path for p in (old, new) if p for pair in changes(p) for path in pair}
        if old and new and touched.isdisjoint(files) and old.read_bytes() == new.read_bytes():
            continue
        replay.add(name)
        touched.update(files)
    return ([p for p in reversed(previous) if p.name in replay],
            [p for p in current if p.name in replay])


def install(src):
    with native_patches(src, PATCHES) as patches:
        install_series(src, patches)


def install_series(src, patches):
    stage = src.parent / ".rezics-patches"
    if not stage.exists():
        revert(src)
        stage.mkdir()
    elif signature(src) != (stage / "signature").read_text():
        raise RuntimeError("Chromium edits differ from the installed series. Preserve and review them first.")
    remove, add = refresh_plan(sorted(stage.glob("*.patch")), patches)
    try:
        for prior in remove:
            apply(src, [prior], reverse=True)
            prior.unlink()
        for patch in add:
            apply(src, [patch])
            shutil.copyfile(patch, stage / patch.name)
    finally:
        (stage / "signature").write_text(signature(src))


def sync(src, android, pin=PIN, expected=None, stage=print):
    bootstrap()
    target = src.parent
    target.mkdir(exist_ok=True)
    if src.exists():
        revert(src)
    else:
        run("git", "clone", "--no-tags", "--branch", pin, "--single-branch", "--depth=1",
            UPSTREAM + ".git", src, cwd=target)
    git(src, "fetch", "--depth=1", "--no-tags", "origin", "refs/tags/" + pin)
    git(src, "checkout", "--detach", "FETCH_HEAD")
    revision = git(src, "rev-parse", "HEAD")
    if expected is not None and revision != expected:
        raise RuntimeError("The fetched Chromium tag differs from the verified candidate")
    config = {"name": "src", "url": UPSTREAM + ".git", "managed": False, "custom_deps": {}, "custom_vars": {}}
    (target / ".gclient").write_text(f"solutions = [{config!r}]\n" + ("target_os = ['android']\n" if android else ""))
    (target / "synced").unlink(missing_ok=True)
    tool("gclient", "sync", "--no-history", "--revision", "src@" + revision, "--jobs", "8", cwd=target)
    (target / "synced").write_text(f"{pin} {revision}\n")
    stage("patches")
    install(src)


def prepare(android):
    WORK.mkdir(parents=True, exist_ok=True)
    os.environ.update(PATH=str(DEPOT) + os.pathsep + os.environ["PATH"], DEPOT_TOOLS_UPDATE="0",
                      DEPOT_TOOLS_WIN_TOOLCHAIN="0")
    return WORK / ("android" if android else "chromium") / "src"


def android_options(parser):
    parser.add_argument("--android", action="store_true")
    parser.add_argument("--android-cpu", choices=tuple(ANDROID_CPUS),
                        help="Android ABI for build, defaults to arm64")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("sync", "build", "check", "components", "patch", "unpatch", "hosts"))
    android_options(parser)
    parser.add_argument("--archive", action="store_true", help="Stage a local artifact after a successful build")
    parser.add_argument("--version", default=PIN)
    parser.add_argument("--jobs", type=int, default=12)
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+){3}", args.version):
        parser.error("Expected a four-part Chromium version")
    if args.version != PIN and args.command != "check":
        parser.error("Only check may override chromium.pin")
    if args.android and not sys.platform.startswith("linux"):
        parser.error("Android builds require Linux")
    if args.android_cpu and not (args.android and args.command == "build"):
        parser.error("Only build --android accepts --android-cpu")
    if args.archive and args.command != "build":
        parser.error("Only build supports --archive")
    if args.jobs < 1:
        parser.error("Use at least one build job")
    src = prepare(args.android)
    if args.command == "check":
        return check(args.version)
    if args.command == "sync":
        return sync(src, args.android)
    if args.command == "unpatch":
        return revert(src)
    if args.command == "components":
        return components(WORK / "components", args.android)
    if args.command == "hosts":
        return hosts(WORK / "hosts")
    build(src, args, PIN)


def build(src, args, pin, expected=None, stage=print):
    revision = git(src, "rev-parse", "HEAD")
    if ((expected is not None and revision != expected) or
            (src.parent / "synced").read_text().strip() != f"{pin} {revision}"):
        raise RuntimeError("Pin changed. Run sync for this platform first.")
    if args.archive:
        source_revision = git(REPO, "rev-parse", "HEAD")
        modified = bool(git(REPO, "status", "--porcelain"))
    stage("patches")
    install(src)
    if args.command == "patch":
        return
    stage("components")
    components(src / "chrome/browser/resources/rezics", args.android, engine=pin)
    out = "out/Rezics"
    android_cpu = None
    gn_args = (ROOT / "config/common.gn").read_text()
    if args.android:
        android_cpu = args.android_cpu or "arm64"
        if android_cpu == "x64":
            out = "out/RezicsX64"
        gn_args += (ROOT / "config/android.gn").read_text() + f'\ntarget_cpu = "{android_cpu}"\n'
    stage("generation")
    tool("gn", "gen", out, "--args=" + gn_args, "--fail-on-unused-args", cwd=src)
    targets = ["chrome_public_apk" if args.android else "chrome"]
    if not args.android and sys.platform == "linux":
        targets.append("chrome_sandbox")
    stage("compilation")
    tool("autoninja", "-C", out, "-j", args.jobs, *targets, cwd=src)
    if not args.android:
        stage("hosts")
        bundle = src / out
        if MAC:
            hosts(bundle / MAC_BINARIES, resources=bundle / MAC_RESOURCES)
        else:
            hosts(bundle)
    if args.archive:
        stage("archive")
        modified = modified or git(REPO, "rev-parse", "HEAD") != source_revision or bool(git(REPO, "status", "--porcelain"))
        return archive(WORK, src, src / out, android_cpu, pin, revision, source_revision, modified)


if __name__ == "__main__":
    main()
