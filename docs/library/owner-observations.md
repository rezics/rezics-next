# Build a complete observation for an owner filter

[Owner predicates in shared filters](owner-queries.md)

This is a physical design for evaluating private facts over an admitted population. It defines the proof required before a plan can run.

## Native candidate support and complete observations

Adopt the independently compared [current investigation](../research/library-owner-index-observation-current.md) and
[deep investigation](../research/library-owner-index-observation-deep.md) as evidence for this plan. Their earlier
source inventories are historical, not API, database, query or native acceptance. The smaller structural directory
below resolves their physical alternative; exact schema, indexes, transaction design and ABI require native
specification and proof before costly runtime implementation. This adoption activates no plan or release.

### One structural directory over native truth

Maintain one private OWNER candidate/support directory shared by Everything, state, Continue, Liked and admitted
arbitrary owner queries. One canonical candidate key has bounded ORIGINAL-support scope ranges and inverse access
by original/scope. Scopes cover family presence, needed accepted predicate dimensions and seek extrema. Summaries,
first/last counts and ordering locators are access metadata, never fact/pin payload, permission or per-fact witnesses.
Prepared rows are quota-bound query results, not per-built-in subject lists. Do not extend `canonical_source_fact`
or entry-specific built-in reference witnesses into a second fact database.

Choose structural rekeying rather than adding canonical columns to every native fact: epoch work rekeys bounded
structural support ranges, never millions of original session/copy records. Native predicate indexes remain
anchored by owner, original, family, accepted dimensions and exact fact IDs. A structural state-winner ordering
index may retain the needed native sequence locator; exact predicate values and pins always come from native truth.
Canonical ID/order seeks must yield `[c,z]` for stored `[a,c,z]` with `a→z`, not first-seen deduplication.

Resolve state order including clears before testing the requested state. A fresh same-value write can
change the winner. Undo takes a new sequence and preserves dates and pins. Labels union across originals
with current live same-owner parents; they need no profile and support no state siblings. Parent deletion records
one parent/range invalidation atomically, without synchronous child fanout; bounded inverse repair covers children.
A parent point rejects stale positives but alone cannot prove complete replacement or absence.

Live entry, retained session and retained copy accepted pins support every relevant sibling, including empty states.
Maintain first/last pin-set support and bounded descriptor expansion proactively, including tuple-to-opaque-reference
recognition. For unmaterialized private presentation only, seek the lexically smallest CURRENT supported digest
CONTAINING the requested state. A digest containing only other states is insufficient. Materialized headers and
completed public generations retain accepted meaning; owner rename wins. Labels/trash support none. Arbitrarily
large distinct scopes or descriptors require bounded retained work, not a claim of constant fanout.

One million sessions on a subject requires native indexed EXISTS/top-one and then the next structural supporter,
not history sorting/counting, raw-session deduplication or an alias sweep. Accepted profile/lifecycle prefixes and
actual activity order must match the seek. All holding qualifiers constrain the same native copy; omitted
qualifiers remain valid through matching indexed paths without scanning unselected prefix values. Keep separate
copy/session identities, exact SQL timestamp precision, active-session ID tie order and sparse BASIC session values;
do not enumerate units/history for display or invent unknown historic activity.

Everything retains the full independent state/label/session-history/holding union. Reactions support only the
always-logical private Liked, including empty 200. Continue uses the chosen pin's active ROLE or an independent
accepted active session; a newer nonactive state defeats an older active state without vetoing that session.
Maintenance must precede the first Continue GET or Everything visit; GET starts no work. Completing the displayed
active session exposes the indexed next one; terminal session activity may still raise subject activity.
Candidate activity from withheld originals is only a discovery bound and cannot order visible results.

Retain potentially qualifying originals even when currently withheld or excluded. A positive needs current native
support AND original AND terminal admission. A readable terminal, cached eligible count or one remembered positive
cannot prove completeness. Loss of the last readable alias invalidates the whole affected query; restoration behind
a frontier requires indexed repair too. Settled eligible-support/order access is bound to covered observations and
revalidated native truth, never cached permission or a repeated per-page walk of every alias.

### Selective dependencies, bootstrap and finite preparation

Use private per-dependency monotone change positions, indexed dependency-to-prepared-result registrations and
retained coalesced old/new affected-input repair work. The delivered broad `readOwnerFactVersion` is only a
same-snapshot native mutation alarm/commit fence: it proves no bootstrap, epoch, negative result or selective
invalidation by itself. Keep its full changed-row hooks and charge each actual row mutation separately.

Expand saved shared Filter ASTs before collecting the COMPLETE closure: NOT, currently false/excluded branches,
population/membership, accepted meaning, identity, order, selected public inputs and foreign dependencies. Reuse
shared Boolean semantics and catalogue unknown under NOT. Record old AND new keys, removals/zero crossings and
same-value sequence/order changes atomically with native facts. Retain removed locators and parent/range work until
all relevant live consumers cover them or expire; high-water positions alone lose intermediate affected inputs.
Private keys stay private and never enter public logs/indexes. Route affected results through indexes, never a scan
of every definition or a broad-head rebuild after unrelated changes.

