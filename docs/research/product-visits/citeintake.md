# Can a Zotero bibliography become a list of passages in Cite?

[Current contract](../../capabilities/catalogue/overview.md#return-from-a-citation-manager)

**Bring back selected books when you can check the printing.** Start with
the copy in hand. A bibliography can point to a book. It cannot tell the
writer which sentence came from which page. Keep the Zotero library and
document together when that connection matters.

## What crosses the boundary

I read the following public documentation and source. I did not log in,
install a desktop plug-in or merge a library.

- [Zotero’s export guide](https://www.zotero.org/support/kb/exporting)
  distinguishes exporting selected items, a collection and the entire library.
  It warns that reimport can lose fields and connections to document citations.
  Exporting just the bibliography under revision also gives a reader control
  over which material leaves the library.
- The [Zotero CSL JSON translator at 6538b03](https://github.com/zotero/translators/blob/6538b03fa30878ee48840ffc237e3c39c57bc1cc/CSL%20JSON.js)
  (AGPL-3.0-or-later) writes an array. Its export function can replace an
  item ID with a citation key. Its own book import example has a Zotero URL
  for an ID, a hyphenated ISBN, a string year and a page count. Reusing that
  ID as a public entry, even when a key happens to resemble one, would let
  an unrelated identifier pick the record.
- The [CSL 1.0.2 citation schema](https://github.com/citation-style-language/schema/blob/v1.0.2/schemas/input/csl-citation.json)
  puts the locator and its label on each citation item. A single
  [bibliographic item](https://github.com/citation-style-language/schema/blob/v1.0.2/schemas/input/csl-data.json)
  can supply two citations with different locators. Its page count supplies
  neither one.
- [Zotero’s duplicate review](https://www.zotero.org/support/duplicate_detection)
  uses title, DOI, ISBN and additional comparisons of dates and creators within
  a library. [JabRef 6’s resolver](https://docs.jabref.org/finding-sorting-and-cleaning-entries/findduplicates)
  describes weighted text similarity during import and a choice of unified or
  split differences. A comparison can help someone see a change. A merge
  would answer a different question about which library record to keep.

## When the obvious match fails

The [public editions fixture](../../../apps/web/src/stories/catalogue/cite.stories.tsx)
returns two entries for ISBN 9784991000027. Both search labels say *The Atlas of
Borrowed Days*. Suppose a writer used page 10 in the 2019 paperback and page
10 in the 2018 hardback. A first-result rule would put both passages at the
same location on one record. A title and translator check could still agree.

For this visit, compare the file with **both current records** before picking
a printing. The file name and row number keep two entries apart even if the
manager uses the same key twice. Put the record details beside the file on a
wide screen and below it on a phone. Carry an eligible byline into the
[local editor](bibliography.md) only on request. A translator never becomes
the book's author. Save the reviewed project and reopen it to continue.
A later change to either record goes through Cite’s existing review.

Now change the second entry to a chapter in a translated anthology with only
the parent ISBN. Its named creator may have written just that chapter.
**Keep this bibliography in the manager** if chapter credits and page ranges
must survive. Even a unique public printing cannot establish that attribution.
The same applies when two printings cannot be distinguished from available
evidence. A chapter-level return would need an independently identified
placement and explicit credit scope.

## Cost of a selective return

[Import CSL-JSON](../../products/knowledge/cite.md#bring-books-back-from-zotero)
keeps file navigation local. Opening a 500-item selection does no catalogue
work. One explicit ISBN check costs one lookup and up to eight current public
reads. Each further book requires a choice. This costs more than accepting
the first label and lets the writer see what a second printing would change.
The [saved list](../../../apps/web/src/features/catalogue/cite/project.ts)
remains a short project. It contains no imported library, links to attachments,
publication instructions or external IDs.

## What the local visit established

In the signed-out Web fixture I opened the book input published with the
Zotero translator. Cite displayed its title, author and ISBN. The fixture had
no such printing and offered no addition. That says nothing about coverage
of a live index. In a separate synthetic file I chose the paperback on the
first page, then the hardback from the second. A duplicate paperback page
was blocked. After changing that page and reopening the saved project,
the markers read `[1, p. 10] [1, p. 45] [2, p. 10]`. The exported two books
kept separate local bylines and the public translator. I observed the same
result using the desktop keyboard and a narrow touch viewport. I did not
import the result into a live Zotero library or test a publisher style.
