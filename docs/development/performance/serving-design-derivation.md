# Capacity bounds for equivalent serving designs

[Serving-design summary](feasible-design.md) · [Capacity evidence](capacity.md) · [Performance acceptance](../../areas/performance.md#acceptance)

Prefer a live, set-oriented reader if it fits the combined resource budget. Use a revision-addressed
projection where the live reader exceeds that budget and the saved read work pays for maintenance,
stale reads and repair. Both paths need a recoverable publisher with independent budgets for native
work, external bulk work and visibility. The numbers below are conditional bounds for candidate
designs. The scope follows `f39310d15d6` and the separate acceptance axes in `d170f3a7cfe`.

## Observable equivalence

Let `X(t)` be committed owner state at cut `t`, including facts, identities, releases and
authority. Let `I(g,s)` denote the actual searchable snapshot at observation `s` of physical
generation `g`. A cut is an owner-supported observation with the required ordering and fencing.
An index point in time freezes the physical input to ranking and pagination. Its authority
still comes from the current owner. [OpenSearch point in time](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/)

- **Detail.** Return the complete native DTO for the subject, requested languages, release and viewer,
  including nested facts, provenance, variants and ordering where exposed. A replacement proof must
  show that every input affecting the payload or its disclosure was valid for an admissible owner
  observation. A current authority observation follows preparation where the owner requires it.
  An authority change before that observation must withhold or enter the existing recovery path.
- **Search.** For the same normalized query, viewer, release, physical generation and keyset frontier,
  run the admitted ranking. Return the same ordered, fully disclosed distinct results and match
  evidence, with the same facet/count confidence, lookahead, exhaustion and confidential continuation.
  The query has a total order including its tie-break and null rules. Whole-query FINAL must prove the
  selected window and its prefix/frontier under the original execution and current dependencies.
  This includes absent related edges, higher-ranked excluded or newly eligible candidates, both
  original and canonical identities, and operands of correlated negation. A proof for
  `NOT EXISTS(y: Edge(x,y) AND P(y))` includes the relevant edge range and changes to eligibility
  of matching targets. Keep counts and cursors confidential for withheld results. A stale or
  unavailable proof returns the owner's existing refusal, retry, restart or preparation outcome
  under the original deadline, work and admission limits.
- **Create.** For the same authorized operation and idempotency identity, atomically commit canonical
  state, uniqueness, provenance, the original receipt and the required durable outbox obligations.
  Acknowledge after durable commit with the recorded settings. Lost responses and concurrent
  attempts resolve to the original outcome. Revalidate late authority through the command's native
  custody. Charge failed and repeated attempts even when they produce no new commit.
- **Publication and revocation.** Every eligible committed Book must converge to exact-ID public
  visibility through each required active-generation lane, with its source version, correct index
  state and durable checkpoint. A relevant revoke committed before current authorization must
  take effect even with an old PIT, pending repair, stale DTO or unrefreshed index. Overlapping
  operations follow the owner observation order. Keep generation replacement, erasure and replay
  semantics through crash and restart. A client token or old grant requires fresh owner evidence.
  Zanzibar illustrates the use of a causal revision to prevent a newer content change from being
  served with older permissions. Rezics additionally needs proof of ranked-query completeness.
  [Search owner contract](../../../services/kernel/src/search/README.md) · [Search recovery and keysets](../../areas/search.capabilities.md#freshness-and-recovery) · [Zanzibar](https://www.usenix.org/conference/atc19/presentation/pang)

A compact proof is admissible only if any committed change that could alter the observed answer
changes the proof or is covered by an exact repair. Otherwise two inputs can produce identical
evidence and different required responses. A concurrent insertion above the returned keyset
boundary, a relation insertion invalidating a negative, and an A → B → A release transition
are three controls for this property. A payload hash can detect changed bytes. The authority head
also has to detect a change of authority with unchanged bytes.

## Common-family publication

The frequent reader journeys and Create need different work bounds at the same physical cut. For chronological
Realm and Board pages, use the owning scope, timestamp and unique identity in the index order. Seek the next
page directly and compose the complete public result with current owner disclosure. For Detail, resolve the
current version and address its admitted dependency set. Grow unrelated Boards, other relations and historical
versions independently while holding the returned page and live dependency set fixed. For Search, benchmark
the exact ordinary ranked family including title, tag and word count, along with a bounded general path.
The application must price an admitted complex query's candidate proof and competing resources even when it
returns an empty page. [Measured Board and Search paths](relationship-search.md) ·
[Complete Detail observations](public-detail-batching.md)

### Catalogue search reference and decision

Bookbot is a close production reference for books with structured filters and mutable availability.
Its 5.30 million-document live index preserves same-copy filters and title grouping. A 3.59 million-record
title index serves equivalent browse queries. A MySQL change stream feeds inventory updates to the search
index. In its production snapshot, successful application-to-engine item selection averaged 7.7 ms, and
98.6% finished within 50 ms. The reported 234 operations/s is a daily average across listing operations,
which can include several engine calls for one page. Use the timing as a retrieval reference and keep
the REZICS complete-page and durability measurements at their original boundaries.
[Bookbot production architecture and measurements](https://manticoresearch.com/blog/bookbot/)

Vinted reported a production peak near 20,000 search requests/s at p99 below 150 ms for roughly
one billion active listings. Its 60 content nodes each had 128 cores and 512 GB RAM. The independent
Flink-to-Vespa update path took 4.64 seconds at p99. It feeds indexed listing changes continuously
while queries use a stable gateway contract. [Vinted production search](https://vinted.engineering/2024/09/05/goodbye-elasticsearch-hello-vespa/)

On 12 million sampled listings, eBay's category-local index reduced engine query p95 from 57 to
30.2 ms and increased throughput by about 30% at 80% CPU. Its constrained-query p95 went from 61.6
to 27.6 ms. Typesense reports 46 queries/s and 28 ms mean engine processing on a 4-vCPU node serving
28 million books, and 250 queries/s on an 8-vCPU three-node HA cluster with 3 million products.
Its search API applies indexed categorical and numeric filters and returns facets with the ranked
candidates. Target reports under 50 ms p95 for its deployed reranking stage after retrieval.
[eBay index experiment](https://innovation.ebayinc.com/stories/making-e-commerce-search-faster/) ·
[Typesense benchmarks](https://typesense.org/docs/overview/benchmarks.html) ·
[Typesense search API](https://typesense.org/docs/30.2/api/search.html) ·
[Target production ranking](https://arxiv.org/abs/2602.23530)

An Aqurate-run browser study of 55 shops reports 143 ms p95 for Algolia and 140 ms for Doofinder
for API plus rendering of search-as-you-type suggestions. Those are medians of each vendor's
per-shop results from one location with short queries and the input debounce excluded. Published
fleet, engine, reranking and suggestion timings answer different questions from our full first page
with exact continuation and live authorization while durable creates run on host A.
[Live-shop browser study](https://aqurate.ai/en/blog/how-fast-is-ecommerce-site-search-we-tested-6-vendors-on-55-live-shops)

Open Library and Wellcome Collection are the closest references for catalogue reads. Open Library assembles
Work, Edition, author and redirect inputs on its publication path and serves Work and Edition fields from
Solr in the same page. Readers can combine a title, subject and edition page-count range. The updater polls
every 5 s and sends a batch at 100 updates or 60 s. The production UI loads the facet sidebar independently
after costly facets caused the entire results page to fail. Wellcome builds multilingual title and contributor
fields in its pipeline, applies genre and date filters in the catalogue API, and reads live authenticated
item status from the owning system. Their public pagination uses page numbers or offsets. The published
contracts cover different pagination and withdrawal behavior from the REZICS cursor.
[Open Library publishing](https://docs.openlibrary.org/advanced/solr.html#expected-behavior-and-timings) ·
[Open Library query fields](https://openlibrary.org/search/howto/more) ·
[Open Library facet incident](https://blog.openlibrary.org/2025/09/12/open-library-search-balancing-high-impact-with-high-demand/) ·
[Wellcome query structure](https://docs.wellcomecollection.org/catalogue-api/search/current_queries/works) ·
[Wellcome API](https://developers.wellcomecollection.org/api/catalogue) ·
[Wellcome current item status](https://github.com/wellcomecollection/catalogue-api#usage)

Stanford SearchWorks prepares structured bibliographic fields during indexing and uses them to render
results in place of repeatedly parsing raw MARC. Stanford's repository can keep public descriptive
metadata visible when its associated files are restricted. For Book, apply the preparation pattern to
versioned card fields and keep the current Book disclosure and ranked-prefix observation before release.
[SearchWorks change](https://github.com/sul-dlss/SearchWorks/pull/2043) ·
[Stanford access policy](https://sdr.library.stanford.edu/documentation/copyrights-licenses-and-access-restrictions)

Wikimedia reports that 98.1% of its simple weighted-tag requests reached the server-side
250 ms threshold in the published observation. It tracks serving latency, availability and
streaming index update lag separately. Its old availability denominator excluded requests shed
before the search cluster, and its site lag reports a batch median. Count shed requests as
failed user actions here and time individual Books through first exact visibility. Include
publication age and restart recovery alongside interactive Search. [Wikimedia Search SLO](https://wikitech.wikimedia.org/wiki/SLO/Search)

Canals publishes indexed catalogue fields through an incremental enrichment pipeline and applies live
stock, price and availability in the query's ranking stage. This provides a production example of
preparing stable catalogue work once and joining a narrow set of live facts per query. REZICS also
needs current disclosure and proof about eligible Books outside the returned window, so the live
check must cover the original ranked prefix as well as the cards.
[Canals production architecture](https://www.elastic.co/customers/canals)

GoForj publishes a reproducible comparison across the same million-document synthetic catalogue. A title
term with an exact partition filter, category facet counts and twenty hits took 3.031 ms p95 through
Typesense, 4.101 ms through OpenSearch and 5.216 ms through Elasticsearch. This is a warmed,
single-client driver path, with at most 1,024 matches per request and no concurrent writes. It gives
an engine/API control for selective queries. Delivery Hero reports about 100 ms production service p95
after moving to OpenSearch. It uses an indexed product catalogue and routes vector retrieval by market.
Its service times exclude browser rendering. Use these boundaries separately when setting the REZICS
journey budget, which includes current authorization, exact continuation and ordinary publication.
[GoForj results](https://goforj.dev/search#performance) ·
[Reproducible workload](https://github.com/goforj/search/blob/main/docs/bench/README.md) ·
[Delivery Hero search report](https://aws.amazon.com/blogs/big-data/transforming-search-at-delivery-hero-a-migration-journey-to-opensearch-service-with-radial-search/)

For the ordinary Book interaction, measure from the user's submitted title or filter edit to a complete,
clickable, correctly ranked page. The initial engineering target is at least 95% of these actions
delivering that page within 200 ms in a near-region desktop browser with ordinary publication running.
Count 503s, incorrect results and dropped work in the original actions. Also report the next page and
open-to-readable Detail, warm and cold, guest and signed in. Keep the existing 100 ms public-read budget on its specified
workload and the single-A mix of 750 exact Detail, 150 exact Search, and 100 durable Create responses/s.
Grade durable Create acknowledgement and acknowledgement-to-public-visibility separately, using the
existing Search freshness requirements. A withdrawal must prevent disclosure immediately. Report time
until new searches serve the correct surviving page after the changed copy is ready, without waiting for
a replacement catalogue. [Public reads and concurrency](../../../scripts/performance/README.md#public-read-latency) ·
[Performance acceptance](../../areas/performance.md#acceptance) ·
[Search freshness and recovery](../../areas/search.capabilities.md#freshness-and-recovery)

Have the ordinary publisher own the ready family view and advance its source and index proof from
committed changes. Keep the mixed scorer, title match evidence, and indexed tag and word-count candidates.
For a complete foreground page, target one ranked engine search after opening or resuming the PIT,
plus bounded native admission and one batched current owner check of the page's actual dependencies.
Permit bounded refill where required for a full page. Share the published proof across literals.
Use the same physical identity, definition and authority boundaries on continuation. A relevant
withdrawal, a change that can introduce a higher-ranked result, or an uncertain writer outcome must
stop disclosure from any cut that cannot prove the exact result. The prior physical generation remains
usable while its exact proof remains current. Background workers own full rebuild and replay.
[OpenSearch point in time](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/) ·
[Atomic alias changes](https://docs.opensearch.org/latest/im-plugin/index-alias/)

The real withdrawal control found the hidden document absent on the active generation while a
guest repair still stopped at 3,707/4,096 after 30 seconds. Forcing a new shared ACK reached
577/4,096 in the same window and was reverted. First require one exact settled change to restore
two independent query forms on the same shared parent and refuse the pre-change cursor. Use a
focused positive control with a different guest definition and a negative control with an unsettled
or foreign change. The reader-side bounded suffix draft is a proof-boundary probe. Repeating its
ledger verification at capture, handoff, START and FINAL spends at least 797 of the 1,000 input keys
before registration, custody or returned candidates. Checking 50 distinct Books in 50 homes adds at
least 203 keys at FINAL, so the draft cannot serve even that valid page. Verify the delta in the
publisher once and have readers check the compact exact receipt and current guards.
[Native withdrawal control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-withdrawal-parent-native-d9dbbc68e1af.log) ·
[Rejected full repair](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-reconcile-current-7bb57451beb3.log)

The local receipt path at `da3eb4b5931e` attaches one settled withdrawal through handoff, START,
FINAL and restore. Its PostgreSQL controls include a 50-result page spanning 50 homes. They leave
ordinary HTTP recovery and full-page accounting open. The admitted Book shape accepts 64 distinct
tag literals, and the four roles charge the same 1,000-key HTTP request meter. With `t` tag literals,
capture charges at least `66 + 4t`, handoff `79 + 4t`, and each of START and FINAL `100 + 4t`.
Those roles alone charge `345 + 16t`, already 1,001 at 41 tags and 1,369 at 64, before other
admission, returned candidates or refill. The receipt path is evidence for a narrow recovery
shape. The repeated tag proof cannot serve the full admitted family.
[Book request gate](../../../services/kernel/src/search/discovery-request.ts) ·
[Source role charges](../../../services/kernel/src/semantic/public-filter-source-binding.ts) ·
[Population role charges](../../../services/kernel/src/semantic/public-filter-coverage-population.ts) ·
[Page meter](../../../services/kernel/src/search/public-filter-consumer.ts)

For wider recovery, bind validated literal dependencies to a Semantic-owned version at capture.
Before each subsequent release point, compare the version using a fixed point read. When it moves,
admit only an exact bounded set of intervening changes proven disjoint from the request dependencies.
Tag visibility, type, redirects and owner movement must all advance or invalidate that authority
where they can change the proof. Keep the active Definitions release and Search copy identity as
separate guards. The existing nontransactional canonical sequence can advance before its writer
commits. The title input revision covers subject and redirect writes but needs independent owner
movement and erasure authority. A transactional cut must cover all sources used by the tag
visibility read. First compare a 64-tag page with an unrelated tag edit and a relevant redirect
injected between START and FINAL. Require the complete exact page within its original work limit
for the unrelated edit and a current proof or safe restart for the relevant one. A global version
that forces every reader to restart on every unrelated edit is a useful control for invalidation
correctness and an inadequate steady-state serving design.

The receipt now captures the ordinary Core placement generation and eight Semantic tag revision
lanes in the same snapshot as direct tag validation. The tag writers record a loss of a visible
Concept, a redirect-source change or a new erasure overlay in their own transaction. Ordinary Book
births and edits leave the tag lanes alone. Each lane retains eight identities. Readers accept up
to eight intervening changes across the cut when every identity is disjoint from the requested
tags. Relevant changes, incomplete history and changed placement refuse that cut. The active
Definitions and exact physical copy guards still apply. The four roles now reserve at most 661
input keys at 64 tags, before other request roles. This fixes the 1,369-key subtotal, with full
HTTP admission and elapsed time awaiting the ordinary journey check.
[Tag authority migration](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261202162500_discovery_book_tag_cut.sql) ·
[Withdrawal scope control](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts)

The remaining meter veto is present even on an exhausted first window of 50 direct, already
published Books with 64 distinct tags. At the original candidate, the first four roles reserve
661 keys. Add 30 for the ordinary attachment miss, 84 for definition, registration, grant and
PIT custody, 70 for page transitions, 50 for the batched originals, 24 for the two coverage-key
sets, and 26 for the post-window execution join. The final own check adds `103 + 2H` keys
for `H` distinct homes. The sum through FINAL is at least `1048 + 2H` before refills, PIT
renewal, or cleanup. Removing the redundant 26-key execution join left at least 1,122
keys for 50 homes and 1,024 even for one home before the ready-placement change below.
[Phase ledger](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/continuation.md#book-opening-and-exact-window-completion) ·
[Final native key accounting](../../../services/kernel/src/semantic/public-filter-coverage-population.ts)

The current tag predicate also produces up to 3,200 logical relation probes for 50 candidates and
64 distinct values, before evaluating whether any value matches. Semantic batches them by owner
and caps each batch. This is a separate currentness phase outside the coverage meter. A candidate
successor can apply the word-count rejection first, then ask the owning relation reader for one
tri-state any-of result per remaining candidate. Share the admitted literal set and current target
identity evidence across those candidates. A disclosed selected match proves true. A complete
current absence proof is required for false, including overflow and unresolved identity cases.
Grade point work while requiring the same ranked prefix, source recheck and FINAL.
[Current predicate dispatch](../../../services/kernel/src/search/disclosure/check.ts) ·
[Selected relation evidence](../../../services/kernel/src/semantic/search-relations.ts)

The ordinary Book conjunction now rejects definite word-count misses before probing any tag,
including requests with eight or fewer literals. Remaining candidates use their original tag
reader. The full examined window keeps its original positions and the current Source recheck
even when every candidate fails word count. In the two-candidate control, one tag and one scalar
miss produce one relation probe; two definite misses produce zero. An intervening change to a
skipped candidate's Source home refuses the window. The control prices work shape, with physical
latency and sustained rate still open.
[Candidate and continuation control](../../../services/kernel/test/search/query-privacy-current-disclosure.test.ts)

#### First implementation slice for ordinary Book Search

Deliver a complete clickable page after a title or filter edit. Keep the correct match evidence,
ranked continuation and readable Detail. After a withdrawal, prevent disclosure immediately and
restore ordinary fresh searches once the changed copy has settled. Grade durable Create and
Create-to-searchable separately while the ordinary publisher runs. Use the 200 ms browser p95
above as the initial first-page engineering target. Pair API and browser intervals on the same
requests and count timeouts, refusals and wrong pages alongside the latency distribution.

The bound that changes implementation priority is the 64-tag, 50-home settled-withdrawal page.
The request pays 661 keys in four coverage roles and at least 461 elsewhere. With the latter
held fixed, those roles have at most 539 keys available before refill, PIT renewal or cleanup.
The 331-key capture is the first target. A capture-only change must reduce it to fewer than
209 keys to leave any margin. Capture qualifies the same parent and reconstructs the settled
withdrawal and tag evidence on a guest request. Removing the 3,200 logical relation
pairs only changes the separate predicate workload. In the historical A load cell, 32 dedicated
permits at the observed 368.32 permit-ms per success supported at most 86.88 completions/s at
that residence time. The ordinary publisher was running, and the separate no-publisher cell
also fell short of 150/s. A design must remove foreground work across the hold, including
pre-query work. [Request-time classification](../../../services/kernel/src/semantic/public-filter-source-binding.ts) ·
[Exact capture evidence](../../../services/kernel/src/semantic/public-filter-discovery-book-withdrawal-scope.sql-fragment) ·
[A permit and service bounds](single-a-work-bounds.md#how-much-work-must-the-ordinary-ranked-search-path-remove)

1. Extend the ordinary Book publisher's existing named view and copy settlement. Publish a
   compact reusable coverage cut only after the exact allocation has verified the affected
   writes, visibility and receiver frontier. Bind the allocation UUID and incarnation,
   Definitions activation head, source and placement, coverage position, and the actual
   projection semantics. Keep the receiver's exact settlement, replay and repair evidence
   behind the cut. An external write with an uncertain outcome cannot advance it. This starts
   with one settled withdrawal on the existing active Book copy.
2. Admit one ordinary predicate and page against that cut. Bind the complete normalized query,
   principal and requested literals to the retained request and PIT. Resolve direct tag evidence
   once with the owner, or read its revision-addressed published equivalent with current guards.
   Use one ranked engine window for the exhausted control and keep refresh, refill and preparation
   bounded. Keep current viewer, identity and card checks, the complete raw window, and FINAL.
   On a cut that proves the indexed predicate complete, avoid reconstructing title, word count
   and tag membership from each candidate. Preserve the existing exact path when owner evidence,
   release compatibility or predicate completeness is unavailable.
3. Prove that a change capable of changing the ranked prefix, including making a previously
   excluded result eligible, invalidates the cut until the owner can establish an exact answer.
   The existing tag revision lanes protect values already proven directly visible. They do not
   by themselves cover the gain of a new eligible value, an imported relation's independent
   Content fence or item-valued qualifier, or membership beyond the indexed facet prefix.
   An overflow candidate in the relevant prefix must take the exact path unless the owner can
   prove complete membership at the cut. A candidate-only check cannot guard an unseen match.
   A global generation mismatch is a useful safety control. The candidate design must also
   let an unrelated change proceed when bounded owner evidence proves disjointness.

Use the same pinned Book inputs for the retained reader and the candidate. Exercise a normal
page and the same 64-tag/50-home page after the settled withdrawal, plus a page boundary with
tied scores. Compare bodies, match evidence, counts, order, continuation, engine windows and
all charged keys through release, including PIT custody and any refill. Prove that both query
forms can use the same fresh ready cut while the old cursor cannot borrow it. Inject an
unrelated tag change and a relevant higher-ranked membership or provenance-fence change between
START and FINAL. The unrelated case must still deliver the full page. The relevant case must
produce the exact contract outcome, including safe restart when the cut cannot prove the
prefix, followed by a correct fresh page after settlement. Use the existing owner controls
first. Native route, browser and mixed-load measurements follow the maintainer's run window.
[Copy settlement](../../../services/kernel/src/search/discovery-settle-book-withdrawal.sql) ·
[Current withdrawal cut](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261204080000_plan_discovery_book_withdrawal.sql) ·
[Existing owner controls](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts) ·
[Overflow candidate selection](../../../services/kernel/src/search/discovery-service.ts) ·
[Content fence checks](../../../services/kernel/src/semantic/search-relations.ts)

The one-withdrawal publisher now stores the qualified receipt on the exact named Book view
after copy settlement. Replay rechecks the physical result before retrying publication. A new
view or receiver receipt clears the stored withdrawal. Capture may reuse it once its native
copy, owner head, and sole dirty receiver home still agree. Capture still qualifies the parent
and requested tags. An unavailable receipt leaves the existing exact classification in place.
[Publisher](../../../services/kernel/src/search/discovery-publish-book-withdrawal.sql-fragment) ·
[Shared live withdrawal check](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261204080000_plan_discovery_book_withdrawal.sql)

Replaying a Book delete through mixed repair opens a new copy intent and clears the previous
withdrawal stamps. The repair now uses the same settlement as ordinary replay after verifying
the exact visible deletion and physical copy. The reader still refuses a pending intent. The
scripted writer control refuses a visible winner or a changed UUID before receipt settlement.
The next native same-view run will check the pending interval and recovery for both guest forms.
Installed recovery time remains open.
[Writer control](../../../services/kernel/test/search/discovery-listing-preparation.test.ts) ·
[Native scope control](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts)

The ready-placement capture reads one transactional placement row in its own owner snapshot.
It skips individual active and unmoved home checks, retaining the native Subject and latest
redirect points and an erasure point for each version-8 literal. The ordinary attachment's
miss reports readiness for pricing, at a reservation of one extra key. An out-of-date hint
cannot authorize the cheaper proof. The general path still handles per-home placement.
With 64 tags, including one version-8 identity, capture now reserves 204 keys, down from 331.
The previous 50-home ledger implies at least 996 keys through FINAL, before refill,
PIT renewal or cleanup. With 64 version-8 identities, the same ledger is still at least 1,059.
[Placement authority](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/migrations/20261121034620_partition_coverage.sql) ·
[Erasure overlay](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261121110600_search_erased_account_agent.sql) ·
[Placement and erasure controls](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts)

START and FINAL now reuse the exact current withdrawal observation within each role. That proof
covers the original owner, visibility revision, copy, sole dirty home and global fence.
The generic pending query is omitted only when the attached scope contains all per-request
keys, including expanded catalogue-text keys. Each role still runs at its own current snapshot.
The first change since the retained cut, raw window and current candidate controls still run.
In the disposable PostgreSQL comparison, a twelve-key child scope saved 16 keys per role.
A page with 64 version-8 tags and 50 Books in 50 homes passed the staged START and FINAL
operations. A relevant redirect, a changed ranked prefix, and either parent or extra child
pending work all prevented completion. This reduced the source ledger to 1,027 through FINAL
before changing the capture order. [Population checks](../../../services/kernel/src/semantic/public-filter-coverage-population.sql) ·
[All-version-8 staged comparison](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-population-shared-pg19/stages.log)

The existing Book registration read now advertises placement readiness for a settled
withdrawal on the same physical index, release and named receiver. It is a three-key dispatch
hint. Native capture still proves the full current scope and exact guest claim. On success
it avoids the otherwise mandatory 31-key clean attachment miss. In the PostgreSQL control
the all-version-8 fixture used one native capture statement, and a stale placement hint took
the exact fallback. The conditional ledger now starts at 999 through FINAL for the all-version-8
shape and 936 for the one-version-8 shape before pricing the tag journal below.
[Registration custody](../../../services/kernel/src/search/public-filter-custody.ts) ·
[Native capture order](../../../services/kernel/src/semantic/public-filter-source-binding.ts)

Handoff, START and FINAL now settle the tag-change suffix from each role's own native snapshot.
An unchanged cut charges for the placement and its eight revision lanes. A disjoint edit also
charges each change identity visited in the bounded suffix. Missing or refused proofs and
uncertain delivery retain the eight-change reservation. The staged all-version-8 control spends
88, 105 and 308 keys in the three roles when unchanged. A single unrelated change at FINAL costs
one more key. The conditional first-window ledger is 975 through FINAL for 50 homes when unchanged.
A real refill adds at least 45 page-control keys if the earlier work is held fixed. At limit 50,
the ordinary first window asks for 101 candidates. In the native control, a full first window
and one more result charged 412 keys at FINAL for 102 distinct originals across 50 homes.
FINAL still requires every retained child and protects even an original excluded from the
visible page. Altered prefix, stale work, duplicate reservation and a privacy change on
the first window all refused the requested operation. On the prior ledger, the 52 additional
identity inputs and 104 FINAL inputs raise the lower bound to 1,176 before PIT rotation and close.
[Two-window PostgreSQL control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-two-window-pg19/stages.log)
[Journal proof](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261202175900_discovery_book_tag_cut_changes.sql) ·
[Staged native comparison](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-tag-suffix-pricing-pg19/stages.log)

Within the same Book page, refill now uses the exact encoded work and window already confirmed
by native completion. Reserve still compares those work bytes with the live observation before
engine dispatch. FINAL reads every child.
This removes two reread submissions from the local refill path. The prior coverage key ledger
did not separately charge either reread. [Book refill](../../../services/kernel/src/search/public-filter-consumer.ts)

A separately opened Book cursor now retrieves the exact parent window with its ungrouped PIT
reference and work. This removes one SQL submission and checkout before START. The parent read
is scoped to the same durable observation and a completed execution. The Source restore, latest
execution and consumed prefix checks still run. Page planning compares the original window bytes
under its existing lock, and FINAL still verifies the whole page. The earlier read is one
indexed point bounded by the 1 MiB window limit, including if the subsequent Source restore
refuses the cursor. The focused native test checks exact reuse, a foreign execution and a
changed window. Installed continuation latency remains open.
[PIT continuation control](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts)

An exhausted ordinary Book PIT now releases its finished page reference in the close barrier.
This removes the separate reference-delete submission from the response path. A refused Book
FINAL still uses failed-page disposal, and pages with a cursor keep their retained observation.
The default Discovery adapter forwards the native close operation after the page opens. It also
checks live producer capability once after card assembly and native FINAL for published Book
results. The provisional freshness read is bound to the request deadline and physical target.
The default-entry control exercised successful exhaustion, a capability change before release,
and a native page without combined closure. On refusal the separate disposal and close still
run. The control uses scripted native ports.
[Completed Discovery cleanup](../../../services/kernel/src/search/discovery-service.ts) ·
[Default entry and lifecycle](../../../services/kernel/test/search/discovery-request-ownership.test.ts)

#### Selected repair and first decision gate

The request pays for publisher readiness, native page custody and authority before it can return
ranked hits. It then pays again to establish the current predicate and disclose the retained raw
window. These are distinct from engine ranking. The wide sparse fixture bounds what a local
optimization can buy. With 64 version-8 tags, a two-window page examines 102 originals, even
when many of those originals never become visible cards.

| Settled withdrawal control | FINAL owner inputs | Conditional request minimum through FINAL | Minimum with one keyed Book point |
| --- | ---: | ---: | ---: |
| 102 distinct originals in 50 homes | 412 | 1,176 | 972 |
| 102 distinct originals in 102 homes | 516 | 1,280 | 1,076 |

The request-wide limit is 1,000. The staged PostgreSQL control runs the existing custody statements
with synthetic engine windows. Both current FINAL controls complete with the shown role costs and
refuse a missing privacy row or a fenced home for a raw original outside the displayed page. The
request minima are additions from the source ledger before PIT rotation and close. The one-point
column assumes a single native input replaces the current identity input and two FINAL inputs for
each original. Its implementation, write overhead and elapsed time are unmeasured. Even this optimistic
saving leaves the wider admitted page above budget. A new per-Book mirror alone is insufficient.
[50-home control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-catalogue-replan-pg19/stages-50-homes.log) ·
[102-home control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-catalogue-replan-pg19/stages-102-homes.log) ·
[Native home and subject proof](../../../services/kernel/src/semantic/public-filter-coverage-population.sql) ·
[Request meter](../../../services/kernel/src/search/public-filter-consumer.ts)

Advance the publisher-owned Book view as the serving boundary. Have the ordinary worker settle indexed
title, exact tag membership and normalized word count on the existing mixed scoring corpus. Keep the
immutable publication identity, release, placement and verified baseline with the PIT. Admission binds
that ready view once. The primary ranked query applies the indexed filters and preserves native score,
tie order, match evidence and continuation. One batched live check by the owners before response
covers both the raw originals and intervening changes affecting the whole query, including newly
eligible higher-ranked Books that the PIT cannot nominate. Reuse an immutable baseline only while its
publication identity, release and physical copy match, with live placement and permission checked
against it. Use the existing whole-query change check as the control. Record eligibility and
authorization invalidation in the same native transaction as the authoritative change. An exact bounded
suffix may prove unrelated changes disjoint. A gap or uncertain change sends the request to the existing
exact path, as do unproved overflow candidates and unsupported predicates. Test the maximum width and normal
publication together before expanding the read view or authoring an additional per-Book projection.
[Whole-query and raw-window checks](../../../services/kernel/src/semantic/public-filter-coverage-population.sql) ·
[Current relation evidence](../../../services/kernel/src/semantic/search-relations.ts)

The decisive pair is the existing path and one publisher-owned cut on the same pinned compound page,
through response and continuation. Require the complete correct page for the stable 102-home case
within the request limit including PIT custody, and for an unrelated concurrent edit. An intervening
withdrawal, redirect or higher-ranked eligibility change must produce the correct current result or a
safe restart, with a subsequent fresh page after settlement. A global guard that restarts on every
unrelated write fails this comparison. Match the actual browser request forms. If the page and cursor
carry an independent authority proof, remove the facet sidebar from the clickable-page dependency while
retaining session invalidation and cursor recovery. Review the serving path after this pair and before
another round of local reductions. Keep the browser p95 and the useful mixed rates as distinct outcome
measures. Use this evidence to qualify the complete path for release.

The ordinary publication control reached the new active generation and completed ranked QUERY on all
three fresh searches after a normal Book creation. The first two requests returned 409 with
`subject_home_position_changed` during current card assembly. The third finished FINAL and included
the new Book 1,507.64 ms after HTTP 201. The receipt locates the rejection but does not identify the
mutation that moved the home. The same check currently compares a partition-wide position before it
considers the individual returned Subject anchors.
[Create and fresh Search receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-reconcile-current-7bb57451beb3.log#L131) ·
[Current card assembly](../../../services/kernel/src/search/discovery-current.ts)

Use the whole-query proof to decide whether published membership or ordering changed. Use a bounded
owner observation to compose and revalidate the returned cards, including their visible Subject
version, authorization and only the sources disclosure actually consumed. The current Subject
summary reader already has an exact version-and-dependency witness to examine for this boundary.
Admit a same-home advance only when the card observations are compatible and the whole predicate is
still exact at FINAL. Keep the existing refusal for unresolved dependencies, changed authority, and
invalid continuations. Verify against a fresh exact page with a same-home Book write disjoint from
the predicate and card dependencies. Pair it with a returned-title or disclosure change, a newly
higher-ranked Book, and a withdrawal between QUERY and FINAL. An unconditional HTTP retry would
repeat the expensive path and cannot distinguish these cases.
[Exact summary observation](../../../services/kernel/src/semantic/subject-reading-application.ts) ·
[Exact disclosure tests](../../../services/kernel/test/search/query-privacy-current-disclosure.test.ts)

The relation and card rechecks can distinguish a canonical-generation recovery notification from a
domain mutation. Both retain the Source home epoch alongside the original Book terms. On a home advance,
the native reader examines one bounded, complete interval in the same snapshot as the card
anchors. It accepts only standalone announcements of an already committed generation and scan
continuations for that exact home. Stable homes need no outbox read. An epoch change, birth,
revision, erasure, incomplete interval or unknown event still refuses the old card window. This
exception covers the interval of the home check. FINAL still runs against the original PIT and
Source coverage. That coverage checks privacy reductions and recorded population changes.
The two original 409 receipts still do not identify their advancing command. The installed fixture
had already observed the new Book on the selected physical index before starting its ranked polls.
Those polls took about 1,342 ms of the 1,508 ms starting from durable acknowledgement and included
two 250 ms waits after the 409 responses.
[Bounded interval proof](../../../services/kernel/src/semantic/search-candidate-page.ts) ·
[Pre-FINAL rendezvous](../../../services/kernel/src/search/discovery-service.ts)

The isolated PostgreSQL control first sealed an ordinary retained ranked window. A real editor
then added the first qualifying Global word count to an earlier tied Book in another home.
The current owner read observed the qualifying value. Core advanced from 3 to 4, privacy remained
at 0, the receiver change generation remained at 3, and no live coverage input was enqueued.
FINAL admitted the retained one-Book window. The ordinary Discovery projector then sent the
new qualifying value on the same physical identity through a scripted complete refresh-visible
bulk response. The copy was pending at writer revision 1 and settled at revision 2. FINAL still
admitted the original window and reported no changed heads. The control exercises the actual
commands, projector, copy custody, and PostgreSQL FINAL with scripted engine I/O. The existing
native convergence receipt times a newly opened query seeing that positive change.
[Cross-home receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-positive-final-pg19/identity.log) ·
[Native fresh query convergence](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/continuation.md#L1404)

Bind the Book ranking evidence to a publication interval around opening the actual PIT. The
existing copy revision lanes and pending index can identify a stable interval and expose an
ambiguous write. Their equality alone cannot sustain availability under ordinary publishing.
On a moved interval, account for the complete bounded set of changed copies and prove their
effect on the admitted predicate and order. Reject an ambiguous effect or a relevant predecessor
using the existing restart or readiness outcome. Keep publication freshness from commit to
searchable visibility independent from current withdrawal. The decisive engine control holds
the original page through the positive update, demonstrates the predecessor in a new ranked
search on the same UUID, and finishes the original page. Pair it with an unrelated write and
immediate withdrawal. An ID lookup alone cannot establish this positive publication because
the Book is already indexed before it matches the word range.
[Physical copy authority](../../../services/kernel/db/search/schema.sql) ·
[Catalogue freshness](../../filtered-lists.md#freshness)

Discovery now records the last settled rank revision on each keyed Book copy. The same lane
advance already required for settlement assigns that revision. An unresolved intent preserves
the previous stamp and remains pending. A settled withdrawal stays addressable as a deleted
copy. Removing the copy records a floor on the same lane so an older reader can detect lost
membership evidence. The delta seeks by physical generation, lane and revision and keeps
one copy stamp per key, with an added partial index. The independent PostgreSQL control
observes one authority advance per intent or settlement, no advance when replay retains
no action, and no committed stamp from a rolled-back settlement. A normal Book projection
retains the changed key at the version in its scripted refresh-visible receipt.
[Copy stamping](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/search/migrations/20261203044500_stamped_discovery_book_copies.sql) ·
[Publisher and delta receipts](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-rank-stamp-pg19/native.log)

The Book stamp can enumerate changed Book keys. The original PIT still owns mixed-corpus score
statistics. A non-Book update and a Book that fails the filter can change scores in a new PIT.
Keep that distinction when using the copied keys to check the original ranked prefix. Serve a
moved cut only under the pinned ranking contract or with an exact current prefix proof. Direct
engine changes also need independent physical evidence.

For a moved Book cut, Search reads the filter from the registration's immutable child
definition. A settled copy with a complete keyword set disjoint from the requested tags
or a unit-one count interval outside the requested range needs no further engine query.
The bounded changed-copy inventory, original PIT scores and native FINAL still govern
the retained page. When neither dimension can exclude a possible match, Search uses
the existing engine check. If the generation-wide gate withholds a current cut, an
already retained PIT can try the registered query predicate. The pending index uses
the exact physical generation, the requested keyword set, and the word-count
interval to skip copies whose known bounds exclude them. The indexed bounds enclose
both predecessor and proposed states. An unknown dimension contributes an unbounded
interval, and matching an inclusive endpoint remains possible. The exact native
predicate classifies at most two candidates. A third index candidate or a state that
cannot be excluded withholds the cut. FINAL repeats that check before disclosure.
The registered lookup prices its own native work and reserves capacity for FINAL.
The index can retain candidates between known tags or across different predecessor
and proposed bounds. The exact predicate still handles those candidates within the
limit. The native control finished a retained page with thirteen unrelated pending
copies and withheld it when a predecessor, proposed state or unknown predecessor
could match. The PIT still requires an unchanged lane vector across its engine open.
[Pending operand index](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/search/migrations/20261203070000_index_pending_book_rank_operands.sql) ·
[Changed-copy control](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts)

The local index probe stopped at three when over a thousand entries overlapped and
returned zero for a disjoint target and operand combination. A separate 512-row
scratch insert with the same inputs recorded 114,279 WAL bytes for the prefix B-tree
and 216,193 for the GiST bounds. This charges the native index trade-off in isolation.
The writer cost under ordinary publication and the installed mixed-request result
still need measurement.

The first PIT opener supported an optional managed-copy cut with the retained
observation. The existing owner read captures four lane revisions, allocation and restore
lineage before dispatch. The existing receipt write compares the same fields after dispatch,
with an indexed absence check for pending physical writes on both sides. If a write crosses the
open or the first snapshot is already pending, custody can retain the PIT with an absent cut.
A renewed or rotated PIT locator leaves the original observation's cut in place. The isolated
stable open used the same five database statements and three engine requests as an untracked
open, with 18 additional metered input keys.
[PIT retention](../../../services/kernel/src/search/public-filter-custody-retain-serving.sql) ·
[Bracket and rotation receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-pit-rank-cut-pg19/regression.log)

The detached candidate would pay 18 metered keys for the optional bracket and 15 more to find an
empty Book change interval at FINAL. On the existing two-window closure ledger, adding those
fixed costs gives 1,006 keys with echoed PIT IDs, 1,024 with two rotations, and 1,033 with three
rotations. All exceed the 1,000-key request limit before examining any changed Book. Keep the
stamps and PIT binding available. Replace existing admission and FINAL work with the publisher's
coverage proof before enabling a rank-change consumer. On the unchanged ledger the three-rotation
control needs at least 33 fewer existing keys just to admit a stable page. The moved case needs
additional space for the examined suffix and any required engine work.
[Two-window closure ledger](#selected-repair-and-first-decision-gate)

The isolated PostgreSQL control exercised the detached suffix after a real Book word-count
adoption and ordinary Discovery copy settlement. The original FINAL accepted the retained page.
The suffix found the exact new version and used one scripted predicate read to distinguish a
disjoint query from a query with a new matching Book. An unsettled copy withheld proof before
engine dispatch. The stable suffix used 15 input keys and no engine requests. The single-copy
comparison used 26 keys including the final native recheck. With 25 keys available, the candidate
stopped after its 16-key native read and made no engine request. Reserve the entire moved-cut
comparison before external dispatch.

The full three-rotation ledger therefore needs a physical reduction of at least 44 input keys
to fit even this one live changed copy, including the 18-key PIT bracket. These controls leave
ranking to the original PIT and use scripted engine responses for the predicate result. The
release comparison must still demonstrate the actual engine's predicate, changed prefix and
cursor outcome.
[PostgreSQL and predicate transport control](../../../.temp/book-rank-suffix-control/native.log)

The ordinary Discovery FINAL now compares an opted-in PIT's stored Book copy cut with the
live managed cut in the same statement that finishes the page. A missing live cut or a moved
cut leaves the page sealed. An observation that did not opt into the bracket keeps its
existing path. The stable comparison charges the nine addressed inputs in FINAL and needs
no extra engine request or SQL submission.

In the cross-home PostgreSQL control, a predecessor gained word count after START and
completed ordinary copy settlement after the stable suffix read. The unguarded FINAL
finished the old page. The actual guarded FINAL withheld it and left it sealed. The
publisher used a scripted refresh-visible engine receipt. Separately, an isolated OpenSearch
3.9 correctness test ran the real ranked predicate over exact matches, different titles,
short word count and a tag stored only as an overflow marker. The engine classified the
overflow copy as a possible match and gave both true negative cases an explicit disjoint
marker. Requiring the exact indexed tag again misclassified the overflow copy as disjoint.
Use the original compiled predicate for any changed-copy comparison and require an exact
marked verdict for each requested copy version. Only admit such a comparison if its live
cut still holds inside FINAL.
[Atomic FINAL control](../../../.temp/book-rank-final-atomic/native.log) ·
[OpenSearch predicate control](../../../.temp/book-rank-engine-control/engine.log)

The opted-in reader now loads a bounded changed-copy interval and uses that exact compiled
predicate for its keyed engine read. Each live copy must return its expected indexed version
and one explicit verdict. A possible match withholds the old page and requests a restart
on continuation. A version mismatch or an incomplete interval withholds proof. When all
changes are disjoint, Search binds the original and compared cuts to the exact retained PIT
and execution. The existing Source FINAL checks both cuts inside the finishing statement
along with current authority and the raw window.

The PostgreSQL control accepted a disjoint move and refused the same verdict for another PIT,
another execution and a subsequent lane advance. The production predicate reader classified
a title mismatch and a short book as disjoint on OpenSearch 3.9, classified an exact match and
an overflow-only match as possible, and withheld a mismatched indexed version. The native
delta uses a separate query and charges 15 fixed inputs, plus the scanned copies and any
engine keys. FINAL charges its existing nine inputs. Including the 18-key PIT bracket, the
earlier 945-key closure ledger would be 987 for a stable interval and 989 for one live changed
copy. The combined installed path still needs verification.
[PostgreSQL witness controls](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts) ·
[Keyed predicate reader](../../../services/kernel/src/search/discovery-book-rank-delta.ts)

The rank bracket now waits for Book copy intents on its exact physical generation.
The managed writer derives the intent from the same immutable kind-addressed document ID it
dispatches. Even a non-Book copy with the same UUID cannot address the Book document. A kind
transition that removes a Book has its own Book delete intent. The original PIT retains the
mixed scoring snapshot. The Book lane watermark advances on the existing authority write for a
Book intent, settlement or deletion. Non-Book effects still move the general repair authority.
Existing cuts and Book copy stamps remain in that shared monotone revision coordinate.

The PIT control retained the same Book cut while an Account with the same UUID settled across
the open. The full-generation readiness check still saw that pending copy. A Book write across
the open withheld the cut. An opaque same-target native intent withholds the cut while pending
and advances a floor even if its complete lifetime fits between reads. A Subject-only intent
targets a different physical index. Losing a Book copy also advances the floor. The existing
unsettled index now includes kind, so the Book lookup stays bounded without adding an index
write per intent.

Exercise concurrent Book edits for both ranked query forms in the installed comparison.
Quantify the remaining wait from unproved overlapping writes in a mixed Create and Search window.
Same-index writes outside the managed publisher still need independent physical evidence.
[Scoped Book watermark](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/search/migrations/20261203050000_scope_discovery_book_rank_cuts.sql) ·
[PIT and pending controls](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts)

The ordinary writer now saves bounded Book predicate operands on the durable copy intent
before sending the same document to OpenSearch. It keeps the complete indexed keyword set
when available and an interval enclosing every indexed unit-one word count. Overflow or a
missing projection leaves that dimension unknown. A delete has an empty proposed body.
The preceding settled evidence remains available during a write. Replacing an unresolved
effect with a different plan discards the previous-state proof, including when the new plan
reuses the version. A matching older write might have become visible before its reply was
lost. Only settlement for the current exact position establishes the next predecessor.
An inventory row without a proven predecessor leaves that state unknown. The writer saves
this evidence with the existing intent update and keeps it with the winning copy at settlement.

The PostgreSQL projector control observed the real prepared action before the scripted
refresh-visible reply. A qualifying edit retained a word-count interval at 100,001 and a
title-only Create retained an empty word-count interval. Both carried a keyword overflow
marker in this fixture. The new Book is disjoint from both positive Book query forms by word
count alone when its possible predecessor can also be excluded. The literal-kind guard checks
the pinned registry and release for Book descendants before trusting its copy interval.
[Writer evidence](../../../services/kernel/src/search/discovery-copy-intent.ts) ·
[Supersession control](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts) ·
[Ordinary projector control](../../../.temp/book-rank-filter-write/projector-replay.log)

The ordinary positive Book route with a literal Book-only candidate kind now requires the
managed cut before it dispatches a fresh PIT. With room for the bounded pending read, the
claim can classify unrelated writes against the exact registered child. The retention
statement checks the same registered predicate for each scoped opener and compares the full
lane vector, allocation and restore lineage across the engine open. With room for the native
history proof, the opener can keep its PIT across a moved cut when every intervening Book state
is outside its registered predicate. The current cut must qualify independently. Stable page
sealing and Source FINAL use that terminal cut's scope. A quiet read preserves the original
cut shape and work charge.

Each authority lane retains bounds for its four most recent eligible transitions in the
existing version row. The history links the actual previous Book tip to the next tip.
Revisions used by unrelated non-Book activity can fall between them. A missing transition,
lost inventory floor, or possibly matching predecessor or proposed body withholds a
moved bracket. In that case custody retires the exact opened PIT. The bounded history is
for opening and does not change the eviction floor of already retained rank comparisons.
[PIT opening history](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/search/migrations/20261203073000_book_rank_pit_open_history.sql) ·
[Exact retention](../../../services/kernel/src/search/public-filter-custody-retain-serving.sql)

The native control admitted the disjoint tag query and withheld a matching query before
any engine call. A grouped retain refused a different registration using the same receipt.
A grouped control exposed two independently registered PITs to the same managed transition
while their POSTs were open. Only the registration outside that transition retained a PIT.
A Book that entered and left the matching set during engine open required retirement even
with all four transitions available. An opaque advance and an interval longer than the
retained history separately withheld retention.
In a scratch comparison the full four-transition array occupied 632 bytes. Sixty-four
updates of one lane recorded 17,652 WAL bytes for the existing clock and 42,531 for the
clock with history. That comparison includes the fixture's write and page effects.
Its production contention cost and the resulting request completion rates remain open.
Existing signed cursors without the required original cut request a restart on this route.
Source FINAL validates the mandatory Book predicate shape and compares the live cut against the
original or the exact ranked delta. A possible newly eligible predecessor withholds disclosure.

On the ordinary anonymous stable path, Access completes before the stable seal in the same
repeatable-read transaction. The seal returns its native transaction, page, execution and exact
rank cut. Source FINAL uses that proof on the same role client and verifies the transaction,
original PIT, execution, sealed page and retained cut. Its current coverage, withdrawal and
native Book definition checks still run. A moved seal runs the existing delta path and checks
Access again in the new snapshot. The stable path removes one rank resolver call while keeping
the SQL statement count. It saves nine input keys for a strict cut and thirteen for a registered
cut. The native control produced the same final page and withheld it under a privacy fence,
changed stored cut or wrong transaction.
[Stable Book seal](../../../services/kernel/src/search/book-page-controls.ts) ·
[Exact FINAL control](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts)

Both the preceding and intended indexed body can rule out every positive Book request when
either mandatory filter dimension is empty. Those intents use the ordinary repair clock
without moving the Book rank clock. The Book cut looks up only unproved pending intents using
the partial index. The native control kept the original cut across a disjoint Book settlement
and across a same-UUID Account settlement. A first inventory entry without evidence of its
predecessor withheld the cut before the engine open. A possibly matching write superseded
inside the open also withheld it, deleted the exact PIT and aborted the original claim.
For an ordinary first Book copy, the existing intent INSERT can now prove an empty predecessor
from the canonical Create in the same database and restore lineage, the matching creation event
on its owning home, and the absence of exact copy inventory, a loss floor or opaque target writes.
This predecessor proof also applies to a first copy with populated tags and word counts.
The check runs in the existing writer SQL and the existing physical custody. An unknown in-flight
copy, a restored source and an independently deleted live inventory row each retain conservative
rank handling. The proof covers managed physical copies. An out-of-band index reload or inventory
replacement requires offline restore or a new physical allocation.

The focused PostgreSQL control drove Create, the durable event, relay and projected copy through
the exact recorded intent and a scripted refresh-visible reply. The original cut held both while
the write was pending and after settlement. Seven focused tests passed. Both installed Web
request forms and wide continuation under ordinary publishing still need the complete-route comparison.
[Strict custody and pending writes](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts) ·
[Exact final result controls](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts) ·
[Create and managed first-copy control](../../../services/kernel/test/search/discovery-book-birth-publication.test.ts) ·
[Book rank scope](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/search/migrations/20261203052000_exclude_disjoint_book_rank_writes.sql)

The settled-withdrawal handoff now uses the active partition-zero epoch already read by the
enclosing Source statement. START and FINAL also reuse the exact completed parent preparation
returned by the current withdrawal proof. The original home-4095 root, retained execution,
pending scope, affected-home checks and every raw Subject privacy point still apply. A role
without verified withdrawal coverage uses the original preparation lookup.
The paired PostgreSQL control retained the same START and FINAL rows with 102 original Books
across 102 homes. START charged 105 → 103 keys and FINAL 320 → 318, or 319 after an unrelated
tag edit. The fallback preparation scan did not execute on the verified path. A changed
parent epoch, a missing raw privacy row, a fenced home and a changed prefix still refused.
Confirmed handoff also retires one reused point, for five fewer input keys on that complete
settled-withdrawal path. On the earlier three-rotation ledger this would leave a subtotal of
995. Installed HTTP latency and capacity remain unmeasured at this revision.
[Native withdrawal proof](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261204080000_plan_discovery_book_withdrawal.sql) ·
[Population binding](../../../services/kernel/src/semantic/public-filter-coverage-population.ts) ·
[Paired PostgreSQL control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-preparation-reuse-pg19/native.log)

The Book publisher now stores the original epoch and privacy position for each home with the exact
published view. FINAL can reuse that baseline after binding its root and continuity clock. It still
reads current privacy heads, original and terminal privacy points and the whole-query change witness.
Losing a native baseline row invalidates the cached vector. The old per-home path then refuses a
missing dependency or continues when the lost row was unrelated. Older preparations use the exact
per-home path until a new original is published. Packing adds one full baseline read per new or
renewed publication and charges 48 KiB of array contents in the FINAL that uses it.

The staged 102-original comparison reduced FINAL from 412 to 364 inputs across 50 homes and from
516 to 416 across 102 homes. Each still accepted a disjoint tag change and refused a changed prefix,
missing raw privacy or fenced home. The wider request subtotal was still 1,180 before unpriced PIT and close work.
[Publication writer](../../../services/kernel/src/search/discovery-replacement.ts) ·
[Baseline custody](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/search/migrations/20261203023400_discovery_book_privacy_baseline.sql) ·
[Wide native comparison](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-published-baseline-pg19/stages-102-homes.log)

The same native query that qualifies all original and current privacy heads now witnesses the existing
Source stamps for every 32-home range. The view binds those stamps to the original clock, database
identity and restore generation. FINAL compares four packed Source rows and falls back to current
head reads only in changed ranges. If a Source range is missing at publication, the view still
publishes and serves with its original exact head checks. At FINAL an incomplete live clock or
different restore lineage uses those exact reads across the whole page. The current position may
advance monotonically without invalidating an earlier head proof. A change out of the recorded
epoch, even one followed by a return to the same numeric epoch, changes the range stamp.

The stable two-window FINAL role now takes 320 input keys for 102 originals in 50 or 102 homes.
That is six inputs for the shared comparison plus the unchanged per-original privacy and prefix
proofs. The conditional whole-request subtotal is 1,084 before PIT rotation and close.
A single-column index over the same physical privacy lookup might reduce metered coordinates
while preserving the same number of owner seeks on the user path.
[Same-snapshot publication qualification](../../../services/kernel/src/search/discovery-candidate-coverage.sql) ·
[Live range comparison](../../../services/kernel/src/semantic/public-filter-coverage-population.sql) ·
[Wide correctness control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-live-privacy-pg19/stages-102-spread-homes.log)

The ordinary published Book reader can now supply its initial text and scalar predicate snapshot
while the existing native original-identity and Access check is still open. It reads the Book
terms from the same original rows, partition positions and release, with the Search erasure overlay
and existing selected-value fences. Discovery consumes this request-local snapshot only for the
first predicate check of that execution. The native reader still accounts for all raw identities,
including unselected and reused positions. Every refill obtains its own snapshot. Redirected
roots follow their existing identity path, unavailable bounded terms use the full Source read,
and live relation, post-hydration and native FINAL checks remain independent.

The paired PostgreSQL control returned the same identity and predicate values as the two-read
path, with the second candidate-anchor statement removed. The complete page work bound still
charges the original identity reads. This removes work from the separate predicate phase and
does not eliminate the 84-key deficit in the stable wide request ledger. Measure remaining
coverage savings alongside the independent relation work before changing the page limit.
[Shared Semantic snapshot](../../../services/kernel/src/semantic/public-filter-projection.ts) ·
[Disclosure controls](../../../services/kernel/test/search/query-privacy-current-disclosure.test.ts) ·
[Native comparison](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-shared-terms-pg19/identity.log)

For a single positive keyword set, Discovery checks the current scalar clauses first and submits
the remaining Book IDs with one shared keyword set. Sets of up to eight literals go directly to
the exact relation reader. For wider sets the Semantic reader takes an eight-row selected-keyword
prefix per ID in one native statement. A matching
stored value shortlists an exact relation probe. The existing retained relation path still checks
visibility, dispositions, fences and current relation meaning. When no shortlisted witness
proves true, the remaining values use the exact per-literal path. Prefix misses and overflow
cannot prove absence. Candidate anchors and retained relation evidence are checked again before
the result can be disclosed.

When every literal in the retained probe group has a disclosed Book witness in its shared
repeatable-read opening, ordinary Discovery can provisionally use those matches through title
analysis. The post-title revalidation still rereads selected-row eligibility in a fresh
Subject snapshot because erasure and retention can change that eligibility independently.
The owner also compares the active partition epoch, the foreign identity and provenance
evidence, and the Definitions activation head. This path has no probe cursor write.
Independent match callers still perform current match revalidation. Unresolved probes retain
their cursor and absence checks.

Each retained read-only phase for a fully witnessed group uses a deadline-bounded Semantic
snapshot. The source home and selected-row checks stay keyed to each Book. A tag,
redirect step or qualifier target shared by several Books is read once in that snapshot, and
each cut compares its own dependency observations. Provenance fences remain keyed to their
source tuples. The read lease is released before one live Definitions head check for the
group. A preparation group within one native probe width also shares a read-only snapshot
for its selected statements, tag identities and active Definitions. An unreadied selection
ends that attempt. The existing per-home path then performs the bounded rebuild after the
read lease returns. The ordinary cursor writes still run outside these snapshots.

The PostgreSQL comparison for one and two Book homes returned the same match and currentness
results with fewer SQL submissions and checkouts. Provisional matching reduced selected-row
reads per Book from three to two and removed one read each of the shared tag and active
Definitions. Withdrawing either
the selection disclosure or the shared tag retired the entire retained witness, and a later
restore could only be used by a new page. Activating a different Definitions release and
returning to the original digest also retired the witness. These measurements cover relation
work alone.
[Native relation control](../../../services/kernel/test/semantic/public-filter-projection.test.ts)

In the migrated PostgreSQL control, a Book with one live keyword and 64 requested values used
one prefix statement and one exact literal probe. The reference proved the same result with
64 literal probes. Hiding the tag retired the retained witness and made a fresh observation agree with the
reference's unknown result. The portable two-home case kept the original consumed prefix after
one definite nonmatch and still reanchored a page rejected solely by word count. This reduced
current predicate work separately from the 1,084-input coverage subtotal at that stage.
[Bounded prefix](../../../services/kernel/src/semantic/search-book-keyword-prefix.sql) ·
[Exact relation path](../../../services/kernel/src/semantic/search-relations.ts) ·
[Native witness control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-keyword-witness-pg19/identity.log)

For a settled Book withdrawal, capture under ready placement now reads one Semantic eligibility
key per cold tag literal. A Book generation can contain only Books, so it cannot use Search copies to
prove the presence of arbitrary Concepts. The Semantic owner stores only directly visible Concept
IDs. It derives those IDs from Subject, the latest Redirect, and Access erasure. Each writer
changes the positive proof and the existing tag revision lane in one transaction. A Concept gain
also writes the lane before taking its fresh owner observation, so a concurrent erasure cannot
leave a stale positive. The lane history continues to bind CAPTURE to handoff, START and FINAL.
Current ready placement is still required. Placement and tag writers also update the proof when
the native rows are replayed. Outside ready placement, capture checks the original native values
and their current owners.

At 64 version-eight tags, the ready capture reservation falls from 267 to 139 keys including
its two writes. The resulting conditional two-window subtotal is 956 keys through FINAL when
using the other recorded phases, before PIT rotation and close. Density of unrelated Redirect and
erasure records no longer enters the ready capture plan. The migration initializes the directory
with the owner tables locked, and ordinary Book birth does not write the directory or its lanes.
Measure activation time on the intended data volume and verify the complete HTTP request and
ordinary publication together before drawing a latency or throughput conclusion.
[Cold tag reads](../../../services/kernel/src/semantic/public-filter-discovery-book-withdrawal-scope.sql-fragment) ·
[Transactional eligibility](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261203034000_discovery_book_direct_tags.sql) ·
[Two-window native control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-tag-eligibility-pg19/two-window.log)

Count all three possible PIT changes on this path. The withdrawal absence query precedes the two
ranked queries. Its reference acquisition and release are included in the 956-key subtotal.
A distinct returned PIT uses eight more keys before it can appear in a cursor. A ranked Book page
can use its already owned PIT when OpenSearch echoes the same ID. FINAL still verifies the exact
observation and unexpired page reference before disclosure.

For an exhausted page, Search releases its page reference and submits one bounded deletion for the
owned PIT IDs. A successful receipt for each exact ID is required before the original closed
observation and its independently adopted Source bootstrap settle together. This uses the active
owner epoch, original consumer and definition, and the completed transfer from the serving claim.
An outstanding claim continues through owner retirement. The generic Source fallback still reports
its actual work. The local PostgreSQL control retained three successors for 24 keys, protected all
four locators from partial or duplicate receipts, then completed the joint close in three SQL
statements and one engine transport call. A live continuation releases its reference and retains
the observation for the next request.

| Engine responses in the same two-window case | Prior request subtotal including closure | Updated subtotal including closure |
| --- | ---: | ---: |
| All three echo the current ID | 1,001 | 973 |
| The two ranked responses rotate the ID | 1,003 | 991 |
| All three rotate the ID | 1,012 | 1,000 |

These totals use the recorded pre-close phases and an uncontended close. The local engine transport
used scripted responses. Installed HTTP, OpenSearch closure, mixed-load latency and rollover across
multiple requests still need their own verification. [Native close control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-pit-close-pg19/native.log) ·
[OpenSearch exact PIT deletion](https://docs.opensearch.org/latest/api-reference/search-apis/point-in-time-api/)

An open request page now carries its settled-withdrawal preflight reference into the first ranked
window on the same observation, including when the engine rotated the PIT ID. It also carries the
exact adopted work from handoff. The native reservation compares that work before dispatch. START,
FINAL and page disposal still run, and a failed capture returns its reference before retiring
the claim. A detached capture releases its own reference at the end of preflight.

The PostgreSQL comparison priced the avoided release and reacquisition at 14 native input keys
and five standalone SQL submissions, including transaction boundaries. Applying that difference
to the three historical closure cases gives 959, 977 and 986 keys for the same request shapes.
With three rotations, the optional rank guard would still need at least 19 fewer keys for a
stable interval and 30 fewer keys for the one-copy control on this ledger. A home revision alone
cannot replace FINAL privacy evidence. Deleting an unselected raw Book's privacy row can leave
that revision unchanged. The next foreground proof to compare is the exact parent withdrawal
proof currently constructed at handoff and again at START. It can be shared only if both roles
bind the same native observation and START still proves its own reference and pending coverage.
[Native reference control](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts) ·
[Request wiring](../../../services/kernel/src/search/public-filter-consumer.ts)

On the fresh settled-withdrawal Book path, handoff, first-page planning and START now
commit in one repeatable-read transaction. START consumes the exact parent proof returned
by handoff. It still checks its own lease, last-home root, current coverage changes and
compiler-only pending keys. Engine requests run outside this transaction. The independent
post-rank FINAL can see commits made after START and withhold the result. Detached capture
and cursor restoration keep their own roles.

The PostgreSQL regression starts the same exact page as the original control with 41 fewer
input keys in the stable case. A missing reference or mismatched observation withholds START.
Rolling back after START removes the page start and leaves the original claim retained.
The earlier wider control also withheld START on altered coverage bindings or extra pending
compiler keys. Applying the 41-key reduction to the 986-key closure ledger gives 945,
which leaves arithmetic room for the 44-key one-copy rank comparison. The actual combined
HTTP path still needs a full work and correctness receipt. The transaction also introduces
explicit begin and commit submissions where the old roles ran separately. Measure checkout
wait, transaction residence and response latency together.
[Native START regression](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts) ·
[Same-transaction control](../../../.temp/book-handoff-start-control/native.log)

For each ranked Book PIT window, the committed reserve now precedes one combined index
qualification. The native Book view, generation state, exact mounted kinds, active Definitions
head and release digest are checked in one PostgreSQL statement. One OpenSearch index read
checks the physical UUID, allocation and complete canonical mapping together. Earlier the
window repeated a generation read and fetched the mapping and settings separately after
checking the small physical identity. Reused windows and FINAL retain their own current
physical checks. A change after ranking still prevents disclosure when the published Book
view, Definitions head or physical identity is no longer current.

The paired two-window control used the installed Book view and real PostgreSQL checks with a
scripted OpenSearch transport. PostgreSQL qualification submissions fell from four to two,
and OpenSearch metadata calls fell from six to two. A changed native UUID, malformed
canonical mapping, mismatched kind directory and changed active release head all refused.
The staged page still required the exact paid prefix and the current owner proof. These
submission counts leave the existing input-key subtotal in place.
[Rank dispatch](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[Paired native control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-ranked-admission-pg19/native.log) ·
[OpenSearch index metadata](https://docs.opensearch.org/latest/api-reference/index-apis/get-index/)

Keep rank qualification after the reservation commits. An isolated PostgreSQL 19 control
held a page row locked, observed a reservation statement waiting, committed a newer
publication head and then released the lock. A read in the reservation's outer statement
still returned head 1. A volatile function reading after the lock, and a separate read after
commit, returned head 2. The reservation charged its child once. A future combined operation
needs a fresh observation after the lock wait and must preserve the durable charge when
qualification fails. [Lock-wait control](../../../.temp/book-runtime-selection/rank-snapshot.log)

For a Book window that needs a ranked OpenSearch query, reservation and the subsequent
publication read now use two autocommit statements on one bounded connection. The second
statement still sees a publication that advanced during the reservation's lock wait. The
connection returns to the pool before either OpenSearch request. A paired source control
observed one checkout instead of two over this boundary on both first and continued ranked
windows, with the same statements, order and PIT. A moved publication or physical UUID kept
the reservation charged and withheld ranked dispatch. The control scripts both backends.
[Paired command control](../../../.temp/book-rank-lease/commands.log)

The ready Book capture reads the named publication, active release and exact registration
in the same PostgreSQL statement. It then checks the canonical OpenSearch mapping and
physical identity before accepting a replay or writing a first registration. The warm
component control observed one statement and one checkout for this boundary. The cold
registration made one canonical index request, which also supplied the UUID check before
writes. The same control refused an outdated release head, mismatched allocation and
mounted kinds before engine work. A changed UUID or malformed mapping withheld registration.
The physical PIT bracket, the check after rank reservation and FINAL retain their own
observations. Installed click-to-results latency and throughput remain open.
[Registration control](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts)

A cursorless Book request can construct its first read factory from the allocation and
Definitions already observed by the route, including on an empty runtime cache. Factory
construction has no native I/O. The opening saves one allocation read and one preliminary
index read before capture. Native registration still observes the live named view and
checks the complete physical format before granting a replay or writing a registration.
A different Book allocation goes through the currentness checks before retiring another
factory. A retained cursor still checks its physical target.
[Runtime opening control](../../../services/kernel/test/search/subject-runtime-retained-lifetime.test.ts) ·
[Native registration control](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts)

An off-view Review producer can require a native opening page just to report its omission.
The first Book page now starts ranking after admitting its published owner set and resolves
off-view statuses concurrently. The composed control holds Review readiness and observes the
ranked query before the hold is released. The response still waits for the correct omission
states and order, and both cursor types keep the same registry digest. The change removes a
serial wait before ranking. The Review read still costs work, and the complete installed
response time has not been measured.
[Mounted first-page and cursor control](../../../services/kernel/test/search/discovery-request-ownership.test.ts) ·
[Mixed Discovery contract](../../../services/kernel/src/search/discovery-query.md#kinds-and-applicability)

Native Search now retains the canonical capture returned by its mixed compiler. Source
compares that capture against the exact stored bytes, dependency keys, coverage keys, release
and active owner epoch. On a retained hit whose decoded capture equals the submitted root,
Source reuses the dependency keys it just computed. A separately loaded definition or a
decoded root that differs from the submission still goes through the ordinary derivation.
The paired controls show one registry compilation at native capture and one dependency
compilation at warm Source resolution, each down from two. The warm Source still submits
one SQL statement and performs no writes. These counts establish removed work before ranking.
[Search capture control](../../../services/kernel/test/search/discovery-registry.test.ts) ·
[Source resolution and codec control](../../../services/kernel/test/semantic/public-filter-source-binding.test.ts)

The fresh ranked Book PIT now reads its exact active registration and original rank cut
as it grants the existing Source opening claim. The paired component control removed one
PostgreSQL round trip with the same retained consumer and first-page reference. An expired
claim cannot open, and only one concurrent invocation can take it. Missing rank evidence
returns before dispatching any index request. The winning claim is charged before the first
UUID check. A definite failure before POST settles that claim without a PIT. Lost grant and
POST replies remain under the original claim for recovery. Both UUID checks stay in place,
and retention compares the same cut again after acquiring the publication lock. Movement
during POST retires the exact opened PIT before it can become a reusable page.
[Claim control](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts) ·
[PostgreSQL receipt](../../../.temp/book-ranked-grant/postgres.log)

For a fresh ranked Book page with no withdrawals, PIT handoff and START share one
repeatable-read transaction and one evaluation of published coverage. START matches
the physical target, incarnation, child definition and consumer, PIT observation,
owner epoch and pinned parent. START still enrolls the live page reference, reads the
original preparation and checks pending privacy work. FINAL takes its own observation.
[Handoff and START control](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts)

When the anonymous first Book page proves that it consumed the entire native window and
reached its end, its successful FINAL transaction can also mark the exact PIT observation
closing, release the page's reference and retain an exact cleanup lease in the same commit.
After the live capability check, a bounded slot can take that lease so the response can
return while cleanup drains remaining references and closes the exact PIT locators. If
there is no slot, the request keeps the synchronous close. The preparation worker
reclaims an expired lease and acknowledges it only after the exact independent Source cut
is retired. The closing barrier still protects references admitted before FINAL.
Continuations and pages without an exhausted window use ordinary custody. Installed
whole-route latency and throughput remain unmeasured for this change.
[Native FINAL and rollback](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts) ·
[Close fence, references and PIT receipts](../../../services/kernel/test/search/discovery-book-pit-close.test.ts)

Once the ordinary Book reader has its first valid ranked PIT window, it starts the existing
generation freshness observation while current row matching and presentation proceed. A refill or
PIT rotation on the same physical index and UUID keeps that observation. A changed physical
binding requires a restart. The page still waits for the freshness result and the later native
FINAL, including current disclosure. The same generation reader coalesces freshness under
contention. Successful pages still use one freshness read and can overlap it with owner work.
A later refusal may already have started its bounded freshness read and drains that work.
The mounted composition control holds freshness and current row matching separately, then
verifies one freshness read and the original card, rating and authorization closure.
[Discovery composition](../../../services/kernel/src/search/discovery-service.ts) ·
[Held-read control](../../../services/kernel/test/search/discovery-request-ownership.test.ts)

#### Can a Book first page use a live reader?

A short response from the physical index proves exhaustion for its actual engine query.
Even an exact zero-hit response leaves open whether the reader covered the named Book
population and whether a Book became eligible before disclosure. The current terminal Discovery
path observes intrinsic properties and the active mixed alias. Book needs statement dependency
coverage for keywords and word count and can read a ready or retiring allocation named independently
of that alias. The Book case also needs the complete raw ranked window, including candidates
rejected by current disclosure.

The named view's original repair checkpoint can seed publication, but cannot serve as the
expected live checkpoint on each request. The scripted control advances the physical shard's
sequence number and refresh count to model an ordinary write. Two live observations agree on
the new shard checkpoint and refresh count. The original published repair checkpoint still differs,
and running the ordinary publisher again keeps the same pointer without refreshing that checkpoint.
Requiring equality would send later requests back through retained custody even in a quiet interval.
Accepting live equality alone would skip the Source proof that the reader covers newly eligible Books.
[Publication and shard control](../../../services/kernel/test/search/discovery-book-view-publication.test.ts) ·
[Physical reader observation](../../../services/kernel/src/search/terminal-postings.ts)

Keep the original coverage root as a publication input. A live-reader candidate must attach a
current Book rank cut to its engine window, then compare the exact named allocation, current
release, relevant coverage, withdrawal evidence and rank cut inside the final authorization
snapshot. It must use the original scorer and return the same match evidence. Reject a moved or
missing cut, an incomplete shard response and a window with more raw hits than the first page
can consume. The retained path still owns any cursor. Compare this candidate with reusing a
publisher-owned frozen reader for both first and subsequent pages. That alternative must charge
shared PIT turnover and invalidation and give each cursor an exact view and independent custody.
The engine locks the original segments for PIT reads, including across merges.
[OpenSearch PIT semantics](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/)

An existing observation cannot lend its PIT locator to another observation. Closing an exhausted
page drains references belonging to that observation and its erasure step can physically delete
its recorded locators. Another observation can still have a valid outstanding cursor for the
same locator. Using a single observation for both readers also fails because the close barrier
stops all acquisitions, and rotating its PIT changes the exact tuple verified by continuation.
A shared frozen reader therefore needs its own durable generation and physical locator inventory.
Each query and cursor keeps its own Source proof, raw consumption state and expiring reference to
that generation. Closing a query can release its reference, while retire and loss decisions belong
to the reader's exact generation and revision. Use two readers as the first qualification.
Exhaust or erase A while B has an idle cursor, then renew the reader and interleave a stale native
404. Require B to continue the same ranked sequence and withhold physical deletion until the
retired reader has no remaining valid references. A replaced reader must give B the existing
restart outcome rather than a position on a different score snapshot.
[Per-observation locator enrollment](../../../services/kernel/src/search/public-filter-custody-retain-serving.sql) ·
[Close and erase ownership](../../../services/kernel/src/search/public-filter-custody.ts) ·
[Cursor binding](../../../services/kernel/src/search/cursor.ts)

The private PostgreSQL 19 control seeds the native named view and uses the actual Book rank cut.
Two borrowers use one scripted engine PIT open. A exhausts its query while B's signed cursor is idle. B then resumes
on the same reader after renewal and returns the same ranked remainder and match markers. An older
404 cannot invalidate the new revision. Loss of the actual reader prevents both old-cursor
reassignment and new borrowing until a new reader is qualified. A Book rank advance also blocks new
borrows from the old cut and withholds its strict confirmation. The control deliberately rejects
every moved Book cut at FINAL. It has no predicate-specific interval admission or mounted Source
disclosure.

Cleanup has a separate snapshot requirement. A single statement that locks the reader and then
checks for live leases can wait for an uncommitted borrower and still miss the lease after it commits.
The paired PostgreSQL control returned the wrong delete locator from that statement. Acquiring the
exclusive reader lock before a separate borrower read in a read-committed transaction withheld the
locator. Idle cursor leases and requests in flight both protect the reader. Revoking a borrower
prevents it from issuing a new cursor while an already admitted request drains.
[Private custody control](../../../.temp/book-shared-reader/pg19.log) ·
[Reader and lease SQL](../../../.temp/book-shared-reader/custody.sql)

OpenSearch 3.10.1 normal PIT search echoes the input identifier. In this arm, renewal extends that
same physical reader. An unexpected identifier needs separate proof of the same snapshot or must
withhold disclosure. Replacing an old cursor's identifier with a new PIT can replay a hit even if
all eligible Books stay present. In the single-term BM25 example, adding one non-Book document
containing the term lowers the score of two tied Books. The first Book then falls after its own old
cursor boundary. Search needs a live scoring-corpus witness for fresh borrowers as well as the Book
coverage proof. A Book-only interval can establish candidate disjointness, while old cursors must
keep the original score cut. Compare reuse at a proved refresh boundary with per-request opening
under ordinary publication before choosing the serving arm. Charge owner creation and retirement,
foreground borrower work, and live generations pinned by idle cursors.
[Pinned OpenSearch PIT implementation](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/action/search/AbstractSearchAsyncAction.java#L743-L754) ·
[Lucene BM25 term score component](https://github.com/apache/lucene/blob/releases/lucene/10.6.0/lucene/core/src/java/org/apache/lucene/search/similarities/BM25Similarity.java#L94-L101)

The normal Book birth refresh confirms an engine refresh and the writer later verifies the exact
body and external version of each Book. It supplies no identity for the scoring reader a later
request would acquire. Non-Book writers and the engine's scheduled refreshes can advance the
reader between these observations. On OpenSearch 3.10.1 the document statistics use the internal
reader, and Lucene swaps the external reader before invoking its post-refresh callbacks. A
processed non-Book write can therefore have identical sampled document, sequence and refresh
counters on either side of the external swap until the callback advances the count. A new search
can already rank against the new corpus in that interval. Do not use equality of this aggregate
as a proof that a request arriving after a PIT opened can borrow it.
[OpenSearch document statistics](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/index/engine/Engine.java#L251-L262) ·
[Lucene external reader swap](https://github.com/apache/lucene/blob/releases/lucene/10.6.0/lucene/core/src/java/org/apache/lucene/search/ReferenceManager.java#L152-L172) ·
[OpenSearch refresh metrics](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/index/shard/IndexShard.java#L1752-L1759)

Matching PIT and live segment inventories also leaves a gap. OpenSearch acquires the PIT's searcher
supplier before its PIT context records the shard's segments. That inventory acquires the live
external reader separately. A refresh between the two reads can make both inventories describe
the new reader while the PIT still scores on the earlier one. For late borrowing, qualify the
actual PIT reader against the external reader on the same serving shard after the borrower's
Source admission and the normal search-active gate. In the installed experiment, the Book rank receiver attested the Lucene
cache key and engine history observed through the PIT's own immutable searcher supplier. A
signed receipt binds that identity to the exact PIT, physical index, receiver boot and request
nonce. The current comparison passes the same pending-refresh gate as a fresh PIT. Reader
stamps can be compared after the original PIT has retired.
[PIT opening](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/search/SearchService.java#L1139-L1161) ·
[PIT segment capture](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/search/internal/PitReaderContext.java#L36-L47) ·
[External segment read](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/index/engine/Engine.java#L1069-L1084) ·
[Reader attestation experiment](neon-qualification.md#current-reader-proof-for-a-detached-book-rank)

A process remembered a complete committed stock window for the exact request capture. A
new anonymous visit outside a closed admission group could start at raw ordinal zero when the
registration, retained expiry, erasure revision, Book copy cut and current reader all qualify.
The visit finished its own owner and disclosure checks. A proof miss opened an independent
PIT. Each emitted continuation held the original rank and expiry. The paired mixed run
completed three reuse disclosures and lower aggregate goodput. The serving change was
withdrawn. The next distinct-query candidate should reduce the opening and FINAL work each
rank pays before retirement.
[Matched mixed decision](neon-qualification.md#matched-a-result-for-stock-rank-reuse)

The scripted comparison admits a positive two-term Book query through the production route
classifier. Two equally long Books tie with opposite term frequencies. An ineligible document
changes the relative term weights, reversing the first Book under the production comparator
while the scripted aggregate observations remain equal. The ranking calculation uses the pinned
BM25 term-frequency and inverse-document-frequency formulas. An installed OpenSearch 3.10.1
fixture also flipped two Book ranks by refreshing only ineligible documents after the shard
became search-idle. The retained PIT kept its old order. The signed current comparison waited
on the pending refresh and rejected the old reader.
[Positive Book rank control](../../../.temp/book-birth-guarded-settlement/reader-counterexample.test.ts) ·
[Installed OpenSearch result](neon-qualification.md#current-reader-proof-for-a-detached-book-rank)

For a first serving comparison, close the admitted group before dispatching one actual PIT open.
Every group member must already own its independent Source admission and rank proof. Later
requests open their own reader or join a new unopened group. Preserve the original reader for
each signed continuation. A group of (N) successful members can avoid at most (N-1) opens.
Compare that with the ordinary independent route under mixed publication. Charge group wait,
borrow and retirement work, and missed joins. Across-group reuse needs an engine witness tied to
the exact external scoring reader.

The ordinary mixed Discovery handler does not use the Subject catalogue's capture coordinator.
Its retained Book requests still perform individual PIT opens. The two physical UUID checks
around independently owned PIT opens can share read work when distinct claims overlap at a
check. Keep those checks on separate sides of each member's own open, and preserve each
member's grant, deadline and Source handoff. Scope the coordinator to the UUID checks. Enabling
the catalogue's whole capture scope also changes how the population role is committed.
[Mixed Discovery route](../../../services/kernel/src/search/http/routes.ts) ·
[Population role and PIT capture](../../../services/kernel/src/search/public-filter-consumer.ts)

The private PostgreSQL comparison freezes two already admitted claims before one scripted
POST and lets a third claim dispatch after a scoring-corpus change while the first POST is
pending. The third claim can finish opening first. A unique open-reader slot for the published
scope then loses the two earlier claims at retain. With separate reader rows the earlier pair
gets its original rank, the later borrower gets the new rank, and the old idle cursor keeps its
own reader when the first borrower finishes. Two POSTs serve the three admitted claims. A
refused claim does no physical work. The prototype admits borrowers in process and exercises
the private SQL custody. A serving implementation must retain the allowed borrower set and
the opener's disposition durably, with individual Source FINAL and recovery. The measurement
counts scripted calls and leaves installed throughput open.
[Cohort interleave](../../../.temp/book-ranked-open-cohort/cohort.test.ts) ·
[PostgreSQL receipt](../../../.temp/book-ranked-open-cohort/cohort.log)

For the observed two-plus-one group shape, the clean six-call ledger gives 18 engine calls
through first FINAL for independent openings, 16 if the two UUID reads at each boundary can be
shared, and 15 if the pair also shares its PIT open. Including eventual normal closure gives 21,
19 and 17, respectively, with echoed locators and one successful physical deletion per owner.
These are conditional call counts. The prototype counted physical opens. With the current
per-observation owner, closing one sibling could delete the other's live reader. Durable sharing
needs a pre-dispatch commit of the exact members, a sole physical opener, and a fresh member
read after taking the owner's drain lock. The unknown open and retain receipts must keep the
exact owner and any known locator. Account erasure must fence the affected whole-index readers
before physical teardown, including readers that returned disjoint hits. Price these native
transitions and the fraction of overlapping admissions before replacing independent opens.
[Native close receipt](../../../services/kernel/test/search/discovery-book-pit-close.test.ts) ·
[Exact erasure boundary](../../search/proposals/index-erasure.md)

A ranked Book PIT must open every shard of its selected index before Search retains the
observation. Send `allow_partial_pit_creation=false` and check the returned shard counts.
For a rejected result with a known locator, settle absence only after confirming exact
deletion. If dispatch completes with an unknown locator, recovery owns the original claim.
[Pinned OpenSearch creation flag](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/rest/action/search/RestCreatePitAction.java#L35-L44) ·
[Pinned shard receipt](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/action/search/CreatePitResponse.java#L76-L90)

An exact warm registration replay is read-only, but a successful attach-only
operation still commits the Source bootstrap and original PIT claim. Keep the
canonical mapping check before that attachment. The later UUID check qualifies the
physical target at the original opener's dispatch boundary. A target replacement
between the two checks must refuse the POST. The pinned engine accepts index names
when creating a PIT. Its internal locator includes shard index UUIDs after dispatch,
when a lost reply can already leave an uncertain physical open.
[Attachment SQL](../../../services/kernel/src/semantic/public-filter-discovery-book-attach.sql) ·
[Pinned PIT request](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/rest/action/search/RestCreatePitAction.java#L35-L49) ·
[Pinned locator encoding](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/action/search/SearchContextId.java#L75-L89) ·
[Index identity serialization](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/libs/core/src/main/java/org/opensearch/core/index/Index.java#L147-L155)

Canonical index qualification now requests the mapping metadata and the complete
match-atom, calendar and credit subtrees needed by the existing predicates.
In a loopback HTTP control the bundled response and encoded request path fell from
3,496 to 1,930 bytes per check. Adding 64 unrelated fields left the latter size fixed.
The same transport rejects missing format witnesses and a changed UUID. This controls
uncompressed application bytes. Installed latency and RPS await measurement.
[Mapping transport control](../../../services/kernel/test/search/release-search-mixed-calendar.test.ts) ·
[OpenSearch response filtering](https://docs.opensearch.org/latest/api-reference/common-parameters/#filtered-responses)

Clean ranked Book capture attaches its Source cut and grants the exact PIT opener
in one primary database call. The server function uses two commands. The first
inserts the Source cut and `new` claim. The second takes a fresh read-committed
snapshot, classifies the current Book rank cut and installs the initial Search
work. A writable CTE shares its snapshot with its siblings and cannot lock the
claim it just inserted through a sibling base-table scan. Granting from the
attachment snapshot would also miss a matching Book write committed while
attachment waits. The independent physical and post-open rank guards still run.
[Combined Source command](../../../services/kernel/src/semantic/public-filter-discovery-book-attach.sql) ·
[Source and Search functions](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261203104906_attach_ranked_discovery_book_pit.sql) ·
[PostgreSQL function snapshots](https://www.postgresql.org/docs/current/xfunc-volatility.html) ·
[PostgreSQL writable CTE snapshots](https://www.postgresql.org/docs/current/queries-with.html#QUERIES-WITH-MODIFYING)

The Search encoding supplies a single slot for the selected publication UUID.
The combined grant installs the same initial work that the original owner
would have encoded after the attachment reply. Withdrawal attachment, population
recovery and capture with insufficient scope budget retain their existing paths.
The server leaves a new claim for separate admission under stronger isolation.
Only a confirmed grant funds engine dispatch. On a confirmed grant followed by
accounting refusal before dispatch, Search aborts the exact original. A lost
database reply leaves the original claim recoverable. After dispatch, a lost
engine reply retains the original uncertain outcome.

A PostgreSQL 19 control matched the clean grant, rank cut and installed work,
refused a duplicate grant and left the expired original `new`. A second connection
made a tag- and word-count-matching Book copy pending while attachment waited for
its registration foreign key. The fresh grant saw the committed change and left
the original `new`. The mounted capture test verifies the exact work encoding
at retention and the original outcomes on rank refusal, accounting refusal,
lost database reply and lost PIT reply. The clean path saves one checkout, wire
round trip and commit. Installed latency and throughput await measurement.
[Native attachment](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts) ·
[Concurrent native control](../../../.temp/book-attach-rank-serving/interleave-final.log) ·
[Mounted capture](../../../services/kernel/test/search/discovery-registry.test.ts)

Price the live-reader miss before enabling a speculative query. A straightforward separate-call
design needs canonical index qualification, a physical cut on either side and one ranked query.
Against the clean retained arm's six engine submissions through the first successful FINAL,
those four submissions would need a direct success rate above two thirds merely to reduce mean
engine submissions if every miss pays the retained path in full. A separate term-vector probe or
repair checkpoint only raises that floor. This call-count comparison excludes database and wall
time. The next local comparison should first show that the initial proof plus its measured
fallback removes work on ordinary queries while an unrelated committed write leaves the fast
path eligible and a newly matching predecessor or withdrawal withholds disclosure.
[Retained call sites](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[PIT opening bracket](../../../services/kernel/src/search/public-filter-custody.ts)

#### Ordinary Book birth settlement

The single-copy Book birth path now confirms the final physical allocation after its exact
visibility read and before making the copy settlement durable. This also covers recovered
winners after a version conflict. In the former order, a target change detected by the final
engine check withheld the relay checkpoint, but the Book copy was already marked settled.
Keeping the original attempts pending lets the ordinary retry qualify the visible winners again.

One settlement statement locks and compares every exact positional write attempt in a verified
batch, then settles the batch if they all match. For (N) winners it replaces (N) separate
settlement submissions with one on the same writer session. A changed attempt keeps the whole
batch pending. The original visibility and physical checks still apply, and a successful local
statement count gives no installed throughput or freshness reading.
[Ordinary relay](../../../services/kernel/src/search/account-discovery.ts) ·
[Settlement SQL](../../../services/kernel/src/search/discovery-copy-intent.ts) ·
[Local publication control](../../../services/kernel/test/search/discovery-book-birth-publication.test.ts)

#### Route measurement

The next Performance checkpoint is a complete ordinary Book page served from the published
family proof. The second historical six-Book HTTP run, at `7bb57451beb3`, measured 751.48 ms to
the first correct reply, 323.02 ms for the limited first page, and 206.79 ms for its continuation.
The first reply spent 151.08 ms from allocation to CAPTURE, 251.34 ms from CAPTURE to QUERY,
and 284.78 ms from QUERY to emitted FINAL. That interval includes current owner and card work.
The same run observed 1,507.64 ms from durable Create acknowledgement to the first exact ranked
page, with two preceding cursorless restarts. Withdrawal recovery failed in the 30-second control.
That revision's recovery experiment was reverted. These readings price one historical fixture.
[Second HTTP receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-reconcile-current-7bb57451beb3.log#L121)

The six-Book allocation included Review and Space. Those owners use independent database reads,
and both first-page admission and cursor resume used to await Review before starting Space.
Book serving now overlaps readiness within the fixed owner group. The controlled test holds
Review while Space starts and completes, then confirms admission still waits for Review and
preserves the same omissions and Space witness. Resume still checks the current registry before
using the retained PIT. This overlaps waiting and may increase simultaneous pool demand.
Installed HTTP latency and useful throughput remain open.
[Serving owner registry](../../../services/kernel/src/search/discovery-owner-registry.ts) ·
[Ordering and witness control](../../../services/kernel/test/search/second-scope-generations.test.ts)

On a mounted anonymous Book view that publishes native Review, requests waiting
for the same allocation and opening stage can share the next fresh owner observation.
The idle request reads immediately. Later requests release their normal grants while
waiting, with one normally admitted job performing the shared read. Each request
reacquires admission before starting its own ranked page. A request arriving after
the shared observation starts uses a subsequent observation. The full Content
readiness check remains necessary for populated Review homes. An active root and
dependency homes cannot prove that the candidate's anonymous Access read will finish.

The mounted control ran four requests for each of the first-page and continuation
shapes. Three owner samples replaced four independent samples. An unrelated normal
job could enter while both followers waited, and the late request observed the
changed Review state before ranking. The three admitted requests each ran their own
ranked read and FINAL. A lone waiting request still needs its own subsequent
sample. Installed permit residence, sharing frequency and the elapsed cost of
waiting for a new sample remain open.
[Opening admission](../../../services/kernel/src/search/book-owner-readiness.ts) ·
[Mounted control](../../../services/kernel/test/search/discovery-request-ownership.test.ts)

The historical Search-only 150/s cell refused 41.3% of originals before scored search and was
already near its capacity bound from permit residence. Improving ranked execution alone cannot
account for the gap in the HTTP trace or that cell. The cross-home positive-insertion control
showed that the untracked FINAL could finish an older page after an earlier tied Book became
eligible. The ordinary compound route now requires that evidence through the retained PIT and
FINAL. The milestone still requires a complete-route comparison with ordinary publication active.
[Admission enclosure](single-a-work-bounds.md#which-work-was-present-at-150-offered-searchess) ·
[Ordinary capture](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[Positive-insertion control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-positive-final-pg19/identity.log)

First qualify the warm opening on the existing named allocation, where published coverage is
available. Compare the stock registration, Source attachment and PIT handoff with one combined
native admission of the publisher's receipt. Measure real SQL and engine submissions and the
elapsed stage intervals on the same request. The receipt must bind the physical copy, release,
restore lineage and coverage through the actual PIT. Do not hold a database lease across engine
I/O to save a checkout. At FINAL, consume the same receipt with the batched current owner reads
and the bounded rank-change proof, retaining the original scorer and cursor. An exact disjoint
write should leave a page usable. An eligible predecessor must affect a fresh query and cause
the established recovery if the old page is no longer provable. A withdrawal before disclosure
must withhold immediately. A single settled change must not require repeating a catalogue-wide
ACK. Reuse both Web request forms, the tied pages and the staged narrow and wide ledgers as
controls. Reject a candidate that changes the result or only adds a new proof to the old work.
The installed comparison remains open while the heavy-run pause is in effect.
[Book HTTP owner fixture](../../../services/kernel/test/search/book-word-filter-http.test.ts) ·
[Work and journey acceptance](../../areas/performance.md#acceptance)

Separately compare the same complete warmed results through the physical engine, retained Kernel page
and browser. Record non-overlapping intervals for admission and lease hold, PIT open, ranked query,
candidate validation, detail composition and FINAL. A warm title trace made 109 PostgreSQL submissions
for one successful hit. The installed compound HTTP trace at `ffd68346bb5a5` is a separate sample.
The first exact page took 681.51 ms, and its split pages took 293.69 and 213.78 ms. Allocation to
CAPTURE was 143.28 ms, CAPTURE to QUERY was 222.62 ms and QUERY to emitted FINAL was 255.29 ms,
including candidate checks and presentation. Even if the last interval took zero time and every
other interval stayed fixed, the first HTTP sample would still take 426.22 ms before browser work.
Neither sample establishes today's percentile or a measured improvement.
[Compound stage receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/continuation.md#measured-request-stages-and-an-immutable-release-read-removed) ·
[Warm Search trace](relationship-search.md)

The same HTTP artifact contains seven subsequent successful first pages from the fixed journey,
including publication observations. After removing duplicate log lines, those pages took
260.27–404.41 ms. The interval from QUERY to emitted FINAL ranged from 129.37 to 178.21 ms.
Two pages had already spent more than 200 ms when QUERY finished. Keep separate work limits
for admission and ranking, and for current owner validation and presentation, even on this
warm sample. These sequential fixture requests do not establish a traffic percentile.
[Installed request stages](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-http-withdrawal-restart-ffd68346bb5a.log#L123)

The same trace records the remaining 2,000 ms server request budget at entry to native FINAL.
Elapsed server time at entry minus client elapsed time at QUERY gives a conservative lower bound
on post-query work before native FINAL, up to millisecond clock rounding. It is about 107–149 ms
for the seven subsequent first pages and about 219 ms for the cold page. This prices the interval
together; the trace does not distinguish Semantic card work from Rating observations.

Anonymous Book pages now start the Semantic card and public Rating observations together using
the chosen result IDs. Both openings settle before card closing, Rating closing and native FINAL.
The composed Search control blocks Semantic opening, observes the Rating start, then checks that
an advanced Rating revision with the same displayed number withholds the page before native FINAL.
The installed paired request still needs its latency and occupied leases measured.
[Composed Search control](../../../services/kernel/test/search/discovery-request-ownership.test.ts)

The ordinary Book window needs one fresh Subject anchor cut after keyword evidence and another
after hydration. At each cut, a keyed statement can read the live home, selection readiness,
public Subject revision and redirect at once when every home is still active at the accepted
epoch and position. Keep the two statements independent across the intervening work. If an
address is missing, the selector is pending, or a home moved, use the ordinary exact read and
its notification suffix and recovery rules. The stable case uses three submissions per cut,
including setting and restoring the database statement deadline. The previous path used six.
The private PostgreSQL control prices those submissions and exercises unready selectors, moved
homes, differing epochs, harmless notifications and withdrawal. A probe that falls back adds a
statement and its two deadline controls before the ordinary read. Installed fallback frequency
and the resulting HTTP and permit times need a paired measurement.
[Book anchor owner check](../../../services/kernel/test/semantic/public-filter-projection.test.ts)

An all-positive Book keyword cut used to observe Definitions activation at its native close,
then Discovery observed the same pointer immediately after closing its relation evidence.
The last Discovery observation can validate both openings when the Definitions owner recognizes
the exact observer on the same pool and the opening digest and activation head agree. All
eligible evidence groups still close before that last observation. A different pool, inherited
snapshot, foreign observer or unmatched opening keeps its native check. An activation that
returns to the original digest still changes the head and withholds the page. In the local
positive two-home control the shared close removes one activation SELECT and one pool checkout.
[Native keyword disclosure control](../../../services/kernel/test/semantic/public-filter-projection.test.ts)

With a verified Definitions body already in memory, the anonymous co-located Semantic card opening
reads the active Definitions digest and head together with the public security revisions of the
original page IDs. This removes one SQL submission and one bounded checkout before reading the card
headers. Access still evaluates those current headers on its owner snapshot, and final disclosure
rechecks the original identities and the Definitions activation head. A cold opening reads the
active pointer and body on the same snapshot, then obtains fresh revisions before admission.
[Card opening and disclosure controls](../../../services/kernel/test/semantic/list-presentation-privacy.test.ts)

The critical path has two independently priced boundaries. The seven later first pages still spent
129.37–178.21 ms after QUERY. The earlier first page had already spent 426.22 ms by that point.
Make the next decision from a paired full-request ledger on one retained generation. Check the
actual submissions removed by reusing the publication proof and identify the largest remaining
pre-query dependency. Independently pair page-sized current predicate and card reads with the
existing FINAL observation. Require removal of repeated foreground work at both boundaries on
the exact path, with all publisher work and conservative fallback charged. Count the title-only
birth control as cursor availability evidence. The first-page and click-to-readable Detail clocks,
the rate of successful original actions and the acknowledgement-to-searchable clock decide the
user outcome once the installed run window opens.

Use the 681.51 ms HTTP sample to screen the proposed repair. Reaching 200 ms in the browser would
require at least 481.51 ms off that path even if network and rendering outside HTTP were free.
Eliminating the entire 222.62 ms CAPTURE-to-QUERY interval would leave 458.89 ms. The historical
150-arrival/s Search-only run independently needs more than 154.99 ms less mean permit residence
even with every permit assigned to Search. Its 1,240 overloads stopped before ranking. The two
controls give distinct constraints. Measure the removed admission and owner-read intervals on the
same original; count savings in HTTP wall time and permit residence separately.
[Permit and refusal evidence](single-a-work-bounds.md#which-work-was-present-at-150-offered-searchess)

Compare the installed path with a reader that admits the named, already settled Book publication
in the existing allocation or custody read and reuses its coverage baseline. Compare the
live whole-query change proof within the existing FINAL owner observation. Keep the original
mixed scorer, exact current authorization and raw-window anchors. Route only changed or
unproved cases through the bounded exact recheck. Success requires fewer foreground dependency
round trips and less permit residence, exact output on both Book query forms, and all keys through
refill, rotation and close within budget. An unrelated write must preserve the page and cursor.
A newly eligible predecessor on the same physical index must trigger the existing recovery
outcome, and withdrawal must stop disclosure at once. Run the focused owner and staged ledgers
before requesting any installed comparison window.

Separate the next decision into two comparisons. First compare allocation and Source admission
on the same ready physical generation, recording each native checkout and engine call through PIT
attachment. Use the committed allocation reuse as the control. Then compare the native FINAL
owner observation using that same PIT. Have it consume the publisher's verified coverage baseline
and a bounded exact change proof in one observation, alongside the current authority and returned
card dependencies. The publisher's settled key stamps are inputs to that proof. They still need
a complete interval, pinned scoring semantics and a decision for every change that could move the
ranked prefix. Replace overlapping foreground work before enabling the new guard. The stable wide
two-window page, PIT rotation and close must fit the existing limit. An unrelated concurrent edit
must leave the page usable. A newly eligible higher-ranked Book must trigger the correct page or
existing recovery, and a withdrawal must immediately withhold disclosure.

The usual catalogue design also permits a simpler policy: hold positive membership fixed through a
PIT traversal and expose new positives through a fresh search, while revocations still take effect
immediately. That would remove the new-positive check from retained pages and leave ordinary
publication freshness in force. It changes the adopted REZICS Book comparison above, so it
requires agreement from Search and product before implementation.
[OpenSearch PIT semantics](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/) ·
[Shared freshness contract](../../filtered-lists.md#freshness)

The first paired page should record registration and Source admission, PIT attach and engine wall time,
owner candidate and card reads, final currentness and HTTP response separately. Use both actual Book
query forms, one singleton and one multi-result first page with a tie at the cursor boundary. Include
the same checks during ordinary publication. Compare the ready-view reader with the previous full path
on the same revision, generation and input. Charge refusals, exact fallback and retries to the original
action. The comparison must show which full foreground waits disappeared and how much permit time they
actually held. A smaller statement count only gives a work comparison until the complete page is timed.

For Web, compare the current serial Search and facet requests with a Search-owned result disclosure cut.
Discovery already closes current ranked coverage after projection. The separate facet route acquires
its own normal permit and checks subject access again. Web uses the later 401, 403 or 409 to invalidate
the page, subject to the separate anonymous advanced-search gate. The candidate moves the common
session, scope, release and continuation checks that govern the result itself to Search's existing
closing observation. The sidebar can then request options under its own gate and validate its label,
value and cursor proofs independently. An option cursor restart can reset the sidebar once it can be
distinguished from invalidation of the result itself. Keep applied title, tag and word-count predicates
in the ranked operation and keep the session and scope recovery paths.
[Discovery close](../../../services/kernel/src/search/disclosure-application.ts#L105) ·
[Facet route admission](../../../services/kernel/src/search/http/routes.ts#L808) ·
[Web page release](../../../apps/web/src/search/search-application.ts#L240) ·
[Web refusal controls](../../../apps/web/tests/search-application.test.ts#L68)

The anonymous Global compound request itself needs both `search` and `search_advanced`. Its opening
HTTP check also verifies current Global Context `subject:read`. The ranked FINAL observes Definition
and allocation identity, rank and current source owners. A candidate for independent options needs the
live Global and platform checks at that result boundary as well. Base the first comparison on the
actual anonymous actor. An authenticated request of the same shape can still lose its bearer or its
assignment before the present second request. The initial sidebar request has no option cursor even
on ranked continuation. Its HTTP 409 can also come from the large invalid-payload recovery mapping.
Identify failure ownership before releasing the result or resetting only the sidebar.
[Mixed Search admission](../../../services/kernel/src/search/http/routes.ts#L375) ·
[Global eligibility](../../../services/kernel/src/semantic/eligibility.ts#L134) ·
[Ranked FINAL](../../../services/kernel/src/search/public-filter-consumer.ts#L5301) ·
[Facet HTTP recovery](../../../services/kernel/src/search/http/native-recovery.ts#L94)

The mounted anonymous request now hands its prepared subject authorization to the selected Book view.
After projection, the native consumer charges the two openings, the current Global Context and Access
decision, and their SQL on the original page budget. These checks and Source FINAL read one bounded
repeatable-read transaction. A closed gate or a denied action withholds both hits and cursor. The mounted
route control exercises both Web request forms and each late refusal through a scripted owner client.
Installed timing and concurrent native revocation remain open. An early Web release needs evidence that
this exact guard and FINAL completed. A Book-shaped request can still use the shared Discovery path.
[Mounted authorization](../../../services/kernel/src/search/http/routes.ts#L600) ·
[Mounted refusal control](../../../services/kernel/test/search/route-authorization-deadline.test.ts#L118)

The HTTP response marks a checked Book page only after requested authority and native close complete.
The interactive Search page can publish that page before reading its original bounded batch of
sidebar options. The sidebar and condition editor receive the options and selected labels from the
same page owner. An option restart retries that batch or its affected property without restarting
the ranked cursor. A late current-access refusal retires the visible page. Navigation cancels the
old option read and excludes its response. This deferral applies to the interactive global anonymous
route with the confirmed Book view. The mounted Search test holds options pending while results
are usable, retries a sidebar restart and checks both current and retired revocation responses.
[Search orchestration](../../../apps/web/src/search/search.tsx#L413) ·
[Search interaction check](../../../apps/web/tests/search-window-journey.test.tsx#L422) ·
[Installed fixture assertion](../../../services/kernel/test/search/book-word-filter-http.test.ts#L229)

The ordinary anonymous Web submission for a title, tags and word count now sends its single mixed
Search request while display Definitions are still pending. The exact predicates and native card
facts keep their owners. New opaque cursors bind the omitted properties. The reader can continue a
same-release cursor sealed with the prior exact ordered Web property list without a second HTTP
request. Kind continuation retains the original response options, including page size and descriptions.
The delayed Definitions control observes one ranked request for both first page and continuation
before the release resolves. The native boundary control preserves result facts and rejects changed
query bindings and retired releases. Installed page latency and useful throughput remain open.
[Web dispatch control](../../../apps/web/tests/search-application.test.ts) ·
[Native retained cursor control](../../../services/kernel/test/search/discovery-request-ownership.test.ts)

If the Kernel confirms current disclosure while display Definitions are still pending, the overlay
receives the ranked Book window in the first response frame. The later frame supplies only display
metadata and the existing facet inputs. The current window owns that update and the independent
facet read. A stalled or lost metadata frame leaves the checked links and cursor usable and exposes
the existing metadata retry. Unchecked results still follow their original admission path.

First compare the two paths with a delayed options response, a session or scope revocation before
result disclosure, a release or ranked-cursor change, and an independent facet-cursor restart. Reject
early page release if any of the old invalidations exposes an unauthorized or unproved result under the
proposed cut. Then measure from submission to clickable results and from the click to readable Detail.
The unscoped Detail route can omit the reader lookup because the BFF always uses the public partition.
The ordinary overview reuses the currently admitted native Subject to derive the localized
canonical address and all alternates. With a current address, Web uses one native page call and
omits the separate Subject call. For a rename or merge, the native answer carries the verified
address before configured composition, and Web preserves the original view-alias rule. A
non-page outcome can still use the standalone Subject check for canonical routing and to preserve
the native failure for a current URL. Scoped reading retains its existing canonical admission.
The script-free public rating question can start alongside the overview because its input is
shared by locale. It settles before the form is sent. The mounted loader observed one page
call and zero standalone Subject calls. A PostgreSQL component comparison preserved the exact
English and Simplified Chinese page bodies and added the verified address. Neither the rename
nor the merge started configured composition.
[Detail loader](../../../apps/web/src/routes/subjects/$id_.$slug.tsx#L274) ·
[Native Subject probe](../../../services/kernel/src/presentation/page-application.ts) ·
[Component receipt](../../../.temp/book-overview-address/postgres.log)

The unscoped anonymous Subject overview now checks the mounted Presentation authority in the
existing native snapshot that selects the published profile and Definitions release. Denial
stops before either selection or Subject work. The snapshot closes before the first Subject
dispatch. A PostgreSQL pair with recorded Book leaves compared the previous and current routes,
returned the same composed body, and reduced the opening from two checkouts to one. A publication
committed during admission was visible to the next request, with the first request retaining
its coherent opening pair. This prices the opening only. Installed click-to-readable latency
and throughput remain unmeasured.
[Opening logic](../../../services/kernel/src/presentation/page-application.ts) ·
[PostgreSQL receipt](../../../.temp/book-page-opening-snapshot/postgres.log)

The Book catalogue closure is assembled once for the exact verified Definitions release selected
by the current Page Application. Each request observes the current release and copies the
retained closure into its response. The native Subject admission and independent final Subject
observation both continue. A paired replay with the bundled release returned the same 175,929
serialized catalogue bytes on every read. For 24 warm reads of the same Book metadata, assembly
and serialization used 365.9–396.3 ms of process CPU before reuse and 28.0–28.4 ms with reuse.
Public and editor Book pages passed the mounted Kernel correctness check on PostgreSQL.
The Web overview leaves JSON-LD generation to its route head, while the standalone Subject
renderer still supplies its own graph. Complete click-to-readable latency remains open.
[Catalogue assembly](../../../services/kernel/src/presentation/catalogue-page-metadata/model.ts) ·
[Local CPU receipt](../../../.temp/book-detail-definition-work/metadata-timing.log) ·
[Mounted Book receipt](../../../.temp/book-detail-definition-work/native.log)

In each primary Global Subject observation, the native Definitions reader observes the current
base and Global extension heads in one statement. Facts use the Subject's stored revision layered
with the observed extension. Summaries use the observed current base. The paired warm PostgreSQL
control returned the same release bodies with two head statements in the control and one with the
combined read. A snapshot held across base and extension activation retained its prior pair. A
fresh observation saw the new pair and still interpreted the historical Subject revision using
its stored base. The initial and final Subject observations remain independent.
[Definitions reader](../../../services/kernel/src/semantic/definition-release-read.ts) ·
[PostgreSQL receipt](../../../.temp/book-detail-subject-release/definitions.log)

The Web Subject overview uses the current Type directory's frame read for its localized label,
effective cover ratio and explicit schema type. The frame and complete descriptor share
Definitions authorization, the current directory head, readiness and exact property membership.
The frame checks those IDs without reading their property bodies. A mounted PostgreSQL comparison
returned the same Book frame fields in English and Simplified Chinese. The English response fell
from 58,968 to 116 JSON bytes and the Simplified Chinese response from 58,963 to 123 bytes.
Gzip encoding of the captured English responses used 19,979 and 114 bytes. This comparison
prices the separate directory response. Installed click-to-readable remains unmeasured.
[Type directory](../../../services/kernel/src/semantic/definition-type-directory.ts) ·
[Mounted Book receipt](../../../.temp/book-detail-type-frame/book-verified.log)

The canonical anonymous Book overview now carries the mounted Type directory frame after the
page and Subject checks. Web renders the same frame using the existing locale and display projection.
The native request uses current directory authorization and never forwards reader credentials.
A refusal yields optional display data, and exhaustion of the child deadline leaves the admitted
page available with the original Web fallback. A mounted PostgreSQL test compares the embedded
frame to the standalone route, exercises refusal and deadline, and confirms that an old slug
does not dispatch it. The route loader comparison removes one Web-to-Kernel request for the
normal overview. Installed click-to-readable latency remains open.
[Mounted directory and page control](../../../services/kernel/test/presentation/pages.test.ts) ·
[Web route control](../../../apps/web/tests/subject-private-read-signals.test.ts)

Include a paired engine replay with profiling on and off, since the installed mixed reader requests
the Profile API for every ranked batch. Keep exact order and match evidence. Keep examined-work
accounting in production until there is an equivalent justified charge. Change the largest measured
avoidable interval first and rerun the same bounded comparison before another full load window.
[Browser refinement boundary](relationship-search.md#physical-activation-and-book-readiness) ·
[Mixed ranked dispatch](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[OpenSearch profiling cost and exclusions](https://docs.opensearch.org/latest/api-reference/search-apis/profile/)

For an ordinary Book PIT attached to published coverage, the engine window now supplies its raw
original IDs to the existing bounded identity reader together. Search used only the original,
terminal, partition, security revision and release from each former full projection. Native
coverage still owns completeness of the ranked population. Current title, live tag and word-count
checks, card hydration, and the final authority observation still run. A redirected raw original
cannot claim the rank of its visible terminal before the current predicate sees the page.

The rating card reads the standard question scale and the requested Global figures in one
statement in each of its two existing snapshots. The second snapshot still refuses a changed
public figure. The standalone reader uses the compiled native statement with a bounded checkout.
The statement supplies its own consistent snapshot. Empty requests use no checkout. For guests,
both rating observations now use this reader. A signed initial read that also supplies viewer facts
keeps both reads on one repeatable-read snapshot. Its independent figure recheck and the public
figure on Detail also use the standalone reader. The paired PostgreSQL component control produced
the same decoded views in three commands with transaction control and one with the standalone reader.
It also observed a later committed figure revision independently. Complete-page latency and capacity
remain open.
[Ranked candidate binding](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[Global figure reads](../../../services/kernel/src/rating/public-figure-views.sql) ·
[Figure observation control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-figure-observation/native.log)

For a published Book window, current text confirmation sends the Books that passed native
visibility, tag, word-count and anchor checks through the pinned analyzer in groups of up
to 16. Each original retains its own bounded text and match decision. Retained relation
proofs are revalidated after analysis, before selecting and hydrating the results.
The analyzer enforces its existing per-request byte and token bounds. On an explicit
token-limit response, the affected group uses the original per-Book analyzer path.

An adapter control with 102 distinct cold names submitted 7 analysis requests instead of
102, with equal per-Book decisions for each of the single-term and two-term requests.
A cross-home disclosure control sent only the accepted tag match to analysis, preserved the
raw rank of the rejected Book, and refused both undecidable text and relation evidence that
changed during analysis. The engine transport is scripted. Installed latency and the
separate whole-query proof for new higher-ranked Books remain open.
[Analysis work control](../../../services/kernel/test/search/current-text.test.ts) ·
[Cross-home disclosure and revalidation](../../../services/kernel/test/search/query-privacy-current-disclosure.test.ts) ·
[OpenSearch analysis token limit](https://github.com/opensearch-project/OpenSearch/blob/3.9.0/server/src/main/java/org/opensearch/action/admin/indices/analyze/TransportAnalyzeAction.java#L453-L470)

An ordinary published Book page checks the current predicate across the ranked window and
loads public summaries through its next distinct usable result. That extra result keeps the
raw continuation boundary exact. A native denial in the prefix with an unread suffix sends
the page through the full owner batch, discarding the initial summaries. Charge both reads
in that case. Current anchor checks still cover every matching candidate, and the native
page still retains the original examined window for FINAL.

The disclosure control compared the returned hits, title-match evidence and consumed prefix
on both readers. The dense 20-result case loaded summaries for 21 of 41 Books and continued
from the same next Book. The dense 50-result case loaded 51 of 101 Books in one summary call
versus two. The control also compares a denial with duplicate and previously consumed
identities, and refuses a visibility change in a matching row beyond the hydrated prefix.
The summary transport is scripted. Installed latency and denied-prefix frequency are open.
[Bounded summary read](../../../services/kernel/src/search/discovery-current.ts) ·
[Paired disclosure control](../../../services/kernel/test/search/query-privacy-current-disclosure.test.ts)

The closing Book card reader keeps its independent owner observation. On a colocated page it
can reuse the opening slot bodies when the terminal was read on the opening snapshot and the
database lineage, current Subject header, covered home stamps and ordered slot plan agree.
The link checkpoint and bounded locator prefix still come from the closing snapshot. The reader
also rejoins selected facts to editorial provenance and rechecks Account, Content fence and
release evidence. A changed coverage stamp or slot plan takes the complete read.
The PostgreSQL control serves the same Book author, word count and work context without
closing reads of compact slot history, selected candidates or hidden candidate state. It still
executes the provenance read. Changing only the ordered relation prefix withholds the page.
Changing the restore lineage or a covered home stamp rereads the facts and returns the same
card when its dependencies agree. Installed latency and stable-stamp frequency are open.
[Semantic list observation contract](../../../services/kernel/src/semantic/README.md#current-list-presentation-facts) ·
[Native card controls](../../../services/kernel/test/semantic/list-presentation-privacy.test.ts)

Book allocation observes the active release and exact named allocation in one native statement
when the release body is already verified. A cold body is read by digest on the same checkout.
When the request's selection matches a live factory's allocation, release digest and kind directory,
consumer open reuses that selection. First construction and a factory change during the physical
index check require their own current native read. The warm control recorded one selection instead
of two on both a first page and an existing cursor. The cutover control rejected a delayed old
cursor and preserved its successor factory. Capture, rank admission and FINAL have their own
serving checks. [Runtime controls](../../../services/kernel/test/search/subject-runtime-retained-lifetime.test.ts)

Book capture qualifies the named allocation, active release and mounted kinds before registration.
One canonical physical read carries both the mapping and the UUID. An exact read-only registration
replay uses that UUID. A registration that needs a write reobserves it before changing target or
registration rows. This reduces the OpenSearch metadata submissions within capture qualification
and registration from three to one on replay and from three to two on a miss. PIT opening still
brackets the physical copy. The PostgreSQL custody control exercised a replay, a changed UUID at
PIT opening and a registration miss after replacement, with the old registration left intact.
A delayed old runtime selection also rechecks the live Book pointer if another request has
changed the installed factory. A scripted cutover confirmed the old cursor receives its restart
and cannot close that newer factory. These controls exercise the named operations and do not
price installed HTTP latency or sustained throughput.
[Capture qualification](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[Native registration and PIT receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-capture-admission/native.log) ·
[Runtime cutover control](../../../services/kernel/test/search/subject-runtime-retained-lifetime.test.ts)

A fresh ordinary request reopening the exact warm Book factory leaves physical qualification to
the canonical capture just before registration. This removes one duplicate engine metadata call.
Factory creation and cursor resume still check the live index at runtime entry. Exact compact
Book registration replay now checks the installed release and registration on one PostgreSQL
snapshot. The paired custody control reduces the replay from at least two SQL submissions to one,
and rejects a compact replay after its release authority disappears. A registration miss
still reobserves the index before writes. Source attachment, PIT custody and FINAL keep their
independent observations. Whole-route elapsed time and throughput remain open.
[Runtime control](../../../services/kernel/test/search/subject-runtime-retained-lifetime.test.ts) ·
[Registration and physical-change controls](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts)

Exact compact Book replay now passes the registered definition bytes and the withdrawal placement
hint from the Search read into Source. The clean and settled-withdrawal attachment statements
compare the child registration, active state, consumer, definition, physical target and index UUID
in the snapshot that creates the Source cut and the PIT claim. They refuse a second active
registration for the same consumer. The placement hint only chooses the first query. Its discounted
query still verifies placement. This skips the separate custody read on a successful warm
attachment. An observed absence of published coverage rechecks scalar custody before returning
to ordinary recovery. An uncertain statement reply still leaves the original claim to its owner.
The PostgreSQL control attaches clean and withdrawal cuts, then confirms that changed definition
bytes, a moved target and competing registrations cannot leave a new cut or claim. Installed
HTTP timing and the latest wide-page work totals remain open.
[Source attachment](../../../services/kernel/src/semantic/public-filter-source-binding.ts) ·
[Search registration custody](../../../services/kernel/src/search/public-filter-custody.ts) ·
[Native controls](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts)

An inline first page that just retained a required Book rank cut uses the existing canonical
admission immediately before its first ranked engine query. The PIT open still brackets the
physical UUID. Source handoff still takes custody of that exact PIT. The separate identity visit
between these two operations is skipped for the clean handoff. Standalone capture and handoffs
with a withdrawal retain that visit. In the paired source control, the same ranked dispatch
required one fewer SQL submission and one fewer engine metadata GET. Moving the Book view
or replacing the engine UUID before dispatch withheld the ranked query. FINAL keeps its own
authority observation. The control scripts the native dependencies. Installed latency and
throughput still require the same-journey comparison.
[Serving path](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[Paired command trace](../../../.temp/book-inline-pit-handoff/commands.log)

A clean inline Book first page retains its bounded request reference in the same transaction as
its PIT and immutable rank cut. The first ranked query reuses this reference and the exact work
accepted by the Source handoff. The reference expires by the original request deadline. Separate
capture, withdrawal verification and continuations still enroll their own references.

If the retention acknowledgement is lost, cleanup locks the original claim and reads its committed
observation before acting. A retained observation drains through the close barrier, releasing
the opener's reference. If retention never committed, cleanup fences the claim before deleting the
exact engine PIT. An isolated PostgreSQL control with scripted engine transport verified one fewer
checkout and four fewer SQL commands for PIT and reference enrollment. With a lost COMMIT reply,
the exact claim can still retire and the engine PIT stays open until another admitted reader
releases its reference. A rank cut that moves during the engine open receives no reference.
Installed first-page latency and throughput are still unmeasured.
[PIT and reference custody](../../../services/kernel/src/search/public-filter-custody.ts) ·
[PostgreSQL receipt](../../../.temp/book-initial-reference/custody.log) ·
[Capture receipt](../../../.temp/book-initial-reference/capture.log)

An ordinary Book PIT now checks the published allocation and latest release in the statement
that seals its retained page. The same statement either seals the exact completed raw prefix
or reports that the Book allocation moved, with no page state change. This replaces the separate
native allocation checkout at FINAL. Engine UUID, allocation and format are checked after the
owner callbacks and before this statement. The current Source observation and the outer capability
check still follow. Keep the named view check here because an active old generation can satisfy
the generic Source coverage relation even after the Book pointer moves.

The PostgreSQL 19 control leaves the original generation active and moves only the Book pointer.
It checks that the retained page stays open, and also refuses a foreign allocation, a stale
release head with the same digest and a prefix past the raw window. With a current allocation
and valid prefix it seals once. The control uses scripted engine transport and leaves installed
latency and capacity unmeasured.
[Book seal](../../../services/kernel/src/search/book-page-controls.ts) ·
[Native custody control](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts)

For an anonymous Book page with live closing authority, the seal now compares its exact PIT's
rank cut within the existing disclosure transaction. A stable cut takes no separate rank-delta
checkout. Search still observes the physical index first, and native FINAL still verifies the
retained execution, current cut and owner facts alongside the mounted authorization in that
transaction. A known moved cut leaves the page open. The original bounded delta proof runs
after that checkout ends, then the engine identity and FINAL are observed again. This path
charges the extra attempt. An uncertain transaction reply cannot authorize the fallback.

An isolated PostgreSQL control paired the first page and continuation with the preceding revision.
Each stable page removed one checkout and one SQL command, with the same sealed raw prefix.
An empty moved interval allowed the original continuation. Another move after the interval
proof or a current authorization denial left the page open. The control uses the production seal
and rank-delta SQL with scripted engine transport and final authorization. Native whole-route timing,
the frequency of moved cuts under publication and mixed throughput remain open.
[Ranked seal](../../../services/kernel/src/search/book-page-controls.ts) ·
[PostgreSQL comparison](../../../.temp/book-stable-seal/postgres.log)

Published mixed Book windows follow the same completion rule as the composed Subject Book page.
The exact window and its own rows are stored before returning provisional candidates internally.
FINAL binds the original registration, adopted cut, START, every retained child and the current
owner checks before disclosure. This path omits the extra execution read between completion and
FINAL. Resume still restores the original cut before reading candidates.
[Book opening query](../../../services/kernel/src/search/discovery-owner-registry.ts) ·
[Window completion and disclosure](../../../services/kernel/src/search/public-filter-consumer.ts)

Consider two publication mechanisms against the same guest request and stock score view.

| Mechanism | Prediction | Reject when |
| --- | --- | --- |
| Retain the common Discovery alias and publish only with current receipts for both Home and Book. Prepare the exact candidate with the normal worker, retain both original receipts in the alias attempt, and revalidate the same physical copy, release, privacy and receiver evidence before dispatch and settlement, including first activation and lost responses. | This uses today's shared physical scorer and should eliminate swaps to a copy lacking either family's initial proof while the predecessor remains valid. | A continuously published catalogue can stall a compatible successor indefinitely, or an unrelated family takes away service from a still-provable Book view. A single extra check outside the retained activation transaction leaves a race. |
| Publish a ready read view per common family. Keep the stock Discovery analyzer, ranking corpus, engine fields and total order. Attach the complete Book candidate filter and its ordered source/eligibility delta to the same proved engine reader. Pin its population identity, physical index and release through the cursor. Keep a previous compatible Book view during rebuild when the owner can prove its relevant changes or provide the exact continuation/restart outcome. | Availability no longer depends on the unrelated family's readiness. Native admission and FINAL need a bounded comparison of that family's baseline and relevant changes. Preparation is shared across changing search literals instead of fetched as a new source proof for each literal. | A stale view can omit a higher-ranked newly eligible candidate, disclose a withdrawal, change relevance evidence or order, or allow a cursor onto another snapshot silently. Also reject if the change log grows without bound inside requests or the queue cannot catch up while ordinary writes continue. |

Use independently published family views as the architectural target. Compare the two independent family receipts
on one physical copy and release first. A shared alias with both exact receipts is the smallest control if those
receipts remain current during routine churn. Independent readiness lets a proved Book view continue when Home needs
repair. Retain ordinary publication in both arms. A Book-only
physical corpus can change term statistics and ranking even when all returned documents are Books. It requires a
demonstration of scoring equivalence before replacing the shared scorer. OpenSearch can freeze the indexed reader
with a PIT. Current authorization, eligibility and the effect of changes relative to the original execution
still belong to the native owners. [Book evidence and current refusal boundary](relationship-search.md#physical-activation-and-book-readiness) ·
[OpenSearch PIT](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/) ·
[OpenSearch alias operations](https://docs.opensearch.org/latest/im-plugin/index-alias/)

Use the ordinary six-Book fixture for the first matched native probe. Run it through the normal guest HTTP entry
and publisher. Record per-generation Book visibility, exact family proof, time to first usable response and the
full body. Check ties across the real cursor and coverage for a verified empty or final page. Inject a relevant
edit making a predecessor eligible between START and FINAL and a withdrawal before disclosure. The allowed
result is the exact page under its owner observation or the corresponding typed readiness/restart outcome.

Mounted anonymous Book requests for the same published allocation can share a
fresh opening observation when that allocation includes the native Review reader.
The idle request reads immediately. Later arrivals hand back their normal permits
while they wait for the next observation. One normally admitted job performs the
shared read. Each request retains its own deadline and reacquires admission before
ranking. The observation runs the existing producer readiness checks. Content
must still run its complete Review check for populated roots, where anonymous
candidate authority can be unavailable even when the native homes are active.
Installed sharing frequency, individual wait and permit residence remain unmeasured.
[Opening admission](../../../services/kernel/src/search/book-owner-readiness.ts)
A fresh traversal after publication must see the eligible predecessor. A lost alias response or worker restart
must preserve exact physical identity and avoid dispatching on a superseded target. An already successful
ordinary title request, a quick 503, and a low call count on one hit supply no evidence for this compound journey.
Once the fixture passes, price the complete path under concurrent ordinary publication. The historical
`750/150/100` mix remains a separate capacity result.

### Reader availability through rebuild and catch-up

The physical alias and the native serving proof can change at different times. The alias write precedes
the database state change. The shared reader checks the alias, and shared Source coverage joins the copy to a global
`active` row. When the alias moves first, the intact predecessor fails the first check. Once the database retires
it, the predecessor fails the second check as well. A source-only control changed only the alias destination.
The physical UUID, allocation incarnation and mapping of the old copy still matched, and the same check used by
the shared reader rejected it. The original C fixture installed only Subject search, so its HTTP 503 cannot identify
a failure in the actual mixed reader. Its physical alias and population observations still stand. The reason
generation 1 retired remains unknown.
[Alias admission and activation](../../../services/kernel/src/search/generations.ts) ·
[Runtime reader](../../../services/kernel/src/search/public-runtime.ts) ·
[Exact Source coverage](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261122170645_share_mixed_term_population.sql) ·
[Local alias control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/alias-reader-gap.ts)

In a separate signed A run, an active Discovery allocation already had a physical population, yet six probes
stopped at `population-repair`. The installed source records this result when it cannot attach usable published
coverage and finds an adopted repair with an open observation and an incomplete receiver seal. The physical
population and that repair have different completion conditions. The adjacent SQL cuts joined the request by
generation number. The receipts do not identify which coverage criterion made attachment fail. The ordinary
title cohort separately measured 109 PostgreSQL submissions for one successful warm hit. Pricing all nine
submissions affected by a proposed candidate-read optimization left 199.39 ms on a 214.86 ms original with
all other wall time held fixed. Fixing availability therefore has its own acceptance, distinct from the native
work needed on a successful request. [Physical population and warm path receipts](relationship-search.md)

Start with a Book serving view backed by the compatible mixed corpus. Its durable identity binds the family,
physical index name and UUID, allocation incarnation, release head and digest, and the exact Source registration
and receiver cut. The reader opens that target, and the same family identity governs capture, continuation, FINAL
and retirement. While Home or a replacement copy prepares, continue serving the prior Book view only while its
own writer and current source and authority proofs still cover the query. Admission, Source and retirement must
validate that same family binding. Retaining an old physical index by itself cannot
preserve service. With no admissible predecessor, complete bootstrap ahead of traffic admission or preserve the
typed readiness response. An exact mixed score view still needs its complete ranking corpus.

Use two physical copies and the existing six-Book input as the acceptance control. Keep G1 writable and fully
proved for Book while G2 is physically visible but lacks Book evidence. Exercise first page and continuation
with Home independently preparing. The candidate must serve the exact G1 results, then switch new traversals to
G2 after the Book proof is committed. A lost cutover reply must recover the same admitted copy. Change release or
incarnation and withdraw a visible Book before FINAL. Exercise a newly eligible predecessor and show it through
a fresh traversal. Reject the family design if it omits the predecessor, emits a withdrawn result, silently
changes the snapshot under a cursor, or only serves under an idle publisher. For the smallest source check,
inject the two proof and alias orders into actual selection and open before adding a database or load run.
Carry the same positive and negative assertions into native HTTP acceptance. [Atomic OpenSearch aliases](https://docs.opensearch.org/latest/im-plugin/index-alias/) ·
[OpenSearch point in time](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/)

### Durable Create and publication

The current birth gate serializes `home % 64` before the request has completed native preparation and commit.
The SQL identity-basis update also writes a shared shard hash over its prior hash and the ordered change. The
fresh singleton birth compensates its structural revision and still advances the hash and the home generation.
A home-only application lock would leave that shared database mutation. First compare a shortened section
preserving the existing shard basis, with immutable work prepared before admission and fresh authority proved
after any wait. Compare distinct homes in the same stripe, distinct stripes, and two Books in one home, each
through the ordinary command and exact lost-response replay. Price all leases and attempts. At 40 creates/s in
one home, mean hold on that home's ordered resource must be below 25 ms. The mixed model's conditional
allocation is 55 HTTP database session-ms per timely Create, including the cost of failed attempts and late
winners in the same window. If the shard update itself remains the limiting serialized resource, a different
identity proof needs an owner-reviewed replacement for the current digest, including strict cursor invalidation,
the certified-birth exception for a fresh Search, and rejection of a fence/reopen cycle. A naive double read
of every home would increase the identity input from 128 to 8,192 rows. [Gate and writer costs](transactions-and-web.md) ·
[Command gate](../../../services/kernel/src/command/gate.ts) ·
[Native identity-basis controls](../../../services/kernel/test/semantic/identity-basis.test.ts)

An isolated PostgreSQL comparison fixed two Serializable snapshots before the first commit. Homes 87 and 151
share stripe 23. The stock second writer received `40001` at the actual `identity_basis_shard` update. On the
candidate, the existing native birth predicate verifies the new Subject, revision, self mapping, gate and
original before the group records one birth revision on its own home. Both writes committed. Distinct stripes
also committed, while two writers targeting one home still collided. A pure birth changed the complete digest
and invalidated a signed cursor without changing structural history. Rollback left both digests intact, a
fence and reopen in the birth transaction changed structural history, and an unproved singleton took the
structural path. These are SQL component results. The ordinary HTTP command still has to preserve current
authority, same-key replay and synchronous acknowledgement through the protocol change.
[Existing native birth predicate](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261121030000_identity_basis_birth.sql) ·
[Component evidence](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/identity-basis/result.log)

Keep an exact complete birth vector from a prior native snapshot and read the changed home points with the
current 64 structural shards. Compare transaction IDs at or above the prior snapshot's upper bound and
IDs that were in progress at that snapshot. The second branch is necessary. The component committed a lower
transaction ID after a higher one and the maximum failed to advance. Both indexed branches reproduced the
complete digest when applied to the retained vector. The two-home test needed two home points on the first
follow-up and zero on the next one. A missing, incomparable or wrong-lineage baseline, or a change set over
the cap, rebuilt the vector in the same statement snapshot. The cold or fallback read includes all 4,096 homes
and the 64 shard rows per observation. The two cloned stores had distinct native identities, and the reader
rebuilt the vector after the database restore generation changed. The complete digest can continue to bind
strict cursors and coverage, while fresh Search compares structural history and returns the new complete
digest. Test the actual native read role, concurrent readers sharing a baseline, worker publication and the
unchanged cursor and refusal behavior before promotion.
[Existing snapshot change pattern](../../../services/kernel/src/search/freshness-observation.sql) ·
[Native store identity](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/migrations/20261120231000_subject_retention.sql) ·
[Candidate component](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/identity-basis/probe.ts) ·
[Restore control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/identity-basis/result-with-restore.log)

Separately, give each required index lane recoverable ready work addressed by home, event position and target
incarnation. Release session or grant custody during transport only when the persisted intent and exact physical
write address fence in-flight operations through erasure and replacement. Batch already-ready items across homes
where physical writes overlap. Advance each lane's contiguous clock only after per-item verification and required
visibility. In the registered 166-birth cohort the two lanes consumed 764 grant-ms per birth. At 100 births/s,
nine exclusive grants allow a combined 90 ms per birth before other work. The measured Discovery visibility
stage accounted for 96.2 ms of that charge. Eliminating it with all remaining costs fixed would still need
about 7.4 times the exclusive budget. Preserve per-item exact-ID visibility, prove another home progresses
during lost acknowledgement, and measure which leases, physical sends and settlement work actually disappear.
Two homes, two births per home, target rotation and a lost partial bulk acknowledgement give a bounded control.
[Relay evidence and custody](indexing-and-relays.md)

The foreground symptom also needs a separate discriminator. In one historical mixed window all 32 normal
permits were occupied while about half the sampled host CPU time was idle. Sampled PostgreSQL data pools had
zero waiters. A two-permit local control reproduced one path to this symptom with the installed admission and
command gate. One command held the gate, a same-home waiter held the second permit and an unrelated read queued.
Yielding during the pre-checkout gate wait allowed the unrelated read to complete while the first command was
still paused. This establishes interference without attributing its duration in the historical mixed run.
Before changing the command path, prove gate cleanup if permit reacquisition is refused and progress when a
competing caller holds a permit while waiting on the same gate. Compare per-original permit time, gate wait,
database lease/query residence and listener runnable time in the smallest matched worker-on observation. Shorten
the actual bottleneck if CPU, I/O or a database holder accounts for most of the lost service. Protecting ordinary
reads from queued commands is a separate property from reducing the command's durable work or making publication
drain. [Mixed saturation evidence](capacity.md#why-the-later-full-mixed-window-refused-work) ·
[Create and worker controls](transactions-and-web.md#how-much-database-occupancy-is-inside-the-scoring-window)

### Ten billion logical records on A

Specify the number of Subjects, relationships, terms, history versions, receipts and other records separately.
At ten billion total logical records, every additional retained 1 KiB per logical record alone adds 10.24 TB
decimal (9.31 TiB). Sum measured per-class heap and overflow, each index and both required Search projections.
Budget distinct peak space for shadow generations, pinned readers, transient merges, dead space, WAL and free
capacity. Cross the real memory-residency boundary using the same useful workload with concurrent durable writes,
index refresh, recovery and maintenance. Record non-resident reads, write and merge bytes, queue age and drain,
and the ordinary response tails under skew. A 72-Book run can falsify an architecture that already refuses that
journey. It cannot locate a physical capacity knee. [Physical and logical acceptance](../../areas/performance.md#large-data-acceptance) ·
[Architecture growth model](../../architecture.md#first-release-growth)

## Historical Search and Performance sources

The original check wrappers use their first parent's tree without an extra staged overlay. The Performance branch
retains the exact histories below where a prior receipt depends on the original tree or an open topic still needs
its original implementation. Source reachability and native verdicts are separate facts.

| Check source | Current disposition |
| --- | --- |
| `0a07f4cd` | Retain the mapped-identity comparison at `44a7aea2a180c` and the timing input at `29cae9e3f963c`. It tests co-locating canonical mapping and physical identity. The current guarded empty-scope path still checks the physical mapping. A new comparison must preserve that check, the exact copy and the post-search observation. The historical wrapper also anchors earlier receipts. |
| `11a57816` | Retain the exact Book cutoff and Auth setup history. The current native fixture selects the original job and validates its incarnation before inspecting Source. The cutoff observer now also reports fenced pass, open PIT and whether the engine has a cursor for that same job. These flags distinguish waiting on a fence from index enumeration. They expose no PIT or cursor value. Keep the old per-operation timing source available for the publisher comparison. |
| `4180c2f1` | Retain the Access clock checkout versus post-checkout breakdown at `9fe946072e4ad` for the Create comparison. The old development-wide 200 ms pool setting conflicts with the current cold-start allowance. Keep the lifecycle introduced by `d4205fd6a8afd`. Price any replacement timing through the current pool and command boundary with matched durable originals. |
| `5265dfb1` | The three authored page-checker patches match the published `1eca722acf527`, `12a6e90554b7` and `ccbadfeccf006` by stable patch identity. They handle a navigation timeout, the Auth request and the current checker. Preserve the exact older tree for the already-retired `b4ed7e38` receipt, which named this history as its source. |
| `a6d652eb` | Current Review-while-invalidating behavior is published through `25d2bc76dc0ba`, `a47416266ad11`, `9a0412b55b2cd` and `0976b31cc561f`. The original joined Home trace has a distinct predecessor at `16add47eca11c`. Keep that source for comparing the old cut and for earlier source receipts. Use the current Review owner and guarded restart behavior when evaluating a successor. |
| `a9e9d580` | The mounted growth fixture and exact optional-property patches have the same stable patch identities as `023093961e395` and `fba6943cfd88` in the retained `b01480e2` lineage. That lineage adds an independently reached deep cursor and an exhausted page behind withheld candidates, so it is the continuing fixture. |
| `b01480e2` | Keep the exact forward-page growth fixture and exhausted-cursor change at `329567509fce`. Apply its mounted denial, hidden, deep and empty controls to the current ordered Global relation reader in `19a5d0a707ca7`, checking the current schema, cursor and disclosure shape before native measurement. The Commerce startup-cycle fix already has a published implementation and initialization check at `f72e21c9e2f4`. |
| `d9bc95e5` | Retain the original mixed Home phase trace at `69690060951b` for its historical sample and earlier source receipts. Current readiness diagnosis uses generation-bound phase and native cut observations in `dbf1930e3a947` and `3f0ef93b5d13e`, plus family-specific proof. Old phase intervals depend on their measurement boundary and do not establish current latency. |

[Native Book cutoff observer](../../../apps/web/tests/native/subject-publication-observation.ts) ·
[Current mixed finalization trace](../../../services/kernel/src/search/discovery-finalization-trace.ts) ·
[Ordered relation read](../../../services/kernel/src/semantic/links.ts)

## What the receipts constrain

- **Registered A route isolation.** At 263/53/35 offered/s without the worker, PostgreSQL,
  OpenSearch, HTTP and Auth used 14.3/138.5/52.0 CPU-ms per correct Detail/Search/Create.
  Separate low-loss samples report 20.57/208.25/111.49 permit-ms. Conditional extrapolation
  gives 36.70 cores and 57.81 permits at the target. Detail and Create alone would cost
  15.925 cores. At 150 standalone Search arrivals/s, 31.84/32 permits were occupied,
  admission wait averaged 287.29 ms, hold 352.02 ms, and data-pool wait 0.063 ms per checkout.
  [Capacity evidence](capacity.md#model)
- **Registered A full-body mix.** At 1,000 scheduled/s for 20 s, the frozen source and
  ordinary worker served 4,043/238/95 correct responses in window (202.15/11.90/4.75 per
  second). The successful-only p95s were 479/1,209/1,227 ms. There were 64 late successes,
  one unsent slot and 97 durable load Books after drain. All four in-loop visibility probe
  Creates failed, leaving visibility latency unobserved for the window. [Full-body receipt](capacity.md#full-detail-validation-during-concurrent-traffic)
- **Registered A publication diagnostic.** At 350 offered/s, 166 acknowledged births across
  163 homes were correlated with both lanes through drain. Distinct birth-bearing turns
  occupied 466.73 + 297.29 = 764.02 grant-ms/birth. Nine exclusive grants support at most
  11.78 births/s at that cost. Discovery also held 96.2 session-ms/birth in its external
  stage. Removing that much from both grant and session hold would leave an optimistic
  13.48 births/s. For 162 exact first scans per lane, the mean eligibility delay from ack
  was 2.22/2.26 s and the mean wait from eligibility to grant was 1.98/2.00 s. Discovery's
  through-drain visibility p95 was 7.047 s. Same-home dwell up to 1 s combined none of
  these births. In-window occupancies were 3.44 Subject and 2.30 Discovery grants, and
  about 3.04 for the other consumers combined. The other-consumer sum comes from the
  labeled scheduler intervals and is specific to this window. [Publication receipt](indexing-and-relays.md#ordinary-publication-the-resource-budget-cannot-meet-the-target-at-observed-cost)
- **Registered B scoped Subject writer.** At `77b3af7b8f7`, the ordinary and lost-dispatch-COMMIT
  retry samples took 65.4 and 110.9 ms, with 37.9 and 87.5 ms of external bulk wall time. The
  unresolved dispatch emitted no bulk or checkpoint. Bulk wall combines engine work, transport
  and refresh. Probe those phases independently to price publication under load. [Phase receipt](subject-relay-phase.md#registered-b-result)

The retained local extracts for these checks are `registered-a-capacity-measurements-v3.json`,
`strict-1000-full-detail/mixed-score.json`, `strict-1000-full-detail-v1-summary.json` and
`index-queue-admission-v1-summary.json` under `.temp/latency-goal/`, the stage and scheduler receipts in
`index-queue-admission/{index-queue-admission-v1-stages,durations}.json` and `registered-capacity-summary.md`, and the registered B receipt in
`.temp/dot-subject-relay-phase-native.log`. Treat revision, cohort, instrumentation and boundary
differences as part of each observation.

## Inverting the workload

Let `x = (750, 150, 100)` be correct in-window completions/s for Detail, Search and Create.
For a fixed window of length `T`, each route must satisfy `correct_r >= x_r T`. The harness also
offers the same mix at, for example, 1,050/s, yielding an asymptotic useful fraction requirement
of `1,000/1,050 = 95.24%` on **each** route. Use actual per-route slots for a finite cycle.
At an offer of exactly 1,000/s, a single dropped, wrong or late arrival loses useful throughput.
These are necessary count bounds only. Offering surplus does not waive the zero-invalid/zero-drop checks. The extra work from a higher offered rate still consumes resources. Unique commits after drain
and probe births also consume publication capacity. [Fixed-arrival workload](../../../scripts/performance/README.md#mixed-api)

For a resource `j`, integrate occupied units over the window. Dividing by window length gives
mean occupancy. Equivalently, in a stationary cohort with finite means, multiply each class
rate by its mean demand. In the following equations costs are resource-ms per successful
operation including its internal retries, or resource-ms per separately counted attempt, and
the factors of 1,000 convert to occupied units:

```text
L_j = (sum_r x_r E[d_j,r] + F_j + B_j) / 1000
necessary for headroom: L_j < capacity_j
```

`F_j` is resource-ms/s spent on all attempts outside the useful cohort, including late work,
refusals, timeouts and unacknowledged attempts that consume resources. `B_j` includes Auth and
ordinary background activity that has not already been attributed to the foreground, including
worker scans, rebuild or repair when present. Assign each operation to one bucket per resource.
At window edges integrate clipped lifetimes for occupancy and separately retain full demand
through drain for event attribution. This prevents work in progress from disappearing.

For each route `r`, `c_r` is host CPU-ms, `a_r` is permit-ms, and `b_ri` is data
session-ms for replica `i`. Each is the mean per useful operation in the specified window.
The replica contributes `x_ri` useful operations/s of route `r`.

- **Host CPU.** Require `750 c_D + 150 c_S + 100 c_C + F_cpu + B_cpu < 12,000`. Sum
  on-CPU time of the app, PostgreSQL, OpenSearch and Auth/worker in the assigned envelope.
  Check actual quota, runnable delay and throttling across processes.
- **Normal foreground permits.** Require `750 a_D + 150 a_S + 100 a_C + F_a + B_a < 32,000`.
  Apply separately to the four replicas, eight permits each on the registered shape. Count
  waits inside the permit. Bearer and health admission have independent lifetimes.
- **PostgreSQL pools.** Require `sum_r x_ri b_ri + F_i + B_i < 10,000` session-ms/s in each of
  the four HTTP data pools. Apply the same inequality to the ten-connection Worker pool and
  each Auth/health pool at its configured cap. Sum simultaneous leases as separate units,
  including lock wait and idle-in-transaction. The registered 82 configured normal connections
  and PostgreSQL's `max_connections=100` describe a separate physical ceiling.
- **Relay grants.** For birth rate `β`, require
  `β(g_Subject + g_Discovery) + G_other < 9,000` shared grant-ms/s. Charge birth-free turns,
  non-birth retries and other lanes to `G_other`, excluding the turns already charged to
  births. Each scheduler's own ceiling also applies. At 100 births/s, the exclusive bound
  is 90 ms across both lanes. If competing work retained the measured 3.04-grant occupancy,
  the two birth lanes could spend at most 59.6 ms per birth before reserve.
- **Physical I/O and engine.** For each bottleneck unit such as durable bytes, flush groups,
  index actions or transport bytes, require `sum_k λ_k E[units_k] < sustainable units/s`
  for the operation mix and fixed durability. Each Create needs its durable LSN before ack.
  Price group commit using observed flush groups and bytes. Serialization and wire bandwidth
  still carry the full returned DTO.

The foreground process can wait on a PostgreSQL socket, a subprocess pipe, an external bulk
response, the CPU scheduler or its own queue while a permit remains held. A PostgreSQL session
can wait on a lock, data/WAL I/O or a client while remaining checked out. A sampled pipe or socket
wait alone identifies where an observer slept. Correlate the peer, process CPU, dispatch and reply
spans before attributing the interval to engine work or transport. The request wall time is the
length of its actual dependency critical path, including queues and pauses. Parallel children
contribute their maximum critical-path length at their join, while concurrent hold across distinct
leased sessions contributes their sum to the pool. A session and its enclosing grant can each be
occupied by the same interval in their own budgets. [PostgreSQL wait events](https://www.postgresql.org/docs/16/monitoring-stats.html) · [HTTP replica allocation](../../../services/kernel/src/http/replicas.ts) · [Relay grants](../../../services/kernel/src/events/relays.ts)

For every serialized home, stripe, shard writer or lock key `h`, require
`ρ_h = sum_k λ_k E[n_h,k l_h,k]/1000 < 1`, where `n_h,k` is visits per input and
`l_h,k` is mean exclusive hold per visit within that input. Measure the total held time over visits
if they differ. Split occupant time and wait time. Include lock transfers through COMMIT, workers,
failed attempts and collisions between distinct homes on one stripe. At 100 creates/s, a key taking
50% of creates and held for 24 ms per visit needs 1.2 exclusive lanes even with every other home
idle. The bound is 20 ms for that key before reserve or other work. Add other lock owners before
using any headroom. Shrinking the exclusive section requires the same namespace uniqueness,
provenance and recovery proof. [Birth gate and native observations](transactions-and-web.md#create-long-shared-exclusive-sections) · [PostgreSQL locks](https://www.postgresql.org/docs/16/explicit-locking.html) · [PostgreSQL WAL and sync](https://www.postgresql.org/docs/16/runtime-config-wal.html)

## Two designs and their necessary costs

**A. Native current reads with shared set operations.** Detail reads active slots and exact
relation/authority inputs on owner-supported snapshots, batches unique keys within each
observation, and renders the full DTO. Search keeps the released physical ranking and its real
START. It advances the native ordered prefix, groups hydration and current disclosure, and
closes with the independent whole-query FINAL. Read columns and dependencies needed for the
current answer once per valid observation. Charge an independent observation again when the
owner requires it. The lower envelope includes source reads for each unresolved dependency group,
serialized passes on the dependency path, rank and candidate examination, and the complete
body. With no ordered predicate evidence covering a range, certifying an empty or final page
can require examining that whole admissible range. Batching can reduce dispatch without
reducing examined work.

**B. Revision-addressed presentation and maintained dependency summaries.** Materialize shared
viewer-independent current presentation inputs and supported predicate/order summaries, keyed
by source revision, release and generation where applicable. Store enough inverse lineage or
range witnesses to repair work when facts, rank inputs or absence change. Keep the same ranking
and keyset semantics, using the original physical rank when a projection has no equivalence proof.
At request time verify current authority, versions and complete whole-query FINAL, including negative
dependencies. Fill exact missing work through the owner on a bounded fallback or use the existing
recovery outcome. A cache hit avoids repeated reconstruction only when the evidence matches.
Share viewer-independent work across queries. Record a shared security fence on the authoritative
change and check it at disclosure. This avoids requiring synchronous rebuild of all affected DTOs
for a revoke, while obsolete searchable material remains subject to the current fence and later
repair. Incremental view maintenance formalizes how to propagate deltas, including negation.
Its algorithms leave the fanout, proof and recovery costs to measure on this workload. [DBSP](https://doi.org/10.1007/s00778-025-00922-y)

For each resource, the designs pay the following terms. `v_r` is work common to a useful
route, including rendering/wire work for reads and durable commit/receipt for Create.
`n` is raw Search candidates actually consumed including refills, repeats and lookahead,
`u` is unique exact dependency keys, `m` is native rows or postings examined for the proof,
and `b` is batch count. Let `J_A` be direct native work and `J_B` the projection fetch and
verification work. Each includes all needed dimensions `(n,u,m,b,bytes)` on that resource.
Let `H_r` be the additional cost of an exact fallback or restart, zero for a request that completes
without either. `ν_z` is the rate of a change class such as births, content edits, dependency
edits, grants/revokes or release changes. `U_z` is total maintenance demand for one change,
including source-side writes, projected home/key fanout, retries, repair and rebuild apportioned
to that class. Its independent baseline scan cost stays in `B_j`.

```text
A foreground per successful operation >= E[v_r + J_A]
B foreground per successful operation >= E[v_r + J_B + H_r]
B additional maintenance per second >= sum_z ν_z E[U_z]

If U_z touches F_z keys at per-key costs e_i:
E[U_z] >= E[sum_(i=1..F_z) e_i] plus anchor/verification/fence costs.
B improves a resource only if:
sum_r x_r E[J_A - J_B - H_r] > sum_z ν_z E[U_z]
```

The comparison cancels equal common costs and assumes equal useful rates and other overhead
for that resource. Include the measured overhead difference when they diverge. If observable
dependencies can each change the answer independently, every such dependency needs a value
or a witness covering its range. For an observation with `u_i` unresolved keys and an admitted
batch width of `k_i`, a plan using only exact-key reads needs at least `ceil(u_i/k_i)` dispatches
for that observation. A batches these reads independently at each required cut. B can reduce
`u_i` by maintaining proof-bearing summaries, and then pays each dependency's maintenance or
fallback cost. On both designs, the longest chain of non-overlappable observations, including
the required response work after them, lower-bounds wall time.

For a lower bound, price these terms with unavoidable work on the actual plan. For a planning
upper allocation, include error paths and covariance. High-fanout changes can also increase
per-key costs and concentrate on one home, so multiplying population averages can underprice
them. Index or predicate summaries move cost into maintaining the very facts that allow
the reader to skip work. A rare high-fanout edit or release can breach a short-window demand
even when its long-run average is small.

If an ordered scan has no sound pushdown and each raw candidate is independently eligible with
probability `p`, filling `K` slots with one lookahead needs an expected `(K+1)/p` nominations in an
unbounded stream. Under exhaustion or clustered eligibility, inspect the actual distribution and
separately account for what proves exhaustion. For `K=10`, `p=0.25` gives 44 nominations and
`p=0.10` gives 110. An illustrative CPU allocation for Search A is
`7 + 0.25 E[n]` ms, reaching 18 ms at 44. Search B at `7 + 0.18 E[n]` reaches 14.92 ms
there. With 110 candidates the same expressions cost 34.5 and 26.8 ms even before any omitted
proof, restart or fallback. A native range summary, predicate pushdown or cheaper per-candidate
proof must pay for that difference. Decreasing the requested page width or dropping denied
candidates from the measurements would change the comparison.

If unrelated updates across touched homes arrive independently at total rate `w` and the proof
uses a broad home fence for duration `Δ` seconds, its first-attempt survival is `exp(-w Δ)`.
For `w=50/s` and `Δ=40` ms this is 13.5%. With independent fresh windows, the geometric mean
is 7.39 attempts if unbounded. A bounded attempt limit preserves admission while turning many
such requests into refusals. Bursts and overlapping attempts violate independence. Exact dependency
evidence is only valid if it covers changes that can add a previously absent or higher-ranked result.

## Publication and failure recovery

Both designs can use the same durable publication pipeline. Create leaves its ordered outbox
obligation in the canonical transaction. A bounded native stage claims or renews a fenced intent,
prepares the correct incarnation and source mutation, and commits before leasing external effort.
Dispatch already-ready intents in bounded cross-home batches, with a partial flush that progresses
when there is only one ready home. Retain per-home source order or an equivalent proven version
fence. Release native session and grant during the external wait where the fence permits. Record
or reconcile per-item bulk outcomes against exact generation, source revision, action and durable
intent. A success for one item authorizes no sibling action. Separate applied state and visibility
proof, and advance the owner's checkpoint only for a verified contiguous prefix in its own home.
Charge the visibility stage and completion transaction even if they share batches. [OpenSearch bulk and refresh](https://docs.opensearch.org/latest/api-reference/document-apis/bulk/) · [Refresh scheduling](https://docs.opensearch.org/latest/api-reference/index-apis/refresh/)

The crash cuts are before durable Create, after commit and before HTTP acknowledgment, after native
claim and before send, after external application with a lost reply, after partial success, after
refresh with settlement pending, and after a generation or authority change during retry. Recover
each through the original receipt or a durable obligation whose effect can be verified or safely
reapplied. Fencing prevents a late retry from replacing a newer document or resurrecting a tombstone.
An external write acknowledgment by itself does not prove search visibility or the checkpoint.
A bulk outcome that cannot be proven stays pending. Keep pending obligations reconstructible after a
process crash, bounded in memory, and durably enumerable even when every submission slot is in use.
The same-home ordering fence counts as a capacity lane if it remains exclusive during visibility.
Holding it for an illustrative 500 ms at 3 eligible items/s would exceed that lane even with
ample external submission slots.

Let `w_l` be lane-specific external actions per eligible source change, `μ_l` verified
settlements/s when backlogged, and `β_l` eligible obligations/s including competing edits
and repair in that lane. For each stage, weight each change class by the number of visits and
work per visit. For external submission, class rates times `E[w_l]` yield the distinct action
rate before retries. With conserved identities and an initial pending set,

```text
pending_l(t) = pending_l(0) + eligible_l(0,t) - verified_settlements_l(0,t)
stable drain requires μ_l > β_l for each lane and serialized home.
```

Count only complete distinct obligations per active generation, and full Books when both required
lanes settle. Record oldest pending age, actual generation, and exact-ID public visibility with
the same source version. The acknowledgment-to-visibility path includes inventory, claim queue,
preparation, batch dwell, bulk/index execution, refresh, verification and any owner gating needed
for public visibility. Run a cold/idle control under the original Search owner criteria
(15 s for the frozen new-Subject search/suggest outcome, ordinary edits within 60 s healthy and
readiness beyond 5 minutes of actual source-to-searchable lag). A response acknowledged in time
can coexist with a growing backlog. [Search freshness and recovery](../../areas/search.capabilities.md#freshness-and-recovery)

## A conditional operating region

These are simultaneous illustrative allocations in resource-ms per useful operation, including
nested costs assigned to that operation. Treat the higher ends as binding simultaneously. Settings
and common overhead reserves are for this example.

| Quantity                                         | A                                                 | B                                                                                   |
| ------------------------------------------------ | ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Detail / Search / Create CPU                     | 4–4.6 / 15–18 / 15–19                             | 2.5–3.3 / 11–15 / 15–19                                                             |
| Detail / Search / Create normal permit hold      | 10–13 / 36–43 / 40–47                             | 7–10 / 30–36 / 40–47                                                                |
| Detail / Search / Create total data session hold | 8–12 / 38–51 / 45–55                              | 5–8 / 28–38 / 45–55                                                                 |
| Native publication per Book across both lanes    | 36–45 grant-ms and 25–40 Worker session-ms        | Same                                                                                |
| Additional maintenance                           | Common background and failed work allocated below | Up to 1.0 host core and 1.5 Worker connections in addition to the common allocation |

Reserve up to 1.3 cores for common background, failure and other work, two normal permits and
two HTTP data sessions for overhead, two Worker sessions and 3.1 shared grants for other work.
Any B maintenance that uses grants must fit in that reserve or explicitly reprice it.
At 750/150/100, the upper allocations consume:

| Budget                                      | A upper occupancy | B upper occupancy |                   Assigned cap |
| ------------------------------------------- | ----------------: | ----------------: | -----------------------------: |
| Host CPU including reserves                 |              9.35 |             8.925 |                       12 cores |
| Normal foreground permits including reserve |             22.90 |             19.60 |                     32 permits |
| Foreground data sessions including reserve  |             24.15 |             19.20 | 40 sessions, four pools of ten |
| Worker data sessions including reserves     |              6.00 |              7.50 |                    10 sessions |
| Shared relay grants including reserve       |              7.60 |              7.60 |                       9 grants |

For illustration, at 1,050/s with _all_ 1,050 arrivals succeeding and all 105 births publishing,
scale the foreground and per-birth terms by 1.05. Allow B's entire maintenance allotment to
scale by 1.05 as well. With the common reserves held fixed, A and B use at most 9.753 and
9.306 cores, 23.945 and 20.480 normal permits, 25.258 and 20.060 HTTP sessions, 6.20 and 7.775
Worker sessions, and 7.825 grants each. This arithmetic assumes constant per-operation demand
and still has to pass the separate budgets below. Splitting A's 22.90 permits evenly uses
5.725 per replica. With overhead fixed at 0.5 per replica, a replica handling 36% of each route
would occupy 8.024 permits and fail even with spare slots elsewhere.

The same region requires external capacity. Illustratively, six concurrent bulk slots,
at least eight items per bulk in aggregate in each lane, and at most 120 ms mean submission
service per bulk give `2 × 100/8 × 0.120 = 3` occupied slots at the birth floor for one action per
birth per lane. This leaves three slots for burst, edits or slower batches. Use actual
`total occupied bulk-slot seconds / distinct verified items` for uneven batch sizes, repeated
actions and retries. At four items per bulk this example consumes all six slots before other
work. Ready batching must yield its realized batch distribution and oldest dwell with the existing
worker. Use separate bounded backlog for visibility verification. For example, at 200 external
items/s and 1 s of mean time after submit before visibility settlement, Little's law implies 200
pending items on average for that portion. That average cannot size a bounded queue under burst
or recovery. Add checkpointer, verifier, engine CPU, memory, bytes and physical I/O to the measured
budgets, as well as local relay ceilings, Auth and database pool limits.

For example, if 5% independent eligibility were the mix-wide Search case, the same candidate
model would examine 220 raw nominations on average. Holding the other upper allocations constant,
Search would use 62 ms with A or 46.6 ms with B. Total CPU would rise to 15.95 and 13.665 cores,
respectively. Both exceed 12 cores even before allowing the aged or sparse cases to increase
their other resource demands.

A similar inverse calculation works for disk. If measured sustainable WAL bandwidth after
reserving heap/checkpoint I/O were 6 MiB/s and 2.5 MiB/s went to non-Create work, 100 Creates/s
could consume up to about 35.8 KiB of WAL each, including retries charged to those Creates.
The separate flush-group and device latency constraints still apply. The sampled 23,508-byte
median for one deferred-constraint phase covers one part of one command. Use the actual mixed
physical workload to set both bounds. [Create observations](transactions-and-web.md#create-long-shared-exclusive-sections)

For the A and B upper route vectors the foreground CPU difference is
`750(4.6−3.3) + 150(18−15) = 1,425 CPU-ms/s`. Suppose B's additional cost has 2 ms per birth
for one local update, 200 CPU-ms/s of fixed fence/repair work, and 20 edits/s at 0.5 ms per
affected key. At 40 keys/edit it spends 0.8 core. The 1.0-core planning cap allows 60 keys/edit
under those assumptions. At 1,000 keys/edit the edit term alone costs 10 cores. If the 0.8-core
case also incurs an extra 10 ms per Detail fallback beyond the chosen route vector, its
0.625-core advantage over A disappears at 8.33% of Details. If fallback is already charged
in the observed route vector, leave it there. Currentness also has to pass during the high-fanout
event. If the projection needs to wait for all rewrites before it can withhold a newly revoked
result, that design fails the authority contract.

## Tails, burst and trustworthy latency

Track latency from scheduled arrival to the complete correct answer. For a route `r`, use the offered
population `G_r(t) = count(correct within t and in window)/offered_r`. A capacity pass scores
the count independently of the conditional p95/p99 of successful responses. An interactive pass
uses the public-read journey's 100 ms default at its own 12 journeys/s, with its two-request
pagination budget and zero dropped iterations. If applying the optional strict mixed diagnostic,
each route needs `G_r(100 ms) >= 0.95`. Search and durable Create still report their own tails,
without inheriting a universal 100 ms mixed SLO. Clock freshness from durable ack and report
censoring and failed probe Creates separately. [Performance acceptance](../../areas/performance.md#acceptance) · [Public-read workload](../../../scripts/performance/README.md#public-read-latency)

One sufficient illustrative single-read envelope at the interactive load is at most 15 ms
before permit acquisition, 60 ms for the admitted critical path through FINAL, and 15 ms for
remaining delivery. Give each stage a failure fraction at most 1.5% over the offered cohort
and charge wrong/missing results to at least one stage. The union bound gives at least 95.5%
correct within 90 ms without assuming independence. For the pagination journey apply the
same accounting to both calls and the complete journey clock. The means in the operating
region leave these stage envelopes unverified.

For a serial queue with Poisson arrivals and independent service `S` seconds, the
Pollaczek–Khinchine mean waiting time is `λ E[S²]/(2(1−ρ))`. For independent renewal arrivals
and finite variances, Kingman's heavy-traffic approximation is
`(ρ/(1−ρ)) (CV_arrival² + CV_service²) E[S]/2`. They illustrate the effects of bursts and long
holds at a serialized lane. Neither supplies a percentile for the real multi-resource service.
For Poisson 100/s, a constant 5 ms service and a service of 1 ms on 99% versus 401 ms on 1%
both use `ρ=0.5`. Mean queue waits are 2.5 ms and 160.9 ms respectively. At infinite second
moment the M/G/1 mean wait can be infinite even with `ρ<1`. For a request waiting on
`f` parallel branches, a per-branch tail probability `ε` gives at most `fε` for their union,
or `1−(1−ε)^f` under independence. Use joint request traces and arrival-aligned per-route
histograms for end-to-end quantiles. [Heavy-traffic queue analysis](https://arxiv.org/abs/2206.09844) · [The Tail at Scale](https://research.google/pubs/the-tail-at-scale/)

Replay timestamped arrivals per home/stripe/generation and measure bursts over several window
sizes. A useful deterministic check assumes arrivals bounded by `σ+λt` over any interval of
length `t`, and a stage that, when backlogged, supplies at least `μ max(0,t−T_0)` service.
For `μ>λ`, the maximum vertical gap bounds the backlog by `σ+λT_0` and the maximum horizontal
gap bounds delay by `T_0+σ/μ` in a FIFO fluid model. The service curve has to be established
under contention and interruption before either is a bound on a real lane. For example, 200
births/s over two seconds against a constant service of 125/s creates at least 150 pending
births from empty. At 100/s afterward it needs at least six seconds to drain at the same
service, before accounting for another outage, batch dwell or refresh. Compute practical
margins from the hottest lane's observed arrivals and oldest age, then verify cold start,
low volume, skew, and recovery. In a sustained overload, finite queues convert excess demand
to typed failures or deferred work, so correctness can hold while capacity fails.
[Le Boudec and Thiran, Network Calculus](https://leboudec.github.io/netcal/)

## Physical search snapshots have their own capacity

Per-request claims repair overlap without making an abandoned cursor free. The temporary or
retained Point in Time (PIT) can continue to hold shard contexts after the HTTP permit returns.
On each node `j`, charge actual physical snapshot lifetime once, even if multiple logical claims
reuse that snapshot. Charge partial openings and unresolved closes until the engine releases
their contexts. At steady load, the background occupancy plus the physical-open rate times
mean shard-context-seconds per open must fit below the actual configured node limit with reserve.
For bursts, also verify the peak on the most loaded node, not the sum of cluster capacity.
The [OpenSearch PIT setting](https://docs.opensearch.org/latest/search-plugins/point-in-time/)
defaults to 300 per node; [Nodes Stats](https://docs.opensearch.org/latest/api-reference/nodes-apis/nodes-stats/)
counts shard contexts, not logical cursor IDs. Capture the actual settings and shard placement
before using the bound.

Illustratively, 150 offered Search requests/s and 300 otherwise unused contexts allow at most
2 shard-context-seconds per offered request on that node. If one new on-node context per retained
request stayed open for 60 seconds, with all other work free, fewer than 3.34% of arrivals could
do so. Multiple shards, longer lifetimes or other consumers reduce that fraction. Sharing changes
the physical-open rate and correlated expiry; count actual opens, not logical shares.

In the next already-approved same-topology mixed run, sample per-node `point_in_time_current` and
the cap before load, during load, and through close/expiry drain, and correlate it with physical
opens, borrows, transfers, closes and unresolved outcomes. Include the existing terminal, abandoned
valid continuation and lost-response variants. A live valid cursor is not a leak, and an HTTP
deadline is not proof of closure. Preserve ranked continuation and ownership while measuring; do
not raise the engine limit, shorten cursor semantics, or attribute observed overload to PITs without
a matching occupancy and failure receipt.

## Smallest native decision evidence

Use existing native entry points and paired original inputs. Each result must identify the
source revision, hardware/quota, PG settings, physical generation, exact route/actor and clock
cohort. Existing receipts establish the baselines above. These are the future measurements
required to qualify one design, in decision order.

1. **Semantic, Access and Search.** Match one stable full Detail and first, deep, sparse and
   empty/final Search pages. Interleave a revoke, higher-ranked insertion, correlated anti-join
   change and A → B → A release. Use anonymous and signed-in actors across original and canonical
   identities. Compare full DTO digests, order, match evidence, facet/count status, cursor replay
   and actual START/FINAL cuts. Count `n,u,m,b` and bytes from engine and native growth receipts
   with unrelated history varied independently. A stale disclosure, misplaced result, false
   exhaustion, mismatched evidence or growth with unrelated history rejects the path. Reuse
   the native keyset and current-disclosure fixtures for the selected owner proofs.
   [Keysets](../../../services/kernel/test/search/canonical-keyset.test.ts) · [Current disclosure](../../../services/kernel/test/search/owner-current-disclosure.test.ts)
2. **Kernel and PostgreSQL.** Trace short paired correct calls on the same inputs and two
   physical connections. Replay recorded arrival peaks. Recover `x,F,B,c,a,b` from offered
   and ended requests, process/cgroup CPU and throttling, permit events and aligned pool leases.
   Correlate client waits with engine CPU and count actual rows, buffers, WAL and bytes.
   An exceeded budget, per-replica or pool cap, or route tail constraint sends the design back
   for repricing before mixed acceptance.
3. **Command, Access and PostgreSQL.** Create on one home, distinct homes sharing a stripe,
   and distinct stripes. Include retry with the same identity, concurrent revoke and loss of the
   durable COMMIT reply. Recover `λ_k,n_h,l_h` from admitted command/backend lock tags and
   acquisition-to-release through COMMIT. Hold synchronous settings fixed and measure WAL bytes,
   flush groups and timings with PostgreSQL and device counters. A second birth, lost durable
   state, wrong authority or `ρ_h>=1` rejects the cut or critical section at that key mix.
4. **Semantic and Search.** Observe one local birth, common edit, high-fanout dependency edit
   and release change through the native writer and worker. Obtain `ν_z,F_z,U_z,w,Δ,H_r`
   from real outbox classes, affected keys, exact proof mismatch and cold/hit/fallback work.
   Keep the empirical joint per-home distribution. If maintenance and fallback consume the
   read savings, a hot home is unstable, or revoke requires synchronous global fanout, prefer
   A for the shape if it meets its own budget.
5. **Search and Events.** Stage two ready distinct homes and one sparse arrival. Run every
   crash cut and a mixed bulk response with the ordinary worker, exact ID and both active lanes.
   Obtain `β_l, μ_l, g, w_l` and batch widths from durable outbox, claim/release, per-item
   receipts and checkpoints. Record separate submission, refresh, verification, hold and
   oldest-age observations. Unverifiable settlement, resurrection, no progress at full grant
   occupancy, unbudgeted native hold, sustained backlog growth or a missed freshness control
   rejects the publisher. Verify each lane and count complete Books across both. The existing
   lost-dispatch and position fixtures supply native controls, with the cross-lane crash cuts
   still requiring the ordinary composed worker. [Lost-dispatch control](../../../services/kernel/test/search/subject-guard-drain.test.ts) · [Position controls](../../../services/kernel/test/search/freshness-positions.test.ts)

Once these component checks pass, combined native acceptance requires the existing fixed-arrival
run with ordinary Auth/Search workers, all offered slots counted and the three acceptance axes
scored independently. The first decisive experiment is a shared exact currentness and demand
capture for A, plus a two-home publisher recovery witness. B earns a native experiment where
that capture exposes reusable read work and its measured change distribution fits the maintenance
budget. A system-wide rewrite based solely on the historical extrapolation would leave both
hypotheses untested.
