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
Use a trusted browser profile. Pairs do not sync or enter Study, a shared notebook,
a bookmark export or the account archive.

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

[Reading a bilingual edition at two speeds](../../../../../docs/research/product-visits/dictionary.md)

[Returning to a translation note](../../../../../docs/research/product-visits/readingnotes.md)

[Readwise and KOReader study](../../../../../docs/research/product-visits/parallelreading.md)
