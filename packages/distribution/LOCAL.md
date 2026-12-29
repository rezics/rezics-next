# Keep a local asset library

[The library CLI](../../examples/assets/library.ts) indexes folders you choose and finds project
files across them. It runs locally without an account or network connection. Keep the index and
reports private. They contain source aliases, relative paths, measurements and file fingerprints.
They omit absolute source paths, file bodies, purchase terms, credentials and journal records.

## Index and refresh

From the repository root, choose a small, trusted asset folder and a new index path in a private
directory **outside** the source. Use a filesystem with hard links and atomic rename. Keep other
writers out of the folders during a scan. For the [campaign demo](../../docs/capabilities/economy/asset-shop.md#try-a-creator-submission-and-two-discounts),
set `ART` to the demonstration's `delivery` directory. Use `studio-bells.wav` as the example
file when running the default campaign.

```sh
mkdir -p .temp
INDEX=.temp/art-library.json
bun --no-env-file examples/assets/library.ts sync --library "$INDEX" --source studio --root "$ART"
bun --no-env-file examples/assets/library.ts summary --library "$INDEX"
```

Run `sync` again with the same alias and folder to refresh. Use another alias for each additional
folder, such as a purchased release or a developer checkout. Use lowercase letters, digits, underscores
and hyphens. Start names with a letter or digit. An alias is bound to the original directory by a
fingerprint of its location and filesystem identity. A moved or replaced root needs a fresh registration.

Each sync returns the index revision, skipped counts, newly hashed and reused counts, and a count
with up to 100 examples of each change. An old path disappearing and a new one appearing with the
same digest and length is a possible move when the match is unique among those changes. Both sides
of a changed file include the projects with matching pins. Neither moved nor edited files rewrite a
project. The summary counts all visible locations and groups duplicate bytes without deleting copies.

Add `--watch 30` to poll one source every 30 seconds until stopped. A watcher reports the first scan
and each committed change as one JSON line. It reopens the index between passes. A transient file
change after the first pass leaves the previous revision available for the next poll. A missing
registration, replaced root, conflicting index writer, persistent access failure or exceeded limit
requires a fresh command. The interval can be 5 to 86,400 seconds. No background service is installed.

A refresh reuses inspection and SHA-256 for unchanged paths with matching device, inode, size and
modification and change times. Use `--full` to reread every selected byte after restoring a backup,
changing inspection policy or using a filesystem whose timestamps may be unreliable. A scan is a
point-in-time observation. Run it again before trusting a cached result. Selection for drafting,
pin export or staging always opens and hashes the selected files again.

## Find local copies

```sh
bun --no-env-file examples/assets/library.ts find --library "$INDEX" --kind audio
bun --no-env-file examples/assets/library.ts find --library "$INDEX" --duplicates
bun --no-env-file examples/assets/library.ts find --library "$INDEX" --source studio --query bells
bun --no-env-file examples/assets/library.ts find --library "$INDEX" --extension glb --max-size 16777216
bun --no-env-file examples/assets/library.ts find --library "$INDEX" --kind model --max-fact triangleCount=10000
```

Combine filters as needed. `--folder models/props` matches a relative subtree. `--query` searches
paths, aliases, file groups and measured formats. `--sha256` checks one exact lowercase digest.
`--min-size` and `--max-size` use bytes. `--used-by NAME` and `--unused` refer only to tracked project
pins. Duplicate counts and projects apply across the whole index even when a filter hides some
locations. Read up to 500 rows with `--limit` (default 50). For the next page, keep all filters and
supply `--offset "$NEXT" --revision "$REVISION"` from the previous response. A changed revision
requires new results.

The [file groups](src/library.ts) are model, image, texture, animation, vfx, audio, video, scene,
shader, font, ui, script, package and data. The scanner uses a fixed set of extensions. It skips
hidden entries, dependency folders called `node_modules`, symbolic and hard links, empty files
and special files. Select only folders intended for indexing. A recognized suffix can include a
private script, document or JSON file.

Files up to 16 MiB can yield technical facts from the [intake readers](INTAKE.md#what-is-measured).
Filter inspection results with `--inspection`. Repeat `--min-fact` or `--max-fact` with an exact
numeric fact and an inclusive bound, such as `pixelWidth=2048`, `sampleRate=44100` or
`clipDuration=2.5`. A missing measurement cannot satisfy a limit. `measured` describes supported metadata only. `extension` is a filename hint and
`unreadable` indicates inspection failed. Inspect sidecars and extensions during drafting. No
scanner follows a reference inside a file, runs a program, decodes textures or unpacks archives.

## Draft a release and reuse it

Choose exact relative paths from `find`. Repeat `--file` for buffers, textures and other materials
you intend to send through one [intake review](INTAKE.md). For reproducible selection pass
`--revision` with the current index revision. Choose a new output path each time.

```sh
bun --no-env-file examples/assets/library.ts draft --library "$INDEX" --source studio --root "$ART" \
  --file studio-bells.wav --version 1.0.0 --pack "Studio sounds" --output .temp/sounds-review.json
```

Use `--images` to choose an image role. The complete report contains the selected file pins,
issues, component pointers and validated drafts. Review it before sharing. For a compact
[private workspace](../../examples/assets/WORKSPACE.md) Catalogue, repeat the same command with
`--catalogue-only` and a new output path. This exports only the release and each draft's ID and
Subject input. Check labels for private information, including filenames. In the separate workspace
command, use `prepare --intake` with the full report to include up to 16 file pins and the
reviewed graph. Use `--catalogue` alone for a graph without local file pins.
Mark files as `--internal` only when authorized to manage those bytes. Indexing creates no
grant, upload, publication, order or private Library holding.

To copy a file for independent inspection, set `PIN` from its current result. Use a fresh
destination outside the source. The command verifies the requested path, size and SHA-256 and
creates a new file. It cannot overwrite an existing destination, install anything or verify rights.

```sh
bun --no-env-file examples/assets/library.ts stage --library "$INDEX" --source studio --root "$ART" \
  --file studio-bells.wav --sha256 "$PIN" --output .temp/review.wav
```

## Track project usage

A [project](PROJECT.md) can start from Catalogue, shop orders, local files or a combination.
For local files use a complete intake review or generate an exact list without drafting Subjects.
The latter works for files larger than the intake limits.

```sh
bun --no-env-file examples/assets/library.ts pins --library "$INDEX" --source studio --root "$ART" \
  --file studio-bells.wav --output .temp/sound-pins.json
bun --no-env-file examples/assets/project.ts capture --local .temp/sound-pins.json --output .temp/scene.json
bun --no-env-file examples/assets/library.ts track --library "$INDEX" --name scene --project .temp/scene.json
bun --no-env-file examples/assets/library.ts uses --library "$INDEX" --name scene
bun --no-env-file examples/assets/library.ts find --library "$INDEX" --used-by scene
bun --no-env-file examples/assets/project.ts audit --project .temp/scene.json --library "$INDEX"
```

The last command reports local rights requiring review and exits with code 2. File matches
prove only that the index saw the same bytes. The index stores a project alias, revision and
distinct file pins. It tracks missing files and alternate locations. It cannot prove installation
or use of a particular copy. Two unrelated licenses may describe the same bytes.

Use `evidence --project FILE --library "$INDEX" --output NEW_FILE` to export the matching paths for
another audit. A project audit includes up to 2,048 matching locations, reserving one per distinct
matched pin before listing mirrors. Inspect `omittedMirrors` and use `find --sha256` for remaining
copies. A changed project needs a new snapshot. Inspect the [diff](PROJECT.md#compare-an-update-or-revisit-an-older-selection)
and pass `--replace "$PREVIOUS_PROJECT_SHA256"` on `track` to adopt it. Tracking never changes
the snapshot itself.

## Remove registrations and recover

Read the current **index** revision from `summary` and choose one operation.

```sh
bun --no-env-file examples/assets/library.ts untrack --library "$INDEX" --name scene --revision "$REVISION"
bun --no-env-file examples/assets/library.ts forget --library "$INDEX" --source studio --revision "$REVISION"
```

Each change produces a fresh revision. Neither command removes files or modifies a project.
The CLI compares the reviewed revision under an exclusive sibling lock before publication. Keep
one writer per private index. After an interrupted write, stop all writers, inspect the old index and
the sibling `.lock` file and remove only a confirmed abandoned lock. A checksum detects accidental
index edits. Keep trusted backups and reindex when the origin is uncertain.

## Host integration and limits

Use `@rezics/distribution/library` for portable queries, project matching and change reports.
Use `@rezics/distribution/local` for a Node-compatible host with explicit filesystem consent.

```ts
import { findLibraryFiles } from '@rezics/distribution/library';
import { loadAssetLibrary, saveAssetLibrary, syncLibrarySource } from '@rezics/distribution/local';

const before = await loadAssetLibrary(indexPath, true);
const refresh = await syncLibrarySource(before.library, { name: 'studio', root: chosenFolder });
const revision = await saveAssetLibrary(indexPath, refresh.library, before.revision);
const audio = findLibraryFiles(refresh.library, { kind: 'audio' });
```

Supply the trusted particle reader in `particles` when indexing supported profiles. Keep report
and index destinations outside every source. There are at most 64 sources, 50,000 indexed files
and 256 projects in a 64 MiB index. One source admits up to 100,000 visited entries, 16 subfolder
levels, 128 GiB of recognized files and 2 GiB per file. A tracked project may have 4,096 distinct
pins. A local selection accepts 2,048 paths. The lower [intake limits](INTAKE.md#reuse-the-reader)
apply to drafts. A failed or incomplete scan never replaces the saved index.

## Record a release or episode

After **sync**, choose the final approved files. The `record` command verifies each
selected path against the registered folder, captures a project in a new private file
and tracks that project in the index. Use one unique project name per release or episode.

```sh
bun --no-env-file examples/assets/library.ts record --library "$INDEX" --source studio --root "$ART" \
  --file studio-bells.wav --name release-1 --output .temp/release-1.json
bun --no-env-file examples/assets/library.ts record --library "$INDEX" --source studio --root "$ART" \
  --manifest fonts.json --name episode-3 --output .temp/episode-3.json
bun --no-env-file examples/assets/library.ts sync --library "$INDEX" --source studio --root "$ART" --full
bun --no-env-file examples/assets/library.ts find --library "$INDEX" --kind audio --query vocal --unused
```

Use a trusted [file list](INTAKE.md#recheck-a-delivery) such as `["titles.ttf","dialogue.otf"]`
instead of repeated `--file` arguments for `record`, `pins` or `draft`. The respective
selection limits still apply. With two files near the end of a large index, a separate
search for each path would scan that source twice. One pass now resolves all requested
paths in input order with at most 2,048 retained pins. Selected bytes are verified as before.
The snapshot is saved first. If the index changed, review
that file and retry with `track`. Use the existing replacement procedure to revise a name.

Each sync lists `affectedProjects` once per project with a changed or removed old pin,
including changes beyond the 100 examples. It excludes unique unchanged relocations.
The list is conservative when mirrors remain or moves are ambiguous. The extra scan
visits the existing change records and their project matches, retaining at most 256
names. Re-render affected scenes separately. Unused audio omits identical renamed
copies, while a fresh render can escape the filter.
