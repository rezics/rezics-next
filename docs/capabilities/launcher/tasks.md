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
- A reviewed [package or game download](distribution.md) reports bytes for the current transfer when known.
  Open Task Hub directly from a confirmed review to let the installation continue in the background.
  Leaving the review for another destination still requests cancellation. The original review and Task Hub
  cancel the same operation. Cancelling stops staging and waits for cleanup.
  Return to the game, Extensions or Open-source games for a new review if an installation stops.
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

## Host lifetime and data

Electron Main admits up to 24 outstanding tasks including two running operations. Waiting work starts in
arrival order. The host retains its profile lock while draining work. Cancellation is cooperative. Once a
task begins publishing, its cancel control disappears and shutdown waits for it to settle. Hiding the
window leaves the host running. Reloading a window detaches its subscriptions. Operations tied to a
renderer review or an account session can stop when that authority ends.

The profile's `tasks.sqlite` stores generated task IDs, operation kinds, optional local instance IDs,
states, update times and numeric progress. History keeps the latest 50 outcomes, excluding successful
Thunderstore checks. Package titles, paths, user labels, payloads, credentials and raw exceptions stay
out of the journal and task notifications. An unavailable journal shows a warning and allows local work with in-memory history.
On opening a profile, unfinished records become **Interrupted**. This records an unknown outcome. No
callback, reviewed mutation or account grant survives in the journal for automatic replay.

The [host queue](../../../apps/launcher/src/main/task-hub.ts) accepts operations from trusted main-process
modules only. The desktop bridge exposes a snapshot, updates, cancellation, dismissal and the narrow
repair retry. [Host fixtures](../../../apps/launcher/src/main/task-hub.test.ts) cover bounded admission,
cancellation, history and restart. [Renderer fixtures](../../../apps/launcher/src/renderer/task-hub.test.tsx)
cover live updates during initial loading and returning to Save history.
