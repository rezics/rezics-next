# Searching related works with an exact first page

For REZICS, keep the existing nested credit query as the reference. It already binds the creator name and qualifying role to one outgoing credit statement and ranks the work by its best matching nested credit. Three displayed credit witnesses limit the response. They do not limit the search to three credits. Ordinary title Search uses another query shape. The 72-title benchmark did not exercise the credit predicate. [Query owner](../../../services/kernel/src/search/credit-search-query.ts) · [Discovery contract](../../../services/kernel/src/search/discovery-query.md)

## What the papers change

| Design | Transfer to REZICS | Condition that can invalidate the transfer |
| --- | --- | --- |
| QLever can pass a selective entity relation into the text operator. Its planner also considers joining after text matching. | Estimate a complete set of eligible **work IDs from matching statements** and compare its cost with probing the original text candidates. Retain the statement key while intersecting name, role and direction. Only then deduplicate by work. | A stale inverse list missing a newly eligible work can erase a correct winner. A selective ID list of works is only a candidate filter. The existing scorer must still evaluate the matching nested credit with the same index reader, corpus statistics, analyzer, score and tie order. [Bast and Buchhold, §4](https://ad-publications.informatik.uni-freiburg.de/CIKM_qlever_BB_2017.pdf) |
| Block-Max WAND skips postings blocks using a certified upper bound on possible score in an interval. | A block can be discarded when its best admissible result cannot beat the current Kth **eligible, distinct** work. If scores can tie, either prove the full tie bound or process the tie. If K eligible works have not been found, an arbitrary candidate limit cannot certify exhaustion. | A bound over a different reader or ranking function is insufficient. A relation-dependent boost needs its own bound. Current disclosure and exact continuation still apply. [Ding and Suel, §§2–3](https://research.engineering.nyu.edu/~suel/papers/bmw.pdf) |
| Ranked any-k join enumeration can avoid materializing a join product only to sort it. For fixed free-connex conjunctive queries and supported monotone rankings, the paper gives time to the Kth answer of O(n + K log K) in input size n. | Useful for a fixed relational browse order with compatible tuple weights. Preserve whether the answer is a work, a statement, or a path. | n still includes preprocessing input. Many qualifying paths can yield one work. The theorem gives no automatic bound for our nested text scorer, projection to distinct works, correlated exclusions or arbitrary graph queries. [Tziavelis, Gatterbauer and Riedewald](https://arxiv.org/abs/2205.05649) |
| F-IVM maintains shared factors and propagates changes through dependent views. | Keep canonical creator/name inputs addressable separately from credit edges. Price edits as well as reads before duplicating name text into more work-level projections. | An eager per-work copy of a shared name can require a write to every incident work. Adding a side index while retaining the existing nested scorer adds maintenance and does not remove the nested publication obligation. [Kara et al., §§4–5](https://pmc.ncbi.nlm.nih.gov/articles/PMC11637014/) |

There is also a precise limit to promising constant cost. For fixed positive q-hierarchical conjunctive queries, linear preprocessing can support constant single-tuple update and constant delay between enumerated answers; the order is unspecified. Under the online matrix–vector multiplication conjecture, some fixed query shapes cannot support both constant updates and constant query time. For an illustrative exclusion, suppress a single work when any of its creators belongs to a blocked organisation. The work qualifies exactly when the join of its creator edges, organisation membership and the blocked set is empty. Complementing this one-work answer decides the canonical hard Boolean join on unrestricted relations. This is a reduction about arbitrary inputs. It says nothing adverse about the feasibility of 150/s on our particular finite population. [Berkholz, Keppeler and Schweikardt, Theorems 3.2 and 3.4](https://arxiv.org/pdf/1702.06370)

## What the public input actually contains

We joined the pinned 3,000 ordinary Bangumi works to the public provider credit file. Of 2,232,175 provider rows, 160,569 distinct work/person-or-organisation/role triples belonged to this roster. For the highest-degree credited party and its most widespread credited role, 83 works contained both the party and the role somewhere, but only **73** contained that party in that role. In work 443, party 128 has role 63 and party 372 has role 42. A flattened test for party 128 and role 42 admits this work incorrectly. These are public provider facts before release conversion or viewer checks. [Input hashes, counts and false witness](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/relation-search-papers/public-credits.json)

On the same roster, 29 public titles contained the literal ガンダム. One actually matching party/role pair occurred in one work across the roster; a different matching pair occurred in 94. For those two examples, testing membership from the shorter list costs 1 or 29 probes once both inputs are available. The forward and reverse implementations returned the same IDs. The counts exclude producing postings, name resolution, duplicate suppression and current validation. This stripped-down example compares physical access directions using a literal title predicate. It supplies no OpenSearch ranking, endpoint latency or throughput measurement. [Reproducer](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/relation-search-papers/credit-selectivity.py)

## Decision on this release

Keep the ordinary nested scorer. For a future workload dominated by selective credited queries, compare one complete edge-derived candidate filter with the stock query. Price the full input and maintenance; a rough comparison of range length alone is inadequate. Preserve all matching name aliases/analysis, same-statement qualifiers, applicable kinds, work deduplication, live withdrawals, newly eligible predecessors, deterministic ties and cursors. On incomplete or stale evidence use the exact stock path or the contractual readiness outcome. A current positive check on returned IDs cannot repair a missing winner. Do not use negative evidence from a partially built list. Charge edits to a popular creator and replays to normal publication.

For ordinary titles, another identity batching rewrite has no demonstrated route-sized payoff. One traced eleven-hit opening already used one eleven-key mapping statement. Even removing all 70 corroborated mapping calls entirely saves at most 1.129 historical client-ms per title on that 72-title trace. In a different, registered A cell, the whole mapping statement across all observed calls consumed 23.708 executor seconds through drain. At an 18 CPU-ms/Search allocation, even granting free OpenSearch and free single-backend execution of every such mapping call leaves **13.661 CPU-ms per nominal offered Search** to save elsewhere at fixed prices. This counterfactual does not price protocol, planning, new admissions or future code. The separate signed application profile identified 146 of 496 samples under PostgreSQL send/receive stacks, with no statement attribution to public cards. No candidate here has a measured gain in full correct single-A mixed throughput. [Original keyed calls](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/page-keyed-work/README.md) · [Same-cell cost arithmetic](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/relation-search-papers/ordinary-cost.json) · [Signed CPU samples](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/signed-one-hit/server-attribution/family-union.json)

## Frequent reader journeys

A reader can discover a work through a catalogue or a tag, open its edition and return to a community discussion. The surface determines the promised answer. A following feed, a chronological Realm preview, an editorial selection and a relevance-ranked text query can all show works or discussions while promising different orders. Preserve each surface's identity, current visibility, freshness and cursor. The common architecture allows distinct execution plans inside the same public entry point. Introduce a separate public contract when the requested answer, supported filters, order or continuation changes. [Public product scope](../../scope.md) · [Search owner](../../goals/search.md)

For a published ordered list, seek the next keys within its scope and hydrate only the candidates needed by its established eligibility rules. A filter plan needs a complete eligible candidate source and the promised order. A rare filter on a high-volume tag may still exhaust many candidates. Charge fallback, preparation and retries to the original reader action. When expensive and ordinary queries compete, bound expensive admissions before their shared database or engine resource. Size that limit with measured demand, reserve capacity for ordinary reads and publication, and check that expensive work still progresses. The split earns its place when the same common journeys stay timely during that interference.

Use an active reader as the reporting unit for the maintainer's 90% experience objective. A proposed working criterion is that at least nine readers in ten see a correct, usable page within the journey's time budget on at least nine of their ten actions, measured as a fraction across all actions per reader. Count from the original navigation through retries to usable content, including a verified empty page. Missing completions stay in the denominator. Report device/network, first-use, repeat-use and journey distributions alongside the aggregate. An anonymous session without stable user attribution supports a session-level result only. In a constructed sample, 91 of 100 actions succeed on time while only one of ten readers qualifies. Set or revise each time budget using user-visible measurements. [SRE guidance on user journeys](https://sre.google/workbook/implementing-slos/) · [Working criterion and offline grader](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/common-journeys/README.md)

Published commits `7a96a849c949` and `f14feb30e23a` contain the two changes compared with `2e63c31ac42d`. The Board page and Realm preview need only the thread ID and timestamp in the existing order index to select keys. The projection reader that consumes source watermarks keeps its wider read. In 20 paired warm PostgreSQL component reads over 4,096 interleaved rows, the ordered keys matched. Fetching 21 on all-visible pages took 3 shared buffer hits against the original 23. Updating the rows forced 120 heap visibility checks on a 200-key lookup. The tagged-work page also recovers a retired rating cursor through its existing restart link. It now sends one request on that event; previously it sent two and discarded the fresh page. Healthy visits have the same request count. These two component results support the physical changes. The outstanding experience test pairs identical ordinary navigations alone and amid complex searches, with rendering, failures, cold reads, ordinary writes and publication included. [Board receipts](../../../.temp/handoffs/serving-acceptance-2026-11-30/realm-chronological/README.md) · [Tagged-work receipts](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/public-tag-continuation/README.md)

### Exact positive tag with text and word count

A person filtering for a tag, a keyword and a word count has asked for relevance among matching works. The ordinary Web Search request can submit all three operands. The Concept page submits an empty text query. The ordinary Book release entry excludes advanced facets. Measure the scoped feature under its actual admission and keep the ordinary title benchmark separate. A missing released word count cannot be filled from character count, pages or an edition. [Web Search](../../../apps/web/src/search/search-request.ts) · [Concept page](../../../apps/web/src/features/catalogue/concept-works/index.ts) · [Search admission](../../../services/kernel/src/search/http/routes.ts) · [Measured text](../../../services/kernel/src/semantic/measured-text-contract.md)

For a positive Concept the engine tests for the property. Word count compiles to a nested property, unit and numeric range. The ordinary Semantic and canonical Identity writers mark every applicable released relationship property as possibly incomplete, including the Book tag. Before the Book keyword check, the exact property/value test with this property-overflow alternative removed zero candidates through the tag. [Filter compiler](../../../services/kernel/src/search/filter.ts) · [Identity publication](../../../services/kernel/src/search/identity-search-writer-document.ts)

The ordinary writer can mark a Book's exact keyword values complete when its ready selection has a full raw window and every selected keyword is disclosed and indexed. It leaves the certificate absent when either input limit is reached. A hidden candidate, undisclosed qualifier, unavailable target, or unresolved source tuple also leaves the certificate absent. The marker shares the existing keyword mapping and the document's external version. [Raw source selection](../../../services/kernel/src/semantic/search-selected-batch.sql) · [Ordinary relation publication](../../../services/kernel/src/semantic/search-relations.ts)

A guarded Book rank uses the certificate only for a single positive exact tag with a current visible singleton identity. Fresh and retained guarded windows observe that singleton at opening and recheck its exact basis in FINAL. A tag merge can change which Books match even when their physical copies stay unchanged. A fresh request with an ambiguous identity uses the ordinary wider Search path. A retained guarded window restarts if that identity no longer qualifies. An older or canonical Identity copy lacks the certificate and stays eligible for native disclosure through the existing overflow alternative. Stock retained PIT requests, scoped Concept membership, qualified and negated filters, and rank-copy change classification keep their original candidate rules. A native PostgreSQL and OpenSearch comparison kept 3 of 5 stock candidates, including a legacy copy and a Book whose tag was hidden when its copy was written. The ranked scores and continuation order agreed for the retained candidates. Restoring the tag without rewriting that Book's copy produced the same two current matches in both paths. The generic pre-score bound only counts positive text postings. The original Book-specific bound counted the union of the exact keyword and blanket overflow postings. In an isolated Lucene control using the installed receiver classes, 33 Books shared a title and 1 matched the requested keyword. The added filter reduced the candidate count from 33 to 1, while the two guard checks still refused the 32-candidate window. [Receiver bounds](../../../services/kernel/db/search/opensearch/book-rank-receiver/src/RankGuardBuilder.java) · [Book tag posting bound](../../../services/kernel/db/search/opensearch/book-rank-receiver/src/BookTagPostingBound.java) · [Guarded Book reader](../../../services/kernel/src/search/book-rank-window-reader.ts) · [Candidate comparison](../../../services/kernel/test/search/book-keyword-pruning.test.ts)

A bounded receiver probe counted the required union of the same exact keyword and Books without a completeness marker. It admitted the 33-title case when 1 Book matched, counted both the legacy and withheld copies, and refused a different exact term, an optional completeness condition, and an extra alternative. The three raw postings streams admitted one match at a combined count of 256 and refused the same match at 257. The marker's document frequency covers the entire physical reader. With 33 title postings and 1 exact posting, this proof has room for at most 222 certified copies anywhere in the index. The probe therefore leaves the production guard on its existing bound. The word-count guard already starts with at most 256 title postings and proves enough exclusions on those documents. It charges at most 512 checks across parent visits, child blocks and numeric values, with at most 24 documents per child block. A title-directed keyword proof can use the same distinction between the size of the title stream and the cost of proving an exclusion for each title. [Installed-class comparison](../../../.temp/neon-performance-audit/tag-pruning-native/java/required-marker-controls.txt) · [Title preflight](../../../services/kernel/db/search/opensearch/book-rank-receiver/src/BookTagPostingBound.java#L33) · [Word-count proof budget](../../../services/kernel/db/search/opensearch/book-rank-receiver/src/BookWordCountBound.java#L114)

A small source-data comparison illustrates the possible spread. In the pinned 3,000 public Bangumi records, 29 titles contain the literal ガンダム in the original or Chinese title. All 29 carry a provider tag. All 29 carry 高达, 14 carry 科幻, and two carry 漫画. Those are deduplicated provider tag names per work, before Definitions, ranking, current eligibility or any word-count selection. On this example, membership in the first tag cannot save a single candidate. For a real page measure the number of wrong-tag candidates with complete coverage, the downstream work their removal actually avoids, and the extra publication work after edits. The acceptance compares the first and subsequent pages on the same data, including a newly eligible predecessor. [Pinned provider input and short reproduction](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/relation-search-papers/tag-coverage.py)

### Stock Book keyword admission

An eligible stock PIT search now uses the same completeness predicate after a bounded
singleton identity observation. The immutable raw window holds that observation's basis.
Ordinary continuations and detached rank borrowers compare it with the current identity
before using the window. FINAL checks it alongside current authority, Source and coverage.
A fresh request with an ambiguous or unavailable singleton uses the wider predicate.
The exact sparse-query and cohort measurements are recorded with the native receipts.
[Stock serving evidence](neon-qualification.md#sparse-keyword-candidates-on-the-ordinary-book-path)

### Title-directed Book keyword admission

The rank receiver recognizes the required exact-keyword or missing-completeness-marker filter when its literal agrees with the existing keyword clause. It visits at most 256 title postings. The word-count and keyword proofs share 512 checks for parent visits and values, and the existing word-count proof gets the first opportunity. The keyword proof reads only the installed keyword fields' sorted-set values for those titles. A missing marker, either missing value set, incompatible physical field data, or exhausted allowance supplies no exclusion. [Receiver proof](../../../services/kernel/db/search/opensearch/book-rank-receiver/src/BookKeywordTitleBound.java) · [Shared budget and filter shape](../../../services/kernel/db/search/opensearch/book-rank-receiver/src/BookTagPostingBound.java)

A signed receiver comparison used 33 Books with the same title and 300 other certified Books in the same physical index. The exact pinned stock image refused the single-match window before scoring. The candidate image admitted that window at a limit of one, including with the same unselective word-count predicate. It matched the ordinary engine's scores and order with several matching Books, kept the legacy and withheld copies eligible, and verified the exact signed request identity. The native controls also refused missing marker values, mismatched field options, missing per-document statements, a changed tag, an optional clause, a 257-title stream, and ordinal exhaustion. The original selective word-count proof passed on both images. [Signed physical fixture](../../../services/kernel/db/search/opensearch/book-rank-receiver/test/title-directed-keyword-native.ts) · [Stock and candidate receipts](../../../.temp/neon-performance-audit/tag-pruning-native/title-directed/)

The signed rank receiver now fetches the identity, route, Source position and security revision needed
by each ranked hit. It selects this projection on the receiver after admitting the original signed query.
The client authenticates the returned bytes and checks the projected row before it reads current owner
evidence. The scoring, reader and FINAL checks continue to bind the original ranked population.
The separate writer verification endpoint still obtains complete original documents.

On paired private OpenSearch 3.10.1 images, eight wide Books produced the same ranked identities, scores,
tuples, highlights and evidence. The signed response fell from 58,368 to 6,440 bytes. The full-source
receiver refused a valid 32-hit rank at its 128 KiB response bound. The projected receiver returned all
32 signed hits in 25,239 bytes and matched the independent native ranking and evidence under that
same ceiling. The signed pre-score controls also passed on the projected receiver.
[Signed rank receiver](../../../services/kernel/db/search/opensearch/book-rank-receiver/src/BookRankReceiver.java) ·
[Matched signed responses](../../../.temp/neon-performance-audit/side-effects-wave-12/signed-rank-projection) ·
[Receiver controls](../../../.temp/neon-performance-audit/side-effects-wave-12/signed-rank-projection/native-guard.log)

### First request for a Book with a tag, title and minimum word count

The guest web flow selects mixed Discovery for a tag or quantity range. The candidate batches the current Book labels, descriptions and word counts for the engine's candidate IDs. The relation owner still resolves tag membership. The native scorer supplies the order and tie keys. The request retains its independent closing check. Sixteen component cases passed across query disclosure and preparation repair. [Web route selection](../../../apps/web/src/search/search-request.ts) · [Book candidate reader](../../../services/kernel/src/semantic/search-candidate-page.ts) · [Filter contract](../../../services/kernel/src/search/book-filter-predicate.ts)

The C receipt records two tagged Books with the same Chinese title and word counts of 100,000 and 100,001, plus four decoys. After 30.141 s the Discovery alias exposed zero of the six normally created Books. The old generation had retired and the replacement was populating. The sample inspected five completed, uncertified owners on partition 0. The fixture also received HTTP 503 `index_not_ready` in 52.087 ms. Source inspection found that its HTTP composition installed only Subject search. The mixed route returns that response before it opens the reader when the Discovery handler is absent. The physical observation still establishes that this alias did not expose the fixtures at that point. Product HTTP readiness, first-page latency and continuation order remain unmeasured. The revised fixture uses the ordinary server and records the Book view selected by HTTP together with the generation on which FINAL succeeded. [Original C response](../../../.temp/handoffs/common-book-filter-2026-12-02/first-compound-query.log#L123) · [Mixed HTTP route](../../../services/kernel/src/search/http/routes.ts#L437) · [Revised six-Book fixture](../../../services/kernel/test/search/book-word-filter-http.test.ts)

A new compound generation allocates one frontier per participating owner and home. Here five owners and 4,096 homes give **20,480 frontiers**. That work belongs to generation construction. A later, independent condition is whether the Book filter's serving plan covers that physical generation and the current release. In a separate published A run, all 72 Books were visible through ordinary Subject and all five owners had certified all 4,096 homes. Six signed Discovery probes still returned a preparation refusal. The two runs cannot price either gate in isolation. [Generation allocator](../../../services/kernel/src/search/generations.ts) · [Plan registration](../../../services/kernel/src/search/discovery-candidate-coverage.ts) · [Published A probes](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/fresh-rated-next/published-ready/physical-published-5a924e1f43e9/graded.json)

The next architectural boundary is a published Book catalogue that can already serve this query family when the guest arrives. A cutover needs a complete set of eligible works, a compatible physical score view and a ready plan on that same generation. Keeping the previous serving generation is sound only while it still covers changes, including removals and newly eligible predecessors. A page of individually valid hits cannot establish completeness. On a cold start without a complete generation, retain the typed unavailable result. The smallest public discriminator uses the same six inputs, both page sizes and both tied IDs. Time the first action through the complete response, record every refusal, and follow the real cursor. One correct subsecond page would establish that example. Qualifying 150 correct searches/s requires a separately matched offered workload. [Fixture outcome and acceptance](../../../.temp/handoffs/common-book-filter-2026-12-02/result.md) · [Current source and disclosure](../../../services/kernel/src/search/discovery-current.ts)

The preparation scheduler had a separate, reproducible source of delay. It set one 30-second retry time for a physical allocation before entering a Home-first loop. When Home failed or used the deadline, the Book family inherited the interval even if its own enrollment had never started. Under repeated Home failures the waiting time for Book had no finite upper bound. The retained runner tracks attempts by generation, physical UUID, incarnation, active state and query family. It tries due families in order of their previous retry time. Only a family actually entered receives a new retry time. With one stable allocation and at least one opportunity per maintenance turn, the first Book attempt comes within two productive turns. Two stable allocations with two families need at most four productive turns. A restart, a change of physical allocation or an unavailable producer changes these conditions. The tiny schedule costs no database reads. A newly admitted Book attempt pays its normal source and publication work.

In the in-process supervisor fixture, the old runner skipped Book after an interrupted Home attempt. The corrected runner tried Book on the next turn. With a simulated exhausted deadline and a later turn more than 30 seconds overdue, it still tried Book before Home. Five cases and 28 assertions passed. The fixture supplies test owners and rejects attempts to execute native SQL. It establishes scheduling order only. The earlier C response does not identify how long this condition delayed a live query. [Runner](../../../services/kernel/src/search/runner.ts) · [Focused cases](../../../services/kernel/test/search/discovery-runner-control-intent.test.ts) · [Before](../../../.temp/handoffs/performance-consolidation-2026-12-02/preparation-schedule-before.log) · [After](../../../.temp/handoffs/performance-consolidation-2026-12-02/preparation-schedule-after.log)

## Which reader journeys already use a narrower backend?

A reader entering a title and choosing Book in the public catalogue already takes the ordinary Subject route. The form submits to the shared Search page. The client there sends the exact released bibliographic type, literal or parsed text, languages, descriptions, a limit of 20 and the current cursor when present. Adding a statement, facet or numeric range selects the general query with those conditions. Pointing the shared page at the catalogue a second time would save zero requests on the existing unrefined workflow. An optimization must reduce work inside the selected reader or its presentation. Measure the actual described result, including a valid destination and match explanation, and account for empty and subsequent pages separately. [Web request selection](../../../apps/web/src/search/search-request.ts#L32) · [Actual dispatch](../../../apps/web/src/search/search-application.ts#L214) · [Kernel family boundary](../../../services/kernel/src/search/request.ts#L19)

Both HTTP paths enter the same normal admission class. A quick Book request can consequently queue behind general work. A complete navigation first reads the active Definitions release. A general results page can then issue one additional sequential facets request for up to eight applicable properties. The unrefined Book request skips that facet round trip. For a page that does request facets, a restart or reader refusal can invalidate the returned hits and the navigation checkpoint. Publishing a ready page before that response would change the visible contract. Compare correct Book navigations in isolation and amid general queries at fixed total offered rates, with foreground queue time, service time and unsuccessful visits counted separately. A one-call backend comparison prices only the Search request. [Book admission](../../../services/kernel/src/search/composed-book-reads.ts#L255) · [General admission](../../../services/kernel/src/search/http/routes.ts#L418) · [Web facet selection](../../../apps/web/src/search/search-application.ts#L249)

A Realm's adopted-publication shelf uses an ordered index on route, Realm, publication time and Subject ID for adopted heads. A cursor seeks directly to the next range in that same order. Its 12-item preview has a bounded source selection and may show fewer visible summaries. Visibility checks and summary reads remain part of the HTTP cost. A Realm discussion feed and a relevance-ranked text search promise different results. Bronson et al. used a comparable physical principle in TAO for timestamp-ordered associations under a known source and relationship type. Their Figure 8 reports 1.1 ms median on cache hits for an association range and 5.4 ms on misses. These numbers price one association operation on their system. REZICS must separately time the full shelf and its current presentation. [Realm shelf reader](../../../services/kernel/src/community/realm-home-publications.ts#L62) · [Keyset query](../../../services/kernel/src/community/publication-page.sql) · [Bronson et al., §§3.4 and 8](https://www.usenix.org/system/files/conference/atc13/atc13-bronson.pdf)

### Physical activation and Book readiness

The ordinary supervisor selects up to 128 population frontiers per advance. With five owners and 4,096 homes,
its cold generation needs at least 160 nonempty selections in population and 160 in reconciliation just to
visit the initial inventory. Extra source pages, changed cuts, replay, producer waits and alias settlement add work.
The runner can schedule immediate follow-up turns while progress is possible, so this count gives no elapsed-time
bound. The C receipt took one
sample on partition 0 and gives no retirement reason for generation 1. [Allocation and maintenance](../../../services/kernel/src/search/generations.ts) ·
[Supervisor cadence](../../../services/kernel/src/search/runner.ts)

The current replacement protocol can publish the read alias using physical writer custody without a serving
receipt. When it can bind a receipt, it currently resolves the Home registration. The cold path has no previous
alias and does not enter that replacement reservation. A database-free control granted only the writer lock and
reported no pending physical work. With an unbound release head, the native application check accepted
before-alias after those two calls. This demonstrates the branch in the protocol. The C receipt does not identify
whether it took that branch. [Replacement protocol](../../../services/kernel/src/search/discovery-replacement.ts) ·
[Activation and recovery](../../../services/kernel/src/search/generations.ts) ·
[Read-only Home registration resolver](../../../services/kernel/src/search/public-runtime.ts)

Book enrollment also inherited a cross-kind Home restriction while the candidate was building. The registry
resolver returns producers only for the kinds in that candidate's allocation. The inherited check refused Book
enrollment when a configured Review producer had been left out of that allocation. The corrected runtime allows
Book enrollment to start on that reduced copy after verifying every bound owner, capability and physical target.
It still refuses if Review belongs to that copy and is preparing, if the allocation capability names another
physical copy, or if Home preparation requires the complete owner set. An in-process runtime control failed on
the previous branch and passes with the correction. It uses the production admission and a test enrollment
factory. C's recorded allocation included Review. The cause of that original cold refusal remains open.
[Enrollment boundary](../../../services/kernel/src/search/public-runtime.ts) ·
[Runtime controls](../../../services/kernel/test/search/subject-runtime-retained-lifetime.test.ts)

Using the bundled release and the production capture and Source dependency compilers, an alternate title, tag,
word-count bound, boost and page width derived the same Book dependency keys as the background Book plan.
Book requires keywords, word count, relevance, and descriptions that the Home plan lacks. The Home plan
requires name order and the name-sort field that this Book plan lacks. Each needs an independent proof, or
a proof that covers both dependency sets and both domains. The identity-only terminal plan made zero engine
requests for the compound form because its two statement properties require separate owner evidence.
[Family selectors](../../../services/kernel/src/search/discovery-candidate-coverage.ts) ·
[Native dependency derivation](../../../services/kernel/src/search/source-binding-adapter.ts) ·
[Dependency regression case](../../../services/kernel/test/search/discovery-registry.test.ts) ·
[Terminal guard](../../../services/kernel/src/search/terminal-discovery-window.ts)

The six-Book fixture now polls the physical copy named by the independent Book pointer. It records generation
identity and visibility before sending the first guest request to the ordinary HTTP server. After a failure it
records owner-wide certification, the six Books' home checkpoints and generation-bound Book coverage. On success
it requires the HTTP reader to select and finish on that exact Book view and compares full hits across pages
while the engine has moved its shared alias and the worker is still waiting for the reply. It then checks
explicit cursor restart at Book cutover, readable Detail, normal Create-to-Search visibility, a newly eligible
predecessor and withdrawal with delayed indexing. The fixture measures cold preparation separately using the
longer native observation window. It still checks the same first-response latency ceiling after the journey's
other assertions. After a signed Create appears through ordinary Search, replaying its idempotency key must
return the same body, location and revision tag. The already enrolled editor and acceptor can renew credentials
during the long fixture waits.
[The Book condition editor](../../../apps/web/src/search/search-request.ts) can wrap these three predicates in
another conjunction. Search routing and Semantic Source now recognize the same three positive leaves through
conjunctions. Compilation, validation and cursor binding retain the submitted tree. The ordinary fixture sends
its separately paginated query in the editor's shape and checks the stored native capture on the same Book view.
[HTTP fixture](../../../services/kernel/test/search/book-word-filter-http.test.ts) ·
[Original C receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/first-compound-query.log#L123)

The Book type selector and the condition editor can express the same three predicates with different card fields.
On the bundled release, a selected Book type requests author, genre and publication date. A Book type entered
inside the editor requests publication, birth and start dates. The cursor binds these requested properties.
The HTTP fixture now uses each form's own request, recovery actions and complete reference page for pagination.
An in-memory comparison of the actual Web composer and the fixture's outbound JSON matched both requests.
This comparison establishes request parity. Native ordering, card contents and elapsed time still need HTTP evidence.
[Web composer](../../../apps/web/src/search/search-application.ts) · [Request comparison](../../../.temp/handoffs/performance-consolidation-2026-12-02/web-book-request.json)

Time a browser navigation through release of the results page. When both refinement types were applicable in the
same source check, the Web application awaited one further request for eight facet groups with ten values each.
A simulated facet `503 index_not_ready` preserved the successful anonymous Search result. A simulated
`409 search_restart_required` invalidated the page. Record the Search reply, facet reply and page release separately
when pricing this journey. The source check supplies their order only.
[Facet recovery](../../../apps/web/src/search/search-recovery.ts) · [Web request evidence](../../../.temp/handoffs/performance-consolidation-2026-12-02/web-book-request.json)

The local PostgreSQL 19 and OpenSearch 3.10.1 correctness run reached the actual HTTP handler. After 30.2 s the
second allocation still had no Book view. It had completed 128 of 20,480 owner/home frontiers with zero certified
and one of six Books on its physical copy. All six Book homes already showed replay at head: the generation starts
its replay checkpoint at the allocation's source cut, and population owns the data before that cut. The guest
request returned `index_not_ready` in population bootstrap, before ranking. The tracked wall-time assertion
was omitted only in the disposable correctness copy. The engine created G2 before deleting G1.
[HTTP receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-http-correctness.log#L73)

The traced repeat identified the replacement trigger. The ordinary worker allocated G1 with four owners before
Community's authored Space tuple producer had published its native witness. Discovery emitted
`retire-capability` once Space became ready. It then allocated G2 with five owners and restarted cold population.
At 30 s, G2 had completed 2,176 of its 20,480 owner/home frontiers, with zero certified and no fixture Book visible.
The independently observed retirement and replay inputs identify a cold lifecycle problem before ranking. A
new deployment can establish the native producer before choosing its initial allocation. A compatible retained
Book view can serve across a later rebuild while its existing source and disclosure fences still hold.
[Worker trace](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-http-cold-transition.log#L74)
· [Allocation witnesses](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-http-generation-timeline.jsonl)

The startup path now registers the native authored Space producer before Search services start. An existing or
concurrently registered foreign producer keeps its authority. Discovery now selects empty proof work by home,
using at most 100 distinct homes per native proof cohort and the existing 128-row cap for ordinary fallback
work. The native 64-home check exercised the larger proof, fresh owner cuts and deferred Review work.

The ordinary HTTP follow-up allocated G1 with all five owners and retained it throughout the observation.
All six Books were physically visible. The first request still refused at population bootstrap after the fixture
had observed 4,495 complete owner/home frontiers and zero certified. An operational readiness barrier must
observe the physical identity and named Book proof before sending visitor traffic to a fresh installation.
The retained Book pointer is the corresponding boundary for deployments that already have a complete view.
[Candidate HTTP receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-http-cold-root-candidate.log#L74)
· [First allocation](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-http-cold-root-candidate-timeline.jsonl)
· [Native cohort check](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/cold-home-cohort/discovery-finalization-native.log#L50)

For a fresh or restored installation, start the ordinary worker, then run
`bun run --cwd services/kernel search book-ready` with its PostgreSQL, OpenSearch and Search prefix configuration.
Run it as a one-shot admission check. Exit zero reports the selected generation and release after observing the
published Book receiver, physical identity and all searchable shard checkpoints. A `waiting` result exits one.
Once it succeeds, check a known public Book through ordinary filtered Search,
including continuation and Detail, before sending Book traffic. Each visitor request still owns its current
authority check. Kernel health remains independent of Book admission.

When an explicit restore reports `current-proof`, run the same command with `--recover`.
It can renew the selected original's receipt under the existing publication locks. If the physical checkpoint
changed and the original preparation remains replayable, the command retains that exact repair for the ordinary
worker and reports `repair-queued`. Repeat the recovery check after that work settles. An unavailable observation
keeps admission waiting. Routine worker polling keeps its published-view fast path.

A correctness run with a longer cold window reached 4,096 certified homes for all five owners. The final
generation check still reopened frontiers as canonical recovery moved the shared home heads. Its indexed work
inventory counted 4,094 pending homes while the writable canonical view already excluded untouched installation
seeds. The worker repeatedly committed identical continuation coordinates after finding pages with no eligible
deliveries. The indexed pending flags now use the writable view's eligibility rule. The PostgreSQL control
checks both recovery modes on a fresh installation and preserves an older seed announcement, a real later
generation, and a non-seed home born at generation one.
[Live continuation evidence](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/canonical-continuation-churn.log)
· [PostgreSQL control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/canonical-installation-seeds-native.log)

The follow-up activated Discovery with all five owners certified and all six Books visible in the physical index.
The named Book view was still absent after Source and receiver acknowledged every home. Its publication query
compared two independent tagged encodings as text. Semantic stored the consumer's scalar values under `value`;
Search stored them under `scalar`. The query now compares the complete decoded consumer at this boundary and
continues to bind the exact Search registration, receiver receipt and physical allocation. A PostgreSQL control
accepted the two encodings of the same consumer and rejected changed incarnation, definition and missing catalogue.
The ordinary Book journey still needs a post-change test.
[Ordinary HTTP receipt](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-http-after-seed-recovery.log#L77)
· [Consumer identity control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-native-consumer-identity-control.log)

If a valid candidate's searchable shard checkpoint changes before Book cutover, publication waits on the
original receiver and keeps any serving predecessor. After the publication transaction releases its locks,
the preparation scheduler retains the exact replayable job returned by the checkpoint check. Native repair
reopens that bootstrap and execution. The next publication attempt still checks the current release, physical
copy and receiver evidence before selecting the view. An unavailable shard observation leaves publication waiting.
Recovery across this boundary still needs native verification.

Settling the exact background Book capture now persists a publication step on its existing Work revision.
The delivery can try publication in the same turn, and a temporary refusal leaves a delayed successor through
the ordinary supervisor interval. If publication asks for the same original checkpoint repair again, the step
returns the existing Work record to that repair. A different original job is retained under its own key first.
The native publication checks remain the authority for selecting the view. This handoff has source review and a
regression case. Its real cold start and replacement outcomes remain unmeasured.

The maintenance turn now gives due Home and Book preparation a place in the same serial order as current Review
receiving. A receiver that fails quickly still reports its failure after the turn offers the other eligible work.
If it uses the entire turn, previously untried work takes priority next time. Preparation keeps its existing
30-second attempt interval per physical allocation and family. The bounded runner controls reproduced zero Book
attempts under repeated Review failure and deadline exhaustion, then observed Book preparation on the same live
allocation after the change. Native Book publication still requires its receiver and exact physical proof.
[Runner controls](../../../services/kernel/test/search/discovery-runner-control-intent.test.ts)

An isolated Discovery read reproduced a separate refusal after candidate selection. The engine can nominate a
Book on its relation overflow marker even when its title and word count match and the requested tag is absent.
The ranked Book traversal now consumes that raw ordinal if the current owner proves the predicate false.
Unproved results, changing source anchors and a withdrawn selected hit still refuse disclosure. The native page
must still close the original coverage and order before returning. A complete native HTTP traversal requires
the cold allocation to become ready first.
[Before](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-stable-wrong-tag-probe.log) ·
[After](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/book-checked-nonmatch-probe.log)

The next product decision and its acceptance controls are in the
[common-family publication design](serving-design-derivation.md#common-family-publication).

### What did the same reader get on A?

On 2026-12-01, installed control `c07798e9ff92` with observation-only child `0e16ab9e71bd` completed single-A run `mx4rpa0h-462a6be9`. The normal publisher ran before Create. The same signed reader searched for one newly created Book by its unique title, in the same languages, with a limit of 20. The ordinary request used the actual Web Book parameters including descriptions. General Discovery searched its usual cross-kind scope. Both returned the one known Book in position one with current title evidence and no continuation. The Book response carried a usable destination and an empty descriptions object. Its response was 2,194 bytes, compared with 4,695 for Discovery. The physical generations were checked around the balanced blocks. This singleton exercises neither competition between ranked hits nor an existing cover, substantial descriptions or pagination. [Complete managed receipt](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/standalone/control.graded.json)

| Request order | Ordinary Book HTTP ms | General Discovery HTTP ms | Completed foreground SQL per Book / Discovery |
| --- | ---: | ---: | ---: |
| Book, Discovery, Discovery, Book | 91.63 | 225.04 | 109 / 318 |
| Discovery, Book, Book, Discovery | 93.89 | 215.12 | 109 / 318 |

Each entry is a within-block median to receipt of the complete HTTP body. An earlier independent sample of three ordinary reads had a median of 133.45 ms and 109 completed calls each. Search was first observed correct 150.83 s after the Book ACK for ordinary Subject and 235.92 s for general Discovery. Sparse polling bounds the observations. The exact first availability instants remain unknown. Initial and warmed complete anonymous Detail both passed in the same run, taking 426.92 ms and 24.63 ms respectively. This cell offered serial requests and measured neither client rendering time, route CPU nor sustained throughput. [Fixture and acceptance rules](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/standalone/README.md)

The existing Web route avoids 209 foreground submissions for this title and these distinct response contracts, with 121–133 ms less HTTP time in the two blocks. A workload of 150 such lookups per second would still submit 16,350 foreground commands per second if the ordinary count persisted. A workload containing 135 such lookups and 15 of these general queries would submit 19,485 per second. These are conditional demand calculations. The registered target remains 150 correct general ranked responses/s. One Book in an isolated fixture supplies no traffic-share or capacity evidence. A field-preserving improvement inside the narrow path must remove work from the 109 actually submitted, with command class, repeated inputs, returned bytes and held time attributed on that route.

### Does the Book reader pay for a failed plan on this title?

Single-A run `mx4spty3-d6c8046e` on independent stock child `9d4b819302ac` reproduced 109 completed foreground PostgreSQL submissions on each of three warm signed Web Book requests. All returned the correct singleton and its current match evidence on a stable Subject allocation. Each trace contained a successful terminal population opening at command 20, followed by the successful keyed terminal validation at command 109. All three finished on that plan. Discarded work followed by the retained-PIT fallback accounts for zero of those requests. [Managed result and per-request events](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/ordinary-sql-cost/control.graded.json)

| Source-identified command group | Completed per correct request |
| --- | ---: |
| Terminal opening and keyed validation | 2 |
| Canonical identity structural-shard and home-mapping reads | 4 |
| Localized singleton summary | 1 |
| Definitions head and freshness groups | 10, including 9 active release head reads |
| Transaction control | 11 BEGIN and 11 COMMIT |
| Remaining completed commands without a source-specific label | 70 |
| **Total** | **109** |

The three instrumented HTTP body times were 228.15, 188.49 and 178.42 ms. On the 188.49 ms request the union of observed PostgreSQL driver intervals occupied 79.86 ms. The remaining 108.63 ms can include checkout, application, engine and transport time. The 70 unclassified commands occupied 47.38 ms. The single identified localized summary command occupied 1.06 ms. Its interval excludes summary work under any other statement or outside the driver. The independent case and the pricing observer give these times their own cohort. The earlier balanced comparison still supplies the price of the two product routes. [Classification and timing definitions](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/ordinary-sql-cost/README.md)

Keep the successful Book plan for this query. A plan-switch optimization and deleting a single display read have no evidenced route-sized gain here. Nine head reads and eleven transactions warrant locating their distinct owners and observation times. Their frequency does not grant permission to reuse a read across cuts. On the next matched catalogue execution, correlate source call sites for the unclassified commands with pool wait and engine transport on the same request, record interval unions and count failures. Give precedence to a producer that accounts for a material share of the same-request interval across multiple real titles. A one-Book result cannot estimate that share on the 72-title roster.

## What can two grouped candidate reads save on an ordinary Book title?

The installed stock reader saw the same published Book at two independent observations in single-A run `mx4vp20l-23cd2824`. The first successful warm request finished in 214.86 ms. Its 109 completed PostgreSQL submissions included two candidate headers, two term reads, two selected-statement reads and three partition-batch reads. A partition batch can serve other callers. Charging **all nine** submissions to the candidate gives a gross upper bound of **15.47 ms on the direct driver wait these reads could remove**. Even making them free, with all other work held at the same elapsed prices, leaves **199.39 ms**. The 100 ms budget needs a further **99.39 ms** of improvement on this original. This calculation measures a direct effect on one successful warm request. Queueing and downstream work can change under load. [Single-A receipt and physical submission groups](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/ordinary-sql-cost/grouped-pair/stock-warmup-receipt.json)

The same request had 40 observed pool-checkout calls occupying 2.59 ms and eleven calls to the configured OpenSearch origin occupying 49.49 ms through response headers. The union of SQL, checkout and engine-header spans was 162.30 ms. Another 52.56 ms lay outside those spans. Engine response-body transfer and application processing can appear in that remainder. These intervals are wall time. The two unmodified stock replies agreed on the Book, source revision, order, matched title evidence and exhaustion. Their full response digests differed even after removing the top-level observation time. The test stopped before the first candidate request. The native exit was 1 and cleanup settled. This run contributes no candidate latency or throughput.

The candidate in `3078c2bbd798` groups the partition and Subject data, then groups the terms and selected statements within the same reader transaction, for one distinct Subject. Seventeen matched PostgreSQL 18.6 component cases returned the original rows and outcomes. The labeled singleton took 9 then 7 submissions, including transaction control. A visible statement with source checks took 11 then 9. Multi-key inputs retained their original query plan. [Reader](../../../services/kernel/src/semantic/search-candidate-page.ts) · [Component comparisons](../../../.temp/ordinary-candidate-visit/receipt.json)

The history tradeoff matters on this exact query. A separate warm PostgreSQL 18.6 plan comparison held the current answer fixed while varying revision depth and the number of active term heads. The head-seek function reduced buffer accesses from 26 to 8 for one label after 1,024 revisions. With 1,025 current values the same 257-row fallback sentinel cost 14 accesses on the current query and 133 on the function. Adding an ordered head index still required 257 fact seeks and 524 buffer hits when 256 active heads preceded the one remaining visible result. A page limit bounds the number of returned rows. An arbitrary run of heads that yield nothing can still require unbounded work as those heads grow. Keep the current general term reader while that input remains admitted. [Matched plans, physical index size and write cost](../../../.temp/ordinary-candidate-visit/history/README.md)

## What changed on A after the signed type cursors were followed?

Single-A run `mx4wphw1-415b9ff6` compared both readers against one normally published Book on the same process, PostgreSQL database, OpenSearch allocation and signed actor. It alternated two blocks of four requests. After all eight complete-body timings, the fixture followed the independent type cursor from each of eleven original responses, including readiness and warmups. All 44 continuation calls completed. All 37 types, their order, the full public fields and both exhaustion boundaries agreed across the eleven five-page sequences. Each observation had a valid timestamp. Each timed request made two independent singleton source reads. The native case passed and the registered invocation settled. [Qualified responses and timings](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/ordinary-sql-cost/grouped-pair/kind-follow/graded.json) · [Run settlement](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/ordinary-sql-cost/grouped-pair/kind-follow/settled.json)

| Single-Book, serial request | Stock | Grouped |
| --- | ---: | ---: |
| HTTP complete-body median, four requests per arm | 132.62 ms | 122.46 ms |
| Foreground SQL submissions on every request | 109 | 105 |
| HTTP median, first counterbalanced block | 128.00 ms | 124.19 ms |
| HTTP median, second counterbalanced block | 133.98 ms | 122.46 ms |
| Median union of foreground SQL intervals | 60.50 ms | 53.64 ms |

The grouped reader finished sooner in all four adjacent pairs, by 2.57 to 19.85 ms. The difference between the two arm medians was 10.16 ms. Qualification covers this Book and these eight timings. The first correct page was observed 150.39 s after the original Create ACK, after the four earlier readiness probes returned `index_not_ready`. Sampling offsets leave the true publication time between observations. Keep publication age and first-page service time separate. [Two balanced blocks](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/book-title-comparison/ordinary-sql-cost/grouped-pair/kind-follow/blocks.json)

All four grouped requests still exceeded 100 ms. Each made eleven observed engine calls through response headers, including one ranked search. Even deleting the entire through-headers wait for that ranked call alone, keeping the other work at each request's observed price, leaves 101.82 to 121.56 ms. Sixty-one foreground SQL submissions per request remain in the unclassified **other** family, with a median of 27.04 ms summed inside the driver. The clock outside the union of SQL, pool checkout and engine headers spans 31.82 to 37.19 ms on the grouped requests. It includes unobserved body transfer and application work. These are candidate costs to attribute to owners, with no assumption that they can all be removed. The existing pool already serves this path. Its forty checkout calls occupied 1.34 to 1.67 ms per grouped request.

Retain the singleton grouping on the performance branch. The next useful capacity test needs multiple published titles, simultaneous request arrivals, ordinary publishing and a fixed common input across the two arms. Carry the exact output checks forward and tag the 61 foreground statements by their actual source or call site during that comparison. An identical total call count across titles would still need a row/byte bound under history growth. This sequential test supplies no estimate of 150 correct ranked searches per second or of the mixed rate.
