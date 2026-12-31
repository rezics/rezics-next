# Search projection, Subject, label and page read costs

[Kernel Semantic](../README.md)

Use the [shared notation and operation bounds](cost-model.md) when composing these costs.

## Search current relation extraction

- Touches: source-local current selection identities, the exact selected candidate and original revision,
  current acceptance, moderation, disclosure and retraction points; independently anchored original/terminal
  targets and imported tuple fences. The existing position point also checks native owner availability, including
  for empty reads and counts. Native fact/adoption inserts maintain the keyed projection in the same transaction;
  deprecated compact facts remain authoritative without entering current selection. Cold recovery retains its
  consumed fact/adoption key under a source-local lock.
- Bound: a sample examines at most 1000 selected keys and at most 128 per declared outgoing relation property;
  an exact probe examines at most 128 matching selected keys within the shared 1000-key call budget. Rejects
  consume that budget. Cold recovery consumes one historical fact/adoption key per call, with at most 32 selected
  candidates per adoption. Sampling, withheld or unrepresentable qualifiers and exhausted probes remain unknown, never complete
  negative evidence. These extraction bounds do not establish the separate whole-population privacy protocol.
- Growth check: `test/semantic/search-source-facets.test.ts` exercises native degree129, exact off-sample
  positives, deprecated facts and retained finite recovery without modifying an authoritative fact or checkpoint.
  `test/semantic/search-source.test.ts` retains missing/moved-owner refusal, including the empty-ID case. Native default
  worker caller evidence is in `test/search/released-relation-source.test.ts`. Three-scale physical work and
  whole-population retained-cut readiness remain required before a complete projection/query claim.

## Search current nonrelation snapshot

The mounted `subjectSource.read` projects current Global nonrelation statements from `search_selected` through
[search-source-current-statements.sql](../search-source-current-statements.sql). Terms still use `current_term_fact`.
This is not a second selection engine: `search_project_fact` / `search_project_adoption` already maintain the
heads, and `search_rebuild_one` remains the cold-fold owner. Exact row derivation is
[search-source-cost.md](../search-source-cost.md). Decision: unreadied head coverage throws
`CommandUnavailableError('contention')` after one rebuild outside the snapshot; ready-empty stays an empty list.
A ready Subject whose active seek returns the overflow lookahead is the same unavailable signal without rebuild.
Expanded Global heads keep the stored `search_selected` body and adoption rank.

- Touches: the existing `B ≤ 256` id batch, partition position, subject/readiness points, current term heads,
  `search_selected_nonrelation_page` active nonrelation heads with per-Subject `LIMIT S·C+1`, then the existing disclosure,
  lifecycle, fence and release points on those returned heads. One cold fold step, when needed, runs after the
  snapshot and is charged on that visit.
- Bound: physical selected rows are at most `B·(S·C+1)` including one lookahead per Subject (`B ≤ 256`,
  `S ≤ 512` current nonrelation facts and `C ≤ 32` selected candidates per expanded slot). The seek's partial
  index predicate excludes inactive rows and active relations before lookahead. The output is at most `B·S·C`
  statements on success; UTF-8 bytes scale with those statements and the existing per-value validators. Obsolete
  fact/revision count and active relation degree are not terms. Ready overflow is unavailable, not a truncated page.
- Growth check: `test/semantic/growth-search-source-current-visit.test.ts` at 64/512/4096 unrelated Subjects with
  active relation heads on the requested Subject, growing obsolete history on the requested keys, and unrelated
  Subjects; its native plan asserts the dedicated partial index at every scale. `test/semantic/search-source-current-visit.test.ts`
  covers compact and expanded heads, retract, competing candidates, lifecycle, rank, qualifier, late commit, Context,
  disclosure and unreadied coverage. This does not claim a new Search page acceptance.

## Whole-Subject visibility

[Hide and restore](../links.ts) both seek the [all-state membership range](../list-outbound-visibility.sql)
for one holder. Read up to 101 rows and consume up to 100 in (Context, property, filter, statement)
order. Carry the last consumed tuple on the same revision, security revision, release and visibility
event only when a lookahead exists. Even a page with no eligible changes advances. A fixed set of N
addresses including absences costs P = max(1, ceil(N/100)) range starts and N + P − 1 returned rows per
complete pass. Separate membership changes own additions behind the cursor.

