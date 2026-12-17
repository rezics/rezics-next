"""Local GLB exchange for Blender 4.5 LTS. No credentials or background jobs."""

bl_info = {
    "name": "REZICS Asset Exchange",
    "author": "REZICS",
    "version": (1, 0, 0),
    "blender": (4, 5, 0),
    "location": "3D Viewport > Sidebar > REZICS",
    "category": "Import-Export",
}

import hashlib
import json
from pathlib import Path
import re
import struct
from tempfile import TemporaryDirectory

import bpy
from bpy.props import BoolProperty, IntProperty, PointerProperty, StringProperty

MAX_BYTES = 64 * 1024 * 1024


def require(condition, reason="Choose a self-contained GLB 2.0 mesh with embedded resources."):
    if not condition:
        raise ValueError(reason)


def unique_fields(entries):
    result = {}
    for key, value in entries:
        require(key != "uri" and key not in result)
        result[key] = value
    return result


def inspect_glb(path, expected=None):
    require(path.is_file() and path.resolve() == path, "Choose an original file without links.")
    with path.open("rb") as source:
        content = source.read(MAX_BYTES + 1)
    require(28 <= len(content) <= MAX_BYTES, "Choose a GLB up to 64 MiB.")
    digest = hashlib.sha256(content).hexdigest()
    if expected is not None:
        require((len(content), digest) == expected, "The selected bytes do not match the reviewed source.")
    magic, version, size, length, kind = struct.unpack_from("<4sIII4s", content)
    require((magic, version, size, kind) == (b"glTF", 2, len(content), b"JSON"))
    require(0 < length <= 8 * 1024 * 1024 and length % 4 == 0 and length + 28 <= size)
    binary, kind = struct.unpack_from("<I4s", content, 20 + length)
    require(kind == b"BIN\x00" and binary % 4 == 0 and length + 28 + binary == size)
    doc = json.loads(content[20:20 + length].decode("utf-8"), object_pairs_hook=unique_fields)
    require(isinstance(doc, dict) and doc["asset"]["version"] == "2.0")
    require(len(doc["buffers"]) == 1 and 0 <= binary - doc["buffers"][0]["byteLength"] <= 3)
    require(isinstance(doc["meshes"], list) and 0 < len(doc["meshes"]) <= 4096)
    require(len(doc.get("nodes", [])) <= 8192)
    accessors = doc.get("accessors", [])
    require(len(accessors) <= 16384)
    require(all(type(a["count"]) is int and 0 < a["count"] <= 4000000 for a in accessors))
    require(sum(a["count"] for a in accessors) <= 8000000)
    views = doc.get("bufferViews", [])
    for view in views:
        offset = view.get("byteOffset", 0)
        require(view["buffer"] == 0 and 0 <= offset < offset + view["byteLength"] <= binary)
    images = doc.get("images", [])
    require(len(images) <= 96)
    for image in images:
        require(image["mimeType"] in ("image/jpeg", "image/png", "image/webp"))
        require(0 <= image["bufferView"] < len(views))
    summary = (len(doc["meshes"]), len(doc.get("materials", [])), len(images))
    return content, digest, summary


def local_path(value):
    require(value, "Choose an absolute local path.")
    path = Path(value)
    require(path.is_absolute() and not value.startswith(("//", "\\\\")), "Use an absolute local path.")
    return path


class REZICS_PG_exchange(bpy.types.PropertyGroup):
    folder: StringProperty(name="Staging folder", subtype="DIR_PATH", options={"SKIP_SAVE"})
    name_base: StringProperty(name="File stem", default="model", options={"SKIP_SAVE"})
    version: StringProperty(name="Asset version", default="1.0.0", options={"SKIP_SAVE"})
    file: StringProperty(name="Downloaded GLB", subtype="FILE_PATH", options={"SKIP_SAVE"})
    digest: StringProperty(name="SHA-256", options={"SKIP_SAVE"})
    size: IntProperty(name="Bytes", default=0, min=0, max=MAX_BYTES, options={"SKIP_SAVE"})
    command: StringProperty(options={"SKIP_SAVE"})


def export_selection(context, settings):
    folder = local_path(settings.folder)
    require(folder.is_dir() and folder.resolve() == folder, "Choose an original staging folder.")
    require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", settings.name_base),
            "Use a short file stem starting with a letter or digit.")
    require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,39}", settings.version),
            "Use a short version starting with a letter or digit.")
    target = folder / (settings.name_base + ".glb")
    require(not target.exists() and not target.is_symlink(), "Choose a new file stem.")
    require(any(obj.type == "MESH" for obj in context.selected_objects), "Select at least one mesh.")
    with TemporaryDirectory(dir=bpy.app.tempdir) as stage:
        file = Path(stage).resolve() / "selection.glb"
        status = bpy.ops.export_scene.gltf(
            filepath=str(file), export_format="GLB", use_selection=True,
            export_extras=False, export_lights=False, export_cameras=False,
            export_draco_mesh_compression_enable=False, export_use_gltfpack=False,
        )
        require("FINISHED" in status, "Blender could not export this selection.")
        content, digest, summary = inspect_glb(file)
    return target, content, digest, summary


