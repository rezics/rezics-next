# Publish a multi-file game

Build one directory for the selected system and architecture. Put `play` (Linux) or `play.exe`
(Windows) at its root. Use portable relative file names and ordinary files. Keep the entire
`saves` tree for players. Choose content you may redistribute. Use a separate immutable
release for each independently installable edition, language set or optional expansion.
A public ZIP cannot enforce private purchase rights.
To select optional directories at build time, see [language editions and expansions](game-editions.md).

Run from the project root. Choose output files outside the source directory.

```sh
out="$PWD"
bun run --cwd packages/launcher-core game:pack "$out/game" "$out/light.zip" linux x64 \
  https://cdn.example.org/light/2/linux.zip \
  https://cdn.example.org/light/2/linux.zip.index > "$out/light.json"
```

The command writes a ZIP64 archive and `light.zip.index`. Both output files must be new.
Upload them without transformation to the declared locations. Use immutable URLs and
enable HTTP byte ranges on the origin and CDN. Insert the object in `light.json` into
`release.artifacts` and follow [publication](../../../services/kernel/src/launcher/README.md).
The publisher supplies the source repository, commit and licence for this release. The
catalogue checks authority and file identities. The submitter remains responsible for
build provenance and for making the files available.

## Inspect the package and its update

Keep the ZIP, its adjacent `.index` and the matching JSON for each version.
Check the new files alone or supply the previous ZIP and JSON as the final pair.

```sh
bun run --cwd packages/launcher-core game:inspect "$out/light.zip" "$out/light.json" \
  "$out/previous.zip" "$out/previous.json"
```

Inspection reads the local files, verifies the ZIP and file list, and extracts a private
temporary copy beside the new ZIP. It never launches a game or contacts a URL. When given
two builds for the same target it assembles the update with Library's range reader. The
new ZIP stands in for a server that honors every request. A damaged or missing old block
increases the amount read from that ZIP. `transferBytes` counts the new index plus archive
bytes actually read through that reader. `stagedBytes` adds the full recovery archive,
its index and the playable files once each. Allow extra capacity for filesystem metadata,
block rounding and temporary lookup tables. The temporary files are removed at the end.

To include the local file reuse available to an installed player, append
`--installed DIRECTORY` after the previous ZIP and JSON. The directory must contain
`game/` and the previous `verified-game.index`. The tool checks the index and uses
only named publisher files. It never scans saves. Close the game before inspection.

The update report counts bytes written into the new archive in `archiveBytesWritten`.
`extractedBytes` counts data streamed from that archive into playable files.
`clonedBytes` counts files installed through a verified filesystem clone instead.
The index is a separate copy of `indexBytes` bytes. These counters describe file
operations. The filesystem determines physical writes and shared space.

## Why a stored ZIP and a separate index

A browser can save an ordinary ZIP. Library can request the same file in ranges.
Storing each member without compression bounds its expanded size and keeps a small
edit from shifting the block boundaries of every later member. The publisher walks
the tree in deterministic case-folded component order, fixes timestamps and preserves
the executable bit. The ZIP writer retains member metadata and streams file contents.
A full installer embedded in a single opaque file cannot expose its internal changes.

The UTF-8 index has one JSON array per line. A record `[null, length, sha256]` names
the next contiguous range, up to 1 MiB. A record `[path, length, sha256]` names one
uncompressed file. The sum of all ranges includes headers and the central directory.
The reviewed release pins both files independently. Paths in the ZIP and file list
must agree exactly. Only a verified regular file can enter an empty installation
stage. A device checks the complete package and every extracted file before publication.
Copying the release link for a specific computer carries the sizes and digests of
both files. The recipient requests a new installation review for that exact pair.
Changing either file invalidates the shared selection.

## Updating and recovering

Review the desired version. When a prior installation of the same package and target
is available, Library looks up its local recovery copy by instance ID. It scans the
old index into temporary SQLite storage, verifies each selected range against the new
index and writes matching bytes to a new file. Missing ranges can be requested
together. A missing or damaged source falls back to the approved publisher files.
Only the completed ZIP digest can authorize extraction. Reuse reduces network traffic.
It still requires a separate, verified copy of the new build and disk space for staging.
On filesystems that support copy-on-write clones, unchanged large members can share
physical blocks. Each cloned file has an independent name and permissions. Library
checks its digest after cloning. A local edit or an unsupported filesystem causes
extraction from the verified archive instead. Space planning assumes no sharing.
The initial space estimate assumes an expanded game as large as the archive. After
reading the index, Library counts the disk blocks needed for individual files and
directories. For a repair on another drive it checks both volumes. A game can still
run out of space if storage usage changes while the transfer is in progress.

After uninstalling with saves retained, Library reinstalls in the original location.
Reconnect that drive before starting the download. A reinstall keeps the complete
stage while copying verified files back. Review the space for both copies, including
the original game volume when you moved the installation to another drive.

Pause or reopen the [download](tasks.md#resume-a-game-download) to reuse its retained
prefix. An interrupted installation recovers both the ZIP and its index from staging.
Publishing the installation consumes both files together.
If the complete archive fails verification, Library compares ranges with
the pinned index, requests adjacent damaged ranges together, and repeats the full
digest check. An interrupted range transfer keeps the other blocks for the next
attempt. A source without range support can require a full download.
The old installation remains independent. Repair can work offline from the
verified ZIP and index. It replaces declared files only, leaving saves and other player
files in place. An unavailable index or recovery file requires the original release
to be available for online repair. A different version is a new installation.

## Copy a game to another device

1. Close the game. In Library, choose **Copy to another device**, then select a shared
   folder or a removable drive. Review the destination and size. The copy under
   `REZICS Transfers/<game-id>` contains only `verified-game` and, for ZIP builds,
   `verified-game.index`. It excludes the working directory, saves, settings and receipts.
2. On the other computer, open the exact release page or the Library catalogue.
   Confirm its platform, licence and file identities. Choose the option to reuse a
   copy and select that game's folder under `REZICS Transfers`. Library confirms
   availability with the catalogue and checks the bytes locally. Missing ranges come
   from the approved download locations. Allow for a complete download if reuse fails.
3. Wait for installation to finish. The installed game has its own verified files.
   You can disconnect the drive or remove the exported folder when nobody needs it.
   The original installation stays in place. Transfer private saves separately.

This operation does not discover devices or start a server. A player who only wants
to watch the running game can use [paired viewing](../../../apps/library/remote-play.md).

[Multi-file acceptance](../../../packages/launcher-core/test/game-payload.test.ts)
covers a changed resource, a reused map, offline repair and an independent installation
from an export without the original save.
