# Prepare Catalogue drafts from selected files

Use [the local intake command](../../examples/assets/intake.ts) to examine assets before publishing them.
It prepares a private JSON report. It does not contact a service, publish a Subject, upload files, open
archives or execute file contents.

For repeated folder use, [index the folder](LOCAL.md) and select named entries with `library.ts draft`.
The local library checks those files against saved digests and produces the same review format.

## Inspect a release

Choose a trusted, stable staging folder and a new output path. From the workspace root, name each file
relative to the folder, including separate buffers and textures. Use forward slashes. Directories, links,
absolute paths and parent traversal in the selection are rejected.

```sh
bun --no-env-file examples/assets/intake.ts --root "$STAGING" --version 1.2.0 \
  --file models/lantern.gltf --file models/lantern.bin --file textures/enamel.png \
  --file glow.json --file chime.wav --pack "Harbour lights" --output .temp/intake.json
```

Use a version that describes every included revision or prepare separate submissions. Omit `--pack` for
individual assets. Omit `--output` to write JSON to standard output. Standalone images default to art.
For one reviewed file use `--sha256 "$DIGEST"` to require a match before returning drafts. The
[Blender add-on](../../examples/assets/blender/README.md) prepares this command for selected objects.
Choose `--images ui`, `icon`, `sprite`, `art` or `texture` to set their role. An image referenced by a
supported model material is treated as a texture.

By default no public file address is proposed. Only for files already published under one trusted HTTPS
folder, add `--public-base https://assets.example/releases/1.2.0/`. This proposes one location per path
including subfolders. Check that each location really serves those bytes. Avoid private paths, signed
links and credentials. The report contains filenames, relative paths and digests. Keep it private and
treat labels as untrusted input.

## Review the result

1. Check `files` for the exact byte lengths, SHA-256 digests and local `fileId` values. Unknown formats
   yield only a MediaObject. Recognized assets also have a local `versionId`. The `duplicates` report
   groups identical bytes across paths. Each retains a separate draft and can have different provenance.
2. Inspect `issues` at each document pointer. A missing relative reference needs an explicit file. An
   outside reference was not followed. Resolve unsupported formats and check extensions separately.
   The report identifies each used or required glTF extension by array position and includes simple
   extension names. Its presence is a review warning even for a familiar extension.
   The reader never reads a path supplied by a model from disk or fetches a URL.
3. Inspect `records[].item`. Each item is a native Subject creation draft. The CLI checks these against
   the bundled definition `release` and resolves each binding to a compatible draft Type. The private
   `source` gives the file and optional component pointer. A package release lists the selected files
   and their top-level AssetVersions. Its contents do not imply installation prerequisites.
4. Check the [Catalogue rules](../definitions/docs/software.md#creative-assets-and-packages). Review names,
   language, role, version and technical measurements. Reuse existing identities when appropriate.
   Add independent evidence for creators, rights, attribution, previews and compatibility. No ownership
   or license is inferred from bytes.
5. Resolve records in order. Each `id` is only a local placeholder. For every `bindings` entry replace
   the value at its JSON pointer within `item` with the reviewed destination Subject ID. Verify the
   destination release, validate again and use a separate idempotency key for each intended write.
   Keep the report wrapper and component pointers outside public items.

## What is measured

| Source | Proposed facts |
| --- | --- |
| [glTF 2.0 and GLB](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html) | Declared meshes, vertices, triangles, UV sets, used materials, texture roles, skin joints and animation components. |
| [PNG](https://www.w3.org/TR/png-3/), JPEG, GIF, [WebP](https://developers.google.com/speed/webp/docs/riff_container) | Header dimensions and supported per-channel depths. SVG root detection supplies only the media type. |
| Binary STL | Face count matching the exact file length. |
| [RIFF WAVE](https://www.mmsp.ece.mcgill.ca/Documents/AudioFormats/WAVE/WAVE.html) | PCM or IEEE float, sample rate, channel count, bit depth and duration from complete sample frames. |
| [REZICS particles](../../apps/web/src/features/asset-tools/particles/README.md) | The CLI uses the editor's profile reader to import the particle limit, continuous rate, lifetime and blend mode. |

For glTF, one model version represents the whole file. Vertices count each distinct position accessor
once. Triangles count triangle, strip and fan primitives once per mesh definition, before instancing.
UV sets count distinct coordinate attribute names. Material links follow core primitive assignments.
The reader identifies the five core texture roles, reuses selected images and proposes components for
embedded textures, skins and animation clips. It does not decode compressed geometry, sample animations,
inspect every extension or verify rendering. Header recognition does not establish that a file can be
opened safely. Use the [local preview tools](../../apps/web/src/features/asset-tools/README.md) for
separate visual review.

## Reuse the reader

```ts
import { draftAssetIntake } from '@rezics/distribution/intake';

const review = await draftAssetIntake(
  [{ path: 'lantern.glb', bytes: new Uint8Array(await file.arrayBuffer()) }],
  { version: '1.2.0' },
);
```

The portable reader uses Web Crypto. Supply the trusted `particles` reader when accepting particle
profiles. The host handles validation against the active definition release. A batch allows 64 files,
64 MiB per file, 128 MiB total and 1,536 drafts. glTF JSON is limited to 8 MiB. Malformed supported
headers or excessive structures can reject the batch. Split large selections and resolve dependencies
again before publication.

## Recheck a delivery

Use a trusted list you prepared, such as `["patterns/A4.pdf","patterns/Letter.pdf"]` in
`files.json`. This is an alternative to repeated `--file` arguments. It selects only
those relative paths under the chosen root. Give the smaller model pack its own list
including every intended sidecar. Files left off the list cannot resolve a reference.

```sh
bun --no-env-file examples/assets/intake.ts --root "$APPROVED" --manifest files.json \
  --version 1 --output .temp/approved.json
bun --no-env-file examples/assets/intake.ts --root "$PROPOSED" --manifest files.json \
  --version 2 --against .temp/approved.json --fail-on-issues --output .temp/review.json
bun --no-env-file examples/assets/intake.ts --root "$MODELS" --version 2 \
  --file original.stl --file correction.stl --compare-stl --output .temp/dimensions.json
```

The [comparison](../../examples/assets/delivery.ts) captures the file pins from both reports
using the [project reader](PROJECT.md#capture-a-selection). `comparison.updates` lists
changed, added and removed paths. `comparison.matches` lists every approved path with
the same bytes as each proposed file. A swap can have two matches under the wrong names.
Use the intended list for each run. A named but unreadable or missing input stops intake.
The manifest and earlier report each have an 8 MiB read limit. For a larger earlier report,
retain just its `files` field in a JSON object. The files themselves use normal intake bounds.

With `--fail-on-issues`, exit 2 after printing or saving a report means a reference
issue or a change in the compared selection. Inspect changes before delivery. This
check cannot detect a wrong design already present in the approved bytes, an
unsupported asset dependency or an unlisted file added to the delivery later.

For two binary STL files, `stl.dimensions` gives each axis extent in input order.
`stl.ratios` divides the second by the first for X, Y and Z. A zero reference extent
gives null. Keep orientation fixed. Verify intended millimetres and printability in
the supplier's tools. The optional pass reads each vertex once and keeps six extrema
per model. These local measurements never become catalogue claims.
