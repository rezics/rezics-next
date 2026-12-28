# Collection membership, order and disclosure

A reader can save one link in Favorites and place it twice in a curated Collection, with different
notes. Removing the saved link leaves both placements intact. A dynamic list of matching Subjects
can show the work once without creating a third placement.

## One Collection abstraction

Each Collection has a stable identity. The owner chooses what to include, who can see it and how to present it.
A Book, a game, a Series, a Post, a Thread, a Realm, a Zone, a public Conversation or another Collection can
occupy the same list. The [resource contract](../architecture.md#reusing-the-common-index) determines the native
target. A Post can refer to any number of Subjects, including none. Its membership is independent of its topics.

**Save link** ensures one membership in the reader's built-in Favorites for that exact resource. Saving a
reply and saving its discussion are independent choices. **Link saved** indicates membership in Favorites only.
New links start private. Saving again keeps the position, audience and note. **Remove saved link** removes
the membership. If it has a private note, confirm before deleting both. Curated occurrences stay intact.
An owner can share an individual save from Favorites or Record visibility. **Copy link** places
the current resource address on the clipboard. The [Favorites owner](../../services/kernel/src/content/private-favorites.md)
controls private membership, disclosure and removal.

**Add to collection** creates an ordered occurrence in the selected manual Collection. Each occurrence
has an ID, a position and an optional curator note. Confirm the destination audience before adding it.
Retrying the same command recovers the original one. A delegated editor acts on those
placements and receives no authority over the reader’s private saves. A Collection can point to a different
Collection as one item. This copies no members or grants and never expands its children automatically.

The native owner checks visibility on every use. A withheld resource has no public caption, card, link,
occurrence, export row or contribution to an authorized count. Private management can retain an unavailable
row with the owner's note and removal controls. A directory that lacks enough evidence to give an exact
authorized count omits the number. Private editor totals count stored placements. Visitor view uses the
disclosed population, including for the curator. Readers can follow the current
resource from an ordinary membership. Citations and hosted chapters retain their own exact version selectors.

Dynamic membership derives unique Subjects from native facts or an authorized published output. Catalogue
predicates operate on the Subject projection of a mixed Collection. Sorting or grouping the presentation
does not change stored occurrences, order, private records or publication. Canonical browsing can combine
matching originals into one card while each original remains available to reverse a catalogue merge.

The Collection identity ties together its curator, title, description, visibility, follow target,
Zone mount and schema.org `ItemList`. One members service and its shared page serve curated lists,
Everything, state and Liked with shared filters, sorting, summaries, cursors and actions.
[Presentation and editing](collection-presentation.md) owns the fields and operations. The Web
layout can be grid, list or table. The presentation kind can use an owner-selected or derived Type.
Neither choice changes membership, member Types or permission.

## Built-in membership

| Collection | What qualifies |
| --- | --- |
| Favorites | One manually saved membership per exact resource. The owner may share an individual save. |
| Everything | A live explicit state, nonempty private annotation, reviewed provider observation, effective live label assignment, retained non-retired progress session or retained non-deleted Copy. One surviving input suffices. |
| State Collections | A current explicit state matching the accepted `(profileId, stateSetId, stateId)`. |
| Liked | The owner’s current Content `like` or `love` reaction to a Subject. Switching between the two keeps membership. Clearing or changing to another reaction removes it. |

Everything lists distinct Subjects. An abandoned or completed session still counts as retained history.
A note or priority qualifies through the native entry family. A label requires a live assignment and
parent. An empty shell, label definition, trash snapshot, Follow, curated placement, score, reaction
or published-log snapshot alone contributes nothing. Clearing one source preserves every other one.
[Personal records](records.md) owns what each fact means.

A live entry, retained Copy or session with an accepted pin establishes an in-use state set and its
sibling views, including empty ones. Labels and deleted snapshots support none. No guessed Type or
digest ordering supplies historical meaning. [Owner state-write order](records.md#owner-state-write-order)
resolves conflicting status choices after a merge.

[Liked](liked.md) is private as a Collection even when a Like has a [public audience](visibility.md).
Votes and reactions to threads or posts stay out of the Subject list. Content owns the
[reaction adapter](../../services/kernel/src/library/liked-source.ts). Copying into a curated
Collection creates independent occurrences. The adapter and
[logical identity](../../services/kernel/src/library/builtin-identity.ts) alone provide no evidence
of complete pages, current disclosure or a positive reaction-only journey.

## Logical identities and canonical browsing

Built-in IDs depend on the owner and built-in key, independently of localized labels, release digests
and materialization. Every account has a logical Everything and Liked, including genuine empty
`200` pages. State discovery is read-only and private by default. State identities remain pinnable.
An explicit owner rename takes precedence over localized built-in titles. Dynamic responses omit
curated counts, creation and update times, order epoch and occurrence fields.

The first authorized write that materializes the Collection changes logical revision 0 to revision 1
atomically with native resource grants and the account fence. Denied writes leave no storage.
Opaque references support discovery. Every read still requires native authorization.

The [owner query plan](owner-observations.md#native-candidate-support-and-complete-observations) uses
one private candidate and support directory across built-ins and eligible owner queries.
It helps locate candidates. Keep exact facts with their native owners and avoid membership caches
per built-in. Missing support coverage yields preparation or readiness, never a false empty page.
Check current membership and disclosure, including deleted label parents, to reject stale positives.

## Lists in Web

The Lists start at `/collections` keeps [public discovery](../../apps/web/src/library/public-collection-discovery.md)
anonymous. The scoped search covers public Collections. Opening a pasted list or entry uses the site's link parser
and the current locale. Only the Collection ID, optional exact occurrence and layout enter the destination.
Do not forward pasted URLs, use a server lookup for arbitrary links or treat a valid address as access.

**My lists** at `/collections/mine` requires sign-in. It uses the same account and operation checks,
private page read, title-prefix search, pins, layout and continuation as **My collections** in Library.
Show manually arranged Collections in their native order. The owner's current window can contain
only built-ins or rules and still have a next page. Do not scan for a fuller page or infer a global count.
Library still offers its full directory. A list opened from **My lists** can return to the same page
and layout, including after creation, editing or a refused read. The directory checks the current
account and fresh rows before refocusing the exact list. A newly created guide might fall outside
that page. Keep the page in that case and return focus to **New list** if it is available.

A title search and its cursor stay off guide and creation links. One same-tab visit remembers the
directory for the same viewer. A new tab or discarded visit gets a clean My lists link. Browser Back
can still reopen the original directory history entry. On a dedicated Lists site, a legacy Library
return falls back to My lists without transferring the query to Main. Choosing Library directly
still opens its own directory.

Creation uses its own operation admission, independently of public discovery. Opening **New list** from
Lists returns the newly created Collection to this workspace. Keep each draft in its current viewer
lifetime. Staying after a departure prompt retains the draft. An uncertain command must recover its
original result before submitting a different intent. A discarded draft cannot be reopened from a link.

## Curate exact occurrences

### Save and reopen a chapter plan

A Chapter can occur at entry 1 in a volume and entry 7 in a bilingual edition. A list can also
visit one placement twice. Each stop is an ordinary curated member targeting the Chapter. Its
optional [destination](../../packages/operations/src/resource.ts) names the Context, holder and
exact chapter statement. Preserve a chosen series with its membership statement and a language
with its publication statement when known. The label language alone says nothing about the
language of the text. A retained screen comparison names the Episode or Movie and its exact
cited adaptation statement. Keep the curator's reason in the member note.

Review one to thirteen ordered picks with `POST /v1/collections/plan-preview`. Supply
`plan` entries with `subjectId` and `destination`. Each result echoes the proposed Chapter ID,
even for a withheld or invalid placement. An unavailable destination has only its state.
After confirmation, send the reviewed array, optional notes, title and private visibility to
`POST /v1/collections`. Creation rechecks every pick and saves all occurrences together.
Retry an uncertain write with the same inputs and idempotency key. Use the returned Collection
ID to read back its members and their new IDs. Retry an interrupted read separately.

The [Catalogue reader](../../services/kernel/src/semantic/chapter-destinations.ts) resolves
the current location and localized holder title for the current audience at spoiler level zero.
An unsupported comparison loses its origin and sets `originUnavailable` on a still-readable
placement. A missing placement stays unavailable. Show the affected step and offer reselect
or skip. A hosted Read action needs its own current Reader check. Never infer a translation,
substitute a neighboring chapter or use an earlier title as proof of access.

Adding a member can include a destination. On a member note update, omit `destination` to keep
the location, send `null` to remove it or provide a new locator for the same Chapter. Include
the observed Collection revision in `If-Match` for either location change. Read the new
revision from `Library-Collection-Revision` or reload the Collection. The member ID and
destination survive reordering and transfer to another list. A new occurrence starts without
the previous occurrence's decisions. Publishing a guide shares its approved notes and currently
disclosed destinations. Review its audience and wording first.

[Adding a reviewed comparison](../research/product-visits/planmore.md) uses one
`POST /v1/collections/{collectionId}/members` per occurrence. Select one owner-managed,
private curated list with the current member creation action. Recheck the reviewed
edition windows before starting. Send the exact Subject target and destination with
`If-Match` and omit `after` to append. Advance only on a member receipt with a newer
`Library-Collection-Revision`. A repeated placement needs a new key. An uncertain
request keeps its key, target, destination and input revision. Pause on a conflict
and review the same list again before adding only the unconfirmed remainder.

A direct owner with Collection read and update access can see `collection.reading` on the
private curated detail. A direct plan starts at its first member. Resolve `currentMemberId`
through `GET /v1/collections/{collectionId}/members/{memberId}?ownerManagement=true` even
when it lies beyond the first page. A missing member requires a new selection. To change
one step, PATCH that member with the observed Collection revision in `If-Match`, the
`readingRevision` from the detail and a `choice` of `current`, `done`, `skip` or `clear`.
Choosing current replaces the pointer and clears that step's previous mark. The other choices
clear the pointer only when it addressed that step. A conflict calls for another read.
Only reading state advances. No list revision, hosted bookmark, completion history or
another reader's progress changes. Public reads, delegated reads and new copies omit these
private decisions. Transfer clears the source step's private mark.

To [finish and choose a return point](../research/product-visits/nextplan.md), send
`choice: "done"` on the current member with `continueAtMemberId` naming one different
unmarked member of the same list. Use the original occurrence IDs, even when both steps
open the same placement. The owner checks both subjects and exact destinations during
preparation. The revision guard requires both live members, the same pointer, no mark on
the destination, and both observed revisions. One transaction marks the source done,
sets the marker and advances only the reading revision once. Reuse the request key for
an uncertain result with identical input. After a conflict, reload and choose again.
Without the extra field, completing the current step still clears the pointer.

### Reading club schedules

The [schedule editor](../../apps/web/src/library/collections/editor/reading-schedule-editor.tsx)
changes one draft occurrence through the ordinary curator-note operation. A schedule is a
[plain-text note convention](../../packages/operations/src/reading-schedule.ts).
The first line is `[readalong 2027-01-12] Chapter 2`. Use a valid four-digit Gregorian year,
month and day, a space after the bracket and a nonempty single-line stopping point. Subsequent
lines hold the optional prompt. The entire note shares the 1,000-character limit. Unrecognized
notes remain ordinary text. A chapter label can describe an edition or a reread without claiming
a catalogue placement. Reordering a member carries its schedule. A private copy of a public
selection starts with blank notes, so a second group can set its own pace.

A date gives a reading deadline in the reader's local calendar. It never unlocks a prompt.
The [reader](../../apps/web/src/library/collections/reader/reading-schedule.tsx) shows each
chapter and date and lets the reader reveal the prompt independently. Keep prompts out of
page-finder results and page metadata. This is a spoiler courtesy. The admitted note remains
available in full through the API and note-bearing exports. Only the existing Collection and
resource checks grant access. A shared entry link conveys neither the reader's place nor their
Library state. It creates no group, invitation, attendance record or discussion.

**Schedule** can also link a REZICS Thread or one Post in it. Insert a space and the
lowercase Thread UUID, optionally followed by `/` and the Post UUID, before the closing
bracket. [Local parsing](../../apps/web/src/library/collections/reading-discussion.ts)
keeps neither the title slug nor the reader’s cursor and private returns. The IDs are
part of the admitted note. Do not put private invitations in this field. Only the
destination can decide whether someone may read or join the discussion.

**Next reading on this page** focuses the earliest visible date on or after today,
breaking ties in display order. **[Reading dates](../../apps/web/src/library/collections/reader/collection-public-reading/reading-calendar.tsx)**
uses an independent public member read from a chosen day, initially today. Offer it
also on paginated public guides without a visible date. Ignore the reader’s page,
filters, temporary sort and personal progress. Follow a supplied continuation even
on an empty page. A changed or expired window restarts from the requested day.
[Cost and cursor](../../services/kernel/src/library/cost-collection-reads.md#public-reading-dates)

Open the exact occurrence again to see current plans. Removing the entry or changing
access can make that address unavailable. Never substitute a sibling. Its
[calendar download](../../apps/web/src/library/collections/reader/collection-public-reading/reading-download.tsx)
contains one transparent all-day event with title, stopping point and the occurrence
URL. Its identity survives a date edit. The file contains no prompt, discussion,
attendees or alarm. A saved copy does not synchronise or send an RSVP.
[When a club needs a meeting service](../research/product-visits/clubagenda.md)

#### Shift several deadlines

In **Edit → Shift dates**, choose up to twelve scheduled occurrences on the
current editor page. A selection on that page supplies initial checks for
eligible entries. If more than twelve readings are available, **Clear selection**
inside the dialog resets those checks without changing the editor selection.
Use the position and chapter to [leave a repeat in place](../research/product-visits/shiftmeet.md).
Choose a whole number of calendar days earlier or later. Preview the old and
new dates and any items sharing a resulting day. Other pages are outside the
overlap check. Malformed headers and unavailable targets are skipped.

**Apply to draft** changes only the date in each selected note. **Save collection**
writes the ordinary individual edits. If the save stops after two changes, those
two may already be public. Review outstanding edits against the current collection
after a conflict. Readers can compare a saved plan. No one receives an invitation
or an update to an imported calendar.

#### Preparing for one reading

Keep a [participant’s question](../research/product-visits/clubdesk.md) with
one public guide and occurrence. **My progress and question** saves only on
explicit action. [Local session operations](../../apps/web/src/library/collections/reader/collection-public-reading/session-notes.ts)
hold up to 12 across guides in this browser. Each stores the guide and entry IDs,
target family and ID, guide and item titles, chapter, day, completion and up to
500 characters of personal text. Anyone using the browser can see them. Clearing
site data loses them. Keep these answers out of guides, prompts, links and calendars.
A reader can [reuse their question](#reuse-a-saved-question) in a separate private
draft by explicitly adding the text to their own note.

**Saved readings** lists snapshots by saved day, even before today. Check one
exact public occurrence on request. A missing reading leaves its local copy
available. A failed check can be retried. Open the current reading and explicitly
save to accept changes. Preserve completion on a date change, clear the proposed
checkmark for a changed chapter and keep a changed target separate. Nothing
here writes Library progress, confirms attendance or joins a discussion.

#### Carry one preparation between browsers

[Review a private copy](../research/product-visits/clubcopy.md) works on the
current draft or one earlier browser save, including a withdrawn entry.
The [version 1 file](../../apps/web/src/library/collections/reader/collection-public-reading/session-file.ts)
is UTF-8 JSON up to 64 KiB. It contains one saved-reading shape with the
question omitted unless the reader opts in. Leave the host’s prompt, account,
discussion, calendar and navigation data out. A download request never evicts
a save or marks a draft as saved.

Lists accepts a file even in an empty browser. Inside Reading dates the guide
must match. Preview locally before checking the public guide and occurrence
by ID. Check again before writing. Use the live typed target and current
assignment. Stop on lost access or a different target. Review intervening
changes to the assignment or local save. A date change can retain completion.
A changed chapter can take only an explicitly selected question. For an existing
save, append only a new question to the same current assignment within the
500-character limit. Keep the local completion. Never replace another reading
to make room. A file confers no authority and future edits do not update it.

#### A calendar for selected readings

In **Reading dates**, check up to 12 entries across date pages, then **Review plan**.
Choices last until dismissal or navigation. Review and download each check the
[public schedule](../../apps/web/src/library/collections/reader/collection-public-reading/reading-plan.ts)
again. Download stops for a changed selection or a failed read. Review a moved date,
retry an interruption or uncheck an unavailable reading. The file uses the same
all-day event per occurrence as the individual download, ordered by day.

Opt in at download to remember one plan per guide in this browser. Anyone using it
can compare or forget that plan. Keep only selected IDs, titles, chapters and days,
the comparison range and visible occurrence IDs in it. **Compare saved plan**
offers newly visible readings separately. A skipped reading is not a new one.
Replacement needs another explicit choice. Forgetting leaves imported events intact.
[What an imported calendar can miss](../research/product-visits/clubcalendar.md)

#### Evidence behind the schedule

- [Bookclubs meeting setup](https://help.bookclubs.com/support/solutions/articles/39000026565-how-to-create-a-book-club-meet)
  pairs material with a meeting date. Its [discussion guide](https://bookclubs.com/blog/how-to-run-an-online-book-club-discussion)
  recommends identifying chapters before opening a thread. Use the date and section together.
  Leave venues, invitations and the group's attendance outside a public guide.
- [The StoryGraph readalongs](https://roadmap.thestorygraph.com/changelog/readalongs-)
  separate forum target dates from progress locks. [One host](https://app.thestorygraph.com/readalongs/143bac0d-9d79-4a29-8a1e-73e34283f1f6)
  explicitly avoids those locks for different editions, audio and rereads. We chose reader-controlled
  disclosure because a finished book cannot identify which scheduled reading someone has reached.
- [BookWyrm's List and ListItem source](https://github.com/bookwyrm-social/bookwyrm/blob/99ffe50c970826ea2398139cfecfe9658477e847/bookwyrm/models/list.py)
  orders approved entries, derives their audience from the list and makes each edition unique
  within it. Keep audience and order with the guide. Edition uniqueness would collapse two
  meetings on the same text. Its group editing rules would also assume a separate membership model.

### Paste Edition links

The owned private curated list editor previews up to ten pasted REZICS Edition links in input order. It reports
invalid links and redirects and offers only exact canonical Editions for selection. A repeated link remains a
separate selectable occurrence. The existing single-member append accepts a quoted Collection revision in
`If-Match` for this flow. A fresh conditional add requires the same current private curated destination, its
current curator and an exact Subject identity. The receipt returns the resulting revision in
`Library-Collection-Revision`. The next selected append uses that revision. An uncertain append replays its
original key, credentials and operands before any later selection proceeds.

### Select from another public Collection

A signed-in reader can select up to ten exact occurrences from a current public static curated Collection,
review the selection, and create a private Collection. The selection is ordered by the native source. Repeated targets
with separate selected occurrence IDs remain separate. The reader supplies the new title. Each note starts
blank. During [guide adaptation](../research/product-visits/guidecopy.md), the reader can write up to
1,000 characters per selected item. These become ordinary notes on the new Collection and follow its
audience if shared later. A fresh selection never imports a prompt, personal record or earlier note.

The Web preview pairs each current reading with the student's draft. On a refused revision, reload the
source and compare the new page with the selections in this visit. Keep the draft with the exact occurrence
and typed target. Show changes to its page position or note. An unmatched selection blocks creation until
the reader removes it. Keep their own text available for recovery without showing the earlier source note.
Preview again before creating.

**[Review guide changes](../research/product-visits/guideupdate.md)** opens on a saved private
adaptation. Each new copy records its source revision and up to ten ordered pairs of original
and destination occurrence IDs. Separate internal digests detect changes to a source note
and its disclosed destination without saving the wording. Review reports `destinationChanged`
even when the resource and note still match. A renumbered display or translated label alone
leaves the locator unchanged. Plans with only guide attribution keep their link. Never infer a pairing from a book,
question, title or position.

Show surviving readings in current guide order with their original selection numbers. Compare
the current prompt with the reader's latest saved note. Indicate a changed prompt and any
reversal among surviving readings. A removed or withheld reading has no current title, source
note, identifier or replacement. Keep a separately readable personal note in the old plan.
If the reader removed their own occurrence, the public reading can be chosen again with a
blank note. Other readings come from a separate window within the same review. Follow its
continuation even on an empty window. A partial selection cannot establish when they appeared.

Choosing a matching occurrence carries the reader's note into the new preview. Combine up to
ten choices in the guide's native order and edit them before creating a **new private list**.
The old list, including its own order and extra entries, stays intact. The comparison never
writes to either side. Reopening the new list starts a comparison against its own selection.

Preview and fresh confirmation use the current anonymous and reader disclosure for the exact source revision and
selected rows. Confirmation verifies the preview against a fresh bounded source observation before entering the
destination transaction. A copy retains the admitted destination with each new occurrence.
An unavailable placement requires a new selection. An independently readable location can
survive lost adaptation evidence without carrying the old rationale. Withdrawal before
that observation refuses the copy. The ordinary creation transaction writes
the private Collection, new occurrences and their correspondence together. A replay under current creation authority recovers
the original result from the same credentials, operands and key.

Only the destination curator's current point read can show the source link and its current title, after anonymous source
disclosure is checked again. The optional review requires the curator's own private destination.
Recheck reader and anonymous source access and live member disclosure. Bind continuation to
both revisions. Source withdrawal conceals the attribution and leaves the independent Collection
and its editable members with their owner.

#### Reuse a saved question

In **Review guide changes**, choose the readings and preview the new private
list. For a [repeated reading](../research/product-visits/guidecontinuity.md)
compare the original selection number, current assignment and editable note.
**Review question saved in this browser** shows the [local preparation](#preparing-for-one-reading)
for just that visit. On a shared browser check whose question it is. **Add to
my note** appends the text on a new line. Undo the addition or edit the draft
before creating the list. Returning to selection keeps the edited note. Only
creating the new list sends the text as an ordinary note. Anyone the reader
later shares the list with can read it.

Offer this only for a surviving pair in the admitted preview. Match the public
Collection, occurrence, typed target, chapter and day. A changed prompt can be
reviewed. If the chapter or date changed, revisit the reading and explicitly
save the revised assignment first. Skip changed or unavailable destinations,
extra readings, blank questions, duplicates and scheduled notes. Never create
a schedule from an answer. Keep the entire note within 1,000 characters.

Before revealing or appending, repeat the owner comparison and check the local
save again. A lost comparison hides the source and leaves the personal draft
recoverable. Reopen the preview for a changed local answer. Leave both existing
lists, the browser save, completion, private reading marks and discussion alone.

### Preview, publish and discover

**Preview this page** shows the current draft title, description, intended visibility and the remaining
entries on the loaded editor page. Reuse the existing member rows with their complete available notes.
Withheld items remain unavailable. Closing the preview keeps the editor and returns focus to the opener.
This view has no publishing action and makes no public disclosure claim. After saving, **Visitor view**
shows only the admitted anonymous page. **Copy list link** there shares the canonical Collection URL
without an editor, cursor, filter or private return address.

The owner preview respects draft occurrence order and removals, with the reader’s released
presentation and cover ratio fallback. Removing a preview occurrence leaves the configured cover
and mixed presentation intact. Public ranked reads use one complete current publication for
occurrence IDs, order, description, covers and notes. Rows link to the exact Collection and
occurrence fragment.

Public discovery keeps canonical filters and cursors in the address. Search matches, orders and
pages the results. Commerce supplies only current public summaries. A readable unlisted Collection
can be followed. A Zone mount grants no access and unmounting leaves the Collection intact.
[Collection Source](collection-source.md) owns mounting. [Portability](portability.md#collection-exports)
owns export visibility, scope and limits.

### Share a public occurrence

Sharing from a public curated occurrence links to the Collection ID and exact occurrence ID in the path.
The visit reads the current live occurrence and its resource under anonymous admission. It then rechecks the Collection
and exact member before returning the row. Each occurrence keeps its own link. The landing displays that
occurrence's note once as part of the row, with any [scheduled prompt](#reading-club-schedules) folded. Inspect opens the other member details. The landing
carries its exact address through resource return and reads one occurrence without paging or a retained cursor.
The Collection title links to the ordinary list.

Unlisting, withdrawal, deletion or lost source disclosure conceals the exact landing under the same anonymous
policy for every reader. The response is private and no-store. A restored document repeats admission before showing
the occurrence again.

When opening a work from an unfiltered public guide, **Back to collection** and browser Back
return to the original page and focus the same occurrence after a fresh read. A curator may
have moved it while the reader was away. If that page no longer contains the occurrence,
including after a cursor restart, **Find this entry in the Collection** opens its current
surroundings. Keep the supplied page links usable even on an empty page. Never select another
copy of the work or search successive pages for the missing one.

That action and the same link on the exact landing each request
`GET /v1/collections/:collectionId/members/:memberId/context` under the same anonymous public admission.
Only the Collection ID, occurrence ID and optional display layout go into the localized Web link.
The request runs on activation. The missing-entry message alone establishes no visibility.
The ordered window contains the exact occurrence and up to four live positions on each side, using the existing
curated order index. Current source admission can omit neighbors. When only the requested entry
remains visible, show its complete note without assigning it first place. A reader can open the
previous or next visible entry within this window. Each link opens the neighboring occurrence under a
fresh point read. Without a visible neighbor, offer the ordinary list without claiming it has ended.
The read releases its Collection snapshot
before resolving targets, then revalidates the Collection, order and exact bounded rows. A missing or
undisclosed anchor conceals the whole window. Any ranked publication reader needs the exact occurrence in its
currently selected complete publication. The installed dynamic publication reader exposes Subjects and has no
occurrence IDs, so those addresses receive the same concealed result.

The [occurrence-sharing study](../research/membership-and-ownership/sharing-placements.md) examines this
case from the reader’s side.

### Native occurrence boundary moves

Move one occurrence through `POST /v1/collections/{collectionId}/members/{memberId}:move`.

| Placement | Body |
| --- | --- |
| End of the Collection | Omit `after`. |
| Start of the Collection | Send `after: null`. |
| After a specific occurrence | Send that occurrence’s ID in `after`. |

Reject unknown keys, malformed IDs, a null body and numeric or boolean `after` values.
Preserve the command kind and digest inputs for null and string placement, including replay.
Keep the omitted field distinct in transport, receipts and retries so the move targets the end.
The native first/last neighbor seek excludes the moved occurrence, including singleton, already-terminal and
duplicate-subject cases. Existing authorization, owner/partition fences, no-effect evidence, session recording and
bounded order placement/repair remain authoritative. There is no global rank, scan or new index.

The curated editor offers explicit immediate Move to start/end actions for a disclosed occurrence only when
`collection_member.move` is exposed and current edit authority is available. Save or cancel metadata/member drafts
first. Arrows and dragging retain their staged loaded-page semantics and later-page first-row guard. One captured
occurrence, placement and immutable idempotency key blocks competing writes until resolved. An uncertain result
retains that exact request for explicit retry. Page, authorization and actor changes fence its use. A definitive
refusal offers a current-page/access read before another move. A confirmed move refreshes one bounded native page
through the page callback, with only the source's existing one-time stale-cursor restart. A failed refresh retains
the acknowledged move and offers read recovery without issuing another mutation or claiming its global location
has been loaded. Intervening pages are never fetched.

For a move or copy between Collections, [placement browsing](../../apps/web/src/library/collections/editor/collection-placement-journey.md)
owns destination and anchor selection, exact occurrence review and native transfer recovery. Keep
only the current page and one previous cursor. Previous steps back once. Restart explicitly reads
page one. [Bulk operations](bulk.md) distinguish selected rows from the complete filtered source.

## Subject applications

An application associates an existing Subject with a target for a stated purpose in a specific scope.
A personal application belongs to the account and targets one Subject. The holder can read, apply
or remove up to 32 values per target through the personal entry API. Account erasure removes them
with the other private facts. A Collection application belongs to the Collection and targets one
curated occurrence. A [Knowledge association](../knowledge-workspaces.md#subject-associations)
belongs to a document revision. Semantic’s Global and community editorial contexts own adopted
Subject statements. Each owner admits changes and records the actor. A released property can
restrict accepted Subject Types.

A Collection editor may apply a readable Subject to one active member and remove that application independently
from the member. The same member and applied Subject form a set. Reordering a member preserves its applications.
Removing an occurrence hides its applications immediately. Undo restores the same occurrence with its retained
applications. Physically purging the member removes its applications. A new occurrence starts with no applications.
The same Subject may be applied independently to another occurrence of the same work. Dynamic results have no
member occurrence. A Collection-scoped filter selects matching live occurrences and preserves their curated order.

Read permission for the Collection and for both associated Subjects applies to each result. The display of an
application never confers access to either Subject. Each member admits at most 32 applied Subjects. A filtered page
uses an index keyed by Collection, applied Subject and member order, reads at most one page plus a lookahead, and
may examine only its admitted range. A keyset cursor binds the Collection, applied Subject and current Collection
revision and order epoch. Writer and retaining lifecycle work is bounded by the affected occurrence count times the member cap.

Place the applied Subject picker before the member window. Its independent cursor searches associations with an
exact Subject. Keep this separate from jumping to a visible occurrence or searching the owner's Collection titles.
After selection, focus the matches and let the owner reopen the picker to change the Subject. The applied Subject
stays selected while the owner drafts a new search. Each result identifies its own occurrence.
An empty page with a continuation still offers the next page. Retry repeats the same request. On the current
Collection page, locating a match focuses only that visible occurrence and offers a return to the originating
result. The selection, cursor history and focus targets stay local to the view. Subject links carry none of them.

## Indexed filtering and disclosure

Use the released cross-Type facets when a filter specifies no Type. Applying or clearing a filter
preserves that absence and the rows’ own released Type labels. Reject a requested read if any
predicate group is invalid, if it exceeds 64 supplied facet values before deduplication or if it
repeats a range, even identically. A correction removes whole rejected groups and preserves complete
accepted groups. Clear removes all predicates. Keep the original address, exact accepted values and
unrelated context inspectable. Label hints affect display only. A changed predicate resets the members
cursor.

[Filtered lists](../filtered-lists.md) owns grammar, matching and complete indexed observations.
Evaluate a complete identified catalogue or private owner observation. Admit source, filter and order
together. Choose a page-bounded direct plan or a prepared result built in bounded durable steps.
If neither fits, return `422` before enumeration. Derive actual allowances for each plan, including
metadata, native authority, label parents and background preparation. There is no universal
candidate multiplier or 256-key limit.

Preserve same-statement qualifiers, declared units and unknown under NOT. For owner state, NOT includes
subjects with no entry. Missing catalogue evidence cannot prove a property. Every positive, exclusion,
order and displayed field still requires current native authority. Healthy catalogue freshness is at
most 60 seconds. A lag over five minutes requires a readiness response. Privacy reductions take effect
immediately and owners see their writes on the next read.

Private facts stay out of public indexes, text, totals, facets and Subject membership projections.
Eligible dynamic Collections stay private until explicitly published. Their published output can
show authorized Subjects while keeping predicates and private inputs concealed.
Only public membership contributes to public listing counts. Public and unlisted reads recheck each
Subject. Never derive totals or facets over unchecked candidates. A Follow or Zone mount confers no
access. Hidden private identities and unknown ones share a missing response.
[Record audiences](visibility.md) and [credential handling](visits.md#destinations-and-actions)
remain independent of Collection visibility.

### Complete pages and preparation

A common members page must be full or demonstrate final exhaustion. Sparse matches require finite
preparation to reach useful results. A rejected raw window cannot count as a short successful page.
Collection list and detail reads create no headers, grants or repaired indexes. A derived index can
be prepared by bounded durable work.

- The [chronological shelf](../../services/kernel/src/library/shelf-contract.md#default-producer-composition)
  can run the guarded initialization command after owner admission and an indexed probe shows an
  uninitialized or missing gate, before its final repeatable-read checkout. Only actual initialization
  creates a command receipt, advancement event and bounded backfill intent. Warm reads do none of this.
  Three owner-input existence checks establish empty readiness. Incomplete nonempty generations remain
  unavailable.
- A [members GET](dynamic-collections.md#model-and-identity) can start an idempotent derived
  preparation and its work intent for the viewer, Collection, validated filter, order and accepted
  release and meaning. It writes no domain state, header, grant, event or receipt. [Continue](continue.md#http-contract)
  GET starts no work. The Zone POST protocol is separate.
- Accounts owns the [operational transaction](../../services/kernel/src/command/docs/operational.md#operational-transactions)
  and atomic intent with account, Access and gate fences. Use the same PostgreSQL client for DBOS
  transactional enqueue and DBOS recovery. No separate relay, queue, intent table, `runCommand`,
  `noEffect` or enqueue after commit can replace it. The
  [native reservation contract](../../services/kernel/src/library/members-preparation-contract.md)
  defines funding and remaining proof.

| Members result | Meaning and recovery |
| --- | --- |
| `200` | Current complete page, or genuine exhaustion with `{members:[],next:null}` for an empty final page. |
| `202` | Committed retained work only. Return JSON `{preparing:true}`, `Retry-After`, private and `no-store`. Retry the same validated URL and cursor. No rows, next cursor, operation ID or partial data. |
| `422` | Unsupported plan, refused before enumeration. |
| `503` | Required runtime, source authority or work unavailable. |

[Lifecycle and cost evidence](lifecycle.md#acceptance-and-cost-evidence) separates required behavior
from the available measurements.
