# Which “Low Water” did I mean?

[Current contract](../../capabilities/library/passage-notebook.md#reading-report)

The first two paragraphs of the Library example both say “Low Water”.
In a comparison I move one step back from the third paragraph and save
the pair to Notes. The first reference reads **1A** and **2 / 3**.
The chapter link already picks the earlier edition. I still had to open
Find, read the number from my memo and enter it again. A text search
starts at the wrong occurrence.

## Following an annotation

[Readwise’s Obsidian export guide](https://docs.readwise.io/highlights/docs/exporting-highlights/obsidian)
describes a link for each highlight, with tags and notes nested beneath it.
A Kindle location can open the highlight in an installed Kindle app. That
per-item return matters here. A single book-level action would leave a
reader guessing which half of a comparison they had opened. Readwise also
documents a separate [sharing flow](https://docs.readwise.io/reader/docs/faqs/sharing).
Following my own private reference should require no sharing step.

In [ePub.js 0.3.93](https://github.com/futurepress/epub.js/blob/v0.3.93/src/annotations.js#L31-L58)
([BSD-2-Clause](https://github.com/futurepress/epub.js/blob/v0.3.93/package.json#L28)),
an annotation carries a CFI range. The implementation derives its spine
position, indexes it by section and attaches it to a matching rendered view.
The useful distinction is between selecting a section and locating a
passage within it. REZICS already has the equivalent of both operations
for a published chapter.

## The return trip

The saved report's source buttons follow the memo order. Each shows its
report number, side when paired, and position. The full reference is in the
memo and accessible button name. Ordinary chapter links remain suitable
for copying. They contain neither the position nor a return destination.

The generated paragraph ID in the private memo records the version of
[visible numbering](../../../apps/web/src/books/reader/visible-passages.ts),
the number and total, and a checksum over the label, public link and numbers.
An edit can invalidate that one button. The checksum only detects changes.
It grants no access. A change in counting rules requires a new version even
if a chapter happens to keep the same total.

The [tab handoff](../../../apps/web/src/books/reader/report-passage.ts)
belongs to the originating session and a single history push. The chapter
must pass the ordinary read, match the pinned publication, occurrence,
language, revision and body digest, and have the expected visible count.
Reader can then focus the corresponding visible block. A missing edition
leaves the recovery choices and Back. Opening a newer publication from
there starts a separate visit with no jump. The original chapter link and
[Find in chapter](../../../apps/web/src/books/reader/reading.md#find-in-chapter)
remain useful if an older memo has no reliable position.
