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
[Page budget](#capacity-and-maintenance) · [Delivery and acceptance](#delivery-and-acceptance)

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
A deployment can instead bind the shortcut to a single native Zone UUID. Its anonymous
record must match the ID, be public, disclose a home route and have a unique role. The shortcut
replaces the current history entry with that canonical Zone address. The composed page owns Search,
the catalogue routes, navigation and all list reads. A missing, private, ambiguous or unavailable
binding offers retry and leaves the direct ISBN lookup available. It grants no Global fallback.
A starter document supplies no live Zone ID. Following, pinning and unfollowing a configured
Zone use the same native identity as any other Zone.

The [selection planner](../apps/web/src/feeds/topics.ts) works before sign-in and before a reader
chooses any interests. It selects at most three lists. The built-in host makes one public facet
request for up to eight tags and eight genres. A facet supplies a property and a Concept.
It carries no assertion of scheme membership, no count and no popularity claim. The order of
candidate topics rotates by UTC day. Books never assumes that unfiltered rating order is available.

**All books** works even when the catalogue has no tags or genres. It samples one public page
of up to 20 works in native ID order. Within that page the [preview](../apps/web/src/feeds/book-directions.ts)
rotates by UTC day and separates repeated titles and similar synopsis openings. The sample
makes no genre, ranking or publication-date claim. **Show other books** samples the next native
window on request. A final window can still show its remaining titles. **See all** and the saved
Search keep the complete Book predicate in normal title order. On small screens, six works
from an unpinned sample fill two rows when it is the only shelf. With competing shelves each
preview retains its own horizontal navigation.

On the built-in host, enter one or two phrases of up to 48 characters each. A positive direction
such as `想看音乐和建筑` produces separate literal Book searches for `音乐` and `建筑`. Each
retains its own display language, native relevance order and full Search destination. The reader
can replace a phrase, remove it for this visit or restore the original selection. A query without
matches stays visible with its own controls. Use the header for an exact title or ISBN.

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

**Edit interests** lists all pins, even if a term is hidden or a Zone has withdrawn its list. Unpinning
keeps the saved feed. Deleting the feed or changing a saved Search predicate removes its pin. A title
change retains the pin. The normal selection still reserves room for exploration when available.

Read one bounded native window per selected list. Render up to six current works on each shelf.
A literal search consumes each ranked window in groups of six before requesting its next page.
A failed read names the affected choice and keeps the other shelves usable. Recovery honors the
server’s retry deadline and waits for an explicit retry. One action can retry all reads waiting
for a cold index. An unsupported or denied choice has no automatic fallback.
Keep pinned controls separate. Omit covers already shown on a pinned shelf and explain a complete
overlap. Other selections can share a shelf. Each retains its own books, explanation, exact
**See all** destination and save action. Back from a book, full list or saved feed restores the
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

The [Zone Hero count](zones.md#hero-statistics) uses the current selection of works on Home and Works.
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
- Intersect a click with B using the existing [statement grammar](search-conditions.md#concept-valued-statements).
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
exhaust the [16-page configuration](zones.md#configuration-publication-and-access) and lose
the relationship between a shortcut and the active list. The Zone reader must resolve the selection
against the declared list. The Search [Zone condition](search-conditions.md#conditions-and-resource-meaning)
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
Real content needs cited, selected statements under the [public classification rules](../packages/definitions/README.md#public-classification-and-genuine-measurements).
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
count](../services/kernel/src/rating/README.md#question-and-public-figure-presentation) on the 0–10 display
scale. A zero mean is valid. Keep native vote units and the ordering score out of the caption. An incomplete
ordered response offers a retry at the same selection. A successful empty list retains its empty state.

New Serials keeps the Work link and offers a separate chapter link. Content supplies the current
selection of the same main occurrence that established the start date. A corrected chapter opens
at its current published revision. A bonus chapter, a draft or the first visible contents row
cannot substitute for that occurrence. The list receives no chapter body.

### Classification, coverage and readership

`POST /v1/subjects:facets` returns property, values with labels, per-property continuation and
freshness. Keep its [count-free contract](search-facets.md). Do not sort the first facet page by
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
cover click, search term, public Collection count, private Library state, [Footprint](footprint.md),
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

For Top-Rated Completed use the [standard Global question](../services/kernel/src/rating/README.md#thresholds-and-privacy)
and [Search order](../services/kernel/src/search/README.md#global-rating-order), restricted to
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
| 1. Featured works | [Editorial reads](../services/kernel/src/zones/book-editorial.ts) retain author order, localized notes and optional Collection links. [Featured works](../apps/web/src/zones/book-featured.tsx) shows a single eligible pick directly or a manual carousel with one position per admitted row. Work and Collection links return to their own row. | [Editorial entries](../services/kernel/test/zones/book-editorial.test.ts) | Reorder five entries, withdraw a work and revoke a cover. Compare the saved revision with a fresh visitor read, including the separate Collection destination. |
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
  [Zone configuration](zones.md#configuration-publication-and-access) have separate validation
  boundaries. Check concurrent saves, changed release pins and independent visitor disclosure.
  Keep calculated membership out of editable content.
- **Refine and return.** Exercise the [configured catalogue](../apps/web/tests/native/books-zone-catalogue.host.test.ts)
  and [single-list return](../apps/web/tests/native/zone-single-list-return.host.test.ts) through a deep
  Work and an Edition. Check locale, independent tabs, focus, direct reload and withdrawal.
  Scoped title and credited-author queries and visitor-selected sort still need a native contract.
- **Continue the same list.** A bounded feed is a preview. A full list must retain the same
  population, predicate and order. Exercise missing art and credits, long titles and language
  fallback on the [ordinary catalogue](../apps/web/src/books/catalogue/README.md) and Zone routes.
- **Stay within budget.** Test the [plan](../packages/composition/test/book-selection.test.ts)
  and [native page](../services/kernel/test/zones/book-page.test.ts) with a missing or stale
  dependency. Require current results or an explicit refusal or retry.

## A bounded native page

Keep the configured page on `POST /v1/zones/{id}:readPage`. Evolve the shared registry, validation,
planner, Zone reader, generated client and [visit parser](../apps/web/src/zones/visit.ts) together.
The [request contract](../services/kernel/src/zones/contract.ts) accepts a
[selection](../packages/composition/src/book-selection.ts) with up to 16 group choices and
16 filters. Each choice names a declared child by ID. Each filter names an active Book list,
a keyword or genre property, a scheme and a Concept. Combine the filters with the list's
fixed predicate. Keep order and source in the saved configuration. Each property has eight shortcuts.
Reserve places for selected terms that still have an eligible Work in that list. Match the exact
property, scheme and Concept. Use native Concept and scheme order within each priority and display
the retained terms in that same native order. Bind this choice to the prepared read. A selection
alone supplies neither a witness nor a label. If a term has no remaining witness or more than
eight terms of one property are selected, allow removal of unlisted terms without revealing
an old name, a count or an inferred label.

When two current shortcuts in one property share a label, give them separate option numbers
in list order. Readers can expand each option to compare its scheme and Concept IDs. The number
is local to this response. Only the native identities select or remove a term.

When a well-formed selection can no longer open a configured route, keep the ordinary missing
or error response. Let the reader explicitly clear the filters, tabs, continuation and focus
from that same address. Never infer which term failed, confirm the route exists or silently
substitute an unfiltered list. A temporary outage retains the scoped retry.

The records below also describe proposed summaries and rankings. Their presence here does
not grant a wire field or permission to publish.

| Record | Identity | Contents |
| --- | --- | --- |
| Saved section | Zone, route and stable node ID | Released source and list references, tab keys, fixed filters, permitted orders and destination |
| Editorial entry | Section and stable entry ID, or the owning Collection occurrence ID | Exact resource reference, position, optional effective day and localized rationale |
| Reader selection | Route, section and list key | Declared tab, typed filters and order. A continuation is valid only for this exact selection. |
| Classification group | List observation, property, scheme and Concept ID | Current labels, exact filter target, optional certified work count and optional cover reference |
| Ranked result | List observation, metric version, period and result identity | Ordered work, tag, occurrence or review reference and permitted evidence for that row |

1. **Configuration** validates result kind, fixed predicate, order and maximum rows together.
   Pick at most one scheduled entry per day and reject overlap at save. An empty or withdrawn daily pick disappears. Store no copied titles, cover URLs,
   readership totals, review bodies or calculated membership in the Zone.
   In the [editor](../apps/web/src/zones/book-editorial-editor.tsx), search for a Work, browse a
   page of public book Collections or enter an exact ID. The Featured picker can narrow Collections
   to the chosen Work. A guide also accepts a same-site chapter address. Keep only the catalogue
   and occurrence from the address. Clear both before replacing a linked Work. The visitor read
   checks the current published chapter and its association with that Work. A selection in the
   editor makes no promise about what a visitor can read.
2. **Reader selection** chooses one declared tab per group and admitted filter values for the
   selected list. Server validation binds them to the current route, section and release. Reject an
   incompatible value or unsupported sort before querying. A client cannot supply a different
   source, arbitrary grouping property, time interval, threshold, query program or viewer identity.
3. **Execution** intersects with B, selects the correct result unit and orders the full population.
   Search owns indexed membership and list order. Content supplies published occurrences, review
   eligibility and Rating figures. Library supplies authorized curated entries. Batch current
   labels and media from their owners. Keep owner-specific bodies behind their exact reader actions.
4. **Result** binds each slot to its list and selected order. Return disclosed identities, labels,
   evidence for displayed facts, the reporting cut where applicable, and an opaque continuation
   only when supported. Retain generation, privacy, release, source and viewer bindings server-side
   or in the owner's protected cursor. Keep claims out of the URL. Use the same authority on replay.
5. **Navigation** preserves independent tabs, applied filters, locale, list position and focus.
   Switching one tab resets that list's continuation. Keep valid sibling intent, reauthorizing each
   read. A changed aggregate generation restarts its list. Back and reload re-read current results
   before restoring focus. For a themed Collection match the editorial entry, Collection and
   membership occurrence together, even if another entry displays the same Work. These references
   can only locate a link in the fresh page. If the item vanished, focus its section and announce the change. A
   withdrawn destination loses its link, count, image and explanatory copy together. A persisted
   departure removes the rendered Books list and open sample before the document freezes. On
   restoration keep them hidden during the fresh read. If it stalls, Retry uses the same scoped
   address, including the selection, continuation and focus locator.

   Opening a Work, Edition, chapter or review in the current tab leaves a single focus hint on
   that browser history entry. Opening a chapter from a successful sample uses the same pinned
   reader destination and returns to its list title. On Back the list consumes the hint and
   matches the section, row and exact destination against fresh links. A missing match falls
   back to the section or page. A changed chapter release cannot focus a replacement chapter.
   The hint carries no title, body or permission. Other tabs and copied links keep the normal
   public address, including the explicit Work return when available.

   The overview, details and other tabs of a Zone Subject carry the same issuing list through
   one `via` value. The [Zone reader](../apps/web/src/zones/zone-read.ts) accepts one same-language,
   same-Zone configured route. After a missing member it checks that route against freshly
   disclosed navigation with the original credential mode. The response remains a missing page.
   It can offer a return to the list without naming the missing member or trusting its old contents.
   If the reader cannot establish that navigation, the page offers only ordinary recovery.
   A persisted departure hides the previous member and any list return, including a link from
   an initial missing page. Restoring that document requires fresh navigation evidence.

   The [Books list](../apps/web/src/zones/book-page.tsx) uses the opening occurrence when returning
   to a new serial. A completed list that lacks the original item shows a visible notice. On a
   later page the reader can reopen the first window with the same filters. A pending or failed
   section keeps its own retry state. Rechecking a mounted list leaves the reader's focus in place.

[Classification shortcuts](../services/kernel/src/zones/book-classification.ts) keep witness
identities during preparation. The page verifies their current membership, statements, labels and
generation after the other page reads, within the original work allocation. When a retained
window loses a confirmed row, the reader restarts from the first window with the same selection.
A missing summary or undecided membership alone cannot establish withdrawal.

Use the [Zone page outcomes](zone-membership.md#native-routes-and-disclosure) as a unit.
A complete empty result is meaningful. A source-free section, an optional decoration and a required
ordered list have different dependencies. A progressing preparation returns 202 with continuation.
A blocked or failed required read keeps its native refusal or retry response. A successful page
cannot silently omit that ordered read. A withheld or unknown target stays concealed. Refresh under
unchanged authority follows the [shared pending states](development/feature-design.md#keep-loaded-content-visible-during-updates).
Clear affected content immediately on known withdrawal or viewer change. Keep successful responses
private and uncached.

### Capacity and maintenance

The [read planner](../packages/composition/src/reads.ts) allows 16 distinct reads and 128 output
slots. It walks the selected child of each tab group. A feed references a Book TypeList outside
the tabs and accepts 1–12 rows. New Serials, Updated, Latest Chapters and Recent Reviews each charge two slots
per row. The [Zone reader](../services/kernel/src/zones/page-runtime.ts) also reserves 16 slots for
the count-free classification menu when a catalogue is present.

This example uses a six-work source and the most expensive active tab in each group. The menu
adds one request-local read to the nine Composition reads, for ten reads in total. The table
describes static allocation only. It cannot establish runtime cost, admission or a usable population.

| Region | Composition reads | Slots |
| --- | ---: | ---: |
| Source list and classification menu | 1 | 6 + 16 |
| Five featured works with Collection links and one daily pick | 2 | 5 + 5 + 1 |
| Updated with chapter targets | 1 | 12 × 2 |
| Latest Chapters with associated works | 1 | 6 × 2 |
| Active completed chart | 1 | 12 |
| Two Collections with six occurrences each | 1 | 2 × 7 |
| Guide with four chapters and three other works | 1 | 7 + 4 |
| Recent Reviews and works | 1 | 3 × 2 |
| **Total** | **9** | **112** |

The source list's displayed length does not bound its population. The current
[ordered reads](../services/kernel/src/zones/book-orders.ts) require a complete population
of at most 64 works for first listing or completion orders and at most 20 for hosted release
or serial-start orders. [Reviews](../services/kernel/src/zones/book-reviews.ts) have their own
candidate and preparation limits. Refuse an unsupported population. Never rank a visible prefix
as if it represented the entire Zone.

The [configured name list](../services/kernel/src/zones/complete-book-window.ts) has a direct plan for
a small published Book population without Collection mounts. Search must exhaust the published type
keys and actual name order in the same generation. It checks the rank and native Subject anchors again
on final use. These five candidate observations per Book share the existing ordered slot. A twelve-row
page has at most 75 keys, so this proof can cover at most fifteen Books, including a later page. Other
limits on bytes, identities, pairs and classification work can stop it earlier. This is a bound on the
whole indexed type before applying any saved filter.

The menu predicate and the selected predicate run over the same current grants, identities and
statement witnesses. Only the selected predicate narrows the ordered results. A retained cursor
carries no permission. If the direct proof cannot cover the entire type, the general source still
needs its own bounded evidence. An unproved read must retain progress or report unavailability.

Use existing direct indexes where affordable. Otherwise prepare ordered results with the
[shared work limits](filtered-lists.md#preparation-and-index-maintenance). Required logical keys
for new projections, within each owning partition, are as follows.

- Bind each result to the normalized admitted list, release, policy version, audience, reporting
  cut and source generation. Seek by that binding, sort tuple and stable identity. Enforce unique
  identities per result. Maintain reverse dependencies by source identity and affected result.
- Keep tag support unique by binding, property, scheme, Concept and canonical Work. Multiple
  supporting statements must survive removal of one witness. For approved readership, deduplicate
  by window, target and account across all supporting works. Removing one support changes the
  count only when the last support disappears. Keep contribution cleanup indexed by account and
  expiry. Never store reader identities in public Search documents or Zone configuration.
- Index chapter events by stream and occurrence, with ordered access by Work, release time
  descending and event key. Maintain separate cross-work event and latest-per-work orders.
  Index completion by status, comparable date descending and Work ID. Rank a review by opening
  publication time and thread ID. Replay publication events idempotently from exact revisions.
- Budget a build against the complete eligible input, including tag associations, distinct
  reader contributions, affected group supports, releases and withdrawals. A popular tag can
  touch many works. Never expand that fan-out in a page request or a single source transaction.
  Partition work into bounded resumable steps, including removal, correction and expiry. Retain
  the previous generation only while safe under the owner freshness rules. Invalidate unsafe
  membership, exclusions, order, counts, covers and cursors before disclosing anything.
  Prove currentness for the whole population, including records outside the visible prefix.
- Before enabling a plan, its owner must show physical key order, measured seeks, total build
  and cleanup work, bounded bytes and finite progress at the [three growth scales](filtered-lists.md#three-scale-checks).
  Reject unsupported plans before enumeration. Existing exposure grants and cost ceilings stand.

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
keyword discovery and chapter links. The [return study](research/book-discovery-return-astra.md)
shows why scope, ordering and position travel together. These observations establish navigation
patterns only. Schema.org distinguishes [keywords](https://schema.org/keywords),
[genre](https://schema.org/genre) and [status](https://schema.org/creativeWorkStatus).
[SKOS](https://www.w3.org/TR/skos-reference/) separates Concepts, schemes and lexical labels.
REZICS narrows the two classification properties to Concept targets. A free-text Topic field
would lose that identity and the existing same-statement evidence.
