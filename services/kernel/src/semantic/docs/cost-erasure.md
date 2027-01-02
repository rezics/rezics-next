# Account erasure and receiving costs

[Kernel Semantic](../README.md)

Use the [shared notation and operation bounds](cost-model.md) when composing these costs.

## Semantic account tombstone effect

### Existing account-agent identity cleanup

- Touches: one exact Access account/agent source read and, when a derived Semantic agent exists, the existing
  account-agent subject/backlink keys and a single local label revision. Verified identities continue through the
  existing bounded reversal workflow; unrelated Semantic subjects are not enumerated.
- Bound: constant point reads and writes for an ordinary unverified account agent. Verified reversal retains the
  existing paged inbound-link bound; this effect adds no account-wide or subject-wide scan and makes no claim about
  all-role erasure or shared custody.
- Growth check: `test/semantic/agent-verification-reversal.test.ts`: `verification reversal growth stays flat across survivor in-degree`, scales `[64, 512, 4096]`; registration is covered by
  `test/semantic/work-module.test.ts`.

## Semantic candidate owner fence

### Candidate page and disclosure owner checks

- Decision: candidate owner reads use the candidate row's exact revision transaction when expanded, or the latest
  authored assertion transaction from the compact fact index when no candidate row exists. Both paths retain the
  same write-basis, account, audience, fence and erasure checks; missing owner evidence fails closed.
- Touches: one bounded batch resolving each returned proposal or authored compact candidate to its revision
  transaction, editorial principal and Access account primary key; direct Content disclosure checks use the same
  exact candidate and owner evidence.
- Bound: one additional statement for a candidate page with at most the requested page size plus one indexed
  candidate or compact-fact lookup, transaction join and account join per candidate; one additional indexed join
  for a point disclosure read. Rows are O(page size), independent of unrelated subjects and account count. No
  subject or history sweep is used.
- Growth check: `test/semantic/account-erasure-user-cases.test.ts`: `native T fences a live moderator private candidate overlay while retaining the communal subject` and
  `native T fences disclosed personal consent at the Semantic source before consumer catchup`.

## indexed local account erasure

- Touches: actual source/provenance transaction joins and same-home keyed role locators; one pending locator and
  exact owning row per continuation, followed by released-home account progress. Zone locators drain Access grant
  pages against the committed barrier through both stores and CAS-persist the returned cursor until role cleanup
  completes. The registered locator effect
  uses the actual participant fence, late-item and open-work protocols. No account-wide graph or payload scan.
- Bound: one pending locator, one unsettled receipt and at most one exact Context child key, or one empty routing-home key; all count within native ceilings of 100 raw keys, 64 KiB returned and 1 KiB per locator;
  fixed 4096-home routing discovery plus work proportional to this account's source records. Subject source pages
  compose mapping source/control collects and Source fence children, including hidden write_basis and outbox
  writes, before effects, and persist continuation so an affordable call finishes the native all-home walk.
  The Source budget includes the encoded service basis and history role field. Both the local minimizer
  and Source reserve 32 additional point keys for a mapping proof, including eight possible withdrawal
  roles and one overflow probe. The fence ordinal uses the indexed home expression `route / 16`.
  An empty workflow page uses 20 entry and progress keys plus 11 per home, including the three Access
  role probes. Seven independently sealed homes fit in a page.
  A [retained original gate](../account-erasure-source-gate.ts) needs a committed mapping effect and its exact
  receipt at the published job's active control home. Before and after the hold, fund six local points
  and four control points per claimed gate. The held Subject must still match the gate creator, transaction,
  job and epoch. Changed evidence or an open source hold leaves the cursor pending.
  Empty sealed homes charge a page/seek read then one hold and one transfer command; the independent terminal
  proof is walked after the page cursor. Permanent applicability,
  per-home receipts and delivery cursors survive process loss and workflow replay. Native growth captures all SQL
  and pools. A native job ID selects the account and T. A DBOS step advances one local page, a
  bounded Source transfer or one consecutive custody slot on the existing effects queue.
  Receipt, role, source, effect and late probes use exact keys. Partial indexes locate the first pending
  slot and distinguish grant and authored-field coverage without replaying the account's entire history.
  The separate ACK rechecks those proofs at the account fence.
