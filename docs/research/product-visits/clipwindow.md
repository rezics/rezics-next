# Quoting the second occurrence in a pasted article

[Current contract](../../../apps/web/src/knowledge/writing.md#write-from-connect)

**Use Paste from Connect when you have the article in hand and need
a few exact lines in a private notebook.** A field log says “the lantern
went dark” twice. At dawn a bell rang. After dusk the last ferry turned
back. Quoting the right words with the wrong observation would change the
conclusion.

## Where the choice was lost

I opened a saved Blocks note with a heading, a green flag instruction
and a tide-table reference. The fictional log contained 38 watch entries
between the two sightings. A source address and private annotation were
also in the paste.

The previous **Choose passages** view at 390 and 1280 pixels offered one
checkbox for the entire log. The second sighting was several screens
below the first. **Preview draft** brought all 38 watches along. A
Reading note with separate Part and Character headings already supported
individual decisions. An ordinary article had no such headings. Deleting
paragraphs after insertion would put all the surplus words in the editor
before review.

## Where a location comes from

I read public documentation and a tagged implementation. I did not use
signed-in competitor accounts.

- In the [Obsidian Web Clipper highlighter](https://help.obsidian.md/web-clipper/highlight),
  a reader can highlight a selection in Reader. With the highlighter
  active, selecting material can add highlights automatically. That
  works while collecting from the page. In a paste review readers also
  select words to inspect or copy them. Here **Add excerpt** is a separate
  action and leaves the source intact.
- The [Zotero reader](https://www.zotero.org/support/pdf_reader) can add
  one or more annotations to an open note with citations and links to
  the relevant page. In [Zotero 7.0.15, editorInstance.js](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js)
  ([AGPL v3 or later](https://github.com/zotero/zotero/blob/7.0.15/COPYING)),
  `serializeAnnotations` handles annotation text and comments separately
  and can use a page label as a citation locator. A paste has no trusted
  page identity. Keep the supplied citation, distinguish comments from
  excerpts and describe only the position available here.
- The W3C [Text Quote Selector](https://www.w3.org/TR/annotation-model/#text-quote-selector)
  uses surrounding text to help distinguish repeated words. Its
  [Text Position Selector](https://www.w3.org/TR/annotation-model/#text-position-selector)
  relies on offsets in a particular representation. Show context as
  evidence during selection. Leave it out of the note unless selected.
  The human-readable label counts Unicode code points from one through
  the last selected character. It is specific to the pasted body and
  makes no claim to be an interoperable selector or a Connect bookmark.

## From the last watch to a draft

I returned to the [saved note](../../../apps/web/src/stories/content/knowledge/knowledge-append-clip.stories.tsx)
in the mounted Web catalogue with its simulated account. I pasted the
same log and opened **Choose excerpts**. A search for “seabirds” had
no matches. Searching for “lantern went dark” found two. The first
version of the control showed the correct dusk snippet but left the
article at dawn until a key moved the caret. These cues contradicted
one another. The article now scrolls when the match changes. Removing
that reading area gave the excerpts more room, but took away the source
readers needed to extend a match or check the next observation.

I used Enter and Shift+Right to extend the second match through the
period. A shorter match inside it would have repeated the same evidence.
The review blocked that overlap and let me keep the earlier “went dark”
instead. I chose the later phrase first. Preview put characters 45–53
before 4302–4319, under one citation. Neither the private launch time nor
the separate address appeared. Both appeared after explicit approval.
Deselecting the source cleared both choices.

Removing an excerpt and cancelling preserved the pair. I then pasted a
Reading note with the same citation and selected Part 9, Character 90.
The notebook appended both sources in order, preserving the original
heading, instruction and reference. The private annotation on the
Reading note remained excluded. I confirmed the separate revision
save and saw the private save receipt.

At 320 pixels I used Ctrl+End and Shift+Home to select the last line
without a query, then cancelled. The original whole-text choice remained.
I pasted a second source with the same citation and an emoji before three
copies of “A+B[2].” Searching for the literal punctuation and keeping the
last two produced identical words at characters 36–42 and 61–67. Closing
the review left the editor unchanged. The next paste field was empty.

A source can contribute up to 48 disjoint excerpts. Search scans one
body in the existing 1 MiB paste budget. A frequent word costs an offset
per occurrence. No index, article copy or query is stored outside this
review by the chooser. The final note receives ordinary text. Writers
should still inspect embedded links before saving.

## When the source itself must reopen

A reviewer needs to click the quotation next week and inspect the tide
chart on the original PDF page. The pasted text may have lost columns,
captions or page breaks. Even a unique character range cannot reconstruct
them. Use Zotero with the indexed document and page-linked annotations
for that review. If the evidence is already marked in Connect, copy the
reviewed highlights with their original positions. The notebook only
receives the literal text approved in the preview.
