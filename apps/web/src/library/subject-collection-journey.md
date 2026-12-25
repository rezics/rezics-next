# Subject Collection journey

A Subject reader inspects the public Collections that contain this Subject, continues through later public pages,
opens one disclosed Collection, returns to the same reader, and adds the exact Subject to a later owned curated
Collection. The existing Library slot is the only owner of this list and chooser. Collection editors, saved-query
managers, discovery feeds and publication remain their own journeys.

## Placement on Subject pages

Work pages for books, games and anime share one **Collections** trigger for shelf state and lists.
Include the current state in its
visible and accessible name when this is the primary action. Keep a genuine Read or Resume action first
when available, including for guests. Other Subjects retain their direct state selector. The surrounding
overview owns the width and ordering of the controls. The panel names the exact Subject, including on compact pages and in a Zone.

A recording or composition calls this same trigger **Playlists and collections**. Listeners can include a
song before identifying any recording. The collection keeps the chosen Subject, order, notes and repeated
placements even if none of the items has audio. See [playback](../features/catalogue/album-track-reader/README.md#playback).

Visitors see the same **Collections** trigger where admitted. Subjects with a separate status selector
show **Add to library** in its place for guests. Only activation opens the account dialog naming this
Subject. Keep the validated Subject, Realm, view and cursor for sign-in and account creation. Use the
canonical Subject address when the current address is unrelated or unsafe. Dismissal returns focus to
the chosen action. After sign-in, read the current account again and let the reader choose the change.
Never open a private chooser for a guest or queue a write across sign-in.

For a saved work, put Progress records and Your copies under its status in the panel. Also keep both
destinations in [status management](README.md#manage-one-subjects-status). Each destination has its own admission. Keep the Subject filter and pass the validated reader
address to Progress. If there is no status management path, expose the links under More library options
in the panel or directly on the page when the panel is unavailable. Public Collections can still open
inline in the panel or independently for visitors.

## Like

On non-account Subjects a signed-in reader can open Collections even when the owner list is unavailable.
Read the current viewer’s exact Subject Like on opening. **Add to Liked** uses the displayed default.
Explain public disclosure before saving. A filled heart shows the stored audience and offers removal.
The reader can edit the audience from **Record visibility → Liked** or use the
[secondary action](../../../../packages/ui/secondary-actions.md) on the same control.
Closing the panel preserves pending writes. Require a fresh read after a lost acknowledgement.
An unresolved read cannot authorize a new Like.

Both audiences feed the private [Liked view](../../../../docs/library-liked.md). Like uses the existing
Content commands and readback independently of votes, ratings, status and curated visibility. Neither
changing an audience nor removing the reaction edits a curated occurrence.

## Public list

`GET /v1/subjects/{id}/collections` remains the native authority. Each explicit page requests **L=20** rows
(`pageQuery` default 20, cap 100) and an opaque cursor of at most **C=4,096** characters. The FULL page supplies
`collections`, `next` and `count:{value,exact:true}`. Web copies that exact count when `exact` is true and `value` is
a safe integer ≥ 0; missing or invalid count stays unknown. Unknown is never shown as zero or as this page's row
count. Public, unlisted and private meaning, curator projection and multiplicity come from that endpoint. Web does
not look up a private Collection to enrich a concealed public row, and it does not scan members or follows.

A valid `next` permits an explicit next request, including on an empty or sparse page. Exhaustion is `next=null`, not
`rows.length < 20`. A stale or invalid cursor retires the displayed rows and offers an explicit first-page restart.
A failed source read is not a successful empty list. Continuation is component-local; it is not stored in the Subject
URL, history state, metadata or share output. Public Collection return uses canonical Collection and Subject links
with the existing `subjectSlotReturnTo` selectors (locale, Realm, node, view, cursor, useful `slot=collections`).
From a Zone, preserve the current locale and exact Zone Subject through sign-in. Accept a single
`via` when the Zone visit parser admits it as a route inside that same Zone. An unrelated Subject,
external address or extra parameter falls back to the canonical Subject.

Previous reads only the retained previous cursor through the same native page reader. After page 1 → 2 → 3 →
Previous 2, that returned visit has no older frontier; Restart rereads page one. Public navigation rejects retired
callbacks before reading and allows one request at a time, independently of private chooser admission.

## Private chooser

Opening Collections starts the first owner read when the hydrated panel has no supplied page or
failure. Keep the GET form before hydration and require explicit recovery on failure. Show the supplied
visibility beside each choice. Keep destinations with unknown visibility available for inspection only.
Show the destination and who can see it before confirmation. Adding an occurrence inherits that Collection’s
visibility. Editing the Collection itself is a separate action in the Collection editor.
Freeze other choices during a write or uncertain outcome so the visible destination matches the retry. It keeps the current viewer, exact
Subject, selected page and native `next`. One owner list request (`GET /v1/collections?curatorAccountId=…`) returns
the current page. Dynamic and built-in identities are not curated write destinations: `membershipKind === 'dynamic'`
or a present `builtinKind` is refused; `membershipKind === 'curated'` is selectable. A missing `membershipKind` with a
reported non-negative safe integer `memberCount` is treated as curated because dynamic DTOs omit that field.
Zero qualifies. Missing, malformed or negative counts stay unknown in both the list and inspection.
They cannot establish eligibility. Ignore unrecognized membership markers. Titles never establish
eligibility and occurrence IDs are never synthesized.

The owner request uses FULL, owner management and an ordered three-member preview. Only a ready preview
with the exact matching disclosed Subject is positive evidence. It supplies no occurrence count. Show an
exact multiplicity only from the matching public row. Neither a missing match nor a pending preview proves
absence. A confirmed add is also positive evidence for this visit. Retire the destination’s old
member count in the current chooser and inspection. Suppress its prior public multiplicity on a
confirmed public add. Each fresh page supplies its own counts. Never increment a received count locally.
Keep the latest accepted occurrence link through a cancelled repeat in this visit, even when the new
occurrence falls outside the preview. Retire it with the chooser or a different personal context.

On a Subject, send its Type as `destinationType` on the owner read, including continuations. Kernel
limits this mode to the authenticated curator's active, manually managed Collections before paging.
The first window brings forward the two most recently updated explicit presentation matches and the
most recent mixed list from anywhere in that directory. Reserve at least one ordinary recent slot.
Continue by updated time and ID, binding the Type and skipping the promoted IDs carried by the cursor.
No other Type is excluded. The same private title prefix searches all eligible destinations in title
order without promotion. Send the search to Web in the request body. Omit it from the address, public
destinations and shared search.

Lead the four quick choices with up to two known placements, leaving room for a new matching
destination and a mixed list when present. Reveal the rest of the first page before offering Next.
Keep the list expanded while paging in either direction so a reader cannot skip hidden rows.
Use only the curator’s explicit presentation for Type preferences. A preview does not classify a list.

Carry the Subject's displayed date or original title into the choice and review when available.
Where titles coincide, distinguish the Collections by their descriptions or by distinct identifiers.
Selecting a row captures its id, title, distinction and visibility for review. Show the new occurrence consequence before confirmation. Cancel returns to the initiating row.
Send the reviewed visibility as `expectedVisibility` on the member command. Verify the reader and credential
against the current session. Kernel binds the visibility to the idempotency key and checks it under the
Collection lock before placement. On a visibility conflict, retire the old choices and reopen the private
search at the selected title. Require a new selection and confirmation even for a single match. After success,
show the receipt and destination link. The link requests the accepted member ID when supplied.
Keyboard confirmation focuses the receipt so Tab reaches Open.
Keep that focus through the list refresh. Cancel the transfer if the reader moves away while the write
is pending. Pointer confirmation keeps native focus. A second add needs a new selection and confirmation.
Paging, refresh or a later page response
cannot change that captured target or mint a replacement command key. Previous steps back once; Restart rereads page
one; Next consumes the opaque frontier. Closing the chooser returns focus to its trigger. Next and Restart expose the
list heading and do not move focus into an add action.

## Creation from a Subject

When creation and adding are both admitted, New collection opens the same form as the standalone
route. Keep the current Subject visible in the introduction. Preserve the separate audience choice,
draft departure warning and exact uncertain creation retry. Creation returns an empty Collection.
Only a subsequent confirmed add may place this Subject in it. Cancelling the add leaves that Collection
intact. The receipt supplies its identity even when the first owner window omits it.

## Received destination inspection

Decision: Inspect opens one exact curated row from the current admitted chooser page in a compact detail region;
Choose this Collection hands its supplied id/title to the existing selection review. Inspection uses only supplied
title, description, curator projection, visibility and reported member count. Missing curator or visibility stays unavailable
or unknown. The count describes reported members of that Collection, not capacity or this Subject's membership.
Visibility describes the Collection; adding creates an independent occurrence and publishes no private notes or ratings.

Reading remains available independently of member-create admission and CSRF. Opening, switching and closing details
perform no command or read. Selecting directly from the list dismisses the previous inspection so its
audience cannot be mistaken for the destination under review. Close returns to the same page's exact Inspect trigger; replacement returns focus to
the chooser heading. Page replacement, pending reads, read failures and private-origin retirement clear inspection
and retire its callbacks. The independently captured add target survives normal paging and refresh unchanged.
Inspection retains no off-page details and uses the existing page generation and private currentness checks.

## Member command

`POST /v1/collections/{collectionId}/members` with `{target: {family: 'subject', id: subjectId}}` adds the selected Subject. Duplicate Subject occurrences
remain allowed. Native admission, `collection_full` and `dynamic_membership_immutable` stay authoritative. An
uncertain command keeps its original viewer, credential, idempotency key and body. Explicit retry uses that sealed
intent only. Paging, refresh or choosing another Collection does not retarget it. A confirmed receipt updates only
the matching current slot and offers the exact Collection link plus return to the current Subject. A definitive
refusal leaves rich-entry, note, priority, privacy, diary and occurrence controls unchanged so the person can correct
the Collection choice. Selection and recovery never retry automatically.

Account replacement, sign-out, gate or access loss, and Subject or route replacement retire chooser rows, pending
public and private reads and local callbacks before any destination work. A public list may remain visible while
private state is withheld. Private chooser state stays in the active browser and is never embedded in public SSR,
metadata, history state or share output. Back and Forward restore only validated navigation selectors; an old
frontier that is no longer accepted offers explicit restart.

## Cost

Each public or chooser page uses one native list request. A typed chooser page uses the shared
display definitions cache to name all its Types together. The owner preview compares at most three
disclosed IDs per row. Pass only an exact positive match into the Subject interface. A non-Subject
caller such as Favorites does not request previews or Type labels. Only an explicit New collection opens the separate creation form and reads
its presentation options. The Like row separately uses one targeted
Content read per opening, with one readback after a confirmed write. Reopening starts a fresh chooser visit.
A confirmed add uses the existing one member command plus
at most one explicit bounded current-page refresh. There is no per-row hydration, total scan, automatic refill,
prefetch of all pages or accumulation of the account catalogue. Retention is the current public page, the current
private page and a bounded navigation descriptor: **O(L+T+C)** projected data, independent of total public or owned
Collections N. A true native total is supplied by its producer. Indexed producer work stays Commerce-owned.

Decision: browse visits retain the current page plus one previous cursor; Previous steps back once; Restart rereads
page one. Native page size is 20.
