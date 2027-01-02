# Install REZICS packages and Overlay extensions

[REZICS Library](README.md)

Use the [terminal host](host.md) with the profile that will own the installation.
Keep the package, release and review revision together. Reopen the review when the selected release changes.

## Open-source games

Discover games with `search-rezics-packages` and JSON `{"kind":"native-game"}`. Use
`rezics-package-releases` with the selected `packageId` to list exact versions and platforms.
Pass `packageId` and `releaseId` to `review-open-source-release`. Check the source declaration,
compatible artifact, retained bytes and disk space. If confirmed, add the review's `revision` to
the original input and submit it to `install-open-source-release`. Start the returned instance
with `start-game` on the running host.

Close the game and run `verify-game-files <instance-id>` to check the installed build offline.
Ctrl+C cancels the check. The command reads the pinned file list, publisher files and recovery
copy without launching, downloading or changing game files. It returns the release and build
identity, `checked`, `missing`, `changed` and `blocked` counts, up to five relative path examples,
and separate `recovery` and optional `index` results. A failed index leaves `checked` at zero.
Read `next` before taking action. For `check-access`, reconnect the drive or resolve linked or
conflicting paths and verify again. For `repair-local` or `repair-online`, back up any edits to
publisher files and get approval before running `repair-open-source-game <instance-id>`.
Repair checks the local copy again and may download the exact build if the copy is unusable.
Verify again after repair.

Run `installed-game-releases` with the installed `instanceId` to browse other builds.
Follow `replacements.nextCursor` in `cursor`. The receipt status and compatible replacements are independent.
The first page also returns a suggestion when one fits the host and selected rollout. Read its notes
before switching versions. A paused or partial rollout can point back to a previous build with its own
save and mod requirements. Use `set-game-update-channel` with `instanceId` and `channel` to select
`stable`, `preview`, `test` or `pinned`. Pinning turns off suggestions. A channel change never installs
a new version. Use the same review and installation steps for a side-by-side version. Keep the old
instance to play it again. Resuming a ZIP requires both the archive and its matching index.

### Optional game diagnostics

In Library, sign in and open **Settings → Game diagnostics**. Sharing starts off. The choice
is private to this account and this device's Library profile. It stays local when you sync
preferences. Sharing requires both an online session with the separate `launcher:observe`
device permission and the enabled switch. **Report extension releases** (`launcher:report`)
only covers extensions.

At sign-in, expand **Collections, saves and more** and select **Allow game diagnostics when
enabled in Settings** if you want to permit this device. The option starts unchecked. To
change permissions later, **Manage device → Switch account or permissions** revokes the
current device grant before you sign in again. Review all permissions you still need.
After sign-in, review the separate sharing switch in Settings. The switch cannot grant access.

Turn off sharing to cancel pending reports without interrupting a game or download. You can
also turn it off while the account is available offline. Switching accounts, going offline or
signing out interrupts reporting. Signing back in uses that account's saved choice. Only
actions started with permission and sharing enabled can be reported. Turning sharing back on
never sends previous actions or queued work that began while sharing was off. Turning it off
does not remove observations already received by REZICS.

