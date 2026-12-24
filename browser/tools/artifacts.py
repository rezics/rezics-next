"""Create local, unsigned development artifacts after a successful build."""

from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import plistlib
import shutil
import sys
import tempfile
from zipfile import ZipFile

from branding import product_version

ROOT = Path(__file__).resolve().parents[1]
NOTICES = ("LICENSE", "CHROMIUM-LICENSE", "CHROMIUM-CREDITS.html")
ANDROID_CPUS = {"arm64": "arm64", "x64": "x86_64"}
MAC_APP = "REZICS Browser.app"
MAC_RESOURCES = Path(MAC_APP) / "Contents/Resources"
MAC_BINARIES = Path(MAC_APP) / "Contents/MacOS"


def digest(file):
    result = hashlib.sha256()
    with file.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def notices(out, result):
    credits = out / "gen/components/resources/about_credits.html"
    # Match Chromium's AboutUiCreditsHtml spot checks. The sample page is valid
    # HTML too, so checking for the presence of a nonempty file is insufficient.
    html = credits.read_bytes()
    if b"https://crates.io/crates/anyhow" not in html or b"https://github.com/google/brotli" not in html:
        raise ValueError("Missing Chromium dependency credits. Check generate_about_credits.")
    (result / "CHROMIUM-CREDITS.html").write_bytes(html)
    shutil.copy2(ROOT / "CHROMIUM-LICENSE", result)
    shutil.copy2(ROOT.parent / "LICENSE", result)
    return {name: digest(result / name) for name in NOTICES}


def require(root, names):
    for name in names:
        file = root / name
        if not file.is_file() or not file.stat().st_size:
            raise RuntimeError(f"Missing required browser file: {file}")


def stage_runtime(src, out, dest, target):
    if target == "mac":
        # Preserve Chromium framework symlinks, helpers and application metadata.
        shutil.copytree(out / MAC_APP, dest / MAC_APP, symlinks=True)
        binaries = dest / MAC_BINARIES
        if (binaries / "NativeMessagingHosts").exists():
            raise RuntimeError("Unexpected data in Contents/MacOS. Build in a clean app bundle.")
        info = plistlib.loads((dest / MAC_APP / "Contents/Info.plist").read_bytes())
        if info.get("CFBundleIdentifier") != "org.rezics.browser" or info.get("CFBundleExecutable") != "REZICS Browser":
            raise RuntimeError("Incorrect macOS browser identity")
        resources = dest / MAC_RESOURCES
        if (info.get("CFBundleShortVersionString") != product_version() or
                info.get("CFBundleIconFile") != "app.icns" or info.get("CFBundleIconName") or
                (resources / "Assets.car").exists() or
                digest(resources / "app.icns") != digest(src / "chrome/app/theme/chromium/mac/app.icns")):
            raise RuntimeError("Unexpected macOS icon or release. Rebuild from a clean app bundle.")
        require(binaries, ["REZICS Browser"])
    else:
        # Use the upstream snapshot allowlist, never the whole developer output tree.
        config = src / "infra/archive_config" / f"{target}-archive-rel.json"
        items = json.loads(config.read_text())["archive_datas"]
        spec = next(item for item in items if item["gcs_path"].endswith(f"/chrome-{target}.zip"))
        patterns = spec["files"] + spec.get("file_globs", []) + spec.get("dirs", [])
        if not (out / "v8_context_snapshot.bin").is_file():
            patterns.append("snapshot_blob.bin")
        for pattern in patterns:
            if pattern in {"setup.exe", "interactive_ui_tests.exe", "chrome-wrapper"}:
                continue
            for source in out.glob(pattern):
                filename = dest / source.relative_to(out)
                filename.parent.mkdir(parents=True, exist_ok=True)
                if source.is_dir():
                    shutil.copytree(source, filename)
                else:
                    shutil.copy2(source, filename)
        binaries = dest
        required = ["icudtl.dat", "resources.pak", "chrome_100_percent.pak", "locales/en-US.pak"]
        if target == "win":
            shutil.copy2(ROOT / "tools/desktop.ps1", dest / "desktop.ps1")
            shutil.copy2(src / "chrome/app/theme/chromium/win/chromium.ico", dest / "rezics-browser.ico")
            required.extend(["chrome.exe", "chrome.dll", "chrome_elf.dll", "libEGL.dll", "libGLESv2.dll",
                             "desktop.ps1", "rezics-browser.ico"])
        else:
            required.extend(["chrome", "chrome_crashpad_handler", "chrome_sandbox", "libEGL.so", "libGLESv2.so"])
            # The upstream developer wrapper can register a Chromium launcher on startup.
            # Registration of this archive is always an explicit per-user action.
            shutil.copy2(ROOT / "tools/desktop.py", dest / "desktop.py")
            shutil.copy2(ROOT.parent / "packages/ui/brand/browser.svg", dest / "rezics-browser.svg")
            required.extend(["desktop.py", "rezics-browser.svg"])
        require(dest, required)
        if not any((dest / name).is_file() for name in ("v8_context_snapshot.bin", "snapshot_blob.bin")):
            raise RuntimeError("Missing V8 snapshot")

    resources = MAC_RESOURCES if target == "mac" else Path(".")
    manifests = dest / resources / "NativeMessagingHosts"
    if manifests.parent.is_symlink() or manifests.is_symlink():
        raise RuntimeError("Expected a local browser resources directory")
    manifests.mkdir(exist_ok=True)
    workspace = json.loads((ROOT / "components.json").read_text())["workspace"]["id"]
    for name in ("agent", "remote"):
        binary = f"rezics-browser-{name}" + (".exe" if target == "win" else "")
        manifest = f"org.rezics.browser.{name}.json"
        if target != "mac":
            shutil.copy2(out / binary, dest / binary)
        require(binaries, [binary])
        # The Chromium integration resolves the bundled binary beside the browser.
        # Never include the build machine's absolute path in the archive.
        source = out / resources / "NativeMessagingHosts" / manifest
        data = json.loads(source.read_text())
        if (source.is_symlink() or data.get("name") != f"org.rezics.browser.{name}" or
                data.get("type") != "stdio" or data.get("allowed_origins") != [f"chrome-extension://{workspace}/"]):
            raise RuntimeError(f"Invalid bundled host registration: {manifest}")
        data["path"] = binary
        (manifests / manifest).write_text(json.dumps(data, indent=2) + "\n")


