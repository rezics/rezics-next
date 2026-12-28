# Private Passage Notebook

The Library export page can download an owner's passage bookmarks as a local file. The Library archive recovery
page can review the file and restore selected bookmarks into the signed-in account. The operations use the existing
reading-progress gate and owner scopes. The separate `https://rezics.com/formats/passage-notebook` format uses
version `1`. The [canonical Library archive](export.md) retains its fixed 22 sections.

The file holds the source account and up to 128 bookmark rows within 512 KiB. Each row records a source bookmark ID,
its name, and the exact catalogue, publication revision, occurrence, body language, Post, Post revision,
digest and block start. The downloadable file and its preview remain private. The file carries no reading entitlement.

Recovery previews up to 20 explicitly addressed rows at a time. The receiver's current reading admission checks
the exact released block. The preview reports rows ready to restore, previously imported, unavailable, or blocked
by the exact Edition's bookmark limit. A restore selects original row ordinals and uses the same file, receiver
and idempotency key throughout an uncertain retry.

A restore creates a bookmark under a fresh recipient-local ID. The receiver's stored source identity uses the
source account, catalogue, publication revision and source bookmark ID. Subsequent imports keep intervening
renames and deletions. An existing recipient bookmark at the exact passage stays in place. Neither the source
account nor its bookmark ID addresses a write. Recipient account erasure removes its private import provenance.

## Passage notes

In **Library → Continue → Account bookmarks**, choose one bookmark and
check its chapter. Select **Write passage note**, write your explanation
and choose **Save**. The note belongs to this account in this browser.
The short bookmark name stays in the account. The saved note has its own
pencil marker and never fills in a reading report comment.

On a later visit, select **Passage note** at that bookmark or use **Find a
passage note** to search all your local notes by wording or reference.
Check the publication, bookmark and § block. **Open in Reader** checks the
source and jumps to that paragraph. **Back to account bookmarks** returns
to the directory. Use **Edit** and **Save** to revise the note. To erase
it, choose **Delete** and confirm. The bookmark and any saved pair stay.

- If the bookmark moved, disappeared or lost its readable chapter, you can
  read your own words against their original reference and remove them.
  Use **Retry** after access returns. The note never follows a moved
  bookmark. If the position changes during editing, copy your changes or
  retry saving after the original position returns.
- Account denial closes the private view. Copy unsaved changes before
  leaving or reloading. If another tab changed the note, copy your edits
  before discarding the draft and reopening the current version.
- Use a trusted browser profile. Clearing site data removes the notes.
  They do not sync or enter the bookmark archive, pair transfers, Study
  cards or reports. Keep a separate private copy of important writing.

[Passage notes](../../apps/web/src/library/continue/passage-notes.ts)
keep up to 128 entries of 1,200 UTF-16 units per account in the existing
browser note store. Only the bookmark identity, frozen address, personal
text and edit version are stored. Opening, saving and jumping each use
one exact directory check with the chapter bound described below. Deletion
requires a current directory read. The finder searches local entries without
fetching every source.

[Why a visible paragraph can still be the wrong target](../research/product-visits/singlepassage.md)

## Reading report

For one private memo, go to **Library → Continue → Account bookmarks**.
Choose a name, inspect the chapter and select **Add to report**. Use **Add more**
to return to the list. Turn the page or choose the same bookmark again. Each
addition has its own position in the report and its own optional comment.

- Move or remove a numbered entry. Check **Include my comment** to write or
  revise its wording for this report. Unchecking keeps your words in the draft
  and excludes them from the file.
- **Remove** takes the entry out of the report. If it has a comment, even an
  unchecked one, look for **Removed** in its place. Compare the bookmark reference
  and wording. **Restore** brings back that exact entry and its checkbox state.
  Adding the bookmark again starts a separate entry.
- To erase a removed entry for good, choose **Discard…**, then **Discard**.
  **Cancel** keeps it available. An entry with an empty comment disappears
  immediately on removal. Neither action changes the bookmark or a saved pair.
- From a [comparison](../../apps/web/src/library/continue/parallel-reading.md),
  use **Add pair to report**. A and B travel together, including a step away
  from the original bookmark. A saved observation starts unchecked. Edits in
  the report never change the saved pair.
- **View passages** returns to the comparison. Use **Open in Reader** to check
  the exact block and **Back to account bookmarks** to resume. Reopen **Reading
  report** beside Refresh. Closing the editor keeps the selection for this
  visit, even when all entries are removed. Restore or add an entry to
  preview. Leaving the visit, reloading, changing accounts or losing access
  to account bookmarks clears the whole draft, including removed comments.
- **Preview report** checks the chosen positions again. Inspect **References**
  for the block (§) and full chapter link. The link pins the publication,
  occurrence and body and still requires reading access. The block and private
  bookmark identities stay outside the link. A missing bookmark, inaccessible
  chapter or mismatched position keeps its place without a link. An interrupted
  directory read leaves the draft available for another preview.
- Choose **Download .txt** and check your downloads before closing the preview.
  In [Notes](../../apps/web/src/knowledge/memo-import.md),
  use **Import & export → Import files** to review it as one private memo.
- If [Save never opens](../research/product-visits/reviewdelay.md) after a slow
  check or the file is missing, use **Select full report**. Copy the selected
  text and paste it into a private memo. The read-only field includes the full
  references even when the preview had them collapsed. **Edit** removes that
  field and brings back your choices. Only your own copy command changes the
  clipboard. Review the memo before saving.

Both actions check access again. Changed output requires a new decision.
Keep the file and clipboard contents private. They can include exact positions,
references to missing bookmarks and approved comments. Library adds neither
source prose nor bookmark names. The report cannot restore bookmarks or confer
access to a chapter.

The [report](../../apps/web/src/library/passage-notebook/report.ts) keeps at most
ten active entries and ten removed entries, each with up to two positions
and 240 UTF-16 units of commentary. Restore or discard a removed entry to
free recovery space. Only active entries count towards preview and delivery.
The report uses [the directory](../../apps/web/src/library/continue/passage-directory-read.ts)
under the same session. No archive or full directory scan is needed for a fifth
publication. Each preview or delivery checks the selected places sequentially.
A place without a recorded address needs one bookmark read before its block check.
Each block check resolves at most 32 bookmarks and verifies at most one 2 MiB
chapter on the server. Only the chapter title, address and visible passage
coordinates return on success. Equal inputs can share one check within this pass.
The existing account-scoped Reader return keeps the draft in memory for the
detour. Nothing is written to the browser database or account by the report.

[Recovering a removed comment](../research/product-visits/reportdraft.md) ·
[Why the report keeps repeated positions](../research/product-visits/shelfnotes.md)
