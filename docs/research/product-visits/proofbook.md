# Can a beta reader take two unpublished chapters offline?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#read-an-epub-proof)

**Choose Studio for a private, reflowable prose proof from an original Book.**
A reader opening *The night watch* twice must be able to tell which passage came
first, even when the author selected the shorter, later chapter first. Keep a
publishing tool for designed editions, and a separate review workflow for corrections.

## Which operation belongs in Studio?

The [reader download](../../../apps/web/src/books/reader/reading.md#epub-delivery)
serves an offered release. That release can contain yesterday’s ending. The
[importer](../../../apps/web/src/studio/works.md#book-manuscript-import) proposes
new chapters from a file under an import grant. Neither gives an author the
unpublished text already placed in a draft outline. The existing
[private selection](draftdesk.md) knows the exact opening, versions, languages
and order. Its text and [paper](pageproof.md) copies carry source notes useful
to the writer. An outside reader needs chapter navigation and can do without
the private revision trail.

I compared public instructions and open source. I did not submit a book to any
of these services or run a commercial editor.

- [Scrivener’s ebook Compile guide](https://www.literatureandlatte.com/blog/how-to-create-an-ebook-by-compiling-your-scrivener-project)
  describes choosing EPUB, applying section layouts that combine files, editing
  the output title and author, and generating linked contents. I read the indexed
  guide. The direct browser visit stopped at a challenge. I would keep the separate
  title and navigable result. Combining adjacent files would destroy the distinction
  between our two independently placed chapters.
- [Reedsy Studio’s export instructions](https://reedsy.com/faq/studio-app/export-options/export-book)
  go from Manage to Exports to a ZIP delivered by email. Its
  [formatting help](https://reedsy.com/faq/studio-app/common-questions/formatting-options)
  explains why a chapter needs a name in contents, allows hiding numbers and
  describes how notes move between print and ebook. Both pages were readable
  directly. For this visit, keep numbers even when an intermediate chapter is
  omitted. A local download also leaves the recipient and channel to the writer.
- I read the [Pandoc 3.6.4 EPUB writer](https://github.com/jgm/pandoc/blob/3.6.4/src/Text/Pandoc/Writers/EPUB.hs)
  (GPL-2.0-or-later). It splits a document at a configured level, takes the
  contents tree from that split, constructs spine references and supplies a
  random UUID when the input has no identifier. The useful choice here is to
  derive order and destinations together. Inferring boundaries from prose
  headings could split one selected occurrence into several. The existing
  [REZICS packager](../../../packages/document/src/epub-publication.ts) already
  accepts nested entries and assigns one XHTML file per chapter. No conversion
  service or second archive writer is necessary.

## Follow the two passages

In the [local Studio example](../../../apps/web/src/stories/content/studio/studio-manuscript-export.stories.tsx),
open **Export & print**, enter a pen name and choose chapters. Deselect all,
search for *night watch*, check 13 and 5 and choose **Shortest first**. The
search shows 13 above 5. **EPUB proof** restores the opening and the original
order. Expand 13 under *Interlude at the quay*. Change the copy title to
*Night crossings & other tides*. **Change selection** keeps the search, checks
and title. Downloading checks ownership and the outline again. Swapping two
positions during review stops the download and requires a new selection.

In a local Web fixture I opened the desktop and phone downloads separately in
the [EPUB.js 0.3.93 file reader](https://unpkg.com/epubjs@0.3.93/examples/input.html)
([BSD-2-Clause](https://unpkg.com/epubjs@0.3.93/license)) with its ZIP dependency
served locally. After the opening, Next showed the lights going out in 5 and
returning in 13. The second paragraph in 13 was intact. Following the first
chapter link from the parsed contents reopened 5. The package title matched
the edited title. This establishes one independent renderer with fixture
text. It says nothing about store acceptance or every hardware reader.

## When the decision changes

Suppose the clue is the fifth lamp drawn on the map in chapter 2. The marker
and alternative text preserve the location of the illustration but cannot
settle what the reader saw. Review the illustrated source or compile an
illustrated edition instead. If the reader needs to return paragraph edits,
use a [chapter review copy](returnproof.md). A detached proof has no binding
to a current working revision. Once shared it cannot be withdrawn by
changing the outline or taking down a public release.
