# Books discovery

A reader should be able to pick a tag, see the books it describes here, open a work or an exact
chapter, and return to the same selection. A curator should be able to change a selection without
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
| [Public Books entry](../apps/web/src/books/catalogue/README.md) | `/{locale}/books` hands the query and selected Work, Series or Edition type to Search. | Catalogue entry, personal shelf and reader navigation. This journey must keep working independently. |
| [Configured Zone](../packages/definitions/presentation/book/zone.json) | A user can instantiate this starter. Its home requests six works by name. `works` requests twelve per page by name. `editions` contains explanatory text and slots. | The [saved scopes](../packages/definitions/filters/book.yaml) include editions, but that page has no edition list. A starter change leaves previously saved Zones alone. |
| [Candidate Zone](../apps/web/src/zones/candidates/book.ts) | Synthetic results through the configured reader, including denial and readiness. | Rendering those states. |
| [Editorial home](../apps/web/src/zones/previews/books.tsx) | [Storybook](https://storybook.rezics.com/?path=/story/zones-books--home) uses local arrays, sample routes and an in-memory editor. | Page composition and interactions. The lists, metrics, chapter text, reviews and settings come from fixtures. |

The [preview catalogue](../apps/web/src/zones/previews/books.tsx) has 508 unique books. The rankings
draw only from the 264 [generated works](../apps/web/src/zones/previews/books-fixtures.ts),
including 132 serials and 66 completions. A correct production chart must consider every eligible
work in its declared population even when the results fit in two rows.

Source-backed configured reads require [Zone admission](zones.md#public-exposure-boundary).
A public Zone alone grants no catalogue read. Keep the source-free site available on its own terms.
Keep expansion of scoped Search, rankings and review discovery subject to their respective release
decisions. Never fill a denied or unready list with Global results or sample data.

## One identity from the homepage to the catalogue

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

The [classic data](../fixtures/literature/classics.json) uses `family` on four works. Both the
[Web fixture](../apps/web/src/kernel/fixtures/classic-books.ts) and the
[Semantic test](../services/kernel/test/semantic/literature-classics.test.ts) create Concepts per book.
A reverse lookup for any one of the four IDs therefore finds just one classic. The preview groups
equal strings and finds all four. Change fixtures to share a Concept per intended meaning within
a scheme. Bind the carousel, menu, filter, work chips and results to that selection. Replace sample
keys directly when connecting the native path. Keep the fixtures as examples, with no slug aliases,
compatibility tables or inference from English labels.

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
| New Serials | Currently ongoing serial works in B ordered by first qualifying main-story chapter release | Start date and disclosed chapter count if known |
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

Extend the Book profile with a serialization declaration and the existing
`schema:creativeWorkStatus` Concept property under a controlled publication scheme. Distinguish
ongoing, paused, completed and cancelled. Absence or unresolved conflict leaves status unknown.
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

The nine regions share one scrolling home. The three tab groups have independent selections.
The [fixture implementation](../apps/web/src/zones/previews/books-home-sections.tsx) supplies the
classification carousel and serial tabs.
“Preview” means fixture-backed in the [editorial story](../apps/web/src/stories/zones/books.stories.tsx).
“Tested surface” identifies existing test code and its limits. Each row still needs the native
check in the final column. No test result or deployment is inferred from a file's presence.

| Region and specified outcome | Backend implemented | Interface exposed | Tested surface | Missing capability and decisive check |
| --- | --- | --- | --- | --- |
| 1. Featured works in editorial order | Zone configuration, Subject summaries and Content media | Preview selects five works and links to sample lists | [Story](../apps/web/src/stories/zones/books.stories.tsx) and [Zone media](../services/kernel/test/zones/presentation-media.test.ts) separately | Composition and Web need an ordered selection with localized rationale, a work link and an optional separately labeled list link. Reorder, remove a work and revoke a cover. Re-read as a visitor. |
| 2. Daily pick and catalogue shortcut | Configured routes and a typed Books Search entry | [Preview](../apps/web/src/zones/previews/discovery-home.tsx) rotates featured rows by client day and shows the synopsis | [Catalogue](../apps/web/tests/book-catalogue-acceptance.test.ts) in isolation | Zones need a server-selected editorial slot with a UTC day, reason and eligible destination. Test midnight, different device clocks, conflicting picks and an empty day. The catalogue shortcut survives. |
| 3. Trending and Popular | [Search terms](../services/kernel/src/search/trending-searches.ts) and public Collection-count order measure other activity | Preview computes both from generated numbers | Story tab switching and [query trends](../services/kernel/test/search/trending-searches.test.ts) separately | Content, Accounts and Search need the readership policy, two complete windows, exact distinct sets, safe publication and scoped ranks. Test a repeated reader, zero baseline, a tie and opt-out. |
| 3. New | Subject creation and [index publication](../services/kernel/test/search/discovery-book-birth-cohort.test.ts) exist | Preview sorts a synthetic listing date | Birth and refresh, plus story rendering | Semantic and Search need a first-public-listing fact and order. A newly listed classic must precede a recently edited existing book. Reindex must preserve the result. |
| 3. Updated | [Hosted publications](../services/kernel/src/content/hosted-chapters.md) per Subject and catalogue | Preview sorts on the first element of a chapter array | [Publication growth](../services/kernel/test/content/hosted-serial-release-growth.test.ts) for a serial | Content needs a cross-work latest-release projection. Two new chapters produce one work. Withdraw the latest and verify the replacement and order. |
| 4. Tag shortcuts, menu and filters | Released [Book facets](../packages/definitions/test/book-recipe-facets.test.ts), [Concept search](search-conditions.md#concept-valued-statements) and count-free value reads | Work chips and Concept visits exist. Preview fixes eight labels and derives lists, lengths and first covers locally. | [Work chips](../apps/web/tests/subject-concept-tags.test.tsx), [facet disclosure](../services/kernel/test/search/facet-disclosure.test.ts) and preview links | Semantic, Search and Zones need shared term IDs, scoped grouping, selection and return. Add authorized summary and rank reads independently. Rename a term and verify its ID, list, count and cover after withholding a contributor. |
| 5. New Serials | Catalogue metadata and hosted contents, with no released Book serialization state | Preview selects six ongoing examples | Story and [hosted disclosure](../services/kernel/test/content/hosted-book-page-disclosure.test.ts) separately | Semantic and Content need explicit serial status, first release and visible count. Pause a work, then resume it without resetting its start date. |
| 5. Latest Chapters and sample reading | [Exact contents, metadata and body reads](../apps/web/src/books/reader/README.md#production-admission-and-links) | The reader exists. The story opens local paragraphs in a dialog. | Story dialog and hosted publication tests | Content needs the scoped release stream. Web needs exact linkage and on-demand sample authorization. Two releases remain two rows. Revoke access before opening the second. |
| 6. Recently Completed | The [release](../packages/definitions/release/rezics.json) gives Edition a status and Series an end date. Book lacks both. | Preview filters by a synthetic completion date | Story order changes, no native completion proof | Definitions, Semantic and Search need work-level status and date, editor and import support, and ordered selection. A bonus chapter leaves this order unchanged. |
| 6. Top-Rated Completed | [Rating figures](../services/kernel/src/rating/README.md) and Search rating order | Preview sorts sample means. Configured TypeList cannot request this order. | [Public figures](../services/kernel/test/rating/public-figure-http.test.ts) and story separately | Search must intersect the scored phase with completed works before limiting. Change the prior epoch and test a stale score, a true zero and an unscored work. |
| 6. Popular Completed | Requires both completion and readership | Preview reorders the completed subset | Story tabs only | Apply the same readership policy to eligible completed works. Make every global top result ongoing and still fill the completed page. |
| 7. Themed reading lists | [Collection source](collection-source.md), membership and previews | Two sample lists with descriptions and covers. The configured Members block requests ID order. | [Collection order](../services/kernel/test/library/collection-source-order.test.ts) and [preview](../services/kernel/test/library/collection-preview-public.test.ts) | Library and Zones need disclosed ordered occurrences, notes and scoped destinations. Preserve repeated entries and their distinct notes on the curated list. Count the book once in B. |
| 8. Chapter selections and classics guide | Authored text, routes, Collection entries and the hosted reader | Preview notes route to work overviews, including the chapter selections | Story guide and reading-list routes | Zones and Web need ordered, localized notes with explicit Work or exact chapter targets. Move a chapter, change translation and withdraw the target. Never substitute the first chapter. |
| 9. Recent reader reviews | Subject ReviewList and [public review discovery](../services/kernel/src/content/review-discovery.ts) | Three local excerpts link to works. Other surfaces have review threads. | [Review discovery](../services/kernel/test/content/review-discovery.test.ts) and story presence | Content and Search need latest eligible text reviews for B by opening publication time then thread ID. Recheck author, excerpt, spoilers and work. Link review and work separately. Remove a review between pages. |

### Journeys shared by the nine regions

| Specified outcome | Backend implemented | Interface exposed | Tested surface | Remaining work |
| --- | --- | --- | --- | --- |
| Edit, save and revisit | [Zone create, configure and visibility](zones.md#configuration-publication-and-access) with release pin and revision checks | Native configuration and a separate [visit-only editor](../apps/web/src/stories/zones/editorial-settings.tsx) | [Configuration](../apps/web/tests/zones-configuration.test.ts) and story save | Persist source references, permitted list definitions and localized editorial copy. Block editing the output of a calculated ranking. Prove reload, concurrent edits, changed release and visitor disclosure. |
| Browse, refine, continue and return | [Scoped order](../services/kernel/src/search/scope-ordered.ts) and [Zone membership](../services/kernel/src/zones/membership.ts) | [Sample catalogue](../apps/web/src/zones/previews/sample-catalogue.tsx) filters strings and uses page numbers. Native Zone visits use cursors. | [Books Zone](../apps/web/tests/native/books-zone-catalogue.host.test.ts) and [same-list return](../apps/web/tests/native/zone-single-list-return.host.test.ts) | Bind title and credited-author queries, exact filters, sort, tab and focus to the admitted list. Supply an actual Edition list. Verify a deep return through an edition and a work, including direct reload. |
| Accurate full lists and detail | Native Subject and hosted reader routes | Sample new, updates and finished routes use separately authored arrays. The [sample overview](../apps/web/src/stories/zones/book-overview.tsx) selects a subset of Subject blocks. | Story catalogue return and native scoped work visit | Feed every declared continuation from the same predicate and order. Retain canonical Subject metadata. Exercise full detail, missing author, missing art, long titles and language fallback. |
| Compose one affordable page | [Registry](../packages/composition/src/registry.ts), [read planning](../packages/composition/src/reads.ts) and [Zone reader](../services/kernel/src/zones/README.md) | Configured TypeList offers name, public Collection count and geographic distance. The editorial widgets run in trusted code. | [Read planner](../packages/composition/test/reads.test.ts), [public exposure](../services/kernel/test/zones/public-slice-exposure.test.ts) | Qualify closed block schemas, active-tab planning, typed read slots, localized editor and server rendering. Test a refused or stale dependency without emitting a partial success. |

## A bounded native page

Keep the configured page on `POST /v1/zones/{id}:readPage`. Evolve the shared registry, validation,
planner, Zone reader, generated client and [visit parser](../apps/web/src/zones/visit.ts) together.
The proposed model separates stored choices, request input and derived output. These are logical
records. The existing API does not yet accept these selection fields.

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
   before restoring focus. If the item vanished, focus its section and announce the change. A
   withdrawn destination loses its link, count, image and explanatory copy together. A persisted
   departure removes the rendered Books list and open sample before the document freezes. On
   restoration keep them hidden during the fresh read. If it stalls, Retry uses the same scoped
   address, including the selection, continuation and focus locator.

Use the [Zone page outcomes](zone-membership.md#native-routes-and-disclosure) as a unit.
A complete empty result is meaningful. A source-free section, an optional decoration and a required
ordered list have different dependencies. A progressing preparation returns 202 with continuation.
A blocked or failed required read keeps its native refusal or retry response. A successful page
cannot silently omit that ordered read. A withheld or unknown target stays concealed. Refresh under
unchanged authority follows the [shared pending states](development/feature-design.md#keep-loaded-content-visible-during-updates).
Clear affected content immediately on known withdrawal or viewer change. Keep successful responses
private and uncached.

### Capacity and maintenance

The [common limits](filtered-lists.md#budgets) are 16 distinct reads and 128 output slots.
Seven eagerly loaded work charts at 16 rows would already consume 112 slots before either serial
tab or any editorial content. Select only the active tab in each group. The existing planner walks
all registered children, so hiding inactive panels in CSS cannot enforce this limit.

This proposed maximum charges separate work summaries for chapter and review rows. Count every
owner call inside a logical read against its native work budget. The table is a design bound,
not a measurement of a working planner.

| Home region | Distinct reads | Maximum slots |
| --- | ---: | ---: |
| Featured and scheduled pick | 2 | 5 + 1 |
| Active discovery chart | 1 | 16 |
| Tag groups and optional work covers | 2 | 8 + 8 |
| Active serial rows and works | 2 | 6 + 6 |
| Active completed chart | 1 | 16 |
| Two Collection summaries and two ordered previews | 3 | 2 + 12 |
| Chapter selections, associated works and classics guide | 3 | 4 + 4 + 3 |
| Reviews and works | 2 | 3 + 3 |
| **Total** | **16** | **97** |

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
The [story](../apps/web/src/stories/zones/books.stories.tsx) exercises presentation. A fresh read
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
