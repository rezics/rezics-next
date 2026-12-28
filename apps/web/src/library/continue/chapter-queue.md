# Catch up across saved chapters

[Library activity](../activity/README.md#compare-an-updated-release) owns the saved list.
Use **Catch up** in Continue to check several works without moving a saved passage.
The same control returns to the ordinary list and its individual update checks.
A shelf preview performs no queue reads.

- Open the saved place to resume its exact publication. A revision appears separately.
  Open a chapter title to start there under fresh reader admission. Use **Before save**
  for skipped chapters or insertions and **After save** for what follows now.
- An arrow points to the first unmarked link in the displayed group. **Mark read**
  changes only that text. Press **Read** to undo it. Opening a link, following, saving
  a later passage and finishing a session leave the marks alone. The number covers
  accessible chapters on that side of the save on this page. A gap has no link or
  mark. When no unmarked link is visible, **Find unmarked** checks up to three
  further pages in that direction. Stop on a gap, sparse page, failed read,
  unmarked text or the end. An exhausted direction says nothing about chapters elsewhere.
- Return through the reader or browser Back. Keep one work, checkpoint revision,
  occurrence and directional cursor trail alongside the saved page in router memory
  for the same entry, locale and reader observation. Read the work and chapter page
  again. A changed save starts around its new location. A failed read can retry.
  A changed publication or expired page can restart from the save.

## Mark a chapter in the reader

Open seven from **Catch up** while four is saved. At the chapter ending, choose
**Mark chapter read**. Use **Read · Undo** there to reverse it. **Back to saved
chapters** returns to the queue with four still saved and five and six still
open. Reaching 100%, staging an adjacent chapter and turning the page never
mark anything. [Why keep the position in four?](../../../../../docs/research/product-visits/readmark.md)

The [ending](chapter-read-mark.tsx) uses the active reader's saved position and
requires the signed-in reader's existing progress access, an available save
in this catalogue, the same resolved language and a current published chapter.
An earlier save can identify the book. An earlier publication open in the
reader cannot mark its successor. A staged neighbour acquires its own ending
only when it becomes the active chapter.

[Recheck](../../books/reader/checkpoint-mark.ts) the private save and revision
on a deliberate action. Resolve just this placement and confirm its parent,
language, exact body, structure, release and current head. No chapter scan or
navigation request is needed. A changed save or release stops the action.
Reload or return to Catch up to choose the current text. **Check mark again**
recovers the stored state before another decision. Leaving retires pending work.

## Which history survives?

[Browser marks](chapter-marks.ts) belong to the account in this browser profile.
Use a trusted profile. Clearing site data loses marks. Other devices and tabs do
not receive live updates. Reopening checks the local record. Store only a boolean
keyed by reader, Subject, catalogue, resolved language, occurrence, source kind
and ID, revision and digest. Republishing unchanged text at that occurrence keeps
the mark. A different body can disclose that another version was marked. It has
an independent choice. An unavailable local store leaves links usable and hides
counts and mark controls until recovery. No title, text, cursor or passage goes
into this store. [Why keep separate marks?](../../../../../docs/research/product-visits/chapterqueue.md)

## Bound the visit

The second successor was beyond **Updates**. The [queue](chapter-queue.tsx) checks
two works at once within the existing 20-save page. **More books** reaches the
third. The ordinary next page reaches save 21. Each [private check](chapter-queue-read.ts)
uses one checkpoint read, current metadata, one [directional navigation window](../../../../../services/kernel/src/content/hosted-reading.md#page-through-the-release)
and a final head check. Require the saved revision and exact resolved language.
Retain unavailable slots and a sparse continuation. Previous comes nearest first
and displays in reading order within a group. The sixth chapter uses the native
cursor with the same origin and limit. Keep eight predecessor cursors per direction
in use. An ordinary read or one deliberate mark checks up to six exact keys and
six occurrence prefixes in one IndexedDB transaction per work. Storage grows by
one key per distinct marked text. No operation scans other marks or follows.
