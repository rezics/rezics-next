# Two observations for a weekly reading note

[Current contract](../../../apps/browser-extension/README.md#highlights)

**Choose the occurrence before deciding how to credit the source.**
A listener wants to compare the last bell in *Channel log* with the
evening recording in *Listening to the breakwater*. “Two knocks, then
silence.” also appears in the morning. The note on the bell identifies
the keeper, and the recording address includes a take number. The
listener wants to share the comparison without identifying either.

In Connect, searching **Highlights** found both observations. Opening
one led to a good single-copy selection in **Copy highlights**. Getting
the pair into [Notes](../../products/applications/connect.md#start-a-notebook-note)
took two trips through the reader, two copies and **Paste more**. A
[research set](clipset.md) groups saved pages. Its Markdown review
can include an article's entire text and embedded links. Neither path
let the listener check the two positions together before copying.

## Which unit travels

- In Zotero's [PDF reader and note editor](https://www.zotero.org/support/pdf_reader),
  a reader can select annotations and add them to a note. Starting from
  several parent items can instead create a standalone note from their
  annotations. The citation and link back to the PDF make the origin
  useful at writing time. The [note templates](https://www.zotero.org/support/note_templates)
  show how the quotation, citation and comment fit together by default.
  Here the comment can identify someone, so each one needs a choice
  beside its actual words.
- Zotero 7.0.15's [editorInstance.js](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js)
  (GNU AGPL) serializes annotations with citation item URIs and a page
  locator when available. A part and character can identify a passage
  in the saved Connect text. They cannot recover a live document or
  supply a bibliographic identity. Keep clip IDs local and give each
  copy its own heading, even when title, URL and words agree.
- [Readwise Reader's export guide](https://docs.readwise.io/reader/docs/faqs/exporting)
  describes copying highlights and notes from a document's Notebook,
  downloading Markdown with a customizable template, and exporting
  a tag's highlights and notes on web or desktop. On mobile the document
  Notebook offers copy or share. A tag makes a recurring batch cheap.
  It would also include the morning observation if both were tagged
  “breakwater”. Here search narrows the list and checking a row decides
  membership.

These are public product instructions and a source reading. No account,
plugin round trip or compatibility with another product was exercised.

## Follow the evening recording

1. Check the bell at Part 2, Character 639. Go to the next results page
   and check the evening observation at Part 2, Character 446. Open that
   result to see the words in context. Returning keeps both checks.
   Results follow capture dates. Connect has no timestamp for when each
   highlight was made, so a filter for this week's work would be misleading.
2. In **Reading note**, move the recording first. Compare both numbered
   sources with the Markdown. The initial output carries the positions,
   selected words and access dates. The [Notes reader](../../../apps/web/src/knowledge/connect-clips.ts)
   recognizes a numbered source and date without needing a name, address
   or Subject. For attribution, include each citation. Leave the full URL
   off to withhold the entire address including `?take=2#/walk`. Include
   the evening annotation if it helps explain the cable. The morning
   annotation, keeper's note and surrounding paragraphs stay out.
3. In a blank notebook note, **Paste from Connect** can review both
   excerpts in one pass. **Paste more** still accepts another batch.
   Local Chromium accepted the downloaded Markdown with both optional
   fields enabled for the recording. Leaving those fields unchecked in
   Notes kept them out of the editable draft. Earlier copies still
   contain whatever the listener chose in Connect.

On a wide screen the preview sits beside the source decisions. At 320
pixels **Preview** jumps down to the same output. With repeated text,
32 checks spanning a page break yielded 32 positions in two source
groups. The next check required removing one first. When another edit
changed a highlight or a copy disappeared after preview, the
[review](../../../apps/browser-extension/src/capture/highlight-review.tsx)
blocked delivery and identified the affected selection. Reading at most
32 copies twice costs another local read on delivery. Even a change to
the reading place can require choosing a highlight again.

## When to use a different path

If the listener wants all 45 highlights tagged “breakwater” every Friday,
including the comments, choose Reader's tag export. Two manual batches
in Connect would need fresh checks each week. For a paper whose reviewers
must jump from a quotation to the correct PDF page in a shared library,
use Zotero's linked annotations. A downloaded reading note is text.
Use a private set backup to move editable Connect copies between browsers.

Local observations cover the extension views with fictional device
records, clipboard and file output, and an unsaved draft in the Web
catalogue. A reader still has to check for private details within the
selected words, metadata and comments. The access date itself can
disclose when the page was saved. Notes imposes its own size, line and
source limits across all pasted batches.
