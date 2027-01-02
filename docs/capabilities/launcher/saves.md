# Local saves

Players can back up an instance or a selected Minecraft world, see the history and choose what to restore.
The headless command can list worlds and backups, create a checkpoint, and preview and apply a reviewed
restore through the host that owns the profile. It can also pin or delete snapshots and export or import
portable bundles. It uses the same version, destination and game-closed checks as desktop. A successful
change refreshes Save history for the affected instance in an open desktop window.
[Backup commands](../../../apps/library/backups.md)

With the game closed, players can preview a Minecraft Java world folder or ZIP and import it under an available
folder name. When the source name is taken, the preview suggests the next available suffix, including when
the only difference is case or Unicode normalization. An explicit name stays fixed through review. The host
checks the destination again after staging. A conflict asks the player to choose another name.
Linux publishes the exact destination with glibc's `renameat2(RENAME_NOREPLACE)`. This claims the name
and moves the staged world in the same filesystem operation. A filesystem that cannot perform that
operation returns an error and preserves the destination. The standalone Host uses its bundled Bun
runtime. The Linux development desktop uses a small helper built with the desktop and run by the
workspace Bun.
[Linux rename semantics](https://man7.org/linux/man-pages/man2/rename.2.html#DESCRIPTION)
Launcher's import staging and the new world location must be separate from the source. The host checks
these paths again before clearing the staged world. Files alongside the staged world are preserved.
A folder must contain `level.dat` at its root.
A ZIP can contain it at the archive root or within one
world folder. Launcher checks the source again when importing and stages an independent copy before publishing
it. The preview reads the stable release name recorded in `level.dat` when available. Importing a world saved by
a newer stable release shows both versions and requires confirmation. The host rechecks the source and the
destination version before copying. Worlds without a recognized release name can still be imported. Close the
source game in its launcher before copying an external folder. An imported world is immediately
available for backup or export as a standard ZIP. The archive and expanded world each have a 2 GiB limit.
Runtime lock files are skipped. Minecraft and its mods determine whether the world can open in the destination version.
Desktop offers Cancel transfer while inspecting, importing or exporting. The Host CLI uses Ctrl+C for the
same operations. A cancellation encountered during reading, staging or compression closes the transfer and
clears its staged files. A cancelled import keeps its preview for retry. Once publication starts, the
final rename or link determines the outcome. An earlier completed transfer remains available.
[Prism world transfer task](https://github.com/PrismLauncher/PrismLauncher/blob/5a52fca7e8e221a678c375775a19d2b311863aa7/launcher/minecraft/WorldTasks.cpp#L31-L68)
The Host CLI accepts an explicit folder or ZIP and a destination instance. Its review records the local
source, inspected revision, destination release and requested folder name. The apply command rechecks the
reviewed source and release without reopening the preview and publishes the world under an available name.
Imports refresh the world list when the desktop owns the profile. The export command writes the same
portable ZIP as desktop.
[Minecraft world commands](../../../apps/library/minecraft.md#import-and-move-worlds)

Game exit schedules an instance backup even when the process reports a failed exit.
[Child tracking](local-game.md#when-another-program-starts-the-game) waits for the launch tree to
finish or for explicit confirmation if tracking is unavailable. After a host restart, clear the interrupted
session and create the backup manually. Launcher shows the
backup while it runs and provides a retry in Save history if it fails. Manual backups leave the last
automatic result in place. Play remains available when snapshot storage is obstructed. Launcher recovers
live restore transactions before starting the game.
When none of the instance's save folders exists yet, the automatic backup creates no checkpoint. A previous
storage or read failure remains visible until an automatic backup succeeds. An explicit backup or retry
still reports when it cannot find a save folder. Ludusavi also skips planning a backup when its scan finds
nothing to process. [Ludusavi backup planning](https://github.com/mtkennerly/ludusavi/blob/c4c2ca9943e841a7c052a59e9757535e77e80e0a/src/scan/layout.rs#L1041-L1059)
The Host CLI reads automatic backup status for a batch of installed games. A row can report idle, running,
failed with a recovery message, or an invalid instance. A caller can retry an automatic backup for a closed
game and read its resulting checkpoint. The retry updates the same status and history shown in Save history.
Automatic backup reuses the preceding automatic snapshot for that instance when the save roots, their contents
and game context still match. For Minecraft, context includes the version, loader and enabled mods.
For a visual novel, a direct launch and each named preset have distinct contexts. The preset ID, name,
language and patch labels come from the setup resolved at launch. Changing any of those labels creates
another automatic checkpoint even when files match. Launcher reads both the live and stored files
before reusing a snapshot. It creates a new checkpoint when the preceding backup is missing or damaged.
Manual backups always record a new checkpoint. Automatic backup leaves earlier checkpoints available for restore.
Restore requires the game to be closed and creates a recovery
snapshot for any live save roots it will replace. For a world restore, the recovery snapshot keeps that
world scope. The preview compares the destination with both the recorded instance version and the newest stable
release found in the backed-up worlds' `level.dat` files. It shows the newer version that requires confirmation.
Restore checks the versions against the staged backup before creating the recovery snapshot or replacing files.
The game determines actual world compatibility.
Every local backup, including an imported copy, requires a SHA-256 digest for each save root.
Restore checks the copied files, paths and empty directories in staging before it backs up or replaces live saves.
Export checks the same record before writing a portable backup. If verification fails, the current saves and
the backup remain available. Hashing reads each file once as it is copied. Minecraft backups retain the world
release summary for previews.
Save history reads only metadata and validates each local snapshot independently. A missing digest or
unreadable record leaves its directory untouched and appears with its ID and issue alongside the readable backups.
History remains available while a live restore journal needs
attention. The Host CLI's `list-backups` keeps its array of readable records and `backup-history` returns
both the records and their issues.

## Review the saves replaced by a restore

In **Save history** or **Cloud saves**, choose **Preview replaced saves** on the current restore receipt.
After a restart, open **Task Hub → Recent tasks** and choose that action on the completed restore.
Dismissing a task clears its receipt and leaves local backups in place. Review the
**Before restore** copy for that operation. When backups look alike, match the short reference on
the receipt, in the history and in the preview. Recheck the destinations and shared installations
before confirming another restore. Cancel leaves the saves unchanged.

A successful `restoreSnapshot` returns `recoverySnapshotId` for the copy it created, or `null` if it
replaced no save folders. The receipt offers the preview only when the same installation's history
contains that ID. If the copy is unavailable, another backup with the same name or time cannot take its place.
The [terminal host](../../../apps/library/backups.md#review-an-installation) accepts the saved
`restore-backup` receipt in `preview-replaced-backup` for the same check.

## Recognize visual novel backups

**Saves** identifies automatic backups by the setup used when the game ran. Compare the two setups in
**Preview restore** before replacing shared files. A renamed, changed or deleted preset keeps its earlier
labels in the backup. Restore replaces the selected save folders and keeps your current launch selection.
To play with a different patch, review **Launch presets** before starting the game.
For repeated checks, [`backup-setups`](../../../apps/library/backups.md#review-an-installation)
compares the historical sessions with the currently selected preset by ID and labels.

These labels describe the session ending at backup time. They cannot prove which program created a
save, whether a patch was active or whether a different setup can read it. A failed exit can also leave
an automatic backup. Manual backups, explicit retries, **Before restore** copies and imported backups
do not infer a session from the current selection.

Local history and restore previews can return `visualNovelSession` with `kind` of `direct` or `preset`.
A preset includes its local ID, name and optional language and patch labels. Launcher excludes executable
paths, working folders and arguments from this field. The field stays out of portable and cloud backup
manifests. The save files themselves still contain whatever the game wrote.

### Restore after moving a visual novel

Reconnect a missing drive or update the existing installation in **Settings** before restoring. If a
manually selected save folder and its parent are both missing, Launcher stops the restore. It can still
recreate a deleted save folder when its parent remains in place.

Choose **Preview restore** for the checkpoint you want. If a folder of the same kind now points elsewhere,
check the current path and choose a destination or **Leave in backup**. Unchanged folders keep their
default selections. Check all targets and any shared installations before restoring. A later change to
a target or its contents invalidates the preview. **Before restore** uses the paths of the files replaced
at restore time.

Each new local visual novel backup retains a digest of the resolved path for each saved folder. A move
creates a distinct automatic checkpoint even when the save contents are identical. The digest never enters
a portable or cloud manifest. Imported backups and records without location history use the standard
folder matching rules. The path check cannot distinguish a replacement drive mounted at the same path.

## Interrupted restores

The restore journal records the configured destinations, directory identities and SHA-256 digests
of each incoming save tree and each original covered by **Before restore**. Recovery checks all roots
before moving the first one. It checks the contents of a staged tree again before deleting it.
New files, missing files, even equal-length edits, and unexpected staging entries can stop recovery.
A partially published restore rolls back to its originals. A committed restore keeps the published
saves and cleans up verified previous copies.

If Launcher reports changed contents, close the game and pause any sync tools. Preserve separate
copies of the live saves, the instance's `restore-journal.json`, the backup history and each adjacent
`.rezics-restore-<operation>-<index>` folder. Keep the original directories in place. Recovery can
retry when the conflicting changes have been identified, saved separately and resolved. Do not delete
the journal to dismiss a warning. A changed or incomplete receipt may require manual recovery.

Launcher only recovers a version 3 journal. If the journal format is unsupported, Launcher leaves the
journal and every copy in place for manual recovery. An incomplete copy interrupted before its digest
was recorded can leave a sibling folder ending in `.preserved`. Inspect that folder for newer saves
before deciding what to keep. The
[recovery tests](../../../packages/launcher-core/test/save-recovery.test.ts) exercise interrupted
publication, changed files, multiple save roots and safe retries.

On Linux and Windows, restore and recovery move save directories only to vacant destinations. Recovery
returns a partially applied save to staging before moving the original back. A destination created
after a check keeps its files and leaves the journal available for retry. Snapshots and portable exports
use the same exclusive directory operation when they publish their completed data.

## Portable backups

Players can pin a backup they want to keep, unpin it and explicitly delete an unpinned backup. An export
writes a new portable backup folder inside the selected directory. An import validates
the manifest, payloads and receiving instance before adding a new snapshot to history. It does not write
live saves. Players can preview and restore the imported backup through the usual save controls. Portable
data identifies save roots and world scope independently of their machine paths.

Visual novel imports retain each recognized save folder in the portable backup. The restore preview selects
matching folders and lets the player choose a new destination from the receiving instance's configured folders.
The player can leave any source folder in the backup and choose a distinct destination for each folder to
restore. The preview shows the exact targets. The desktop restore requires a current preview for those paths
and the identities of existing folders. The host rechecks the configured destinations before committing the
staged files. A changed destination requires another preview. The recovery backup contains the live folders
the restore will replace.

### Shared save folders

Previewing a visual novel or a local game checks the selected destinations against the save
folders Launcher can identify for other active and archived local installations. A shared folder
can be the same path or a folder inside another game's saves. Each affected destination lists the
other installation IDs and any overlapping paths. Check the platform and ID for same-name editions.
Launcher refuses to restore over a registered game executable.

To avoid changing shared files, choose **Leave in backup** for that visual novel folder or cancel
and check the save settings. To replace the shared saves, acknowledge the affected installations
and choose **Restore shared saves**. Changing a destination clears the acknowledgement. The host
rechecks the sharing information before publishing files. A new or changed overlap requires a new
preview. Look for **Before restore** in the history of the installation where you started the
restore. Other installations keep their own histories. Launcher cannot identify every custom
in-game path or an unregistered copy.

## Private cloud backups

Open **Cloud saves** in the connected Library and choose the local installation linked in **Game profiles**.
The device needs private file read permission to list or download backups and write permission to upload
or delete them. A portable profile identifies one edition. Two installations with the same Subject can
keep independent histories. Signing in and closing a game never transfer a save.

1. Choose an existing local backup or create one with the game closed. For Minecraft, choose one world.
   Full-instance Minecraft backups stay local. For a visual novel, check every listed save root before
   uploading. For an [imported local game](#imported-local-games), choose its dedicated folder first.
   Each root includes all its files, so use a manually selected folder only for saves.
2. Review the game, portable profile, scope, file counts and transfer size. If another copy exists, identify
   the generation you continued playing or keep the new copy as a separate variant. A completed identical
   backup already satisfies the upload. Completed generations stay available until explicitly deleted.
   An upload reserves its full size. To resume, review the same backup within seven days of starting the upload.
3. On the receiving device, link the intended installation to the same profile. Choose the generation by
   world, date, size and checksum. When the world is missing from both local saves and history, its short
   identifier appears until the verified download supplies the folder name. Download each diverging
   variant separately to keep both in Save history. Compare the device identifier, game version
   when known and shared ancestor before restoring. **Backup made** is the client snapshot time.
   **Upload started** is the server reservation time. An older offline backup can arrive later.

   New uploads reserve one account slot and the entire archive size. Account storage separates
   pending transfers from Trash. **All account backups** includes missing games. To keep a copy before
   removal, download the exact generation through its linked game and choose **Export**.
   Review the resulting slot count and retained bytes. A changed projection stops removal.
   Trash reserves a slot and the full size even for a discounted backup. Clearing ends recovery
   immediately. Slots and bytes return when permanent removal finishes.
4. **Download to Save history** imports a new local backup labeled with the cloud generation. Live saves
   stay unchanged. Choose **Preview restore** to inspect the world, version risk, current saves and
   replacement, or map visual novel folders. The [local restore](#interrupted-restores) checks the
   reviewed destinations again and keeps a recovery backup of any live saves it replaces.
5. Review deletion for the exact cloud generation. This also lets you cancel an unfinished upload or
   finish an interrupted deletion. Other generations and local backups remain independently recoverable.

### Publisher-declared native saves

**Cloud saves** starts in local-only mode for each managed game. Check the publisher's directory
and format before play or after exit. Link the same game profile, then choose **Check private backups**
for this visit. **Use local saves only** closes that review. Nothing uploads at launch or exit.
Local history and offline restore remain available when disconnected.

Portable native backups require the same package, release, version and declared format.
The offline export manifest and private archive contain the same scope digest. Import checks it
before adding history, then restore checks it again. A local-only build can still export for
recovery with its exact build. A manually selected folder cannot receive a managed backup.
Changing update channels leaves saves in place. Each installed release keeps separate history.
A change to a published save declaration requires review even if the executable is identical.
Moving the same managed installation keeps earlier eligible snapshots and creates the declared
folder even before first play. A move expires an open folder review. The Linux and Windows directories may differ. Only the declared directory travels. Other scopes
remain visible but unavailable for transfer. The archive repeats the scope so a mismatch stops
before import. Re-check the exact receiving folder before confirming. Imported-game file rules
below also apply to managed backups.

## Imported local games

1. In the imported game's **Settings**, select an existing **Save folder** used only by this
   installation. For cloud transfer, explicitly select the folder even when the game already uses
   `saves` or `game/saves` during ordinary or protected play. Starting a protected run does not
   select a cloud source. Accepting a built-in or [provider suggestion](local-game.md#review-a-suggested-save-folder)
   after reviewing its destination also counts.
   Keep the executable, shared data, accounts and unrelated files outside this folder.
2. In **Profile and sync**, link this installation to its edition. In **Cloud saves**, check the
   folder, close the game and create a local backup or select an eligible one. **Review upload**
   lists the files and subfolders in that snapshot and the size of the complete archive. Confirm that
   these are the files you want to send. Playing further does not change the reviewed snapshot.
3. On the other PC, configure its own dedicated folder, which can be empty. Link the matching
   installation to the same profile. Check the generation and confirm the receiving folder before
   downloading. **Preview restore** shows exactly what will be replaced. If the selected folder
   changes, return to the original settings or download again for the new destination.

A local fingerprint ties each eligible backup to the installation, executable, working directory and
chosen save path. It stays out of portable files. Transfer and restore also check for overlaps with
other installed games’ configured save folders. Earlier snapshots without this record, default-folder
backups and ordinary portable imports stay local. A cloud download carries a
distinct `local-save` header because visual novels can also have a manually selected folder.

The [file checks](../../../packages/launcher-core/src/local-cloud-save.ts) accept one nonempty save tree,
up to 2,048 entries, 12 nested folders and 2 GiB including archive details. Supported extensions include
`.sav`, `.save`, `.dat`, `.srm`, `.sl2` and RPG Maker saves. Recognizable slot and checkpoint
names can also be extensionless or use JSON.

A portable Ren'Py slot can travel with `persistent` and `persistent.bak`. RPG Maker MV and MZ can
include `config`, `global` and numbered `file` saves with the matching `.rpgsave` or `.rmmzsave`
extension and their `.bak` copies. Keep these companion files alongside at least one matching
slot, with no subfolders or other files. Launcher checks names during discovery and examines
contents at cloud review. A ZIP-based save, including a Ren'Py slot with a ZIP signature, stays
local because Launcher cannot inspect its contents. A link, program, hidden entry, suspected
credential or unrecognized file blocks the whole copy. These checks cannot identify all private data in game files.
Only confirm saves you trust. The same restrictions protect existing files at restore. Keep unsupported
games in local Save history. **All account backups** still allows removal and profile recovery independently
of the local folder.

### Integrity and interruption

The desktop authorizes each transfer in Main and checks the account, current installation binding and
reviewed generation list for that save scope. A changed list requires a new review. Concurrent children
of the same generation remain separate. Tasks reports transfer progress and cancellation. After an
interruption or lost response, check the updated list and review the same copy again. A completed upload may already
be visible. Retry an upload from the unchanged local snapshot to resume the matching reservation. If
the local snapshot was lost, discard the incomplete reservation and use a completed generation.

[Private save encoding](../../../packages/launcher-core/src/cloud-save.ts) frames the verified portable
manifest and its ordered root trees. The manifest carries the profile ID, save time, root counts and
hashes, and applicable world name, game and loader versions. Launcher omits machine paths, labels,
pins and mod lists. Save file contents travel verbatim and can contain data written by the game.
The private file index uses the SHA-256 of the normalized world name within that profile.

[Desktop transfer](../../../apps/library/src/main/save-transfer.ts) checks each outgoing chunk against
the reviewed bytes. The client verifies incoming chunks. An account- and service-specific cache keeps
partial downloads across restarts. A torn chunk is retried. A failed whole-file SHA-256 discards the
partial copy. Only a verified file reaches a fresh staging folder, where the decoder rejects unsafe
names, conflicting entries and mismatched profiles or worlds. Native import verifies the save roots
again before publishing the backup. The cache drops successful downloads and retired copies.

[Desktop fixtures](../../../apps/library/src/main/saves-cloud.test.ts) exercise interruption, rebinding,
divergence, deletion and restoring on a second installation. [Desktop interaction fixtures](../../../apps/library/src/renderer/saves-cloud.test.tsx)
cover local file confirmation and the separate restore decision. [Archive fixtures](../../../packages/launcher-core/test/cloud-save.test.ts) cover
missing worlds, sibling isolation, invalid paths, game family mismatches and damaged payloads.
