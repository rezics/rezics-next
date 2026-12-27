# Which mention was I looking for?

[Current contract](../../../apps/web/src/books/reader/reading.md#find-in-chapter)

**Use chapter search for a quick detour inside the text already open.** A reader of
*Dawn* wants to check which notebook held the keeper’s questions. The paragraph uses
*recorded* twice, first for observations and then for questions. The former reader
reported one matching paragraph and outlined both words together. On a phone,
checking the answer left the reader several screens from the sentence about the
previous day’s estimate. Their saved place points to *Dawn, an echo*, a second
occurrence of the same text. Following that link would resume another chapter.

## Three ways to handle the detour

These observations come from public manuals and source, without an account or a
device session. The choice of how to adapt them belongs to the Web reader.

- **KOReader** builds a menu from the text on either side of each hit, emphasizes
  the matched portion and allows filtering to the current chapter. Its
  [results and return controls](https://github.com/koreader/koreader/blob/e39e2b93b1ea8440422db4faacd3e312d2b89ff3/frontend/apps/reader/modules/readersearch.lua#L804-L975)
  distinguish the starting page from the selected row. The
  [jump implementation](https://github.com/koreader/koreader/blob/e39e2b93b1ea8440422db4faacd3e312d2b89ff3/frontend/apps/reader/modules/readersearch.lua#L977-L1006)
  can push the original location before going to a text pointer and highlighting
  its range. Inspected revision [e39e2b93, AGPL v3](https://github.com/koreader/koreader/blob/e39e2b93b1ea8440422db4faacd3e312d2b89ff3/COPYING).
  Borrow the independent return action. A page number would drift when our reader changes type size.
- **calibre** documents an [explicit choice of chapter or whole book and matching mode](https://manual.calibre-ebook.com/viewer.html#searching-the-text).
  Its chapter follows the table of contents and can include descendants. The
  [viewer result](https://github.com/kovidgoyal/calibre/blob/v8.16.2/src/calibre/gui2/viewer/search.py#L199-L241)
  records surrounding text, spine item and occurrence. The
  [search input](https://github.com/kovidgoyal/calibre/blob/v8.16.2/src/calibre/gui2/viewer/search.py#L505-L529)
  offers a way back to the previous location. Inspected [8.16.2, GPL v3](https://github.com/kovidgoyal/calibre/blob/v8.16.2/LICENSE).
  Keep the result context. In REZICS a visible outline branch supplies no right to
  inspect its descendants. Keep accents and punctuation significant in this single literal search.
- **PDF.js** separates a page from the match within it. Its browser viewer
  [maps normalized offsets back to source positions](https://github.com/mozilla/pdf.js/blob/v5.4.624/web/pdf_find_controller.js#L790-L824)
  and [checks both identities before scrolling](https://github.com/mozilla/pdf.js/blob/v5.4.624/web/pdf_find_controller.js#L561-L583).
  Inspected [5.4.624, Apache 2.0](https://github.com/mozilla/pdf.js/blob/v5.4.624/LICENSE).
  Keep that distinction for a paragraph with several occurrences. The
  [Readium locator model](https://readium.org/architecture/models/locators/)
  also separates the surrounding text from the highlighted text. Those fragments
  help a person choose. They cannot prove which release or translation a person can read.

## What changes for the reader

Open **Tools → Find in chapter** and type *recorded*. The two contexts distinguish
observations from questions before any jump. Choose the second by touch or use
Down twice and Enter. Inspect the original text. Step through hits without losing
the starting line. **Back to reading** ends the detour. Closing search instead lets
the reader stay by the answer. The saved place remains independently available.

A query for *the* spans several result windows. Only six contexts need to fit in
the list at once. An earlier or later window can be reached without loading a
chapter. The admitted article remains mounted, so a match far beyond the viewport
does not require a page fetch. The continuous reader’s inert neighbour supplies no
results. A hidden spoiler splits a phrase and its contents appear in neither count
nor context. Revealing the spoiler changes the searchable text.

The [reader projection](../../../apps/web/src/books/reader/chapter-find-text.ts)
walks the current body on demand and after disclosure changes. A query scans its
folded text and keeps a seek point every 64 hits in each matching run. Only the
result window needs excerpts and only the active hit needs document ranges.
The [return anchor](../../../apps/web/src/books/reader/chapter-find-position.ts)
uses the original reading line when the browser can locate it. A pixel return can
drift after reflow if the line has disappeared. No private position, durable index
or stored query is created.

## What the local example exposed

The populated **Hosted Book Reader / Reading Chapter** example uses original fixture
text. At 360 pixels wide the previous panel put its initial count below the visible
controls and its outline surrounded all eight lines of the paragraph. The two new
rows gave enough context to pick *questions* directly. Keeping those rows open
over the answer at 320 pixels left little room for the preceding lines. Folding
them when choosing a hit exposed the paragraph and kept the count available to
reopen the list. Desktop kept the same keyboard order.

At both sizes a second jump could return to the initial passage, even after an
unsuccessful correction. Narrowing a desktop view from 1280 to 525 pixels during
the detour kept the same text near the top after return. In the fixture *the*
had 55 occurrences. Opening the seventh reached an inline link’s paragraph.
Searching for the lamp disclosed nothing until the reader opened the spoiler,
and concealing it again removed the result. These were local browser interactions.
They establish neither an offline device result nor access to a live account.

## When the recommendation changes

Suppose an editor needs **every** use of *recorded* across a volume, including an
appendix and two placements of one chapter. Finding two hits in *Dawn* tells them
nothing about that total. Use a whole-book viewer such as calibre for an authorized
complete file. An equivalent online operation would need separate disclosure for
each placement, a defined release and language, and resumable coverage even where
the next readable placement lies beyond a withheld window. Walking every chapter
from the current Tools panel would exceed its scope and could expose unrelated text.
