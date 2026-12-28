# Compare two saved passages

Open [Account bookmarks](../activity/README.md#account-bookmarks) at
`/library/continue?section=bookmarks`. To save a passage first, open
[Reader tools](../../books/reader/progress.md#passage-bookmarks) at the paragraph and use
the account list. Device quotations stay in Reader.

1. Choose a bookmark name, check the chapter and select **Compare**. Read A while finding
   another bookmark. Use **Show more** for a long publication or turn the directory page.
2. Select **Compare** on another bookmark to read A and B together. Check the chapter,
   language and publication on each side. The book title describes the current catalogue.
   **Swap** changes reading order. A third bookmark offers **Replace A** and **Replace B**.
3. Use the arrows beside each count to read the previous or next visible passage in
   that chapter. At 4 of 4 on B, continue through A or choose a different bookmark for B.
   **Back to bookmark** returns just that side to its starting block. No chapter turns
   automatically. On a phone read A above B.
4. **Open in Reader** on either excerpt visits that exact block. **Back to account
   bookmarks** returns to that side on the same directory page and reads both sources again.
   A missing bookmark or unavailable paragraph leaves the other side usable. Retry the
   affected side, remove it or choose a replacement. Refresh the directory to check both.
5. Remove a side to keep the other. **End comparison**, Escape inside the comparison or
   collapsing Account bookmarks clears the selection. The bookmarks remain in the account.
   [Study cards](study.md) have their own return to a concealed answer. Comparing passages
   never writes a question, grade or account checkpoint.

During Study, the directory keeps the ordered bookmark and block keys and removes the excerpts
and pair finder from the page. Returning from Reader to a card keeps the pair paused,
including while the deck loads. Resuming the comparison reads both sources again.
Finish or cancel a note edit before switching to a card.

## Keep an observation

With two passages selected, choose **Save both places**. Optionally describe the
difference in your own words. Save keeps these positions in this browser for this
account. Cancel or Escape leaves the saved version alone. Stepping away, swapping
sides or replacing a bookmark selects a different pair. Saving A4 with B4 and then
A5 with B4 keeps both. Neither account bookmark moves.

On a later visit open **Find a pair or note** under Account bookmarks. Search by
your wording or a visible [reference](comparison-reference.tsx), even if neither
publication is on the current page. Check the publication and bookmark on each
side. A § identifies a block away from that bookmark. Library checks both sources
again. If a bookmark disappears or the edition becomes unavailable, you can still
edit the observation and read any available side.

Clear the note and save to keep just the positions. Confirming **Delete** removes
the selected pair and its note. Clearing browser data removes all local pairs.
Pairs stay separate from Study, passage notes and bookmark exports.

In **Account bookmarks**, choose **Comparison notes → Sync with account**
and **Enable sync** on each trusted device to include existing pairs. Sync
keeps the order, both saved references and optional wording. A pair without
a note still counts. No source text goes with it. **Find a pair or note**
searches the local copy. You can enable sync before saving your first pair.

Wait for **Synced** before switching browsers. Deleting a pair or replacing
its wording also syncs. If both copies changed, **Review changes** offers
a choice for that pair. Copy any unsaved wording before reloading an editor.
[How sync treats edits and deletions](../../../../../docs/research/product-visits/syncstudy.md)

## Take pairs to another browser

1. In **Account bookmarks**, choose **Transfer pairs**. Select the pairs you
   want to take and choose **Download pairs**. Keep `rezics-reading-pairs.json`
   private. Anyone with this unencrypted file can read the account and bookmark
   identifiers, positions and everything you typed. Library adds no passage
   text, book titles, bookmark labels or credentials.
2. Use a web browser with file selection, downloads and local storage. Sign in
   to the same account, choose **Transfer pairs** even if you have no saved
   pairs here and preview the file. The account ID guards against a mix-up.
   It cannot authenticate an edited file. Only open a file you trust.
3. Review A and B, including any § block references. A different order or
   different block makes a new pair. New pairs start selected. Uncheck any
   you want to leave out, including pairs you deleted here. In a long list,
   **Clear selection** lets you start over. **Select new pairs** never selects
   replacements. Identical pairs stay unchanged. For each difference, compare
   **This browser** and **File**. Leave it unchecked to keep your local wording.
   Choosing a file version without a note clears the local wording and keeps
   the positions.
4. Close to cancel or confirm **Import pairs**. Replacements take effect
   together and have no undo. Back up local versions first if you need them.
   If another tab changed a selected pair, choose the file again to review.
   After an interruption previewing the same file shows completed changes
   as matches.
5. Choose **Compare passages** on an imported pair or use the finder later.
   Opening checks the original sources again. An unavailable source leaves
   its reference, the note and any other readable side. Import creates no
   bookmarks or access. A [Passage Notebook](../../../../../docs/library/passage-notebook.md)
   restore with a new bookmark ID cannot replace the original.

## Disclosure and work

The fifth publication falls outside the first [directory page](passage-directory.tsx).
Keep at most two distinct catalogue, publication and bookmark keys in the active pair. Selecting
another page costs the usual one cursor read. It neither fetches every chapter nor loses
the first key. Inspection still checks metadata alone.

[Parallel reading](parallel-reading.tsx) uses the [directory read](passage-directory-read.ts)
for each selected key. Forming, reordering or refreshing a pair makes at most two independent
excerpt reads. Each resolves at most 32 account bookmarks in one publication, checks the
saved occurrence, language and body revision and decodes at most one 2 MiB document on the
server. The [excerpt reader](study-passage.ts) returns up to 1,200 characters of disclosed
prose per side, with an ellipsis on truncation. For comparison it walks the verified
chapter once to count visible nonempty paragraphs, headings and code blocks, confirm
both the original and requested blocks and return neighbouring IDs. Concealed content
and alternate story branches cannot supply previews. Counts describe available
excerpts, independent of the other publication. A step or retry repeats the read for
one side only. Nothing preloads the next passage. More directory pages add no work.

Opening a moved block checks it again against that chapter before handing it to
Reader. A missing or inaccessible position never falls back to another block.

Opening Reader checks admission again. The [return visit](passage-directory-return.ts)
keeps keys and cursor history in memory for one router, account observation, locale and
history entry. No excerpt, bookmark ID, note or position enters a shared address.
A replacement observation unmounts the view. Account denial clears both sides and
the saved pairs interface. Reloading starts without an active comparison.

After directory admission, the [pair finder](comparison-notes-view.tsx) reads one
[IndexedDB set](comparison-notes.ts) keyed by account. It keeps only ordered bookmark
keys, an optional block ID per side, personal text up to 240 UTF-16 units and a version
per pair. The 129th pair requires deleting one first. Search scans at most 128 pairs
and abbreviation compares each reference with at most 255 peers.
Opening a result checks the two keys directly.
Each save or deletion checks admission with one first-page read, then validates the
set and compares the affected version in one transaction. A conflicting tab cannot
overwrite newer work. Copy any unsaved edits before reloading a conflict.

[File review](comparison-transfer.tsx) handles one UTF-8
[reading pairs JSON file](comparison-file.ts) of at most 1 MiB. Version 1
accepts 1 to 128 distinct ordered pairs with the same position and personal
text constraints as storage. Preview, download and import each check current
admission with one first-page directory read. No file bytes go to the server.
Matching uses a map over at most 128 local and 128 incoming pairs.
The preview abbreviates each reference against at most 255 other positions,
reusing these labels while the selection changes.
Download checks selected versions. Import checks the expected presence and
version of each chosen pair and the resulting count in one local transaction.
Any conflict stops the whole write. Unselected rows survive. Local versions
never travel. [Design comparison](../../../../../docs/research/product-visits/pairtransfer.md)

[Reading a bilingual edition at two speeds](../../../../../docs/research/product-visits/dictionary.md)

[Returning to a translation note](../../../../../docs/research/product-visits/readingnotes.md)

[Readwise and KOReader study](../../../../../docs/research/product-visits/parallelreading.md)
