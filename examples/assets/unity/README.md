# Import one purchased image or sound into Unity 6

The [editor command](Editor/RezicsMediaImport.cs) reviews one pinned file and copies it into the
open project after confirmation. It uses the same private review as the [Godot example](../godot/README.md).
Use a trusted desktop project without concurrent file writers. Keep the source files, review, receipts and
[project snapshot](../../../packages/distribution/PROJECT.md) outside the Unity project.

## Prepare the review

Follow [the campaign example](../godot/README.md#prepare-a-media-review) to generate
`.temp/studio-project.json` and identify `ORDER` and `SHA256`. Use the settled `harbour-studio`
order for `studio-bells.wav` in the default campaign. Its synthetic terms allow up to five studio
seats for commercial use with attribution. The refunded chime purchase has no current grant for
the same bytes.

From the workspace root, prepare a new review. If you already have one from Godot for the same
file and intended use, you can select that review directly.

```sh
bun --no-env-file examples/assets/prepare-media.ts --project .temp/studio-project.json \
  --order "$ORDER" --sha256 "$SHA256" --commercial --seats 3 --output .temp/unity-media.json
```

Adjust the usage flags to match the actual project and confirm current authorization. A digest binds
the selection to specific bytes. It cannot prove who supplied the files or whether the terms still
apply. Check credit requirements before publishing.

## Import in the editor

1. Review and copy `Editor/RezicsMediaImport.cs` into `Assets/Editor/`. Allow Unity to compile
   the editor script.
2. Open **Tools → REZICS → Import reviewed media**. Choose the review JSON and then the original
   local media file. For the example use `.temp/asset-native-demo/delivery/studio-bells.wav`.
3. Compare the review, project and file digests to the command output. Read the requested use,
   publisher terms and destination. Choose **Import file** to proceed.
4. Unity checks size, SHA-256 and a format header before writing `Assets/Rezics-<digest prefix>.<extension>`.
   It refuses an existing file or sidecar. After verifying the copy it invokes the normal Unity importer
   and selects the imported texture or audio clip. Check the Console and import settings if Unity cannot
   load the verified copy. Inspect any interrupted import before retrying.

The supported candidates are PNG, JPEG, WAV, Ogg Vorbis and MP3 up to 32 MiB. Header checks cannot
guarantee valid media or codec support. This command has no remote fetch, archive extraction, publisher
script loading, entitlement refresh or scene editing. The Unity project’s own import hooks still apply.

See Unity’s [special folders](https://docs.unity.com/en-us/engine/6000.0/manual/get-started/project-configuration/special-folders),
[supported asset types](https://docs.unity.com/en-us/engine/6000.0/manual/assets-and-media/asset-types/assets-supported-types),
[editor menus](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityeditor/menuitem),
[file picker](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityeditor/editorutility/openfilepanel),
[modal windows](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityeditor/editorwindow/showmodalutility)
and [asset import](https://docs.unity.com/en-us/engine/6000.0/script-reference/unityeditor/assetdatabase/importasset)
documentation.
