# Task Hub

Choose **Task Hub** from the top bar or search for **Downloads** in the command palette. The count shows
work still in progress. A notification links back here for recorded outcomes. A failed or interrupted entry in
local history keeps an attention indicator until dismissed. Dismissing a record leaves its files, saves
and any pending online changes alone. The existing `downloads` extension slot remains available. Choose
**Restore default** if a replacement view omits the activity list.

## Follow work and recover

- **Mod file collections** keeps [requests for missing files](manual-mods.md) across restarts.
  Choose **Portable mod list** to [compare or export a game's JSON list](game-profiles.md#collect-missing-files-offline).
  Opening a collection rechecks its saved copies. These local requests have their own storage
  and do not count as running downloads. Removing a collection requires a separate confirmation.
- The [Mod profiles](thunderstore.md) panel uses this queue to check archives, save or export profiles,
  change the Play selection and recover session files. File counts appear while staging. Completed
  checks disappear from the queue. Open
  **Mod profiles** from a failed or interrupted task to inspect the game before trying again.
  **Resume profile** on a collection returns to the draft in the current window.
- [Minecraft preparation](minecraft.md) keeps its own per-instance queue, phase counts, cancellation and
  recovery journal. Open the game from its entry to inspect the current installation, retry a repair or
  review a version change. The host checks whether a preparation already committed before offering recovery.
- A reviewed [package or game download](distribution.md) reports progress when the file size is known.
  For a native open-source game, choose **Continue in Task Hub** after confirming the installation.
  The same attempt keeps running while you use Library. You can pause it from the review or Task Hub
  until Library starts publishing the installation. Leaving the review for a different destination
  requests a stop. Mods and extensions keep their existing cancellation and review steps.
- **Retry repair** starts another verification of the installed open-source release. It can use the network
  to replace damaged files. Only the latest unsuccessful repair for that game is eligible. The host resolves
  the game and checks its installed receipt again.
- **Save history** opens the affected game's [backups](saves.md). A manual backup can be cancelled while
  copying. Restore and explicit automatic-backup retry can be cancelled while queued. Once started, those
  operations use the save store's own recovery rules. Check history after an interruption before making a
  new backup or reviewing another restore. Game-exit backups continue to report directly in the game.
- **Sync account data** tracks a reviewed send, clear or cloud removal on this computer. The account
  queue keeps the payload and retry decision. Dismissing or cancelling a waiting task leaves that queue intact.
  For [online activity](cloud-sync.md), return to **REZICS online** and review the current account, pending
  change or backup before another transfer. Cancellation can stop a local request after a remote service
  has already accepted it. Reconcile with the remote state first.

## Plan game downloads

The [Host CLI](../../../apps/library/packages.md#control-the-queue) shares the same plan and queue.
**Game download settings** applies to native game transfers and repairs on this host. Choose one or two
concurrent games. **Download next** moves a waiting game ahead of other queued games. It leaves active
work and the order of unrelated tasks alone. Pause an active download to make room now.

The limit is shared across these transfers in KiB/s. The smaller nonzero limit applies during a Library
game session. Zero adds no limit. The local start hour is inclusive and the end hour exclusive, including
windows crossing midnight. Equal hours permit downloads all day. A closed window delays game starts and
response reads. Verification and publication already under way can finish. A server may close an idle
connection. Review the saved download to resume it.

The network count includes repeated bytes. File progress includes previously saved bytes. A remaining time
estimate appears while the file advances. Verification and staging use disk and have separate labels.
Recent failures give recovery guidance without logging paths, network addresses or tickets. This computer
keeps the plan across restarts. Queued approvals do not persist. Review an interrupted release again.

## Resume a game download

Choose **Pause download** to stop a native game installation before publication. **Pause repair**
stops an active repair. If Library saved useful data, it appears under **Paused game downloads**.
An interrupted connection or a restart can leave saved data here too. A **Stopped** or **Interrupted**
history entry alone does not mean any bytes were saved. If no file remains, review the release again.

1. Find the game, version and platform. Check the package and release IDs to distinguish builds
   with the same version. **Next page** reaches additional saved downloads. **Refresh** rechecks
   files on this computer. Active transfers stay under **In progress**.
2. Choose **Resume** to review that exact release online. Check the saved amount and space needed,
   then choose **Resume download**. If the server cannot continue from the saved position, Library
   starts the file again. If the full file is saved, choose **Verify and install**. Library checks
   the complete file before installation and can download it again if verification fails.
   **Resume repair** rechecks the installed game's receipt and repairs that installation.
3. Choose **Discard** and confirm to remove just the saved download. This works offline and after
   a release is withdrawn. Installed games and saves stay in place. **Dismiss** only clears history.

For a game opened from Web, pausing in the original dialog refreshes that release review. Resuming
later from Task Hub starts a new catalogue review. The saved download grants no permission to install
and contains no Web ticket. Reviewing online in offline mode leaves Library in offline mode.

## Host lifetime and data

Electron Main admits up to 24 outstanding tasks including two running operations. Eligible work starts in
arrival order except when a player changes game priority. The host retains its profile lock while draining work. Cancellation is cooperative. Once a
task begins publishing, its cancel control disappears and shutdown waits for it to settle. Hiding the
window leaves the host running. Reloading a window detaches its subscriptions. Operations tied to a
renderer review or an account session can stop when that authority ends.

The profile's `tasks.sqlite` stores generated task IDs, operation kinds, optional local instance IDs,
states, update times, numeric progress, the displaced snapshot ID of a completed restore, the game transfer plan and coarse game failure categories. The active game's download title is shown only during the
transfer. Saved download records are separate from task history. History keeps the latest 50 outcomes, excluding successful
Thunderstore checks. Package titles, paths, user labels, payloads, credentials and raw exceptions stay
out of the journal and task notifications. An unavailable journal shows a warning and allows local work with in-memory history.
On opening a profile, unfinished records become **Interrupted**. This records an unknown outcome. No
callback, reviewed mutation or account grant survives in the journal for automatic replay.

The [host queue](../../../apps/library/src/main/task-hub.ts) accepts operations from trusted main-process
modules only. The desktop bridge exposes a snapshot, updates, cancellation, dismissal and the narrow
repair retry. [Host fixtures](../../../apps/library/src/main/task-hub.test.ts) cover bounded admission,
cancellation, history and restart. [Renderer fixtures](../../../apps/library/src/renderer/task-hub.test.tsx)
cover live updates during initial loading and returning to Save history.
