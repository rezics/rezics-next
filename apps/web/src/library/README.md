# Saved Library views

## Record visibility

`/library/records` binds a kind, audience and optional state filter. An account address always selects the
profile view. The owner can change one record or visit the same kind under All, Public or Private. Use the
[shared product contract](../../../../docs/library-and-collections.md#public-and-private-records) for what each
action shares. The reader observation scopes private data and drafts. `RecordDefaultsProvider` loads starting
choices on demand for a matching account. Failed or absent defaults fall back to private.

**Save** always starts private. The owner can change an individual record’s audience in Favorites
or Record visibility. Removing a bookmark leaves curated entries intact.
A removal without a note needs one tap. If the server reports a private note, ask before deleting both.
The Favorites list already asks for confirmation, so its confirmed removal includes permission to delete the note.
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
first. Each list reads one native window at a time. Offer the next window only when the server
returns a continuation, including on a sparse page. Number the positions reached in this visit and
allow jumps back and forward between them. These numbers describe the visit. They give neither a
total nor a stable offset in a changing list. Changing kind, audience, state, profile or reader starts
a new visit. If a visibility change moves a record out of a filter, keep that filter, offer the new
audience and forget subsequent positions.

Opening an owner record in this tab keeps the observed cursors, position and exact source or destination
in memory for the same live reader and history entry. Back must read that page again. Restore focus to
the same record and link or report its absence. Never select its neighbour or retain a withdrawn title.
Retry reads the requested position again. The first page is always reachable without a cursor. Keep
private positions out of addresses and persistent storage. The public profile has no owner controls,
save dates or private destinations.

## Finding a Like

The Liked collection only lists Subjects. Its owner can open the complete list of Likes on Subjects,
discussions and posts, even when the Subject view is empty. Keep exact posts distinct from their
discussion in both navigation and visibility edits. The owner list rechecks the selected record before
editing. If it changed or disappeared, refresh the list without recreating the Like. A same-tab return
to the same history entry and live reader restores the current page and selected row after a fresh
read. Retain at most 20 previous cursors in memory. A fresh visit starts on the first page.

## Opening a book

A personal shelf book opens through [the saved preference](../settings/README.md#shelf-defaults),
including in a label shelf. By default the [reader](../books/reader/README.md#chapter-contents-and-publication-selection)
tries the saved chapter first. The other choices open the overview or locate Contents. Keep non-books
on the work page. A named action such as **Continue reading**, **Contents** or **Details** always
follows its own destination. Open a manual progress record at its measures. Never turn a count into
a chapter address. Loading a shelf makes no per-work requests for a reading position.

For a same-tab reading intent, retain a return only across the immediate history replacement with
the same work’s reader. Check the reader, locale and original shelf entry again when going back.
Preserve filters and focus the activating book if it remains available.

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

Use the shelf's State filter to change the list. The status on a row applies only to that work.
A confirmed private status offers immediate choices and a link to the full editor. Keep those actions
together in the same submenu when opening an item from the cover. A public or unknown
audience opens that editor for review before saving. When a successful change moves an entry out of a
filtered list, keep the filter, name the work and explain its new status. Keep a conflict or unanswered
write on the row for recovery. Selection review shows the audience beside each known status. Bulk
status changes preserve each audience.

[Status history](../../../../docs/library-entry-state-history.md#web-receiving) and other actions belong here.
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

Decision: retain one replacement page and one previous address, retry the exact failed page, and open the full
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

## Collection reading entrance

Put the Collection label, known extent and kind with the heading. Keep the curator, visibility and date
together. On the unfiltered opening page a member-sourced cover can show the next two distinct, admitted
covers behind it. The selected cover alone owns the viewer. Without a supplied cover the title leads
on its own. Do not substitute a member image or a second copy of the title. The curator’s description and ordered notes
explain why the items belong together.

The [mixed list example](../stories/library/collections/collection-editor.stories.tsx) puts Books and
two visits to the same reply in one order. The occurrence ID owns position, note, selection and return.
The target family and ID identify the resource. A Book keeps its cover and released catalogue facts.
Other resources use a family icon, a current title and a direct link. Post links use the disclosed
parent Thread and exact Post. Browser Back returns to the occurrence without sending a private
collection address to the Thread. Shared links and exports never include the reader's local choices.

Private copy and bulk removal compare the occurrence with its typed target. A withheld owner row can
still be managed by occurrence but contributes no link or preview. Public lists omit withheld rows.
Show a total only when disclosure establishes the full count. Favorites opens its own private page.

A visitor can choose Follow and sign in for the named collection. Keep the reading address through that
prompt. Members use the live Follow control. When opening a Subject from a collection, keep the validated
Back to collection link above the work, including on companion views. On return visibly mark the exact
focused item for touch and keyboard.

On mixed pages, show the available media and counts directly for up to four types. Use a selector for
larger sets. Count occurrences on this page after hiding finished works. Narrowing and title order affect
only the reader's view. Keep both through List/Grid and an in-tab return to the same available occurrence
with the same viewer, locale, page address, revision and ordered identities. A new cursor starts in the
curator's order with all types. Never encode a local narrowing in public links or native membership reads.

Use the same compact page links above the owned directory and the curated list. Retain up to ten
cursor coordinates per surface in this tab, including the supplied continuation. Number pages along
a known path from the first page. A direct later visit uses relative steps and a first-page link.
Never infer page counts from membership totals or visible rows. A changed continuation retires the
old forward path. Keep only the current rows, including on sparse pages. Back to the same history entry
can restore its local order and type after checking the viewer and page identity. A changed revision,
filter or directory page size starts a separate path. A stale position announces its restart.
Guests retry the public loader at the same address without opening an editor read.

Dynamic Collections keep the applicable saved or
built-in rule explanation in About this Collection view. The selected layout is visible in its control.

When a reading page shows several items, scope the header field to this page. In both the reader and editor,
match titles, supplied types and facts, disclosed curator notes and page numbers locally. A leading # with a
number requests that exact position. Allow refining the query in the jump dialog. Show numbered destinations
and focus the chosen occurrence, including repeated titles. Escape returns to the field. Sorting and hiding
completed books keep original page numbers. Withheld items never contribute facts or notes. Keep the jump
out of the route, requests and search history.
Draft navigation stays with the editor. Details leads with the full note before links and facts.

The owner's applied Subject filter opens a separate entity picker only on request. Keep the active results
while searching for a replacement. Follow supplied continuation through sparse pages and retry the failed
position. Locate only an exact available occurrence on this page and return focus to its matching action.
A shared title or Subject ID cannot stand in for an off-page occurrence.

Use the [shared item count](../shell/collection-item-count.ts) for a supplied total in the header, directory,
bylines and destination choices. Count repeated items separately. Keep an unknown total absent.

Collection links use the canonical localized address and offer a manual copy field if clipboard access fails.
Offer native sharing with the collection title only for known public or unlisted collections. Exact public
occurrence links remain a separate action. Neither link carries filters, private facts or return state.

Filters, layout choice, members and continuation precede Bulk actions. Closing the native disclosure keeps
commands and drafts mounted. Bulk add, filtered Library removal, filtered status and the owner's filtered
occurrence removal keep scope, review, confirmation, affected identity, warnings and outcomes together.
Member-read failures and lost admission remain at their reading locations. The editing organizer keeps its
separate canvas and owner controls.

Filtered curated results expose subjects without editable occurrence IDs or notes. Visitor pages omit concealed
subjects and retain each visible row's original response index for binding viewer facts. The collection total
stays withheld on filtered and partial visitor pages.

An exhausted empty first members page shows the Collection or filter empty state. An empty continuing or
later page reports page-local absence and retains the available continuation. A later page can restart at
the first members page while preserving layout and accepted filters. Preparing, failed and unavailable reads
have their own status and recovery. An owned collection window filled with saved queries shows those queries
through the owner directory.

Expose one named Items region. Keep the original position on each work. On the unsorted, unfiltered
opening page the scope explanation is for assistive technology. Show it when order, page or filters change.
On a multi-item reading page with a first or next page link, the **Page links** keyboard shortcut appears
on focus and moves focus to the page navigation.
Its accessible description gives the title and position scope. Tab reaches the existing links
first, then **Back to list controls** returns to the first enabled reading control. Neither jump changes the address,
selection, item return, sort or filter. Empty pages keep their existing recovery links without a skip control.

Disclosures add no reads, scans, hydration or command paths. Signed-out readers browse without a Bulk actions
disclosure. Curated and dynamic readers mount personal forms only with a signed-in viewer. The status picker
uses the current release from the collection read. Only matching subject identities on the current page
supply titles for results. Other outcomes keep their original item number and expandable identity. Closing and reopening retains
the original draft, frozen review and uncertain intent. Native summaries support pointer and keyboard activation
without moving focus into the panel; closing keeps the summary as the return target. Page/viewer/locale replacement
continues to retire command and detail state through the existing owners, including late results and A/B/A.

All public, owned and dynamic list/grid readers composed through `CollectionPage` inherit this entrance, including
the original Books showcase. `MemberReadingDetail` has no other production caller. `Cover`/`ListLayout` and ordinary
`ContentItem` destination rows are not selected-detail migrations. Following's selected visit remains with its own
owner; this contract makes no sitewide migration claim. The shared [member reading rules](../../../../packages/ui/src/components/list-presentation.mdx#member-reading)
own occurrence placement and focus/return; [item rules](../../../../packages/ui/src/components/content-item.md#reading-hierarchy)
own identity, context and action hierarchy.

Focused acceptance source covers the collapsed default entrance, signed-out browsing and unavailable member actions, disclosure
open/close with retained draft and unknown intent, and the existing exact-occurrence regression. The Collection
comparison stories exercise deliberate details with keyboard and pointer while preserving the member inspection
journey. Execution, original Books URL, phone/desktop/theme/locale/keyboard and original native acceptance belong
to the separate verifier; source completion does not establish those results.

The [Collection Comparison stories](../stories/lists/collections/collection-comparison.stories.tsx) use an
original reading-group fixture. `ReadingEntrance` and `RecoveredComparison` open the list and grid in the
routed shell. The novel appears before and after a screening with separate notes. Its credits open catalogue
subjects with an exact occurrence return. `UnavailableActions` keeps the same reading available when the
signed-in permissions request fails. `SparseSignedOutReading` offers continuation from an empty page.

Direct interaction stories keep scripted transitions separate from those visits.
`CollectionReadingWithContributors` mounts Collection identity, curator link,
description, member count, filters, both layouts and continuation. Its
duplicate Book occurrences have distinct notes, including long and short text, and the first occurrence exposes
two independent author links. A Screen release contributes a separate director link. Roles come from the
`schema:author` and `schema:director` entries of `CollectionMember.facts` in [reads.ts](reads.ts).
The installed `schema:Book` list presentation selects author, publication date and word count in
`release.types['schema:Book'].listPresentation.keyFacts` of the recorded definitions, so this Collection
member view has no editor credit section.
`CollectionPageData.curator` carries one account, so the example resolves multiple contributors on the appropriate
member occurrence. `OmittedCurator` covers the absent curator. `SameCursorRecovery` recovers the member window and retains
a withheld `CollectionMember.subject` slot as an unavailable item.

## Collection occurrence inspection

Inspection stays with the selected occurrence, below the list row or its row of covers. A single visible
item uses the width of the reader and keeps the selected layout for browsing and return. The exact public
landing shows its full note once before Details. Copy keeps keyboard focus while the clipboard is pending
so Escape can return to the same opener.

`CollectionReadMembers` keeps selection by exact native occurrence key, never by Subject ID. Duplicate Subjects
retain their own notes, facts and exact `via` return anchors. Filtered projections without native occurrence IDs
keep display-only keys and a page return without a fabricated occurrence anchor. Shared layout and focus behavior
belongs to the [member reading contract](../../../../packages/ui/src/components/list-presentation.mdx#member-reading).

Page/address, supplied members, reader/source, locale, layout and page-readiness replacement retire the selected
projection and any focus still owned by its obsolete opener. Close and Escape are deliberate returns to the same
opener; unmount does not restore focus. Long supplied content grows in normal flow before subsequent occurrences
and continuation. Filters, opaque cursors, return admission and private no-store/session/exposure retirement keep
their existing owners. The cost remains one bounded member page and one supplied selected projection, with zero
extra reads, lookup, refill or enrichment authority.

## Interactive reading

The unfiltered shelf shows the three most recently changed [Gamebook saves](../narrata/README.md#trial-and-library).
[Continue](../routes/library/continue.tsx) offers eight editions per page, independent of the
ordinary chapter list. Each row identifies the visit, saved language and last change. Earlier editions
are labelled. A missing title or a visible tie adds a distinguishing release reference. Confirmation
keeps the exact edition and saved language in view before deletion. The
[Website](../narrata/saved-editions.server.ts) reopens the current publication and that exact edition
before offering a link. Each current interactive release has a single destination on the page, either
its own save or a link from an earlier save. A newer reading-only release keeps the earlier label
without offering an interactive route.

The [private section](interactive-reading.tsx) follows the current Library reader. A change of account
or credentials retires outstanding work. **Manage story saves** shows record and byte usage. It opens
automatically at 90 percent of either limit. A reader with write access can delete a selected edition
after confirmation, including one they can no longer open. Checking an uncertain deletion uses the
same command and revision. The ordinary bookmark and other editions stay in place.

## Saved hosted Book chapters

The unfiltered first shelf page reads up to three recent saves. Below 48rem of section width, show the
most recent readable one or the original work on a live return. Keep an unavailable notice when none
can open. Wider shelves show all three together. The heading links to Continue for multiple chapters or a
continuation, including a sparse first page. Omit an exhausted empty preview unless a deliberate retry needs
feedback. Continue owns full paging. Neither requires tracked entries or a progress session. Lead with the
current work title and show the saved chapter and language beneath it. If a work title is missing, show the
admitted chapter and its save time. Each link opens the exact chapter. The full list distinguishes a chapter
start from a saved passage. A checkpoint without an explicit translation may have an admitted canonical body
language. Show it without changing the link. Keep block identifiers and offsets out of the list, URL and
history. The reader verifies the actual position after opening. Size the preview by the shelf section's width
and let a single saved work fill it.
Never join a chapter to a session based on work identity. An active session and a saved chapter can identify
different versions, languages and positions. A session card opens its own record, and the Progress directory
remains reachable even when Continue has no active works. For a multi-measure session the card uses the primary
unit's supplied meaning and leaves the other measures in the record.

Pass the page language through the private read and refresh. FULL Continue, the ordered shelf and the
Progress record select labels and count forms from the same saved release. A reader may see an older
name or another language if their language was missing in that release. Keep that exact label with
its own count forms. Missing meaning stays unknown, even for a familiar unit ID. Home uses the same
Continue presentation. None of these labels grant recording permission.

Continue keeps chapter paging independent of active works, replacing at most 20 native
checkpoint rows with at most eight accepted predecessor cursors. Books paging never changes the Entry cursor,
URL, persistent storage or QueryClient page cache. Retry repeats the failed cursor. Refresh rereads the
accepted page. Opening the newest page deliberately starts without a cursor. A sparse or empty
page retains its native continuation. Native order is preserved without sorting, deduplication or per-row reads.

The BFF prepares the private no-store session and matches its subject to the requesting viewer. Browser receiving
uses the Library application's actual recovery observation identity, including equal-value credential replacement
and A/B/A. Replacement synchronously removes titles, addresses, predecessors and active controls; abort and episode
identity also prevent late work from settling. Locale replacement and disposal retire the window. Signed out,
denied, stale and unavailable reads never appear as successful empty pages. Unknown session state stays loading.

Keyboard paging and recovery keep focus on the Books region while its controls are loading. When the read settles,
focus returns to the same action if available or to the first enabled action. Unavailable reads focus Retry and
stale reads focus the newest-page action. Pointer activation leaves natural browser focus. Moving focus away or
replacing the reader, authorization, locale or route visit cancels the pending handoff.

Available metadata supplies chapter titles. Show a compact save age in Continue, with the exact timestamp
available for inspection. The timestamp identifies a save, never a publication date or the current release. Only a separate
current publication observation can establish a different release. Withheld rows cross the BFF boundary as an unavailable indicator
alone, without an identity, timestamp, title, address or open action. Available links use the hosted reader's
public `hostedBookHref` with the exact saved Subject,
Catalogue, publication revision, occurrence and saved language. The mounted reader independently rechecks access.
An ordinary same-tab activation uses the mounted Router and the exact anchor address. The private
window must still match the current recovery observation. Modified clicks and new tabs keep the native
link. Do not preload a private chapter on hover. Navigation supplies no text, authorization, position
or account data from the list. The Book loader reopens the chapter and the checkpoint owner reads the
position for that visit. The [reader](../books/reader/README.md) uses that release's chapter metadata to open
Contents at the parent part. A first passage save can populate Saved chapters while tracked entries remain empty.
Opening the Library or continuing a chapter never starts a Progress session.
For Back from a chapter, keep one return page in router memory. A detour through interactive reading
on the same Book and Subject keeps that return when the reader opens a chapter or Contents again.
Another Book, a separate tab or a document reload breaks the chain. Reuse the cursor and predecessors only
for the original history entry, locale, client and reader observation. Reread the page under current
admission on every return. Keep its latest successful window across repeat traversal. The shell can then
restore focus and viewport position to the same work's freshly admitted checkpoint if still present and the
reader has not moved focus elsewhere. A replacement can change the address and order. Never reuse the old
chapter link or infer a match by title.
[Timing and rejection criteria](../../../../docs/development/performance/web-visits.md#j2j4--edition-paragraph-and-return)

**Check for updates.** Expand one available save to compare its stable chapter occurrence with the current
publication. Opening the shelf never starts a comparison. The private request carries just the viewer,
work, checkpoint revision and locale. The server rereads the owner's checkpoint and requires the same
revision and disclosed metadata. Reuse the reader's current placement and immediate successor reads with
a final publication check. Preserve the resolved saved language, including an implicit canonical choice.
A fallback language or concealed slot cannot supply a destination. A separate one-slot read of the older
publication can establish an appended chapter or a different successor. Sparse output cannot establish an end.
Revision identity says nothing about unread counts or the size of a change.

The original link always resumes the saved release. An alternative links to the exact observed revision
under fresh reader admission. It neither copies a position into that revision nor updates the checkpoint.
Keep only one comparison in memory. Collapsing it, leaving the page, paging, refreshing, changing locale or
replacing the reader retires it. A stale save offers a refresh and a transport failure offers another check.
[Saved updates](../stories/library/continue/library-continue.stories.tsx) follows a same-title revision and
the return to the original link.

A saved chapter and a Progress session identify either an original document in that Catalogue (`bodyDocument`)
or a reused Post (`bodyPost`), together with the exact body revision and digest. The Catalogue opening cannot
serve as a chapter. Before showing a title, Continue matches the disclosed metadata to the saved source kind,
document or Post ID, occurrence, revision and digest. For an original it also checks the Catalogue ID.
A mismatched or incomplete address never falls back to the latest release, another source or another language.
The checkpoint carries the paragraph position. Progress omits it. Passage notebooks use the same chapter
address with a required block ID and a zero offset.

The native owner is [hosted-reading](../../../../services/kernel/src/library/contract/hosted-reading.ts).
The generated `client.libraryHostedReading.checkpoints.get(options)` operation reads at most three rows
for a preview or 20 for Continue, preserving the opaque cursor. After strict decoding, the BFF requests
work labels with at most one `client.subjects.previews.get` batch for the distinct available Subject IDs.
Both calls use the same prepared credential, locale, abort signal and private no-store transport.
Match each label to its original ID and require the summary ID to agree. A redirected, missing, duplicate
or unreadable label leaves the original chapter available. Do not send artwork or unrequested metadata
to the browser, guess work names from tracked entries or issue a series of individual lookups.

Checkpoint metadata positions follow Content's nonnegative safe-integer read convention, including 512 and
`Number.MAX_SAFE_INTEGER`; exact address/target checks and document-offset bounds stay unchanged. Library's server
response schema uses the same position bound. Web decoder fixtures do not establish native acceptance.

## My uploaded media

`/library/media` reads one native `GET /v1/media` page for the admitted account and its opaque cursor. Sparse empty
pages retain their continuation; each cursor replaces the current page instead of accumulating history. The page
shows only the native purpose, state, admitted type and sizes, timestamps, disclosed container kind and action
advice. It never fetches image bodies for inventory. A media destination appears only for a native-advised variant
and still passes through the Worker download authorization at use. Erasure uses the current `media.erase` owner
command; uncertain results keep the original same-key intent and current readback never turns it into a receipt.

Decision: inventory resume stays guidance unless the original browser composer still owns the matching reservation
identity and file; the Library never recreates or reuploads either one.

Decision: browser admission uses the existing `library_entry.list` personal-library group; native `media.own`
authorization remains decisive when reading the inventory.

## Library navigation

[Library destinations](../../../../docs/library-and-collections.md#destinations-and-actions) share one set of
localized links. Tracked entries, Continue and My collections use the shell workspace rail on desktop and one
current-title selector in the phone header. The rail shows Tracked entries, Continue, All Collections, returned
Everything and Liked destinations, and up to eight ordered pins. More holds admitted Progress and History, Insights, goals,
logs, private follow counts and the remaining supplied Collections. The phone selector promotes three pins
and keeps the other supplied pins in a separate group from unpinned Collections in the same panel.
On the tracked shelf the phone selector sits beside the Library title and lock. Its accessible name includes
the current destination and the selector's purpose. It includes the admitted Progress directory even when
there is no active session. Wide headers also link directly to Progress. Browse and Wish list keep their
accessible names when only their icons fit.
Organize opens Labels, Copies, the asset shelf and admitted list imports. A populated tracked shelf adds
record visibility destinations for the current state to that menu. On an empty unfiltered shelf the import
links appear beside Browse instead. Use the same registered preview operations for both placements.
The admitted Labels directory gives the mounted header its literal name prefix. Changing or clearing
the prefix starts at the first window through the directory GET form. Without that header the form shows
its own field. Label drafts keep their navigation guard. Tracked entries use the
[private title lookup](../../../../docs/library-and-collections.md#personal-shelf-ordering) in the
same header. The expanded field shows the matching rule and the all-pages scope.
After deleting a label, focus the single Undo form above the directory rows. While focused it stays below
the shell header, keeping the current rows in place. Moving focus releases it. Keep the form available through
scrolling, closing another dialog and paging. Only a newer confirmed deletion with a receipt replaces it.
Restore by ID and revision. A retryable refusal keeps the receipt. A stale, missing or expired target retires it.
A successful Undo names the restored label and returns focus to its link in the current window or to the
receipt when the row is elsewhere. Leave focus alone if the reader moved on while waiting.
A direct Copies visit offers a Library return. Finding a copy by ID is an explicit disclosure. Collection detail keeps its reader layout.
The curated reader uses its existing actions submenu and the dynamic reader uses the selector.

Each Collection identity occurs once within navigation. A state Collection becomes a shortcut only by pinning.
An unavailable pin keeps its position without a link. The directory owns pin management and pagination.
An empty first page puts the single admitted New collection action beside its guidance. A populated page
or sparse continuation keeps creation and layout in the header. Search remains in the shell. Library list
and preview requests use the FULL view, distinct from the Settings privacy inventory on the same endpoint.
Each Collection row has one primary link named for its title. A chevron marks the destination. Sign-in rows
also name the required action and carry the return address without showing member previews. A loaded empty
preview identifies the empty Collection once in the count slot. An unknown total stays absent and an
unavailable preview retains its own state. Pin, copy and rule actions stay independent.
[Saved queries](saved-query-directory.md) share the same window and pager as the ordinary directory rows.
The active personal link retains its own view and page position. Other destinations start at their own address.
Changing width or dismissing a menu makes no read or write and leaves the page's viewer, window and selection
with their existing owners. Escape restores the opener. Destination links keep ordinary keyboard and Back behavior.

## Saved shelf presentation

State and Type filter the same tracked entries. The state selector shows All and the five native summary buckets.
A different profile state keeps its supplied label and never receives an invented count. Only a successful summary
supplies counts. The Collection count accompanies All Collections under its own admission, and summary failures
and retries remain visible outside the selector. Changing a state starts on page one with the other explicit
choices intact. The pre-hydration disclosure uses the same GET links. The Type or independent label stays visible.
Keep sorting and **View options** beside the tracked heading. The same popover or phone sheet holds
layout, grid size or table columns, links to defaults and details about how the current view was chosen.
Keep the current filters and their clear actions visible beside selection and paging when space permits.
An unsupported filter explains its save limit on request. **Select entries** reveals individual checks and
the page selection action. Entering this mode alone selects nothing. Retained cross-page targets keep
their checks and review actions available. Clearing the selection also ends selection mode.

The phone grid shows four, three or two covers across for small, medium or large. Fit wider grids to
the available shelf width, including when a sidebar changes it. Allow two lines for titles and preserve
the full name on the link. Put the entry menu at the bottom corner of the image and selection at the
opposite corner. Keep the primary link independent of both controls. The grid and list offer **Shelf
record** from the entry menu. On a phone the list leaves dates to that record.
The summary reads again when Entry-list admission arrives or its dispatch credentials change. A response
from an earlier grant cannot install counts for the current visit. Only admitted, unfiltered first-page rows
and a matching zero total establish first use. Leave site search global, omit shelf filters and show one
**Browse** action alongside imports admitted for their registered preview operations. Browse opens the public
Encyclopedia at `/{locale}/catalogue` with works to open immediately. Continue and saved chapters keep their
independent destinations. When either already has content, keep the explanation under the tracked
heading brief and keep one set of Browse and import actions. Every successful empty page omits sorting
and display controls. Without a confirmed zero, an exhausted, unfiltered first page describes only that
page and keeps its shelf filters, Browse and admitted imports. Filtered views keep their clear actions. A later empty page keeps its return to the first
page and any supplied continuation.

When an unfiltered first page has exactly one work, no continuation and a matching total of one, collect
sorting, filters, display and selection under **View options**. The application default here is a list row
with the title, status and audience beside the cover. Keep any saved or explicit layout, size and column
choices ahead of this default.
Collection shortcuts have their own loading and failure feedback. Retry reads only Collections under the
current viewer and address, keeping the shelf and pins in place. Show the Collection count only when both
the shortcut read and summary are available.

Personal and label shelves keep work creators beside the title across grid, list and table layouts. The linked
Subject page owns the cover credit. A label shelf names the selection in its heading. Layout controls appear
only when there are entries. First use puts guidance beside Browse and imports. Empty filtered shelves put
the clear action beside the result.

On the unfiltered first page show compact saved chapter and active session rows before the tracked shelf.
Place the two independent sources beside each other on wide screens and stack them on phones. A failure
keeps its own message and retry beside the affected source while the shelf remains usable. Keep summary counts
with tracked entries, omit the redundant zero on first use and limit empty copy to its own source. Filtered
and later pages lead with their requested shelf and keep active works below it. The route retains the shelf
while the page, cursor, layout, size, columns or explicit order settle. Paging pins the effective order in
the address. A changed order, filter, query or viewer retires previous coordinates and label selection.
Display changes keep the page and selection. Only label targets can span pages. Recheck each selected
page and incarnation before applying labels.

Use the [native private date page](../../../../services/kernel/src/library/shelf-contract.md#http) when eligible.
The selector offers every addressable page above the works, with another control after long pages.
A larger shelf shows its full tracked page count and the jump limit, then continues by opaque cursor.
A page outside the current range offers the nearest selectable end and a first-page link. A sparse FULL
page names the omission and keeps its page position. Label shelves, title, score, priority and uncounted
states use opaque addresses. Show an ordinal only after traversal from a known position and keep at
most eight visited predecessors. A direct opaque visit has no inferred rank or preceding cursor.
Back restores the same visible work only on the same history entry, viewer and effective order.
A shelf row omits absent progress, unknown type and missing personal scores. Keep a real zero on the same
numeric scale as the Book page. A supplied progress session without a unit label keeps its exact amount,
identifies unavailable unit meaning and omits the visual share.
Apply the same rule to the compact session preview and entry details. Details show the received state,
progress and available Work and Progress actions before any supplied work context and dates. Show the
exact amount once. A supplied locator can stand alone without a numeric position. A long title scrolls with
the record, leaving Close in reach. Closing or pressing Escape returns focus to the current opener.
Main review stories mount the actual `/library` route with a populated shelf, a saved chapter with no
tracked entries, an independent active session, both sources together, first use and separate recovery
for each source. Use a recorded account ID for authenticated checkpoint reads. Exercise unavailable
checkpoints with a failed response and verify that retry leaves the shelf in selection mode.
The mixed example uses one measured Progress record for both the session preview and its destination.
Keep the primary measure's exact label on the preview. Only the record gives the other measures. A
missing label never permits inferring the historical meaning from a current definition or the unit ID.
Back from Progress to Continue restores the exact link only on a matching mounted list for the same
reader. Never select an adjacent work when the original row disappears. The session page owns
[editing independent units](../../../../docs/library-progress-measures.md#web-consumer). Use Progress across
media. Group the exact return links before starting another session or inspecting Footprints. Keep the
private journal entry available even on first use. Omit a redundant saved-value list only for an untouched
revision zero with all values null and no unresolved observation. Preserve a zero score, intentionally
empty text and later cleared values. Retirement applies to the session and remains a separate decision.

In selection review a status change needs a current mutation credential, admission for preview and
confirmation and a state shared by every selected entry. Keep review available to readers who can only
assign labels. Explain why they cannot change status and omit its controls.

Table mode keeps one table for the current window, including the initial HTML and phone widths. The layout
and column controls continue to describe that same table when a reader resizes or opens a saved view.
Keep the title and its supplied identifying context together. The leading checkbox selects an entry without
changing the title link. Details and admitted actions stay in their own trailing cell, including when the
reader hides status and activity. Column changes preserve the current order, window and selection. Sorting
starts a fresh window and returns keyboard focus to the activated header so the reader can reverse the order.

Keep complete dates aligned in wide tables. A dash in the finish column means no recorded finish and carries
that explanation for assistive technology. Narrow tables use the shelf sort control and show the date
for the current order, or last activity for a different order. Keep all explicitly chosen date columns
and make the complete record available in Details. Progress keeps the supplied precision and unit information.
A label shelf groups status and progress under its status choice and shows the type column only when type names are supplied. It offers no date order.
The Library Entries stories exercise three entries, 637 entries and an 8,227-entry boundary, with separate
interaction coverage for replacement pages, the final partial page and keyboard focus after paging.

An exhausted first page with an active Type or state filter offers the corresponding clear action in its
empty panel. Each action resets the page position and keeps the other filter and explicit sort and display choices.

Library presentation resolves explicit valid URL choices first, then the current account's native shelf defaults, then
the existing application defaults. Layouts use an exact absolute-IRI type scope when the address type is an IRI and
otherwise use `all`. Settings edits `all` and individual admitted types. Grid sizes map `small`/`medium`/`large` to the current `s`/`m`/`l`
controls. `last_activity`, `added` and `finished` map to the currently admitted native Library date orders. Saved
`title` maps to native localized title order and uses its explicit bounded preparation step. An acknowledged
step triggers the current native page read. If the page still needs preparation, the owner can start a new step
or retry the page. Priority order is selectable for a visit but is not a saved preference.
Saved `rating` maps losslessly to the `personalScore` address and direction for each state, including `all`, and is an
offered Settings choice. Native preparation or Content currentness can still refuse a visit: preparation uses the
bounded score-installation step; currentness keeps date-order recovery. Release-date and progress orders remain saved and
are described as unavailable. The table maps the
currently supplied cover, title, type, status, active progress, added, finished and last-activity fields. Unsupported
creator, rating and started columns remain in the native preference array and never appear as Library controls.

Changing a view changes its URL only. “Use saved view defaults” removes display and order overrides while keeping
type, state and label filters. A deliberate Settings save sends only changed shelf parts, so unrelated scopes and
unsupported saved choices survive. Reset sends `shelf: null`, which clears the complete native shelf preference;
reading and notification preferences are omitted. A stale version keeps the local draft for review. An uncertain
save can retry only with its original idempotency key; refreshing reads the current version and does not replace the
draft. A saved sort that changes the loaded order drops the old cursor. Table progress is the supplied active session
value, preserving its unit and mode; no row reads or local page sorting are added.

Decision: saved rating is an executable score order; native preparation and Content currentness independently refuse a visit.

Decision: type selection only inspects a local draft; Settings uses replacement pages from the private Library type index, keeps absent saved types removable, and clears a single override with a nullable map entry. Type navigation carries explicit URL layouts while implicit layouts resolve again for the destination type.

Decision: each current Shelf chooser and Settings Type editor retains at most eight admitted predecessor
coordinates, its current coordinate and one staged target, with only the current native 20-row DTO. Next pushes
only after exact cursor, limit, locale, session subject and operation admission; Previous rereads the retained
coordinate and First deliberately reads cursor-free and clears predecessors on success. Failed movement Retry
repeats its staged target. Each activation costs one existing private Type read and its existing optional label
batch; no counts, historical bodies, hydration, sorting or shared QueryClient page cache are added. Pending reads
clear displayed choices. Fresh owners have no predecessors; source, viewer, credential, locale or operation
replacement and disposal retire choices, coordinates and focus. Closing/reopening follows the existing chooser
lifetime. Only a fresh admitted movement may focus the still-current open owner's heading.

Decision: Settings reaches that owner window, privacy command/readback and Shelf type/default/column preferences only through `settings-contract` and `settings-adapter`. Visibility, occurrence, frontier and preference vocabulary stay in the contract. Ordinary `/settings` composition binds the existing transport (`adapters/library.ts`) and presentation (`adapters/library-view.tsx`) adapters; Settings paths do not privately import Library read, dynamic Collection, Shelf column, parameter, preference, type-read or window-navigation modules.

## Cost bounds

Preference resolution uses one bounded native snapshot (at most 32 layout scopes, six per-state sorts and eleven
column IDs), with no extra requests, row hydration or page-local ordering. Score defaults use the existing
unavailable reader and recovery without score preparation or vote reads; chronological paging keeps its existing
20-row default and 100-row maximum. Settings writes only dirty shelf fields through the existing versioned command.

### Cost: Settings Collection owner window, privacy and type defaults

- Touches: Settings owner inventory is one signed-in `GET /v1/collections?curatorAccountId&ownerManagement=true&limit=20` with the exact cursor. Privacy is one `PATCH /v1/collections/{id}?ownerManagement=true` of the frozen original plus one independent FULL owner GET. Type defaults are one private type-index GET at limit 20 with the exact cursor, plus the existing optional label batch for that page.
- Bound: one 20-row owner window (first Collection ID wins); one 20-row type DTO, eight predecessor coordinates and one staged target; command and current-read each keep a ten-second deadline. Nested Collection directory, Collection update/point and type-index work stay with Library.
- Growth check: existing Collection privacy and Shelf type-defaults suites. Native examined-row evidence stays with Library Collection directory and type-index growth; Settings reports request and retained-coordinate bounds only.

# Copy reading context

## Comparing copies

The edition title links to the Subject. Compare values across the selected holdings in page order. Skip an
optional field when all selected copies lack it. When only some lack a value, keep the field for each holding
and mark missing values explicitly. A recorded unknown, a clear and an unavailable condition stay distinct.
The comparison keeps exact identifiers and revision numbers in a disclosure.

## Copy editor

A scoped inventory carries the selected subject and matching cover into creation. Only the unscoped
form asks the owner to choose a work. Dialog and sheet cancellation use the shared header control.
Inline forms retain their own Cancel button.

The production inventory editor uses the public `ResponsiveDialog` for both the phone drawer and desktop dialog.
Its one form stays mounted across the existing 768px presentation boundary. The shared component restores the
same connected control and its text selection where the installed control supports selection; composition remains
on that control rather than being recreated from draft state. Copy code owns the draft, departure decision and
immutable native command. Inline creation stays a normal page form with the same departure protection.

Identify each holding by edition, location, note, platform and loan state. Compare the displayed facts on this
page and show a short reference only for otherwise indistinguishable copies or loans. An exact copy, editor,
loan details and receipt keep exact references in the identifier disclosure. Preserve the full holding ID
on printed or downloaded labels and accept those labels in exact lookup. Keep the saved location and note
visible when editing. The location field and any existing
platform are available immediately. More holds source, dates, note, condition and the picker for an unassigned
platform. Invalid submission opens the required fields and focuses the first invalid control. Disclosure and
presentation changes retain mounted fields and exact entered values. An unavailable point read keeps the saved
identity and retry path, with editing withheld until the holding is admitted.

Location and source keep the existing 200 Unicode-character limit; notes keep the existing 1,000-character limit.
The editor shows a character count and adjacent correction text without truncating input. A correction summary
links to each invalid control. Calendar controls retain their existing blank and day meanings. Available kind
and status choices retain released order, localized labels and fallback language. Unavailable edition, profile
and detail reads use the existing retry or return path.

The final action row stays reachable in the form's scroll surface, including the keyboard-sized viewport and bottom
safe area. Pending and uncertain commands announce their state. An explicit retry sends the captured command with
its original credential, key, kind, revision and fields; later visible edits never rewrite that command. Conflicts
adopt newly read values for untouched draft fields after explicit review, keep local edits including a cleared
amount or field, and take the incoming revision without a discard prompt. Deletion confirms the saved holding,
including the title and original location even if the draft has changed. Cancel receives focus first and
returns to Delete. A confirmed deletion offers Undo only with native deletion evidence. A known open loan
blocks deletion and a new disposal date. Pending or uncertain loan commands also lock the editor's departure.
The native writer remains responsible for concurrent changes and active-loan refusal.

Shell close, Escape, backdrop, drawer dismissal and browser navigation use `CopyDraftNavigation`. Dirty drafts need
a deliberate discard; pending or uncertain commands keep the editor open. A completed shell close can return focus
only to the current connected inventory launcher. Replacement native reads and retired private lifetimes remove the
old form; stable presentation grants no read or dispatch authority. Shell completion from an older editor cannot
close a newer editor.

Duplication audit findings 7/8 belong to this `packages/ui` journey: `use-is-mobile` remains a re-export of
`use-mobile`, `use-dialog-behavior` remains removed, and Copy no longer imports its own responsive hook, Dialog or
BottomSheet. The package's existing `./*` export supplies `@rezics/ui/responsive-dialog`; filter and selection-review
consumers retain their public contract. Base UI remains the interaction foundation, with no Copy policy in UI.

Each FULL copy row carries its own bounded native context from the same page request. Commerce continues to own copy revisions, profile meaning, private source/location/acquisition-date/note fields and allowed actions. Web renders `available`, `unsupported`, `scope`, `withheld`, `missing` and `unavailable` as distinct states. It shows selected property-keyed facts for `unsupported`, but only `available` supplies Work links. Qualified `schema:datePublished` values retain their recorded calendar precision; `schema:author` remains an author fact, `acquiredOn` remains private acquisition metadata, and a profile release digest is never an edition fact. Context does not change copy readability or authority, and the page does not hydrate Subjects per row. Work destinations return to the same localized inventory address using only its subject filter and opaque cursor.

Decision: Render every native context state separately; only available Work identities are linked, while unsupported property-keyed facts remain visible without asserting a Work or edition association.

## Reopen an exact Copy

Owners can enter a Copy ID in Copies, paste a single downloaded label or open a holding from a Loans row.
Pasting extracts the exact ID locally from a supported label and leaves navigation to explicit submission.
The optional title never selects a holding.
`/library/copies/$id` is a private localized destination. It requests the exact Copy through the existing
`copy.get` FULL point read after current viewer admission. Opening and retrying the address require no inventory
window or edition lookup. Missing and concealed point reads share the native permission outcome, and Loans
keeps its explicit deleted and missing copy states.

The point result must match the requested Copy ID, locale and viewer. An address, credential or read-admission
replacement retires the displayed details and pending controls. The existing editor uses the point revision and
current native command guards for editing, conflict review, deletion and Undo. Loans links carry the current
filter, direction, due-through day and opaque cursor. Returning rereads that window through Loans under current
authority, including its existing cursor recovery.

[Mounted Copy route](../../tests/library-copy-exact.test.tsx) and [Loans links](../../tests/loan-controls.test.tsx)
cover the exact handoff, update and return, failure recovery, and viewer retirement.

# Library selection review

The private shelf offers selection for admitted status, removal, correction or label actions. Status, removal and
correction reviews use the current page. Label selection can persist across pages of the same view. Select page keeps
keyboard focus. The selection bar announces the count, keeps Review and Clear reachable and places secondary
actions in its phone menu. Review pairs each title with its current status. Compare names across the entire
selection. For unavailable or repeated titles, show the first two available work facts bound to the current entry
and locale. Add a short reference only if those facts still do not distinguish the selected works.
Keep their supplied roles and date precision. Never fetch extra details or infer an edition or creator.
A numbered range lets readers inspect five works at a time inside the same surface. Changing the range never narrows the targets or triggers another read. Review offers only status choices shared
by the selected profiles and explains when none are available. Review retains the selection and returns focus
to the visible launcher in the same bar, including after a change in viewport width. A changed row identity,
state, selection, session or route invalidates the review and suppresses focus restoration into a retired visit.

Status and removal reviews remain presentation adapters over their existing native preview, confirmation, retry,
recovery and Undo owners. A complete set of outcomes replaces the target list. When results can be read, the
completed review links to the original operation for its exact ID, deadlines and recovery actions. Results group
each supplied per-item outcome as applied, no effect, conflict, denied, cancelled, failed, pending or uncertain.
Use the same identity disclosure across all outcome groups. Show the requested status with the results.
After an applied change, explain that the shelf may still show earlier statuses until reloaded. Uncertain
results retain the existing exact-key retry.
Presentation does not resubmit, infer atomicity or call producers when a review or result is opened. Selection is
bounded by 100 loaded entries. It never enumerates matching rows or hydrates extra row details.

The shell's measured phone navigation clearance offsets the fixed selection bar. Its SSR fallback includes safe-area
inset once; the measured navigation height already includes that inset. Desktop and standalone modes use zero
clearance. See [the shell clearance contract](../shell/README.md#phone-navigation-clearance).

# Bounded private entry and own-score overlays

Library supplies current private entry and own-score overlays for admitted Search and Collection identities,
including deliberate own-score shelf ordering; Content owns rating facts. These are bounded native page
capabilities, with no per-row reads or public-cache personalization. Search retains its results; Web's separate
`/library/ratings` inventory retains each original Subject/question pair and its edit, Clear, readback and recovery
contract. Missing producers stay unavailable; presentation cannot invent values or action authority.

# Collection filters

A Collection page supplies its released supported facet roster to `CollectionFilters`. The property picker
searches that roster while the overlay keeps at most eight properties active at once. Its page-local
launcher opens a desktop Dialog with a 32rem maximum width and viewport-bounded scrolling, or the shared BottomSheet
on phones below 768px. The sheet supplies its heading, grab handle, localized Done action and safe-area padding.
Both surfaces return focus to the launcher. Shared shadcn sources stay unchanged; forms use their supported Dialog
composition rather than action Menu custom content.

Fields are drafts until Apply navigates. Dismissal discards edits; reopening starts from the supplied applied params.
Clear filters navigates to the same Collection and type with all filter values removed. Apply and Clear retain
unrelated route params, including layout, and a changed predicate drops the old member cursor. Repeated values keep
their route order. Applied values remain carried when they are outside the visible property or value page; editing a
visible selection changes only that property's values.

The existing `f.`, `r.` and `l.` address grammar, inclusive quantity bounds, filter admission and members query
adapter remain authoritative. Released range operators and units come from the definitions release. Decision: eight
active properties is a UI window, not a filter limit; applied fields and values outside the window remain in the
Collection predicate. The overlay introduces no member reads, writes or scans. The installed
`subjects:facets` operation receives the current released type and applied filter with the exact Collection scope
through the default reader. It returns count-free value pages; a native empty `200`, retryable preparation, refusal
and transport unavailability remain distinct, with no Global fallback. Opening and editing filters leave the current
member projection and order intact; applying starts the existing filtered members read.

`ActualCombined` enters the generated Collection route through PageStory with the product reader, filter dialog and
common renderer. Pattern stories remain supporting apply/clear and no-match/preparing/unavailable interactions on
the same illustrative Collection fixture. Combined long property labels stay a pattern overlay because the Collection
reader takes property labels from the definitions release; Concept IDs, property IDs and the long range bound travel
in explicit `f.`/`l.`/`r.` route search. `Pages/Collections/Advanced facets` records the released property picker,
count-free paging and retained selections outside the window. Its fixture pages are illustrative interaction evidence;
the focused native/default-reader acceptance is `apps/web/tests/native/collection-advanced-facets.host.test.ts`.
It seeds eleven matching Books in a curated Collection plus an outside-scope match, follows a second value page,
checks curated and saved dynamic scope, owner review and saved-review labels, empty `200` and a refused reader through
native Search. The Web verifier runs it after integration
with `bun test apps/web/tests/native/collection-advanced-facets.host.test.ts`. The focused interaction acceptance
is `bun test apps/web/tests/collection-advanced-facets.test.tsx apps/web/tests/saved-filter-review.test.tsx` and
covers retained off-page/off-window operands, preparing/empty/refused feedback and saved-review empty operands.
Inspect both reader contexts at
`phone390`/`desktop1280`, with locale and theme globals. The focused `collection-filter-route-story.test.ts`
regression covers the combined concept and range link and the fixture reader outcomes.
Native query semantics stay with Search.

The launcher remains page-local. A future header filter region should open this same editor with the page's supplied
properties and applied params, without introducing another filter store or claiming unsupported backend scopes.

Search integration uses consumer-owned directory and saved-rule presentation ports, bound by ordinary routes.
The [directory contract](public-collection-discovery.md#search-integration) and
[rule boundary](saved-query-results.md#rule-presentation-boundary) own the binding and its unchanged privacy,
release, mutation and traversal semantics. Search owns native production and rendering; Library owns its command
and reader lifetimes. Settings and Inbox consumers do not share these bindings.

An admitted Collection filter document, or a Library type/label selection, can open `/library/rules/new` as a private
saved dynamic Collection. A Library state ID without profile and state set stays unsaved with correction. Built-in
Collections keep their immutable rules. Native member execution remains Commerce.

Ordinary saved dynamic Collections use this same Collection address and Dynamic Collection reader. See
[saved-query results](saved-query-results.md) for 202 preparing versus empty 200 versus 503, exact URL/cursor retry,
and the owner-only rule edit boundary. Built-in identities keep the fixed-rule copy; they are not relabelled as saved
membership.

Decision: saved-filter review opens only on owner request, interprets operands with their accepted release, and keeps exact IDs visible when exact-Collection labels are unavailable.

The review reads the private generated rule GET only after the mounted owner session is current. Its no-store response
keeps the rule's immutable release separate from current field metadata and shows every stored operand, including
fields outside the eight-property editor window. A missing current label or field does not remove or reinterpret a
saved condition. Return closes the review unchanged; clearing a condition opens the existing rule editor, whose
explicit edits use current native admission and retain an incompatible draft. Public readers never receive the
predicate.

Current value labels reuse the default Collection-scoped count-free Search reader in collection-facet-values.ts.
It queries the exact saved Collection through the installed scoped operation and keeps returned value pages,
preparing results, empty pages, refusals and unavailability distinct. Exact saved operands remain inspectable in
every outcome; labels never come from Global values or one-chip hydration. Search owns native facet production and
admission; Commerce owns accepted rule execution and Collection membership.

# Identifying work context

Personal and label shelves place supplied creator/release facts beneath the title in list, grid and table.
Keep the released role for every credit. On a cover card the conventional author and publication date stand
alone with their labels available to screen readers. Other roles such as Director stay visible. List, table
and detail views show the labels in full.
Only released list-presentation properties with item/time datatypes appear. Item names and localized destinations
come from the producer's disclosed item facts; empty labels have no destination. Gregorian year/month/day facts
use the shared precision-preserving date formatter. Missing facts, missing release metadata and unsupported facts
retain the existing type-only fallback. Context is distinct from Entry state, progress, dates and personal score;
it neither enables score sorting nor interprets a semantic fact as a vote.

Decision: keep identifying context beside the mandatory title, independent of optional personal columns, and show
only supplied facts admitted by the released list presentation.

The adapter binds context to the original subject key, disclosed subject identity, revision, incarnation and, on a
label shelf, exact assignment and label IDs. A changed binding or locale refuses old context. Reader/source
replacement remains owned by the existing private-page lifetimes; context follows their currentness and links
refuse activation from a retired visit. There is no delayed identifying-fact request that could revive an old Entry.
An unavailable assignment keeps its tombstone in the title cell without a link.

When moving label assignments, compare the visible shelf with the selection. For repeated titles, carry the
first two current facts through review. If those also match, the shelf checkbox, review and result identify
the same work with a compact Subject reference. Assignment details distinguish the selected assignment from
the current source if their identities or revisions differ. Keep their exact values available for copying
without changing which assignment Undo addresses.

One existing FULL page supplies context: 20 personal rows by default, at most 100 raw rows, at most four released
properties and three values each per row, with at most four displayed values. Continuations repeat that bounded
page read. This adds no Subject requests, pagination, sorting, commands or private-context cache.

Both personal entries and label assignments carry optional list facts on their FULL page. A hidden work keeps
its assignment and private reading state, with no identifying context. Never infer a creator from the title or
query another work to fill a gap. [Kernel owns the attachment and its limits](../../../../services/kernel/src/library/performance-contract.md).

# Browser reader admission

History/current-origin and workspace admission execute in Web's [reader infrastructure](../session/README.md).
Library exports thin naming adapters for existing callers. Its operation episodes and retained grants keep draft
retention distinct from dispatch authority; healthy same-account credential rotation can retain native intent while
all prior callbacks retire. Copy and label reading require current read admission, not mutation credentials.
Library action adapters continue to own exact uncertain-command recovery and original operands, credential and key.

Decision: Label continuation claims synchronous admission for one bounded read per query/cursor lifetime, retaining
it through owner callbacks. Only that request releases admission; replacement and unmount retire it. Ordinary
failure retries the same query/cursor, while explicit stale-cursor recovery restarts the same query without a cursor.
Owning currentness and page provenance remain authoritative.

Decision: served Shelf viewers keep last-complete native rows and summaries during a counter-only rebuild. Field
backfill `503 dependency_unavailable` is `preparing`, never an empty success. Named-label FULL shelves use the same
native generation reader and map that code to `preparing`; the Labels catalogue still treats it as unavailable.
Publication, not a pending 503, is the completed Label/Shelf result. Fewest tests: one native maintenance journey
covers last-complete, field-backfill preparing, and the original Label/Shelf action after publication. Served HTTP
uses own-account library admission and bundled Definition resource types; Shelf reads admit that owner as listEntries
does, without a second Access grant on the account resource. The independent Labels unit file mocks `cloudflare:workers` before any module that loads the Worker client.
Native evidence: Kernel `shelf-maintenance`/`shelf-reads` passed as check `7fcd4dff` after the bound-query interrupt
and serial-journey repairs; independent Labels passed as check `b2df82cc`.

Presentation decision: the Library shows the source of its effective layout and sort, and flags saved sorts or table columns that current native reads cannot honor; navigation keeps inherited choices out of the URL.

Collection action vocabulary is derived from the installed root `KernelClient.viewerActions.post` callable used
by the production Collection read. Successful empty grants stay current. Member facts carry no action grants.
The original Subject page owns personal writes.

In both reading layouts the member summary shows supplied type, short facts and the curator's note. Keep
reference links and detailed evidence in the occurrence inspection. Personal state and score appear once
alongside the member when the current reader, original Subject and occurrence row key match, including in
Liked. A missing, withheld or retired personal fact leaves no per-member status or action placeholder.
Preserve the public member and curator note when the reader changes.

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

Decision: Labels retains at most eight admitted predecessor cursors plus the current coordinate in the existing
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

For matching titles among disclosed choices, show enough of each supplied description to distinguish
them. Use the shared identifier when descriptions still tie or are missing. Apply this to the current
directory page, pin controls and Library destinations. A missing pin target stays unavailable. Preserve
native order. Labels never identify a write.

Row, preview heading and curated pin links carry the admitted My collections title, layout and cursor.
Use this same-locale return for the directory link and after deletion. Preserve it through member
navigation and view changes. Omit it from saved search criteria, clipboard links and direct Subject
previews. Preview reads supply Subject IDs and positions, without occurrence IDs.

On same-tab return to the admitted viewer and address, focus the exact Collection link by ID. Reopen
the pin manager for its own links. Browser Back from a direct preview restores its Subject at the same
position within that Collection in the originating history entry. If a preview disappears, focus the
Collection. If that disappears, focus the heading. User movement during return cancels restoration.

Decision: My Collections keeps at most eight admitted predecessor cursor coordinates plus the current coordinate in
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

## My Logs cursor windows

Decision: My Logs keeps up to eight admitted predecessor coordinates, the current coordinate and one staged target
in the named `/library/logs` QueryClient visit. Every cursor passes `myLogsSearch` and stays within 4096 JavaScript
code units. Only the matching current private read admits movement; a failed Previous or Newest retries its exact
staged cursor without changing accepted coordinates. A fresh direct later-page visit has no Previous. Newest reads
without a cursor. The visit stores no log rows and is retained across ordinary leaf remounts, then retired on reader,
viewer observation, credential, operation admission, locale or route disposal.

The page keeps only the current FULL native page of at most 100 rows. It adds no prefetch, refill, history read,
duplicate Subject/session data or mutation command. Native stale-cursor recovery retains its single bounded first-page
read; only its admitted restarted result resets accepted coordinates to the first position and keeps the restart
notice. Unavailable, denied, preparing, signed-out and invalid-address states do not admit a window.

Decision: a published snapshot is independently readable after later private session edits. Owner retract confirmation,
publish open, session-log paging and Undo use official control sizes, wrap long labels, and keep visible keyboard
focus; confirmation receives focus. Exact Undo restores the original snapshot, not the current private session. Ordinary 720-hour
retention removes expired output from API and pages. Return from a public log restores the original My Logs cursor
and row from this visit's history state with the current session; the public log URL never carries the private cursor.
Back href is the cursor-free My Logs address. Ordinary click uses history.back() only when this public-log visit
carries the captured My Logs frontier for this log and the current session; a direct visitor or a replaced session
follows the href. Official client publication stays with its owner. Relative timestamps use the Content
`threads/byline-time` public leaf.

# Following private edges

Decision: list recovery uses the collection GET; point read/write always call `follows({ targetId })`. FULL pages
withhold a changed Source (`target: null`) while keeping the own edge. The FULL target union maps only supported
subject-summary fields through one helper: require id+type, build the explicit id/type/types/label/cover snapshot,
then call `subjectOf`. Actor, organization and deleted-account targets stay unlabeled. Private edge, destination and optional null
target behaviour stay on the follow row. Return from a target restores the original
list cursor, kind and row from this visit's history state with the current session; the destination URL never carries
the private cursor. Command replay resends the original credential, idempotency key and body. The native host
journey now drives actual Auth sign-in and served controls, exact replay, FULL reload and a deep page, destination
departure/Back with the same cursor, target row and focus, keyboard removal at desktop English and phone zh-Hans,
same-context session replacement, and genuine empty exhaustion after the last edge is removed. The worker-owned
fixture and journey are implemented here; their native/browser run remains in the post-integration controller
check. Keep one typed transport bind and one return-frontier pin as the compact transport-level tests.

The destination click captures the selected list kind, never its localized row label. Focus recovery accepts only
the DOM query capability it uses, so Worker HTML-rewriter declarations do not widen its parent-node requirement.

# Progress return navigation

Decision: keep private Progress return context in router history state, re-read the native index before restoring row focus, and offer first-page/current-work recovery when the original address no longer admits the selected session; an explicit new session keeps its filters and removes only the Progress cursor.

The cursor path and page cost bounds are owned by [Progress index windows](progress-index-windows.md).

Canonical session and Subject links remain ordinary shareable addresses. Same-tab Progress navigation carries the filtered index selectors and opaque cursor privately, then accepts focus only for the same admitted session ID, Subject ID and start time. A stale or changed source offers a safe restart instead of searching later pages. Subject return context is revalidated against the currently disclosed work before it is used.

Opening a session also keeps that selection on the original index history entry. Browser Back uses the current
account, admission episode, address and fresh matching row before recovering focus. A restarted cursor or deliberate
focus keeps its current target. The session's explicit return uses its existing navigation context.

## Collection authoring workbench

Expose Edit beside Add items when the current reader can edit. Keep deletion in More actions. Show
the draft visibility beside Save, including the original audience when it changes. Each note stays beside
its own item. In Add items, review the title, media type and available year. Keep an unsent note
with its selected subject until that form closes, even across a switch between identical titles.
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

The editor offers Visibility and history alongside Collection details. Metadata can commit before an item
removal or note edit. When broadening access and editing members together, require the curator to save the
member changes first with the existing audience. Allow a wider audience only in a separate save against
the freshly read collection. A partial member save must never broaden access to an earlier note.

Decision: put the ordered occurrence canvas before secondary metadata and presentation, keep one visible save area,
and pair publication candidates with an explicit review and confirmation; preserve the existing writers and lifetimes.
Only offer selection when the member can act on a selection. Show removal and transfer separately according
to their admission and retain pending review even if the corresponding command becomes unavailable.
The current page alone supplies selection and positions. Repeated resources keep separate occurrence IDs and notes.
Submitting a new position edits only the current draft, even with unsaved metadata or notes. Focus follows the
moved occurrence's position control. Leaving the page still requires review until the draft is saved or discarded.
Transfer tools are a labelled disclosure; the captured source/destination, revisions, exact anchor and every selected
occurrence stay visible in review. Cancel opens the tools before returning focus to the destination heading, even if
the tools were collapsed during review. Recovery keeps independent source and destination observations and immutable
retries. Members/Details links reach both workbench regions without paging through a long phone canvas. Metadata, optional presentation and visibility/history remain in the same local draft. Creating a Collection first
requires title and visibility. Its members are added through the existing owner journey. A saved query still
requires its own explicit publication review.

Jump within this page goes to a draft position, title or visible note without filtering or changing the order.
Keep the current draft position in the accessible name of each note field, including after a move.
Removing rows changes the draft. At Save, show each affected title, original page position and a preview of
the saved note when available. Keep those identities with individual Undo actions. A successful restore
focuses the exact occurrence if it returns on this page. Do not jump to another copy of the same Subject.
An interrupted Save focuses its results. Review against latest keeps the proposed edit for a fresh comparison
before another Save.

The [Collection Editor stories](../stories/library/collections/collection-editor.stories.tsx) use local commands.
Try CurateRepeats to move the second Snow Country after Kokoro. RepeatedItemReturn compares the result
with a separate anonymous read and returns to the same item.
Try Selection with long notes beside an unavailable work, SelectedRemoval to cancel or confirm,
RemovalAndUndo to restore one repeat, ExpiredUndo for refusal and StaleNote to review concurrent edits.

Decision: new Collection drafts reuse `useCollectionDraftNavigation`; meaningful title/description, explicit
visibility or a presentation choice requests Stay/Leave. Review disclosure and whitespace alone stay pristine.
Stay keeps fields and the original sender, credential, key and body, including across same-viewer CSRF rotation.
A definite native refusal permits correction; a lost response permits only the original exact retry. Creation's
Leave retires this caller and its recovery intent, with explicit guidance that a pending or uncertain command may
already have applied; it neither cancels nor recreates that command. Pending Collection edits keep their existing
Stay-only policy. Successful creation retires departure protection before opening the supplied Collection, and
retires any older requested destination. Viewer/admission retirement cancels a new caller's unresolved departure;
late acknowledgements cannot navigate a replacement caller. State is O(1), with no new native calls or persistence.

## Collection publication

Decision: the publication page offers the mounted whole-query command alongside explicit selection. Whole-query
publication retains the original revision, visibility and request key in owner/Collection-scoped tab storage before
dispatch. An accepted episode is recovered through its owner-private status endpoint; returning to the page never
starts another command automatically. Only native `complete` status supplies the completed generation. The 25-second
visible response deadline does not cancel the native operation. The page uses the installed `$publish.post` and
`collectionPublications({ id }).get` bindings and consumes their responses into plain server-function values.
Private facts and query populations are never stored in recovery. A terminal response clears the retained request.
Mode selection has distinct action labels, and completion/return links retain the current locale.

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
complete empty set. Owner/account/address retirement removes old controls and ignores late work. Browser/native
receiving acceptance is deferred to the controller verifier; missing Source or original-reference evidence stays
unavailable.

## Source landing state

Private Library, Collection, Copies, archive and own-rating typed receiving is landed as source on current main; native, browser, visual and Goal acceptance stay open, and unfinished mounted adoption, save and readback and archive byte-rewrite behaviour is not accepted: incoming server Copy is readback and baseline only, local edits merge into the dirty draft and save against the incoming revision.

Decision: this source landing keeps the named Kernel, Web and Client tests only and adds no stories, because it receives already-implemented contracts rather than new user-visible states.

Decision: receive Catalogue 3e85da05fe saved-query consumer as pageObservation lifetime binding in DynamicRuleResultsReview and results-window focus correction; keep the original cancel-focus assertion; Search remains the sole http-json-body-strict fixture writer except the returned duplicate savedCatalogueMembers removal. Commerce retains publication and permission-bound producer files.

Decision: typecheck repairs keep NativePermissionProjection.deadlineLive, one savedCatalogueMembers fixture method, shelf hrefs that omit a null cursor, and received-entry incarnation identity as null rather than undefined.
Conflict review passes the received entry through `captureEntryStateBasis`, preserving the same subject, revision
and incarnation used by review currentness. Existing state-review tests cover received/proposed labels and retired origins.

Decision: Kernel typecheck keeps SearchHit.matchEvidence on the saved-catalogue page fixture, one unused savedCatalogueMembers method on SearchService test doubles, and removes the duplicate second-scope method.

Decision: check b33b1673 is the landing gate; type errors it printed sit outside changed files on base, so this landing does not repair whole-workspace web typecheck:root or loop the recorded native/web failures.

## Application reading boundary

Library declares its session, operation-admission, workspace and current-reader capabilities in `application.tsx`.
The ordinary root boundary binds the existing Session and reader producers through
`session/library-application.tsx`. Root mounts it under the installed Router and QueryClient around the reader host,
AppShell and route outlet, so shell consumers, route errors and closed states receive the same real capabilities.
The adapter owns no account store, fetch, cache or alternative admission authority. Its one root lifetime keeps Search
bindings and completed archive custody alive across route changes; each archive reader still retires its own route and
locale scope. Default isolated readers bind the same adapter. Presentation and query contracts retain their existing
owners, including Continue's exposure presentation. Consumer fixtures install that adapter explicitly and retain
their existing outcome assertions.

Decision: mount one Library application boundary around the ordinary root shell and route content, under the existing
Router and QueryClient. Library owns this consumer composition; Performance retains the existing Session and shell
producer policy.

Each archive section keeps an independent controller. Recovery observes actual session and exposure query
incarnations, update counts and the browser reader observation rather than serialized session values. Replacement,
including equal-value A/B/A, retires callbacks synchronously; route and locale replacement retire the local scope.
Completed archive custody survives route changes for the current owner and erases its copied bytes synchronously
when the application observes another owner or sign-out. Native envelopes, original uncertain operands, independent
frontiers, bounded selection and admitted focus restoration remain with their existing controllers.

Decision: Library owns its consumer port and ordinary composition; no generic shared shell provider is required.
Keep the delivered adapter and archive controllers, binding the installed producers through the public Session
entries. Settings and Inbox keep their own ports. This receiving changes dependencies and typing, not session policy.
Typing is the worker gate; focused authored regressions and native/browser acceptance run after integration.

The installed capability inventory is `session/index.ts` for `sessionQuery`, `useSession`, `sessionCsrfToken` and
`AnonymousSessionContext`; `session/reader.ts` for workspace/operation admission and address/current-response
provenance; and the pure `session/reading-policy.ts` for public/personal read defaults, credential-mode query keys
and platform-closed recognition. These forward existing producers without new state or authority reads. Ordinary
Library query and closed-state bindings use those entries. The existing exposure presentation and shell heading are
public producer entries and keep their implementations, including Continue's independent exposure presentation.

The archive application-lifetime regression retains equal-value replacement, A/B/A, query recreation and synchronous
completed-byte erasure assertions. Its mounted composition case also pins independent section retirement and
sign-out erasure before React publishes the replacement; returning to the same account never restores retired bytes.

## Progress, reported periods and corrections

A work can have several sessions on the same or different editions. Keep the supplied work, edition, current
position and recording limits together. Show missing historical meaning once alongside the recorded value.
Details expose the exact mode and unit and explain restricted actions. Starting another session leaves previous
ones intact. Opening a change for review captures that session's operands and revision. Cancel from history
returns to the change that opened review.
Cancel from the recording form restores the draft. The [October 31, 2026 BookWyrm study](../../../../docs/research/library-progress-structure-journey.md)
informs the separate session and edition identities and the choice to publish a snapshot explicitly.

Insights leads with the selected year. Goals compares a saved target with the received completion count only
when both are available. A full bar can accompany an over-target count. Preserve the exact count in text.
History, Goals and Insights share a monthly table of reported finish dates. Each month links to its History
period. Keep year-only finishes in their own row outside the comparison scale. Bar lengths compare months with
the largest supplied month. All values are readable without the bars. At phone widths, distinct works and repeats
move into the monthly breakdown with date precision and unknown profiles. Empty months stay reachable.
Keep all-time, profile, current session and assessment scopes independent of the calendar.

Opening History from a report preserves its year and return destination. From Progress preserve applied filters
without forwarding the list cursor. Only a current reader can retain a same-year view during refresh. Replacement
or denial removes the old values and actions. Presentation costs one pass over each bounded response and a fixed
twelve months plus one year-only row per available year. No row lookups, new reads or cross-page totals are needed.

## Journal and history reading

Decision: group adjacent native rows by recorded UTC day without sorting, accumulating windows or adding row reads;
open one occurrence for private text and accepted amount meaning. Contextual journal editing keeps explicit
Cancel, Review, Save and exact Retry. Capture the original journal comparison when reviewing a command, so a later
current read cannot rewrite its before-values. The current read remains separately labeled and never proves a retry.
The native reflection remains plain text in the existing Textarea and text reader; it is never converted to a rich
Document, copied to publication, or placed in a shared cache. Public logs remain explicitly published snapshots.

The timeline uses the supplied native Subject identity and language even when its current Subject is unavailable.
Reported dates retain partial precision; recorded dates and technical provenance are separate. Empty first use
links to Library; sparse continuation still offers the exact next window. Full multilingual writing wraps within a
readable measure, with mobile save/cancel targets in the selected editor. Active progress and session controls keep
their existing owner; this outcome only composes private journal and explicit publication sections.

Design sources: this owner, `private-diary/{native,address,server,occurrence-server,occurrence-detail,reading-occurrence}`,
`log-page`, `my-logs-page`, `logs-progress`, their existing regression sources, the installed client diary/journal
contracts, and the read-only main checkout `.reference/INDEX.md`.
Mounted actual-route stories use constructed contract-shaped data; they are manual examples, not native acceptance.
Focused acceptance source is maintained; test, compiler, build, browser and native execution are deferred.

Acceptance source: `private-diary-timeline`, `private-diary-year-navigation` and
`private-occurrence-assessment` pin native grouping, sparse/empty distinction, contextual Cancel, literal text and
original-comparison retry. `my-logs-content-item` adds the public boundary and date headings. Existing
`library-logs` assertions stay intact; publishing scenarios now open the contextual composer first. The journal
helper follows explicit edit/review/save and read-after-conflict, targeting the installed decimal text input.
