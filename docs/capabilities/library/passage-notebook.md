# Private Passage Notebook

On **Export your Library**, open **Passage Notebook** and choose **Download Passage Notebook**.
Check your downloads after each file. If **Download file 2** appears, use it to continue.
Repeat until you see **Final file** or the empty notebook message. For example, four
editions with 32 bookmarks each fill file 1. The single bookmark in a fifth edition
arrives in file 2.

- If the file is missing, download that number again before moving on. A failed read retries
  the same position. A failed local save retries the same bytes.
- If bookmarks change or you pause for more than 15 minutes between reads, start a new
  export. Keep the new set of files separate. Leaving the page or switching accounts also
  ends the visit. Each file you already saved remains usable on its own.
- Keep these JSON files private. Each records the source account, bookmark IDs and names,
  exact catalogue, publication revision, occurrence, body language when present, Post or
  manuscript document, revision, digest and block start. No file grants reading access.

To restore bookmarks, choose **Restore entries and labels** on the export page. Open
**Passage Notebook** near the bottom of the recovery page and choose one file. Select
and preview up to 20 bookmarks per batch, then restore the reviewed bookmarks into the
signed-in account. You can start with any file. Recovery checks the receiver's current access to
the exact released block. The preview reports rows ready to restore, previously imported,
unavailable, or blocked by the edition's bookmark limit. Row numbers start at zero in
each file. An uncertain restore retries the same file, selected rows, receiver and
idempotency key.

A restore creates a bookmark under a fresh recipient-local ID. The receiver's stored source identity uses the
source account, catalogue, publication revision and source bookmark ID. Subsequent imports keep intervening
renames and deletions. An existing recipient bookmark at the exact passage stays in place. Neither the source
account nor its bookmark ID addresses a write. Recipient account erasure removes its private import provenance.

## Export cost and continuation

The [export](../../../services/kernel/src/library/passage-notebook.ts) retains the reading-progress
gate and owner scopes. Each file uses version `1` of `https://rezics.com/formats/passage-notebook`
and holds up to 128 rows within 512 KiB of compact UTF-8 JSON. The
[canonical Library archive](export.md) keeps its separate section inventory.

`GET /v1/libraryPassageNotebook` returns `notebook` and `nextCursor`. Save only `notebook`.
Pass the returned cursor unchanged as `cursor` for the next file until it is null. The
[directory seek](../../../services/kernel/src/library/passage-bookmark-directory.sql) uses the
route and account key, then catalogue ID and publication revision ID in ascending order.
Each read examines up to five edition sets and returns up to four in stored bookmark order.
The writer checks row and byte limits before including a whole set. The cursor resumes
after the last included set. An empty account yields one empty file. No chapter reads,
prefix replay or account-wide count are needed. With the current field bounds, every four
sets fit, so 401 populated editions take 101 reads plus explicit retries.

The cursor binds the reader, client, scopes, authentication and partition epochs, operation
and bookmark revision. Saving, removing or restoring bookmarks advances one private
[revision](../../../services/kernel/src/library/passage-bookmark-advance.sql) per effective
command in its transaction. The nil subject key in the hosted reading fence lies outside
the v7/v8 subject domain. It survives deleting the last bookmark and leaves with the
account's other reading fences. The seek reads that revision in the same statement as
the page. A changed revision stops continuation even for a change in a previous file.
The [Web visit](../../../apps/web/src/library/passage-notebook/download.ts) retains only the
current file for repeat delivery and the next seek in memory. The cursor stays outside
the file and browser address.

## Passage notes

