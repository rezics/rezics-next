# Import one purchased image or sound into Godot

This optional desktop Godot 4.5+ [EditorPlugin](addons/rezics_media/plugin.gd) copies a reviewed local
file into an open, trusted project. A separate local command prepares one review from a REZICS
[project snapshot](../../../packages/distribution/PROJECT.md). Only that review and the original media
file are needed in the editor. The [Unity example](../unity/README.md) uses the same review.
Keep all account credentials, the project snapshot and the review outside the Godot project.

## Prepare a media review

Choose one settled, downloadable buyer order and a file within it. Use fresh authorized evidence.
For a synthetic example from the workspace root, follow the
[test shop setup](../../../docs/capabilities/economy/asset-shop.md#run-a-self-contained-example) and choose an unused
demonstration path.

```sh
mkdir -p .temp
(cd services/kernel && NODE_ENV=development bun scripts/asset-shop.ts --demo --campaign \
  --output ../../.temp/asset-native-demo)
bun --no-env-file examples/assets/project.ts capture --shop .temp/asset-native-demo/receipts.json \
  --output .temp/studio-project.json
```

In `.temp/studio-project.json`, find `orders[].offer.id` equal to `harbour-studio`. Set `ORDER`
to that entry’s `orderId` and `SHA256` to its `offer.files` digest for `studio-bells.wav`. The
refunded `quay-chime` order cannot authorize an import even though the bytes are identical.
If you supplied custom creator files, choose one of those instead.

```sh
bun --no-env-file examples/assets/godot/prepare.ts --project .temp/studio-project.json \
  --order "$ORDER" --sha256 "$SHA256" --commercial --seats 3 --output .temp/godot-media.json
```

Choose flags for the actual use. The default is personal use by one person. The command also
accepts `--modify`, `--redistribute` and `--training`. It checks the selected order and its
transitive requirements, rejects unavailable or held orders and any conflicting usage, and
preserves attribution requirements for review. Follow the project guide to prepare credits.
A generated review only records an observation. It does not grant or renew permission.

## Import in the editor

1. Copy the `addons/rezics_media` directory into your project’s `addons` folder. Enable
   **REZICS Media** in **Project Settings → Plugins**. Install the plugin only from trusted source.
2. Go to **Project → Tools → Import REZICS media**. Select the generated review JSON, then the
   matching local image or sound. For the demonstration choose
   `.temp/asset-native-demo/delivery/studio-bells.wav`.
3. Check the review, project and file digests against the command output, the destination and the
   complete usage terms. Treat publisher text as data. Select **Import file** to continue.
4. The plugin checks the header, length and SHA-256 of the bytes to copy. It creates a fresh directory
   under `res://` using a prefix of the digest. The filename is always `media` plus the reviewed extension.
   Existing directories are left alone. Inspect the resulting resource and any import warnings in
   Godot’s FileSystem dock. If a write was interrupted, inspect the folder before trying again.

Use a trusted, writable project without concurrent file writers. Keep the source and review outside
`res://` so Godot sees only the verified copy. Supported candidates are PNG, JPEG, WebP, WAV,
Ogg Vorbis and MP3 up to 32 MiB. A matching header and hash do not guarantee valid media or codec
support. The plugin uses Godot’s normal importer. It does not fetch remote assets, execute publisher
scripts, install archives, add nodes to a scene or refresh stale entitlements.

The integration follows Godot’s [plugin setup](https://docs.godotengine.org/en/stable/tutorials/plugins/editor/making_plugins.html),
[editor tools menu](https://docs.godotengine.org/en/stable/classes/class_editorplugin.html),
[file selection](https://docs.godotengine.org/en/stable/classes/class_filedialog.html),
[hashing](https://docs.godotengine.org/en/stable/classes/class_hashingcontext.html) and
[filesystem scan](https://docs.godotengine.org/en/stable/classes/class_editorfilesystem.html).
Check Godot’s [image](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_images.html)
and [audio](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_audio_samples.html)
guides for import settings.
