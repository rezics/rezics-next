# Launcher cloud sync

A player can play, back up and restore games on an offline computer. To move selected data to a second
computer, connect a [device](../accounts/clients.md#library-device-authorization) and open **REZICS online**.
Use **Profile and sync** in a game's details to start from that installation. Check the account on each
computer. The external browser can be using a different account.

## Moving settings between two PCs

1. Grant the first computer permission to read and write Launcher data. In **Data and sync**, compare the
   device and cloud values. Select the Overlay settings, favorite extensions or both. Review the queued
   change and send it. A failed read cannot establish an empty cloud profile.
2. Give the second computer read permission. Compare the current values and pull one field. Preview again
   before changing another. An absent field leaves the local choice intact. A favorite is a hint to find a
   package. The player still selects the source and reviews installation and permissions on this computer.
3. For offline changes, use a previously reviewed copy. Review pending changes under the original account.
   A reconnect, app start or game launch alone never authorizes an upload.
4. A conflict keeps both copies. Compare again and decide whether to discard the pending change or submit
   a new reviewed edit. Clearing a namespace invalidates old reviews, even for a record whose ID is reused.

Use [sync-preferences](../../../apps/library/host.md#native-preference-sync) with `--device` to approve
one settings command. A short Library grant cannot write preferences. A disconnected desktop with a
known device account can still review its pending settings in **Settings**. Signing out closes that view.

## Wire contract

The [application data service](../../../services/kernel/src/application-data/README.md) owns the record
envelope, limits, generation, incremental cursor, idempotent writes, export and deletion. Launcher owns
its registered record shapes. The selected account needs the application data gate and the appropriate
`app_data:read` or `app_data:write` scope. Record IDs are stable within their account, namespace and kind.
A settings write changes the `settings/default` record independently of account preferences.

Deleting a record or clearing the Launcher area moves its previous contents to account Trash.
For 30 days, unless you clear the item sooner, you can restore it from the Website. The Website
shows only the name “Launcher”. Only the authorized Launcher can read the stored keys or values.
A newer value or a nonempty destination prevents replacement. Refresh on the device before editing.

The [main process](../../../apps/library/src/main/cloud-rpc.ts) binds each operation to the account displayed
by the [desktop](../../../apps/library/src/renderer/cloud-workspace.tsx). It validates the command and
rechecks the session before delivering a result. Replacing or disconnecting the session aborts its work
and expires its reviews. Credentials stay in the host. Local protection follows the operating system user:
people who must keep their local data separate should use separate OS profiles.

## Coverage and remaining work

| Where to go | What moves | What stays separate |
| --- | --- | --- |
| Library sources | An ordered selection of Collection IDs and typed shelves. | Each source decides current access. A new name preserves the selection. Losing a source never selects a substitute. |
| Game profiles | A portable profile ID, game kind, optional Subject, edition and patch details. | Each computer explicitly links its installation. The Subject alone cannot select a destination. |
| Game profiles, collections | Manual membership by portable IDs or a supported rule. | Missing links need review. Local files, artwork and executable paths stay on the device. |
| Game profiles, journal | Reviewed status, rating and optional routes or notes. | An installation keeps its own [journal](visual-novel-journal.md). Changing it never publishes a rating. |
| Game profiles, mods | Version, source, loader, dependencies and artifact digests for supported selections. | Obtaining code, enabling an extension and granting permissions require separate local decisions. |
| Cloud saves | A [dedicated local-game save](saves.md#imported-local-games), a VN backup or one Minecraft world. | The player chooses a branch and reviews the imported local backup before restoring it. Other worlds and installations stay intact. |
| Activity | Selected completed [Footprints](../library/footprint.md#local-game-capture) and separate Library, progress and rating decisions. | Recording a run does not assert completion, publish a rating or upload notes. |
| Agent review | A limited offer, a proposed match and selected operations. | The desktop approves each plan. An agent receives neither the device token nor unrestricted access to cloud data. |
| Data and sync | Settings, pending edits, incremental changes and a reviewed export or clear. | Clearing small records leaves local games, local saves and private file snapshots untouched. |

## Recover a backup after clearing profiles

Open **Cloud saves**. If an installation is selected, choose **All account backups**. The account list covers interrupted uploads
and games no longer installed. With private file access, you can move a backup to Trash without
recreating its profile. Removing a cloud copy leaves local saves intact.
Account storage separates completed saves from space reserved for transfers. A byte limit appears only
when enforced. Resume an interrupted upload within seven days of starting it. Moving a backup
or transfer to Trash preserves the uploaded bytes and storage reservation. The service keeps them
after clearing or expiry. Restoring an incomplete transfer starts a fresh seven-day upload window.

Select the correct installation and open **Game profiles** → **Recover a profile from a cloud backup**.
Eligible backups load when recovery opens. A surviving link limits the list to that profile and
selects its backup when there is only one. Otherwise, choose a backup for the same game type and
compatible save format whose profile is missing and free to link. Filter by date or
exact reference. Open **Verify backup** to check the profile, backup and checksum before choosing.
Confirm the edition matches this installation and review the new profile name, edition and patch.
Check the game type and the save branch again before importing and restoring. Recovery does not bring
back deleted journals or settings. New uploads require read access to the current profile and a fresh
review when the profile changes.

## REZICS service responsibilities

Auth issues and revokes the device grant. Access and each destination still check the caller, action and
feature admission. Private file storage has its own quota, retention and permissions. Review and delete
unwanted cloud saves separately before detaching a profile. Deleting a cloud copy must never delete a
local game or save. Account erasure covers both server stores. A disconnected computer can still hold
local data, including exports.

GitHub and the [package catalogue](marketplace.md) distribute public releases. Never send player data to
a publisher. Credentials, executable paths, runtime paths, device grants, signing keys, local process IDs
and logs have no field in a portable profile. Review any private material you choose to include in a note
or save archive.

## Acceptance

On two independent computers, select two of three Collections and rename one. Link two editions of a
novel to the same Subject on the first computer. Transfer only the second edition's journal and a save.
Link the second computer to that profile, verify the correct routes and restore the chosen backup.
Confirm the other edition, unselected Collection, notes omitted from transfer and sibling saves are
unchanged. Interrupt a transfer, retry a lost acknowledgement and edit both copies while disconnected.
Revoke only one computer. Check its old requests and queued changes cannot affect another account,
the other computer still works and both remain playable offline. Repeat with two diverging Minecraft
world snapshots. For an imported local game, choose a dedicated folder on each computer and link
only the matching edition. Interrupt a reviewed transfer. Confirm the resumed backup enters local
history before restoring, an edit to the destination invalidates the preview and the displaced saves
stay recoverable offline. Keep licensed play and real service qualification separate from fixture evidence.