In **Library → Continue → Account bookmarks**, choose one bookmark and
check its chapter. Select **Write passage note**, write your explanation
and choose **Save**. The note belongs to this account in this browser.
The short bookmark name stays in the account. The saved note has its own
pencil marker. Saving leaves any [reading report](#reading-report) unchanged.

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
- Your account’s notes and their original references sync by default.
  Open **Passage notes** to pause or resume on this device. Clearing site
  data loses any local edits still waiting for sync. Wait for **Synced**
  before switching devices.
  [File transfer](#transfer-passage-notes) remains available without sync.
- Later edits and deletions also sync. If both copies changed, use **Review
  changes** to choose which version of that note to keep. Bookmark names,
  pairs, Study cards and report drafts stay separate.

[Passage notes](../../../apps/web/src/library/continue/passage-notes.ts)
keep up to 128 entries of 1,200 UTF-16 units per account in the existing
browser note store. Only the bookmark identity, frozen address, personal
text and edit version are stored. Opening, saving and jumping each use
one exact directory check with the chapter bound described below. Deletion
requires a current directory read. The finder searches local entries without
fetching every source.

[Why a visible paragraph can still be the wrong target](../../research/product-visits/singlepassage.md)

## Transfer passage notes

1. In **Library → Continue → Account bookmarks**, choose **Transfer passage
   notes**. Check the notes you want to take. **Review selection** shows the
   personal text and private references for those notes. Uncheck anything
   you want to leave behind. Choose **Download notes** and check your
   downloads for `rezics-passage-notes.json`.
2. Move the file privately. Anyone with it can read the unencrypted account
   and bookmark identifiers, exact positions and selected words. The
   [file](../../../apps/web/src/library/continue/passage-note-file.ts) includes
   no bookmark names, chapter text, local edit versions or credentials.
   Anything you typed into the note travels with it.
3. In the other browser, sign in with the same account and open **Transfer
   passage notes**, even if you have no local notes yet. Choose your file
   under **Preview a passage notes file (JSON)**. Use only a trusted file.
   The account check prevents a mix-up. It cannot authenticate an edited file.
4. Identical notes need no action. Select new notes individually or use
   **Select new notes**. For each difference compare **This browser** with
   **File**. Leave it unchecked to keep your wording. **Replace with file
   version** overwrites the local note on import. There is no undo.
5. Choose **Check positions** for up to ten notes. Inspect the chapter,
   visible position and wording. A missing bookmark, changed paragraph,
   different edition or withdrawn chapter cannot receive the note. You
   can still copy your words manually or keep the file and retry later.
   No transfer creates a bookmark, restores access or changes the source.
6. Confirm **Import notes**. Use **Passage note** on a saved row to open it
   and check it in Reader. Choose **Review file again** for another batch.
   After an interrupted import, reopen the same file. Existing matches need
   no further write. Verify the result before clearing the original browser.

The version 1 format `https://rezics.com/formats/passage-notes` accepts
1–128 distinct bookmark entries in a UTF-8 JSON file of at most 2 MiB.
Only the chosen positions are sent for verification through the existing
directory. Both review and import check each one sequentially against the
exact body, chapter and actual bookmark block. A newly unavailable position
stops the entire write. Review the smaller selection before confirming.
One [local transaction](../../../apps/web/src/library/continue/stored-notes.ts)
checks capacity and expected versions together. A conflict requires fresh
selection. Unrelated changes survive. Download also requires unchanged
selected versions and current account access, even for a detached note.

[Why a partial transfer preserves unrelated writing](../../research/product-visits/passagefile.md)

## Reading report

For one private memo, go to **Library → Continue → Account bookmarks**.
Choose a name, inspect the chapter and select **Add to report**. Use **Add more**
to return to the list. Turn the page or choose the same bookmark again. Each
addition has its own position in the report and starts with a blank comment.

To reuse part of a [saved note](#passage-notes), open **Passage note** or
use **Find a passage note**. Choose **Excerpt for report**. Select your words
with the pointer or Shift and the arrow keys, or tap a sentence. If the
browser picks the wrong sentence boundaries, adjust the selection yourself.
Shorten a selection over 240 UTF-16 units. **Review selection** shows the
selected words, their range in the note and the original passage reference.
**Change selection** lets you refine it. **Add to report** rechecks the
bookmark and local edit version before adding a separate unchecked comment.

If the note changed or was deleted, use **Retry** to check what remains
before choosing again. A moved bookmark or unavailable chapter blocks the
excerpt. A full report needs a free entry. Editing a comment or removing
it leaves the saved note intact. Changing the note later leaves the report
copy intact too. You can add a different excerpt from the same note.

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
- From a [comparison](../../../apps/web/src/library/continue/parallel-reading.md),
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
- With permission to create a memo, edit **Memo title** and choose **Save as
  private memo**. Each place must still have a link. The title becomes a heading,
  each source becomes a chapter link with a passage number and each included
  comment becomes editable text. Repeated visits keep their own numbers. A and B
  share one comment. The memo omits bookmark identities and raw block identifiers.
  **Retry this save** repeats the same request after an uncertain reply.
- If you can read memos, choose **Open in Notes**. Continue writing there.
  Changes to the memo leave the report alone. Go straight back to return to the
  draft, including the comments you left out. Preview again to reopen the same
  saved memo. Change the title, sources or included words to **Save a new copy**.
  Navigating elsewhere or reloading ends this return.
- To check a source in a saved private memo, choose its number under
  **Open in Reader** above the text. For example, **1A 2 / 3** opens the
  second visible passage in the first side of the pair, even when another
  paragraph says the same thing. Reader checks access to that exact edition
  and language. **Back to memos** or browser Back reopens the saved memo
  in the same tab during the 15-minute Notes return. Opening Reader ends
  the direct return to the unsaved Library draft.
- Save edits first. Older memos, edited references and plain text may have
  only a chapter link. The link carries no private position. Follow it and use
  [**Find in chapter**](../../../apps/web/src/books/reader/reading.md#find-in-chapter)
  if the edition and total still match. If the chapter is unavailable or
  the numbering has changed, check the source before using the reference.
- Choose **Download .txt** and check your downloads before closing the preview.
  In [Notes](../../../apps/web/src/knowledge/memo-import.md),
  use **Import & export → Import files** to review it as one private memo.
- If [Save never opens](../../research/product-visits/reviewdelay.md) after a slow
  check or the file is missing, use **Select full report**. Copy the selected
  text and paste it into a private memo. The read-only field includes the full
  references even when the preview had them collapsed. **Edit** removes that
  field and brings back your choices. Only your own copy command changes the
  clipboard. Review the memo before saving.

Saving, downloading and selecting check access again. Changed output requires a new decision.
Keep the file and clipboard contents private. They can include exact positions,
references to missing bookmarks and approved comments. Library adds neither
source prose nor bookmark names. The report cannot restore bookmarks or confer
access to a chapter.

The [report](../../../apps/web/src/library/passage-notebook/report.ts) keeps at most
ten active entries and ten removed entries, each with up to two positions
and 240 UTF-16 units of commentary. Restore or discard a removed entry to
free recovery space. Only active entries count towards preview and delivery.
The report uses [the directory](../../../apps/web/src/library/continue/passage-directory-read.ts)
under the same session. No archive or full directory scan is needed for a fifth
publication. Each preview or delivery checks the selected places sequentially.
A place without a recorded address needs one bookmark read before its block check.
Each block check resolves at most 32 bookmarks and verifies at most one 2 MiB
chapter on the server. Only the disclosed book and chapter titles, address and visible
passage coordinates return on success. Equal inputs can share one check within this pass.
The account-scoped return holds the draft in memory for a Reader or Notes visit.
Only the explicit [memo save](../../../apps/web/src/knowledge/report-memo.ts) writes
to the account. It uses the existing Notes permissions and private creation command.

[Keeping the chapter beside the comment](../../research/product-visits/readingnote.md) ·
[Choosing the second observation](../../research/product-visits/reportexcerpt.md) ·
[Recovering a removed comment](../../research/product-visits/reportdraft.md) ·
[Why the report keeps repeated positions](../../research/product-visits/shelfnotes.md)
