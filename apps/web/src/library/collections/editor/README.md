# Arrange and publish Collection members

[Library](../../README.md)

Start with [reading the Collection](../README.md). Confirm which occurrences,
order and notes a change affects before submitting. A read can show the current
selection without acknowledging a pending publication command.

## My Collections cursor windows

The header searches titles in the private owner directory. Submitting or clearing starts at the first
window in the selected layout. The owner-only `collection.list` title selector matches literal prefixes
after NFKC normalization and lowercasing. Logical built-ins come first in discovery order. Web uses their
localized display titles and fills the remaining slots automatically from bounded continuations before
showing a page. A full logical page needs a following match before offering Next. Stored titles follow in
binary normalized title order (first 600 Unicode scalars, then Collection ID). Reject longer normalized
prefixes. Seek that range in the active owner index before preview hydration. Bind the criterion and order
to the opaque cursor. Without a title retain update order. Count only this page. Keep the criterion out of site
search, suggestions and recent searches.

The route loader takes one viewer step. If localized filtering leaves an unsettled window, show loading
and resume one native window per active query tick, without rereading pins. Keep only the accepted matches
(up to the layout limit) and the next opaque position in the current private viewer query. Retry a transient
failure from that position. Retire the work with the address or viewer lifetime. Read full logical windows
even with one slot left. If one overflows, replay just its prefix through the last accepted match for the
exact native cursor. After the first stored row, read only the remaining slots. Suppress the empty state
for saved-only results. An exhausted later address keeps First page and the criterion.

Compare the current directory page, Library destinations and available pins together by Collection ID.
For matching titles, show the distinguishing description or the shared short identifier when descriptions
tie or are missing. Repeat that clue and any directory visibility in pin management and its action menu,
even when only one namesake is pinned. A missing pin target stays unavailable. Preserve native order.
Labels never identify a write.

Keep the pin menu trigger mounted and focusable during readback. After moving a pin, keep focus
on its own actions. When the focused pin disappears, continue at its former position, the preceding
pin at the end or the Pinned Collections heading after the last removal. A reader who moved to
another control while waiting keeps that control.