Direct indexed plans run only where physically examined work fits existing bounds. Other supported legal Boolean,
saved, negative or ordered shapes retain finite indexed input frontiers, settled ordered results and behind-frontier
change custody. No global owner enumeration/sort on a request, unlimited refills, repeated full restart, successful
empty chains, never-ready legal input or population cap of 4096. Everything's ordered candidate index may give its
first useful page when its covered ordered frontier proves that page complete, without complete owner enumeration.
Unsupported shapes reject before enumeration;
missing producers cannot silently narrow the original first-public capability.

Native family bootstrap and concurrent writers share an indexed frontier/CAS boundary. Covered-side old/new deltas,
including behind-frontier insertions, apply once; uncovered inputs belong to the later page. Commit page effects and
frontier together so retry cannot double-count. Final activation shares that writer boundary and cannot lose a
concurrent creation. Quota-bound registration/activation serializes on native owner control, and writers atomically
invalidate affected queries. Parent-wide dirty ranges and epoch changes keep their own coverage gates.

Read native facts and the broad alarm in the same caller-owned RR snapshot. A second read inside that SAME old
REPEATABLE READ cannot observe a later commit. Completion needs a new current observation/serialized native CAS
covering dependency cuts, bootstrap and published epoch; a stale completion cannot replace newer work. Reauthorize
and recheck relevant owner/original/terminal/public/foreign safety around disclosure. A reduction repaired and ACKed
during the request must still be detected. Serialize the actual activation/writer boundary in the native SPEC;
this prose does not claim an implemented lock protocol or global cross-home snapshot. Release each home before
another home/engine checkout. Ordinary complete selected-state/native empty seeks differ from directory
unbuilt/moved/unsequenced readiness; a missing broad head alone proves neither empty nor nonempty.

### Shared operational, identity and disclosure producers

Accounts owns the additive Core fenced event-free owner operational transaction plus atomic durable intent and
its native specification. `runCommand`/`noEffect` and live-CommandTransaction `shareAccount` are not substitutes;
ordinary WorkClient enqueue after commit loses atomic intent custody. Never fabricate an Actor/CommandTransaction,
coordination writes hidden as noEffect, dummy event/receipt, local Core bypass or another queue/process/engine.

