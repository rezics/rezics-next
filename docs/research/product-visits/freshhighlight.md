# Check the evening recording before copying it

[Current contract](../../../apps/browser-extension/README.md#highlights)

**Check the saved copy again when the reader asks to send the text.**
A listener selects “Two knocks, then silence.” at Part 2, Character 446
and includes a private note about the recording. In another window they
remove that highlight. The same sentence remains at the start of the
article. A second capture has the same title, URL and both occurrences.
Finding the quote again would answer the wrong question. Does the exact
mark the listener approved still exist with that note?

## Two ways out of the same library

In a local Chromium visit, **Saved → Highlights** led to both choices.
[Reading note](highlightset.md) checked the selected copies again and
stopped a download when a title changed. In the reader, **Copy highlights**
let the listener choose the occurrence and preview the right words.
After removing the occurrence or correcting its note elsewhere, **Copy
Markdown** still put the old private note on the clipboard. The preview
and clipboard agreed with each other. Both were out of date.

Keep the single-reader option. It presents up to 48 marks in reading
order, includes the citation and offers **Copy citation** alongside
Markdown. Reading note takes up to 32 selections across articles in the
reader's chosen order and lets the reader withhold source names. Changing
the single-reader output to that format would lose a useful distinction.

## What a live reader can do

The [Zotero reader guide](https://www.zotero.org/support/pdf_reader)
describes adding selected annotations to a note, dragging them to a
separate window and returning from an annotation to the PDF page. In
[Zotero 7.0.15's reader manager](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/reader.js#L1907-L1965)
(GNU AGPL v3 or later), item notifications reach open readers. An
attachment deletion closes its reader. Deleted annotations are removed
by key, while relevant additions and modifications from other instances
update the reader. A [separate transfer handler](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/reader.js#L354-L375)
uses the attachment ID and serializes the annotations it receives.
These are public instructions and source observations. They establish
neither a clipboard freshness guarantee nor how a running Zotero session
handles every race.

For a team keeping two PDF views open while correcting annotations
throughout a meeting, choose a reader with that live update model.
A stale quotation is a problem during the meeting even if nobody exports.
Connect can still show an older passage while someone reads it. Its
smaller obligation here is to verify one local record at the point of
disclosure. Watching all library changes would still leave a gap between
the last notification and a copy request.

## Returning after a change

Open **Copy highlights** and select both occurrences. Include the
evening note and address. Correct just that note in another window.
On the first screen choose **Copy Markdown**, then **Review current
highlights**. The old preview disappears. The morning occurrence stays
checked. The evening row shows the corrected note and needs a fresh
choice. Both private notes and the full address start unchecked again.
With the evening highlight deleted, the morning occurrence alone remains.
If it was never selected, the preview stays empty. With the entire copy
deleted, return to the list. The other capture never fills its place.

The [reader review](../../../apps/browser-extension/src/capture/highlight-copy.tsx)
checks one device key on entry and on each action. A changed revision
requires another decision even for a reading-place edit. That costs a
read and sometimes a second review. It avoids guessing which other edits
matter. A retry updates the reader and clip details together in memory.
A late response cannot authorize a new selection after leaving review.

[Clipboard writes](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText)
can be refused asynchronously. In a local exercise the range changed
while a simulated permission prompt was pending. The second check
prevented selection of the old Markdown for manual copying. With an
unchanged copy the fallback selected precisely the requested citation
or Markdown. At 320 pixels **Preview** reached that field below the
choices. At desktop width the field stayed beside the selected words.

The visits used fictional captures, local device storage, clipboard
output and Markdown files. A simulated share cancellation exercised the
return path. No live third-party account or native share target took
part. A local read cannot lock an outside application. Anyone can copy
visible words manually, and later edits cannot recall files or text
already handed off.
