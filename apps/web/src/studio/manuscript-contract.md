# Private manuscript operations in Studio

The [browser port](manuscript-actions.ts) serves the author of an original Book. The opening uses the catalogue
ID as its document ID. A chapter has its own document ID within that catalogue. A save acknowledges one exact
revision. The author can recover a chapter from the chapter list even if placement failed. Updating a placement,
changing opening visibility and releasing chapters each require a separate decision.

## Current author

Each request carries the account and authorization epoch captured when the author opened the workspace.
The server function resolves the current Website session and compares both values with the account and epoch of
the credential it sends to Kernel. Kernel authenticates that credential and checks current authority on each call,
including retries. Writes also require the session's Origin and CSRF checks. Private responses use
`Cache-Control: private, no-store`. Callers retire reads with the visit's abort signal and recheck that the same
visit is active before displaying an answer.

An admitted server caller such as chapter import can use the [native port](manuscript-native.ts) with its own
freshly verified owner and authenticated client. Each caller retains its feature admission checks. Neither port
reads discussion data. Reader access goes through Book release membership and source disclosure.

## Reading and saving

- Opening the current document requires a strong ETag matching the returned head. Opening a historical revision
  requires that exact revision, even after another save. The port checks author, catalogue, document, route and
  canonical body digest before exposing the result. A caller resolving a placement also compares its pinned digest.
- Lists carry up to 20 headers. Continue with the returned opaque cursor in the same scope, including after an
  empty page with a continuation. The chapter list excludes the opening. The history list covers one document.
- Save and opening visibility commands use the expected **document** revision in `If-Match`. A stale head
  requires a fresh read and review. The author sees a working head. Published openings also carry
  `publishedRevisionId` and `openingChanged`. Load that exact public selection for update and discard
  reviews and check that the working head and public selection still match. Discard saves the selected
  fields privately. Only a visibility decision changes what readers see.