The adopted producer uses SERIALIZABLE, the current deadline/contention retry and existing command gate. Request
mode uses actual Access admission and current-T finalization; work-step mode has no Actor and retakes partition
and up to two current active/unfenced account FOR SHARE fences. No receipt, event, write basis or position advance
is permitted. `enqueueIntent` uses pinned DBOS `enqueueInTransaction` on the SAME pg client as the derived row:
no separate intent table, relay leg, new queue or held second connection. DBOS recovers work; only terminal workflows
expire. The consumer owns uniqueness via `INSERT ON CONFLICT DO NOTHING RETURNING` and enqueues ONLY when created,
with deterministic workflowID, no deduplicationID and locators-only input under shared-history custody.
The actual API belongs solely to [Core's operational contract](../../services/kernel/src/command/README.md#operational-transactions).
Its executor and frozen contract are now present in inspected source; Library consumer binding, native preparation
transactions and their full custody proof remain REQUIRED pending implementation. This does not activate Members.

The ONE existing Library identity participant `library-private-follow-counts` covers EVERY Library canonical
record, including OWNER candidate/support directories, follows, support, totals and concurrent first-apply rekey
custody. Preserve that identifier; no third participant or independent ACK shortcut. Follow-count completion alone
is incomplete.
The [shared native epoch contract](../../services/kernel/src/semantic/identity-epoch-contract.md#complete-library-canonical-coverage-under-the-fixed-participant)
owns the receipt ABI: ACK covers every prior OLD removal, NEW addition, candidate/support change, pending/published
fence and first-apply obligation, bound to exact native transactionId AND component/job/epoch/version/scope.
Current terminal/account/source fences and stale destination rejection apply in the actual effect transaction.
First apply before the gate must enter retained rekey custody; after it, reject/retry current truth or durably
retain responsibility. Source commit before registration cannot fall between enumeration and publication.
Local effects ACK only after durable receiving-control custody; final native barrier/deferred guard is at real handoff.

Consume source-scoped concurrent identity currentness: no global active marker or universal list/page gate.
Observation, publication and cursor currentness cover the ACTUAL source and COMPLETE query dependencies, including
excluded and order originals. A finite unchanged owner source must progress under continuous disjoint identity jobs;
a genuinely all-group catalogue may wait on its broad dependencies without stalling unrelated sources. Changed
relevant basis restarts the existing signed cursor; no guessed vector, new crypto or caller certificate.

The [semantic owner specification](../../services/kernel/src/semantic/identity-epoch-contract.md) owns the exact
partitioned changed-group capacity/job/epoch protocol: disjoint jobs run concurrently, busy only on overlap, with
symbolic P and independently progressing partition reclamation. Its scoped concurrent closure, Performance cost
confirmation and coowner review remain required before new types/runtime; existing serialized types are superseded.
Library adds no schema/ABI or duplicate protocol. Births stay source-local; immutable complete group inputs and
native custody remain required, never an inferred readiness or ACK.

Inside a filtered page, mapping joins existing batched owner/epoch/control observations and source candidate points:
TWO probes per page, never per ID, with no extra RR/client/control statement. Existing 12 statements/backend or
8+4R composed ceilings still govern. Standalone same-backend mapping uses one coherent RR/eight statements unless
actual wrong-single-snapshot evidence requires otherwise; remote classification stays with Semantic/Performance.
[Kernel bounded job steps](../../services/kernel/README.md#bounded-job-steps) govern durable steps only, never a universal
100-raw public probe cap. Public pages keep actual per-plan raw budgets and useful full/final output.
Accounts owns shared-history operational DBOS intents; Library owns derived preparation/canonical rows. CoreOP adds
no intent table/relay/receipt/event; Access verification/reversal intent remains its own table, outside that rule.

Whole-query original/terminal/public/foreign disclosure remains the separate Source2a prerequisite. Actual point
Access, `subjectSource`, shared public-filter types and projection checkpoints cannot supply complete population,
excluded/order, behind-home selective repair or commit-visible start/end observations. Require its real producer
and receipt; invent no observation signature or public private-key log. Public/foreign-dependent phases remain
individually pending until delivered, without weakening full required outcomes.

Every directory/support/change/registration/frontier/prepared/intent store joins the exact Library
[A5 retention inventory](../../services/kernel/src/library/README.md#retention-inventory) and terminal fence.
Shared artifacts join their actual store-owner custody with exact native transactionId/component/job and workflow/
input/output locators. Fence delayed apply, repair, bootstrap and enqueue at terminal T. Erase children first,
heads/counters last after fact hooks cannot recreate them; native exhaustion alone proves no shared payload erasure.
Active-PUBLIC completed A at T retains fixed membership with current disclosure; pending B cannot finish from
private facts. Missing whole-role/custody proof stays pending.

### Sequencing cutover, bounded cuts and native proof

NULL sequence is unknown chronology. Backfill only from complete authoritative native state-write evidence with
verified exact locators and a producer-owned bounded live-write cutover; otherwise affected state winner,
NOT-state and Continue state remain unready pending explicit real owner reassertion. No arbitrary rank, Number,
time, UUID, source position or allocator-by-scan; never silently rank legacy states above already-sequenced writes.
This is a required cutover producer, not a permanent launch exception. Independent original/presence/label/session/
holding paths need not all wait for ordering when their own coverage, pins and privacy are complete.

Split implementation into independently reviewable cuts of at most 400 production lines/eight paths EACH;
split a cut again before dispatch if it exceeds either. Required cuts are directory schema/point access; one actual
family writer plus native predicate index at a time; pin-set/sibling support; one private impact family/registration;
writer-aware bootstrap; the Accounts event-free intent producer and Library consumer; retained prepared plans;
the native identity participant; common built-ins; proactive Continue; Content-backed Liked; and separate terminal/
foreign phases. Set, clear and Undo sequencing/cutover require their own bounded native proofs. Existing full
capability composition stays intact; this is not one giant schema/writer/privacy task, and primitives never close it.

Preserve full dynamic contract/outcomes, Library/profile/source outcomes, native released-profile/population,
owner-state-order, Continue user cases and shared query/source suites. Freeze actual HTTP/native cases using
released roles, two accepted digests, real credentials/scopes/gates and released discovery/population producers.
Retain Book/harem/word-count, same-statement qualifiers/units, saved/OR/NOT/order, unprofiled label-only presence,
all sibling pin sources, independent copies, sparse sessions and own-vs-Bob completion; preserve the exact Recipe
result below. Include owner, another viewer, anonymous, delegated and actual revoked-suspended-token traces.

Required adversarial schedules include first/last support; deleted parent with many assignments and cleanup paused;
millions of sessions and next-active replacement; same-value winner change; last-readable alias loss/restoration;
merge/unmerge/repoint with delayed repair; missing pins/heads; concurrent first apply on both sides of the epoch
gate; source commit/control custody/ACK crashes; behind-frontier insert/remove; first Continue visit; epoch restart;
and terminal T with completed public A/pending B. Full/final/preparing, logical empty Liked, current disclosure,
source/cursor reauthorization and no resurrection remain required, not replaced by primitive proofs.

Document and later measure native 64/512/4096 and legal larger axes independently: population, matches, sparse
exclusions, labels, aliases, owners, sessions/history, distinct scopes/descriptors, index depth, unrelated writes and
reduction arrivals. Charge examined/removed raw inputs, lookahead/duplicates/rejects, native authority/parent points,
expanded dependencies, statements including triggers, blocks, bytes, engines, buffers, background effects, retries
and discarded work. Reuse [filtered-list budgets and composed harness](../search/filtered-list-cost.md#cost) and
[Kernel bounded job steps](../../services/kernel/README.md#bounded-job-steps), including the shared 100 RAW jobpage
where applicable; older reports' generic preparation ceiling never overrides that stronger limit. No second
numeric allowance authority or per-page 4096 sweep. This prose acceptance runs no native probes or growth captures.