- Growth check: `test/semantic/growth-account-erasure-local.test.ts` and
  `test/semantic/account-erasure-local-runtime.test.ts`; default composition is covered by `work-module.test.ts`.
  The owning contract retains historical-coverage, full shared-custody and final-ACK launch requirements.

### Locator receipt handoff

- Touches: [admission](../erasure-locator-admission.ts) checks each original against its present outbox event,
  native delivery and Source commit. A companion transfers only to that same birth's terminal receipt or
  durable work barrier. A singleton progress notice needs a current partition and neither a delivery nor
  a locator at its exact position. An inline completion needs its paired present event and complete delivery.
  Existing workflow custody, partial pages and scheduled continuations remain with their workflows.
- Bound: at most 128 slots per Effects slice. After receipt insertion, at most three statements confirm
  delivered births, open outstanding primary barriers and transfer eligible receipts. Each slot has a fixed
  set of indexed probes by workflow or source coordinate, including the first locator at a delivery position.
  Keep absence checks correlated inside the guarded update. Hashing unrelated history for each disjunction
  makes a fixed slice grow with the whole queue. Replay repeats the proofs and rechecks mutable receipt state.
- Growth check: `test/semantic/subject-page-publication-relay.test.ts` measures mixed admission and replay
  against 256, 1,024 and 4,096 unrelated entries per table at one home. A separate serializable probe checks
  for table-wide read predicates on dense history. The relay keeps its normal transaction isolation.

## Distinct origins in the erasure Source directory

Subject creation captures the Subject, revision, facts, identity mapping and home gate by the
locator's partition and erasure key. Their generated keys increase across all homes. Source
uses a home-first lookup so independent creations acquire read predicates on their own home
ranges. A key from another home yields an absent native record.

Terminal Fact erasure uses the logical store `fact` in its exact
mutation authority. The deferred removal trigger receives that store as an argument and
records the same store, source home, erasure key and native transaction in the disposition.

Subject, revision and Fact each have one unique erasure index on
`(route / 16, erasure_key, route)`. The route determines the home, so this preserves uniqueness
per route. Capture and [local lookup and Source readback](../account-erasure-stores.ts) use the home
and erasure key as an equality prefix and retain the raw route bounds for pruning. Even if the
same key occurs on different routes, the prefix spans at most sixteen rows, including on a hot
home. A miss never proves removal. [Revision minimization](../retention-payload.ts) keeps the
exact supplied route interval for terminal account cleanup. Ordinary withdrawal retains every Fact.