In Library, row, preview heading and curated pin links carry the admitted My collections title, layout and cursor.
[My lists](../../../../../../docs/capabilities/library/collections.md#lists-in-web) reuses this directory with a narrower return.
Keep a title search and its cursor in the current viewer's tab. For an unfiltered page allow only the
same-locale My lists path, layout and cursor. Opening a new list binds its confirmed ID to this visit.
Wait for fresh directory rows before restoring focus. A deliberate visit to Library starts there without
Lists search fields.
Use this same-locale return for the directory link and after deletion. Preserve it through member
navigation and view changes. Omit it from saved search criteria, clipboard links and direct Subject
previews. Preview reads supply Subject IDs and positions, without occurrence IDs.

On same-tab return to the admitted viewer and address, focus the exact Collection link by ID. Reopen
the pin manager for its own links. Browser Back from a direct preview restores its Subject at the same
position within that Collection in the originating history entry. If a preview disappears, focus the
Collection. If that disappears, focus the heading. User movement during return cancels restoration.

My Collections keeps at most eight admitted predecessor cursor coordinates plus the current coordinate in
route-local visit state; only matching current-reader admissions commit movement, failed targets retry exactly, and
reset or replacement retires coordinates without retaining Collection bodies. The visit stores only cursor
coordinates, never private predicates, and commits Next, Previous or First only after the current private reader
admits the matching subject and address. A failed movement keeps the accepted coordinates and exact target for retry;
viewer, credential, browser observation, collection-list admission, locale, an unrelated address entry or route
disposal retires them. A fresh direct later
cursor has no predecessor. First explicitly reads without a cursor. Native `cursorReset` replaces the coordinates
with the first-page coordinate and keeps its notice; it never accepts the failed cursor as current.

These controls replace the current window and reuse the existing reads: rows use `LIBRARY_PAGE_LIMIT` (100), previews
use `COLLECTION_PREVIEW_PAGE_LIMIT` (20), preview size 3 and the native raw-key budget of 100. The existing bounded
first navigation page remains when the reader needs it. Pins remain an independent result capped at 100. Cursor
history adds no list, preview, navigation or pins request. Layout changes preserve the current cursor and the existing
preview budget. The current `/library/collections` response does not yet publish native saved-query capability
evidence; Web consumes an optional explicit `savedQueryCapability` value and never infers support from rows.

## Collection authoring workbench

**Features and appearance** offers the ordered capabilities from Definitions in both creation
and editing. Save the selected set on the Collection. Omit an unchanged set from an update and
send an empty array to clear it. Include feature changes in navigation guards, previews, review
and conflict recovery. The private metadata history reads one bounded page and compares selected
revisions under the same curator and viewer. It can show changes to the feature set alongside
the title, description, visibility, presentation type and cover.

Expose Edit beside Add items when the current reader can edit. Keep deletion in More actions. Show
the draft visibility beside Save, including the original audience when it changes. Each note stays beside
its own item. In Add items, review the title, media type and available year. Keep an unsent note
with its selected subject until that form closes, even across a switch between identical titles.
Use the existing departure prompt for unsent notes and unresolved additions. Staying keeps the note
and any original command. An accepted addition can navigate for readback without prompting again.
After a successful refresh, confirm the addition with the chosen title. Find the exact new item by the
returned occurrence ID, even across a retry of just the readback. Focus that item here or offer the
next page to check. Start unfiltered if necessary and never substitute an earlier copy.
The editor replaces its preview while open.

Item details admit editing only from a current occurrence with a native ID. Match that ID again on the
owner read and open its note beside the position control. Cancel and Back share the same dirty-draft
guard. Restore the original row on discard and the latest edited row on confirmed readback. A missing
occurrence never redirects focus to a different copy of the same work.

Before applying a page position, preview its predecessor in the resulting draft, including its new page
number, or show that the item will come first. Closing the position field leaves the draft untouched.
Only the separate collection start and end menu commands move immediately. Name that timing in each command.

The draft tracks the occurrence IDs the curator moved. The save plan places those rows in final order
after their new predecessors. Moving one work to the end of a page sends one member move. Rebuilding a
conflicted draft keeps only its remaining moves. The independent parent revision check still runs first.

Only an anonymous, unfiltered `publicMemberWindow` can supply Visitor view for Public or Unlisted collections.
Render that page as an ordered list with the shared reader. Keep viewer facts, private controls, counts and
draft data out of that list. Exact member links and public export retain their independent Public checks.
Leave owner commands mounted while hidden so a pending outcome survives the round trip.

Keep Preview in the editor header. Give Collection details and Visibility and history their own rows.
Notes open beneath the item title in its metadata column. Position and Applied subjects open in dialogs
for the selected occurrence.

Metadata can commit before an item
removal or note edit. When broadening access and editing members together, require the curator to save the
member changes first with the existing audience. Allow a wider audience only in a separate save against
the freshly read collection. A partial member save must never broaden access to an earlier note.

Put the ordered occurrence canvas before secondary metadata and presentation, keep one visible save area,
and pair publication candidates with an explicit review and confirmation; preserve the existing writers and lifetimes.
Only offer selection when the member can act on a selection. Show removal and transfer separately according
to their admission and retain pending review even if the corresponding command becomes unavailable.
The current page alone supplies selection and positions. Repeated resources keep separate occurrence IDs and notes.
Submitting a new position edits only the current draft, even with unsaved metadata or notes. Focus follows the
moved occurrence's position control. Leaving the page still requires review until the draft is saved or discarded.
Transfer tools are a labelled disclosure; the captured source/destination, revisions, exact anchor and every selected
occurrence stay visible in review. Cancel opens the tools before returning focus to the destination heading, even if
the tools were collapsed during review. Recovery keeps independent source and destination observations and immutable
retries. Members/Details links reach both workbench regions without paging through a long phone canvas.
Metadata, optional presentation and visibility/history remain in the same local draft. Creating a Collection
first
requires title and visibility. Its members are added through the existing owner journey. A saved query still
requires its own explicit publication review.

Jump within this page goes to a draft position, title or visible note without filtering or changing the order.
Keep the current draft position in the accessible name of each note field, including after a move.
Removing rows changes the draft. At Save, show each affected title, original page position and a preview of
the saved note when available. Keep those identities with individual Undo actions. A successful restore
focuses the exact occurrence if it returns on this page. Do not jump to another copy of the same Subject.
An interrupted Save focuses its results. Put the unresolved change and its retry before the confirmed
and unsent groups. A retry needs current admission for the exact operation. Keep the captured sender,
credential, key, revision and body, including the occurrence and anchor. A retry can be refused before
receipt lookup. That leaves the earlier outcome unknown, the remaining steps paused and the draft frozen.
The same rule applies to immediate moves to the start or end. A confirmed conflict allows a separate
current read and Review against latest before another Save.

[Shift dates](reading-shift.tsx) uses the current owner draft and note-edit admission.
Index the resulting days of at most 100 loaded positions, including the stationary
items. Review up to twelve selected changes at a time. Use UTC date
arithmetic on validated day strings. Replace the first date in each parsed header
in place so line endings, prompts, links and unrelated edits survive. Dismiss a
review when its member array or edit revision changes. Preview and apply issue
no requests. Each changed note adds at most one step to the existing save plan.
Note-only writes check the parent revision without advancing it. A concurrent
note-only edit need not produce a revision conflict.

The [Collection Editor stories](../../../stories/library/collections/collection-editor.stories.tsx) use local commands.
Try RefusedOrderRetry with entries 2 and 4 on the second page. Save the suggested swap, retry once to see
a refusal, then retry the same move to receive its original result and finish the remaining move.
Try CurateRepeats to move the second Snow Country after Kokoro. RepeatedItemReturn compares the result
with a separate anonymous read and returns to the same item.
Try Selection with long notes beside an unavailable work, SelectedRemoval to cancel or confirm,
RemovalAndUndo to restore one repeat, ExpiredUndo for refusal and StaleNote to review concurrent edits.

New Collection drafts reuse `useCollectionDraftNavigation`; meaningful title/description, explicit
visibility or a presentation choice requests Stay/Leave. Review disclosure and whitespace alone stay pristine.
Stay keeps fields and the original sender, credential, key and body, including across same-viewer CSRF rotation.
A definite native refusal permits correction; a lost response permits only the original exact retry. Creation's
Leave retires this caller and its recovery intent, with explicit guidance that a pending or uncertain command may
already have applied; it neither cancels nor recreates that command. Pending Collection edits keep their existing
Stay-only policy. Successful creation retires departure protection before opening the supplied Collection, and
retires any older requested destination. Viewer/admission retirement cancels a new caller's unresolved departure;
late acknowledgements cannot navigate a replacement caller. State is O(1), with no new native calls or persistence.

## Suggested list order

[Suggest order](../../../../../../docs/products/personal/collections.md#ask-your-assistant-to-arrange-entries)
uses the [editor selection](list-assistant.tsx) and the existing move plan. The editor holds the
exact occurrence, target and page for each number. A [personal request](../../../../../../packages/operations/src/agent-handoff-list.ts)
carries the list revision and 2–20 numbered titles. A complete permutation must explain
each placement and flag uncertainty. A repeated title can have a local note for comparison.
Never send those notes, a member ID, filter or cursor through the personal prompt.

Filter results identify canonical Subjects. They do not identify which occurrence to move.
Intersect the current filtered window with **one** native owner page at a time. Keep its
actual entries, including repeats, in list order. Reuse the previous and first page controls
even after a page with no matches. A later page's first row is its fixed boundary.
Recheck the current viewer, update and move grants, revision, filter, definitions release,
occurrences and window at entry and before adoption. A restart cannot replace an old cursor.

[Review](list-order-review.tsx) pins unchecked rows to their original slots. Only the remaining
slots receive the accepted permutation. Carry the original objects, including edited notes,
into the existing draft. An immediate undo restores the previous order and moved IDs.
Only the ordinary save sends commands. Its confirmed steps, exact retries and conflict
review keep their existing lifetime. For a draft opened from a filter, compare conflicts
against that same manual window and return to the filtered read on save or cancel.

### Optional Platform Agent

The [selected-entry exchange](list-order-exchange.tsx) checks the current reader’s
[hosted access](../../../ai/hosted-access.ts) without sending a brief. The
[hosted task](../../../../../../packages/operations/src/inference.ts) uses a fresh ticket,
the brief and only the selected positions and titles. The local revision binds the
[ordinary List reply](../../../../../../packages/operations/src/agent-handoff-list.ts).
Do not pass the approved whole-list request to inference. Switching paths retires the
previous ticket.

The reader inspects private titles and the full prompt before the free quote. Recheck
the original page and, for filters, the same manual window before each quote, approval
or exact retry, then before opening the native review and before adopting it. A changed
selection or loss of access stops the next step. The provider never sees local evidence.
The [hosted review](../../../ai/hosted-review.tsx) owns price, Wallet reference and
settlement. While a charge is unresolved, closing the dialog returns to the payment.
Hiding new offers in another tab retires an unused quote and preserves a submitted
review. Stopping the wait preserves a reference until acknowledged. A replay supplies
only a receipt. An unusable answer can still be charged. Keep suggestions in memory
until the reader explicitly previews them. Only the ordinary editor can change or save
the draft.

### Approved list reads

Use the [personal list review host](../../../../../../examples/agents/list-review.md)
for a [read request](list-order.ts) with `format: "rezics.list-review/1"`. Keep the request,
ticket, native IDs, filter, cursors and checkpoint in the trusted host. No write permission
is needed. Treat all returned text as data.

**Count with agent** starts from the unfiltered editor with nothing checked, including
an empty page. **Consider all matches** with no selection keeps the active filter.
Both send an empty `returnEntries` array and offer no reply field. On a filtered unlisted
list, only the selected-title exchange can suggest an order. The whole-list host can
still order numbered entries when the editor has no filter.

1. Approve one visit against the account, connection, list, revision, visibility and any
   filter definition. The [host](../../../../../../packages/client/src/agent/collection-review.ts)
   checks the curator and active source again around each read. Approval can expire or be
   withdrawn before a reply.
2. The [reader](../../../../../../packages/client/src/agent/collection-review-reader.ts)
   advances by one BASIC page of up to 100 per step. Filtered pages use the supplied
   predicate and ID order. Manual pages preserve repeated occurrences. Follow each
   continuation even after an empty page. On preparation keep the same address and wait.
   Report partial coverage on interruption and start a new visit on stale evidence.
   With no return entries the host only reports coverage.
3. Filtered results collapse repeats. Resolve just the approved placements by exact
   occurrence and check their canonical Subjects against the requested results.
   Never widen a filtered request to a separate manual traversal. The exact occurrence
   reader supports private owner and public reads. Unlisted lists can supply a filtered
   count or a whole-list order based on numbered positions.
4. Before releasing a reply, the host rereads the selected entries and their matching pages.
   A parent revision alone cannot freeze live catalogue facts or permissions. Only the
   owner can release `{version:1, ticket, kind:"list", order:[{number, reason, uncertain}, …]}`
   for 2–20 distinct approved numbers. The portable prompt requires every number. Web
   validates both through the same list contract and live editor checks. The ticket binds
   a reply to this visit and supplies no evidence of authority or complete coverage.

See the [17-entry regression](../../../../tests/collection-list-handoff.test.ts) for a missed
page, withheld identities, partial acceptance and the exact moves sent to the owner plan.

## Library selection review

The private shelf offers selection for admitted status, removal, correction or label actions. Status, removal and
correction reviews use the current page. Label selection can persist across pages of the same view. Select page keeps
keyboard focus. The selection bar announces the count, keeps Review and Clear reachable and places secondary
actions in its phone menu. Review pairs each title with its current status. Compare names across the entire
selection. For unavailable or repeated titles, show the first two available work facts bound to the current entry
and locale. Add a short reference only if those facts still do not distinguish the selected works.
Keep their supplied roles and date precision. Never fetch extra details or infer an edition or creator.
A numbered range lets readers inspect five works at a time inside the same surface. Changing the range never
narrows the targets or triggers another read. Review offers only status choices shared
by the selected profiles and explains when none are available. Review retains the selection and returns focus
to the visible launcher in the same bar, including after a change in viewport width. A changed row identity,
state, selection, session or route invalidates the review and suppresses focus restoration into a retired visit.

Status and removal reviews remain presentation adapters over their existing native preview, confirmation, retry,
recovery and Undo owners. A complete set of outcomes replaces the target list. When results can be read, the
completed review links to the original operation for its exact ID, deadlines and recovery actions. Results group
each supplied per-item outcome as applied, no effect, conflict, denied, cancelled, failed, pending or uncertain.
Use the same identity disclosure across all outcome groups. Show the requested status with the results.
After a confirmed change or conflict, read the current shelf once and retain its receipt. Mark a failed shelf
read separately and offer that read again. Uncertain results retain the existing exact-key retry. See
[operation recovery](../../bulk-operation-recovery.md#following-an-operation) for the evidence and read bounds.
Presentation does not resubmit, infer atomicity or call producers when a review or result is opened. Selection is
bounded by 100 loaded entries. It never enumerates matching rows or hydrates extra row details.

The shell's measured phone navigation clearance offsets the fixed selection bar. Its SSR fallback includes safe-area
inset once; the measured navigation height already includes that inset. Desktop and standalone modes use zero
clearance. See [the shell clearance contract](../../../shell/README.md#phone-navigation-clearance).

## Collection publication

**Publish the whole Collection** covers all eligible matches, including later pages. **Choose items**
reviews the current page. Before sending, switching modes or changing the revision or audience clears
confirmation. After dispatch, both views show the same attempt to publish the whole Collection,
including its original revision and audience. Switching views or reloading the source sends no publication request.

The attempt stays in memory for this owner and page address. Before dispatch, Web also tries to
retain the revision, visibility, Collection ID and request key in owner/Collection-scoped tab storage. Private
facts, matches and credentials stay out of storage. If recovery is unavailable, keep the page open. Leaving
the route, including navigation to another results page, can lose a memory-only attempt. A storage warning
says nothing about whether a request reached the server.

After a lost reply, **Retry the same publication** reuses the exact request. An accepted ID changes the
action to **Read publication status** through the owner-private endpoint. Returning never starts a command
automatically. Only native `complete` supplies the completed generation. A terminal result clears the saved
request when storage permits. The 25-second response deadline does not cancel native work. Web uses
`$publish.post` and `collectionPublications({ id }).get` and returns plain server-function values.
Return links keep the current locale. See the [interrupted publication study](../../../../../../docs/research/product-visits/publishhold.md).

### Selected publication

Saved population remains explicit: owner rules use Library facts; catalogue rules include matching Subjects
without curator facts. Current catalogue membership and properties change fresh private results B, while shared
last-complete A stays until explicit publication commits. Native catalogue binding is still required; a listing,
private fact insertion or successful save cannot substitute for it.

The page reviews at most 100 disclosed canonical subjects, preserves first canonical occurrence and explicitly
confirms even an empty set. The Kernel retains one complete nine-axis declaration for Source preparation/currentness,
positive and negative membership, complete original closure/disclosure, private leaves and native output, activation,
History/events, receipts, rollback and serialization across bounded attempts. Native compatibility translation is
explicit; an eight-axis receipt with zero engine work does not establish catalogue execution or receiving. Selected
IDs and `[]` never certify whole-query exhaustion. Publication preserves the saved expanded rule and accepted release.

The generated `collections({ collectionId }).$publishSelected.post` operation owns selected publication transport.
Session setup, server imports and response decoding stay inside safe result boundaries; the response is consumed into
the plain feature result. The current-page read has a 10-second response phase and a dispatched publication has a
separate 25-second response phase. A timeout only ends the visible wait. It does not cancel native work or prove
whether it committed. The retained intent keeps its original IDs, revision, credential, idempotency key and frozen
review; a deliberate retry sends that same operation. A late result may settle only its same live owner attempt.

Reload performs one bounded current-page read and never publishes. A receipt and its original review remain visible
independently of current-read recovery. Current selected output is rendered from its native page projection and a
previously observed complete output remains visible across read failure; a later current output with a higher
Collection revision takes precedence over an older receipt. A page read is only an output observation and never
acknowledges an uncertain command. No DTO proof means unavailable, while a completed output with zero members remains an explicit
complete empty set. Owner/account/address retirement removes old controls and ignores late work. Missing Source or original-reference evidence stays unavailable.

## Recover after interruption

Check the [placement journey](collection-placement-journey.md) for changes to
one occurrence. Compare [bulk operation recovery](../../bulk-operation-recovery.md)
with [archive recovery](../../archive-collection-recovery.md). After losing a response,
verify the original command and fresh readback separately.
