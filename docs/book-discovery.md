# Books discovery

**Books is a Zone.** Everyone can open it directly at `/{locale}/books`. This shortcut does
not create a personal follow. A reader can pick a tag, see the books it describes here, open
a work or an exact chapter, and return to the same selection. A curator should be able to change a selection without
editing Web code. A ranking must change when its underlying facts change.

**Use Popular tags for the readership-ranked shortcuts.** Start with **Browse by tag** wherever
only classification is available. Keep **Genres** as a separate catalogue filter. A reader looking
for family relationships can combine that tag with historical fiction as a genre. An editor can
also publish a list about families in historical fiction with a particular sequence and rationale.
Those are three different queries. None needs a Topic resource.

This document owns the target Books experience and the gaps between the editorial preview and
native reads. It uses the [shared section model](zone-sections.md#discovery-sources). It introduces
no live endpoint, collection of reading activity or change to [public scope](scope.md).
The readership metrics below are proposed defaults. Existing source owners
retain their authority over facts, privacy, activation and budgets.

[List definitions](#what-each-list-measures) · [Nine-region inventory](#capability-inventory) ·
[Page budget](catalogue/book-discovery-queries.md#capacity-and-maintenance) · [Delivery and acceptance](#delivery-and-acceptance)

For the data path, see [how to serve a bounded page](catalogue/book-discovery-queries.md).
For a reader’s path from a work to a translation or chapter, see [Books](products/guides/books.md).

## Entry points and current data

| Entry | Data and scope today | What it can establish |
| --- | --- | --- |
| [Built-in Books Zone](../apps/web/src/books/catalogue/README.md) | The public catalogue admits Book, Series and Edition separately. The Book descriptor opens dynamic shelves. | Public discovery, private interests, exact Search, shelf and reader navigation. |
| [Books Zone starter](../packages/definitions/presentation/book/zone.json) | Home shows six works. `works` and `editions` request twelve items per page in name order, restricted to `schema:Book` and `bf:Instance` respectively. | The [saved scopes](../packages/definitions/filters/book.yaml) admit works and editions. A newly copied starter and a previously saved Zone need separate visits. |
| [Candidate Zone](../apps/web/src/zones/candidates/book.ts) | Synthetic results through the configured reader, including denial and readiness. | Rendering those states. |
| [Editorial home](../apps/web/src/zones/previews/books.tsx) | [Storybook](https://storybook.rezics.com/?path=/story/zones-books--home) uses local arrays, sample routes and an in-memory editor. | Page composition and interactions. The lists, metrics, chapter text, reviews and settings come from fixtures. |

## Visiting the Books Zone

With no `BOOKS_ZONE_ID` binding the built-in Books Zone uses the public catalogue.
**Discover** opens the reader's shelves. **Catalogue** opens the separate directory of
works, series and editions with a public preview. Both views keep title and ISBN lookup
available. [Built-in navigation](../apps/web/src/books/catalogue/README.md#discovery-and-reading)

The [Catalogue return story](../apps/web/src/stories/discover/search/book-results.stories.tsx)
opens two Editions with the same title and publication year. The [comparison](../apps/web/src/features/pages/catalogue-list-context/editions.ts)
uses a current description in the title’s language, then a short identifier for destinations that
still look alike. Back returns to the chosen link by identity. If the fresh window lacks that row,
including when its continuation is empty or refused, focus returns to Results.

A deployment can instead bind the shortcut to a single native Zone UUID. Its anonymous
record must match the ID, be public, disclose a home route and have a unique role. The shortcut
replaces the current history entry with that canonical Zone address. The composed page owns Search,
the catalogue routes, navigation and all list reads. A missing, private, ambiguous or unavailable
binding offers retry and leaves the direct ISBN lookup available. It grants no Global fallback.
A starter document supplies no live Zone ID. Following, pinning and unfollowing a configured
Zone use the same native identity as any other Zone.

The [selection planner](../apps/web/src/feeds/topics.ts) works before sign-in and before a reader
chooses any interests. It selects at most three lists. The built-in host opens with one public
request for up to eight tags and eight genres. A facet supplies a property and a Concept.
It carries no assertion of scheme membership, no count and no popularity claim. The order of
candidate topics rotates by UTC day. Books never assumes that unfiltered rating order is available.

If the combined page is still preparing, **Try again** requests each first page separately
after the server's wait. Each complete page can supply choices as soon as it arrives.
The next retry requests only a missing list and honors its own wait. A later result can
fill a free slot or offer more choices through **Shuffle topics**. It leaves the current
selection in place. A fresh visit starts with the combined page. Books never polls.

**All books** works even when the catalogue has no tags or genres. It samples one public page
of up to 20 works. The [request](../apps/web/src/feeds/topic-read.ts) sends the visit’s UTC day
as `bookPreviewDay` and omits `sort`. When the public Book index is ready, Search uses a daily
starting point to draw from different parts of the catalogue. Otherwise it uses title order
with ID breaking ties. **Show other books** requests the next native window with the original
cursor and day. The cursor keeps the opening order. Back keeps the day and rechecks access.

The [preview](../apps/web/src/feeds/book-directions.ts) spreads up to six picks across each
page and advances each by one place per UTC day. Even on an unchanged page of 20 works with
distinct titles and synopsis openings, three consecutive days show 18 different works. The
fourth day includes the remaining two. Repeated titles and similar openings take lower priority,
so works can recur sooner. A final window can still show its remaining titles. The sample makes
no genre, ranking or publication-date claim. **See all** and the saved Search keep the complete
Book predicate and the default title order. The preview day stays out of both.

While a tag or genre list prepares, **Topics in these books** can offer up to two links
below the displayed sample. Only the opening public sample page can supply these optional
Concept labels. Use direct facts on the works shown now. Leave the order of the books
unchanged. Skip hidden, pinned or selected topics and repeated property and Concept pairs.
A tag and a genre can share a name. Distinguish their properties on both the shortcut and
the shelf. These links add no preview read and make no claim about the rest of the list.
Each opens the exact Book and property filter in Search, which owns its own retry.
Back restores the link if still offered or the sample heading if it has gone away.

Without selected interests, pins or a text search, the first readable shelf can open
while other lists are pending or unavailable. A topic can open before **All books** or
the sample can open first. Keep its titles above the controls and named retries. Later
results link to any matching books already shown. When all lists arrive together the
planner keeps its usual order. A manual retry that finds no tags or genres reports that
result below the books. Each named topic can be retried independently.

**Shuffle topics** starts a new selection. If the opening sample led and is still selected,
it keeps its place. Otherwise the first usable shelf in the new selection can lead.
Keep the new topics and their retries ahead of the alternatives. Back restores the selected
shelf order. Resetting previews returns to the opening choices. On small screens a full
six-work sample fills two rows when it opens alone and keeps both rows as topics arrive.
Other previews retain horizontal navigation. Short phones show the first readable
shelf’s title links above its covers to keep those choices clear of navigation.

On the built-in host, enter one or two phrases of up to 48 characters each. A positive direction
such as `想看音乐和建筑` produces separate literal Book searches for `音乐` and `建筑`. Each
retains its own display language, native relevance order and full Search destination. The reader
can replace a phrase or remove it for this visit. A query without matches stays visible with
its own controls. Use the header for an exact title or ISBN.

Typing leaves the current shelves in place until **Show books**. The action beside the question
restores the last applied phrases or clears the field if there were none. Escape in the field
does the same. Each preview keeps its position. **Reset input and previews** clears the draft and
temporary choices and returns every shelf to its first group. Pinned shelves and saved searches stay.
An authored Zone without a phrase field offers **Reset previews**.

A signed-in reader can explicitly reuse a compatible saved text search or try up to two saved
**For You** preferences. Only positive phrases are offered. Exclude phrases containing a normalized
**Only here** reservation from any recommendation tab. Never bring in learning history or private
Library rows. The shortcut sends nothing to Search until the reader chooses it. Applying a direction
does not change Home, the saved query or any interest. Saving creates a live Search feed. Pinning
can reuse it with its original display language even when the interface language changes.

These are direct catalogue reads. They grant no extra eligibility for recommendation cards or About
posts. Public previews use the same exact Book type and optional literal text as Catalogue, without
credentials or statement filters. Classified searches retain spoiler level zero.

A [qualifying authored Zone](../apps/web/src/zones/book-interests.tsx) supplies its own disclosed,
scheme-qualified choices from one admitted Book list. Use the same list, fixed predicates, active tab,
revision and authorized continuation on every refinement. A manually filtered visit offers its exact
selection for saving. It never starts a second set of suggestions. Other Zone content stays in place.

Signed-in readers can [choose interests and save feeds](feeds.md#book-interests-and-topic-feeds).
Give the first two matching interests priority and reserve a place for a different topic when available.
Only neighboring interests supply two-term alternatives. Hidden terms suppress the corresponding
suggestions until restored in the interest editor. A hidden scheme-free facet suppresses that property
and Concept across schemes. Hiding keeps the reader’s chosen interests and saved feeds intact.
Switching one list, shuffling the movable lists and restoring the initial choices change this visit only.

A reader can [pin up to two shelves](../apps/web/src/feeds/book-pins.ts) across Books and authored
Zones. Pinning reuses an exact saved feed or saves one in the same preference update. Sidebar placement,
Home tabs and interests stay independent. A pinned shelf occupies one of the three reads on its original
host and stays in place across swaps and visits. The built-in host can restore a saved catalogue search
with its original display language. An authored list must still admit every term on the original route,
node and tab. When multiple lists qualify on one page, the earliest applicable pin decides which list
hosts discovery. Never widen a missing selection or fetch another list to resolve it.

**Edit interests** lists all pins, even if a term is hidden or a Zone has withdrawn its list. A request
for a third pin also offers both unpin actions beside that shelf. Unpinning keeps the saved feed.
The reader can then pin the new selection. Deleting the feed or changing a saved Search predicate
removes its pin. A title change retains the pin. The normal selection still reserves room for
exploration when available.

Read one bounded native window per selected list. Render up to six current works on each shelf.
A literal search consumes each ranked window in groups of six before requesting its next page.
A failed read names the affected choice and keeps the other shelves usable. Recovery honors the
server’s retry deadline and waits for an explicit retry. One action can retry all reads waiting
for a cold index. An unsupported or denied choice has no automatic fallback.
Keep pinned controls separate. Show a shared cover once. Within the six-work limit, use the later
selection’s own results to link matching titles already on a pinned shelf. Back returns to that
selection’s link. A switch to the catalogue sample changes the preview. The full-list link opens
the selected topic or all books. Other selections can share a shelf. Each retains its own books,
explanation, exact **See all** destination and save action. Back from a book, full list or saved feed restores the
shelves and opener on the same history entry after a fresh read. The router keeps the selection,
phrases, current cursor, preview offset and opener in memory. No preview results or phrases enter
the Books URL or history state. Opening Search explicitly uses its canonical address. A new visit
starts again from current permissions and preferences.

**Continue** opens the reader’s first available saved chapter from the bounded Library preview,
with its exact publication, body and saved position. Its return goes back to the originating Zone.
Updates, Library and Feeds open their own reader applications. No private shelf rows, updates or
saved positions enter a public recommendation. From an exhausted, empty Book shelf, **Find a book**
opens the same discovery choices on demand or links to the configured Books Zone.

## Editorial and source boundaries

The [preview catalogue](../apps/web/src/zones/previews/books.tsx) combines four classics with
[23 fictional works](../apps/web/src/zones/previews/books-fixtures.ts). Only the latter supply ranking data,
including six ongoing and sixteen completed serials. A bonus chapter updates a completed work without
changing its completion date. A correct production chart must consider every eligible
work in its declared population even when the results fit in two rows.

Source-backed configured reads require [Zone admission](zones.md#public-exposure-boundary).
A public Zone alone grants no catalogue read. Keep the source-free site available on its own terms.
Keep expansion of scoped Search, rankings and review discovery subject to their respective release
decisions. Never fill a denied or unready list with Global results or sample data.

## One identity from the homepage to the catalogue

The [Zone Hero count](zones/reading.md#hero-statistics) uses the current selection of works on Home and Works.
The separate Editions list has its own unit. Both rely on complete native observations. Clearing the optional
label or losing the evidence removes the link. An editorial preview uses its own complete fixture catalogue.

Use the released [Book](../packages/definitions/catalogue/book.yaml) and
[classification](../packages/definitions/catalogue/classification.yaml) definitions. Derive the
population **B** once for each admitted observation. It is the canonical union of the Zone's
[readable sources](zone-membership.md#observable-membership) intersected with the configured
`works` list, `schema:Book` and its fixed filters. A host that explicitly offers the Global
catalogue instead starts from the Global Book population. Use “All books” within that host.
Only call it site-wide when the host actually admits that population.

- Count each canonical Work once across overlaps, redirects and repeated Collection occurrences.
  A translation or edition (`bf:Instance`), series (`schema:BookSeries`), hosted catalogue and chapter
  retain their own identities. An Edition points to its Work through `schema:exampleOfWork`.
  Author search follows credited creators. A book's format uses `wdt:P7937`.
- A tag selection carries the property, Concept ID, selected scheme, match mode and any same-statement
  qualifiers. Retain the actual Context and pinned definition release. Include only currently disclosed
  statements and targets. Exclude spoiler-gated evidence from default shortcuts, totals and ordering.
  Descendants require explicit selection and complete current closure in that scheme.
- Intersect a click with B using the existing [statement grammar](search/conditions.md#concept-valued-statements).
  Combine different dimensions with AND. Do not silently change a genre to a keyword. For example,
  a reader choosing both filters adds these leaves to the admitted list, with IDs supplied by Semantic.

```json
{
  "and": [
    { "statement": { "property": "schema:keywords", "in": ["<family-id>"], "concept": { "scheme": "<tags-id>" } } },
    { "statement": { "property": "schema:genre", "in": ["<historical-fiction-id>"], "concept": { "scheme": "<genres-id>" } } }
  ]
}
```

Use one configured works destination with bounded selections. Generating a page per tag would
exhaust the [16-page configuration](zones/configuration.md#configuration-publication-and-access) and lose
the relationship between a shortcut and the active list. The Zone reader must resolve the selection
against the declared list. The Search [Zone condition](search/conditions.md#conditions-and-resource-meaning)
selects configured page predicates and cannot stand in for B. The current
[facet wire](../services/kernel/src/search/http/facets.ts) has Realm and Collection scope selectors.
Sending a Global Book facet query cannot prove which tags occur in this Zone.

### Replace the eight sample keys

| Preview keys | Intended meaning | Native destination |
| --- | --- | --- |
| `family`, `society`, `war`, `city`, `journeys`, `coastal` | Themes such as family relationships and coastal life | `schema:keywords` on Work |
| `literary`, `history` | Literary fiction and historical fiction | `schema:genre` on Work |

These mappings describe the sample labels only. The [Collection showcase](../apps/web/src/kernel/fixtures/collection-showcase.ts)
also uses “Journeys and discovery” as a genre. A shared label cannot resolve that ambiguity.
Real content needs cited, selected statements under the [classification rules](../packages/definitions/docs/evidence.md#public-classification-and-genuine-measurements).
Reuse a reviewed Concept by identity within a scheme. Preserve source IDs and references on import,
resolve ambiguous matches through editorial review, and allow renaming, translation, correction and
withdrawal. A work may have several tags or none. A keyword with no resolved scheme can still be a
catalogue fact. Keep it out of a scheme-specific group until the binding is known.

The [classic data](../fixtures/literature/classics.json) shares the family Concept across four
works. The [Web fixture](../apps/web/src/kernel/fixtures/classic-books.ts) and
[Semantic check](../services/kernel/test/semantic/literature-classics.test.ts) use the reviewed
scheme and Concept identities. A localized rename preserves the four matches. Keep sample keys
out of native URLs. The carousel, menu, work chips and destination must resolve to the same
selection even when a different scheme has an identically named term.

## What each list measures

Choose the eligible population first, then apply the metric, stable order and limit on the server.
Sort dates and metrics descending. Break ties by canonical Work ID ascending,
or by the exact group, chapter or review key ascending. Preserve the native ordering for facets,
curated occurrences and Rating. Label a reporting window in the reader's locale.

| Selection | Eligible rows and measure | Display evidence |
| --- | --- | --- |
| Browse by tag | Distinct eligible keyword Concepts in the selected scheme represented in B, in native facet order | Localized tag and exact scoped link |
| Popular tags | Same tag groups, ordered by distinct eligible readers of any matching work over seven days | Tag and window. Optional book count and cover have separate evidence below. |
| Trending | Works in B with positive reader growth against the preceding seven days and sufficient samples in both periods | Rounded growth and comparison window |
| Popular | Works in B ordered by distinct eligible readers over seven days | Window and reader count only if publishable |
| New | Works in B ordered by first public catalogue listing on REZICS | First listing date |
| Updated | One work per ID with its newest eligible chapter release | Latest chapter link and release time |
| New Serials | Currently ongoing serial works in B ordered by first qualifying main-story chapter release | Start date, the same main chapter in its current publication and a disclosed chapter count if known |
| Latest Chapters | Each eligible chapter release for B, including multiple different chapters of one work | Work, chapter, release time and exact reader destination |
| Recently Completed | Completed serial works in B with a known main-story completion date | Completion date at supported precision |
| Top-Rated Completed | Completed serial works in B with an eligible current native ranking score | Published mean, scale and vote count under Rating rules |
| Popular Completed | Completed serial works in B ordered by the Popular measure, regardless of rating or date | Same evidence as Popular |

The [configured work cards](../apps/web/src/zones/book-feed-caption.tsx) show the ordered fact returned
with each work. Preserve the UTC day of a listing or serial start and the recorded Gregorian completion
day. Omit an unknown chapter count. For Top-Rated Completed, use the published [Global mean and vote
count](../services/kernel/src/rating/docs/figures.md#question-and-public-figure-presentation) on the 0–10 display
scale. A zero mean is valid. Keep native vote units and the ordering score out of the caption. An incomplete
ordered response offers a retry at the same selection. A successful empty list retains its empty state.

New Serials keeps the Work link and offers a separate chapter link. Content supplies the current
selection of the same main occurrence that established the start date. A corrected chapter opens
at its current published revision. A bonus chapter, a draft or the first visible contents row
cannot substitute for that occurrence. The list receives no chapter body.

### Classification, coverage and readership

`POST /v1/subjects:facets` returns property, values with labels, per-property continuation and
freshness. Keep its [count-free contract](search/facets.md). Do not sort the first facet page by
frequency or issue one Search request per chip. A **Common tags** order, if offered, measures
the number of distinct eligible works in each group. It answers a different question from Popular.

For a tag K, let **B(K)** be the works in B with the exact eligible statement. A displayed book
count must equal the cardinality of B(K) at the same observation. It includes matching books without
reader events. Choose the first usable cover in the destination's stable order from that same set
through a bounded prepared selection. Check current work, media variant, credit and rights before
display. A missing cover leaves a text link. Omit a missing count entirely. Require a separately
authorized summary for these fields. A count-free label and link are useful on their own.

For Popular tags take the **union** of reader identities over B(K) before counting. One person
reading two books with that tag contributes once. They may contribute to another tag too. A sum of
per-book reader counts loses this information. Selecting a popular tag opens all of B(K), initially
ordered by title. It does not filter the list to the books that generated the activity.

### Proposed readership policy

The unit is a participating signed-in account opening eligible published chapter content through
an intentional, successful reader action. Require explicit participation and an independently
authorized, currently public work and chapter binding. Exclude previews, retries, prefetch,
automated loads, editor visits, withheld sources and anonymous traffic. Distinguish the measure as
hosted readership. A catalogue-only work has no such measurement. Never infer a reader from a
cover click, search term, public Collection count, private Library state, [Footprint](library/footprint.md),
checkpoint, purchase or operational log.

Let T be the latest UTC midnight through which processing is complete. Count current readers C in
`[T − 7 days, T)` and previous readers P in `[T − 14 days, T − 7 days)`. Deduplicate across
days, devices, editions and chapters of the same work for each window. Rank growth using the
unrounded ratio `(C − P) / P` with P positive. Compare exact ratios before rounding for display.
A missing or incomplete window cannot yield zero. Publish the cut with the ranking and expire it when the next complete window is due.
A newly listed book can still appear under New.

Use only approved fixed public populations and cuts for publishing readership. Arbitrary combinations
of reader filters, private mounts or audiences must never permit differencing those aggregates.
Keep ranking disabled until Content and Accounts define event validation, abuse handling, distinct
reader and work thresholds, rounding, consent withdrawal, expiry, erasure and replay protection.
This includes disclosure through order and changes across adjacent windows. Retain identifiable
contributions only for the approved computation and correction period. Return no contributor keys.
The preview's 80 and 35 reader cutoffs are synthetic. They confer no disclosure permission.

### Four clocks and a work lifecycle

| Fact | Owner and rule |
| --- | --- |
| Bibliographic publication | Semantic keeps `schema:datePublished` and its original precision. It can predate REZICS by centuries. |
| First listed | Semantic records the first public catalogue admission per work. A draft, import attempt, edit, reindex, restoration or later Zone mount cannot reset it. Preserve original evidence through merge and split. |
| Chapter release | Content records the first public release of an eligible chapter occurrence in the selected publication stream. Corrections and reordering preserve that time. |
| Main story completed | Semantic records an evidenced completion of the exact serialized work. Keep this independent of the latest chapter, edition and series. |

The [Book profile](../packages/definitions/catalogue/book.yaml) admits serialization and status.
Use the [server-side publication scheme](../services/kernel/src/semantic/book-lifecycle.md)
for `wdt:P7937` and `schema:creativeWorkStatus`. Keep status-dependent orders unavailable
when the binding is missing. Distinguish ongoing, paused, completed and cancelled.
Absence or unresolved conflict leaves status unknown.
Associate an optional effective date with the same selected status statement, preserving source
precision and references. Admit a main-story completion to the date order only when the date
can be compared at day precision. An undated confirmed completion can still qualify for the other
two completed lists. A later bonus chapter can change Updated while preserving completion. Reopening
the main story removes the work from all completed lists until a new completion is established.
Neither a reader's completed Library entry nor a series end date settles work status.

Content must bind the publication stream to the exact Work, with an explicit language and edition
policy where several catalogues cover it. For the first implementation, select one declared
stream per Work for an edition and language. If selection is ambiguous, withhold that activity
until resolved. Use stable catalogue and occurrence IDs for deduplication.
Carry the exact publication revision and language selection for resolution. A new revision of the
same occurrence does not create a new release. Index only currently discoverable releases. Withdrawal
removes the row and reselects the previous eligible latest chapter. Restoring it retains the original
time. Keep the first release date unknown if its evidence cannot be shown. Count only disclosed
chapters in the selected stream, excluding parts and duplicates. Never treat the length of a contents
page as the chapter count.

For Top-Rated Completed use the [standard Global question](../services/kernel/src/rating/docs/figures.md#thresholds-and-privacy)
and [Search order](../services/kernel/src/search/docs/rating-order.md), restricted to
the scored phase for this chart. Preserve the eligible prior epoch, score descending, normalized name
and ID ties. A valid zero score is eligible. Exclude missing or stale scores. The displayed mean and
the ranking score have different purposes. The sample's 20-vote cutoff and raw mean sort do not
define production ranking.

## Capability inventory

The [editorial preview](../apps/web/src/stories/zones/discovery/books.stories.tsx) puts nine regions on one
scrolling home. Its [carousel and tabs](../apps/web/src/zones/previews/books-home-sections.tsx)
use fixtures. The [starter](../packages/definitions/presentation/book/zone.json) supplies catalogue
pages. A curator can add [editorial sections](../packages/composition/src/book-editorial.ts) and
[ordered previews](../packages/composition/src/book-feed-component.ts) to a configured page.
A saved Zone keeps its own configuration when a starter or preview changes.

In the [editor](../apps/web/src/zones/book-editorial-editor.tsx), a curator can look up a UTC day,
edit an existing pick or add a pick for an open day. Daily sections on the same page share a
calendar, including sections inside layout slots. The [draft preview](../apps/web/src/zones/book-editorial-plan.tsx)
orders daily notes by date without reordering the document. It shows the saved references and
draft notes. A visitor receives only the selection for the server's current UTC day after the
reader checks the referenced works.

Choose a standalone Work list for each ordered feed and a default child for each tab group.
If the reference disappears, choose a replacement explicitly.
In a list's Types field, choose Book (Work) or Edition for an individual row, or enter another
type directly. A feed uses a single Book type without a location filter. In a guide, the editor
counts up to four exact chapters and three classics separately. An incomplete chapter reference
stays editable until both identifiers are supplied or cleared.

The [editing canvas](../apps/web/src/features/pages/book-canvas.tsx) describes the current
list, feed source, order, effective page size and default tab. The source picker and canvas
use the same candidate lists. Moving a Work list into a tab group makes it ineligible as a
feed source. Renaming the list keeps the existing binding. Public collection count orders
by inclusion in public Collections and does not measure readership. The canvas makes no
reader requests.

New tab groups label the starter lists by name and public Collection count. A curator can
rename either list without changing its binding. The [saved preview](../apps/web/src/features/zones/editor/preview.tsx)
uses the Books reader for the returned Zone revision. It shows eligible rows from that response
and never substitutes a draft pick for a withheld one. Its source list identifies each planned
block, including a feed’s active order and source list. Edit returns to that block even when
another block shares the same read. Inactive tabs have no read to diagnose.

With a standalone Work list in the draft, **Add chapter tabs** appends Latest Chapters, Updated
and New Serials as one editable group. The editor requires an explicit source, opens Latest
Chapters first and limits each preview to six rows. A matching group opens for editing instead
of being inserted twice. The proposed page must fit the composition budget. Undo removes the
insertion as a single edit. Saving updates the chosen Zone. The inert starter stays unchanged.

The New Serials card keeps the Work link, original start date and current first main chapter.
The inline preview and full reader use the same pinned chapter destination. If it is withdrawn,
the preview drops the chapter and its link.

On a public route, readers can copy a filtered list link when every selected term for that
list is currently disclosed. It opens the first page with that list’s filters, locale and
containing tab. Other lists, cursors and work positions stay out of the link. The recipient
reads the current page with their own access.

A filtered feed links back to its source controls when the list and feed agree on the applied filters. Clearing them from
the feed keeps unrelated choices and returns focus to that feed on the new first page.
At the limit of 16 reader filters across the page, each filter group explains how to clear
a choice and links to the next selected list with current controls. When a selected list is
unavailable, the reader can explicitly reset the visit without seeing its former title.

On pages with multiple readable book sections, **On this page** lists the mounted destinations
in reading order. A tab group contributes one destination. A jump moves focus within the current
page. Opening a link in another tab carries the visit's filters, tab choices and continuation
and requests focus on the named section. A fresh read determines which links are still available.

The middle columns identify code and test boundaries. They do not establish that a particular
configuration passed an integrated visit or is available to the public. Record that evidence
with the [responsible owner](development/tasks/books.md).

| Region | Source and configured surface | Check boundary | What still needs proof or a decision |
| --- | --- | --- | --- |
| 1. Featured works | [Editorial reads](../services/kernel/src/zones/book-editorial.ts) retain author order, localized notes and optional Collection links. [Featured works](../apps/web/src/zones/book-page.tsx) shows a single eligible pick directly or a manual carousel with one position per admitted row. Work and Collection links return to their own row. | [Editorial entries](../services/kernel/test/zones/book-editorial.test.ts) | Reorder five entries, withdraw a work and revoke a cover. Compare the saved revision with a fresh visitor read, including the separate Collection destination. |
| 2. Daily pick and catalogue | The server selects a dated entry in UTC. The catalogue remains a separate route. | [Schedule validation](../packages/composition/test/book-editorial.test.ts) and [configuration](../services/kernel/test/zones/book-editorial-configuration.test.ts) | Compare two devices across midnight. Reject a conflicting day, withhold future choices and keep the catalogue shortcut on an empty day. |
| 3. New and Updated | [First listing](../services/kernel/src/semantic/book-lifecycle.md) and [chapter releases](../services/kernel/src/content/hosted-chapter-releases.ts) supply distinct [orders](../services/kernel/src/search/book-orders.ts). Updated collapses releases by Work. | [Order tests](../services/kernel/test/search/book-orders.test.ts) | List an old classic, edit an existing book and reindex. Release two chapters of one work, withdraw the latest and verify the previous eligible update on the page. |
| 3. Trending and Popular | The preview uses generated numbers. [Readership](../services/kernel/src/content/book-readership.ts) has a synthetic calculation only. | [Window arithmetic](../services/kernel/test/content/book-readership.test.ts) | Resolve participation, erasure and disclosure before any live collection or public ordering. Exercise repeated readers, ties, opt-out and zero baseline over two complete windows. |
| 4. Tags and genres | [Scoped groups](../services/kernel/src/zones/book-classification.ts) supply count-free labels for one active catalogue list. Web can combine exact Concepts and remove a selection even if it falls outside the current shortcuts. | [Classification](../services/kernel/test/zones/book-classification.test.ts) and [Web filters](../apps/web/tests/zone-book-page.test.tsx) | Verify a rename, a namesake in another scheme and a withdrawn witness during indexing lag, including an old continuation. Counts, representative covers and readership ranks need separate authority. |
| 5. New Serials and Latest Chapters | [Serial starts and releases](../services/kernel/src/content/hosted-chapter-releases.ts) distinguish first main-story publication from later occurrences. [Reader actions](../apps/web/src/zones/book-targets.tsx) request the exact chapter or an on-demand sample. | [Release cases](../services/kernel/test/content/hosted-chapter-releases.test.ts) | Pause and resume without resetting the start. Retain two chapter rows for one work. Change access between render and activation and withhold the affected bytes. |
| 6. Recently Completed and Top-Rated Completed | [Lifecycle evidence](../services/kernel/src/semantic/book-lifecycle.md) supplies completion. [Zone orders](../services/kernel/src/zones/book-orders.ts) use the comparable day or eligible rating score. | [Orders](../services/kernel/test/zones/book-orders.test.ts) and [public figures](../services/kernel/test/rating/public-figure-http.test.ts) | Exercise a bonus chapter, reopening and a changed prior epoch. Keep a valid zero and exclude missing scores before limiting. Confirm the displayed figure independently of rank. |
| 6. Popular Completed | Only the preview reorders this subset by readership. | Synthetic readership and lifecycle checks are separate. | Apply the approved readership rule to completed works before limiting. Fill the page even when every global leader is ongoing. |
| 7. Themed reading lists | [Editorial reads](../services/kernel/src/zones/book-editorial.ts) admit ordered Collection occurrences and their notes. | [Collection order](../services/kernel/test/library/collection-source-order.test.ts) and [editorial rendering](../apps/web/tests/book-editorial.test.tsx) | Keep two occurrences of one work distinct on return. Remove one, revoke the Collection and check every link and note. Count one canonical work in B. |
| 8. Chapter selections and classics guide | A guide can name a Work or an exact catalogue and chapter occurrence. The reader rechecks the target. | [Guide entries](../services/kernel/test/zones/book-editorial.test.ts) | Move a chapter, change translation and withdraw the exact target. Never substitute the first chapter. |
| 9. Recent reader reviews | [Zone review reads](../services/kernel/src/zones/book-reviews.ts) recheck the opening, excerpt, author and work. Web links the thread and work separately. | [Review discovery](../services/kernel/test/content/review-discovery.test.ts) and [sparse reads](../services/kernel/test/zones/book-reviews.test.ts) | Remove a review between reads, change spoilers and exercise an empty tail. Verify the text, order and both destinations against the mounted page. |

### Journeys shared by the nine regions

- **Edit and revisit.** The [editor](../apps/web/src/features/pages/editor-config.ts) and
  [Zone configuration](zones/configuration.md#configuration-publication-and-access) have separate validation
  boundaries. Check concurrent saves, changed release pins and independent visitor disclosure.
  Keep calculated membership out of editable content.
- **Refine and return.** Exercise the [configured catalogue](../apps/web/tests/native/books-zone-catalogue.host.test.ts)
  and [single-list return](../apps/web/tests/native/zone-single-list-return.host.test.ts) as an independent visitor.
  Compare the second page with that visitor’s API read. Open each same-title Edition by identity and verify
  focus on return. The Editions list uses its configured type and saved predicate. Exercise tag and genre
  choices separately on a Work list. Keep the current language and filters when a row disappears.
  A surviving section receives focus even on a sparse page. A refused read without a document can offer
  recovery but cannot establish absence. Recheck the direct target and old cursor, then compare a fresh
  list with the mounted rows. Check independent tabs and direct reload.
  Scoped title and credited-author queries and visitor-selected sort still need a native contract.
- **Continue the same list.** A bounded feed is a preview. A full list must retain the same
  population, predicate and order. Exercise missing art and credits, long titles and language
  fallback on the [ordinary catalogue](../apps/web/src/books/catalogue/README.md) and Zone routes.
- **Stay within budget.** Test the [plan](../packages/composition/test/book-selection.test.ts)
  and [native page](../services/kernel/test/zones/book-page.test.ts) with a missing or stale
  dependency. Require current results or an explicit refusal or retry.

## Delivery and acceptance

1. **Identity and scoped browse first.** Semantic and Web share fixture Concepts. Search and
   Zones return eligible tag links and a matching, refinable works list without requiring any
   popularity signal, image or total. Exercise the published definition, a saved configuration
   and the actual route. Add optional summaries only after proving the same population.
2. **Editorial and catalogue paths.** Zones, Library and Web persist ordered selections, daily
   scheduling, the actual Edition list and reading guides. Compare an editor's saved revision
   with an independent visitor read. Reject changes that exceed the page budget.
3. **Publication and reviews.** Semantic and Content expose first listing, serial status,
   chapter releases and review events. Search composes the date orders and scored completion
   subset. Open the exact chapter or review and return to the issuing row.
4. **Activity-dependent ranks last.** Validate the participation policy and complete-window
   aggregates independently. Only then offer Popular, Trending, Popular Completed and Popular
   tags. If readership is unavailable, offer an explicitly configured browse or editorial
   section under its own name. Keep the ordinary catalogue usable throughout.

Use these small counterexamples before testing volume.

- Give works A and B the same family tag and only B the historical-fiction genre. Include a
  duplicate occurrence of A, a translation of B, a namesake Concept from a different scheme and
  an out-of-scope work. The tag opens A and B exactly once. Adding the genre yields B. A
  localized rename preserves the selection. Withhold B's keyword statement while indexing is
  paused. Neither its former contribution nor its absence may leak through an exclusion, rank,
  count, image or cursor. After repair the tag opens A alone.
- In an isolated calculation use readers {1, 2} for A and {2, 3} for B. Family covers two
  works and reaches three readers. A different tag on one work with four readers wins Popular
  while family wins Common. Withdrawing A's contribution for reader 2 leaves three family
  readers. Withdrawing both contributions for reader 2 leaves two. These small sets test
  arithmetic only and must never be used to demonstrate public disclosure.
- Give one book 120 readers after 60, another 300 after 250. With both eligible, the former
  wins Trending and the latter Popular. Check boundary timestamps, delayed events, adjacent
  windows, correction replay, expiry and an event arriving after erasure.
- Publish two new chapters on one day, correct one and release a bonus after completion.
  Verify Updated, Latest Chapters and Recently Completed against Content and Semantic.
  Remove a review and the featured cover between page read and activation. No stale excerpt,
  image or chapter bytes may survive a confirmed denial.

For every increment compare API results and rendered identities using the same viewer on the
mounted entry. Cover anonymous, granted, ungranted and suspended viewers, empty and sparse data,
permission changes and retry. On phone and desktop exercise keyboard focus, touch, localized
labels, independent tabs, the two-row charts, chapter dialog dismissal and return from a deep page.
The [story](../apps/web/src/stories/zones/discovery/books.stories.tsx) exercises presentation. A fresh read
after a real source mutation is the decisive test for dynamic data.

## Design evidence

The [Books reference study](../ref/zone/books/reference-structure.md) separates genre shortcuts,
keyword discovery and chapter links. The [return study](research/reading-and-writing/book-discovery.md)
shows why scope, ordering and position travel together. These observations establish navigation
patterns only. Schema.org distinguishes [keywords](https://schema.org/keywords),
[genre](https://schema.org/genre) and [status](https://schema.org/creativeWorkStatus).
[SKOS](https://www.w3.org/TR/skos-reference/) separates Concepts, schemes and lexical labels.
REZICS narrows the two classification properties to Concept targets. A free-text Topic field
would lose that identity and the existing same-statement evidence.
