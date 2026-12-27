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
3. **Open saved passage** on either excerpt visits that exact block. **Back to account
   bookmarks** returns to that side on the same directory page and reads both sources again.
   A missing bookmark or unavailable paragraph leaves the other side usable. Retry the
   affected side, remove it or choose a replacement. Refresh the directory to check both.
4. Remove a side to keep the other. **End comparison**, Escape inside the comparison or
   collapsing Account bookmarks clears the selection. The bookmarks remain in the account.
   [Study cards](study.md) have their own return to a concealed answer. Comparing passages
   never writes a question, grade or reading position.

## Disclosure and work

The fifth publication falls outside the first [directory page](passage-directory.tsx).
Keep at most two distinct catalogue, publication and bookmark keys in the visit. Selecting
another page costs the usual one cursor read. It neither fetches every chapter nor loses
the first key. Inspection still checks metadata alone.

[Parallel reading](parallel-reading.tsx) uses the [directory read](passage-directory-read.ts)
for each selected key. Forming, reordering or refreshing a pair makes at most two independent
excerpt reads. Each resolves at most 32 account bookmarks in one publication, checks the
saved occurrence, language and body revision and decodes at most one 2 MiB document on the
server. The [excerpt reader](study-passage.ts) returns up to 1,200 characters of disclosed
prose per side. A concealed or unsupported block cannot supply an excerpt. Retrying one
side only reads that key. More directory pages add no work to a pair read.

Opening Reader checks admission again. The [return visit](passage-directory-return.ts)
keeps keys and cursor history in memory for one router, account observation, locale and
history entry. No excerpt, bookmark ID or position enters a shared address or browser
storage. A replacement observation unmounts the view. Account denial clears both sides.
Reloading starts a new comparison.

[Readwise and KOReader study](../../../../../docs/research/product-visits/parallelreading.md)