Hide sends the stored target and the unfiltered cast member's Character inverse withdrawals before the
forward withdrawal. A retry before that final commit still has the original addresses. Every strictly
older membership, including an absence, advances its negative clock. This fences a delayed restore
that read the old absence before another worker passed its checkpoint. Charge up to 100 forward and
200 inverse proposals per page, split by receiving home in batches of at most 100 plus redirect work.
A batch exceeding 64 distinct History accounts splits before claiming delivery. Each half keeps its own
delivery key. At most seven divisions along any path reduce a 100-key batch to individual keys.
Current or newer negatives incur no writes. No slot or holder-label read is required for hide.

[Restore](../link-visibility.ts) reads the visible holder, original release, current holder keys,
effective Global selections and Context overrides on one public snapshot per page with work.
Charge one batch of up to 100 Global slot addresses, defaults per distinct local Context, and up to
100 local selections including inheritance and acceptance reads. A slot can recur across pages.
Charge its fact reads and qualifier expansion each time. Only admitted statements and filters reach
the receivers. Each admitted unfiltered cast member can also supply its matching Character inverse.
The same limits on proposals apply. Revisit an equal-version positive to finish inverse delivery and
the exact installation check before advancing. [Interrupted cast coverage](../../../test/semantic/directed-cast-person-credits.test.ts)
splits the unfiltered and role copies across a page boundary after a full page of withdrawals.

## Anchored subject read

Global relation previews share one SQL statement across the type's relation properties. Each property seeks
the ordered Global range for the subject and reads up to 13 candidates (12 plus a sentinel).
[Payload hydration](../subject-global-link-previews.sql) uses one point per admitted row on
(route, subject, Context, property, filter, statement), checking presence, relation, order and target in
the same snapshot. [Representative editions](../summaries-representative-editions.sql) use the same
key for at most 12 slot locators per requested holder. The ordered preview range still checks relation
on its live index. Charge any skipped nonrelation entries if a property contains both kinds.
A Context uses up to 12 Global candidates per property for inherited-slot resolution and keeps its own
override-aware page.
Private candidates, current-fact disclosure and the final 12-entry merge use the same transaction snapshot.
Scalar properties share one indexed head query. Each declared slot contributes at most its newest operation;
the same snapshot resolves the compact or expanded facts and applies disclosure.

- Touches: `read-subject.sql` probes one subject, its latest redirect and its latest revision, and reads its non-statement facts through a keyed `current_term_fact` lateral (the current-term view, never historical fact materialization). The primary anonymous Global page skips its property walk when the same snapshot has no compact statement assertion, Global adoption, current Global rejection or present projected relation for this Subject. Expansion alone can mark editorial activity without producing a displayed value. Other Global reads that exclude private statements use the broader statement-or-relation check. Each property reads that slot's compact rows or, once expanded, its current adoption and its selected candidates by key, plus at most 32 current rejections through `acceptance_current_rejected`. It does not read the slot's other candidates or `semantic.acceptance` history. HTTP then fills related labels, eligibility, visibility and redirects with one requested-id batch per partition plus one redirect-target batch per partition when needed. Grow the subject's history through proposals, verdicts and adoptions in Global and in a Context, and one hidden statement; the subject stays fixed. A route key adds one source-fence read for the statements shown. The self summary and related summaries use the shared batched label statement, including the original-language slot, with the costs derived in the [Cost table](../README.md#cost).
- Bound: Rows O(F + 12 × p), where F is at most 512 descriptive facts and p is the number of relation properties on the type (at most 64); each property range reads one extra sentinel row to continue the preview. Blocks are O((F + 13p + related) log N). Semantic statements are O(p + related partitions), plus one visibility probe per candidate id in each Access eligibility phase, grouped by touched partition, and Access decision batches of at most 200 ids. Independent of the number of relations held and of U×t. The display fills add O((i + 1) × (labels + 65)) rows for i ≤ 256 related ids and O(subject, edition and media partitions) statements. Permission remains the existing `subject:read` decision for each disclosed related id.
- Growth check: `test/semantic/growth-relations.test.ts`: `A subject read examines the same rows whatever the number of relations it holds`; `test/semantic/growth-reads.test.ts`: `Anchored subject read stays within its bound as the subject's history grows`.

Anonymous and signed Global Detail recheck the imported support of displayed facts and terms in one final
snapshot after metadata, related reads and any independent Content reads. This includes support without
SourceRecord metadata. A takedown or changed holder proof at that snapshot gives retryable
`503 semantic_not_ready` with `Retry-After: 1`. A fresh authorized read omits withdrawn text and attribution,
including a self-summary label excluded from Detail. A later takedown during response delivery cannot revoke
an already authorized snapshot. Without admitted imports Detail skips the final check.