Fact writes enter through `semantic.fact`. Its statement transition tables process term
heads and canonical name changes for the whole write statement. Physical route leaves
require parent-only write enforcement, including protection against direct leaf truncation,
and qualification of mixed reads, writes, replay, erasure, vacuum and index build costs
at a scale larger than cache. The [ISBN lookup](releases.md#find-editions-by-isbn)
seeks active Global selections across all routes. Measure its seek in any proposed
physical layout for `semantic.search_selected`.

The physical `erasure_locator` queue minimizes one account/role/physical record. It is not the
identity of a Source delivery. `erasure_source_record` retains every authentic transaction and
source-position pair at each native delivery position. Its generated `origin_key` encodes that
nullable pair as `transaction/position`; UUID and bigint text contain no slash. The key does not
allocate a transaction, position or epoch. In particular, two transactions delivered by the same
native command remain two directory rows. The existing source commits and write bases retain
their separate native epoch/position associations.

Only `write_basis` locators enter `erasure_locator_source`. Both [independent contribution
checks](../adopted-contribution-evidence.sql) and [retained position recovery](../../../db/semantic/schema.sql)
specify that store when seeking by partition and source transaction. The index covers every
role and state, including minimized bases and rows with a null source transaction.

A fresh pending locator adds a primary key, a delivery entry and a pending-work entry.
A basis adds the fourth entry. On first expansion into empty keys, the [single-label and
keyword Book cases](../../../test/semantic/book-canonical-birth.test.ts) have 15 and 23 locators
with one basis each. Their locator index entries fall from 60 to 46 and from 92 to 70.
Compact creation writes no scalar locators. These savings exclude conflicts, heap rows
and the independent Source directory.

The Source cursor orders `store, record_key, role, delivery_position, origin_key`. Detail and
refresh read the exact directory origin, independently of the queue's most recent provenance.
A physical row's completed minimization does not prove both origins' shared custody: the reader
requires the exact transaction, role and source position, refreshing that origin when absent.
Older inherited roles can carry the later delivery position in their stored key. The reader keeps that
key and checks the shared position against the transaction's write basis, Source or Identity commit,
or the retained Source record captured from its write basis before minimization. Refresh records
the proven position in the pending shared obligation. Each lookup costs at most six indexed probes.
Local holds, page keys and terminal traversal carry the discriminator. Existing transfers whose
origin was never stored are unavailable; current locator state cannot reconstruct their proof.
Sealed replay seeks an existing origin through its transaction/position index. A new origin at
a sealed account is refused. Rolling the migration down refuses to collapse distinct origins.

- Touches: each directory insert maintains its primary key for ordered traversal and one
  origin-replay index. Same-origin conflicts still perform their actual conflict probe. Each raw
  Source seek returns at most one full origin; detail and native hold verification use its full
  key and separately probe exact shared custody. Refresh adds one exact directory lock before
  the existing minimization command. Failed, repeated and rolled-back work retains these touches.
- Bound: the discriminator adds at most 57 UTF-8 bytes per stored or transferred key, including
  the nullable historical cases. It is present in the directory primary key, generated
  value, raw/detail projections, cursor digest, hold and page/terminal writes and comparisons.
  The replay index additionally stores the authentic transaction text and source position. Each
  nonempty page has one origin. EOF uses the separate empty discriminator. These reads and
  writes add to the complete original pre-I/O charge.
- Growth check: `test/semantic/identity-search-receiving-provenance.test.ts` retains both genuine
  command orders and rollback of attempted native provenance. The appended native case in
  `test/semantic/subject-erasure-source.test.ts` requires both equal-delivery origins through
  actual sealed traversal, shared custody and native holds; it also requires exact sealed replay,
  wrong-position/new-origin refusal and rollback of the rejected source commit/write basis.

## Outbound link custody

An outbound membership has one slot for its `(route, subject_id, context_id, property,
filter_value, statement_id)`. Renaming or remapping a target, withdrawal and restoration
keep the same physical erasure key for that assertion. Even an absent row with no incoming
roles rejects a different slot. A new independent assertion needs a new statement or
proven physical retirement with its own removal receipt. A missing row alone cannot
discharge a predecessor's erasure obligation. Inverse addresses keep separate custody.

[Copy capture](../../../db/semantic/schema.sql) compares the slots on update without a
lookup. A role-bearing insert probes one exact membership for the receiving key before
attaching roles. A competing outbound insert must roll back together with its role writes.
Empty role lists skip that lookup. Deferred capture still handles the native basis, later
inherited roles and the exact first-install receipt rules.

For a single membership receiving `R` updates in separate transactions with `r` explicit
role pairs each, budget `r × R` copy-role writes plus independent Source deliveries and
shared obligations. One physical key may reopen a completed locator. Each transaction
and source position still needs proof. Mapping retains its eight-pair union limit.
See [link copy coverage](../../../test/semantic/link-copy-capture.test.ts).

## Receiving capture of both command write bases

The funded receiving trigger reads the job's original write basis and the distinct native
command's write basis. Each retains its own principal, delegation bytes, transaction, source
position and `erasure_provenance` row. An absent original basis does not skip the native basis;
a shared original/native transaction is visited once. The post-fence planner arms separate
nullable locator-count/byte operands for each basis. The deferred body compares both again.
A basis appearing, disappearing or changing its funded projection after planning aborts the
whole transaction, including the effect receipt, pending event and attempted origin writes.
Other, unfunded capture callers retain their existing behavior.

`searchReceivingCaptureCost(copies, sources, originalBasis, nativeBasis?)` exposes the
conservative deferred reservation subtotal. Omit the fourth operand when the native and
original transactions are the same or there is no native origin. Pass null for a distinct
native transaction whose basis is absent. A present operand contains its exact bounded
`{locators, bytes}`. This is not a whole Source or ordinary preparation quote.

- Touches: one additional indexed `write_basis` point per distinct native transaction in both
  the planner and deferred body; native provenance upsert and all actual actor/delegation
  locator calls, their existing locks, conflict probes and triggers. The pending event stores
  both nullable native operands. Repeated events repeat the reads, reservations and validation.
- Bound: all eight axes remain explicit. The additional deferred native copy EOF, source EOF and basis probe reserve
  `{candidateKeys:0,nativeRows:3,identityMetadataRows:0,nativePoints:3,witnessKeys:0,statements:3,bytes:256,emptySeeks:3}`.
  A present native basis with L locators (0–5) and R bounded requested-by bytes (0 or 92) adds
  rows/points `2+9L`, statements `2+8L`, bytes `512+R+2816L`, empty seeks `5L`, with zero
  candidate/metadata/witness axes for this operational body. The planner separately prepays
  its real basis SELECT and arm UPDATE, including a 512-byte arm bound. Failure retains
  reached reservations and rolls SQL back. The complete origin, index and control derivation also
  accounts for these reservations.
- Growth check: the new native-basis unit regression independently enumerates all eight
  reservation axes, separate and shared transactions, absent original basis and refusal before
  arming. The native regression uses real executor write bases and delivery for two actor
  origins, plus superseded pre-fence planning and atomic rollback. Its generous isolated
  physical ledger cannot establish authentic Source funding. Exercise the original Source frame separately.

## Receiving capture of both copy origins

The post-fence planner traverses complete indexed copy prefixes for both the original
and distinct native command transaction. It gathers those copies before carried source
roles, retaining both authentic origins when an account/role occurs in both prefixes.
A shared transaction is traversed once. The deferred body repeats the same complete
prefixes and verifies their aggregate count against the armed operand before dispatching
any additional locator. A late copy aborts the actual command transaction. Source-only
collisions still refuse until complete Source support/copy closure is available.

- Touches: each actual planner keyset seek, including each EOF, is independently prepaid.
  Every visited copy prepays its locator body, directory/index/trigger work and 512 bytes
  of planner origin bookkeeping. The deferred loop uses the actual copy transaction,
  preserving equal-delivery distinct origins. Failures retain attempted reservations.
- Bound: `copies` in the deferred cost function is the complete aggregate over both
  distinct copy prefixes. The fixed six rows/points/statements cover budget read and consume,
  partition, the original copy and source EOFs, and the original basis probe. A distinct
  native origin adds its own two EOFs and basis probe. Each visited copy/source role
  reserves rows/points/statements/bytes/empty-seeks `11/13/10/3328/8`, including an indexed
  lookup of an inherited transaction’s position in its write basis, Source commit or Identity native commit, plus the
  planner's separate 512 bytes; the event adds 1024 planner bytes. Candidate, metadata
  and witness axes are zero for these operational bodies. The complete original preparation
  quote also covers the other work in the Source invocation.
- Growth check: new planner-unit assertions retain 17 overlapping roles per origin,
  all-eight-axis arithmetic, shared-origin traversal and pre-arm funding refusal. New
  genuine-command regressions require complete 1/10/100 copy capture and a late native
  copy to roll back receipt, pending queue, locators, copies, provenance, source commit
  and write basis while prior original origins survive. Their isolated generous ledger
  is not the original Source frame, unrelated-data growth or configured factory proof.
