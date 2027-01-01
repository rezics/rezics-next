# Books discovery

A visitor chooses **family relationships** and **historical fiction**, opens a translation
and returns. The host sets the eligible works, editable filters and return address.
[Serving a page](book-discovery-queries.md) covers requests, returns and work limits.

- [Trace a tag or Search return](#one-identity-from-the-homepage-to-the-catalogue) · [Discover and Catalogue](#visiting-the-books-zone)
- [List meanings](#what-each-list-measures) · [Nine configured regions](#capability-inventory)
- [Cost of a visit](#journeys-shared-by-the-nine-regions) · [Acceptance](#delivery-and-acceptance)

[Pick a book](../library/reading-choice.md) compares preferences with works and editions
in the Discover draft or private shelf. Custom Zones keep their own scope.

## Entry points and current data

The [Books shortcut](../../../apps/web/src/routes/books.tsx) follows [Zone entry rules](../zones/README.md#public-directory).
Opening `/{locale}/books` creates no follow.

| Host | Current behavior |
| --- | --- |
| No `BOOKS_ZONE_ID` | [Built-in Books](../../../apps/web/src/books/catalogue/README.md#discovery-and-reading) offers Discover and `?view=catalogue`. Each ready Work, Series or Edition frame admits its own browse and shelf links. Book also enables Discover shelves. |
| Explicit binding | Open the admitted Zone's authored Home. Its identity governs navigation, Search, lists, follows and pins. An unavailable binding leaves retry and direct ISBN lookup. The empty Library shelf checks the same binding before offering suggestions. |
| [Starter](../../../packages/definitions/presentation/book/zone.json) | Home requests six works. `works` and `editions` each request twelve in name order under [separate scopes](../../../packages/definitions/filters/book.yaml). It supplies no Zone ID and never updates saved copies. |

A text Home needs no reading controls or chapter requests. [Home](../../../apps/web/src/zones/book-page.tsx)
can offer Updates, Library, Feeds and a member's private checkpoint on the first unfiltered page.
Require an active, visible, non-geographic `schema:Book`-only TypeList with its native window.
Library checks access independently. ISBN lookup can return directly to the admitted site.

**Release boundary.** [First release](../../products/scope.md#public-systems) admits
[Book, Series and Edition searches](../../../services/kernel/src/search/request.ts) and
[preset lengths](../search/conditions.md#book-character-bands) for unscoped Books.
Other searches, scopes and rating sorts stay closed by default. [Facets](../../../services/kernel/src/search/http/routes.ts)
require `search_advanced`. A page without sources can open independently. For [configured reads and catalogue targets](../zones/README.md#public-exposure-boundary)
even owners need `zone_sources` and current source access. Never substitute Global or sample results.

## One identity from the homepage to the catalogue

**B** is the [readable Zone union](../zones/zone-membership.md#observable-membership) intersected with
`schema:Book` and the source list's fixed filters at one observation. Use Global Books only on
an explicit Global host. “All books” is host-relative. Count each canonical Work once across
redirects, overlapping sources and repeated Collection occurrences. Keep each editorial occurrence.

The [Book profile](../../../packages/definitions/catalogue/book.yaml) separates a Work from a Series
(`schema:BookSeries`), Edition (`bf:Instance`), hosted catalogue and chapter. Editions point to
Works via `schema:exampleOfWork`. Format uses `wdt:P7937`. Author searches follow
[credited creators](../search/conditions.md#text-and-order).

### Trace a tag and its return

**Configured Zone.** Share one paged Works route across tags within the
[16-page limit](../zones/configuration.md#configuration-publication-and-access).
A [selection](../../../packages/composition/src/list-selection.ts) names node, property, scheme and
Concept. Add [lengths](book-discovery-queries.md#a-bounded-native-page) to match any chosen range
on that list. A [Zone condition](../search/conditions.md#conditions-and-resource-meaning) alone cannot recover B.

A curator can order a list about families in historical fiction and explain each pick.
To find works by classification, AND a keyword and a genre with B. Replace these placeholders
with the exact IDs supplied by Semantic.

```json
{
  "and": [
    { "statement": { "property": "schema:keywords", "in": ["<family-id>"], "concept": { "scheme": "<tags-id>" } } },
    { "statement": { "property": "schema:genre", "in": ["<historical-fiction-id>"], "concept": { "scheme": "<genres-id>" } } }
  ]
}
```

**From a Work.** The [tag link](../../../apps/web/src/features/catalogue/work-tag-reading/view.tsx)
carries the Concept, property, source return and applicable spoiler and qualifier inputs.
Choose scheme and work type on the [Concept page](../../../apps/web/src/features/catalogue/concept-works/view.tsx).
In the [synthetic example](../../../apps/web/src/stories/subjects/sources/concept-works.stories.tsx),
follow **Time loop** (`schema:genre`) in Narrative structure, select Book and include descendants.
Exclude **Deserts** in Settings exactly. Geography has a namesake. Open *The Little Prince*,
return to the source and remove only the exclusion. Keep the original term, property, scheme,
mode, qualifier and spoiler limit. A changed query starts without the old cursor.

**From Book Search.** [Require and Exclude](../../../apps/web/src/search/criteria.md#edit-a-book-search)
produce `A AND B AND NOT C AND NOT D`. Repeated values of one facet admit alternatives.
Keep the submitted criteria and results until Apply. Missing or withheld evidence cannot
establish absence.

[Statement rules](../search/conditions.md#concept-valued-statements) require current statement
and target disclosure in the actual Context and pinned release. Keep qualifiers on the same
statement. Descendants require explicit selection and complete scheme closure. Exclude
spoiler-gated evidence from default shortcuts, totals and ordering.

**Same-year Editions on page two.** [Disambiguate](../../../apps/web/src/features/pages/catalogue-list-context/editions.ts)
identical titles with current descriptions in the title language, then short IDs. On Back,
[Search](../../../apps/web/src/search/results.md#return-focus-to-the-right-occurrence) rechecks
the exact link or focuses Results, including empty or refused continuations. A [configured return](book-discovery-queries.md#a-bounded-native-page)
matches section, row and destination. Keep the filters on loss. For browser Back from an
ordinary Work, Edition or Game in a Zone, a [one-entry hint](../../../apps/web/src/zones/reading-origin.ts)
can match the next or previous admitted member of the same list. Show the missing-row message
even when a neighbor receives focus. Without a match, focus the surviving section. Repeated
placements, chapter links and editorial selections require the exact occurrence.
A failed read alone cannot prove withdrawal.

### Choosing a printing in a Zone

A title can open a Work or one of several Editions. In a non-geographic list configured for
Editions alone or for Works and Editions together, use the same compact links on previews and
paged results. In the combined list, name the kind in the interface language. Keep the title
and its current description in the title language. Use a short identifier only when linked
choices of the same kind still look alike. Compare within the admitted window of up to 24
results (12 when paged). Keep source order and make no extra requests. A repeated title alone
cannot establish a relationship between a Work and an Edition.

In the [fictional reading group](../../../apps/web/src/stories/zones/source-previews/zones-candidate-book.stories.tsx),
select **Maps** for **Reading group picks**. Under **Winter reading**, open the illustrated
printing, return and open the paperback. Each return should focus its own link and retain
**Maps** on the first list. The Work also appears on that list. Opening it under **Winter
reading** should bring the reader back to that occurrence. The filter applies only to the
Work list that issued it.

### Replace the eight sample keys

| Sample keys | Meaning | Work property |
| --- | --- | --- |
| `family`, `society`, `war`, `city`, `journeys`, `coastal` | Themes including family relationships and coastal life | `schema:keywords` |
| `literary`, `history` | Literary fiction and historical fiction | `schema:genre` |

The [Collection showcase](../../../apps/web/src/kernel/fixtures/collection-showcase.ts) also uses
“Journeys and discovery” as a genre. Use [Concept identity](../../../packages/definitions/catalogue/classification.yaml)
and [selected citations](../../../packages/definitions/docs/evidence.md#public-classification-and-genuine-measurements),
never preview keys in native URLs. Preserve import IDs and references. Review ambiguous matches.
A work may have many tags or none. Keep unresolved keywords outside scheme groups. Renames,
translations, corrections and withdrawals must reach carousel, menu, chips and destination together.
The [four classics](../../../fixtures/literature/classics.json) share a family Concept. A localized
rename must preserve all four [Web](../../../apps/web/src/kernel/fixtures/classic-books.ts) and
[Semantic](../../../services/kernel/test/semantic/literature-classics.test.ts) matches.

## Visiting the Books Zone

**Catalogue** lets readers browse the released Books, Series or Editions and refine results
on the same page. The [catalogue address](../../../apps/web/src/books/catalogue/address.ts)
retains the chosen type, filters, order, languages and page. The type links remain available
during recovery. A title submission opens Search with the applied conditions and starts at the
first result. Back restores the catalogue visit. **Title or ISBN** separates title search from
[ISBN lookup](../../../apps/web/src/books/catalogue/README.md#native-isbn-returns). Direct ISBN links
work on either host. Only a fresh submission with one complete match can auto-open an Edition.
Back rechecks and lists the matches. See [Books for readers](../../products/guides/books.md).

**Discover** uses its own [planner](../../../apps/web/src/feeds/topics.ts) even before sign-in.
Select at most three shelves. Show up to six works from one window per selection without refill.

### Opening and retry

- Ask [anonymously](../../../apps/web/src/feeds/topic-read.ts) for up to eight keywords and eight
  genres together. Rotate suggestions by UTC day. A facet gives property, Concept and label
  without scheme evidence, count or popularity. **All books** can open without facets.
- If the combined read is preparing, [Try again](../../../apps/web/src/feeds/book-discovery.tsx)
  can split it after the server wait. Use each complete first page as it arrives. Retry only
  missing properties on their deadlines. Keep current choices and let later pages fill gaps
  or offer alternatives. Start combined on a fresh visit. Name failures, retain usable shelves
  and offer a joint manual retry for cold reads. Report a confirmed empty menu below the books.
  Avoid polling or replacing a denied choice.
- With no pins, interests or phrases, let the first readable shelf lead above controls and retries.
  Simultaneous results keep planner order. **Shuffle topics** changes movable choices for this
  visit, keeping a leading sample first if still selected. Show choices and retries before
  alternatives. On small screens a full sample opening alone keeps two rows as topics arrive.
  Other previews scroll horizontally. On short phones put leading title links above covers.

### Sample and text

**All books** sends [`bookPreviewDay`](../../../services/kernel/src/search/docs/requests.md#public-all-books-preview)
and no sort. Search starts at a daily slot in the published Book index. An opening without a ready
publication can use title then ID order. **Show other books** continues the original order and
UTC day with the returned cursor, even across midnight. Restart on publication change. A failed
access check cannot switch orders. **See all** and saved Search retain the Book predicate and
ordinary title order without the preview day.

[Web](../../../apps/web/src/feeds/book-directions.ts) spreads six picks across up to 20 works, advancing
one place a day. With 20 unchanged works and distinct titles and synopsis openings, three days
cover 18 works and the fourth reaches the last two. Similar openings and repeated titles have
lower priority, so repeats may come sooner. The final window can show remaining titles.

While facets prepare, **Topics in these books** can link up to two direct facts from displayed
works on the opening sample. Skip hidden, pinned, selected or repeated property–Concept pairs.
Distinguish namesake tags and genres by property. Add no read or reorder. Open the exact Book
filter in Search. Back restores the link or sample heading. The sample implies no rank or coverage.

**Show books** applies one or two positive phrases of up to 48 characters each.
`想看音乐和建筑` runs separate literal Book searches for `音乐` and `建筑`. Keep each language,
relevance order, empty state, replace/remove controls and full Search link. Consume ranked windows
in groups of six before continuing. Sample and text previews use anonymous requests without
statement filters. Classified Search previews use spoiler level zero. Neither grants Home card
or About post eligibility.

Typing preserves applied shelves and positions. Escape or restore returns to applied phrases
or clears the field. **Reset input and previews** clears temporary choices and restores first
groups. Authored Zones offer **Reset previews**. Both preserve pins and saved searches.

### Interests, pins and return

[Interests and feeds](../community/feeds.md#book-interests-and-topic-feeds) belong to signed-in readers.
Built-in Books can reuse a compatible text search or up to two positive **For You** preferences.
Skip Home suggestions containing any tab's normalized **Only here** reservation. Never use
learning history or Library rows. Send a suggestion only on selection. Trying it leaves settings intact.

Fill the first two places with temporary phrases, then matching interests. Reserve a place for
a different topic when available. Pair only adjacent interests. Hiding suppresses a suggestion
until restored. A hidden scheme-free facet covers all schemes for that property and Concept.
Keep interests and feeds intact.

[Authored discovery](../../../apps/web/src/zones/book-interests.tsx) needs a first page, an active
non-geographic Book list with disclosed scheme-qualified choices and a confirmed paged destination.
Choose one host by earliest applicable pin, matching interest, then page order. Preserve route,
node, tab, fixed predicates, revision and authorized continuation. Manual filters suppress
suggestions. Offer topic saving only for one or two applied, currently disclosed terms on the
list. Keep other sections intact. Never widen or fetch a substitute list.

[Pinning](../../../apps/web/src/feeds/book-pins.ts) saves or reuses an exact feed in one update.
Allow two pins total. Each uses one of three reads on its original host. Keep display language
and require every Zone term on its original list. Pins survive swaps and renames independently
of sidebar placement, Home tabs and interests. A third pin request offers both unpin actions.
**Edit interests** lists even hidden or withdrawn pins. Unpinning keeps the feed. Deleting it
or changing its Search predicate removes its pin.

Show shared covers once. Link matches on pinned shelves from the later selection's own six places.
Keep pinned controls separate. Movable selections can share a shelf while retaining their own
books, explanation, save action and **See all** link. Switching to the sample changes only the preview.

[Back](../../../apps/web/src/feeds/book-discovery.tsx) from a work, full list or feed rechecks the
same windows before restoring order and opener. Keep selection, phrases, day, cursor and offset
in router memory for that entry. Keep results and phrases out of the Books URL and history state.
Explicit Search uses its canonical address. A new visit starts from current access and preferences.

[Continue](../../../apps/web/src/books/catalogue/zone-bar.tsx) opens the first available saved chapter
from the bounded Library preview with exact publication, body, position and Zone return.
Updates, Library and Feeds own their destinations. An exhausted empty Book shelf offers
[Find a book](../../../apps/web/src/books/catalogue/empty-shelf.tsx) on demand or links to the
bound Zone. Keep private rows, updates and positions out of public recommendations.

## Editorial and source boundaries

Curators change [sections](../zones/zone-sections.md#discovery-sources) in saved configuration.
Charts must follow current facts across the whole eligible population, even for two rows.

The [candidate Zone](../../../apps/web/src/kernel/fake/zone-candidates/book.ts) simulates reader responses,
including denial and preparation. The [Storybook home](https://storybook.rezics.dev/?path=/story/zones-books--home)
uses [sample routes and in-memory editing](../../../apps/web/src/zones/previews/books.tsx). Its lists,
metrics, chapters, reviews and settings are fixtures. Only the [23 fictional works](../../../apps/web/src/zones/previews/books-fixtures.ts)
supply rankings, including six ongoing and sixteen completed serials. Four classics complete the preview.

## What each list measures

[Configured previews](../../../packages/composition/src/book-feed-component.ts) admit seven orders.
[Zones](../../../services/kernel/src/zones/page-runtime.ts) send six to [Search](../../../services/kernel/src/search/book-orders.ts)
and reviews to a separate reader. Select the eligible unit before ordering and limiting. Any
full list must keep the same population, predicate and order. A name list cannot continue a chart.

| Order | Unit in B, newest or highest first | Display |
| --- | --- | --- |
| New | Work by first public REZICS listing | UTC listing day |
| Updated | Work by latest eligible chapter release | Exact chapter and release time |
| Latest Chapters | Each eligible release, including several chapters per Work | Work, chapter, time and reader link |
| New Serials | Ongoing serialized Work by first main-story release | UTC start day, Work, current opening chapter and disclosed count if known |
| Recently Completed | Completed serial by comparable main-story completion day | Recorded Gregorian day |
| Top-Rated Completed | Completed serial by current Global score | Published mean on 0–10 scale and vote count |
| Recent Reviews | Review by opening publication time | Current excerpt, author, thread and Work links |

Break time ties by ascending Work ID, occurrence then catalogue for individual chapters,
or thread ID for reviews. Preserve native facet and Collection occurrence order.
[Cards](../../../apps/web/src/zones/book-feed-caption.tsx) use supplied facts. Retry incomplete
reads at the same selection. Keep a successful empty result empty.

Top-Rated Completed uses the [standard Global question](../../../services/kernel/src/rating/docs/figures.md#thresholds-and-privacy)
and scored phase of [Rating order](../../../services/kernel/src/search/docs/rating-order.md).
Require the current prior epoch, score descending, normalized name then ID. Include valid
zero and exclude missing or stale scores. Display the [published figure](../../../services/kernel/src/rating/docs/figures.md#question-and-public-figure-presentation)
without the ordering score or raw vote units. The preview's raw mean and 20-vote cutoff are synthetic.

### Classification, coverage and readership

**Browse by tag** needs an exact link and label. Keep **Genres** separate.
[`POST /v1/subjects:facets`](../search/facets.md) returns labels, values, freshness and per-property
continuation without counts. Its [scope selectors](../../../services/kernel/src/search/http/facets.ts)
cover Realm and Collection. Global facets cannot establish Zone membership.

[Zone runtime](../../../services/kernel/src/zones/page-runtime.ts) selects one active, non-geographic
Book-only list for the menu. Prefer `works`, then the first paged list, then the first eligible
list on a discovery page. The [menu](../../../services/kernel/src/zones/book-classification.ts) uses
the saved population before reader narrowing. Retain witnessed selections first, then other
groups. Display up to eight per property in Concept and scheme order. Allow removal without
reviving lost labels.

- **Hero.** The [first displayed labelled list](../zones/reading.md#hero-statistics) owns the statistic.
  The starter counts selected Works on Home and Works, Editions on Editions. Require complete
  current proof even for zero. Clearing the label or losing evidence removes the link.
- **Coverage.** B(K) includes every Work in B with the eligible tag statement K, even without
  activity. A count must equal its size at that observation. **Common tags**, if offered, uses
  this count. A cover needs a bounded choice of the first usable image in destination order
  with current Work, variant, credit and rights. Omit either without separate summary authority.
  Never sort the first facet page by frequency or query per chip.
- **Popular tags.** Union reader identities across B(K). One reader of two matching books counts
  once for K and may count for another tag. Open all B(K) by title, including inactive books.

### Proposed readership policy

**Disabled.** [Content](../../../services/kernel/src/content/book-readership.ts) calculates synthetic
examples only. The following defaults authorize no collection or public ranking. Keep the
ordinary catalogue available. Label a configured browse or editorial alternative by its own name.

At the latest complete UTC midnight T count distinct eligible hosted readers per Work in
`[T − 7 days, T)` (C) and `[T − 14 days, T − 7 days)` (P). **Popular** uses C. **Popular Completed**
restricts B to completed serials before limiting. **Popular tags** uses the current reader union.
**Trending** requires sufficient samples in both periods, positive P and positive growth.
Compare `(C − P) / P` before rounding. An incomplete window cannot yield zero. Sort descending,
then Work or group key ascending. Publish the cut, localized window, rounded growth and only
permitted counts. Expire at the next due cut. New is independent.

Require explicit participation by a signed-in account intentionally and successfully opening a
currently public chapter with independently authorized Work and chapter bindings. Deduplicate
across days, devices, editions and chapters per window. Catalogue-only works lack this measure.
Exclude anonymous, automated, editor, retry, prefetch, preview and withheld activity. Never
infer readership from cover clicks, queries, Collection counts, Library, [Footprint](../library/footprint.md),
checkpoints, purchases or logs.

Content and Accounts must settle validation, abuse, reader and work thresholds, rounding,
withdrawal, erasure, retention, expiry and replay. Approve fixed public populations and cuts.
Prevent differencing via private mounts, arbitrary filters, audiences, order or adjacent windows.
Keep identifiable contributions only for approved computation and correction. Return no
contributor keys. The fixture thresholds of 80 and 35 carry no disclosure authority.

### Four clocks and a work lifecycle

| Clock | Owner decision |
| --- | --- |
| Bibliographic publication | Semantic preserves `schema:datePublished` at source precision. A classic can predate REZICS by centuries. |
| First listed | Earliest public catalogue admission among current originals. Preserve evidence across merges and splits. Drafts, aborted imports, edits, reindexing, restoration and Zone mounts cannot reset it. |
| Chapter release | Content preserves the occurrence's first public release in its stream across corrections and reordering. |
| Main story completed | Semantic requires evidence for the serialized Work. A bonus may change Updated alone. Library, Edition and Series dates cannot decide status. |

The [server-bound scheme](../../../services/kernel/src/semantic/book-lifecycle.md) governs `wdt:P7937`
and `schema:creativeWorkStatus`. Missing bindings leave status orders unready. Separate ongoing,
paused, cancelled, completed and unknown. Missing or conflicting evidence cannot establish status.
Reopening removes the Work from completed lists until a new completion. Keep effective date,
precision and references on the selected statement. Only Recently Completed requires day precision.
Verified undated completions can qualify for the other two completed charts.

[Zone orders](../../../services/kernel/src/zones/book-orders.ts) request the canonical Work stream
with `editionId: null` and `language: null`. [Content](../../../services/kernel/src/content/hosted-chapter-releases.ts)
resolves one stream and withholds ambiguity. Any edition or language choice needs explicit binding.
Retain catalogue, occurrence, publication revision and language for resolution. Withdrawal
can reveal the previous eligible update. Restoration preserves the original release time.

New Serials needs original and current disclosure of the first main occurrence. Leave the start
unknown without evidence. Never substitute a bonus, draft or first visible contents row. Keep
the Work link separate. Sample and reader open the same current revision after correction.
Withdraw the sample and link on confirmed loss. Lists carry no bodies. Count only disclosed,
distinct chapters in the stream, excluding parts. Omit unknown counts. Never infer from a
contents page length or [reported catalogue total](book-editing.md#character-word-and-chapter-counts).

## Capability inventory

The [nine-region story](../../../apps/web/src/stories/zones/discovery/books.stories.tsx) illustrates
one layout. Use the linked cases to plan checks on a saved Zone. They establish no release status.

| Region | Configured path or limitation | Decisive change |
| --- | --- | --- |
| 1. Featured works | [Editorial reads](../../../services/kernel/src/zones/book-editorial.ts) preserve order, localized notes and optional Collection links. [Web](../../../apps/web/src/zones/book-page.tsx) shows a lone pick directly or a manual carousel with one position per admitted row. | [Reorder five](../../../services/kernel/test/zones/book-editorial.test.ts), withdraw one and revoke art. Check both destinations return to their own row. |
| 2. Daily pick and catalogue | The server selects today's UTC entry. Catalogue remains separate. | [Reject duplicate days](../../../packages/composition/test/book-editorial.test.ts). Compare two devices over midnight. Withhold future picks and keep catalogue navigation on an empty day. |
| 3. Work charts | [New and Updated](../../../services/kernel/test/search/book-orders.test.ts) use separate clocks. Trending and Popular are [synthetic only](../../../services/kernel/test/content/book-readership.test.ts). | List an old classic, edit and reindex it. Withdraw the latest chapter and recover the previous eligible update. |
| 4. Tags and genres | [Scoped shortcuts](../../../services/kernel/test/zones/book-classification.test.ts) refine one list. [Controls](../../../apps/web/tests/zone-book-page.test.tsx) can remove an unlisted term. | Rename a term and withdraw one witness during lag. Check the old cursor and a fresh visit. |
| 5. New Serials and Latest Chapters | [Reader actions](../../../apps/web/src/zones/book-targets.tsx) open an exact chapter or sample on demand. | [Pause and resume](../../../services/kernel/test/content/hosted-chapter-releases.test.ts) without changing the start. Revoke access before opening. Withhold the affected bytes. |
| 6. Completed charts | [Date and score orders](../../../services/kernel/test/zones/book-orders.test.ts) use different eligibility. Popular Completed remains a proposal. | Reopen after a bonus, change the prior epoch and compare a [valid zero](../../../services/kernel/test/rating/public-figure-http.test.ts) with a missing score. Test the proposed subset when all global leaders are ongoing. |
| 7. Themed lists | [Collection order](../../../services/kernel/test/library/collection-source-order.test.ts) preserves repeated occurrences and their notes. | [Return](../../../apps/web/tests/book-editorial.test.tsx) to each occurrence, remove one, then revoke the Collection and check every note and link. |
| 8. Chapter selections and classics | A guide references a Work or an exact catalogue and chapter occurrence. | Move the chapter, change translation and withdraw it. Never substitute the first chapter. |
| 9. Recent reader reviews | [Review discovery](../../../services/kernel/test/content/review-discovery.test.ts) and [Zone reads](../../../services/kernel/src/zones/book-reviews.ts) check disclosure. | Remove a review, change spoilers and reach a [sparse tail](../../../services/kernel/test/zones/book-reviews.test.ts). Compare text, order and both links. |

### Edit the configured page

- In the [editor](../../../apps/web/src/zones/book-editorial-editor.tsx), look up a UTC day, fill an
  open day or edit a pick. Daily blocks share a calendar across layout slots. The [draft plan](../../../apps/web/src/zones/book-editorial-plan.tsx)
  sorts notes by day without rewriting document order. The visitor sees only today's eligible
  selection. A [guide](../../../packages/composition/src/book-editorial.ts) allows four chapters and
  three classics separately. An incomplete chapter pair stays editable until completed or cleared.
- The [canvas](../../../apps/web/src/features/pages/book-canvas.tsx) and picker share eligible lists.
  Use a type shortcut or enter a type in each row. [List tabs](../../../packages/composition/reads.md#list-tabs-and-work-filters)
  also accept lists of other types. A feed requires a standalone Work-only
  list without location filters. Renaming preserves the binding. Moving it into tabs disqualifies
  it. Replace a lost reference explicitly. Choose a default child. The initial list tabs use
  name and public Collection count. Collection count measures public inclusion only.
- **Add chapter tabs** requires an explicit source. It inserts Latest Chapters (active), Updated
  and New Serials with six places each if the page budget allows. Reuse a matching group.
  Undo removes the insertion in one edit. Save changes only that Zone.
- The canvas explains list, source, order, effective size and default tab without visitor reads.
  The [saved preview](../../../apps/web/src/features/zones/editor/preview.tsx) reads the returned revision.
  Inspect active orders and sources, then return to the exact block even for shared reads.
  Inactive tabs issue no read. A withheld pick cannot be replaced by draft content.

### Navigate a configured selection

[On this page](../../../apps/web/src/zones/reading-index.ts) lists multiple mounted sections in order.
A tab group counts once. Jump locally or open the named section in a new tab with visit filters,
tabs and continuation for a fresh read. A [filtered list link](../../../apps/web/src/zones/book-filter-share.tsx)
requires a disclosed public route and all selected terms for that list. It carries locale, that
list's filters and containing tab. The recipient starts on page one under their own access.

When source and feed agree, the feed links to its filter controls. Clearing there keeps other
choices and focuses the feed on page one. At the page limit of 16 filters, each group points to the next
selected list with current controls and explains removal. Offer an explicit visit reset if a list
disappears, concealing its former name. [Return hints](../../../apps/web/src/zones/reading-origin.ts)
locate fresh links only. A copied link or stale cursor grants no access.

### Journeys shared by the nine regions

Apply [first-release growth](../../architecture/scale.md#first-release-growth) to a complete visit.
One and three billion records are planning scenarios. Vary the total population `N` and
hot partition or tag `H` independently of affected records `n`, source fanout `p`,
returned rows `k_rows` and admitted bytes `k_bytes`.

1. **Discover → Search → Back.** Charge the three Type frames, combined and split [facet reads](../search/facets.md#cost),
   selected windows, card facts and fresh returns. For the [daily Book index](../../../services/kernel/src/search/docs/cost-filters.md#scope-direct-and-prepared-plans),
   at most two ranges together yield up to 21 keys for 20 slots including lookahead.
   Add index descent, the optional four-Book topic read and disclosure checks. Title fallback
   and text relevance have different plans.
2. **Tag → results → Edition → return.** Charge [statement and exclusion evidence](../search/conditions.md#cost)
   across the selected closure, including rejected candidates and old cursor checks.
   The [literary adapter](books.md#literary-work-reader-cost) added zero requests
   in fixtures with 64, 512 and 4,096 unrelated Subjects. Charge native SQL, response bytes
   and a fresh page read on each return separately.
3. **Configure → refine → revisit.** Compare [planned slots](book-discovery-queries.md#capacity-and-maintenance)
   with [Zone work](../zones/zone-membership.md#cost). [Name order](../../../services/kernel/src/zones/complete-book-window.ts)
   excludes Collection mounts. [Search](../../../services/kernel/src/search/zone-book-window.ts)
   filters after exhausting the Work type. At five observations per Book, a 12-row budget of 75
   covers 15 Books. Plan larger scopes separately. For an exact Edition type, seek by published
   name and ID, recheck the page and one successor, and omit partial totals.
   [Classification](../../../services/kernel/src/zones/book-classification.ts) may traverse every
   source and witness for eight terms. Count each step and final check.
4. **Publish → rank → open → withdraw.** A six-row [ordered preview](../../../services/kernel/src/zones/book-orders.ts)
   still requires complete membership. More than 20 Works for releases or starts, or 64 for
   listing or completion orders, exceeds the current plan. A 65th Work could be newest.
   Return `unsupported_query` on overflow. [Updated and Latest Chapters](../../../services/kernel/src/search/book-orders.ts) allow three release windows
   per observation to settle ties, with fresh validation before delivery. Reviews use a
   separate bounded seek. Separate [point publication](../../../services/kernel/src/content/hosted-publication.md#point-publication-for-serial-books)
   and exact reader checks from population rebuilds, invalidation and cleanup.

[Web](../../../apps/web/src/zones/zone-read.ts) follows up to four advancing Zone page continuations
by default and can restart a stale cursor once. Honor 503 waits. Charge retries, cancellations
and replay. Beyond the direct limits, require indexed access or bounded steps with persisted
progress through correction and expiry. Show [three-scale evidence](../search/filtered-list-cost.md#three-scale-checks)
for deep, empty and denied visits, examined keys, nested checks, bytes, heap and total
resumable work. Estimate storage, throughput and catch-up separately.

## Delivery and acceptance

Use [the owner assignments](../../development/tasks/books.md) in this order. Keep scoped title,
credited-author and reader-selected sort on configured lists pending a native contract.

1. **Identity and browse.** Give A and B a family tag and only B the historical-fiction genre.
   Add a duplicate A, translation of B, namesake in another scheme and out-of-scope Work.
   Expect A and B once, then B alone. Rename the tag. Withhold B's statement while indexing
   lags. Neither the old contribution nor inferred absence may leak via exclusion, rank, count,
   art or cursor. After repair only A matches.
2. **Editorial and catalogue.** Check [editor](../../../apps/web/src/features/pages/editor-config.ts)
   and [save validation](../../../services/kernel/test/zones/book-editorial-configuration.test.ts)
   separately. Exercise concurrent saves, changed release pins and budget rejection. Have an
   independent visitor cross midnight. Compare page-two API and rendered identities on
   [configured Books](../../../apps/web/tests/native/books-zone-catalogue.host.test.ts) and
   [single-list return](../../../apps/web/tests/native/zone-single-list-return.host.test.ts).
   Keep Edition predicates separate from Work filters. Recheck direct targets, locale, reload
   and independent tabs after a withdrawal.
3. **Publication and reviews.** Release two chapters in a day, correct one and add a bonus
   after completion. Expect two initial chapter rows, one updated Work and unchanged completion.
   Withdraw a chapter, review and featured cover between read and activation. Confirmed denial
   must retire the affected bytes, text, image and links.
4. **Readership last.** In isolation A's readers {1, 2} and B's {2, 3} give family two works
   and three readers. A one-work tag with four readers wins Popular while family wins Common.
   Removing reader 2's support on A leaves three, removing both leaves two. At eligible sizes,
   120 after 60 beats 300 after 250 for growth but loses on volume. Check ties, zero baseline,
   cut boundaries, delayed events, opt-out, correction replay, expiry and post-erasure arrival.
   These examples authorize no public disclosure.

Compare the mounted route and API as the same viewer across anonymous, granted, ungranted
and suspended cases. Include sparse windows, changed permissions and retry. On phone and
desktop check keyboard and touch, localization, long titles, missing art and credits, two-row
charts, chapter dismissal and deep return. Use a fresh read after a real source mutation to
establish dynamic behavior.

## Design evidence

[Reference layouts](../../../ref/zone/books/reference-structure.md) and the [return study](../../research/reading-and-writing/book-discovery.md)
inform navigation only. The [Edition return story](../../../apps/web/src/stories/discover/search/book-results.stories.tsx)
models duplicate titles. The [daily index case](../../../services/kernel/test/search/growth-type-collection-rank.test.ts)
isolates wrap, lookahead and publication changes. A [composition plan](../../../packages/composition/test/list-selection.test.ts)
and [native selection case](../../../services/kernel/test/zones/book-page.test.ts) cover separate steps.
The [independent visitor check](../../development/tasks/books.md) remains open for live Editions,
filtered return and withdrawal. None of these examples establishes whole-visit cost at scale.

[Douban’s edition list](https://book.douban.com/works/1142073) gives same-title translations
different links and shows translators, publishers and publication dates beside them.
[One destination](https://book.douban.com/subject/1084336/) repeats those details and adds
the ISBN. [Open Library Search](https://openlibrary.org/dev/docs/api/search) can select a
matching Edition for a Work. Its [query implementation](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/plugins/worksearch/schemes/works.py#L416-L467)
forwards applicable filters and boosts language, access and cover availability.

For REZICS, put the distinguishing evidence in the destination link. The [Zone response](../../../services/kernel/src/zones/page-runtime.ts)
supplies a summary for each admitted row. It cannot establish the best printing, infer a
translator or transfer a Work tag to an Edition. Keep each disclosed destination and leave
unavailable details out.

Schema.org separates [keywords](https://schema.org/keywords), [genre](https://schema.org/genre)
and [status](https://schema.org/creativeWorkStatus). [SKOS](https://www.w3.org/TR/skos-reference/)
separates Concepts, schemes and labels. REZICS uses Concept targets for both classification
properties to preserve identity and same-statement evidence without a free-text Topic resource.
