"""Unreal Editor 5.5 Python. Loading this file performs no import or file writes."""

from hashlib import sha256
import json
from pathlib import Path
import re
import struct
from zlib import crc32

import unreal


def require(condition, message):
    if not condition:
        raise ValueError(message)


def texture(data):
    invalid = "Use an 8-bit non-interlaced RGB or RGBA PNG up to 4096 pixels per side."
    require(len(data) >= 45 and data[:8] == b"\x89PNG\r\n\x1a\n", invalid)
    width, height, depth, color, compression, filtering, interlaced = struct.unpack_from(">IIBBBBB", data, 16)
    require(0 < width <= 4096 and 0 < height <= 4096 and depth == 8 and color in (2, 6), invalid)
    require(not (compression or filtering or interlaced), invalid)
    pos, blocks, payload = 8, 0, 0
    while pos + 12 <= len(data):
        count, tag = struct.unpack_from(">I4s", data, pos)
        end = pos + 8 + count
        blocks += 1
        require(blocks <= 8192 and end + 4 <= len(data), invalid)
        require(crc32(data[pos + 4:end]) == struct.unpack_from(">I", data, end)[0], invalid)
        if blocks == 1:
            require(tag == b"IHDR" and count == 13, invalid)
        elif tag == b"IDAT":
            payload += count
        elif tag == b"IEND":
            require(count == 0 and end + 4 == len(data) and payload, invalid)
            return f"{width} x {height} " + ("RGBA" if color == 6 else "RGB")
        else:
            require(tag in (b"sRGB", b"sBIT", b"gAMA", b"cHRM", b"pHYs", b"tRNS"), invalid)
        pos = end + 4
    raise ValueError(invalid)


def audio(data):
    invalid = "Use a 16-bit PCM WAV with one fmt chunk and one data chunk."
    require(len(data) > 44, invalid)
    riff, length, wave, fmt, size, code, channels, hz, rate, block, bits, tag, n = struct.unpack_from(
        "<4sI4s4sIHHIIHH4sI", data
    )
    require((riff, wave, fmt, size, code, tag) == (b"RIFF", b"WAVE", b"fmt ", 16, 1, b"data"), invalid)
    require(length + 8 == len(data) and n + 44 == len(data), invalid)
    require(channels in (1, 2) and bits == 16 and hz in (22050, 44100, 48000), invalid)
    require(block == channels * 2 and rate == hz * block and n % block == 0, invalid)
    return f"{channels} ch, {hz} Hz, {n / rate:.3f} seconds"


def check_destination(plan):
    require(not unreal.AssetRegistryHelpers.get_asset_registry().is_loading_assets(),
            "Wait for the editor's asset scan.")
    assets = unreal.get_editor_subsystem(unreal.EditorAssetSubsystem)
    require(not assets.does_directory_exist(plan["folder"]) and not assets.does_asset_exist(plan["asset"]),
            "Choose a new label. This destination is already in use.")
    destination = Path(plan["content_directory"])
    require(destination.resolve() == destination and not destination.is_symlink() and not destination.exists(),
            "Choose a new destination without links.")


def local_file(source):
    require(isinstance(source, str) and not source.startswith(("//", "\\\\")), "Choose a local source.")
    path = Path(source)
    require(path.is_absolute() and path.resolve() == path and path.is_file(),
            "Choose an absolute local file path without links.")
    return path


def reviewed_media(review, expected):
    invalid = "Prepare a fresh media review and check the review digest."
    require(re.fullmatch(r"[a-f0-9]{64}", expected), invalid)
    with local_file(review).open("rb") as source:
        document = source.read(132 * 1024 + 1)
    require(len(document) <= 132 * 1024, invalid)
    envelope = json.loads(document.decode("utf-8"))
    require(isinstance(envelope, dict) and envelope.get("sha256") == expected, invalid)
    payload = envelope.get("payload")
    require(isinstance(payload, str) and sha256(payload.encode("utf-8")).hexdigest() == expected, invalid)
    pin = json.loads(payload)
    require(isinstance(pin, dict) and pin.get("format") == "rezics.media.v1", invalid)
    require(re.fullmatch(r"[a-f0-9]{64}", pin["project"]) and isinstance(pin["review"], str), invalid)
    return pin


def inspect(source, review, expected, label):
    pin = reviewed_media(review, expected)
    byte_count, digest = pin["size"], pin["sha256"]
    path = local_file(source)
    suffix = path.suffix.lower()
    require(suffix in (".wav", ".png") and suffix[1:] == pin["extension"], "Choose the reviewed WAV or PNG file.")
    require(type(byte_count) is int and 0 < byte_count <= 32 * 1024 * 1024, "Use a file up to 32 MiB.")
    require(re.fullmatch(r"[a-f0-9]{64}", digest), "Check the media file digest.")
    require(re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,31}", label), "Choose a short ASCII asset name.")
    with path.open("rb") as file:
        data = file.read(byte_count + 1)
    require(len(data) == byte_count and sha256(data).hexdigest() == digest, "The reviewed file does not match.")

    project = Path(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir())).resolve()
    content = Path(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_content_dir())).resolve()
    require(project.is_dir() and content.is_dir() and content == project / "Content",
            "Use the standard project Content directory.")
    key = label + "_" + digest[:12]
    name = ("T_" if suffix == ".png" else "A_") + key
    folder = "/Game/REZICS/" + key
    copy = project / "RezicsSources" / key / (name + suffix)
    require(copy.resolve() == copy and not copy.parent.exists() and not copy.parent.is_symlink(),
            "Choose a new source directory without links.")
    plan = {
        "snapshot": pin["project"], "review": expected, "terms": pin["review"],
        "source": str(path), "size": byte_count, "sha256": digest,
        "details": texture(data) if suffix == ".png" else audio(data),
        "project": str(project), "retained_source": str(copy),
        "content_directory": str(content / "REZICS" / key),
        "folder": folder, "asset": folder + "/" + name + "." + name,
        "class": "Texture2D" if suffix == ".png" else "SoundWave",
    }
    check_destination(plan)
    plan["confirmation"] = sha256(json.dumps(plan, sort_keys=True).encode("utf-8")).hexdigest()
    return plan, data


def preview(source, review, expected, label):
    plan, _ = inspect(source, review, expected, label)
    return plan


def apply(source, review, expected, label, *, confirmation):
    plan, data = inspect(source, review, expected, label)
    require(confirmation == plan["confirmation"], "Review the current project, file and destination first.")
    # Keep a dedicated source for subsequent Editor reimport. Use the intended object name
    # as the filename because Interchange may ignore the task's destination_name.
    copy = Path(plan["retained_source"])
    copy.parent.mkdir(parents=True, exist_ok=False)
    with copy.open("xb") as output:
        output.write(data)
    check_destination(plan)
    task = unreal.AssetImportTask()
    task.filename = copy.as_posix()
    task.destination_path = plan["folder"]
    task.destination_name = copy.stem
    task.automated = True
    task.async_ = False
    task.replace_existing = False
    task.replace_existing_settings = False
    task.save = False
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    objects = task.get_objects()
    require(len(objects) == 1 and objects[0].get_path_name() == plan["asset"]
            and objects[0].get_class().get_name() == plan["class"],
            "Unexpected import result. Inspect the project and retained source before retrying.")
    return {"asset": plan["asset"], "retained_source": str(copy), "save_requested": False}
