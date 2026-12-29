# Subject references and community boards

A writer can insert Subjects in ordinary prose or a table, build a tier list, rank favorites, classify people on
two axes or fill a grid of prompts. A published board belongs to its Post. It has the same discussion, revision,
visibility, moderation and reply rules. The writer's opinion supplies no public rating, encyclopedia fact,
discussion tag or Library state.

## Independent boards

`/rank` mounts the same `BoardFields`, `BoardLayout`, picker, preview batch, settings and 50-step
history as the Post workshop. Only the Post editor accepts uploads. The page accepts a bounded paste
of labels as a single edit. Its private alternate uses `PersonalRanking` with a placed copy. The
shared Post journey still starts blank, preserves the precise source and inserts only on Add to reply.

**Save in this browser** is an explicit device-wide choice. `rank-storage.ts` reads at most 17 rows
to enforce a 16-board limit. It compares versions within the same IndexedDB transaction as an update
or removal. The picker reads only on request. Opening one board fetches current previews in a new reader
scope. Export writes the native extension envelope. The file reader accepts at most 1 MiB, checks the
definition and version, validates the board and strips attachment references. Blank templates are
already reset when exported. A full file preserves notes, labels, occurrence keys and order.

### My boards

Only standalone Rank provides the signed-in library. The Post picker and reviewed SDK export
still use the browser store. A browser board needs an explicit **Save to My boards** after
opening it. This writes a new ID in a separate database for the verified account. The original
has no owner and stays accessible to other users of the browser. Each library has its own 16
slots. **My boards** syncs by default. Neither signing in nor resuming sync reads the
shared database. An empty account list points to **This browser** for earlier boards.

The `rank-boards` adapter reads only that account’s saved boards. Each ID carries the save time
and validated board including ordinary notes and placements. Local version, owner, previews,
upload references, Challenge sessions, passes and reasons stay out. Preview access is checked
again on open. Account changes retire the authoring workspace. Every committed account edit or
removal signals sync for its original owner even if the view retires during the commit.
Incoming writes compare the expected payload under the same write lock,
issue a fresh local version and refresh the saved list. A changed open board retains its history
and offers a separate copy. A pending comparison rechecks the selected version in its own library.

