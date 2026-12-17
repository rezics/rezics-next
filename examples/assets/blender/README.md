# Exchange GLB files with Blender

[REZICS Asset Exchange](rezics_asset.py) connects Blender 4.5 LTS to the local
[Catalogue intake](../../../packages/distribution/INTAKE.md). The add-on prepares selected objects for
review and checks previously downloaded GLBs against a reviewed byte count and SHA-256. It never signs
in, sends files, runs shell commands or installs code from an asset.

## Install

Use **Edit → Preferences → Add-ons → Install from Disk**. Select `rezics_asset.py` and enable
**REZICS Asset Exchange**. Blender's built-in glTF 2.0 importer and exporter must be available.
In a 3D Viewport, enter Object Mode and open the sidebar with **N**. Choose **REZICS**.

See the Blender 4.5 [legacy add-on installation guide](https://docs.blender.org/manual/en/4.5/editors/preferences/addons.html)
and [glTF format guide](https://docs.blender.org/manual/en/4.5/addons/import_export/scene_gltf2.html).
Use a trusted local working directory with absolute paths and no links. Disable Blender's relative
path option in its file chooser. Keep a saved copy of your scene.

## From selected objects to Catalogue drafts

1. Select the meshes and any required armatures or related objects. Enter an existing staging folder,
   a new file stem such as `lantern` and an asset version such as `1.2.0`. Use letters, digits, dots,
   dashes or underscores, starting with a letter or digit.
2. Choose **Review export**. The [Blender exporter](https://docs.blender.org/api/4.5/bpy.ops.export_scene.html#bpy.ops.export_scene.gltf)
   stages a temporary binary glTF for the selection. Cameras, lights, custom properties, Draco and
   gltfpack are disabled. Check the destination, version, counts, size and digest. Confirm to create
   the new file. Cancel to discard the snapshot. An existing file is preserved.
3. Choose **Copy last intake command**. From the REZICS workspace root, set `STAGING` to that same
   directory. Inspect the copied command before running it in a POSIX shell. Its arguments follow this
   example, where `DIGEST` stands for the lowercase digest inserted by the add-on.

```sh
bun --no-env-file examples/assets/intake.ts --root "$STAGING" --version 1.2.0 \
  --file lantern.glb --sha256 "$DIGEST" --output .temp/lantern-review.json
```

The copied command writes to standard output. For a private review file, append `--output` with a new
path under an existing private folder as shown above. The reader refuses changed bytes. Review
component relationships and extension warnings before resolving the local Subject IDs. Refresh the
export after any change to the source scene. The command refers to the last confirmed export.

## From a verified download to a scene

1. Obtain an authorized GLB separately through the [shop](../SHOP.md) or
   [distribution reader](../README.md#choose-releases-and-inspect-files). Review its exact version,
   source, rights and compatibility. Get the byte count and digest from that trusted record.
2. Under **Verified download**, choose the original local GLB and enter **Bytes** and **SHA-256**.
   Choose **Review import**. The add-on checks the pin before reading the metadata.
3. Check the destination scene, file, counts and digest. Confirm to give the
   [Blender importer](https://docs.blender.org/api/4.5/bpy.ops.import_scene.html#bpy.ops.import_scene.gltf)
   a temporary copy of the exact reviewed bytes. Images are packed. Inspect the resulting scene and
   save it separately. On failure check for partial changes before trying again.

## Limits

Only self-contained GLB 2.0 files with meshes, one binary buffer and no URI fields are accepted.
GLBs are limited to 64 MiB and JSON to 8 MiB. The add-on also bounds accessors, meshes, nodes and
images. Some extensions or complex scenes may require manual conversion. GLB exchange can lose native
modifiers, materials, constraints or animation details. A digest identifies bytes. It cannot establish
trust, usage rights or that a model will render correctly. Use trusted files and Blender add-ons.

This example targets Blender 4.5 LTS. Interactive acceptance in Blender remains outstanding.
