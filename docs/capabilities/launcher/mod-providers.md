# Mod providers for local games

A game extension identifies a local game by executable and optional [edition markers](extension-sdk.md#recognize-an-edition-and-suggest-saves). A separate extension can contribute a loader
for that game. Launcher owns the picker, directory checks, review and file changes. A loader never
receives a path to the chosen file or an archive stream.

## Manage mods offline

1. Close the game. Open **Game extensions** on its local installation and choose **Manage mods**
   for the loader you want. Check the provider, folder and file types. If the loader is missing,
   check that both it and its target game extension are enabled and that safe mode is off.
2. Choose **Import mod** and select a file or a ZIP. Check the destination, file names, sizes,
   starting states and resulting load order. Expand **SHA-256 checksums** to compare the bytes
   with the publisher's checksums. Use trusted sources because a game may execute mod code.
3. Choose **Apply changes** to import or **Cancel** to leave the game untouched. To activate a
   disabled file, choose **Enable**, check the proposed change and apply it. **Disable** keeps the file.
4. For an ordered loader, use the arrows to move an enabled mod one position. Filtering by file name
   keeps the original numbers. The arrows still use the full list, so check the resulting order.
5. **Restore configuration** previews the previous configuration after a successful edit. Restoring
   the first edit can remove a configuration that was originally absent. Installed files stay in place.
   A changed configuration blocks restore. Check the external edits, then **Rescan mods**.

## Choose a strategy

Each entry in `contributes.loaders` has a local ID, title, target game ID, relative directory and
allowed suffixes. The game must be a manually imported local installation. Built-in game targets
and managed releases do not grant this access. For example, the
[Starlight folders provider](../../../examples/launcher/extensions/starlight-folders/manifest.json)
uses this entry alongside a separate skins folder.

```json
{
  "id": "packs",
  "title": "Ordered packs",
  "game": "example.starlight/game",
  "directory": "Packs",
  "extensions": [".pak"],
  "strategy": "list",
  "stateFile": "enabled.txt"
}
```

| Strategy | What Launcher changes                                                                                                                         | Initial state on import                                        |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `rename` | Appends or removes the exact `.disabled` suffix. The game must ignore disabled files.                                                         | Enabled                                                        |
| `list`   | Writes enabled file names in order, one per line, preserving the existing UTF-8 BOM and line ending style.                                    | Disabled                                                       |
| `script` | Asks a sandboxed function to read or generate one UTF-8 state file. Launcher reads back generated text to verify the requested enabled order. | Determined by the provider reading the unchanged configuration |

For `list` and `script`, declare a `stateFile` ending in `.txt`, `.cfg`, `.ini` or `.json` within the
mod folder. It must use a different suffix from the mods. The limit is 128 KiB. The
[script example](../../../examples/launcher/extensions/starlight-loader/manifest.json) keeps unrelated
settings when changing an ordered JSON list. See the [script input contract](extension-sdk.md)
for the types. Reject malformed input and return each installed file exactly once.

## Route one batch to several folders

The [Dawn scenery example](../../../examples/launcher/extensions/orchard-loader/manifest.json) declares
`directory: "Addons/Scenery"`, `extensions: [".scene"]` and this `additionalRoots` list.

```json
[{ "directory": "Addons/Sound", "extensions": [".sound"] }]
```

A flat ZIP containing `valley.scene` and `rain.sound` proposes one file in each folder. Check the
destination next to each file in the review. Launcher stages each file in its destination and uses
one receipt for the batch. A collision or changed file stops the batch. The ZIP cannot specify a
path. A single-file import follows the same routing rule.

Use up to seven additional directories. Give each suffix a single destination, with at most 16
suffixes per directory. Directories must be distinct and cannot contain one another. All roots
share a strategy. With `rename`, each file stays in its own directory. With `list` or `script`,
there is one load order and one configuration file in the primary directory. Scripts still receive
bare names, with no paths or native operations. Each change binds the review to every folder's
contents and identity, the selected installation and the active game and loader revisions.

## What the host checks

- Only declared folders under the executable's directory are eligible. The Launcher profile and
  save folder are excluded. Linked directories, linked mod or state files and ambiguous names
  block management. The limit is 1,024 matching files per loader across all roots.
- Two active loaders can share a folder if their file suffixes and configuration paths are disjoint.
  A loader cannot claim another loader's state as content. A conflict names both providers. Disable
  one in **Extensions**, or give the loaders distinct paths before reinstalling.
- A single mod may be up to 1 GiB. A ZIP may contain 1 to 256 regular files directly at its root.
  The archive and the total expanded data are each limited to 1 GiB. Use stored or deflated entries
  without encryption. Every entry must be a supported mod. Nested paths, links, duplicate names,
  existing destinations, checksum failures and extra files such as readmes reject the batch.
  When a loader declares `.zip` as a mod type, Launcher copies the ZIP intact.
- Preview does not install files. Applying repeats the review, verifies the digests and stages the
  complete batch before publishing any mod. The game and profile filesystems must each support
  hard links. They may be on different drives. Configuration restore does not undo imports.

## Play after an interruption

Play checks unfinished imports and renames before it starts a local game. This includes direct play,
child tracking, the terminal host and [Steam shortcuts](steam-shortcuts.md). Launcher holds the launch
locks while it checks the installed game and active loader, verifies the receipt and reconciles the
files. This step uses the loader's declared destinations without running its script. It leaves unrelated
installations and files alone.

A protected play review never changes mods. If it finds a pending change, open **Manage mods** for
that loader first, then review protected play again. An interruption after approval triggers the same
recovery checks at launch. The recovered game must still match the approved review.

If Play stops with a mod issue, keep the game closed and preserve the profile's `workbench` folder.
Each receipt name includes the installation, extension and loader IDs. The installation that made the
change owns recovery. When another registration shares the affected folder, switch to the owner,
restore it from the archive if necessary and open **Manage mods** there. Restore missing registration
records from a trusted backup. If a loader is unavailable, check safe mode, restore the matching game
and loader extensions and enable them. The loader view gives more detail about changed files or
conflicting paths. Retry Play after resolving the discrepancy.

## Recover an interrupted rename

With a **File renaming** loader, compare both names and optionally expand **SHA-256 checksum**
before applying. The file stays in its folder. Review the opposite toggle to reverse a change.

To check the result before playing, reopen **Manage mods** for the same game and loader.
When this read recovers the change, it reports the resulting state. A later read shows the ordinary
file list. With the original name present, Launcher keeps it and rolls back any verified second link.
With only the reviewed destination present, the rename completed and Launcher keeps the new name.

The host writes an exclusive flushed `mod-toggle-*.json` receipt under the profile's `workbench`
folder before linking the new name. Removing the original link commits the rename. Recovery checks
the loader scope, destination directory identity, file identity, link count, size and SHA-256.
If these checks fail, preserve the game folder and receipt. Check for changed names, outside links,
a moved installation or a damaged receipt. Resolve discrepancies from a trusted backup before
reopening the loader. Unrecorded hard links remain blocked.

## Recover an interrupted import

Launcher also checks for unfinished imports when reading the loader folder, including during
preview and apply. Recovery does not need the original ZIP.

The profile's `workbench` folder holds a flushed `mod-import-*.before.json` receipt before the first
file is published. The receipt binds the loader, routing rules and destination directory identities to the staged file identities, names,
sizes and SHA-256 digests. Launcher creates an exclusive `.after.json` link to that receipt when all
files have been published.

- With only a before receipt, Launcher rolls back the uncommitted batch. Each published file must
  still share its recorded identity and content with its temporary link.
- With an after receipt, Launcher keeps the published mods and finishes removing temporary links.
  It removes the after receipt last. Cleanup can resume if interrupted again.
- If the receipt, scope, link count, identity or file contents no longer match, recovery stops. The
  diagnostic identifies the affected file when possible. Preserve the folder and both receipt names
  if present. Check for external edits, moved installations or a changed loader. Resolve the discrepancy
  from a trusted backup before rescanning. Files outside the receipt stay untouched, including unknown
  temporary files left by a stop before staging finished.

If you moved an installation intact on the same volume, [locate its executable](local-game.md#locate-a-moved-game)
and reopen the same loader. Recovery resolves current destinations from validated suffix rules.
It requires the recorded directory and file identities in every affected root before deleting anything.
A copy on another volume, a replaced folder or a different route fails this check. Keep the original
files and receipt while resolving the discrepancy. A review made before the move must be repeated.

## Test through the host

Use a disposable profile with the [game and loader walkthrough](extension-sdk.md#try-a-game-and-a-separately-maintained-loader).
Install the folders provider above, then use `extension-context` to find the instance's loader IDs.
Pass this JSON to `preview-extension-mod` beside a test ZIP containing `alpha.pak` and `beta.pak`.

```json
{
  "instanceId": "your-local-instance-id",
  "loader": "example.starlight-folders/packs",
  "action": "import",
  "file": "packs.zip"
}
```

Check `imports` for both SHA-256 digests and `mods` for two disabled files. Pass the same request
with the returned `revision` to `apply-extension-mod`. Use `extension-mods` with just `instanceId` and
`loader` to inspect the result. The read that reconciles an interruption includes `recovery`
with the operation kind, completion flag and either the import count or toggle name and enabled state. Repeat the preview and apply steps for `toggle` with `name` and
`enabled`, `move` with `name` and `direction` (`up` or `down`), or `restore` by itself.
Change a file between preview and apply to verify that a stale review cannot be reused.

For an [associated Steam installation](local-game.md#shared-installations-across-launcher-profiles),
the manifest digest participates in both the review and the recovery receipt. If Steam changes it
after a partial import or rename, preserve the receipt and both versions of the files. Check the
installed build before retrying. Restoring an individual file cannot roll back a Steam update.