def verified_download(settings):
    file = local_path(settings.file)
    require(file.suffix.lower() == ".glb", "Choose a downloaded .glb file.")
    require(re.fullmatch(r"[A-Fa-f0-9]{64}", settings.digest) and settings.size > 0,
            "Enter the byte count and SHA-256 from the reviewed source.")
    content, digest, summary = inspect_glb(file, (settings.size, settings.digest.lower()))
    return file, content, digest, summary


class REZICS_OT_review_glb(bpy.types.Operator):
    bl_idname = "rezics.review_glb"
    bl_label = "Review GLB"
    bl_description = "Review the exact bytes before writing a file or importing into this scene"

    exporting: BoolProperty(options={"HIDDEN", "SKIP_SAVE"})

    @classmethod
    def poll(cls, context):
        return context.mode == "OBJECT"

    def invoke(self, context, event):
        settings = context.window_manager.rezics_exchange
        try:
            if self.exporting:
                self._snapshot = export_selection(context, settings)
            else:
                self._snapshot = verified_download(settings)
        except (ValueError, OSError, KeyError, IndexError, TypeError, RecursionError, RuntimeError) as error:
            self.report({"ERROR"}, str(error) if type(error) is ValueError else "Check the path, file and glTF add-on.")
            return {"CANCELLED"}
        self._version = settings.version
        self._exporting = self.exporting
        self._scene = context.scene
        return context.window_manager.invoke_props_dialog(self, width=520)

    def draw(self, context):
        path, content, digest, counts = self._snapshot
        self.layout.label(text="Save selected objects" if self.exporting else "Import into " + self._scene.name)
        self.layout.label(text=str(path))
        if self.exporting:
            self.layout.label(text="Version " + self._version)
        self.layout.label(text="%d meshes     %d materials     %d images" % counts)
        self.layout.label(text=f"{len(content):,} bytes")
        self.layout.label(text="SHA-256")
        for start in (0, 32):
            self.layout.label(text=digest[start:start + 32])

    def cancel(self, context):
        self._snapshot = None

    def execute(self, context):
        if not getattr(self, "_snapshot", None) or self._exporting != self.exporting or self._scene != context.scene:
            self.report({"ERROR"}, "Review the GLB in the current scene first.")
            return {"CANCELLED"}
        path, content, digest, _ = self._snapshot
        self._snapshot = None
        try:
            if self.exporting:
                with path.open("xb") as output:
                    output.write(content)
                # The directory is supplied separately by the caller, never interpolated as shell text.
                context.window_manager.rezics_exchange.command = (
                    'bun --no-env-file examples/assets/intake.ts --root "$STAGING" '
                    f'--version {self._version} --file {path.name} --sha256 {digest}'
                )
                self.report({"INFO"}, "GLB saved. Copy the intake command to prepare Catalogue drafts.")
            else:
                # Import precisely the bytes the user reviewed. Never reopen the original path.
                with TemporaryDirectory(dir=bpy.app.tempdir) as stage:
                    source = Path(stage) / "reviewed.glb"
                    source.write_bytes(content)
                    status = bpy.ops.import_scene.gltf(
                        filepath=str(source), import_pack_images=True, import_scene_extras=False,
                    )
                    require("FINISHED" in status)
                self.report({"INFO"}, "Reviewed GLB imported.")
        except (OSError, RuntimeError, ValueError):
            self.report({"ERROR"}, "Exchange failed. Check the destination and scene before retrying.")
            return {"CANCELLED"}
        return {"FINISHED"}


class REZICS_OT_copy_intake(bpy.types.Operator):
    bl_idname = "rezics.copy_intake"
    bl_label = "Copy last intake command"

    def execute(self, context):
        command = context.window_manager.rezics_exchange.command
        if not command:
            return {"CANCELLED"}
        context.window_manager.clipboard = command
        return {"FINISHED"}


class REZICS_PT_exchange(bpy.types.Panel):
    bl_label = "Asset exchange"
    bl_idname = "REZICS_PT_exchange"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "REZICS"

    def draw(self, context):
        settings = context.window_manager.rezics_exchange
        column = self.layout.column()
        column.label(text="Selected objects")
        for field in ("folder", "name_base", "version"):
            column.prop(settings, field)
        column.operator_context = "INVOKE_DEFAULT"
        column.operator("rezics.review_glb", text="Review export").exporting = True
        if settings.command:
            column.operator("rezics.copy_intake")
        column.separator()
        column.label(text="Verified download")
        for field in ("file", "size", "digest"):
            column.prop(settings, field)
        column.operator("rezics.review_glb", text="Review import").exporting = False


classes = (REZICS_PG_exchange, REZICS_OT_review_glb, REZICS_OT_copy_intake, REZICS_PT_exchange)


def register():
    for cls in classes:
        bpy.utils.register_class(cls)
    bpy.types.WindowManager.rezics_exchange = PointerProperty(type=REZICS_PG_exchange, options={"SKIP_SAVE"})


def unregister():
    del bpy.types.WindowManager.rezics_exchange
    for cls in reversed(classes):
        bpy.utils.unregister_class(cls)