The desktop reports the reviewed package and build IDs, OS, architecture, UTC day and the relevant
review, download, verification, first successful process start, retry, repair or failure stage.
For ZIP builds, the final archive starts the downloaded stage when verification begins. Checking
the index alone does not count. A different host for the archive is normal.
It omits local folder names, game logs, handoff tickets, play duration and save data. A successful
process start does not prove a player reached the title screen. Only [daily aggregates](../../services/kernel/src/launcher/README.md#build-insights)
with at least five consenting accounts per count are visible to approved studio analysts.
Failed submissions are dropped without delaying launch or saving a local activity queue.

### Copy, move, unlink or uninstall

Read `list-installed` and close the game first. Give `review-game-storage` the selected `instanceId`
and `action`. For `move` or `export`, include an absolute `directory` on the chosen volume. The result shows the
source, destination where applicable, estimated allocated bytes eligible for release and copy size.
`uninstall` preserves saves and edited files. `unlink` removes an external registration without deleting
game files. `cleanup` finishes source cleanup after an interruption. See
[storage recovery](../../docs/capabilities/launcher/distribution.md#manage-local-storage).

After explicit confirmation, pass the **complete returned object** to `apply-game-storage`. A stale review
requires another scan. An interrupted terminal request can leave a completed operation. Inspect
`list-installed` and `list-archived-local-games` before retrying. Restore archived and unlinked entries
with `restore-archived-local-games`. Use the exact release review and installation for an uninstalled game.

An `export` copies only [verified publisher files](../../docs/capabilities/launcher/game-builds.md#copy-a-game-to-another-device).
On the other computer, review that exact version and its licence. Supply `gameSourceFolder`
with the absolute path to its folder under `REZICS Transfers` when calling
`install-open-source-release`. Allow for missing bytes to come from the listed origins.

### Control the queue

`game-download-queue` returns the active plan, local window, effective speed limit, transfer tasks and recent
game outcomes. Call `set-game-transfer-plan` with all five fields. For example,
`{"limitKiB":8192,"playingKiB":512,"fromHour":22,"untilHour":7,"parallel":1}` schedules one game at a time
from 22:00 to 07:00 local time with a lower in-game limit. Equal hours allow downloads all day.
A zero rate adds no limit. Check `persistent` to see whether the plan survives restart.

Use `prioritize-game-download <task-id>` or `pause-game-download <task-id>` on the running host.
Priority affects queued games only. Pause reports that the request was accepted. Check the queue
again for the result, then check for retained bytes. See the [Task Hub](../../docs/capabilities/launcher/tasks.md#plan-game-downloads).

### Resume or discard a download

With the desktop open on this profile, terminal installs and repairs share its task queue. Keep
the command connected and watch progress in Task Hub. To pause, use Task Hub or press Ctrl+C in
the terminal. Disconnecting also stops a transfer. The host keeps useful partial bytes. Once
publication starts it finishes even if the command disconnects. Check `list-installed` before retrying.

1. Send `{}` to `list-open-source-downloads`. This works offline and skips active transfers.
   Follow `nextCursor` as `cursor` until null, even on an empty page. Compare `bytes` with
   `artifact.size`. A partial download cannot be played.
2. For a new installation, review that row's `packageId` and `releaseId` again. Check the
   version, platform, digest, `retainedBytes` and `space`. Confirm the new release review before
   installing. The download row's revision cannot approve an installation.
3. For a repair, check the row's `repairInstanceId` against the installed game and run
   `repair-open-source-game` with that instance ID. Both commands verify the complete build
   before making it playable.

To free space instead, confirm the selected download and send its exact `key` and `revision` to
`discard-open-source-download`. A changed download requires another review. List the downloads
again to check the result. Discarding a partial repair keeps the installed game and its saves.

## REZICS packages and Overlay extensions

Pass a JSON file with `kind` of `overlay-panel` or `minecraft-mod` and optional `query` and `cursor` to
`search-rezics-packages`. Use `rezics-package-releases` with `packageId` and an optional `cursor` to list
published releases.

Pass the exact `packageId` and `releaseId` to `preview-rezics-package`. Include `instanceId` for a curated
Fabric mod. The preview lists the requested release and its dependencies, their planned changes and
artifact hashes. Pass the preview JSON to `install-rezics-package`. Installation rechecks the reviewed
plan and verifies each downloaded artifact. Refresh the preview after a catalogue or local package change.
On desktop, use **Versions** on an installed extension or managed online mod to review another release
without searching again. The review lists dependencies and any disabled release that the replacement
will enable.

When Modrinth rate limits a request, the desktop and Host CLI report how long to wait. Mod and pack commands
share that interval for the affected Modrinth service. Retry the command after the delay. A temporary service
outage or a missing release has a separate message.

`list-overlay-extensions` lists installed panels in display order, including each panel's `revision`,
any `fileIssue`, and whether the panel appears in Overlay. Pass the exact `packageId` and current `revision`
to `repair-overlay-extension`, `set-overlay-extension-enabled` with a boolean `enabled`, or
`uninstall-overlay-extension`. Repair uses the installed release and keeps its enablement and position.
The desktop offers **Repair extension** for a missing or damaged panel.
Use the up and down buttons to change display order, or pass `packageIds` in the desired order and the
shared `orderRevision` from `list-overlay-extensions` to `reorder-overlay-extensions`. Include every
installed extension exactly once, including disabled ones. If the order or membership changed, list
the extensions again before retrying.
Disable or remove any enabled dependents before disabling or removing their required extension. The desktop
Extensions list and the active Overlay update after a successful change.

## Develop an extension

Start with [extension commands](../../docs/capabilities/launcher/commands.md).
`extension-init` creates a project. Check a fixture with `extension-test` and inspect a mismatch with
`extension-debug`. `extension-prepare` tests a packed asset and prepares a local release for review.
It does not upload the result. `dev-extension` watches a local manifest. Review any expanded permissions
before restarting. `extension-mcp` serves schema, validation and offline fixtures over standard I/O.
Use the separate `agent-mcp` server for [player-reviewed operations](../../docs/capabilities/launcher/commands.md#player-reviewed-agent-commands).
