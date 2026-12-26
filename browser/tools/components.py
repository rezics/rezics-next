"""Bundle signed-off local product inputs into Chromium's resource pack."""

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
IDENTITY = json.loads((ROOT / "components.json").read_text())
SYNC = "https://vault-api.rezics.com/*"


def run(cwd, *args, **env):
    subprocess.run(args, cwd=cwd, env={**os.environ, **env}, check=True)


def extension_id(key):
    digest = hashlib.sha256(base64.b64decode(key, validate=True)).hexdigest()
    return "".join(chr(97 + int(char, 16)) for char in digest[:32])


def prepare(bundle, name, android):
    path = bundle / "manifest.json"
    manifest = json.loads(path.read_text())
    info = IDENTITY[name]
    if manifest.get("key", info["key"]) != info["key"] or extension_id(info["key"]) != info["id"]:
        raise ValueError(f"Incorrect {name} component identity")
    manifest["key"] = info["key"]
    # Chromium allows component extensions in Incognito by default.
    manifest["incognito"] = "not_allowed"
    if name == "vault":
        manifest["host_permissions"] = [SYNC, "https://auth.rezics.com/*", "https://vault.rezics.com/*"]
        if not android:
            manifest["permissions"].extend(["storage", "webAuthenticationProxy"])
    else:
        if not all((bundle / file).is_file() for file in ("assistant.html", "mark.png", "ask.png")):
            raise ValueError("Workspace is missing the browser assistant")
        if android:
            # Use the same reader in a regular tab on phones and tablets.
            manifest["permissions"].remove("nativeMessaging")
            manifest["permissions"].remove("sidePanel")
            del manifest["side_panel"], manifest["commands"], manifest["omnibox"]
    if manifest.get("externally_connectable") or manifest.get("web_accessible_resources"):
        raise ValueError("Do not expose internal resources to web pages")
    # Keep the extension's own per-density product and toolbar art in the native component.
    action = manifest["action"]["default_icon"]
    toolbar = action.values() if isinstance(action, dict) else [action]
    for page in ("index.html", manifest["background"]["service_worker"], *manifest["icons"].values(), *toolbar):
        if not (bundle / page).is_file():
            raise FileNotFoundError(bundle / page)
    path.write_text(json.dumps(manifest, indent=2) + "\n")


def pack(stage):
    resources = ["<grit-part>"]
    inputs = ["rezics_component_inputs = ["]
    for name in IDENTITY:
        for file in sorted((stage / name).rglob("*")):
            if not file.is_file():
                continue
            rel = file.relative_to(stage).as_posix()
            if not re.fullmatch(r"[a-zA-Z0-9_./-]+", rel) or file.is_symlink():
                raise ValueError(f"Unexpected resource: {rel}")
            tag = "MANIFEST" if file.name == "manifest.json" else hashlib.sha256(rel.encode()).hexdigest()[:16].upper()
            key = f"IDR_REZICS_{name.upper()}_{tag}"
            resources.append(f'  <include name="{key}" file="rezics/{rel}" resource_path="rezics/{rel}" type="BINDATA" />')
            inputs.append(f'  "rezics/{rel}",')
    (stage / "components.grdp").write_text("\n".join(resources + ["</grit-part>", ""]))
    (stage / "components.gni").write_text("\n".join(inputs + ["]", ""]))


def components(destination, android=False, engine=None):
    destination.parent.mkdir(parents=True, exist_ok=True)
    workspace = ROOT.parent / "apps/browser"
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        stage = Path(tmp)
        # Qualification can build a Stable candidate before the repository pin changes.
        run(workspace, "bun", "run", "build",
            VITE_REZICS_CHROMIUM_VERSION=engine or (ROOT / "chromium.pin").read_text().strip())
        shutil.copytree(workspace / "dist", stage / "workspace")
        run(ROOT.parent / "apps/vault", "bun", "run", "build:extension",
            "--outDir", str(stage / "vault"), VITE_REZICS_BROWSER="true")
        for name in IDENTITY:
            prepare(stage / name, name, android)
        pack(stage)
        if destination.exists():
            if not (destination / "components.grdp").is_file() or destination.is_symlink():
                raise ValueError(f"Refusing to overwrite {destination}")
            shutil.rmtree(destination)
        stage.rename(destination)


def hosts(destination, *, resources=None):
    destination.mkdir(parents=True, exist_ok=True)
    manifests = (resources or destination) / "NativeMessagingHosts"
    for name in ("agent", "remote"):
        crate = ROOT / "crates" / name
        out = crate / "target"
        run(crate, "cargo", "build", "--locked", "--release", "--target-dir", str(out))
        binary = "rezics-browser-" + name + (".exe" if os.name == "nt" else "")
        shutil.copy2(out / "release" / binary, destination / binary)
        run(crate, sys.executable, "manifest.py", "--directory", str(manifests),
            "--binary", str(destination / binary))