- The [conflict review](manuscript-editor-recovery.tsx) automatically reads one current head for the
  same author, Book and document. Local editing reuses this observation only for the same unresolved
  baseline. Any edit clears the decisions. Cancellation and visit replacement retire the observation.
  Recheck the reviewed head before staging. If that fails, read the comparison once more.
  Keep the comparison in the manuscript scroller so the editor stays reachable on short screens.
  Keeping the whole local version changes only the expected revision. A chapter can instead
  [combine reviewed changes](#concurrent-chapter-edits) before a future save. A later save still needs
  a fresh command key and a matching head. An erased opening title requires a separate review.
- Before hiding a Book, use the saved opening itself if it is the published revision. Otherwise read
  that exact revision. The owner read identifies the release at review time. A conflicting opening
  selection invalidates the review and a denied visit ends it. Optional detail requests have a five-second
  timeout so missing context still permits withdrawal. The release ID is descriptive. The existing
  visibility command uses the saved opening validator and applies across releases.
- Keep the same command, key, expected revision and bytes while a result is uncertain. A lost response or
  mismatched receipt leaves the outcome uncertain. Retry that exact command under the current author's
  session. A confirmed save returns only the catalogue, document, revision and digest.

### Concurrent chapter edits

The [chapter review](chapter-edits.ts) compares the original save, the current working
copy and the latest private head. It requires the same ordered top-level IDs and types,
document language, licence and ordered Subjects. Compare complete normalized nodes,
including formatting and link destinations. Equal changes count once. Show the one
changed version of an independent paragraph or title. Divergent edits to one field
require a choice. Paragraph numbers help read the comparison. They never match blocks.

Keep the comparison in memory. Limit each body to 2 MiB of canonical UTF-8 and
2,000 top-level blocks. Render up to 20 differing fields, including the title.
Changed paragraphs must stand alone as text and hard breaks, with at most 8,192
UTF-16 units per normalized paragraph JSON. Reuse the full chosen nodes, validate
the complete document and enforce the same byte limit on the result. A history copy,
structural change, dependent content or over-budget comparison keeps whole-version
review available. See [the two crossings](../../../../docs/research/product-visits/chapteredits.md).

Before staging, check the same active editor state, Book owner, observed outline
revision for a placement, and the reviewed head, digest, title, licence and Subjects.
If the outline changed before or during comparison, retire the placement and its links.
Only the author's explicit choice to continue privately permits another comparison
without the old outline. Recheck owner and head at staging and keep placement writes
disabled for that visit. One local change updates both fields against that head. Immediate Undo returns to
the unsaved conflict. Both transitions replace only a recovery copy still owned by that editor.
A subsequent explicit conditional save can conflict again.

### Find a cut passage

Two earlier chapter saves can share a title and date. [Find in drafts](#find-a-passage-in-saved-chapters)
reads only current heads. Once the writer knows the chapter, [search earlier versions](history-find.tsx)
without opening each revision or changing the editor. A result says where words occur. It cannot tell
the writer which passage belongs in the book.

A submitted search follows up to three pages of 20 headers in displayed order, including
empty pages and excluding the editor’s saved revision. Each [exact owner read](../../../../services/kernel/src/content/manuscript.md#selecting-the-document)
has a 20-second deadline. Start only one read at a time while visible and online. Recheck author, Book, chapter, private visibility, revision,
digest and observed head. Stop on the first matching version, failure or cancellation. A retry
starts at the first unfinished header. Denial ends the visit. A newer head triggers the ordinary
stale review. Ignore late replies on cancellation, query change, navigation or departure.

At most 40 MiB of canonical bodies pass through one page. Apply the [scene limits](history-scene.ts)
before indexing each body, count oversized versions separately and search only the
[scene picker’s visible block labels](chapter-scene.ts). Normalize and lowercase a literal phrase
of up to 256 UTF-16 units in the interface locale. Keep one match's header and up to six block
numbers to show five and signal more. Show one bounded excerpt from the first admitted label when
its match offsets map safely. Drop bodies between reads. Choosing a page reapplies a submitted
phrase. Going backwards stays on that page. No query, result or search index persists.
Inspection reads the exact save again. Insertion still requires its own selection and checks.

### Inserting an earlier scene

The [history picker](history-scene-view.tsx) binds a range of top-level blocks to one
inspected private revision and a gap to the unchanged, clean editor state. Display
one-based block numbers. Gap zero precedes block one. The last gap follows the final
block. Use the [scene rules](chapter-scene.ts) to withhold restricted text and reject
the entire selected range if any part is ineligible.

Confirmation reads the same earlier revision again, checking its owner, address,
digest, body and observed head. [Rebuild the passage](history-scene.ts) with new
block identities. Bound the earlier body, current body and result individually to
2 MiB of canonical UTF-8, 20,000 nodes and 64 levels. Recheck the Book, any observed
outline revision and the live chapter before staging. The review aborts on dismissal
or visit replacement and has a 20-second read deadline. The editor retains its save
validator and all current fields outside the inserted blocks. [Immediate Undo](manuscript-workspace.md#insert-an-earlier-scene)
requires the exact staged state.

### Comparing visible text

The [same word comparison](manuscript-text-diff.tsx) guides a save conflict, version
review and returned paragraph. A substitution followed by a new sentence used to mark
everything in between. Studio now aligns equal words and punctuation in order, keeping
intervening matches clear. A highlight describes the visible wording. Repeated words can
have several alignments. The highlights neither establish block identity nor select edits.

A linear scan finds the edges of the difference. Allow context and align at most 8,192
UTF-16 units and 1,024 segments per side, with at most 65,536 shared table cells. Over
budget, show unmarked text with a warning. The chapter comparison shows at most 256
UTF-16 units per side near the first difference, cut at grapheme boundaries. Open the
preview to read further. A returned paragraph remains available in full for its decision.

## Read a second chapter

The [reference panel](manuscript-reference.tsx) belongs to one current chapter visit.
[Why keep one editor](../../../../docs/research/product-visits/studioindex.md)?
Switching from an unfinished sentence to another chapter invokes departure. A reference
must leave the editor, selection, undo history, progress and save target with that sentence.
The panel uses the same author, epoch and Book. It excludes the opening and current document.
The chapter list includes unplaced drafts and translations. It makes no release or outline claim.

The first missing chapter can be header 21. Browsing reads one page of up to 20 headers per action
or one exact saved revision with a 20-second deadline. Keep the current chapter page address
while reading versions, up to eight previous cursors per list and a first-page restart.
Follow an empty page’s continuation. A changed list can reorder between reads.
Check the selected document, revision and digest before displaying text. A recheck reads
that exact version and compares its ID to the returned head. A newer save requires a new
choice. Retire the old text before reading, abort on dismissal and ignore late replies.
Denial clears the reference. Loss of the author visit retires the whole workspace.

[Search](manuscript-reference-text.tsx) scans the document package’s plain text locally on
submit. A case-insensitive literal of up to 256 UTF-16 units can cross formatting. It includes
spoilers, captions and extension fallbacks. No media or mention lookup runs. Store at most
one 32-bit offset per text unit for non-overlapping hits. Only one match needs markup even
when a letter repeats throughout a chapter. Text projection and storage scale with one
chapter. Switching hits uses the offsets and can lay out that chapter again. No background
scan, second editor, text insertion, persistent reference or change to page find is involved.

### Return to a saved reference

[Recent](manuscript-reference-recent.tsx) lets the writer [compare two dates](../../../../docs/research/product-visits/referagain.md)
during one open Reference visit. Keep up to six successful consultations, newest first.
Each holds the saved header, chapter list address and filter, plus the last matched
phrase and its position when present. Moving among local matches updates one visit.
Keep no body, excerpt, result group or pixels in this list. Write keeps the list open.
Closing Reference or losing admission clears it.

Opening Recent does no reading. Choosing a row leaves any active search and requests
one exact revision with the same deadline and admission checks as browsing. Rebuild
the plain-text matches, preserving the chosen passage’s starting offset. Require the same count,
ordinal and offset before marking the text. Show the newer-save notice if the head
advanced. Versions lets the writer choose the correction. Change chapter returns to
the original list address. With no selected match the text opens at the start.

### Find a passage while writing

[Reference search](manuscript-reference-search.tsx) uses the [same bounded scan](#cost-and-authority)
as the inventory below. [Read a match beside the draft](../../../../docs/research/product-visits/referencehit.md)
without changing the active document.
Only an explicit search or continuation scans other chapters. Drop the current document
before reading bodies. Keep unplaced chapters and translations in the same Book.
Results are private to the open panel. Closing search restores its title filter and list page.

For this read-only search, [unwrap ruby bases](manuscript-reference-passage.ts) in one
temporary chapter view. A phrase can span normal text and several adjacent bases within
one block. Ruby readings stay out of the phrase. Hard breaks and embedded objects still
separate text. Use the same view to resume at the first omitted match. Its ranges belong
only to Reference. The editor and revision passes keep their original boundaries.

Opening one excerpt makes one fresh head read. Check the author, Book, document, revision,
head and digest. Rebuild the reference view and repeat the match at its original range.
Resolve the range through its text block’s ID. Check that block against the document
paragraphs and verify the displayed slice. This costs linear work in one chapter. Plain text can include
captions, extra separators and expanded footnotes, so a global match number cannot locate
the excerpt. **Results** restores the group and selected excerpt without another read.
A changed source or range drops that group and keeps the phrase for a fresh search. A
failed read offers retry. Denial clears the panel’s private data. **Write** returns to
the original editor. Late results must leave focus there. Neither the search nor an excerpt
opens a scene review or saves a draft.

## Find a passage in saved chapters

A writer remembers “brass lantern” but two chapters have the same title and the phrase first
appears in draft 21. A title filter cannot locate it. The editor’s **Find and replace** needs
the right draft open first. [Find in drafts](manuscript-find-view.tsx) searches the private
chapter list from the beginning, regardless of the current page or title filter. It reads the
latest saved chapter text, including unplaced chapters and translations. It skips the opening,
reused discussions, outline pins, prior versions and unsaved edits.

Search uses the [editor matcher](../../../../packages/editor/src/components/editor-find.tsx).
A literal phrase of up to 256 UTF-16 units ignores case and can cross formatting changes.
A block edge, embedded object or ruby boundary breaks a match. Excerpts can reveal spoilers.
Only the active visit holds the query, search position and excerpts. Nothing enters a search
index, URL, device preference or publication.

Selecting a match from the inventory opens a new read of that document. The editor checks the saved revision and
digest, then checks the text at the exact range before selecting it. If the draft changed,
show the new text without selecting a guessed location. Keep the ordinary departure guard
and conditional save. The back arrow restores the selected result. For a single lookup a
save or conflict retires results and keeps the query because an edit can reorder the list.

### Review in order

[Revision passes](../../../../docs/research/product-visits/revisionpass.md) start in the
first inventory result group. [The editor controls](manuscript-find-review.tsx) act on
the first pending occurrence only. The writer can select it again or explicitly keep it.
Advancing requires the current clean, editable visit and a verified selection. For an edit,
use the normal conditional save and confirmed head read. Back uses the existing departure
guard and leaves the current occurrence pending when unchanged.

[Rebuild the queue](manuscript-find-pass.ts) from the confirmed chapter after a save.
Compare the previous and current editor documents through the end of the last kept range.
Resume from that boundary only if the prefix still agrees. Otherwise retire this chapter’s
keep count and review it from the beginning. Recheck a changed head when opening a queued
chapter. A conflict or unconfirmed save can require a fresh search.

Retain at most 12 pending excerpts, the first unread address and a local continuation
inside a dense edited chapter. The editor can compare one prior head with its new save.
No body enters the queue. Later chapters keep their place. The list cursor seeks older
header keys, so saving a chapter already visited moves it ahead of the cursor. A different
chapter can move there concurrently. Exhaustion describes this pass only. Leaving search
retires it. Reference remains a separate read-only lookup.

### Cost and authority

The [scan](manuscript-find.ts) issues one admitted read at a time with a 20-second deadline,
up to 42 reads or 12 excerpts per batch. Two full pages of 20 chapters fit in that read budget.
When no matches surface, the same visible search continues for up to two more batches.
A failed read retains its address for retry. Changing the phrase or leaving aborts the scan.
**Continue search** resumes a stopped or exhausted budget if unread headers remain. Once a group
has matches, numbered choices resume at the first unread address or return to a retained group.
Up to eight previous result groups are available. The scan keeps their starting addresses
with up to one page of headers each. It retains no chapter bodies between reads.

For a stable list, a pass costs one request per header page and one per chapter, plus another
read of a chapter each time its matches span windows. Each read processes at most one admitted
body. This trades latency on long books for bounded memory and no second private text store.
The list is live. Concurrent changes can move a draft ahead of a cursor. A changed header
detected during a body read requires a new search. Access loss ends the visit. The
[long draft example](../stories/content/studio/studio-manuscript-fixture.ts) places a marked
phrase and a thirteenth match beyond the first page.

### Why search belongs with chapter drafts

- [Reedsy Studio’s FAQ](https://reedsy.com/studio/resources/book-writing-software-faq/) describes
  arranging chapters in the manuscript panel. Keep our book navigation in reach while searching.
  A REZICS outline can omit a saved chapter or reuse it, so searching placements alone would
  miss work or repeat it.
- [Scrivener’s search guide](https://www.literatureandlatte.com/blog/find-and-replace-text-in-your-scrivener-projects)
  distinguishes finding a project item, selecting text and replacing across the project.
  Adopt the jump to the matching words. Leave edits to the individual draft so the author
  can review concurrent changes and decide separately which occurrence to update.
- The [novelWriter search view](https://github.com/saga-soft/novelWriter/blob/main/novelwriter/gui/search.py)
  highlights matches and passes a document handle, offset and length to the editor. Its
  [project search](https://github.com/saga-soft/novelWriter/blob/main/novelwriter/core/projectsearch.py)
  bounds the context around a match. Borrow short excerpts. A local offset alone cannot identify
  a passage across hosted revisions, so bind each result to its exact saved version.

## Export a private manuscript

In Studio (`/studio`), open your original Book. Save the opening and any chapter edits, then update the draft
outline to use the versions you want. Return to the Book or **Chapter drafts** and choose **Export & print**.
Only placed chapters are included. The export never saves an editor buffer, changes visibility or publishes.

1. Add an optional byline. Keep each chapter’s default language or enter a code to require that exact language
   for every selected chapter. The saved opening keeps its own language.
2. Select the whole draft outline or an inclusive range by chapter number, starting at 1 in reading order.
   Parts do not consume numbers. Repeated placements each count. A range keeps its parent headings, the opening
   and the original numbers. A Book without chapters can still supply its opening.
3. **Choose chapters** reads that scope. Search by number or title. **Shortest first** brings possible
   fragments to the top. Expand a title to check the projected text, version, language and licence.
   A newer save leaves the outline’s selected version intact. To use that save, update the placement
   and start again. Manuscript estimates include the opening and selected text, including note and media
   markers. They exclude the file header, section titles and source notes.
4. Uncheck individual occurrences or clear the chapters and select at least one. Search and sort do
   not affect inclusion. **Preview .txt** defaults to reading order with the opening, original
   numbers and enclosing parts. [Selection & order](#reuse-a-selection) can give just this copy a different order.
   **Change selection** keeps the review. **File settings** restarts preparation and clears chapter choices.
5. Choose **Download .txt** and check the saved file before closing. The browser suggests the Book title.
   [Desktop](../../../../docs/products/applications/desktop.md#save-a-text-file) suggests a title-free name.
   Two translations can have the same suggested name. The UTF-8 file ends with the outline revision
   and a source note for each section. Spoilers are visible. Formatting, link destinations, Subject references
   and media files are omitted. Mentions become `@` and media positions are marked. Keep the file private.

A withheld chapter, discussion source, missing language or unsupported chapter body blocks preview
until explicitly excluded or corrected. An unavailable part, invalid range or unusable opening stops
preparation. An interrupted read can resume in the open dialog. A changed outline or opening requires
a fresh review. Closing discards the prepared copy and progress. It cannot remove downloaded files.

### Preview a chapter sample

After **Choose chapters**, select at least one readable chapter and choose **Chapter sample**.
Check the first and last lines and the transitions. **Download sample .txt** requests a private
`Studio-sample` file. It contains the checked chapter bodies in the chosen order, once per
placement, with paragraph breaks intact and a blank line between chapters. It omits the Book
opening, title, byline, automatic headings and source notes. The review still checks the opening.
Titles, names, spoilers and notes typed into the prose remain visible.

The sample estimate includes marker text. Check the final text and count against the destination’s
rules yourself. Use **Change selection** to return to the same checks and order. The manuscript,
paper and EPUB choices still include the opening.

### Reuse a selection

In **Selection & order**, read the checked chapters in output order. The review shows the opening first.
**Save selection** requests a private JSON file. Rename it locally to distinguish an editor’s copy
from a publisher’s. It contains the Book and outline identifiers, opening version and digest, and
only the selected placements in sequence, with their numbers, headings, languages, document and
version identifiers and digests. Keep it separate from the manuscript you send. It contains no
prose, byline, account details or credentials.

After closing, choose a fresh scope and language that cover the chapters **where they are now**.
For example, read the whole Book if a new interlude pushed the last chapter outside the old range.
Choose **Selection & order → Open selection**. The [comparison](manuscript-selection-file.ts)
uses the current Book and reviewed placements. It never fetches file identifiers. Check the current
words against your intentions even if nothing looks changed. Anyone can edit a file.

- A matching occurrence must still use the same document and language. An old number or title
  cannot select a replacement. New chapters stay out. Missing or blocked rows cannot be checked.
- Inspect old numbers and headings beside the current ones. A changed version or digest starts
  unchecked. Read the new text and check it explicitly to include it. Review a changed opening too.
  **Use selection** replaces your checks with just the indicated matches. **Cancel** keeps your choices.
- **Move to…** takes an output position across all pages. Moving a chapter, or restoring a sequence
  that differs from the current outline order, drops part headings and keeps the chapter numbers.
  Additional checks append. **Use outline order** restores the current hierarchy. Selecting or clearing
  all starts over. **Change selection** returns to the previews. Check the final words and order.

The [file comparison](../../../../docs/research/product-visits/outlineproof.md) accepts a single UTF-8
JSON file up to 4 MiB and 8,192 unique chapters. It rejects duplicate positions or occurrences.
Indexing the prepared scope and comparing a file take linear work and memory in rows and file size.
The list shows six chapters per page. Each move walks at most the selected sequence. Saving and
applying verify the current Book and both heads again. These actions never edit the Book.

### Read an EPUB proof

Select at least one chapter and choose **EPUB proof**. Give this copy a title. The title goes
in the ebook metadata and a shortened, filename-safe form goes in the download name. The
optional byline appears before the opening text. Expand entries in **Table of contents** to
read the words in order. **Change selection** preserves the title and checks during this review.

**Download EPUB** requests an offline reading copy. Open it in an EPUB 3 reader and check the
numbered chapters before sending it privately. Empty parts disappear. The copy uses the same
plain words and media markers as the text export. Check for private notes typed into the prose.
Each section keeps its licence in the package metadata. The file gets a new random identifier.
It carries no Studio version notes, source snapshots, account details or review discussions.
A recipient can keep the file even if the author changes the Book.

[Reader downloads](../books/reader/reading.md#epub-delivery) need a release offer.
[Import](works.md#book-manuscript-import) proposes new draft chapters. This local proof
does neither. [Comparing ebook compilation](../../../../docs/research/product-visits/proofbook.md)

### Print a paper proof

Choose **Paper proof** from the checked chapters. The section picker moves through the opening,
chapters and source notes. It changes only what you are reading. **Print proof** checks the Book
again and sends the entire reviewed selection to the browser’s print dialog. Choose a private
printer or save a local PDF where supported. Studio cannot confirm the destination or undo a print.
**Change selection** keeps your checks and resets the layout. Close to discard the review.

The [proof](manuscript-proof.tsx) sets the same plain text in a 12 pt serif face on A5 with
20 mm margins. **Larger type** requests 14 pt. Each chapter starts on a new page with any
preceding part titles. The screen adapts to your width. Use print preview to check page numbers,
line breaks and facing pages. Disable browser headers and footers to keep the address off the page.
Fonts, paper, margins, scale, counters and blank pages depend on the browser and print driver.

For a left-bound book starting on the right, a chapter starting on page four needs one blank
before it to open on the right. Cancel printing, choose that chapter, check **Blank page before
chapter** and preview again. Count from the first physical page, including blanks. Check again
after changing type or print settings. A [local page check](../../../../examples/opportunities/writing.md#inspect-page-placement)
can count extracted PDF pages and flag a unique heading on an even page. Check the
actual proof for missing text or a previous blank. [Worked comparison](../../../../docs/research/product-visits/pageproof.md)

### Export cost and authority

The [export job](manuscript-export-job.ts) checks the original Book and viewer on entry, on continuation,
before presenting the review and again before download or print. It walks pinned outline pages in preorder, including
unavailable positions. Chapter 21 can require another page. A range ending at chapter 521 walks through that
chapter even if the selection starts at 517. It reads the manuscript bodies within the initial scope and the exact saved
opening. Unchecking a chapter later cannot undo that read. An alternate language can require one extra lookup per placement. The
[version reader](hosted-draft-point-version.ts) verifies the owner’s pinned document and digest without a
Post reader.

One read runs at a time with a 20-second deadline. After 200 outline pages or chapter steps combined, the
author continues from the same in-memory cursor or body. Work scales with the pages through the selection,
selected placements and their text. The [file writer](manuscript-export-text.ts) stops above 32 MiB or
8,192 initial outline entries including parts. Choose a smaller range to continue. No partial file is offered.
Each chapter’s projected words are counted once. Changing inclusion walks the bounded rows in memory.
Shortest-first sorts the matching rows without changing the source order. File creation walks the selected
text once per preview and the preview mounts up to 6,000 UTF-16 units at a time. The same Blob goes
to download after the owner check.

An [EPUB proof](manuscript-epub.ts) starts with a reviewed text file of at most 4 MiB.
A single [worker](manuscript-epub.worker.ts) builds paragraphs and nested contents from
the selected text, with at most 50,000 lines across sections. The
[packager](../../../../packages/document/src/epub-publication.ts) limits the uncompressed
archive to 4 MiB including markup and ZIP overhead. Both time and space scale with selected
text and entries. Closing cancels the worker. A timeout after 30 seconds or a failed final
owner check delivers nothing. Choose fewer chapters or use the text export for larger books.

Paper uses the same immutable review and checked positions. It shows one section at a time and
mounts the full print document only on an authorized print request. The browser must lay out
all pages together. A proof stops above 512 selected rows including opening and parts, 2 MiB of
compiled text or 24,000 line break characters including the source notes. A small file of short
lines can still produce many pages. Narrow the range or use the text file. No separate manuscript
read, server selection, publishing grant or print service is involved.

[Mounted examples](../stories/content/studio/studio-manuscript-export.stories.tsx) cover a private Book,
a missing pin, interruption, 521 chapters, a multi-page proof and an order change before delivery.

## Chapter backup

Choose **File** → **Chapter backup**, then **Download backup**.
This private JSON file contains the current chapter title and structured prose,
including concealed writing. The file is unencrypted. Store it somewhere private
that will survive losing this device. Check the browser's downloads. This is a
[manual handoff](../../../../docs/research/product-visits/chapterrescue.md)
of one working copy. [Automatic recovery in the same tab](manuscript-workspace.md#recovery-and-private-access)
can protect recent text between visits to this editor. A file can travel to a different device.

Sign in again as the same author. Open the same Book, chapter placement and
language, or return to the same draft through **Chapter drafts** if that was
where you made the backup. A chapter without a first save can resume only in
a blank new chapter of the same Book. **Review backup** compares the title
and visible text with the open editor and shows the formatted file separately.
A different saved base is read-only. A different target cannot open the preview.

**Restore in editor** rechecks the current Book, any observed placement's outline
revision and the saved chapter head. A changed visit, local edit or dismissed
review expires the decision. A successful restore stages both fields in one
working edit, keeping the licence, Subjects and existing save validator. Undo
here before editing further to return to the exact pre-restore working copy.
The editor's previous typing history is reset. Saving, pinning a version and
publishing remain separate decisions.

The [chapter file](chapter-checkpoint.ts) carries a format tag, time, title,
canonical body string, target and saved-base fingerprints and a checksum.
Fingerprints compare local inputs and detect mistakes. They do not authenticate
a file. No read address, credentials or author profile come from the file.
The target covers the author, catalogue, document, occurrence, language and
translation role. The base also binds the saved revision and its canonical digest.
Only the current editor supplies read and save addresses.

One UTF-8 JSON file, including the envelope, may occupy at most 1 MiB. Use
[portable writing](../threads/portable-writing.ts) for both directions. Require
a canonical lossless round trip through the structured prose subset used for
chapter paste, at most 20,000 nodes and the portable depth and expanded size
bounds. Links, mentions, media and embedded components stop the download.
Existing snapshot failure, conflict and uncertain-save controls remain available.
Choosing a file never uploads it or resolves its references.

## Review a returned chapter

[Chapter review copies](manuscript-review-file.ts) use the author’s saved chapter in the Web
editor. A compiled manuscript can omit a same-named chapter and project an older outline pin.
Even one matching heading cannot identify the current draft. The chapter file carries a
fingerprint of catalogue, document, revision, canonical digest and the selected description
positions and block IDs in chapter order. The header omits raw IDs. Require an exact
match before comparing lines. A trailing space, another revision or a different selection
can all cause a mismatch. Never infer the returned version or reviewer. The copyable
revision identifies the open saved draft. Render untrusted text literally. Neither the file
nor its name supplies an address or permission.

Each UTF-8 file up to 1 MiB contains the header, title and one numbered line per saved
top-level block. Plain chapters keep the original format. A mixed chapter adds a line of
instructions and protects each bold, italic, underlined or struck text run with numbered
⟦…⟧ delimiters. A paragraph with other marks, non-text children, reserved delimiters,
unsafe line content or ambiguous run boundaries becomes one ⟦—⟧ placeholder. Other
blocks use the same placeholder by default. Mixed runs must fit 32 runs and 8,192 UTF-16
units per paragraph. A copy needs at least one editable paragraph.

The existing pass over at most 20,000 top-level blocks collects eligible image descriptions.
Show the author four choices per page in chapter order. Grouping by media ID would lose
the second description when the drawing repeats. A selected
line carries the protected ⟦ALT⟧ marker and the exact saved alt text. Omit concealed,
marked, missing and decorative descriptions. Accept only nonblank single lines up to
8,192 UTF-16 units without reserved delimiters, unsafe characters or recognizable image
references. Never substitute a title, source or file name. No media lookup runs.
Rebuild the expected lines from the author’s local choices on comparison. Neither
the return file nor a previous visit can select a description. Cancel clears all choices.

Require the original sequence, exact protected spans and nonempty replacements in existing
plain text runs. Check grapheme boundaries before and after. Reject a damaged return as a
whole. The saved block IDs locate the live paragraphs. Local changes prevent adoption of
those blocks. An image must also occupy its saved position with the same ID and all
the same attributes. Patch only selected plain runs or that occurrence’s alt text.
Preserve marks, other attributes, order, working title, metadata and unrelated content.

[Review](manuscript-return-view.tsx) shows one changed line per page. The comparison and
the optional [surrounding text](../../../../docs/research/product-visits/reviewmarks.md#which-of-two-identical-corrections)
use the same saved source. Read the current numbered line and at most one on either side
from the existing review projection on demand. Leave withheld lines in place. Changing
page keeps the disclosure open and resets the scroll position around the new line.
Showing the context needs no request or additional walk of the chapter. Comparison and
replacement scan the bounded file and chapter linearly. The resulting snapshot must fit in
2 MiB. Download and application each recheck the current author’s exact head with one read.
Changing the editor snapshot, dismissal or loss of the visit retires the comparison.
Applying sets only the working body. Like a whole-body paste it starts a new editor undo
history. One immediate undo restores the previous working state before further edits.
**Save draft** still checks the expected revision and uses normal conflict recovery.

### Organize feedback from retained copies

The [local command](../../../../examples/opportunities/writing.md#compare-reader-returns)
compares each return with its own retained original, then uses the current download
only to [suggest locations](manuscript-review-text.ts). Numbered lines identify
occurrences within an unchanged copy. Across fingerprints, index the wording in
each handout once. A second occurrence on either side makes the location ambiguous,
even if only one matching paragraph remains today. A changed title, empty source or
protected line gets no candidate. Keep the same chapter and selected descriptions
under author control. The TXT provides no stable block ID or proof of authorship.
Each of up to 16 returns takes a linear pass over bounded files. Only the requested
200 suggestions enter the output table. The author still reviews and edits in Studio.

## Confirmed erasure

The [erasure command](manuscript-erase-action.ts) sends the reviewed document head as a quoted `If-Match`
and uses the caller’s original idempotency key. A chapter targets only that document. Targeting the opening
uses the catalogue ID as the document ID and covers the entire Book, including unplaced drafts. Editing,
withdrawing and publishing never send this command.

A stale head requires another review. Only a valid `securityRevision` acknowledges the command. A lost
response or malformed receipt leaves delivery uncertain. Retry only the same confirmed intent under the same
author session. The transport performs no automatic retry or document readback. A committed
[erasure](../../../../services/kernel/src/content/manuscript-protection.md#erasure-and-recovery) closes disclosure
immediately, including version history.

[Request and response shapes](manuscript-contract.ts) · [Session cases](manuscript-actions.test.ts) ·
[Transport and recovery cases](manuscript-native.test.ts)
