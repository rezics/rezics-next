# Protected Realm rank source

[Kernel Rating](../README.md)

For a complete ordered Search page use [canonical scored and unscored traversal](#search-order-and-evidence). For a protected score-only page use the bounded compatibility API below. [Order costs](../cost-realm-order.md) distinguish the two paths.

Private Realm numbers stay outside the common Search index. The scored-only
`createRealmRankSource` and `RealmRankSource` in
[realm-rank.ts](../realm-rank.ts) use the production `{ pool, access, tokens }` dependencies and expose
`page(actor, { realmId, questionId, partition, sort: 'score_desc', limit, cursor? }, { deadline })`.
All rank reads use [snapshotReadActor](../../access/check.ts) to preserve the frozen reader that carries
native credential evidence. A copy cannot supply that evidence. Each selection checks current authority.
The factory performs current Realm authorization itself,
then checks every consumed candidate through native subject Access and current identity before release; an
unreadable or redirected subject contributes no returned figure. Missing or denied Realm returns `not_found`.
Unavailable authority, data or moved homes fail closed.

## Search order and evidence

[Search](../../search/realm-rating-native.md) composes `createRealmRatingNativeSource` with Rating's
`createRealmRankOrderSource`. For standard catalogue order use its [catalogue reader](../realm-rank-local.ts).
Its [single snapshot inventory](../realm-rank-local-homes.sql) requires the active, co-located
`core.partition_coverage` singleton even on an empty catalogue. The generation proves placement.
The complete union of occupied Semantic and retained publication homes independently binds position,
epoch, publication and canonical coverage revision. For an active prior require settled name coverage
on every occupied home, reject pending published scores and prove retained-only prefixes empty
independently of the continuation. Missing placement at admission selects the routed reader.
Loss within a local seek refuses it. Either mode or placement changing invalidates the continuation.

Standalone local reads bracket each window with fresh selection and inventory. The installed
[private Search page](../../search/realm-rating-native.md#complete-co-located-source) brackets the
entire operation instead. Each window still reads current Realm identity, question, prior and complete
inventory in the same bounded repeatable-read snapshot as the order and routed exact proofs.
The [compact inventory](../realm-rank-cut.ts) hashes the same ordered union and packs membership
for the local walks. Point positions come from that snapshot. Both local indexes read one relation
apiece. Predicate and final disclosure stay with Search. See
[work and write costs](../cost-realm-order.md#co-located-standard-catalogue).

On the routed path Rating supplies selected-question observations, the complete scored opening
(`readScoredCanonicalHeads`), single-home refills (`readScoredCanonicalPartition`) and name/ID candidates with complete figure proofs
(`readCanonicalPartition` and `readUnscoredCanonicalPartition`). Semantic's `subjectSource.canonicalNames` supplies current population
observations and bounded name/ID seeks independently of background ID-key inventory. Missing or stale
canonical coverage yields `index_not_ready`, even on an empty page. Search owns the finite cross-partition
merge, predicate evaluation, text/analyzer/Boolean semantics, current disclosure, admission,
useful-page accounting, public response and signed outer cursor.
The required scored order is score descending, canonical name ascending (missing last), then subject ID ascending;
the unscored phase uses that same name/ID order. The compatibility `page` retains its score/UUID-descending order.

The native observation binds the selected population, question measurement identity, revision, publication digest
and explicit provenance (Global or the owning Realm), current Realm authority/revision, prior eligibility and
publication generation, the population home's epoch/position and the canonical population observation.
The [Realm identity](../../community/realm-read-identity.sql) binds the exact head, active state, visibility,
Context and decimal lifecycle version in both live and durable evidence. Removing and restoring the same head
invalidates the previous selection, even when the durable comparison omits the population home position.
Routed reads reobserve all this evidence before and after a complete opening, single-home refill, partition
inventory or single-home figure proof, including empty requests. Within the opening, each seek checks current Realm and
question authority and prior state on both sides of its own bounded transaction. That transaction validates
local ownership, position, generation and coverage. Rating releases the pages together only after comparing
both full inventories again. A changed caption, lifecycle, prior, publication or source home restarts the read.
Denied Realm or question provenance fails closed. After that check, [one fresh statement](../realm-rank-prior.sql)
observes the population home, pending work and optional prior together. Home epoch and position, active
prior epoch and prior generation remain distinct. Missing or moved homes refuse the selection.
Retired questions cannot supply new observations. Pending population work cannot prove eligibility, including an
empty scored set or an inactive prior. Exact figure proofs preserve score zero and withhold below-threshold figures.
Canonical observation homes include each occupied native Subject partition's committed generation and source-home
epoch/position. `semantic.subject.canonical_name` follows the current native label head in language order, with
missing names last and UUID ascending ties; the native expression index supplies bounded partition-local seeks.
Term head changes and privileged fact minimization/removal refresh this key in the same transaction. Native
population counts and generations extend `semantic.partition_subjects`; they do not introduce another catalogue.
The partition frontier includes internal hidden/redirected candidates: it never grants Subject read access.
`readCanonicalPartition` reobserves the selected Realm/question and complete native figure evidence even for empty
reads and inactive priors. It returns raw rows including any scores. After scored exhaustion, the
standard-question [unscored seek](../cost-realm-order.md#unscored-canonical-seek) uses certified adjacency
within a home to omit scored runs under the same active prior. Both paths require Search’s current Subject
disclosure and complete predicate. No rank boundary grants access or extends a public continuation.

Native reads restart on any population-home position change.

Eligible selected questions use the released integer vote range (0–20 inclusive); custom means and
scores use that question's stored units, while the standard question retains its 0–10 display units.
For standard selection, [one question point](../realm-rank-standard-question.sql) binds the routed home
epoch and position, definition, caption and lifecycle. A change elsewhere in that home can restart the read.
On the installed native path, [Global preparation](../../semantic/standard-question-preparation.ts) can read
the active Context on that same route when the returned ID is the standard question and its Realm is null.
Rating validates the home and definition before any grant can release the metadata. Missing active evidence
denies the request. Each selection still makes a fresh Global decision and reads the population prior last.
Unsupported readers select separate preparation before dispatch. Neither path retries a failed observation.
Other selections and the scored-only compatibility page use `readVisibleRatingQuestion`. Each path releases
metadata before checking Realm readability for Realm questions or `definitions:read` otherwise.
It returns `ratingQuestionView` as `question`, including Realm provenance and meaning when present.
Standard and Global-authored questions may select a private Realm population under their existing
`definitions:read` authority; Realm-authored questions must match that Realm, and every caption, provenance or
lifecycle publication change restarts the compatibility cursor independently of measurement identity.
Out-of-range scales return `invalid_request`; absent or denied questions return `not_found`. Global remains
invalid as a Realm selection. Question revision, grain and exact scale are frozen with both publication and
its same-question, same-Realm prior, included in the ordered index prefix and cursor binding. Changing a
measurement requires a new question ID: mutating an existing definition with retained votes withholds its old
ranking rather than reinterpreting those votes or borrowing another scale's prior.

## Exact Subject sets

For one private finite-set operation use [`withFigureScope`](../realm-rank-figures.ts) with the selected
Realm, standard question, verified reader and original deadline. Selection runs before the callback can
enumerate the separately authorized set. The callback receives the live selection `basis`, a separate
`durableBasis` and a request-local `read`. Await exactly two sequential reads of the complete set of up to 256 distinct
routed Subject IDs, including two empty reads for an empty set. Stage projection privately between them.
The [keyed read](../realm-rank-figures.sql) returns proofs in input order. Both per-set digests must agree
even if caller or query order differs. Search still checks Subject names, security revisions and disclosure.

Only a prepared Collection observation with complete change coverage can compare `durableBasis` across
requests. It excludes the two home positions while retaining their partitions and epochs, reader and
Realm binding, exact question publication, prior presence, raw activity and epoch, identity, generation
and eligibility. Closing selection compares this digest in addition to the full live evidence. Both use
the same reads. A matching digest cannot prove uninterrupted coverage. Require the separate change
journal and lineage checks, including changes repaired between turns, and fresh authorization each time.

Only trusted native read code may run inside this callback. Retain no private rows, errors or reader
outside the operation. Closing selection rechecks authority and evidence after the callback, including
on failure. Only the resolved operation can supply a response or input to a later commit. A new turn,
retry or resumed request must admit its own reader. The standalone `observeFigureScope` and
`proveFigureBatch` remain available for separate reads with fresh selection on both sides of each proof.

Single-home and batch proofs check the stored score and canonical name against the exact figure and Subject.
Count, mean, prior epoch and generation, revision, publication instant and question identity must agree
within the publication. Deactivation advances generation without advancing the epoch. An intact earlier
generation supplies no current score. A missing rank for an eligible figure, pending work or contradictory
publication evidence withholds the result. Zero is a score. Four votes supply no figure.

## Scored-only results

The compatibility result is `{ question, candidates, next }`. Each candidate contains `{ subjectId, count, mean, score, priorEpoch,
revision, asOf, updating }`, in the selected question’s units described above. Only threshold-ready, actively scored figures in
the selected population's current prior generation qualify. No unscored tail, suppressed counts, histogram,
total, scanned count, raw position or readiness estimate is returned. Zero mean and score remain valid values.
Equal scores use subject UUID descending. A full consumed batch may return a continuation followed by an empty
terminal page. Disclosure filtering can shorten or empty a page; the reader never refills it.

## Publication and convergence

`rating.realm_rank` is a private, subject-home ordered projection maintained by the native publication drain.
`applyRatingChanges` marks custom Realm snapshots pending as well as standard snapshots; custom Global totals
remain separate and never supply a Realm prior. `createRatingWorkModule` installs the existing drain effect and
`resumeRealmRankPublication` startup seam. Retained custom totals are marked for epoch checks by migration;
startup resumes those checks and existing durable republish work, without another membership or repair workflow.
The existing `public_figure` table carries internal custom Realm publication envelopes in its half-unit arithmetic,
with the frozen question identity; those envelopes emit only `com.rezics.rating.realm_rank.changed.v1` containing
keys and revision, never the public-figure event or Global public transport. Custom reader numbers multiply that
internal representation by two. The standard publication, public events and Global source keep their units.
The publication transaction maintains it through `public_figure_realm_rank`; migration installs the trigger and
backfills eligible retained figures under a write barrier. No external consumer, new queue or asynchronous copy
lies between figure commit and rank visibility. Votes, eligibility and membership jobs, identity repair and erasure
continue to use that publication path; this increment adds no separate convergence, repair or erasure workflow or outcome claim. Rank
freshness is exactly the existing figure freshness bound, rather than a new synchronous vote guarantee. A pending
publication retains the last eligible published snapshot. Epoch changes exclude old-generation rows immediately;
the existing durable republish pages admit new-generation rows as they converge. An inactive prior admits none.
`updating` reflects the selected population's native pending jobs or that figure's pending publication; `asOf`
stays at the published snapshot's applied time. These observations do not claim to expose an uncommitted repair
or every worker backlog. Empty/suppressed figures supply neither ordering keys nor a continuation position.

Native erasure pages retain revision-only destination fences and stay outstanding until their exact
standard-question figure/rank publications commit; ordinary membership removals retain existing semantics.
The fence stores only the exact contribution key and highest removed revision, without units, counting keys or
vote timestamps. It shares the component command's serializable transaction. Old vote and re-key delivery,
including allow-missing re-key delivery, cannot recreate a physically erased contribution at that revision or
earlier. An erasure delivered before its vote still commits the fence. Identity removals already retain explicit
null contribution rows with ordered revisions, so late original-position events cannot restore an alias score.

Erasure uses its existing page witness and aggregate effect as the retry authority. After components and native
population-total deliveries commit, the effect drains only that page's exact standard-question figure keys and
checks that their pending marks have cleared before acknowledging the native page. Interrupted publication or
acknowledgment retains the witness; replay recovers it even if component work is already applied. The existing
terminal status therefore includes figure/rank convergence for newly applied erasure pages. This does not retrofit
already acknowledged erasures or recover deliveries removed before installation of the revision fence.

Retain native source epoch/position frontiers for membership, eligibility and vote/segment delivery;
finish a population transition only after its committed pages have reached the shared aggregate consumer.

Membership frontiers live in the voter home, keyed by voter and Realm, and eligibility frontiers by voter. They
survive removal of the membership row. A delayed old join, leave, suspension or reinstatement cannot reset a newer
transition. Target homes retain a frontier per voter/question/population/target, including after a removal; native
source epoch and position order lifecycle changes independently of the vote revision. Within one source command,
counted revision orders replacements. Delayed additions cannot resurrect departed votes, and old removals cannot
undo a rejoin or reinstatement. Segment additions preserve original vote times for controller winner selection.

The default worker receipts each source page by transition and cursor, replaying its exact committed data and
source position after a crash. After releasing the voter command it invokes the same aggregate consumer used by
the durable relay, including population-total receipt/acknowledgment. The native page checkpoint advances
only after this delivery succeeds. Terminal settlement therefore follows every page's component/total delivery; replaced
jobs retain the existing begin-before-finish pending accounting. Figure/prior publication remains asynchronous.
Search must preserve each candidate's published `asOf`, revision and prior epoch during convergence: an eligible
published snapshot can remain visible while updating. `population_pending`/aggregate `updating` describes segment
work, not a completed rank publication or an atomic Access/rank snapshot. An ended prior immediately admits no
candidates. A denied viewer loses access independently of this work and cannot use a saved continuation.

Every continuation is signed with the native token keyring and additionally encrypted so withheld candidate keys
cannot appear in its payload. It expires after 15 minutes and binds Realm, exact question revision/grain/scale, partition, sort, limit,
verified credential authority, home epoch, rank source generation and population prior generation. Rank generation
changes atomically with eligible published rows, never with changes confined below threshold. Every request
reauthorizes the Realm, observes the current prior, reads one candidate batch, checks disclosure, reauthorizes the
Realm and reobserves prior and rank generation in fresh physical observations before release. Changed generations
return `invalid_cursor`, including on the first page if publication races it. The reader does not claim an atomic
snapshot of independently homed Access and rating data.

Complete Search row, statement, transaction-control, memory and ordered-index bounds are derived in
[cost-realm-order.md](../cost-realm-order.md). The following Operation Cost applies only to the scored-only
compatibility `createRealmRankSource.page`.

## Scored-only page cost

- Touches: exact population-home prior and subject-home generation keys; the equality prefix
  `(partition_no, question_id, population_id, question_identity, prior_generation)` of `realm_rank_score_idx`, then the strict
  descending `(score, subject_id)` seek; native Realm and subject authority/identity probes.
- Bound: `limit` is 1–100. One candidate query reads at most `limit` rows and releases at most that many figures.
  At most `limit` current subject checks, two selected-Realm checks and two question authority/key reads run. Both prior reads and generation reads are
  point operations. Each consumed rank row adds one exact figure-key probe for its pending mark, and each prior
  observation adds one population pending-jobs probe. There is no candidate lookahead, refill, cross-partition candidate scan, aggregate read,
  history replay or population expansion. B-tree descent grows logarithmically; authority retains its existing
  bounded native cost. Each Realm question authority check adds one current provenance-Realm read. Publication adds one exact rank upsert/delete and at most one generation upsert per figure.
  Prior checks sum at most sixteen population-home shards after an anchored question-key read. Custom publication
  reuses pages of at most 500 subject snapshots, each summing at most sixteen shards; prior republish traverses
  `(question_id, population_id, target_id)` by its existing indexed strict subject keyset, at most 501 rows
  including lookahead. Total republish work is linear in rated subjects; no candidate scan supplies a page.
- `test/rating/realm-rank-question.test.ts` adds distinct questions/scales through native vote workers,
  threshold suppression, independent priors and generations, question authority and cross-question cursor replay.
- Membership/eligibility delivery adds one indexed frontier upsert per source event and per changed target key,
  with no population, membership or history scan. Pages remain at most 100 votes and 101 populations; aggregate
  commands remain at most 100 changes, 16 component shards per figure and the existing population-total bounds.
  Source page replay uses one exact native receipt; terminal settlement uses the existing exact population receipts.
  Retained frontier storage grows with distinct delivered keys, including withdrawn keys; delivery cost does not
  grow with their unrelated history. These are declared bounds, not measured physical growth proof.
- `test/rating/realm-rank-membership.test.ts` covers existing votes joining, leaving, rejoining, prior/threshold and
  rank-generation changes, terminal pending, unchanged Global, immediate denial and replayed native old pages/votes.
- Erasure touches: one exact revision-fence upsert per removed contribution, bounded by the existing 100-vote,
  101-population page. Figure work groups exact subject keys by home/population in batches of at most 100; each
  figure sums at most 16 components through the existing prior capture and publication transaction. A final exact
  pending-key probe gates acknowledgment. Total work is linear in affected keys; B-tree probes grow logarithmically.
  No unrelated figure backlog is scanned. Existing prior-epoch checks and delivery recovery retain their native costs.
- Focused outcomes: `test/rating/realm-rank.test.ts` exercises native votes/default workers, threshold crossing,
  signed continuation restart, current candidate withholding, clear and membership withdrawal, unauthorized
  access and unchanged Global figures. `test/rating/realm-rank-repair.test.ts` connects native repair receipts to
  both rank homes, reorders/replays effects and withholds old source positions using the documented producer seam.
  `test/rating/erasure-status.test.ts` uses native Auth account deletion, interrupted component/acknowledgment
  delivery and late vote/re-key replay to check threshold removal before terminal status. Verify [installed repair](identity-repair.md)
  and its complete lifecycle separately, including physical costs and final disclosure.
