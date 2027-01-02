# Package a language edition or expansion

Use `game:pack` to publish a complete playable edition for one platform and architecture.
Select the base game and any redistributable language or content directories at build time.
Players review and install one immutable release. They do not need a previous installation.

## Arrange the source files

Keep each optional directory outside the base game. Give its files the exact relative paths
the game expects. For example, a Linux build can use these source directories.

```text
light/
  linux-x64/
    play
    assets/text/en.json
  french/
    assets/text/fr.json
  coast/
    assets/maps/beach.dat
    assets/text/fr-coast.json
```

The base game must already know how to find these files and choose its language. The packer
keeps the base entry point, `play` for Linux or `play.exe` for Windows. It does not change a
language setting, rewrite files or load extensions at runtime. If a translation needs to
replace an existing file, build the desired base variant first.

## Build two editions

Run from the repository root with the example tree in `light`. Choose a fresh output directory.
Replace the example URLs with permanent, public locations for the new files.

```sh
set -eu
src="$PWD/light"
out="$PWD/light-editions"
mkdir "$out"
cdn=https://cdn.example.org/light/2/linux-x64

bun run --cwd packages/launcher-core game:pack "$src/linux-x64" "$out/fr.zip" linux x64 \
  "$cdn/fr.zip" "$cdn/fr.zip.index" \
  --language "$src/french" > "$out/fr.json"

bun run --cwd packages/launcher-core game:pack "$src/linux-x64" "$out/fr-coast.zip" linux x64 \
  "$cdn/fr-coast.zip" "$cdn/fr-coast.zip.index" \
  --language "$src/french" --content "$src/coast" > "$out/fr-coast.json"

bun run --cwd packages/launcher-core game:inspect "$out/fr.zip" "$out/fr.json"
bun run --cwd packages/launcher-core game:inspect "$out/fr-coast.zip" "$out/fr-coast.json"
```

Both editions contain the base game and French text. Only the second includes the beach map
and its dialogue. Repeat either option for more directories. Each option adds the contents of
its directory at the game root, excluding the directory name itself. Omit both for the base game.

The writer combines identically spelled folders and sorts paths across all inputs. Reordering
the choices leaves the ZIP and index unchanged. It reads source files directly and writes no
merged working copy. The separate inspection command extracts a temporary copy to verify it.

- Use distinct, non-nested source directories containing regular files. Keep their contents
  unchanged during packaging. Write all output files outside those directories.
- Two files cannot claim the same path, even if their bytes match. A file cannot share a path
  with a folder. Case differences such as `Assets` and `assets` also conflict.
- Keep player saves out of every source. The top-level `saves` name is reserved. Empty folders
  are omitted. Each selected directory must contribute at least one file.
- Inspect and launch each combination on its target platform before publication. Inspection
  verifies file contents and never launches the game.

## Review and publish independently

Use a distinct package for each edition that needs its own updates. For example, bind
`studio.light-fr` and `studio.light-fr-coast` to the same game and give each a clear title.
This keeps the base and expansion recommendations separate. Assign each build a new release
ID, such as `fr-2-linux-x64` or `fr-coast-2-linux-x64`. Declare its languages, included
content and save compatibility in the release notes. Never combine two choices for the same
platform and architecture as artifacts of one release.

Upload each ZIP and its matching index. Put the corresponding JSON artifact in that release's
`artifacts` array. Review the source, licence, exact files, sizes and both hashes through
[studio publication](../../../services/kernel/src/launcher/README.md#studio-submissions-and-binding-review).
Follow the same review for every later change. Only include files you may redistribute publicly.
These editions provide no purchase checks, unlocks or private downloads.

[Multi-file publishing and recovery](game-builds.md) explains range reuse and repair.
The [edition fixture](../../../packages/launcher-core/test/game-editions.test.ts) shows the
expected archive order and conflicts.
