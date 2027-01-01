# Keep personal records, labels and visibility separate

[Library](README.md)

A state, a label and a [copy](copies.md) describe different facts about the same
Subject. Compare the owner with another reader at every change in visibility.
For recovery from an external list use [personal import](personal-list-import/review-and-retry.md).

## Record visibility

`/library/records` binds a kind, audience and optional state filter. An account address always selects the
profile view. The owner can change one record or visit the same kind under All, Public or Private. Use the
[audience rules](../../../../docs/capabilities/library/visibility.md#public-and-private-records) for what each
action shares. The reader observation scopes private data and drafts. `RecordDefaultsProvider` loads starting
choices on demand for a matching account. Failed or absent defaults fall back to private.

On a public Records page other than Ratings, resolve the profile link once per query, independently of
the number of records. Make one anonymous account lookup by ID and at most one more by the returned
canonical handle. Only a single active, unmoved match for the same ID and exact handle can confirm that
Collections is public. Omit the link while fetching or when that confirmation is missing. Neither lookup
uses cached data or follows redirects. For a saved public follow, the
[visibility panel](following-reading/README.md#choosing-who-can-see-a-follow) uses the same reads after
verifying the owner and distinguishes a disabled switch from an unavailable profile.

**Save** always starts private. The owner can change an individual record’s audience in Favorites
or Record visibility. Removing a bookmark leaves curated entries intact.
Removing a bookmark without a note from its source takes one tap. If a private note exists,
review it before moving both to [Trash](../../../../docs/capabilities/accounts/deletion.md).
Restoring a link keeps the original private note and resets sharing to private. A confirmation in [Favorites](../../../../services/kernel/src/content/private-favorites.md#returning-to-saved-content)
applies only to the displayed note. A change on another device requires a fresh review.
**Add to collection** lists the reader’s editable curated collections with their current audiences.
Confirming adds a new occurrence with the reviewed visibility. Retry an uncertain result with the same key.
The picker appends near the end of its scroll area. Later results keep the selected row and its reviewed
audience. Restarting after a visibility change discards that selection.

Favorites continues automatically as the reader approaches the end. Filters apply to loaded entries and
remain local to the reader. Selections survive an append. Changing the filter, sorting or refreshing clears
them. A return from a source rebuilds the previous depth from fresh cursors before focusing the saved row.
An active note draft pauses automatic reads until the editor closes.

**New collection** uses the first settled suggestion. A reader can choose a visibility before the default
loads. An untouched suggestion alone never triggers a departure warning. Unlisted stays available as
an explicit choice. The Collection editor reads its actual visibility. Private copies and saved rules
always start private.

### Revisiting older records

Tracked entries and Everything follow Subject ID order. Following and Favorites show newest saves
first. Read one native window at a time. If a window supplies no rows, follow its continuation
until a row appears, the list ends or four reads finish. Keep the last address for retry and Back.
An unavailable source with an owner record still counts as a row. Offer the next group only when
the server supplies another address. Number the groups reached in this visit and
allow jumps back and forward between them. These numbers describe the visit. They give neither a
total nor a stable offset in a changing list. Changing kind, audience, state, profile or reader starts
a new visit. If a visibility change moves a record out of a filter, keep that filter, offer the new
audience and forget subsequent positions. An unconfirmed entry change rechecks the same page.
A matching state cannot confirm delivery. Retry only the same request for the same incarnation, or
dismiss the retry to continue from the current page.

Opening an owner record in this tab keeps the observed cursors, position and exact source or destination
in memory for the same live reader and history entry. Back must read that page again. Restore focus to
the same record and link or report its absence. Never select its neighbour or retain a withdrawn title.
Retry reads the requested position again. The first page is always reachable without a cursor. Keep
private positions out of addresses and persistent storage. The public profile has no owner controls,
save dates or private destinations.

## Return to a shared edition

On a public Edition overview the guest’s **Add to library** prompt sends the canonical localized
address with `?slot=save` to sign-in or account creation. The [same review](../../save-to-rezics.md)
reads the public Edition and the current account’s entry before offering a choice. Keep status,
audience, account and credentials out of the return link. Discard a draft on an identity change.

A missing entry permits a reviewed [exact Subject write](../../../../services/kernel/src/library/entry-retention.md#write-fences).
After an uncertain result, check the current account, Edition and entry again. An existing entry offers
**Open Library** and management. Shelf rows, action names and the record drawer use the same
edition description and current facts. When those clues coincide on a page, the short reference
distinguishes the records. Shared titles and ISBNs are never lookup keys.

## Manage one Subject’s status

On a work page, choose the shelf state directly, including playing and watching. Start with
**Add to library** or the saved state. When hosted chapters are available, lead this group with
**Read** or **Continue reading**. Opening the reader uses the current state and position without
changing the shelf. [Collections](subject-collection-journey.md#placement-on-subject-pages) has its own button.
After a confirmed quick save, keep the receipt for the current state and offer **Open Library** while the
shelf is admitted. Returning to Library reads its own list and counts. Keep the selected audience intact.

Place the progress link beside the selector. A saved work with list access offers **Progress records**.
Otherwise, offer **Start progress** when the reader can start tracking, including before a first save.
Keep the full accessible name when a narrow column only fits the history icon. Without a selector,
show the available links directly. Keep progress and copies in status management too.
Open the existing progress index for the exact Subject and pass the accepted return address in
navigation state. A completed shelf entry may have no sessions. In a resolved work index name that work,
keep new-session setup and optional filters folded initially and distinguish that empty work from an
empty filtered or later page. Opening records does not change a state, its audience or a Like.

The last item in a Subject’s status menu and the matching action on a Library row open
[`/{locale}/library/entries/{subjectId}`](../routes/library/entries.$subjectId.tsx). The independent private
page keeps the site navigation. Its heading names the activity for the Subject, such as reading or playing.
A validated Subject address in navigation state preserves the reader’s return. A shelf visit returns to
the same validated Library filters, ordering, display and cursor only for the same viewer, Subject and locale.
A direct visit links to the canonical work. Entry data and return addresses stay out of the query string.

The page reads the signed-in reader’s FULL Entry, identity and released status choices. A missing Entry permits
a first save after the Subject has been resolved. A failed or mismatched read permits no write. Show the cover,
title, saved status and available update time. Selecting a new status here creates a draft. **Save changes**
commits it against the displayed revision and incarnation. A changed account, Subject or access retires old
controls. An uncertain write can retry only its original request.

On a Book or Edition with an existing status, identify the exact Subject beside the status control.
Use the displayed date, original title or available edition details. Keep that identity through private
review and recovery. Retrying an unavailable private read fetches the details again. It does not submit
the status, annotations or a Collection addition. An unconfirmed addition keeps the original destination,
visibility and request. The receipt can locate the confirmed occurrence even after the chooser closes.

Use the shelf's State filter to change the list. The status on a row applies only to that work.
A confirmed private status offers immediate choices and a link to the full editor. Keep those actions
together in the same submenu when opening an item from the cover. A public or unknown
audience opens that editor for review before saving. When a successful change moves an entry out of a
filtered list, keep the filter, name the work and explain its new status. Keep a conflict or unanswered
write on the row for recovery. Selection review shows the audience beside each known status. Bulk
status changes preserve each audience.

[Status history](../../../../docs/capabilities/library/entry-state-history.md#web-receiving) and other actions belong here.
Removal requires confirmation for the displayed status. Offer Undo only for an admitted receipt. Progress,
copies and notes have their own controls and remain unchanged by status edits.

## Export one book’s reading status

On **Manage reading status** for a Book or edition, open **Export this book’s reading status** under
**Other actions**. Check the title and the
last saved state shown. **Check the file contents** reveals the exact JSON. **Download JSON** offers one
file named `rezics-reading-status.json`. **Share file** appears when the device accepts that type of
file. The reader chooses the destination. REZICS cannot retrieve copies from other apps.

[ReadingStatusTransfer](reading-status-transfer.tsx) uses the management page’s private Entry observation
and matching released label. A different Subject, a missing or ambiguous state, a pending or uncertain
Entry change, a retired reader or the external save review cannot start a handoff. Previewing the file
makes no request. Changing the received entry or leaving closes the preview. The normal public book link
and poster omit personal status.

The editable [file format and local reader](../../../../examples/connect/README.md) carry no app authority,
proof of reading, account identifier or link to a Connect subject. The complete Library export remains
the path for private notes, source information and history.

## Current Library after VNDB import

The import results acknowledgement and current Library are independent sections. A completed, partial or uncertain
import neither identifies a preview row nor proves that a source score or progress survived. The current section
reads one native FULL page of at most eight entries with the original prepared reader, opaque cursor and
`lastActivity desc` order. It never dispatches an import command, resolves an XML title to a Subject, hydrates a row,
or overlays imported values. Original native Entry/Subject associations and repeated rows keep their positions.
Released profile labels describe the current state; an unknown label uses the existing Other presentation.
Progress appears only when the native page supplies its active session. The same FULL page's counted own-vote
projection supplies each row's vote beside status and Progress: present units and revision, an explicit absence, or
unavailable, in occurrence order. Zero, absence and unavailable stay distinct in list, grid, table and inspection.
Import decisions and source scores never fill a missing projection, and the Work and full Library keep score controls.

Retain one replacement page and one previous address, retry the exact failed page, and open the full
Library at its first page with explicit recent-activity order and the preview's supported layout and grid size.

Next and Previous replace the current window rather than appending history. A pending or failed continuation keeps
the independently read page visible and explicitly says that completion has not been established. Retry retains the
failed cursor and navigation intent; Refresh deliberately rereads the visible window; Restart reads the first page.
An expired cursor is explicit and never silently converted into a first-page success. Native denial, sign-out or
closure withdraws visible private results. A sparse page retains Next; an empty first page, empty final window and
unavailable read have separate presentation. No private Library cursor is placed in a public Work link, Auth return,
local storage or an import receipt.

List, grid and table share the same native page order. Presentation changes do not read or write anything. The
Open Library address uses `shelfHref` and explicitly carries layout, size and chronological order so saved defaults
cannot change the intent. Its first-page read belongs to the existing Library owner and keeps score fences intact.
Work links use the existing Subject visit return facility with only the localized import landmark. The production
Subject return action brings the visitor back there; browser Back returns from Library. A still-mounted current
visit can retain its page; a lost visit offers a new current read without reconstructing source or command authority.
Ready import results can leave for browsing without cancellation commands; uncertain intent retains the existing
departure protection. Any session, credential, browser observation, source, locale, admission or visit replacement
retires pending reads permanently, including A/B/A and equal successful observation replacements.

## Private label choices on a subject

The Subject hero has one **Collections** control. Its saved state identifies the work’s place on the shelf.
The locked **Labels · Wish list** row opens a private step inside that same panel. Keep label names and
removal actions out of the hero and the initial panel. Returning from this step brings the reader back
to the same row. Dismissing the panel returns focus to **Collections**. A pending change, exact retry
or Undo stays with this reader across dismissal. The script-free Subject document provides the same
label forms under a native disclosure.

Assignment access can stand alone. Show existing names as shelf links even without a status profile,
a collection list, label search or writes. Show **Manage labels** when the catalogue is available.
Search starts when the reader opens **Add a label**. Only opening **Wish list** resolves its purpose.
Creating a wish list and assigning this work to it are separate choices.

An existing picker choice opens the same member shelf as its label directory link, using the catalogue ID.
Proposed names have no shelf. Only a matching received label ID can lead to the existing removal review.
Keep returns focus to the initiating control. Confirmation still requires the current assignment ID, revision
and private read. Keep one inline Undo with the private receipt. Its label name identifies the change
when available and never selects a restore target. If the active control disappears, move focus to the
resulting label link, Undo or Retry. Keep the review and its consequences together in the private step.

Creation and assignment have separate outcomes. A lost assignment reply can leave a confirmed label
with an uncertain membership. Keep that distinction visible and offer only the original command for
retry. If the assignment is refused at capacity after creation, preserve the draft and refresh its choices
so the newly created label is discoverable. Do not offer to recreate it from stale results.

Subject label stories use the signed-in request fixture for server function methods and headers. Their
label chips and member shelves read the same assignments. Verify the ordinary journey with
DeliberateAssignmentAndRemoval, a lost reply with UncertainAssignment and a refused assignment with
CapacityRetainsDraft. UncertainRelationshipRemoval reopens a pending removal. AssignedLabelsOnly
and WishList show independent permissions and a separate decision to add a book.

## Label catalogue cursor windows

Labels retains at most eight admitted predecessor cursors plus the current coordinate in the existing
QueryClient visit, stages one exact target only after the sole draft Leave decision, and commits movement only after
the matching current private read is admitted.

The visit is scoped to the exact raw prefix, locale, source and current private reader admission. Alongside cursor
strings it may carry one deletion receipt in memory so Undo follows the current reader between pages.
Keep its name, ID, revision and retry key out of history and URLs. Each restored action needs the new
page's own admission. One native catalogue page of at most 100 rows remains visible, and each cursor stays within the
existing 4,096 JavaScript code-unit bound. A failed movement keeps its staged cursor for exact Retry without
truncating accepted history. First removes only the cursor while retaining the raw prefix, other search bytes and
hash. A direct later address has no inferred predecessor. Route state identifies the in-memory visit across
deliberate cursor remounts; reloads and unrelated reader retirement do not restore private coordinates. Sparse and
empty pages keep their supplied continuation and accepted predecessors. Native Label naming, shelf reading,
commands, recovery and lifecycle remain with the existing Commerce contract.

## Bounded private entry and own-score overlays

Library supplies current private entry and own-score overlays for admitted Search and Collection identities,
including deliberate own-score shelf ordering; Content owns rating facts. These are bounded native page
capabilities, with no per-row reads or public-cache personalization. Search retains its results; Web's separate
`/library/ratings` inventory retains each original Subject/question pair and its edit, Clear, readback and recovery
contract. Missing producers stay unavailable; presentation cannot invent values or action authority.

## Check a conflicting change

Use `captureEntryStateBasis` to preserve the Subject, revision and incarnation
against which the owner reviewed the change. On conflict compare received and
proposed labels. Keep an earlier editor’s permissions separate from the current
actor. See [entry recovery](archive-entry-recovery.md) for archive-origin changes.
