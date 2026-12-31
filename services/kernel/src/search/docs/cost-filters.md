# Filter and scope costs

[Kernel Search](../README.md)

## Game genre windows

The [catalogue selectors](requests.md#game-genre-lists) use the ordinary candidate window and continuation.
Name order uses the physical name order when installed. Game nomination includes the exact local genre and
relation overflow. Release nomination uses the release type and any requested year bound. No reader walks
backwards from a genre through an unbounded set of Games or materializes every linked release.

The [selection reader](../../semantic/game-genre-membership.ts) checks at most 100 candidates in one
repeatable-read snapshot. It reads each routed identity at most once per snapshot, including shared Games,
the Concept and item qualifiers. It batches source headers, terminal identity mappings and public and viewer
eligibility in groups of up to 100. It reads the complete selected release links, probes Games by the exact
genre value and, for dated lists, reads the selected release dates. These are indexed property seeks.

For `n` candidate originals the link allowance is `min(256, max(32, 4n))` for releases and zero for direct Games.
The year predicate allows `2n + 2` date rows. Each stream admits at most 256 raw rows plus one sentinel, including
withdrawn rows. The snapshot also bounds distinct routed identities at 512 and release definitions at eight.
Each witness crosses the database boundary without references and with an 8 KiB limit. Exceeding a bound
leaves selection unproven and fails the request. Search cannot publish an inferred negative from a prefix.

Repeat the proof for the complete window at disclosure, including excluded candidates, and confirm the reviewed
binding. A changed match restarts the read. The signed cursor advances across a complete checked window, even
when the final join removes every candidate. The [Zone adapter](../game-genre.ts) uses the same proof and
reserves per-batch identity, witness, seek, statement and byte allowances inside the caller's work budget.

## Name-ordered Book lists

An ordinary public Book, Series or Edition Type list with the installed physical name order uses
one PIT across pages. The [catalogue continuation](../subject-catalogue-resume.sql) verifies the
last finished charge, rounds, ceiling and consumption under the observation lock. Recheck each
unused suffix under the next page's own bound of three windows and `min(600, 6s + 3)` raw
candidates for `s` slots. Every 20-slot page of a dense list reads up to 41 candidates.
For [1,061 tied and distinct Books](../../../test/search/subject-literal-pages.test.ts), page four
starts at 61 and page 54 returns only the last Book. A replay cannot supersede the latest execution.

## Book character bands

A typed quantity may have no exact double. The general decimal query therefore nominates all
Books before current comparison. Consider a name order with 1,001 Books at 350,000 characters
followed by one at 650,000. The ordinary 1,000-row preparation cannot reach the sole match for
500,000 to under 1 million.

[New Subject generations](../indices.ts) attest `book_character_format: 1`. The
[writer](../book-character-index.ts) tests the exact unit-`1` points against the five fixed
intervals. Charge at most five comparisons of each selected count against both bounds and up
to five distinct reserved keywords per Book in `relation_facet_overflow`. The released scalar
normally contributes one keyword or none. An uncertain point nominates every band for current
checking. The shared document writer also carries these keys on mixed copies. Only the
exact Subject search uses them. A quantity outside the safe integer range can still qualify.
The ordinary [query](../public-filter-consumer.ts) intersects the posting union with Book
and optional text before sorting and taking a raw window. This scalar
has no relation overflow aggregate. Keep the full predicate, dependencies and coverage checks.

For `s` slots, name order needs the installed physical sort for a direct PIT. Text can use
the [small-shard proof](../book-relevance-bound.ts) or [scored preparation](#scored-book-literals).
A PIT page pays for at most three windows and `min(600, 6s + 3)` candidates. A prepared page
pays for two windows and `2s + 2` candidates. The 1,000 raw candidate ceiling still applies
to ordinary segments. A scored preparation has a separate, resumable physical frontier.
An incomplete build cannot report a partial order or certify an empty result.

[Next](../subject-catalogue-resume.sql) locks the observation and checks its latest work,
finished execution, consumed prefix, rounds, charge and ceiling. Only then can another page
start on the retained cut. Each window pays again for any unconsumed suffix. Check current
[Book text and counts](../../semantic/search-candidate-page.ts) in a bounded batch where
available, otherwise read the original Source. Recheck the anchors, account access and
response under the same native page finalization. Count separate text analysis, disclosure
and summary reads. A band selection cannot use the type-only Book preview.

The [band scoring operand](../subject-score-plan.ts) binds the distinct ordered band set
into its plan digest. For each batch the keyed evidence read names both sides of the band
test in filter context. Require exactly one band decision per text hit and reconcile
every score and current identity before retaining matches. Charge excluded postings too.
Only exhaustion of the original reader seals the order. The finished page uses the stronger
[scored continuation](../subject-literal-resume.sql) with its sealed build check.
New [publications](../../semantic/docs/baseline-serving.md#serving-from-published-catalogue-coverage)
enroll one more dependency by default. Count the additional receiver work on count changes.
Missing coverage, a changed cut or unresolved membership cannot grant a larger allowance.

## Shared Collection title pages

A ready [shared title order](../collection-search.ts) serves visitor name pages
without text from the publication. First and Next need no engine requests. On
the dense 100 + 1 page with identical names this saves four metadata requests
and two analyses for a guest. Keep the [worker's installation checks](../collection-title-projector.ts)
and analysis in the cost of building and repairing the order.

On the anonymous stored unlisted curated path, [pairing each title header with its parent decision](../../library/cost-collection-reads.md#shared-collection-ranges)
saves two SQL statements and two checkouts per eligible page. The opening observation includes
a miss. Close the exact source and title after coverage, before route reauthorization and any
window settlement, even on progress. Other profiles and tight reservations keep separate reads.

[Selection](../collection-order.ts) still checks 100 then 1 before and after projection.
Each phase can read [card facts together](cost-queries.md#current-book-cards-in-a-shared-title-order)
and reads [public figures](../../rating/public-figure-http.ts) once for all passing IDs.
A rejection can promote the extra onto the page. Preserve packet order, all negatives
and the extra. For each of 101 authorized terminals, [verify](../collection-title-key.ts)
the exact first-language label against the published bytes twice. This costs 202 input
hashes over up to 1,654,784 original UTF-8 bytes plus framing and keys. The two ranges
carry up to 3,264 extra binary proof bytes including the exclusive anchor.

A [saved ready window](../collection-title-page.ts) retains only locators and digests.
Compare both private captures before reauthorizing the exact placements and reading
their keys in the [same final proof](../../library/cost-collection-reads.md#shared-collection-ranges).
Verify both captures against these keys and check strict order across the packet boundary.
The lookup costs s + 1 candidates and final disclosure at most s + 1 more, including
the extra. At s = 100 the ceiling stays 202. Count the keyed statements, points, witnesses
and bytes separately. New ranges and unfinished pages keep their independent final proof.

For an ordinary anonymous title visit without text, the [route](../http/routes.ts) checks
Search before validation. After validation it observes Advanced with the Global Context and
database time. Before settlement and again before delivery it observes **both** gates with
fresh inputs. Each of the three [observations](../../semantic/eligibility.ts) needs its own
current Global authorization on the resource connection. This costs seven statements on
seven checkouts, including the initial Search check. An expired observation cannot be renewed
in place. Unknown hooks and separately metered Access readers keep independent reads.

Each turn still checks the release, clean publication, change coverage and reader
lifetime, including empty and progress turns. A pinned visit restarts on a changed
publication. Text needs a matching live installation, current matcher and
[normalization](../bounded-sort-keys.ts) of passing labels at both captures. An unpinned
first page without the publication can use the ordinary live order. An anonymous
no-text fallback with a title source still pays four metadata requests for the alias,
allocation and mapping at both ends, plus analysis. Charge
[all other visit work](../../../../../docs/capabilities/search/filtered-list-cost.md#complete-collection-visits)
separately.

## Visitor relevance readers

[Search visitor orders](../collection-visit-store.ts) have a separate
[PIT reservation](../collection-visit-pit-open.sql) on the first nonempty scoring group.
One episode can have one outstanding open. A single partition-zero counter allows up to
256 expected primary shards across all prefixes, including pending opens and failed closes.
This bounds visitor admission independently of the 256 result slots. Engine headroom, fair
admission and actual shard placement still need physical evidence. Saturation gives ordinary
unavailability without a progress marker. Direct and private Members reads keep their own lifetime.

The issuer pays for [custody](../collection-visit-pit.ts) before dispatch. Each row below
is an upper reservation for that operation. Points also reserve the same number of empty seeks.
The ordinary settings and keyed DFS requests still debit the caller's transport meter.

| Operation | Statements including native calls | Rows | Points | KiB |
| --- | ---: | ---: | ---: | ---: |
| Cursorless lookup including possible lease and reader lookup | 1 | 8 | 6 | 84 |
| First open including emergency cleanup | 8 | 44 | 44 | 480 |
| Cluster identity on a renewal | 1 | 0 | 0 | 5 |
| Extra PIT work inside an existing apply | 0 | 4 | 6 | 72 |
| Withdrawal including possible early close scheduling | 1 | 8 | 9 | 8 |
| One worker claim, including an empty scan | 1 | 20 | 16 | 88 |
| Deletion and settlement after that claim | 3 | 12 | 12 | 280 |

First open includes cluster identity, the charged SQL reservation, one native open, up to
two locator writes and, on attachment failure, cluster identity, exact deletion and refund.
The two receipt-only windows are at most two seconds each. No visit action can use that
extra time. A confirmed pre-dispatch failure uses only the opener cancellation.

The existing Search PIT timer gives the visitor lane a two-second deadline per tick.
Probe the first four due entries by prefix and time, lock at most one and persist a
five-second retry delay before contacting the engine. Release each SQL checkout before
external I/O. Native identity, open and delete replies are capped at 4, 80 and 96 KiB
respectively. See [visitor PIT disposition](erasure.md#visitor-pit-disposition).

## Scored Book literals

[Books](../../../../../apps/web/src/search/search-request.ts) can ask for relevance across
Book, Series and Edition, any subset of those Types, or Book character bands. A late exact
title can outrank all earlier matches. An empty batch of rejected candidates can precede
the only hit. Keep First unavailable until the original reader proves exhaustion.

**Plan.** Try the existing small opening first. [Qualify a prepared request](../subject-score-plan.ts)
against the recovered definition, including its positive term, phrase, AND or OR tree
and exact boost. Exclude facets, other predicates and private publication jobs. Use
the attached catalogue cut or a [sealed independent baseline](../../semantic/public-filter-score-binding.ts).
Never exchange those cuts on retry.

**Read.** The [physical allocation](../indices.ts) supplies the UUID, primary count
and sort together on the first turn. A [signed step](../../../db/search/opensearch/book-rank-receiver/src/SubjectLiteralStep.java)
requires exactly one primary. For one Type and a proven single token it can score
the required text term and the two optional title boosts directly. For other queries,
take one posting guaranteed by a required term after analysis. Skip neutral separators.
If no such posting is proved, merge the selected Type postings in document order, at most
three streams. A phrase or OR branch alone cannot select a mandatory word. Each turn
charges `64 + 24L + 24X` iterator steps for L leaves (at most 64) and X physical
postings (at most 100), including deleted documents and Type misses.

A multi-primary allocation, missing receiver or signed unsupported shape before the
first advance selects an [ordered seek](../subject-score-ordered.ts) on a generation
with physical `name_sort, id` order. Read the union of tokens for a required term or the
selected Types without total counts or scores. Seek strictly past the previous key.
Charge the settings read, search, bytes and measured iterator work. A lost dispatch
cannot select a different reader. The [checkpoint](../subject-score-checkpoint.ts)
records the position, version and primary count independently of the survivors.
The append binds the original definition and selected posting or seek strategy.
On a historical unsorted generation without the signed reader, [ordinary preparation](../subject-literal-fallback.sql)
can retain its old allowance only before a first checkpoint, under the registration lock.
Require the same PIT and all expected shards without skips for both the nomination
and keyed evidence. An alias switch invalidates the old Next. The [two-primary
fixture](../../../test/search/subject-literal-pages.test.ts) compares the successor's
complete mixed-Type order against native shard-local scoring through every tie.

**Build.** For each nonempty set of IDs, [run the full query](../subject-literal-build.ts)
restricted to exactly those IDs on the same PIT. Keep shard statistics and the original
boosts. An exact total equal to the returned count proves which IDs matched. Compare
partition, revision and any signed score. A signed scored set also needs every ID back.
Check the [current original](../subject-score-disclosure.ts) against the selected Types
and release. Only a definite denial can remove a row during preparation. Missing identity
evidence or an unexplained revision change cannot authorize a page.

[Custody](../public-filter-literal-append.sql) compares the predecessor, consumes the
lease and retains at most 100 witnesses with the new position. A lost reply can recover
only the same committed step. At quota 100, N inputs need `floor(N / 100) + 1`
successful turns, including empty EOF after an exact multiple. For M stored hits,
budget O(M) payload and O(M log M) indexed inserts. Include open, renewal, adoption,
handoff and release separately. Charge evidence, highlights, Access, SQL and deadlines
against the [whole operation](../../../../../docs/capabilities/search/filtered-list-cost.md#budgets).
One receiver retains at most 8,192 unexpired attempts and admits four active reads.
The [stock reader fixture](../../../test/search/subject-score.test.ts) covers a denied
batch followed by changed authority and retry.

**Serve.** Only a complete adopted order can serve. [Seek](../public-filter-literal-read.sql)
by descending score and ascending UUID, preserving the consumed prefix and rereading
unused suffixes. [Next](../subject-literal-resume.sql) requires the last finished execution,
exact consumption, charge and reader. Each admitted page pays for its own lookahead,
current identities and disclosure. A stale cursor cannot reset work or retire the new tail.
For [1,001 Book, Series or Edition results](../../../test/search/subject-literal-pages.test.ts) and 20 slots,
49 × 41 + 21 + 1 = 2,031 candidates over 51 pages without rejects. Count the 42-candidate
allowance per page. Charge a replacement when the old observation cannot be used.

**Grouped titles.** A mixed literal may nominate one Work per Edition. Charge one bounded
[indexed probe](../public-filter-literal-titles.sql) per distinct missing Work, up to the current
window size, with three admission points for the observation, reference and seal. Recheck the returned
nominations and their current links separately. Each turn spends at most two ranked seeks and
`2s + 2` ranked candidates including at most `s − 1` reloaded survivors. For 20 slots and 23
suppressed Editions among the first 41, the first turn checks 42 and retains 19 locators.
The next turn reloads those 19 and seeks from position 43. A full run of suppressed Editions
can advance 42 positions per turn without keeping their payloads. Work stays linear in traversed
candidates for a fixed page size, plus indexed probes. The [checkpoint](../subject-page-progress.ts)
costs one indexed request lookup, one comparison and update on FINAL and up to three bounded home
reads per turn. Each checks at most one epoch and position per contributing home, capped at 4,096.
A moving home may use one [complete event suffix](../../events/log.ts) per comparison, with
64 envelopes shared across all homes. Only independent Subject page publication progress qualifies.
Store at most 256 KiB on the same expiring observation. No public cursor advances until the useful
page fills or the sealed order proves exhaustion.

**Ready handoff.** For a warm base release and a transferred generation-one literal,
[First](../subject-literal-delivery.sql) reads the exact registration, observation, target
and sealed build together (four points, ten input keys). Decode the posting frontier.
Release authority, native definition, adopted bootstrap and serving coverage add four
reads. This replaces ten recovery statements, five more opening reads and two frontier
reads. Only the same capture can use that definition once, after matching the fresh
enrollment bytes. The registration pointer, preflight, START, leased seek, completed
child comparison and FINAL remain independent. An unavailable native handoff leaves
ordinary recovery in place. A mismatched proof withholds the page.

Count the [definition lookup](../../semantic/public-filter-source-binding-lookup.sql)
and registration replay once as preparation inputs only after both match the delivery.
These already paid reads contribute at most 12 and 8 keys respectively. Together
with the five reads (47 keys on the warm base release), this gives 67 preparation
inputs in place of 72 for generic recovery. The page still pays actual work, including
every distinct home at FINAL, against the same overall limits.

For the 20-slot case above, count SQL statements including transaction controls on
one uncontended window with no repair. [Completing and saving](../book-page-controls.ts)
the paid child costs one statement. Sealing the final consumed prefix costs one more.
Keep a separate consume before refill. A busy owner adds separate completion and save.
The custody subtotal falls from 48 to 34 on First and 32 to 30 on Next. This excludes
build, projection and other caller work. Even custody alone exceeds the 12-statement
page target. Exhaustive direct hits do not enter this handoff.

**Expire.** An expired [delivery](../subject-literal-expiry.ts) can drain its own unfinished
build without a visitor. Recheck the original registration, coverage and elapsed PIT.
Fence an independent enrollment through Source before closing through custody. Each Source abort seeks 17 witnesses and removes up to 16.
Keep the revision until release. After EOF, [retirement](../public-filter-literal-due.sql)
claims up to four expired observations per prefix, including a crash before adoption.
Drain the original input and live references first. Allow up to 16 units per claim,
each removing at most 100 witnesses or one inventory child. Count execution and page
cleanup too. Never release a replacement or the underlying publication.

### Live text on an anonymous Book page

For `POST /v1/subjects:search` take one literal such as `atlas`, only `schema:Book`,
relevance, 20 slots, descriptions and English. Use one stable primary and Home,
distinct short titles like “Atlas 0001”, no field equal to the query, and no rejects.
Assume the complete 1,001-hit build above for First and Next. Direct uses a separate
exhaustive 20-hit reader. Count one caller without concurrent sharing or retries.

| Delivery                        | Other engine requests | `_analyze` before → now | Total before → now |
| ------------------------------- | --------------------: | ----------------------: | -----------------: |
| First, cold text, ranks 1–41    |                    11 |                  41 → 3 |            52 → 14 |
| Next, same process, ranks 21–61 |                     6 |                  21 → 3 |             27 → 9 |
| Next without retained tokens    |                     6 |                  41 → 3 |             47 → 9 |
| Direct, cold text               |                     8 |                  20 → 2 |            28 → 10 |

[Disclosure](../service-execution.ts) batches only [eligible candidates](../disclosure/check.ts).
The [matcher](../disclosure/current-text.ts) groups 16 + 16 + 9. Each group here
fits one 4 KiB batch. On [warm Next](../../../test/search/current-text.test.ts) the
first group needs only the query. The next two need 11 and 9 new titles. Direct
groups 16 + 4 and checks the live rows again before returning. An edit changes the
inputs even on a warm reader. Count extra requests for larger values, token-limit
fallback or eviction under the [analysis limits](disclosure.md#owner-snapshots-and-current-text).

Both prepared pages pay for three alias resolutions and two physical checks.
[First](../public-runtime.ts) adds terminal stats, mapping and term vectors,
whole-index stats, registration settings and recovery identity. Next adds the sort
mapping. [Direct](../terminal-subject-window.ts) needs two alias resolutions, two
stats reads, mapping, term vectors, one ranked search and closing UUID. These are
transport counts. Only Direct issues a ranked search during delivery. Charge build,
SQL controls, reader custody, live visibility and summaries separately. This calculation
does not establish [whole-request capacity](../../../../../docs/capabilities/search/filtered-list-cost.md#budgets).

### One complete Books response

The [HTTP response](../http/catalogue-search.ts) above still exceeds the
[page budget](../../../../../docs/capabilities/search/filtered-list-cost.md#budgets).
Count statements, including transaction controls, on one backend. Assume published
editorial checkpoints, guarded self mappings and the [anonymous card opening](../../semantic/docs/lists.md#standalone-public-books-responses).
Use short English descriptions without related owners, dates, counts, media or extra
fences. These are source lower bounds. Preparation and measurement have separate costs.

| Delivery | Common | Candidate disclosure | Ready handoff | Direct proofs | At least |
| --- | ---: | ---: | ---: | ---: | ---: |
| First | 40 | 12 | 34 | 0 | 86 |
| Next | 40 | 12 | 30 | 0 | 82 |
| Direct | 40 | 24 | 0 | 18 | 82 |

- Common work includes admission (1), release (7), identity basis (6), figures (5),
  freshness (1) and card fill (20). Pristine creation proofs add two statements.
- Each [disclosure](../disclosure/check.ts) needs at least nine for the current
  candidate snapshot and three for the canonical mapping. [Direct](../service-execution.ts)
  also needs two population reads and two identity passes of at least eight each.
- The [scored handoff](#scored-book-literals) pays for exact replay and retirement.
  A change to rank 35 can invalidate a response returning only ranks 1–20 even
  after the reduction was acknowledged. Keep the original cut through FINAL.

Even without the statement excess, START and FINAL surround external work.
Direct also needs current inputs after the ranked search and before cold analysis.
[Release connections](../../semantic/docs/filter-acceptance.md#public-query-head-observation-and-revalidation)
between these phases. A repeated pool PID cannot prove a single checkout.
A replacement plan must show where ranking, current text and physical retirement
are proved across those boundaries. Count the complete response and all attempts
together before admitting a cheaper plan.

## Prepared public-filter generations

New public-filter generations store every raw candidate and its checked owner witness in indexed rows keyed by the exact registration, build and generation; mixed Discovery removes a candidate from the output index only for an aligned definitive false from the shared current catalogue predicate. Unknown predicate evidence remains a candidate. Concept hierarchy, caller-specific Access and disclosure remain serving-time checks, and each bounded append atomically advances the raw/output frontiers.

Let `N` be the global physical candidate population, `n` the raw candidates retained by one selected immutable build, `o` its output rows after owner, duplicate and definite public-predicate reduction, `b=100` the raw append batch, and `p<=200` one bounded output window. For ordinary preparation, track `n/o` separately. Rejected and duplicate raw candidates still consume the `n<=1000` ceiling. [Scored Book literals](#scored-book-literals) and the private population below use distinct physical admission. A mixed Discovery append checks at most `b` semantic candidates with the existing `currentDiscoveryFilter` and `checkHits` path; aligned three-valued results let preparation discard only definite false matches while serving still treats sensitive rejection as a stale-window signal. Relation probes use the same native `matchRelationFacets` authority as serving. An exact concept statement is reduced only by its public value and qualifiers; scheme and descendant membership remain request-bound and are checked while serving. Incomplete matcher evidence keeps the candidate in the output frontier. Each such Source read and relation-probe batch is charged to the existing Search meter. A build appends `b` engine candidates and at most `b` owner witnesses per step. The exact registration and target lookup plus one primary-key parent read, one shared admission lock and one parent-row lock are constant per step. Segment rows add one primary-key write each and selected outputs add one partial output-index write; one parent update advances counts, exhaustion and a cursor bounded to 4096 bytes. Request, parameter and result bytes, returned rows, affected writes, engine candidates and frontier writes use the existing Search/Custody meter. Thus cumulative append payload bytes are `O(n)` and indexed insert work is `O(n log n)` over complete consumption; appends never serialize the retained prefix.

Generation publication has a separate private population. Its native job, physical incarnation, registration and sealed
Source cut admit each segment after the first 1,000 raw candidates. The producer advances by at most 100 candidates and
verifies at most 100 ordered raw and selected-output ordinals per turn. A Subject worker can checkpoint the exact
checked prefix when the next Source projection is pending or the turn is nearly spent. On resume it reads at most
99 retained terminal IDs from the same build and logical 100-candidate window, preserving duplicate reduction and
the original sort cursor across retries. A multi-page Subject projection retains its Source-issued frontier with its
unconsumed raw ordinal and Subject ID. A partially checked window cannot certify engine exhaustion.
This population cannot supply a serving window.
While materializing, the worker renews the same live PIT when half its lease remains. Search verifies its physical
incarnation and saves the returned locator against the original observation revision. An expired materialization can restart after the original PIT has closed and the reconciled job still has no pinned
bootstrap, execution, observation or publication fence. Cleanup retires that exact unadopted build in bounded batches.
For an ordinary prepared request, expiry fences the original registration and materializing PIT after checking
that neither a generation nor a private population owns the build. Search closes that PIT through custody.
The Source aborts the build and releases the registration after its segments have drained. A worker retry can
then retire its exact aborted locator, and a later capture receives a new bootstrap.

An exact replay of a lost append reply performs one indexed raw-ordinal range seek and compares at most `b` stored payloads; the attempted request, read, bytes and lock stay charged. Failed attempts do not move the frontier. Finalization locks the exact observation and parent, scans at most `n` indexed raw keys once, proves raw and selected output ordinals each cover their exact contiguous range, then writes one completion state; it does not copy the payload. A page or mixed refill seeks the output index once and reads at most `p` rows, for `O(log n+p)` index work and response bytes proportional to that window. Retirement uses the existing admission/reference barrier and deletes at most 100 raw-key rows per invocation, including their output-index entries, before clearing the small parent counters and cursor. `N` remains global engine work, `n` is one selected build, `b` is append work, `p` is served work, and `n/o` captures filtering skew; these native bounds do not claim an OpenSearch latency bound.

- Retained count-free facet pages touch prepared generation/value keys, current contributor/target Source and
  shared privacy observations. [The composed derivation](../cost-retained-facets.md) separates ready pages from
  preparation and identifies the population-dependent eligible-value refill; LIMIT does not bound the whole call.
  [Dedicated native coverage](../../../test/search/growth-retained-facets.test.ts) isolates the missing guard;
  complete three-scale composed growth acceptance remains pending.

This inventory describes existing native components and their partial implementation bounds, not admission of a
complete list plan. Old refill/drop behavior, sampled facets and counts described as current below do not satisfy
[Filtered lists](../../../../../docs/capabilities/search/filtered-lists.md). Production list admission must bind the actual internal cost
object, shared harness counters, useful-page behavior and query-level privacy acknowledgement before acceptance.
Native batch limits keep their units; there is no universal 256-key page allowance.

These are derivations from `src/search/`, `src/events/`, the called Access SQL, `db/search/` and the core/semantic
schema, not measurements or guaranteed PostgreSQL plans. Search owns the engine candidate and recheck contract.
Semantic owns relation-facet witness selection, current statement and fence truth, durable repair metadata, rebuild
work and its SQL cost derivation; the [semantic relation-facet design](../../semantic/relation-facets-design.md) is the
authority for those details. Semantic source/worker composition and its final real-source claim remain pending.

The criterion is a bounded anchor neighbourhood per query, hit or change, with about changes × index depth work;
kernel enumeration and source reads are bounded as described below. OpenSearch query, sort and count work can grow
with matching documents and shard merges; these request and candidate limits establish no O(1) engine-work or
latency guarantee.
`N` is total subjects, `P` rows in an anchor partition (including history and other consumers where relevant), `H`
outbox rows in one partition, `b` event changes in a batch, `h` candidates examined on a page, `s` requested results,
`d` page depth, `C` checkpoints for one consumer (at most 4,096), `k` rows/documents changed by an operation, and
`M` the number of activated vertical manifests in the active release together with the bundled catalogue. `F` is
facet-capable facts per indexed subject and `Q` qualifiers per fact. `ell` is the number of admitted filter leaves
(`ell <= 32`); each `IN` has at most 64 values. A relation facet has at most 128 distinct sampled values per
declared property. A source point call accepts at most 256 probes.

Write `L(x) = O(log(2+x))`: a unique B-tree probe examines constant rows and logarithmic shared blocks; a range
returning k rows costs `O(L(x)+k)` rows/index work and blocks on an indexed path. The partition map has 4,096
entries, routes map by `route >>> 4`, and checkpoint/outbox keys are `(partition_no,consumer)` and
`(partition_no,position,event_seq)` respectively.

Search uses the default 64-envelope limit; commands cap events per envelope at 1,000, hence `b <= 64,000` for
command-produced logs (the outbox DDL itself has no upper event-count check), and distinct changed subjects are at
most b. Search validates `1 <= s <= 100` (default 20); a page makes at most three rounds of
`min(200, 2 * remaining + 1)` hits, hence `h <= 600`; suggest returns at most 10 results from at most 20 candidates.
Search groups source work by anchor partition, sends no more than 256 relation probes per call, admits at most 32
leaves and 64 values per `IN`, and never scans relation degree or expands qualifier combinations per request.

Unless stated otherwise, an operation writes nothing, and rows/blocks mean kernel SQL examinations/shared blocks,
not merely returned rows; constant request counts exclude no hidden per-hit source SQL guarantee. Growth checks below
separate existing call-count assertions from SQL row/block checks; grow the total by adding unrelated subjects, then
grow the anchor partition independently while fixing its selected neighbourhood, payload sizes, consumer/generation
count and other named inputs. Test references identify coverage and verification requirements; they are not claims of
new measurements or passing tests.

Relay discovery, freshness, reconciliation and retirement use cross-partition SQL on a shared pool. Their fixed
4,096-partition cardinality does not make them executable on separately placed partition databases.

## Scope direct and prepared plans

- Touches: named indexed matching streams or ready unique result rows, generation/control/epoch and privacy safety
  state, current source and disclosure dependencies, summaries, preparation frontier/result writes when needed.
- Bound: derive page work for filter + source + order, then aggregate the composed page (16 distinct reads,
  128 total output slots). Each page/step supplies the internal cost object and harness evidence specified by
  [Filtered lists](../../../../../docs/capabilities/search/filtered-list-cost.md#cost). Otherwise use admitted bounded preparation or reject
  before enumeration. No raw candidate256 or fixed-home sweep requirement is carried forward.
- Decision: execute compatible installed Book TypeLists through one native page request. Share the request's
  authority and immutable publication inputs across the lists. Read each current Subject and summary key once per
  phase, and keep the exact filter, examined frontier, cursor and withdrawal proof for every list.
  New Subject generations sort segments by the mapped `name_sort` and `id` fields ascending, with missing keys
  last. Direct type lists verify this physical order, request a bounded hit window with a total-hit threshold of
  one, and serve without profiling. A plain type page binds its request's own PIT to the published population.
  Its final privacy check reads the original homes from the publication's receiver pages or legacy baseline,
  and the candidate check reads the current Type and descriptive terms together. First reads on older layouts use preparation. Native cost checks compare
  a profiled replay on the same PIT with the actual serving response and report the two transport byte counts
  separately.
- Public lists for an exact type or type pair use a shared native Collection-count publication with a B-tree order over
  descending Collection count, normalized name with missing last, and Subject ID. It includes zero-count Subjects.
  Each request seeks the selected type streams under one published cut and merges at most one raw window per type.
  Search's native Subject writer supplies the exact Semantic identity, type, name key and Library public count used
  by the published document. The active native Subject publication admits backfill and shares its writer admission
  lock with rank capture. Backfill seeks a bounded native writer page and checks exact visible engine versions.
  Later settled writers retain the newest change on the owning home. A bounded publication turn commits those
  changes and advances affected type revisions. Source acknowledgements remove only the consumed versions.
  A continuation binds the target incarnation, release and selected type revisions. Current Source and disclosure
  checks still govern every nominated Subject. Under its writer fence, erasure settles the affected rank copies
  before acknowledging their removal. Other filter shapes use their admitted order paths and preparation bounds.
- The [daily Book preview](requests.md#public-all-books-preview) shares this publication and its live
  checks. A partial B-tree indexes only Books by a signed slot derived from the ID and by the ID
  itself for ties. The day selects a starting slot. One seek reads from that slot to the end.
  If needed, a second seek reads strictly below the initial slot. The two ranges together return
  at most `s + 1` keys. The continuation carries the last displayed tuple, leaving the lookahead
  for the next page. A tuple already below the initial slot can only continue below it. This costs
  one additional index entry per published Book and no per-day or per-reader materialization.
  [Wrap and revision fixture](../../../test/search/growth-type-collection-rank.test.ts)
- A single public Book, Edition or Series Type and one relevance term can use a
  [bounded ranked PIT](../book-relevance-bound.ts). A frequency hint can nominate a zero-hit probe before
  terminal scoring. Count the union of the installed analyzer's tokens, including overlapping CJK bigrams,
  without the Type restriction. Require exact completion on one primary with `s < count ≤ 3s`. Check UUID,
  primary, history, settled checkpoint and refresh across capture. The original scored PIT query must return
  an exact total within that bound and the corresponding first raw window. Each opening probe and first
  ranking admits at most `256(s+1)` measured iterator steps. A refused probe still costs a dispatch.
  A changed cut closes the opening. [Physical and cost cases](../../../test/search/book-relevance-serving.test.ts)
  At 43 matches and 20 slots this replaces a discarded 43-hit ranking and 42 preparation rows with the probe
  and 41 ranked rows. Next can reuse the unconsumed suffix and seek on the same PIT. Retention, current
  original and terminal disclosure, consumption and close still apply to every page.
  [Tied Series across three pages](../../../test/search/book-originals-publication.test.ts)
- Other public catalogue text uses terminal, small-shard and [scored prepared paths](#scored-book-literals). Even two required terms with
  one common Book can have long, interleaved posting lists. A short ranked window alone cannot bound that work.
  Preparation and serving each read current original and terminal identity witnesses for their raw Book hits.
  The opening query can reuse the immutable cut returned by native adoption after transfer to the observation.
  The page still requires current text and type disclosure, the execution join, alias verification and final Source observation.
- Growth check: [growth-query](../../../test/search/growth-query.test.ts), [growth-indexing](../../../test/search/growth-indexing.test.ts),
  [growth-facets](../../../test/search/growth-facets.test.ts) and [growth-rating-query](../../../test/search/growth-rating-query.test.ts)
  record the Cost counters at three scales. Filter+source+order pages measure native iterator steps on the existing
  template-search path; matching-population rating iterator steps are recorded without a constant engine-work class.
  Scope admission and reservation alone cannot establish native execution.