[Chrome’s account choices](https://support.google.com/chrome/answer/165139?hl=en) separate
sign-in from choosing the data to keep. [Chromium’s bookmark uploader](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/sync_bookmarks/bookmark_local_data_batch_uploader.cc)
supports migration by selected ID. Rank takes one inspected board at a time because the browser
store can belong to several people. Both local and incoming changes rely on
[IndexedDB transaction scheduling](https://www.w3.org/TR/IndexedDB-3/#transaction-scheduling)
to serialize overlapping writes across tabs. To review, save a guest board in `pages-rank--blank`,
then open `pages-rank--account-boards` in the same browser and choose which board to keep.

### Discussion handoff

Signed-in handoff uses the template editor’s tab-local, reader-retired invitation mechanism. A 45-second
handoff carries a board in memory to the ordinary global discussion creation route. A dedicated
Rank site admits only that exact composer path from Discussions. The worker, client router and both
sign-in checks use the same membership rule. Other places still open on Main. The `#rank` fragment
contains no board data. If a history blocker refuses the move, the review remains editable and a
retry creates a fresh offer. Returning to Rank before the editor admits the handoff and before the timer
expires recovers the unsaved work in the same signed-in session. With no invitation, including after
guest sign-in, it opens the picker without reading device boards. Only the admitted editor can
accept Apply. Publication stays a separate action.
See the [Rank guide](../../../../../docs/products/community/boards.md) and `pages-rank--` stories.

The [story shortlist](../../features/catalogue/subject-comparison/endings/README.md) offers a fresh
editable file for deliberately selected Subjects. [Unplaced entries](rank-export.ts) have fresh occurrence
keys. Rank reads their current previews. No guide answers, labels, placements or checklists travel with them.

### Editable board files

[Review board](rank-page.tsx) downloads the current board in memory, including unsaved edits.
The [shared writer](rank-file.ts) gives Web and selected SDK exports the same neutral filename,
`editable.rezics-board.json`. The title remains in the file. [Desktop](../../../../desktop/README.md#save-a-web-export)
accepts that exact JSON producer. A requested download proves neither delivery nor cancellation.
Keep the board open and editable. [Open board file](rank-files.tsx) checks the contents even if
the user renamed the file.

The [download action](model.ts) selects the name. Never infer the action from the title or
placements. Even a board called Challenge with every entry unplaced may have private notes.
Keep keys, positions, layout, styling and notes on an editable round trip. Strip Post upload
references. Image bytes, undo steps and a browser save's version stay outside the envelope.
For a blank template, reset placements and notes. Challenge and answer exports use their own
localized names and fresh keys. See the [file comparison](../../../../../docs/research/product-visits/boardreturn.md).

### Export a selected board

A trusted host can request one local board through the [Rank SDK](rank-export.ts).
The supplied reader works without a DOM, React, generated messages or browser storage.
Bind the review to the chosen source, profile, visit, recipient, board ID, version and format.
Expose just the bound operation to the assistant. The host owns consent and revocation.
Use a fresh version for every edit, including a change to one note. A saved row's version
cannot identify a later unsaved edit.

For a host with its own selected reader, use Bun from this directory with workspace dependencies
installed. Here `grant` is the host's existing approval and `visit` owns that one local board.

```ts
import { exportSelectedRank } from './rank-export.ts';

const result = await exportSelectedRank(
  { id: grant.id, version: grant.version, format: 'editable' },
  {
    isCurrent: (selection) => grant.permits(selection),
    readSelected: (id) => visit.readBoard(id),
  },
);
if (result.kind === 'ready') {
  const { name, type, content } = result.file;
  // content is the complete JSON string. Delivery needs its own authorized destination.
}
```

`isCurrent` must synchronously check the exact selection and live grant before and after the read.
`readSelected(id, current)` returns the current `{ id, version, board }` or `null`, directly or by
promise. A reader that waits before accessing the source should recheck `current()` then.
For an approved **This browser** row on the same browser origin use
`exportSavedRank(selection, isCurrent)`. It rechecks after opening IndexedDB and reads only
that key in a read-only transaction. Neither entry lists boards, reads an unsent composer,
looks up Subjects, writes a file or grants publication.

Only `ready` returns the reviewed selection and file. The version applies at the selected read.
Check the grant again before delivery. If another tab saved a new version before the read,
`changed` requires a new review even when the title matches. A missing
or revoked selection or failed read gives `unavailable`. Reestablish access before retrying.
For `invalid`, correct the selection, board or size. All refusals leave the source untouched.

The SDK uses the [shared writer](rank-file.ts) for a single `rezics.board` file (version 1)
within the 1 MiB import limit. It processes at most 200 entries in linear time. An untitled board uses its
layout kind as the SDK fallback and the localized layout name in Web. Reopen an `editable`
file in Rank to recover all keys in order, including repeated or unavailable Subjects,
unplaced items and notes. For `template`, expect the visible cell order followed by the
pool, all unplaced with notes cleared. Both formats strip Post uploads. The local version
stays in the receipt, separate from the file format version.

### Independent challenges

[Comparing two answers](../../../../../docs/research/product-visits/rankchallenge.md)
requires a fresh pool. In standalone Rank, Challenge accepts a ranking or tier board
with at least two entries. Both downloads use the existing board file and new occurrence
keys. Keep only candidate names, Subject IDs and tier labels from the source, plus
placements in an answer. Strip the original title, notes, formatting and unused layout
fields. Shuffle before showing the blank file. The sender reviews exactly that order.
Using tiers for ties on a numbered source changes only the blank file.

Guide each unplaced entry through at most eight binary choices or one tier choice.
Deferral lasts for this pass through the pool. [Deliberate passes and reasons](../../../../../docs/research/product-visits/rankreasons.md)
belong only to an independent answer. Key passes by occurrence, skip them on
resume and clear them on placement. Each step scans at most 200 entries.
Retain the last 50 steps until closing. Adoption is one edit to the order.

Only a reviewed answer adds an `answer` array beside the ordinary board payload.
Index at most one row by each fresh file key. A pass requires an unplaced entry.
A reason requires a placement or pass and one checked line of up to 160 UTF-16
units. Begin each review unchecked, even on reopening. Reject contradictory,
duplicate and unknown references. [Answer details](challenge-answer.ts) never
enter the board, Post, template, blank challenge, saved copy or version history.
On opening an answer, expose details inside Challenge on that exact board.
Show only reviewed reasons in comparisons. An edit requires fresh review.

For independent answers, match trimmed NFC labels and Subject IDs together. Block duplicate
identities on download and exclude ambiguous groups in imported files. Only the current
board requests previews. Show absences separately from unplaced candidates. Within
a tier, display order has no weight. Compare each pair placed on both sides once,
at most 19,900 pairs. Keep counts per entry and scan peers on demand. Search filters
the union of up to 400 occurrences without changing the totals. Nothing enters the
published comparison registry, a route, a draft or a saved board on file selection.

Open `pages-rank--challenge` and reverse a choice, skip, review and adopt. Undo on
the board. In `pages-rank--challenge-disagreements`, inspect Cove and Rowan in turn.
Check a missing item, an unplaced one and a tier tie. Reopen a partial answer and
finish it. Retry a malformed comparison file without replacing the local answer.

### Comparing versions

An [earlier editable file](../../../../../docs/research/product-visits/rankhistory.md)
retains occurrence keys even after edits. Require an explicit choice of comparison
mode. For versions, match the key **and** the independent answer identity. A changed
label or Subject counts as a different entry. Refuse a file with no shared occurrences.
The reader supplies the direction of time. The file cannot authenticate its origin.

The [comparison](challenge-comparison.tsx) shows absolute movement from the file
to the current answer on numbered lists and identical tier scales. Inserting one
book first can shift every rank without reversing a single pair. Filter movement,
pair disputes, one-sided membership and unplaced entries independently across
the union. Show ties on both sides when inspecting a choice. Reuse the pair pass
above. An edit rebuilds it once. Search and filter changes take linear work.

Only a current entry can move. Reuse [Find rank](rank-finder.tsx) or choose a
local tier. A correction invalidates an unfinished range but retains skipped
entries still in the pool. Undo restores the previous step. The selected key
survives reordering. Number repeated local entries in their opening order for
this visit only. Keep all corrections in the Challenge draft until adoption.
Read notes only from the current board for display. No other file supplies a
preview request, new item, note or style.

In `pages-rank--earlier-version`, find Linen under **Moved** and check its
disputes. Choose the large print copy of Hollow. Cancel an attempt, move it
to fifth, inspect the new pairs and undo. Compare an independent answer with
the same names and confirm ambiguous entries remain excluded.

### Comparing saved copies

[Choosing a copy](../../../../../docs/research/product-visits/savedmatch.md) starts at
**Saved boards** in standalone Rank or **Compare saved copy** inside Challenge.
The title in the ordinary picker still opens a replacement. Compare starts with
the board on screen, including unsaved edits. The Challenge picker offers only
selection for comparison. Neither path writes a save or changes the editor's
save target. Both stay inside the same subject-bound workspace. Browser saves
remain device-wide.

Each library has its own 16-save limit. The short version reference
helps distinguish rows. On confirmation [read one key](rank-storage.ts) and require
the reviewed library, ID and full version. Ignore completion after dismissal, reselection
or workspace retirement. A missing, changed or unreadable save needs another
selection. Compare the reviewed snapshot in memory until the reader leaves it.
Updates after admission never silently rebase a correction.

Use the version rules above, including the two-entry minimum for the working
board and the 200-entry limit per side. The preview reads saved placements locally.
Only current entries supply notes and request previews. Reject other formats and
copies without a shared occurrence. In `pages-rank-snapshot--reading-list`, save two
copies, change one in another tab during review and check the refusal. Compare
again, correct the revised edition and undo. Confirm that cancelling retains the
working title and that adoption leaves both saves alone.

### Group comparison

[Club comparisons](../../../../../docs/research/product-visits/rankcircle.md) use the
current Challenge as the roster. Give duplicate entries distinct labels first.
The host's answer is optional. Read up to 16 files sequentially through the
same board validator. Refuse a batch beyond the remaining capacity before
reading. Report malformed files individually. Compare layout kind and the
sequence of occurrence keys, identities and levels to reject copies. Independent
downloads with fresh keys can agree exactly. This cannot establish authorship.

[Replace one file](rank-circle-files.tsx) only on an imported row. At capacity,
removing first would lose that row on a failed read. Validate one pending file
against every other signature, including unchecked files and the host. The target
may share its own keys and levels when a pass or shared reason changes.
[Review](rank-circle-review.tsx) the evidence for each of the host’s choices
(up to 200) using the same placements and reasons as the pair view. Confirming
updates the row in place with its number and inclusion intact. Cancellation,
a failed read or leaving Sources drops the pending file. See the
[chair’s steps](../../../../../docs/products/community/boards.md#replace-one-answer).

[Count pairs](rank-circle-model.ts) only between active choices uniquely
placed together in each checked answer. A repeated identity makes just that
choice ambiguous in that file. A pair is disputed if the observed relations
include more than one of higher, lower and tied. Equal strict counts with any
evidence leave it level. Without evidence it is unpaired. Withdrawals affect
both sides of every relevant pair. Show each included file's original ranks,
passes and reviewed reasons in the evidence. An ordinary unplaced item
supplies no evidence of a deliberate pass.
No file adds a Subject preview request. Only the current board supplies titles.

The third answer exceeds the two-board comparison. Repeated two-board reads
cannot maintain the selected set or account for a pair absent on the host.
Index at most 17 × 200 entries. Recompute up to 19,900 pairs across 17 answers
on a change. Store counts per choice and recover one row of peers on demand.
Search the complete roster. In **Differences only**, sort active choices by descending
number of disputed opponents, then by localized name. Peers for one choice stay in name
order. Filtering searches the existing summary, so hiding an opponent in search leaves
the count intact. Withdrawing one recomputes the counts. Selection and exclusions last only inside Challenge.
In the [panel example](../../../../../docs/research/opportunities/communities.md#find-the-talks-that-split-a-panel),
read the result as a meeting agenda. A score variance or a winner needs different evidence.
In `pages-rank--challenge-group` compare Cove with Rowan, uncheck the second
file and return to that pair. Compare Kestrel with Lark for a gap.

### Placing one entry

On a phone, putting the last of 200 entries first by stepping takes 199 edits. That outlasts
the 50-step history. **Find rank** in the standalone selection toolbar treats the remaining
ranked occurrences as an established order. A selected pool entry can join it. There must be
at least one ranked peer. Group moves, other layouts and Post workshops keep their existing tools.

The [Pub Meeple Ranking Engine](https://www.pubmeeple.com/ranking-engine) offered a comparison
estimate for a four-line list, then pairs, undo and keyboard selection. At phone width the two
choices stacked. Its Rank help describes signing in to save progress. [Sort Anything](https://github.com/hamproductions/sort-anything#features)
describes extending a ranked list. Its [insertion engine](https://github.com/hamproductions/sort-anything/blob/main/src/lib/engine.ts)
compares pending entries against the middle ranked group and permits ties. Here one existing
occurrence is the unit of work. This avoids a full sorting session, separate progress storage
and new tie semantics for a numbered board. A known destination can skip the comparisons.

Number the gaps around the remaining entries from 1. Each choice retains the gaps on one side
of the middle peer, including the gap immediately beside it. At most 200 gaps take at most
eight choices. Only these ranges need local undo. Both exact and guided placement preview the
neighbours before one call to `placeItems` with the selected key and next anchor, or append
after the last peer. Each render and commit scans at most one bounded board in linear time.
Use the mounted previews and the existing save and export contracts. A cancelled choice or
an unchanged position leaves history and the saved version intact.

## Writing

In a quick reply, open **Aa** and choose **Full editor** to see the insertion tools. Typed shortcuts
and pasted Subject links also work directly in quick reply.

Open **Templates** or type `/template` to choose a [creation template](../../../../../docs/capabilities/creation/creation-templates.md).
Review the exact version and fill its fields before inserting. The editor adds a local copy at the selection.
A source link is selected by default for public releases. Including one for a restricted template reveals its
title and address to Post readers. A later version can be previewed and inserted separately. Existing writing
is never updated in the background.

**Save this post as a template** captures the current body. **Save board as template** starts from only that
board. Review the copy and add fields in a separate editor before saving a private draft. Closing the template
editor returns to the Post. The portable blank board below remains available independently.

In a new Post on a phone, expand Subjects and more beside the image control to find the Subject, board, map, Atlas and Video tools. Keyboard shortcuts also work while the group is closed.

In a Blocks Post or reply, use Subject, type `[[` or `/subject`, or paste a plain REZICS Subject address.
Choosing a search result inserts it immediately. Account mentions retain `@`. Text beside an occurrence gives
a text link, a paragraph with just the reference gives a detail card, and a table gives an inline thumbnail and name.
Moving or typing beside the reference can change automatic presentation. An explicit choice persists.

**Rankings and grids** opens the four starting layouts, saved boards and board or template files. A tier has a name and
color. Rankings count placed items in order. Matrices combine row and column labels. Grids let each cell ask its own
question. Default grids and matrices are three by three. Editing a label keeps placements. Moving a row or column
moves its entries, and deleting one returns its contents to the pool. Unplaced candidates remain visible to readers.

### Cite a video

In your own Post or reply, choose **Video** or type `/video`. Search for a video, film or episode
by title or paste its REZICS address. **Add a missing video to the catalogue** opens creation in
a separate tab. Return and select the new record. Leave the current selection in place for the
work as a whole. To cite a particular edit, [choose a cut and range](../../../../../docs/products/knowledge/cite.md#cite-a-video-passage).
Add your own caption and optionally hide the video and caption together. Insert the block.
Use **Edit video citation** to change the range, caption or spoiler setting, or remove it.

In a published reading, reveal the spoiler if needed, then choose **Open video**. The work
and its playback options are checked for this reader. **Back to citation** returns to the
button in the text. For a missing cut the timing and your caption remain readable. A hidden
work supplies no title or destination. Draft previews without linked reading show the caption
and time after disclosure.

On a video’s Global page, **Posts citing this video** lists each visible occurrence separately.
**Next page** can continue past a page with no visible matches. Open a row to load the discussion
under current access. A matching revision focuses the exact visible button. A changed revision
or concealed block leaves the reader at the Post. Following a link never reveals a spoiler.

Current discussion Posts and full live reviews supply the thread, Post, revision and block IDs
to the player. The host and the work must both remain available. An exact historical reading
or a translation cites the work independently. The player receives only the selected reference
and host IDs. It does not receive the Post body or caption.

### Choosing entries for a board

Add directly to a cell, search for several Subjects, paste links, choose a work to list
characters or preview a Collection as a signed-in reader. A text entry or uploaded image
can stand alone. Duplicating an entry creates an independently editable occurrence.

Keep [ordinary search](picker.tsx) keyed by Subject. In the [import review](picker-review.tsx),
use the source page and position for each appearance. Offer the whole selection initially only
when one complete page fits. A board with 198 items can still choose two late entries.
Keep selections in source order across the [visited pages](../../search/visited-pages.ts).
Selecting a second copy gives it another board key. Only the selected Subject IDs cross
into the [workshop](workshop.tsx) as one undoable edit. Leave notes, ratings, progress and
source membership keys behind.

The [source reader](picker-source.ts) requests one Collection or character page per move.
Split the bounded link input into preview windows. Retain the current page, up to eight prior
cursor addresses and the choices with their page evidence, capped by the 200-item board.
Before adding, read each selected remote page once in sequence and compare the disclosed
member order and the revision when supplied. A dynamic row need not have a membership ID.
Reject a restarted cursor, wrong reader, changed entry or unavailable source. Resolve selected
previews again in batches of 32 with at most two concurrent requests. Closing cancels pending
work. Changing readers clears the picker. See [the repeated entry example](../../../../../docs/research/product-visits/boardselect.md).

Drag onto an item or a cell. On touch or keyboard, select entries and choose a destination or step the selection
earlier or later. The workshop keeps a bounded undo history. Apply commits one editor operation. Exiting a modified
board offers to keep editing. A changed editor, failed upload or invalid snapshot cannot replace the previous draft.

## Appearance and disclosure

The [shared preview defaults](../../../../../packages/ui/docs/covers.md#cover) select the image. Tier and matrix
entries start with images, grid entries with captions, and rankings with horizontal rows. Board settings apply to
future entries too. A selection changes only the chosen fields on each item. A single item can have a different
name, note, artwork choice, focus, magnification, frame or upload. Resetting its appearance restores inheritance.
A custom name never alters the linked identity. Reader links expose the actual current title.

A board carries no prefetched Subject names, source URLs, byte permissions or artwork summaries. Mounted references
share a reader-scoped batch. Only a disclosed branch may request an identity. The current authorized selection and
native media lifecycle still govern each image. A missing Subject gets an unavailable label and no destination.
Each placement asks for its own role and frame. A missing role can use an admitted cover. If the picture
is absent, retain the name. An explicit choice stores only the current `style.artworkStatement` UUID. Two
crops of one file remain independently selectable. Choosing that thumbnail again removes the pin. A
withdrawn statement falls back to automatic selection within the role. The frame control changes only the
placement, preserving its pin until removal. PNG export keeps the displayed crop inside its placement. A transport failure allows a new lookup. Local files use the ordinary Post upload, ownership, limit and retry
paths. Only exact delivered and declared attachments can render in the published Post or an immutable revision.
The editor releases temporary object URLs at the end of its visit.

## Participating

[TierMaker](https://tiermaker.com/how-to/) illustrates how a common pool supports multiple answers, remixes and
image sharing. [Template creation](https://tiermaker.com/create/new/) also separates creating a personal result
from publishing a template in a directory. REZICS starts with the discussion itself as the place to find and reuse
a board. There is no automatic listing outside the discussion.

- A guest can read the board directly. Choosing **Rank my own** or **Edit a copy** offers sign-in where
  replies are available. The return uses the existing Post locator plus the chosen action, revision and block
  ID. The locator finds the current page even after a rename or move. Arrival only focuses the disclosed
  occurrence. A changed Post offers a read-only link to the original revision. A hidden or missing board
  never selects a substitute or reveals a spoiler.
- **Rank my own** starts an unsent working copy with every candidate unplaced. It keeps labels, identities,
  artwork choices and layout, clears notes and removes Post uploads. Move the same candidates and undo up to
  50 steps. **Compare with original** uses the same matching and filtering as published boards, limited to
  the two local boards of up to 200 items each. The draft never registers as a published comparison choice.
  **Keep ranking** returns to placement. Discarding the working copy leaves the reply untouched.
- **Add to reply** appends an independent board and **View original board** citation to the live reply draft.
  The citation identifies the block within the exact revision. If the revision is withdrawn, its discussion ID
  still offers a link back through the ordinary Post locator. A successful exact read uses the current discussion.
  **Edit a copy** appends directly and retains the original order, placements and notes. Both preserve
  existing writing and any other reply parent.
  A refused insertion keeps the working copy available for retry while the source is disclosed.
  Ordinary reply recovery starts after insertion. Only sending the reply publishes it.
- A downloadable blank JSON template can start a different Post. Import validates it again, strips uploads and
  opens it in Rank or the workshop. Unavailable user uploads cannot travel as attachment capabilities. A PNG is a visual
  export of the currently displayed layout, with visible credits and bounded pages for long boards.
- Compare is offered for compatible disclosed boards mounted on the same thread page. An exact multiset of
  Subject identities and text candidates distinguishes repeats and named forms. Each side keeps its own labels.
  Numeric movement applies to comparable tier scales or ordered rankings. Closing a disclosure or leaving a page
  removes that version from consideration. No platform-wide vote or ranking is inferred from a partial page.

## Acceptance

Begin at `/rank` as a guest. Try pasting multiple labels, adding a Subject and moving the last of 200
items by keyboard. Try **Find rank** from the last row and from **Unplaced** with a duplicate
title in `pages-rank--find-rank`. Check the note and neighbours, cancel, then apply and undo.
On a phone, tap a candidate, move it earlier and undo. In the comparison, filter
changes and adopt one trial. Download the result, explicitly save a local copy and open it again.
Check the sign-in return offers a picker. With a signed-in handoff, inspect the board before Apply
and confirm that insertion keeps the discussion unpublished.

With 198 entries, preview a signed-in Collection with two pages. Choose a repeated
Subject from the later page, then an earlier entry. Confirm **Review** shows both
page numbers in source order. Add once and undo once. Change a membership
before confirming another selection and check the unchanged board. Try three
pasted links A, B, A with room for all three and uncheck only the last A.

Start as a guest on the second of two same-titled boards in a later reply. Cancel sign-in, return signed in,
compare before writing, then add to an existing reply aimed at another Post. Check focus and the exact source
link after a title change, a new revision and withdrawal. Repeat from an opening Post on phone and desktop.

Exercise a mixed character and game board on phone and desktop. Change the group frame, duplicate a character,
override one crop and rank both forms. Reopen the Post, compare a reader's reranking with the original, filter
differences, and follow the source citation. Check a hidden Subject, a failed batch, a removed attachment and a
reader change. Verify the empty template, accessible placement without dragging, exported image, text-only
fallback, ordinary table insertion, draft recovery, undo and unchanged original.
