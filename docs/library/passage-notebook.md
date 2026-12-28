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

## Reading report

For one private memo, go to **Library → Continue → Account bookmarks**.
Choose a name, inspect the chapter and select **Add to report**. Use **Add more**
to return to the list. Turn the page or choose the same bookmark again. Each
addition has its own position in the report and its own optional comment.

- Move or remove a numbered entry. Check **Include my comment** to write or
  revise its wording for this report. Uncheck it to leave the wording behind.
- From a [comparison](../../apps/web/src/library/continue/parallel-reading.md),
  use **Add pair to report**. A and B travel together, including a step away
  from the original bookmark. A saved observation starts unchecked. Edits in
  the report never change the saved pair.
- **View passages** returns to the comparison. Use **Open in Reader** to check
  the exact block and **Back to account bookmarks** to resume. Reopen **Reading
  report** beside Refresh. Closing the editor keeps the selection for this
  visit. Remove its last entry to clear it. Leaving the visit or changing
  accounts discards the draft.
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
ten entries, each with up to two positions and 240 UTF-16 units of commentary.
It uses [the directory](../../apps/web/src/library/continue/passage-directory-read.ts)
under the same session. No archive or full directory scan is needed for a fifth
publication. Each preview or delivery checks the selected places sequentially.
A place without a recorded address needs one bookmark read before its block check.
Each block check resolves at most 32 bookmarks and verifies at most one 2 MiB
chapter on the server. Only the chapter title, address and visible passage
coordinates return on success. Equal inputs can share one check within this pass.
The existing account-scoped Reader return keeps the draft in memory for the
detour. Nothing is written to the browser database or account by the report.

[Why the report keeps repeated positions](../research/product-visits/shelfnotes.md)