Signed Global Detail prepares fresh Access checks for H holders (the terminal and contributing originals), then
verifies each permission and identity in one additional repeatable-read transaction. For F distinct Source
tuples including field group, budget H identity queries plus one combined home and fence query for F ≤ 100.
Above 100, budget H identity queries, one home batch and ceil(F/100) fence queries. Access work and three
transaction controls are additional. The check reuses the displayed support without rereading slots, documents
or metadata.

Ordinary anonymous Global Detail hydrates metadata and checks the final holder and Source fence under one
connection lease. Metadata commits before the final snapshot opens, so a withdrawal committed during hydration
is visible there. For one holder and one tuple the four logical reads are Access preparation, holder identity,
home state and exact fence. Ordinary anonymous Books combine the last two in one statement.
The anonymous regression (`mxc6uiiv-9899a3e7`, 61 assertions) holds native SourceRecord
hydration across a committed takedown and preserves byte-identical responses across an unrelated takedown.
Detail uses the exact layer and digest from its holder snapshot, even for a private
Context composition that no write has registered. Reads never publish that digest.
[Mounted withdrawal case](../../../test/semantic/subject-detail-source-withdrawal.test.ts)

## Forward relation page

- Touches: one outbound index range (`limit + 1`, or at most `4 × limit + 1` under a type filter), one counter probe, the selected slot views, and one target-label read per page partition. Each target adds one `fact_pkey` range for the original-language slot (at most 33 fact rows); an expanded slot adds its current Global adoption and at most 32 selected candidates and hidden-candidate probes, all in that same statement. The type-filtered count has its own sample of at most 1,000 projection rows.
- Bound: Rows O(s) (O(s + 1,000) with a type count), blocks O(s log N + partitions), statements O(1 + page partitions), independent of the holder's relation count. Slot views and label fills are bounded by the page: for i ≤ s targets, label work is O(i × (labels + 33 + 32)) rows and O(i × (labels + 65) log N) blocks, with no extra statements per target.
- Growth check: `test/semantic/growth-relations.test.ts`: `A subject read examines the same rows whatever the number of relations it holds`.

## Material-list statements

The catalogue's `wdt:P186` uses the forward relation path above, ordered by
`schema:position`, with one slot per target. Adding this property to a type adds
one 13-row range, one counter probe and at most 12 slot views to its subject
preview, plus bounded target fills. Full material lists use paged relation reads;
each request is bounded by its page limit. Creation checks the 32-selection limit
per target slot (including a declared slot key), while preserving the 512-fact
command budget. Exact quantity and bound checks run before SQL and add no
statements. Document instructions reuse the existing imported or authored field
append, with no additional SQL. The API round trips are covered by
`test/semantic/recipe-structure.test.ts`.

## Key-change re-emission page

