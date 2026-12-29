# Realm rating order cost

This derivation covers both the complete Search traversal and the retained scored-only
`createRealmRankSource.page` compatibility port in [realm-rank.ts](realm-rank.ts). The latter's `limit` bound is
not a proxy for complete Search ordering.

## Native order primitives and complete Search readiness

`createRealmRankOrderSource` supplies [co-located keysets](#co-located-standard-catalogue)
and routed canonical-name heads and single-home refills.
Search owns its binding into `realm-rating-native.ts`, complete predicate execution, merge and disclosure. The
Semantic fixed-cut ID-key rebuild inventory is separate. The bounds below cover delivered Rating source, not
integration, release, successful complete Search pages or native acceptance. The rebuild scheduling binding
described below is required before retained or invalidated homes become available.

One `createRealmRankOrderSource.observe` capture performs current Realm authorization (`A_R` statements and
`R_R` physical rows), selected-question metadata/provenance authority (`A_Q` statements and `R_Q` physical rows
for the authority alone), prior eligibility/freshness, and rank-publication observation. Its fixed SQL is:

- The [standard question point](realm-rank-standard-question.sql) reads the home, question, caption and
  lifecycle in one statement. The other questions use BEGIN, SET LOCAL, partition point, metadata and COMMIT.
  Both visit at most four physical rows. Each releases the checkout before checking provenance.
  For the installed standard reader the same statement can also perform [Global preparation](../semantic/standard-question-preparation.ts).
  Throughout these bounds charge that statement here and count only the remaining authority statements
  in `A_Q`. Keep the active Context probe in `R_Q`. Readers without this capability pay the full `A_Q`.
- Population home: [one statement](realm-rank-prior.sql) reads the home, pending EXISTS and optional prior in
  the same snapshot. At most three physical rows. Pending EXISTS visits at most one exact population key.
- Committed publication frontier: one statement through `realm_rank_generation_population_idx` for the exact
  question/population, at most S generation rows, S home point joins and S canonical-state point joins, S <= 4,096.
  The 4,097th row fails closed. The digest includes all selected publication generations, native epochs/positions
  and canonical coverage revisions. An uncommitted sequence increment is not publication evidence.
- Canonical population observation: one statement through `partition_subjects_canonical_frontier`, visiting at most
  P occupied native population counter rows and P home point joins, where P <= 4,096. The 4,097th row fails closed.

A standard capture costs `4 + A_R + A_Q` statements and a custom capture costs `8 + A_R + A_Q`,
including three transaction controls. Both visit at most `7 + 2P + 3S` physical table rows, plus
`R_R + R_Q`. Standard selection also binds the question home's epoch and position. Global questions use current
`definitions:read`; admitted custom questions use current owning-Realm readability. Their authority terms must
remain distinct in growth evidence. Publication digest changes do not change measurement identity.

Each inventory-based primitive performs two complete captures, before and after its native read, including an empty figure
proof. The captures bind selected population, question identity/revision/publication/provenance, prior
identity/generation/eligibility, Realm authority/revision, rank-publication generation, and the population home's
epoch/position, plus the canonical population's committed per-home generation and epoch/position. Pending population work refuses observation even if the scored set is empty. Retired questions
refuse observation. A changed capture restarts; current authority denial fails closed. Conservatively binding
population position may restart for unrelated work in that home; it does not scan that work.

The remaining per-primitive work is bounded as follows, independently of unrelated history:

| Primitive                  | Additional SQL including controls | Native input/physical relation rows                                                                                          | Retained candidates      |
| -------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Scored partition inventory | 4                                 | One home point and at most 4,097 generation rows; the 4,097th fails closed                                                   | At most 4,096 partitions |
| Scored partition seek      | 5                                 | One home, one generation, at most B rank rows with exact figure and subject point joins (at most 3B physical candidate rows) | B, with B <= 200         |
| Scored canonical seek      | 5                                 | One home, one generation, one canonical coverage row, at most B rank rows and 2B exact figure/Subject point joins            | B, with B <= 200         |
| Exact figure proof         | 4 (3 when empty)                  | One anchor, then four home points and up to three Subject/figure/rank points per ID for nonempty input                                         | At most 256 proofs       |

The scored seek's exact B-tree equality prefix is
`(partition_no, question_id, population_id, question_identity, prior_generation)`, followed by the strict
`(score DESC, subject_id DESC)` tuple and `LIMIT B`. Its index is `realm_rank_score_idx`; the inventory uses
`(question_id, population_id, partition_no)`. A point-joined figure supplies publication-pending state. Ordered
index work is `O(log N + B)` for one partition's selected prefix, with O(B) retained candidates. The compatibility
order is not the required canonical score/name/ID order. The existing `public_figure_realm_rank` trigger remains
the score projection writer; native capture and bounded rebuild also maintain its name key and successor bit.

## Scored canonical call and update protocol

Search opens with `source.readScoredCanonicalHeads(actor, { realmId, questionId, after }, observation, { deadline })`.
[Rating](realm-rank-observation.ts) indexes both inventories once and seeks one row in every canonical home,
then every remaining scored home. A successful batch includes an explicit page even for each empty seek.
The complete capture before and after the batch compares both inventories and all selection evidence, even
for a union of size zero. The first and last captures also cover the first and last authority checks. Before
and after every intervening home read, Rating checks the Realm, selected question, prior and population
home again. Each home transaction independently verifies ownership, epoch, position and publication.

Let U be the size of the union of the P canonical and S scored homes, and D = 2 × max(1, U).
The opening performs D selection checks, four inventory statements and U serial one-row seeks.
This costs at most `D(2 + A_R + A_Q) + 4 + 5U` statements including controls for the standard question,
or `4D` more for a custom question. Both visit at most `D(7 + R_R + R_Q) + 4P + 6S + 6U` physical relation rows.
The two inventory captures return `2(P+S)` entries. The indexed expectations and pages use O(P+S) memory.

Search refills with `source.readScoredCanonicalPartition(actor, { realmId, questionId, partition, after, limit },
observation, { deadline })`. Each refill has its own two complete captures, adding `2F(P+S)` inventory entries
for F refills. Both calls retain the verified frozen actor via `snapshotReadActor` and copy the request,
continuation and complete observation from `source.observe` before suspension. All reads and cleanup retain
the original deadline.

`after` is null or `{ score: string, name: string | null, subjectId: string }`. The merged continuation
compares against every home, including those with no remaining rows. Only returned subjects must belong
to the requested home. Within a home, continue using the consumed candidate's returned `key`.
Its score is the exact stored numeric text in 0–10 arithmetic. Candidate `score` and
`mean` retain the selected question's existing display units (custom questions multiply by two). Never rebuild
the continuation from a displayed custom score. Each candidate also supplies `name`, `securityRevision` and the
existing figure fields. These are private internal candidates, including hidden/redirected Subjects, with no
Subject disclosure grant. Search owns the signed/encrypted outer continuation and complete predicate admission.
A full raw page may require an empty terminal read; no lookahead, refill, fallback or fetched-prefix filtering runs.

The equality prefix of `realm_rank_scored_canonical_idx` is
`(partition_no, question_id, population_id, question_identity, prior_generation, prior_epoch)`. The ascending
tuple `(-score, canonical_name IS NULL, COALESCE(canonical_name,'') COLLATE "C", subject_id)` implements score
descending, name ascending with missing last, and Subject ID ascending. First and continuation statements are
distinct; the continuation has one strict tuple range. The missing flag distinguishes a missing name from an
empty string. A materialized window selects at most B rows before LEFT point joins to the exact figure and
Semantic Subject. Missing rows, name disagreement, pending publication, or disagreement with any published
figure value fail the whole read; joins never discard or refill a candidate. Any final sort is over at most B
rows, not a complete score tie. Index positioning is `O(log N+B)`; joined points add `O(B log F+B log T)` for figure
and Subject relations. Retained memory is `O(P+S+B)`.

A successful single-home scored canonical read costs at most `13 + 2A_R + 2A_Q` statements including controls
for the standard question, or eight more for a custom question. Both visit at most
`17 + 4P + 6S + 3B + 2R_R + 2R_Q` physical relation rows, B <= 200. These include both complete captures,
the native home point, generation/coverage points, rank seek and both candidate joins. If Semantic's whole
population has no Subjects in a retained inventory home, a cursor-independent exact-prefix `LIMIT 1` probe
must prove absence before returning an empty page. An orphaned rank refuses readiness.

The Rating baseline installs the column, index, coverage state and the
`realm_rank_canonical_name` trigger on Rating's existing projection. It edits no Semantic table, trigger or
selection rule. Every native score insert/update copies `semantic.subject.canonical_name` through that trigger,
with a share lock on the existing Semantic population generation. The same-transaction figure publisher
continues to maintain rank generations. A concurrent Semantic change either follows the lock and invalidates
coverage, or causes a stale serializable/repeatable-read writer to fail; it cannot certify an old key as current.
No canonical value comes from a caller or from a second label-history observer.

Rename, missing-name transitions, Subject insertion/removal, identity, redirect and security changes advance
Semantic's existing committed `canonical_generation`. A scored read requires the entire home's completed
coverage generation to equal it, even when the requested continuation would return zero rows. Validating only
the names fetched after a cursor would miss a renamed row which crossed that cursor. Conservative invalidation
of a whole home avoids that omission. Current Subject security and subsequent Search disclosure remain required.

`rebuildRealmRankCanonicalOrder(tx, { partition, limit: 200 })` in `realm-rank-convergence.ts` invokes the installed
native `rating.rebuild_realm_rank_canonical_order` function inside the owning Subject-home command. One invocation
locks the current active home, Semantic generation and Rating coverage state, then seeks at most 200 rank primary
keys in `(question_id,population_id,subject_id)` order. It refreshes each name and successor bit via the same capture trigger
and retains its continuation transactionally. `complete: false` requires another durable command page. An exactly
full batch requires an empty terminal page. `restart: true` is for the first page of an explicit forced rebuild;
ordinary continuation omits it. Receipt/replay remains owned by the caller's native command, never by a request.

A changed Semantic generation resets the next bounded pass. Score publications behind its cursor are safe
because the same publication also repairs affected edges, including after rank deletion. A missing
Subject, moved/frozen home, serialization failure or interrupted command cannot advance coverage. The cursor,
updated keys and completed coverage commit together. Coverage revision is included in the whole publication
digest, so rebuilding also invalidates in-flight observations. A ready no-op performs no key walk. Total repair
work is linear in the home's rank population per stable generation, independently bounded per page; persistent
Subject changes may postpone readiness and never permit stale ordering.

For R consumed rebuild keys, R <= 200, the native function has at most `11 + 5R` statements/cursor controls,
including its outer call, fetch/close/return and nested trigger SQL, and at most `6 + 6R` physical relation visits.
Charge the owning command's authority, receipt, transaction controls and effects separately. Retained key/cursor
memory is O(R). Indexed update work is O(R log N). Each capture adds a Semantic generation point, the current
Subject, one strict successor seek and at most one rank PK point, in three statements. Ordinary upsert can invoke
capture twice (insert and conflict update). Membership repair adds at most four statements (generation lock,
Subject point, strict predecessor seek, two-key update), five relation visits and two more captures. A deletion
can find only the surviving predecessor. Indexes and the required bit belong to the initial baseline.

The default worker binds this Rating command to Content's canonical-work effect. Semantic's startup inventory
and mutation wakes seek the partial index on outstanding homes. Migration records an empty generation-1 seed
only at an active epoch-1, position-zero home with zero population, no announcement or acknowledgement, and
no retained Rating rank, publication or rebuild state. A blank installation therefore needs one empty seek and
zero native commands or Rating coverage rows. A first Subject write advances the generation. Deleting
the last Subject advances it again. A generation-1 announcement from an older sender remains recoverable.

The native HTTP data pool installs [same-command coverage](../semantic/canonical-birth-coverage.ts)
for ordered Book originals. After the home fence and deferred assertions, the existing writer submits
one statement. Budget point checks on the active fence, original and updated population, a rank prefix
absence probe, and at most one state write and one population acknowledgement. These operations join
the writer's serializable conflict set. Its population lock excludes concurrent canonical copies.
A seed may only insert a new coverage row. A settled generation requires its exact previous completed
state without a cursor. The two rebuild revision increments still invalidate earlier observations.
An occupied prefix, pending generation or unfinished repair keeps the normal worker path. A torn
acknowledgement aborts the original. A complete certificate incurs no separate system position,
delivered event or workflow. Replaying a receipt performs no coverage work.

The installed worker can close an unscored home while its system command holds the announcing
population row. Rating probes one rank by the partition prefix. An empty probe admits the ordinary
rebuild function with a one-key limit. It must consume zero keys and certify this exact generation.
Every inserted or updated rank takes a conflicting population lock and copies the current Subject key.
The coverage row, both Semantic watermarks and one delivered event commit together. A bad witness
rolls back the command, leaving the same pending counter for recovery. This saves the separate
announcement envelope, Content workflow and receiving command.
Budget the prefix seek, one zero-key rebuild and one acknowledgement update per eligible home,
with at most 32 homes per scan. A populated home pays the probe and retains the ordinary delivery
and continuation. A supplied receiver keeps the separate delivery without a probe.

Each receiving command commits one page. A full page emits a durable continuation with the original notification.
A terminal page verifies coverage for the locked current generation and advances Semantic's delivery watermark
for the original generation in the same transaction. A later notification can acknowledge a newer generation.
Missing or stale coverage continues to return `index_not_ready`.

For a complete Search page, preserve the existing collector's useful size U (1–100), at most three rounds,
`B <= min(200, 2 * remainingUseful + 1, remainingCandidateAllowance)`, and at most
`C <= min(600, 6 * U + 3)` consumed candidates. Derive the finite partition frontier P, native canonical-name seek,
complete predicate/admission work and current Subject disclosure from the actual delivered implementation before
claiming complete-order costs. A finite useful-page collector alone cannot establish a complete native predicate
or turn an unavailable/partial figure read into an unscored proof. Missing native evidence never means empty EOF.

Performance must review these source-derived terms and the future complete producer terms before acceptance.
The existing compatibility growth fixture's selected-question costs and transaction-control assertions still need
reconciliation; no successful complete-order three-scale evidence is claimed here.

## Native canonical names and figure proofs

`subjectSource.canonicalNames.observe` performs the single finite-frontier statement described above. Its digest
includes each occupied home's committed `canonical_generation`, epoch and position. Native Subject changes update
that generation in the same transaction; an uncommitted sequence value cannot certify a published name. Names
extend `semantic.subject`, and counts/generations extend its existing `partition_subjects` counters. No second
catalogue or public Realm score projection is installed.

One canonical name read performs two fresh frontier observations plus BEGIN, a home point, one ordered Subject
seek and COMMIT: six statements/control statements, with two transaction controls, at most `4P + 1 + B` physical
rows and O(P+B) retained memory. B <= 200. `subject_canonical_name_seek` has equality prefix `(route/16)` and strict
ascending tuple `(canonical_name IS NULL, COALESCE(canonical_name,''), subject_id)` with C collation. The missing
flag distinguishes an empty string from a missing label. Candidate index work is O(log N+B); request-time reads
never reconstruct names from term history. The native label-head writer and privileged fact minimization/removal
refresh the Subject key transactionally. Those write costs are separate from these read bounds.

`createRealmRankOrderSource.readCanonicalPartition` performs four complete selected-question/Realm captures,
one canonical name read, and one complete figure proof. There are six canonical frontier observations and four
scored publication frontier observations in total.
For a nonempty B-row page the standard source bound is `26 + 4A_R + 4A_Q` statements including four
transaction controls. A custom question adds 16 statements including 12 controls. Both use at most
`34 + 12P + 12S + 4B + 4R_R + 4R_Q` physical table rows and O(P+S+B) retained memory. An empty page omits the figure SQL, reducing that statement bound by one. Figure and canonical
home observations must agree. An inactive prior still requires the complete successful figure read; zero remains
scored, pending evidence fails closed, and below-threshold figures remain withheld. Raw scored candidates in this
canonical walk are explicit proofs, not an unscored result or an exhaustion assertion. Current Subject disclosure
and admitted predicate work remain required before any complete Search page can be released.

## Unscored canonical seek

[The standard-question tail](realm-rank-tail.ts) uses the same observed home, question, population,
identity, prior generation and epoch as the scored seek. Within that prefix `run_continues` means the
**immediate next Semantic Subject in the home** has a rank in the prefix. The successor may be hidden or
redirected. Its identity comes from `subject_canonical_name_seek` and its membership from the exact rank PK.
No copied neighbor, reader state or per-Realm catalogue exists. The partial `realm_rank_run_end_idx` contains
only false edges, in ascending canonical name/ID order. Storage is bounded by the number of ranks.

The figure publisher and canonical rebuild are the writers. Membership insertion, prefix change, withdrawal
and erasure refresh the target and its sole possible incoming edge in the publication transaction after
writing the home’s question/population generation. This serializes competing publishers. Conflicting fixed
snapshots abort. The Semantic generation share lock excludes conflicting name changes. A removed Subject
already invalidated home coverage. Rebuild key order is immaterial because the successor check reads current
Semantic order and rank PKs, independent of partially rebuilt names. Interrupted coverage cannot authorize a
jump. The same erasure receipt and revision fence cover the repair.

A home seek checks current completed coverage and publication even on an empty continuation.
Pending published scores can keep the old generation. An exact prefix probe on
`public_figure_rank_pending_idx` refuses them. A single recursive statement seeks a strict Semantic head
after the incoming global key. A current rank jumps to the first end at or after that head. Every jump
checks both canonical names, local IDs and advancing order. A batch of exact figure proofs confirms both
ends and every survivor at the same home position. Four votes do not publish a rank. Zero remains ranked.

At b <= 16, consecutive runs have at least one intervening survivor. Hence at most b jumps, b survivors
and 2b steps including any terminal empty seek. Each step uses one Semantic seek and at most one rank
point. Each jump adds one end seek and one Subject point. At most 3b distinct IDs require Subject, figure
and rank points. The figure proof adds four home points and up to 9b key visits. Together with at most
6b seek and endpoint visits, this costs at most 15b variable visits, independent of the length of a scored prefix. With four
complete captures, two bounded transactions, two home points and four coverage/publication/pending points,
budget `25 + 4A_R + 4A_Q` statements including four transaction controls and
`38 + 8P + 12S + 15b + 4R_R + 4R_Q` table rows. Retained memory is O(P+S+b). Search reserves b candidates
before each seek and charges the actual merged rows, including rejects and unused lookahead. Physical
acceptance still requires index plans for both opening and continuation under the normal deadline.

## Exact standard Realm batch

For [a finite set](docs/realm-order.md#exact-subject-sets), B is the number of distinct requested IDs
(0–256) and H the number of touched Subject homes (H ≤ B). One standard selection costs
`2 + A_R + A_Q` statements and at most `7 + R_R + R_Q` table points. It reads neither inventory.
Each nonempty proof adds one [keyed statement](realm-rank-figures.sql) with H home, Semantic generation,
rank publication and coverage points each, and B Subject, figure and rank points each. It returns B rows.
The per-set digest takes O(B) memory and O(B log B) local ordering work.

`withFigureScope` selects before enumeration and again after private projection and both proofs. On success
this costs `6 + 2(A_R + A_Q)` statements and at most `14 + 2(R_R + R_Q) + 8H + 6B` table points.
Two empty proofs cost `4 + 2(A_R + A_Q)`. Charge both reads on failure when both ran. Closing selection
also runs on callback failure. No transaction or checkout spans callback work.

For the installed [native point checks](../access/permission-costs-contract.md#final-permission-check)
the combined preparation gives `A_R = 2, A_Q = 1` for anonymous readers and `A_R = 3, A_Q = 2` for
direct humans with complete empty inverse coverage. This costs **12 or 16 statements** respectively for
two nonempty proofs. Separate preparation adds one statement per selection at the same access costs.
Each authorized selection keeps its earlier Realm binding. Its [current identity](../community/realm-read-identity.sql)
reads one Realm and its exact revision. The lifecycle comparison uses that same Realm row, saving one
Realm key per selection. The protected ban and ACL probes remain. Private windows use the same six
identity fields on their snapshot. The title, summary, presentation and votes stay out of these reads.

Separately calling `observeFigureScope` and two standalone `proveFigureBatch` operations performs five
selections, costing `12 + 5(A_R + A_Q)` statements when nonempty and `10 + 5(A_R + A_Q)` when empty.
Charge [Realm](../community/realm-read.ts) and [definitions](../semantic/eligibility.ts) decisions on
every selection. Search, Library, authentication and Subject disclosure are additional. These source
counts do not establish physical plans, whole-page budget compliance or release qualification.

## Co-located standard catalogue

Let T be the [standard selection](#native-order-primitives-and-complete-search-readiness) cost including both
live authorities. A [local capture](realm-rank-local-homes.sql) costs T + 1 statements. One topology row
certifies placement, including on an empty read. For P occupied, S retained and U distinct homes in
their union, the inventory returns max(1,U) rows. Charge P+S inputs, up to 2U partition and coverage
points and, with an active prior, P pending-prefix probes and U−P retained-only emptiness probes.
Rows, digest work and transport remain linear in U. The ordered union can sort U keys. At routed
admission without complete placement charge the unsuccessful local capture as well.

One standalone [local window](realm-rank-local.ts) costs two captures, BEGIN and COMMIT and the following work.

- Score or raw name seek, B ≤ 200. One ordered statement and one [point batch](realm-rank-figures.sql)
  when nonempty. Charge at most B ordered keys, 4H home points for H touched homes and 3B keyed points.
  The new `realm_rank_local_scored_idx` uses the same exact prefix and strict score/name tuple as the
  routed canonical seek, omitting the leading partition. `subject_canonical_local_seek` starts directly
  at the missing flag, C name and UUID. Each seek costs O(log N + B) index work before exact points.
  Each source row has one extra B-tree entry and corresponding maintenance on key changes and removal.
  A short raw name read proves exhaustion. After a full reserved probe with K scored repeats,
  seek min(K, B−K) further names once if positive, strictly after the last examined key. Charge
  that seek even when empty and the same point costs when nonempty. Both probes together skip
  at most B raw repeats, preserving B survivor slots. The second probe can add two statements
  before a dense fallback in the same snapshot. Charge the remaining walks separately below.
  No additional projection or cross-home writer exists.
- Difficult active complement, possibly after the name seek. One lateral [walk](realm-rank-tail.ts)
  opens one survivor per occupied home. Charge up to 2P steps and 3P proof IDs, in logical batches of
  up to 256 proof IDs. [Pack](realm-rank-packets.ts) at most four batches per statement, rounded
  up. Each batch retains its own home checks. The request carries at most 1,024 IDs with routes
  and holds at most that many returned figures at a time before reconciliation. Sort at most P heads and retain the first B for merging. Every other home
  already has B earlier competitors. Each consumed buffer can trigger one more walk and at most one
  point batch, with at most B−1 refills of b ≤ 16. The local run bounds above apply to each walk.
  For each exact batch add four home points per distinct home in that batch, then three points per ID.
  Retention is O(P+S+B), comparisons O(P log P + B²). A long run within a home adds no extra walk.
  A sparse probe spends its own allowance before this work. All proofs and local refills share the
  same snapshot and selection pair.

A generic Search reader adds opening observation, before and after each phase, and closing observation.
One phase and one nonempty direct window cost six captures plus four statements.

### Installed local HTTP page

[Private staging](../search/realm-rating-native.md#complete-co-located-source) pays for two fresh selections
per page. For W raw windows charge W+2 [compact inventories](realm-rank-cut.ts), including empty windows.
Each nonempty window spends at least one of the at most 600 raw candidates. Each of the at most
six phase calls can end with one empty window, so W ≤ 606 under the shared deadline and seek caps.
Each inventory still reads the singleton, P+S inputs, up to 2U points and up to U prefix probes as above.
The materialized union feeds two scans of max(1,U) rows for validation and ordered hashing, then masks.
Charge distinct and ordered aggregates, up to 512 mask groups, 512 byte positions and two ordered
512-byte masks. The application receives one row per ready inventory and checks 4,096 bits per mask.
Bytea text transfer can double the mask bytes. Placement and digest are additional. The 4,097th home
is an error. Empty ready coverage has one sentinel and two zero masks. Unavailable placement spends one
attempted selection and inventory before the routed capture, as in standalone admission.

Each window also pays for BEGIN, COMMIT and three selection points within its snapshot, up to two
Realm head rows, four question rows and three prior rows. Total statements are
`2(T+1) + 6W` plus ordered reads, exact batches and local walks as above. For A = A_R + A_Q,
one nonempty direct window costs `14 + 2A`, down from `22 + 6A`. One dense probe with 4,096
walks, both jump endpoints and a survivor per home adds 13 statements for that shape
(one walk and 12 packed reads for 12,288 proof IDs, previously one walk and 48 reads).
Packing does not reduce the number of index probes or certified facts.
Refills and terminal probes pay their own window and key costs. Charge closing selection on
failure too. Search generation, Subject access, predicates, hydration and other owners remain
additional. This does not establish the [full page budgets](../../../../docs/capabilities/search/filtered-list-cost.md#budgets).
Qualification needs physical plans for both generic continuation keys, same-home probes, all-home
gates and the lateral walk, including current and revoked authority, topology change and deadline.

## Scored-only compatibility page

Let L be the compatibility `limit` (1–100), C the consumed scored candidates (0–L), and V the figures released
after current Subject disclosure (0–C). The candidate seek uses the same exact equality prefix
`(partition_no, question_id, population_id, question_identity, prior_generation)` and strict descending
`(score, subject_id)` tuple. It reads at most C matching rows, with `O(log N+C)` shared rank-index blocks. The
projection point-joins the selected `public_figure` to read pending-publication state.

`readVisibleRatingQuestion` runs twice on every successful compatibility page, including empty and terminal pages.
Each question observation uses the question-home repeatable-read transaction, reads the question and current label
head together, releases the connection, then checks current provenance authority. For one compatibility page,
`A_R/R_R` are the two selected-Realm observations, `A_S/R_S` are the per-candidate Subject checks, and
`A_Q/R_Q` are each selected-question provenance chain. Successful calls use at most
`29 + 2*A_R + C*A_S + 2*A_Q` statements/control statements and
`14 + C + 2*R_R + C*R_S + 2*R_Q` examined rows. Memory is O(C). This compatibility port has no unscored phase
or cross-partition merge.

## Growth evidence

The protected Realm rank growth fixture remains a native integration acceptance. Its EXPLAIN must bind the actual
question identity before the prior generation and prove the complete index prefix above; selected-question reads,
their transaction controls and the standard question's provenance must be counted separately from admitted custom
question evidence. The installed `public_figure_realm_rank` publication trigger remains the score writer.
This derivation is a source bound. Measure the production plan before accepting the growth claim.
See [Search order and evidence](docs/realm-order.md#search-order-and-evidence) and
[Search traversal](../search/realm-rating-native.md) for the complete page contract.
