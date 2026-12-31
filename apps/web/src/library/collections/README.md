# Read, compare and filter a Collection

[Library](../README.md)

A member may appear more than once. Keep the occurrence, curator’s note,
ordering, originating page and selected member together. For a Post with a curator’s note, show the note
with its position and keep the exact posting time in **Details**. Without a note the row also shows
the age of the Post. Club assignments keep their reading dates beside the chapter. Use the
[comparison contract](collection-comparison/README.md) for paired inspection and
[Collection editing](editor/README.md) for changing membership.

## Introductions

A curator edits the [three optional introductions](../../../../../docs/capabilities/library/collection-editor.md#introduce-a-curated-collection)
on the managed Collection. The header uses the ordinary document passage for the Description and
the exact Post reader for a selected About article. The article starts closed so the reader can reach
the list immediately. Keep the plain Summary in cards, directories and exports. Never fetch a member
or substitute a newer article to fill a missing field.

## REZICS Fic

Open [Fic](../fic/README.md) in Lists at `/collections?view=fic`. The shelf stores the reader's
version and progress. A reader can also place an exact protected Post in a manual private
Collection, with a separate audience check. Opening the Post still requires current access.

## Book series

[Review a series](../series-review/page.tsx) opens at `/collections?view=series` from Reading plan.
Keep the address free of files, titles and Library answers. A [series proposal](../../../../../docs/capabilities/library/reading-choice.md#check-a-whole-series)
uses book or edition Subjects. The [reviewer](../series-review/view.tsx) shares the local file
control and [selection order](plan/order.tsx) with chapter plans. It appends only confirmed
Subjects to the private Read next Collection. A chapter plan needs a specific chapter placement.

## Chapter plans

The [reader walkthrough](../../../../../docs/products/personal/collections.md#pick-up-a-story-in-your-edition)
starts in Lists at `/collections?view=plan`. The address selects the task only. It skips the public directory read. The work picker
opens the current catalogue, directory or public Worlds filter. A plan is an ordered set of
ordinary curated occurrences. The [native Collection owner](../../../../../docs/capabilities/library/collections.md)
checks a placement against the chapter, holder and Context for the present reader.

- [Choose chapters](../../books/reader/choose-chapters.tsx), a character trail, the active pair or ordered group of
  [edition entries](../../features/catalogue/README.md#keep-the-reading-order) and
  [After the anime](../../features/catalogue/manga-reader/README.md#after-the-anime)
  share the [save action](plan/save.tsx). Keep the edition, statement and chapter IDs together.
  Never use a displayed number, title language or appearance to fill in a missing claim.
  Reordering the same stops preserves an edited title for this viewer. A different order
  retires the previous command and preview. Changing the set of stops starts a new draft.
  **Club assignment** takes its text only from the reviewed comparison. The private title,
  account, internal coordinates and progress stay out of the clipboard.
  [Plan a meeting](plan/meeting.tsx) uses the paged Realm picker, then repeats the same
  public placement check for up to eight selected windows. Store just one offer per current
  browser reader in memory, with two edition choices and the assignment. Only a random
  handle travels in history state. The manager editor checks the reader, locale and Realm,
  consumes the handle and adds one draft at a time. The [ordinary schedule save](../../../../../docs/capabilities/library/realm-clubs.md#personal-agents)
  owns publication. For a split example use **Translations · plan a meeting in Readers Across Languages**
  and look up `readers-realm`.
- [The file](plan/contract.ts) contains `format: "rezics.reading-plan/1"` and one to thirteen
  ordered coordinates. A selected language needs both its tag and the publication statement.
  The browser rejects extra fields, malformed references, invalid UTF-8
  and files of 32 KiB or more. Labels, notes, URLs, cursors, viewer identity and progress stay
  out. Opening is local. **Review plan** performs one bounded native preview. If two
  verified labels coincide, keep their distinct statement IDs visible beside the steps.
  Creation validates again and writes the private list in one command. A retry reuses its key.
- [Reading](plan/reading.tsx) needs current owner admission on a private curated Collection.
  Write against both the Collection and personal reading revisions. A confirmed command
  rereads the current page. One off-page current step needs one exact private point read.
  Never scan intervening pages or move to a similarly numbered chapter. Public readers get
  the admitted placement without another reader’s choices.
- [Change edition](plan/change-edition.tsx) reads one inverse window at a time after explicit
  opening. Each placement in that window gets its own direct link before a replacement
  is chosen. These links cost no further reads until opened. The subject stays fixed. Check the selected statement again on save. Keep the
  curator note and any admitted episode evidence. A new holder needs its own language
  and series evidence. For a language-specific stop, only the selected candidate incurs one
  publication read. Require its own statement for the same exact tag before confirmation.
  Normal note edits leave the existing coordinates alone.
- Public guide adaptation compares the native preview with the same ordered occurrences.
  [Review](editor/collection-guide-choices.tsx) shows a changed placement independently
  of a changed note. Update by creating another private list. The original is still available.

The [saved chapter fixture](../../stories/lists/collections/guide-adaptation.stories.tsx)
and [episode fixture](../../stories/subjects/manga/manga-showcase.stories.tsx) share the
same fictional works. A downloaded episode plan can be checked again in the Lists fixture.

## Expand a Collection in the Library

The [Library rail](../workspace/collection-rail.tsx) and phone chooser separate two actions. The title
opens the ordinary Collection reader. The arrow previews members in a temporary popover and leaves
the main pane alone. Opening another preview replaces the popover. The inline lists of additional pins
and Collections expand independently. Resizing or reopening the chooser uses the same admitted page.
Browser Back from a title [returns focus](../workspace/rail-return.ts) to that same destination on
desktop or to the closed chooser on a phone. Require the original history entry, session and viewer.
Respect a newer focus choice while the rail is loading.
An unavailable pin has neither action. The directory preview can lack occurrence IDs, so never use a
thumbnail, title or Subject match to identify a placement.

On expansion, check [the current viewer and access](../admission.md#collection-shortcut-reads) before
showing the result. The [member reader](../workspace/rail-read.ts) asks for one native page. The
[rail](../workspace/rail-window.ts) shows up to eight positions in supplied order.

| Source | Row identity and destination | Continuation |
| --- | --- | --- |
| Curated | Keep each occurrence ID, note and position, even when two rows point to the same work. Use `#find-member-<id>`. | Read eight at a time. The ordinary reader accepts the same cursor and checks the current order epoch. |
| Dynamic | Keep the supplied Subject ID. Use `#find-subject-<id>`. Dynamic results have no invented occurrence, note or member total. | Use the ordinary reader’s limit of 100 because its cursor binds the page size. Show the rest of this page in groups of eight before requesting the native continuation. |

Keep an unavailable position without a link or private details. Preserve an empty page’s supplied
continuation. Only a successful first page with no rows and no continuation can announce an empty
Collection. Retain one previous native address and offer First when needed. Retry a temporary failure
or preparation at the requested address. An expired cursor offers an explicit restart.

Choosing an available item opens its detail in the main pane and focuses its heading. Move the source
list beneath the Collection groups and mark the selected item. Previous and Next in the detail switch
among available items in the visible group of eight. Keep each item’s position on the original native
page, including unavailable positions. Personal state or progress requires a separate current shelf
observation for that work. Back or Escape returns to the source and restores the exact
opener if still available. On a phone the chooser can be reopened at the same group.

Modified clicks and **Open full list** use the ordinary reader with the selected fragment, native
page cursor if present and the validated directory return. A missing match can be sought on a later
page. A fragment never grants access or identifies a sibling by title. Keep private navigation out of
shared URLs. A direct public visit keeps its own reader and actions. Only a signed-in visit with an
admitted Library return uses the Collection workspace navigation.

[My lists](../../../../../docs/capabilities/library/collections.md#lists-in-web) and My collections share the
[private directory](directory/mine-collections-page.tsx) and its reader. Keep Lists in its own
navigation. Preserve the admitted directory for the same viewer on return. A private title search
and its cursor stay in the original tab, outside reader and creation links. The
[public directory](../public-collection-discovery.md) has a separate read.

In the [Library stories](../../stories/library/shelf/library-entries.stories.tsx), compare the
two Atlas notes in Harbour book club. Return from the third item, then continue to the next page.
Check Novels for a later dynamic Subject and Weekend reading for a confirmed empty Collection.

## Collection features and official status

A curated list is a `rezics:Collection` Subject with `subjectOwner: 'library'`. Create it from Lists
or the existing Collection chooser. Catalogue album and series Subjects take their membership property,
direction and capabilities from the released Type. Both readers preserve every admitted occurrence.

**Features and appearance** lets a curator combine any of the following features without changing
the admission rules for members. An empty selection keeps the ordinary list. The presentation type
controls the label and default frame separately.

| Feature | Reading behavior |
| --- | --- |
| Playlist | Repeat the current queue. The [audio player](../../features/catalogue/album-track-reader/README.md#playback) also works for individual recordings in a mixed list. |
| Album | Use a single square cover. When a page mixes compositions, recordings and other items, **Track list** shows both music types together. |
| Series | Start at the first available occurrence in this window. Use the public sequence when the original order can be shared. Keep private and filtered readings on the current page. |
| Reading list | Start at the first entry without a completed or skipped choice. Skip books already marked complete for this viewer. |
| Gallery | Open in the grid. An explicit list choice persists across page links. |

The [official status control](../../features/catalogue/collection-designation.tsx) reads a public
list’s declaration for the current viewer and target revision. Show its purpose and issuer together.
The declaration applies to this list only. A manager can choose one of the purposes returned by
the server or select **No official status** to withdraw it. A revision change requires a fresh designation. This is a separate command from saving
the list. Bind the write to both returned revisions and retain its key during uncertain retries.
Discard the previous label on a stale write. A hidden or unavailable read cannot supply a claim.

The [mixed playlist story](../../stories/lists/collections/library-collection.stories.tsx) pairs
a repeated recording with a reply. Selecting one audio file enables two distinct queue positions.
Changing the official purpose leaves all three rows and the selected features in place.

## Collection reading entrance

Put the Collection label, known extent and kind with the heading. Keep the curator, visibility and date
together. On the unfiltered opening page a member-sourced cover can show the next two distinct, admitted
covers behind it. The selected cover alone owns the viewer. Without a supplied cover the title leads
on its own. Do not substitute a member image or a second copy of the title. The curator’s description and ordered notes
explain why the items belong together.

The [mixed list example](../../stories/library/collections/collection-editor.stories.tsx) puts Books and
two visits to the same reply in one order. The occurrence ID owns position, note, selection and return.
The target family, owner and ID identify the resource. A Book keeps its cover and released catalogue facts.
Other resources use a family icon, a current title and a direct link. Post links use the disclosed
parent Thread and exact Post. Browser Back returns to the occurrence without sending a private
collection address to the Thread. Shared links and exports never include the reader's local choices.

Private copy and bulk removal compare the occurrence with its typed target. A withheld owner row can
still be managed by occurrence but contributes no link or preview. Public lists omit withheld rows.
Show a total only when disclosure establishes the full count. Favorites opens its own private page.

In a [private copy](../../../../../docs/capabilities/library/collections.md#select-from-another-public-collection),
number the preview in destination order. Keep each title beside its original position on the source page,
including when earlier rows cannot be selected. Cancel returns to the first checked item. Once submitted,
show the new Collection’s title and item count from the same request through retry and confirmation.
Keep this summary within the submitting reader’s visit. Source withdrawal must not expose old titles or notes.

In [Adapt a guide](../../stories/lists/collections/guide-adaptation.stories.tsx), choose both readings,
write a different note for each and create. After a rejected revision, reload, review the changed prompt
and confirm the second draft now comes first. Only destination creation receives the new notes. The
source preview gets occurrence IDs and a revision. Cancelling the preview keeps the draft in this visit.
Try leaving through a work link, then stay. An interrupted save retries the captured command unchanged.

Open **One month later** from the same group. Review the private plan. Choose the hat,
the box and the extra drawing. The preview should put the box first and the new drawing
between the old readings. Verify the reader's questions on either side of a blank field.
Compare the result with **Earlier seminar**, where the saved link alone cannot pair items.
In **Revision during confirmation**, keep the edited question available after the refusal.
The reader has to resolve the missing selection before previewing again.

A visitor can choose Follow and sign in for the named collection. Keep the reading address through that
prompt. Members use the live Follow control. When opening a Subject from a collection, keep the validated
Back to collection link above the work, including on companion views. On return visibly mark the exact
focused item for touch and keyboard.

On mixed pages, show the available media and counts directly for up to four types. Use a selector for
larger sets. Count occurrences on this page after hiding finished works. The page order menu offers
Original and Title. Only Title has a direction choice. Narrowing and title order affect only this page. Keep both through List/Grid and an in-tab return to the same available occurrence
with the same viewer, locale, page address, revision and ordered identities. A new cursor starts in the
curator's order with all types. Never encode a local narrowing in public links or native membership reads.

### Page the directory and its members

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

### Filter and share a destination

The owner's applied Subject filter opens a separate entity picker only on request. Keep the active results
while searching for a replacement. Name match pages separately from Collection item pages. A match request
keeps its Subject and requested page through loading, failure and an empty last page. Retry reads that same
position. Only a supplied continuation can advance the matches, including through a sparse page. Match navigation
returns focus to the filter heading and leaves the Collection page in place.
Locate only an exact available occurrence on this page and return focus to its matching action.
A shared title or Subject ID cannot stand in for an off-page occurrence.

Use the [shared item count](../../shell/collection-item-count.ts) for a supplied total in the header, directory,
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

### Keep selection with the occurrence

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

The shared entrance applies to public, owned and dynamic lists and grids, including
the Books showcase. [Following](../following-reading/README.md) has its own
selected visit. The shared [member reading rules](../../../../../packages/ui/src/components/list-presentation.mdx#member-reading)
own placement, focus and return. [Item presentation](../../../../../packages/ui/src/components/content-item.md#reading-hierarchy)
owns identity, context and action hierarchy. Check the collapsed entrance as a guest,
then reopen the panel with pending work and a retained draft.

### Compare two occurrences

The [Collection Comparison stories](../../stories/lists/collections/collection-comparison.stories.tsx) use an
original reading-group fixture. `ReadingEntrance` and `RecoveredComparison` open the list and grid in the
routed shell. The novel appears before and after a screening with separate notes. Its credits open catalogue
subjects with an exact occurrence return. `UnavailableActions` keeps the same reading available when the
signed-in permissions request fails. `SparseSignedOutReading` offers continuation from an empty page.

Direct interaction stories keep scripted transitions separate from those visits.
`CollectionReadingWithContributors` mounts Collection identity, curator link,
description, member count, filters, both layouts and continuation. Its
duplicate Book occurrences have distinct notes, including long and short text, and the first occurrence exposes
two independent author links. A Screen release contributes a separate director link. Roles come from the
`schema:author` and `schema:director` entries of `CollectionMember.facts` in [reads.ts](../reads.ts).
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
belongs to the [member reading contract](../../../../../packages/ui/src/components/list-presentation.mdx#member-reading).

Page/address, supplied members, reader/source, locale, layout and page-readiness replacement retire the selected
projection and any focus still owned by its obsolete opener. Close and Escape are deliberate returns to the same
opener; unmount does not restore focus. Long supplied content grows in normal flow before subsequent occurrences
and continuation. Filters, opaque cursors, return admission and private no-store/session/exposure retirement keep
their existing owners. The cost remains one bounded member page and one supplied selected projection, with zero
extra reads, lookup, refill or enrichment authority.

Collection action vocabulary is derived from the installed root `KernelClient.viewerActions.post` callable used
by the production Collection read. Successful empty grants stay current. Member facts carry no action grants.
The original Subject page owns personal writes.

In both reading layouts the member summary shows supplied type, short facts and the curator's note. Keep
reference links and detailed evidence in the occurrence inspection. Personal state and score appear once
alongside the member when the current reader, original Subject and occurrence row key match, including in
Liked. A missing, withheld or retired personal fact leaves no per-member status or action placeholder.
Preserve the public member and curator note when the reader changes.

## Collection filters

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

### Check advanced facets

`ActualCombined` enters the generated Collection route through PageStory with the product reader, filter dialog and
common renderer. Pattern stories remain supporting apply/clear and no-match/preparing/unavailable interactions on
the same illustrative Collection fixture. Combined long property labels stay a pattern overlay because the Collection
reader takes property labels from the definitions release; Concept IDs, property IDs and the long range bound travel
in explicit `f.`/`l.`/`r.` route search. `Pages/Collections/Advanced facets` records the released property picker,
count-free paging and retained selections outside the window. Its fixture pages are illustrative interaction evidence;
the focused native/default-reader acceptance is `apps/web/tests/native/collection-advanced-facets.host.test.ts`.
It seeds eleven matching Books in a curated Collection plus an outside-scope match, follows a second value page,
checks curated and saved dynamic scope, owner review and saved-review labels, empty `200` and a refused reader through
native Search. Select [the host journey](../../../tests/native/collection-advanced-facets.host.test.ts)
from the repository root.

```sh
bun apps/web/scripts/check.ts --host tests/native/collection-advanced-facets.host.test.ts
```

Compare [advanced facets](../../../tests/collection-advanced-facets.test.tsx) with
[saved review](../../../tests/saved-filter-review.test.tsx). Retain off-page operands
and distinguish preparing, empty and refused reads.

Inspect both reader contexts at
`phone390`/`desktop1280`, with locale and theme globals. The focused `collection-filter-route-story.test.ts`
regression covers the combined concept and range link and the fixture reader outcomes.
Native query semantics stay with Search.

The launcher remains page-local. A future header filter region should open this same editor with the page's supplied
properties and applied params, without introducing another filter store or claiming unsupported backend scopes.

### Review a saved rule

Search integration uses consumer-owned directory and saved-rule presentation ports, bound by ordinary routes.
The [directory contract](../public-collection-discovery.md#search-integration) and
[rule boundary](reader/saved-query-results.md#rule-presentation-boundary) own the binding and its unchanged privacy,
release, mutation and traversal semantics. Search owns native production and rendering; Library owns its command
and reader lifetimes. Settings and Inbox consumers do not share these bindings.

An admitted Collection filter document, or a Library type/label selection, can open `/library/rules/new` as a private
saved dynamic Collection. A Library state ID without profile and state set stays unsaved with correction. Built-in
Collections keep their immutable rules. The native Library executes membership.

Ordinary saved dynamic Collections use this same Collection address and Dynamic Collection reader. See
[saved-query results](reader/saved-query-results.md) for 202 preparing versus empty 200 versus 503, exact URL/cursor retry,
and the owner-only rule edit boundary. Built-in identities keep the fixed-rule copy; they are not relabelled as saved
membership.

Saved-filter review opens only on owner request, interprets operands with their accepted release, and keeps
exact IDs visible when exact-Collection labels are unavailable.

The review reads the private generated rule GET only after the mounted owner session is current. Its no-store response
keeps the rule's immutable release separate from current field metadata and shows every stored operand, including
fields outside the eight-property editor window. A missing current label or field does not remove or reinterpret a
saved condition. Return closes the review unchanged; clearing a condition opens the existing rule editor, whose
explicit edits use current native admission and retain an incompatible draft. Public readers never receive the
predicate.

Current value labels reuse the [Collection-scoped Search reader](reader/collection-facet-values.ts)
without requesting counts.
It queries the exact saved Collection through the installed scoped operation and keeps returned value pages,
preparing results, empty pages, refusals and unavailability distinct. Exact saved operands remain inspectable in
every outcome; labels never come from Global values or one-chip hydration. Search owns native facet production and
admission; Library owns accepted rule execution and Collection membership.

## Sync selected club readings

When signed in, choose **Save to my readings** on a guide. In Lists, open
**My saved readings** to return. **Club readings** shows sync status.
This account’s shelf syncs by default. Pausing leaves it available for
reading, saving and editing.

Expand [saved readings](reader/collection-public-reading/saved-readings.tsx) independently to compare
questions. Checking the current assignment reads only that occurrence. Forgetting one reading leaves
the other questions and checks open. Closing the shelf or switching accounts clears the open rows.

The shared shelf stays available to everyone using this browser, including
after sign-out. Signing in and resuming sync never import shared readings. To bring over one reading, expand its browser entry and choose
**Review for my account**. Check the current assignment. Choose **Include my
question** only if the question is yours, then save. The [same review as a file](../../../../../docs/capabilities/library/collections.md#carry-one-preparation-between-browsers)
compares the public occurrence, typed target and existing answer. An earlier
account answer can only gain a new question. Keep its completion. The browser
original stays in place.

The [reading shelf](reader/collection-public-reading/reading-shelf.ts)
syncs one record per guide and occurrence, one [calendar selection](../../../../../docs/capabilities/library/collections.md#a-calendar-for-selected-readings)
per guide and up to 12 [challenge choices](../../../../../docs/capabilities/library/reading-clubs.md#choose-a-challenge).
A reading can carry an exact placement, pinned passage coordinates and a public Book
ID for [edition comparison](../../../../../docs/capabilities/library/reading-clubs.md). This ID filters
the local list. Recheck both live work links on review and confirmation. A challenge holds
only its reviewed rule, guide ID, optional shared entry and display title. Recheck completion from current
public occurrences and private marks. Never sync the result or a one-use edition comparison.
Keep deadlines, questions and completion independent of the curator's
prompt, event file, discussion and Library progress. Save no route or download
URLs. Reject signed query links in synced text. A synced snapshot grants no
access to a reading. Check the public source again before reuse.

Write the selected local shelf first, including while offline. Keep the last
read version during editing. Incoming changes can refresh an idle editor.
If another device changed a draft's saved copy, keep the draft for copying
or download before reloading. Refuse stale or over-capacity writes without
evicting another reading. Stopping sync in another tab leaves an unfinished
question, its completion checkbox and the selected shelf intact. Signing
out or changing accounts hides the previous account shelf.

[Chrome's instructions for device data](https://support.google.com/chrome/answer/165139?hl=en)
separate signing in from saving earlier device items. A shared browser may
hold several readers' questions, so require a separate decision per occurrence.
Use an [exclusive Web Lock](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
per account around comparison and local writes from either editor or sync.
