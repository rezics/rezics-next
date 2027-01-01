# Publish a multi-file game

Build one directory for the selected system and architecture. Put `play` (Linux) or `play.exe`
(Windows) at its root. Use portable relative file names and ordinary files. Keep the entire
`saves` tree for players. Choose content you may redistribute. Use a separate immutable
release for each independently installable edition, language set or optional expansion.
A public ZIP cannot enforce private purchase rights.

Run from the project root. Choose output files outside the source directory.

```sh
bun run --cwd packages/launcher-core game:pack ./game ./light.zip linux x64 \
  https://cdn.example.org/light/2/linux.zip \
  https://cdn.example.org/light/2/linux.zip.index
```

The command writes a ZIP64 archive and `light.zip.index`. Both output files must be new.
Upload them without transformation to the declared locations. Use immutable URLs and
enable HTTP byte ranges on the origin and CDN. Insert the printed JSON into
`release.artifacts` and follow [publication](../../../services/kernel/src/launcher/README.md).
The publisher supplies the source repository, commit and licence for this release. The
catalogue checks authority and file identities. The submitter remains responsible for
build provenance and for making the files available.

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

## Updating and recovering

Review the desired version. When a prior installation of the same package and target
is available, Library looks up its local recovery copy by instance ID. It scans the
old index into temporary SQLite storage, verifies each selected range against the new
index and writes matching bytes to a new file. Missing ranges can be requested
together. A missing or damaged source falls back to the approved publisher files.
Only the completed ZIP digest can authorize extraction. Reuse reduces network traffic.
It still requires a separate, verified copy of the new build and disk space for staging.

Pause or reopen the [download](tasks.md#resume-a-game-download) to reuse its retained
prefix. The old installation remains independent. Repair can work offline from the
verified ZIP and index. It replaces declared files only, leaving saves and other player
files in place. An unavailable index or recovery file requires the original release
to be available for online repair. A different version is a new installation.

[Multi-file acceptance](../../../packages/launcher-core/test/game-payload.test.ts)
covers a changed resource, a reused map, an offline repair and the original save.
