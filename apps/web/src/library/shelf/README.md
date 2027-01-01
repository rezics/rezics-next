# Find and return to a saved shelf

[Library](../README.md)

Start from the exact Library destination, including the selected view and cursor.
Use the supplied order. A field backfill can leave a shelf preparing without
changing any saved record. For personal facts see [records and labels](../records.md).

## Library navigation

[Library sections](../workspace/sections.tsx) link to **Shelf**, **Collections** and
[Activity](../activity/README.md#library-activity). Continue belongs to Shelf. Activity opens Progress when the
signed-in reader can list sessions, including when none are active. Otherwise it opens Logs.
Following and private follow counts belong to [Feeds](../following-reading/README.md).

Tracked entries, Continue and My collections share the [Library rail](../workspace/collection-rail.tsx).
On phones the same destinations open from the navigation button beside the section links. Its accessible
name includes the current destination and the selector's purpose. Keep Tracked entries, Continue,
All Collections and returned Everything and Liked destinations easy to reach. Show ordered pins separately
from the remaining supplied Collections. In each group show the first eight and disclose any additional
rows already received. Use All Collections for the directory and pin management.

**Organize** holds Labels, Copies, the asset shelf, Record visibility, admitted imports,
**Open status proposal**, **Review agent task**, Shelf settings and available View details.
A populated tracked shelf can also offer visibility changes for the current state. On an empty
unfiltered shelf the import links appear beside **Browse**. Use the same registered
preview operations for both placements. Keep the accessible names of icon actions on narrow screens.
When space runs out, find Browse and the landing page’s Account bookmarks link under Organize.

The admitted Labels directory gives the mounted header its literal name prefix. Changing or clearing
the prefix starts at the first window through the directory GET form. Without that header the form shows
its own field. Label drafts keep their navigation guard. Tracked entries use the
[private title lookup](../../../../../docs/capabilities/library/visits.md#personal-shelf-ordering) in the
same header. The expanded field shows the matching rule and the all-pages scope.
After deleting a label, focus the single Undo form above the directory rows. While focused it stays below
the shell header, keeping the current rows in place. Moving focus releases it. Keep the form available through
scrolling, closing another dialog and paging. Only a newer confirmed deletion with a receipt replaces it.
Restore by ID and revision. A retryable refusal keeps the receipt. A stale, missing or expired target retires it.
A successful Undo names the restored label and returns focus to its link in the current window or to the
receipt when the row is elsewhere. Leave focus alone if the reader moved on while waiting.
A direct Copies visit offers a Library return. Find by copy ID opens a dialog and leaves the inventory controls in place.

Show each Collection identity once. A pin takes precedence over the same unpinned destination. An
unavailable pin keeps its position and ID without a link or disclosure. A Collection title opens the
reader. Its [separate disclosure](../collections/README.md#expand-a-collection-in-the-library) reveals members
without replacing the current page. The directory owns pagination.
An empty first page puts the single admitted New collection action beside its guidance. A populated page
or sparse continuation keeps creation and layout in the header. Search remains in the shell. Library list
and preview requests use the FULL view, distinct from the Settings privacy inventory on the same endpoint.
Each Collection row has one primary link named for its title. A chevron marks the destination. Sign-in rows
also name the required action and carry the return address without showing member previews. A loaded empty
preview identifies the empty Collection once in the count slot. An unknown total stays absent and an
unavailable preview retains its own state. Pin, copy and rule actions stay independent.
[Saved queries](../collections/directory/saved-query-directory.md) share the same window and pager as the ordinary directory rows.
The active personal link retains its own view and page position. Other destinations start at their own address.
Changing width or dismissing a menu makes no read or write and leaves the page's viewer, window and selection
with their existing owners. Escape restores the opener. Destination links keep ordinary keyboard and Back behavior.

## Visual novels

Open **Visual novels** in Library navigation or from the play log of tracked games. The personal
[`/{locale}/library/visual-novels`](../game-backlog/visual-novels.tsx) view needs the same Library
and Progress reads as the activity-ordered game shelf. Resolve the reviewed visual novel Concept
for each window, then request a single [native genre window](../../../../../services/kernel/src/library/shelf-contract.md#http)
of twenty tracked games by latest activity. Follow the returned cursor even when a page has no
visible matches. A missing Concept or rejected cursor offers recovery without widening the filter.

Open a work, choose a release or resume its [current progress](../../../../../docs/capabilities/library/progress-measures.md#playing-a-game).
**Tracked games** returns to the full game shelf, where the reader can manage entries. Genre changes
alter which works appear here. They leave the saved work, play log and ownership unchanged.

## Saved shelf presentation

State and Type filter the same tracked entries. The state selector shows All and the five native summary buckets.
A different profile state keeps its supplied label and never receives an invented count. Only a successful summary
supplies counts. The Collection count accompanies All Collections under its own admission, and summary failures
and retries remain visible outside the selector. Keep one title field in the mounted header or in the
fallback GET form. Changing or correcting a filter starts on page one with the other explicit
choices intact. A check marks each active State or Type. Its adjacent clear action removes just that
criterion. The pre-hydration disclosure uses the same GET links. The Type or independent label stays visible.
Keep the heading, count and pager together. Follow with State, Type, the current order, **View**
and **Select entries**. On phones keep the order visible and let the controls wrap after the heading.
The sort menu has separate checked choices for field and direction. Each change navigates immediately
and returns focus to the same control on the next visit. The menu remains available while the order is
being prepared, including when the sortable table has been replaced by a recovery action.
Before hydration the same choices are ordinary links. See [personal shelf ordering](../../../../../docs/capabilities/library/visits.md#personal-shelf-ordering).
**View** selects large, medium or small covers, List or Table. In a tracked table, **Show** controls
the columns. **Reset view** clears the current display overrides. Before hydration, the layouts and reset
remain ordinary links. Keep the current filters and their clear actions visible.
An unsupported filter explains its save limit on request. **Select entries** reveals individual checks and
the page selection action. Entering this mode alone selects nothing. Retained cross-page targets keep
their checks and review actions available. Keep the count, primary action and exit together above
the bottom navigation. In a narrow shelf, secondary actions move to **More selection actions**.
Clearing the selection ends selection mode and returns focus to **Select entries** when available.

The phone grid shows four, three or two covers across for small, medium or large. Fit wider grids to
the available shelf width, including when a sidebar changes it. The shell and the shelf share the 80 rem
maximum used for search results. Allow two lines for titles and preserve
the full name on the link. Put the entry menu and selection in opposite bottom corners of the image.
On covers narrower than 88px, move selection to the top corner so the two 44px targets stay separate.
Keep the primary link independent of both controls. On a phone the list leaves dates to the
[shelf record](#inspect-a-shelf-record).
The summary reads again when Entry-list admission arrives or its dispatch credentials change.
After a saved state, removal or undo, immediately discard any earlier count response. Coalesce newly
acknowledged bulk outcomes into one fresh count read after 200 visible online milliseconds.
Keep a retry for an unavailable count or dependency. A response
from an earlier grant cannot install counts for the current visit. Only admitted, unfiltered first-page rows
and a matching zero total establish first use. Leave site search global, omit shelf filters and show one
**Browse** action alongside imports admitted for their registered preview operations. Browse opens the public
Encyclopedia at `/{locale}/catalogue` with works to open immediately. Continue and saved chapters keep their
independent destinations. When either already has content, keep the explanation under the tracked
heading brief and keep one set of Browse and import actions. Every successful empty page omits sorting
and display controls. Without a confirmed zero, an exhausted, unfiltered first page describes only that
page and keeps its shelf filters, Browse and admitted imports. Filtered views keep their clear actions. A later empty page keeps its return to the first
page and any supplied continuation.

### Choose content for the first page

When an unfiltered first page has exactly one work, no continuation and a matching total of one,
default to a list row with the title, status and audience beside the cover. Keep saved and explicit
layout, size and column choices ahead of this default. The same toolbar serves one or many entries.
Collection shortcuts have their own loading and failure feedback. Retry reads only Collections under the
current viewer and address, keeping the shelf and pins in place. Show the Collection count only when both
the shortcut read and summary are available.

Personal and label shelves keep work creators beside the title across grid, list and table layouts. The linked
Subject page owns the cover credit. A label shelf names the selection in its heading. Layout controls appear
only when there are entries. First use puts guidance beside Browse and imports. Empty filtered shelves put
the clear action beside the result.

The tracked shelf leads. On its unfiltered first page, put saved chapters and active sessions below
the works, side by side on wide screens and stacked on phones. Each source keeps its own failure and retry.
The rail can reuse admitted Continue rows while no Collection is expanded and no record is open.
Type, state and later pages keep active works below the shelf. Title lookup omits those previews.
Keep summary counts with tracked entries and omit the redundant zero on first use. The route retains the shelf
while the page, cursor, layout, size, columns or explicit order settle. Paging pins the effective order in
the address. A changed order, filter, query or viewer retires previous coordinates and label selection.
Display changes keep the page and selection. The label selection can span pages and supplies the same targets
for a [CSV inventory](#download-a-shelf-inventory). Recheck each selected page and incarnation before applying labels.

### Filter private dates

Use the [native private date page](../../../../../services/kernel/src/library/shelf-contract.md#http) when eligible.
Use [numbered links](../../../../../docs/design/lists.md#moving-through-a-list) by the heading and again after long pages.
Either ellipsis opens the same jump. A successful move focuses Tracked entries and preserves the effective order.
A larger shelf shows its full tracked page count and the jump limit, then continues by opaque cursor.
A page outside the current range offers the nearest selectable end and a first-page link. A sparse FULL
page names the omission and keeps its page position. Label shelves, title, score, priority and uncounted
states use opaque addresses. Show an ordinal only after traversal from a known position and keep at
most eight visited predecessors. A direct opaque visit has no inferred rank or preceding cursor.
Back restores the same visible work only on the same history entry, viewer and effective order.
A shelf row omits absent progress, unknown type and missing personal scores. Keep a real zero on the same
numeric scale as the Book page. A supplied progress session without a unit label keeps its exact amount,
identifies unavailable unit meaning and omits the visual share.
Apply the same rule to the compact session preview and entry details.

### Inspect a shelf record

Use the **Shelf record** button in a grid or list, or **Record** in a table, to inspect the
[received entry](received-entry-reading/use-reading.tsx) in the main pane. The grid and list
also offer **Shelf record** in the entry menu. On a cover narrower than 88px, use that menu alone
to keep the title readable and leave room for the main link beside the 44px menu target. The title or cover keeps its own
[reading destination](../activity/README.md#opening-a-book). Selecting entries is independent of inspecting them.

Keep the current results mounted. Use the received row for its state, available Work context, dates and
active progress. Show the exact amount once. A supplied locator can stand alone without a numeric position.
Opening a record makes no extra request and settles no pending command. Open Work, Open Progress and
the optional chapter lookup each use their own access checks.

Focus the record heading. Previous, Next and the current page’s list beneath the Collection groups
switch between admitted records in order. Keep the source address, display, selection and scroll position.
**Back to Shelf** or Escape returns to the opener while its entry is current. If it disappeared, use
the matching current control or the shelf itself. Retire the record when the viewer, source, revision,
incarnation or received observation changes. Never transfer focus or facts to an unrelated row.

Main review stories mount the actual `/library` route with a populated shelf, a saved chapter with no
tracked entries, an independent active session, both sources together, first use and separate recovery
for each source. Use a recorded account ID for authenticated checkpoint reads. Exercise unavailable
checkpoints with a failed response and verify that retry leaves the shelf in selection mode.
The mixed example uses one measured Progress record for both the session preview and its destination.
Keep the primary measure's exact label on the preview. Only the record gives the other measures. A
missing label never permits inferring the historical meaning from a current definition or the unit ID.
Keep a native Continue preparation position within the current reader and page. Use it for the two
timed retries and deliberate retry. Keep it out of shelf history and discard it when the address or
reader changes, a cursor goes stale or access ends.
Back from Progress to Continue restores the exact link only on a matching mounted list for the same
reader. Never select an adjacent work when the original row disappears. The session page owns
[editing independent units](../../../../../docs/capabilities/library/progress-measures.md#web-consumer). Use Progress across
media. Group the exact return links before starting another session or inspecting Footprints. Keep the
private journal entry available even on first use. Omit a redundant saved-value list only for an untouched
revision zero with all values null and no unresolved observation. Preserve a zero score, intentionally
empty text and later cleared values. Retirement applies to the session and remains a separate decision.

### Check chapter releases from a shelf record

For a disclosed `bf:Instance`, the reader can expand **Chapters since I added this edition** in the
tracked shelf record. Check only the exact Subject on the current entry. Read up to four pages of two
associated publications per action. Continue until a page has a qualifying chapter or the list ends.
Keep the last cursor and offer another turn if all four pages are empty.
Retry the interrupted page with its original cursor. A refused read clears its links.

Show at most the latest disclosed chapter per publication. Compare its
[first publication time](../../../../../services/kernel/src/content/hosted-reading.md#chapter-release-discovery)
strictly against this entry's creation time on the client. Preserve native microseconds and leave ties
within a truncated millisecond undecided. A changed title, text revision, new association or later shelf
edit cannot establish a first release. Name the current publication and body language. This does not
establish when a particular translation appeared, what the reader has seen or whether other chapters exist.

Keep the page in the open record only. Opening a result follows the exact disclosed body through
the reader's normal access check. A same-tab return can focus the title for the same viewer and entry
incarnation. Do not write a visit, save a position or send private dates with the request or address.
Use the [three Library examples](../../stories/library/shelf/entry-chapters.stories.tsx) to
follow the French chapter, retry the sparse page and compare two editions with identical titles.

### Check catalogue changes from a shelf record

[Catalogue changes](../../../../../docs/products/personal/library.md#check-what-changed-in-the-catalogue)
uses the current disclosed Subject and the original signed-in shelf visit. Keep the optional lower
bound on the shelf. The consumer never reads a watch, private checkpoint or historical value.
The [Catalogue reader](../../features/catalogue/recent-subject-changes.ts) authorizes one three-row
window on each request. Use its current public Subject to reconstruct each exact revision link.
Keep the upper bound from the first page. A later head offers a fresh check.

Opening this disclosure reads the latest revisions. Reapply local lower-bound edits to that first turn.
A fresh check discards it. Follow the opaque continuation through empty pages, up to four pages per
turn, and keep the most recent 15 loaded rows in this disclosure. A temporary failure retains the same cursor. A repeated cursor, changed identity, regressing
head or refused read retires the result. Opening an exact revision preserves the shelf tab.
In the [shelf example](../../stories/library/shelf/entry-chapters.stories.tsx), choose the 2023 edition,
enter 6 and retry the interrupted page. Revision 9 is missing. The 1998 edition has no available history.

### Select entries and review the table

When every eligible entry is checked, keep focus on the page selector and mark the page selected.
If label targets remain on other shelf pages, show both the total and the count on this page.
Manual status changes use only the current shelf page. A review shows five entries at a time.
Choosing a status applies to all pages of that review. Compare titles across the review and the rest
of the loaded shelf so a single selected edition keeps its distinguishing facts.

A status change needs a current mutation credential, admission for preview and confirmation and a
state shared by every reviewed entry. Keep review available to readers who can only assign labels.
Explain why they cannot change status and omit its controls. The expected change count compares the
loaded state keys to the requested key. Keep every reviewed target in the preview, including matches.
Cancel dismisses an unconfirmed preview locally and keeps the selection. Only reported outcomes count
as actual changes. Open admitted note and priority corrections from the selection review.

### Review a suggested status

**Review selection → Suggest a status** shares up to twenty numbered titles, editions and statuses
on one page. The prompt omits account and entry identifiers. This review can also match a private
file against the loaded selection. Keep its original numbers and distinguish same-title works.

**Organize → Open status proposal** accepts a [private file](../../../../../examples/agents/library-entries.md#propose-a-status-for-a-selection-in-web)
from `library_status_proposal` without changing the shelf filter, page or checked entries. Validate the
8 KiB file locally, including the current account and 1–16 distinct versioned Subjects. Send only the
expected reader and exact Subject IDs in a private POST. Check the original visit and native session.
Read one `library_entry.get` per Subject, at most four at a time. Do not search shelf pages or history.
Use current titles and status choices in file order. Any missing, changed or replaced entry rejects
the whole file. Preserve the shelf selection while the file supplies its own editable subset.

Both paths need current audiences, incarnations, choices, operation and outcome reads, preview and
confirmation access. **Preview checked entries** freezes the checked targets and one status.
Compare the complete pending outcomes in order, then reread just the checked file entries or the
original numbered shelf window. Block confirmation after expiry or a change of revision, incarnation,
audience or status. Show audience counts and any possible private follow for `in_progress`.
Only the owner's confirmation can apply changes. A lost response keeps the original request key.
Check the operation or retry the same confirmation during this visit. The operation address can still
show outcomes and request cancellation.

### Review priorities and table details

[Suggest priorities](../selected-entry-correction.md#ask-for-priorities) starts with the
retained checked entries across pages. Choose up to 16 for one request and confirm each edit in Library.

Table mode keeps one table for the current window, including the initial HTML and phone widths. The layout
and column controls continue to describe that same table when a reader resizes or opens a saved view.
Keep the title and its supplied identifying context together. The leading checkbox selects an entry without
changing the title link. Record and admitted actions stay in their own trailing cell, including when the
reader hides status and activity. Column changes preserve the current order, window and selection. Sorting
starts a fresh window and returns keyboard focus to the activated header so the reader can reverse the order.

Keep complete dates aligned in wide tables. A dash in the finish column means no recorded finish and carries
that explanation for assistive technology. Narrow tables use the shelf sort control and show the date
for the current order, or last activity for a different order. Keep all explicitly chosen date columns
and make the complete shelf record available from that row. Progress keeps the supplied precision and unit information.
A label shelf groups status and progress under its status choice and shows the type column only when type names are supplied. It offers no date order.
The Library Entries stories exercise three entries, 637 entries and an 8,227-entry boundary, with separate
interaction coverage for replacement pages, the final partial page and keyboard focus after paging.

An exhausted first page with an active Type or state filter offers the corresponding clear action in its
empty panel. Each action resets the page position and keeps the other filter and explicit sort and display choices.

### Download a shelf inventory

On the personal tracked shelf choose **Select entries**, then **Export CSV** in the selection
bar or **More selection actions** on a phone. The file uses the full current selection, including
any retained pages, up to 100 distinct subjects. Inspect three entries at a time. Follow the arrow
to open the exact catalogue subject in another tab. Uncheck individual entries for this file.
Closing the preview forgets those changes and keeps the shelf selection.

[Inventory fields](inventory/csv.ts) start with the supplied title and exact REZICS subject ID.
The table column choice initializes type, native status code and the added, finish and activity
timestamps. Type also initially enables edition details. Choose these fields independently.
Only an explicit `bf:Instance` can supply an edition description. Empty cells stay empty.
No enrichment, ISBN resolution, rating, review, note, audience, credential, account or history
field belongs in this file. Treat the result as private.

**Download CSV** [checks](inventory/check.ts) the included entries using the original viewer,
locale, filters, order and positions. The same bounded page reader as label review asks for up
to four 20-entry pages at a time. Require the exact incarnation, revision and all chosen values,
including catalogue fields. A changed, missing or unreadable row stops the entire download.
Retry, exclude that row or refresh and select again. Leaving cancels delivery. These are separate
current page observations, without an atomic snapshot across pages.

Import `rezics-shelf.csv` as UTF-8 comma-separated text with formula evaluation disabled.
The header uses stable keys. Each field is quoted with doubled internal quotes, records end with
CRLF and leading zeros remain in the file. The preview and file prefix possible formulas with an
apostrophe. NUL or malformed Unicode blocks the selected field. For [private recovery](../../../../../docs/capabilities/library/portability.md)
use the archive. [Why this inventory has no provider preset](../../../../../docs/research/product-visits/shelfexport.md).

### Resolve saved preferences

Library presentation resolves explicit valid URL choices first, then the current account's native shelf defaults, then
the existing application defaults. Layouts use an exact absolute-IRI type scope when the address type is an IRI and
otherwise use `all`. Settings edits `all` and individual admitted types. Grid sizes map `small`/`medium`/`large` to the current `s`/`m`/`l`
controls. `last_activity`, `added` and `finished` map to the currently admitted native Library date orders. Saved
`title` is available in Settings in both directions and uses the native localized title order and its
explicit bounded preparation step. An acknowledged
step triggers the current native page read. If the page still needs preparation, the owner can start a new step
or retry the page. Priority order is selectable for a visit but is not a saved preference.
Saved `rating` maps losslessly to the `personalScore` address and direction for each state, including `all`, and is an
offered Settings choice. Native preparation or Content currentness can still refuse a visit: preparation uses the
bounded score-installation step; currentness keeps date-order recovery. Release-date and progress orders remain saved and
are described as unavailable. The table maps the
currently supplied cover, title, type, status, active progress, added, finished and last-activity fields. Unsupported
creator, rating and started columns remain in the native preference array and never appear as Library controls.

Changing a view changes its URL only. **Reset view** removes layout, size and column overrides while
keeping order, filters, title lookup and the current window. A deliberate Settings save sends only
changed shelf parts, so unrelated scopes and
unsupported saved choices survive. Reset sends `shelf: null`, which clears the complete native shelf preference;
reading and notification preferences are omitted. A stale version keeps the local draft for review. An uncertain
save can retry only with its original idempotency key; refreshing reads the current version and does not replace the
draft. A saved sort that changes the loaded order drops the old cursor. Table progress is the supplied active session
value, preserving its unit and mode; no row reads or local page sorting are added.

Saved rating is an executable score order; native preparation and Content currentness independently refuse a visit.

### Move between Type pages

Type selection only inspects a local draft; Settings uses replacement pages from the private Library type
index, keeps absent saved types removable, and clears a single override with a nullable map entry. Type
navigation carries explicit URL layouts while implicit layouts resolve again for the destination type.

Each current Shelf chooser and Settings Type editor retains at most eight admitted predecessor
coordinates, its current coordinate and one staged target, with only the current native 20-row DTO. Next pushes
only after exact cursor, limit, locale, session subject and operation admission; Previous rereads the retained
coordinate and First deliberately reads cursor-free and clears predecessors on success. Failed movement Retry
repeats its staged target. Each activation costs one existing private Type read and its existing optional label
batch; no counts, historical bodies, hydration, sorting or shared QueryClient page cache are added. Pending reads
clear displayed choices. Fresh owners have no predecessors; source, viewer, credential, locale or operation
replacement and disposal retire choices, coordinates and focus. Closing/reopening follows the existing chooser
lifetime. Only a fresh admitted movement may focus the still-current open owner's heading.

Settings reaches that owner window, privacy command/readback and Shelf type/default/column preferences only
through `settings-contract` and `settings-adapter`. Visibility, occurrence, frontier and preference
vocabulary stay in the contract. Ordinary `/settings` composition binds the existing transport
(`adapters/library.ts`) and presentation (`adapters/library-view.tsx`) adapters; Settings paths do not
privately import Library read, dynamic Collection, Shelf column, parameter, preference, type-read or
window-navigation modules.

## Cost bounds

Preference resolution uses one bounded native snapshot (at most 32 layout scopes, six per-state sorts and eleven
column IDs), with no extra requests, row hydration or page-local ordering. Score defaults use the existing
unavailable reader and recovery without score preparation or vote reads; chronological paging keeps its existing
20-row default and 100-row maximum. Settings writes only dirty shelf fields through the existing versioned command.

### Cost: Settings Collection owner window, privacy and type defaults

- Touches: Settings owner inventory is one signed-in `GET /v1/collections?curatorAccountId&ownerManagement=true&limit=20` with the exact cursor. Privacy is one `PATCH /v1/collections/{id}?ownerManagement=true` of the frozen original plus one independent FULL owner GET. Type defaults are one private type-index GET at limit 20 with the exact cursor, plus the existing optional label batch for that page.
- Bound: one 20-row owner window (first Collection ID wins); one 20-row type DTO, eight predecessor coordinates and one staged target; command and current-read each keep a ten-second deadline. Nested Collection directory, Collection update/point and type-index work stay with Library.
- Growth check: existing Collection privacy and Shelf type-defaults suites. Native examined-row evidence stays with Library Collection directory and type-index growth; Settings reports request and retained-coordinate bounds only.

## Finding a Like

The Liked collection only lists Subjects. Its owner can open the complete list of Likes on Subjects,
discussions and posts, even when the Subject view is empty. Keep exact posts distinct from their
discussion in both navigation and visibility edits. The owner list rechecks the selected record before
editing. If it changed or disappeared, refresh the list without recreating the Like. A same-tab return
to the same history entry and live reader restores the current page and selected row after a fresh
read. Retain at most 20 previous cursors in memory. A fresh visit starts on the first page.

## My uploaded media

`/library/media` reads one native `GET /v1/media` page for the admitted account and its opaque cursor. Sparse empty
pages retain their continuation; each cursor replaces the current page instead of accumulating history. The page
shows only the native purpose, state, admitted type and sizes, timestamps, disclosed container kind and action
advice. Listing uploads makes no automatic image requests. See the [private media visit](../../media/own-inventory/README.md)
for file inspection, optional image checks before removal and recovery of an unconfirmed request.

Inventory resume stays guidance unless the original browser composer still owns the matching reservation
identity and file; the Library never recreates or reuploads either one.

Browser admission uses the existing `library_entry.list` personal-library group; native `media.own`
authorization remains decisive when reading the inventory.

## Identifying work context

Personal and label shelves place supplied creator/release facts beneath the title in list, grid and table.
Keep the released role for every credit. On a cover card the conventional author and publication date stand
alone with their labels available to screen readers. Other roles such as Director stay visible. List, table
and detail views show the labels in full.
Only released list-presentation properties with item/time datatypes appear. Item names and localized destinations
come from the producer's disclosed item facts; empty labels have no destination. Gregorian year/month/day facts
use the shared precision-preserving date formatter. Missing facts, missing release metadata and unsupported facts
retain the existing type-only fallback. Context is distinct from Entry state, progress, dates and personal score;
it neither enables score sorting nor interprets a semantic fact as a vote.

Keep identifying context beside the mandatory title, independent of optional personal columns, and show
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
query another work to fill a gap. [Kernel owns the attachment and its limits](../../../../../services/kernel/src/library/performance-contract.md).

## Following private edges

List recovery uses the collection GET; point read/write always call `follows({ targetId })`. FULL pages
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
