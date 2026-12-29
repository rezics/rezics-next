# Can I keep writing when Save stops answering?

[Current contract](../../capabilities/knowledge/objects.md#native-first-loop-contract)

**Take a private file of the changed writing before leaving an open note.**
On return, check the file against the live document, select passages and
review the resulting draft. Use ordinary Save only if it still needs saving.
For a closed tab with no file, start by checking saved revisions. There is
no automatic backup of the missing typing.

## The ferry note between devices

The author changes the title for Sunday, adds “Bring a torch” to the tide
instruction and adds a spare lantern reminder. The connection drops after
Save. The server might have accepted the request. A second device changes
the flag colour and rewrites the tide instruction. Comparing saved revisions
cannot find text that never reached the server. Retrying an old command
on a new visit cannot establish which document the writer intended to save.

## Evidence from other tools

I read the public guides and tagged implementation linked below. I did
not use signed-in competitor workspaces.

* [Notion page history](https://www.notion.com/help/duplicate-delete-and-restore-content)
  lets editors choose a version, inspect highlights, then restore the page
  or copy particular blocks into the current page. Its guide limits detailed
  comparison on mobile. The author here needs the block choice on a phone,
  and the missing version might never have entered that history.
* [Obsidian File recovery](https://obsidian.md/help/plugins/file-recovery)
  offers snapshots through settings, a filename lookup and a changes view.
  A writer can restore or copy the contents. Those snapshots stay on one
  device. Moving a vault can make them inaccessible. A portable file helps
  across devices, at the cost of storing it securely and remembering to take it.
* [Joplin note history](https://joplinapp.org/help/apps/note_history/)
  describes ten-minute revisions, synchronization and a desktop path
  through note information. The [v3.2.13 revision service](https://github.com/laurent22/joplin/blob/v3.2.13/packages/lib/services/RevisionService.ts#L247-L288)
  gives a restored note its own identity and destination before saving it
  ([license](https://github.com/laurent22/joplin/blob/v3.2.13/LICENSE),
  AGPL-3.0-or-later by default). In a [sync conflict](https://joplinapp.org/help/apps/conflict/)
  the local note goes to a separate notebook for manual comparison with the
  incoming version. Keep that ability to compare before replacing text.
  Creating a second server document here would need a destination choice
  and another write while the first write is still in doubt.
* BookStack v25.07 checks update access in its [revision controller](https://github.com/BookStackApp/BookStack/blob/v25.07/app/Entities/Controllers/PageRevisionController.php)
  and [restores through a page save](https://github.com/BookStackApp/BookStack/blob/v25.07/app/Entities/Repos/PageRepo.php)
  ([MIT](https://github.com/BookStackApp/BookStack/blob/v25.07/LICENSE)).
  That gives a saved page a deliberate return path. Here, saving immediately
  could overwrite the blue flag. Return to the working draft first.

## Decision and cost

The [private editor](../../../apps/web/src/knowledge/private-page.tsx) already
holds the admitted draft. [Studio device drafts](../../../apps/web/src/studio/drafts.md#device-drafts) have project-specific
authority and storage. Borrowing that service would extend retention for
private notebook text. The [native transfer](../../../apps/web/src/knowledge/transfer.ts)
operates on a saved selection. A new notebook imported from it would still
lack Sunday’s edits.

Instead the owner opens **Draft recovery**, checks the listed changes and
requests an unencrypted file. Only changed writing and identity coordinates
leave the visit. Keep the file private. On return the same owner opens the
same note, chooses the file and reviews the current save alongside each
proposed passage. Only the revision coordinates go to comparison. A fresh
read guards the move to Preview. Saving still goes through ordinary
revision and readback. See the [operating limits](../../../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing).

In the ferry example, leave the revised tide instruction unchecked. Select
the Sunday title and spare lantern. The later flag stays blue. If the torch
also matters, edit the combined text via **Back to editing** before saving.
Choosing the file again after saving can show identical passages. No match
proves which request created the saved version.

## When this fails

Suppose the author’s only edit is an annotated diagram inside a table, or
the device dies before the author can request a file. There is no recoverable
paragraph. Prefer an authorized periodic device snapshot if uninterrupted
capture of rich drafts is required. It would need a notebook-specific
retention decision, protected storage, an account switch policy and a way
to delete or expire the local text. The current operation deliberately
leaves storage and deletion to the author.