def archive(work, src, out, android_cpu, version, revision, source_revision, modified):
    android = android_cpu is not None
    target = "android" if android else {"darwin": "mac", "win32": "win", "linux": "linux"}[sys.platform]
    cpu = ANDROID_CPUS[android_cpu] if android else platform.machine().lower()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    release = product_version()
    name = f"rezics-browser-{target}-{cpu}-{release}-chromium-{version}-{source_revision[:12]}-{stamp}"
    parent = work / "artifacts"
    parent.mkdir(exist_ok=True)
    final = parent / name
    with tempfile.TemporaryDirectory(dir=parent) as temp:
        stage = Path(temp)
        result = stage / "artifact"
        result.mkdir()
        if android:
            require(out, ["apks/ChromePublic.apk"])
            artifact = result / (name + ".apk")
            shutil.copy2(out / "apks/ChromePublic.apk", artifact)
            with ZipFile(artifact) as apk:
                apk.getinfo("AndroidManifest.xml")
                abi = "arm64-v8a" if cpu == "arm64" else cpu
                if apk.getinfo(f"lib/{abi}/libchrome.so").file_size == 0:
                    raise RuntimeError(f"Empty Chromium library for Android {abi}")
        else:
            runtime = stage / "rezics-browser"
            runtime.mkdir()
            stage_runtime(src, out, runtime, target)
            kind = "zip" if target == "win" else "gztar"
            artifact = Path(shutil.make_archive(str(result / name), kind, stage, runtime.name))
        receipt = {
            "channel": "local-development",
            "version": release,
            "target": target,
            "cpu": cpu,
            "source": source_revision,
            "modified": modified,
            "notices": notices(out, result),
            "chromium": {"tag": version, "commit": revision},
            "patches": {p.name: digest(p) for p in sorted((src.parent / ".rezics-patches").glob("*.patch"))},
            "artifact": artifact.name,
            "sha256": digest(artifact),
        }
        (result / "build.json").write_text(json.dumps(receipt, indent=2) + "\n")
        # An interrupted archive never replaces another build.
        os.rename(result, final)
    print(f"Local development build: {final / artifact.name}")
    return final / "build.json"