- Touches: a name or date change selects its own order kind on both copies. The partial indexes start with route, Subject and kind, then the five cursor fields. Type changes still visit every kind. Each direction takes at most 101 present rows, emits at most 100 addresses and persists the last emitted property, opposite endpoint, statement, filter and Context when another row exists. The holder seeks successive tuples and writes its own source keys and up to 100 inverse copies. The target uses one range and [one statement](../read-outbound-for-target-reemit.sql) for up to 100 exact holder probes on the same database. Each locator carries the holder route. Results keep the first-seen route order. Receiving commands still respect the individual ownership boundaries. A changed forward key updates the [existing membership](links.md#outbound-membership) once.
- Bound: for K matching physical rows including filter expansions, Contexts and suppressions, each direction takes max(1, ceil(K/100)) pages on a fixed cut. A rename with one million position-only copies drops from 10,000 pages to one empty dependency seek and zero mirror writes in that direction. With t full pages drained per second the sustained arrival rate must stay below 100t matching copies per second before retries and receiving costs. This is an index and service-demand model. The homogeneous label fixture below does not establish a mixed-order planner choice.
- Date installation: each publication point and inverse row stores one additional 64-bit clock. A forward row stores both endpoint clocks. Each inverse row also stores the order kind. Only live name and date dependencies enter the two extra indexes. A positive page of 100 pre-reads at most 100 distinct holders on the inverse side or 200 distinct endpoints on the forward side. The [date page](../link-date-points.sql) shares the common proof and sends exceptions through the complete reader described below. Each proposed positive date copy queues one post-commit check of both clocks and both exact addresses. A mismatch can require two fresh endpoint reads, one forward detail probe and three conditional receiving writes. A refresh never schedules another installation check. See [the writer rules](links.md#date-order-and-membership).
- Growth check: `test/semantic/growth-key-reemit.test.ts` — `holder and target key re-emission independently bound each page as degree grows`. At degree 64, 512 and 4096 both edits use the same hot route and separate mirror homes. Each sees 500 unrelated Book origins per degree pointing at one other Person on that route. The first grow loads and charges the shared subjects, revisions, facts, both link projections and counts once. It also loads both two-filter neighborhoods. The second grow drains the holder continuation before staging the target. Each profile keeps its own index, page, continuation, eventual catch-up and full measured growth checks.

For D fixed live forward copies and R distinct name changes drained separately, the projection retains
D rows and performs DR target updates. Each actual withdrawal keeps one negative row until physical
retirement. A Global name row qualifies for three full and five partial index entries, a Context row
adds one override entry, and an absence keeps the three full entries. A rename still changes an indexed
column, creates a new tuple version and can produce transaction-specific custody records. For each
100-copy reverse page, budget one receiving command per distinct matching holder route, up to 100.
A concentrated workload still pays the serialization cost on that home. These are logical counts.
The growth observations below predate the change in physical identity.

Each [numbered endpoint](links.md#editorial-revision-at-an-endpoint) without an assigned transaction
ID saves one latest-history lookup on its existing Subject read. Budget the lookup on every fallback.
Ordinary non-date preparation can save up to 100 per forward page, one per distinct requested target.
The [installed comparison](../link-installed.sql) still probes history for up to 200 endpoints.
Only its subsequent proof of stale endpoints can save another lookup per distinct requested address.
A name refresh saves at most one per nonempty direction page for the changed Subject. Holder repair,
visibility restoration and outbound merge pages can each save one per holder observation.
Direct initial admission and locked mapping writes receive no credit. Statement counts stay unchanged.

For positive date copies, let U be distinct endpoints in one receiving page and E the exceptions. No endpoints means no query. Otherwise one repeatable-read snapshot probes each exact Subject, redirect head, Page clock and last Fact in its Global date slot. Up to U + E latest-history lookups can be avoided across the page and the scalar rereads. A possible native assertion still adds up to two recording revisions and one retained-owner and candidate probe each. The page returns at most U rows. A single public disclosure batch covers at most 200 candidates. At fixed page size these are keyed seeks independent of degree. Every exception pays its share of the initial probe **plus** its original scalar snapshot, slot history, disclosure, owner and fence work as applicable.

Excluding transaction setup, completion and unchanged receiver checks, this costs 1 + E snapshots and one data query, plus one if any compact candidate needs disclosure, plus every exception's scalar queries. With 100 empty slots, 80 visible single native dates and 20 exceptions, 200 snapshots become 21 and the common portion drops from 600 data queries to two. If all U need fallback, the page adds one snapshot and one query. Repeated addresses cost one read per page, including on fallback. These are structural bounds. The mixed case in `test/semantic/relation-page-summaries.test.ts` compares complete results against scalar reads and observes the batch and fallback addresses.

A fixed outbox alone leaves the receiving ledgers nearly empty. The first grow also charges
1,024 independent deliveries through the real Links receiver, the same setup as the inverse
projection check. The two inspections keep first-attempt costs and all deferred trigger work.
The separate unforced preparation plan only diagnoses top-level statements.

The tiny-ledger control examined 5,640 then 19,308 holder rows at degrees 64 and 512.
The current-basis and provenance checks accounted for 4,625 then 18,293 of those rows
through 202 and 200 sequential scans per page. The source range stayed at 101 rows.
On ledgers of 12, 19 and 46 rows, even ordered, correlated exact-key proofs read both
tiny tables. At 1,024 and 4,096 rows the tested shapes each addressed one row per ledger.
Keep the same holds, provenance and source checks at startup. This is a planner crossover,
so the degree series starts from real receiving history and reports the nested scans
independently at every scale. The funded control at 64 and 512 held 1,419 holder rows and
zero sequential ledger scans. Before the empty-role change, target outbound work still rose
from 1,250 to 1,398 relation rows. A separate full load on the earlier revision installed
2,048,000 unrelated origins, then hit the check host I/O limit after measuring the 4,096
holder page. Neither control qualifies the full two-direction series.

## Batch label fill

- Touches: `readLabels` takes at most 256 ids, groups them by partition, and issues one statement per partition. Each id is an exact `(route, subject_id)` pair: one `subject_pkey` probe and one `fact_label` probe. The label probe reads label rows only. Grow that partition and the total; the eight subjects stay fixed.
- A list-presentation snapshot can read every pair in one statement when its current partition map confirms all involved homes are active on the same node. Other reads retain one statement per nonempty partition. For i requested IDs, rows are O(i × labels) and blocks are O(i log N).
- Growth check: `test/semantic/growth-reads.test.ts`: `Batch label fill stays within its bound as its partition grows`.

## Partition keyset page

- Touches: `page-subjects.sql` reads s + 1 subjects by `subject_pkey` with a bound limit, then each of those rows probes `fact_label` for its label rows only. The label probe is a per-row read. `readPartition` reads one `core.partition` row. Grow the partition, the total and page depth; the check uses page size 1.
- Bound: Rows O((s + 1) × labels), blocks O((s + 1) log N), five statements. Independent of P, of d, and of facts other than labels.
- Growth check: `test/semantic/growth-subjects.test.ts`: `Partition keyset page stays within its bound as d grows`, scales `[1, 4, 16]`.

## Subject-page feed and publication

The feed's intended per-request budget is one source partition, at most the normalized candidate limit plus one
unconsumed key-only sentinel, current descriptive labels capped at 512 per subject, at most eight positive identities
per candidate and owner batches capped at 256. Content fence reads retain their stricter 100-tuple cap. Filtering
cannot refill from another partition or reset the candidate budget. Native repair and owner fanout share a separate
32-key step budget plus one sentinel across phases. All publication writes stay in the native store ports.

`subject-page-http.test.ts` checks actual source-window work and transport independently of worker mounting;
`subject-page-publication-relay.test.ts` checks durable delivery, replay and retained owner evidence;
`subject-page-default-composition.test.ts` checks the actual mounted object and default worker lifecycle. These are
behavioral acceptance specifications, not passing cost measurements for the current readiness stub. Full feed and
repair growth evidence remains in the unchanged `growth-subject-pages.test.ts` and native growth files, with legal
scales, shared catalog/background accounting and actual owner work. No feed cost bound is claimed until that work
runs against the production composition.

## Internal subject-page candidate window

`pageSubjectPageCandidates(pool, ring, { partition, size?, cursor?, clock? })` visits only the supplied owner in one repeatable-read transaction. Size defaults to 20 and accepts integers from 1 through 1000. It returns internal `{ route, id }` keys and the actual owner component, preserving its bigint position. Empty windows finish with `[]` and null; missing and moved owners use the existing typed availability errors, while fenced owners remain readable. Signed cursors bind the owner and normalized size, validate the canonical routed key and actual epoch, and use the supplied kernel clock (system clock by default).

The continuation names the last processed candidate. The key-only extra row remains unprocessed and is the first key of the next unchanged window. Hidden, taken-down and title-only subjects consume the same candidate budget. This primitive establishes neither indexability nor `lastModified`, global traversal or completed sitemap behavior. The eventual public service must perform current Access, visibility and publication checks before disclosing data.

- Touches: `subject-page-candidates.sql` reads only one owner range through `subject_pkey(route, subject_id)`, at most s + 1 keys, plus one `core.partition` PK probe. It reads no facts, labels or eligibility state and never probes the next owner. Grow total subjects and the hot owner's long title-only/hidden runs while preserving unrelated partitions; fix candidate size and continuation.
- Bound: At most s + 2 examined rows, O(log N + s) shared blocks, and five statements including BEGIN, timeout setting and COMMIT. Size is bounded before SQL; disclosure selectivity cannot increase the window.
- Growth check: `test/semantic/growth-subject-page-candidates.test.ts`: `candidate window work stays bounded as unrelated and noindex populations grow`. Continuation: `test/semantic/subject-page-candidates.test.ts`: `candidate windows inspect one source partition and preserve the unprocessed sentinel`; `test/semantic/subject-page-candidates.test.ts`: `unchanged candidate traversal visits every hidden and title-only key exactly once`.

## Item projection and related labels

- Touches: `resolveItem` uses the facts already returned and reads no relation. Related subject labels, eligibility, visibility and redirects use batched partition point reads capped at 256 ids. Each `readRelated` call may read requested ids and distinct one-hop redirect targets; ids already read in that call are reused. Memoization is local to one `readRelated` call; direct `loadRelated` calls always read current state. Property labels come from the cached release. HTTP also fills the shared summaries for the related ids (including original-language label choice for representative covers), at the cost derived in the [Cost table](../README.md#cost). Grow the related partitions and the total; the subject and its six related ids stay fixed.
- Bound: Projection reads no rows. Related fill rows O(i × labels), blocks O(i log N), semantic statements O(related partitions). Any memoization is discarded when a `readRelated` call ends or fails, so later calls read the caller's current committed state even on a reused database client. One operation uses at most one requested-id and one redirect-target batch per touched partition. Independent of P. The additional summary fill costs O(i × (labels + 65)) rows and O(subject, edition and media partitions) statements. Access permission checks remain one per related id and are bounded by that same fixed id list.
- Growth check: `test/semantic/growth-reads.test.ts`: `semantic covering reads use unforced indexed access as populations grow`.
