# Account discovery maintenance

[Account discovery source and Search handoff](account-discovery-contract.md)

Use this guide for a missing update, a delayed index writer or an account that reappears after
restoration. The [source contract](account-discovery-contract.md#population-and-text) determines
which rows and fields may be searchable. [Search](../search/docs/mixed-discovery.md) owns the
index, full query and final disclosure.

## Retry a delivery

[Accounts work](account-discovery-work.ts) and [Search composition](../composition/search-native.ts)
use the same Access operation `redriveAccountDiscovery({pool, clock?}, partition, limit?)`.
The [Semantic adapter](../semantic/adapters/account-discovery.ts) supplies the enrollment consumer,
pending interval seek and receipt adoption used by both paths.
An intent is `{route, accountId, revision}` with a decimal revision string. Foreign consumption verifies its
persisted source obligation before starting the separate Account-anchor command. The ordinary Accounts work
module installs event wakeups and bounded recovery through the native pending indexes. Source delivery emits the real durable
`com.rezics.access.account-discovery-changed.v1` event with `{route, accountId, revision, source:'account'|'claim'}`.
Delivery atomically replaces the exact pending obligation with that event; it is never a Search repair ACK.

The [native wake receivers](account-discovery-delivery.ts) handle registration, Account redrive and public
filter changes. Only a fresh relay slot can finish its wake in the admission transaction. The receiver checks
the exact consumer, workflow ID, partition, epoch, position, event sequence, ID and type against the original
outbox. The receipt confirms just that wake. The native intents and Source barriers survive a missed wake or
a restart. An older open delivery retains its own custody. The [relay cases](../../test/access/account-discovery-relay.test.ts)
cover a substituted event, siblings at one position and a lost commit reply.

Recovery scheduling uses one serial worker for sweep and coalesced source-event wakeups, holding at most one
pool connection. It starts one second after service launch. Ordinary sweep and Account work yield while foreground
checkouts are waiting or only one pool slot remains. Each sweep takes two bounded reads to find the next Account intent,
claim intent or live Source interval. An empty pass sleeps for `ACCOUNT_DISCOVERY_IDLE_MS` (15 minutes).
A pass with remaining work and no progress retries after one second. A source event wakes its home during either wait.
A committed Subject hide or takedown wakes the exact whole-Subject key at effect admission.
A [selection change](../semantic/candidate-adoption.ts), direct Book assertion, statement hide or
takedown, or consent retraction can instead affect a property. Native admission coalesces those
wakes by Subject home. The worker seeks the next live key in that home, even under pool pressure.
Only [Source maintenance](../semantic/public-filter-coverage-maintenance.ts) can advance the
captured interval after the receiver commits. Proposals and visibility restores leave the worker idle.

Without an addressed Source wake, pressure recovery seeks the next live Source interval and processes
the native Account and claim intents in that home before applying its interval. With capacity available,
Source turns share the worker with Account wakes and the sweep. The ordinary recovery pass finds live
intervals after a lost wake or a restart.
A productive pass continues catch-up. Decision: every failed step retains its exact home and sweep/wakeup origin,
and retries with exponential 1–60 second backoff, which events cannot bypass; success resets the delay.
Classified unavailability and unexpected defects have distinct bounded diagnostics containing only home,
origin, reason and retry delay, never raw errors, SQL, Account data or stacks. A failed step does not advance
the sweep frontier. Each retry rereads durable obligations and obtains current native command custody; no saved
revision or authority is reused. Stopping cancels recovery and drains an in-flight step even when that step fails.
Persisted intents remain the recovery authority until atomically replaced by durable events.
The exact selected home still uses the original delivery and coverage transactions. An empty pass costs two SQL
statements, and idle intervals execute none.
`test/access/account-discovery-work.test.ts` pins startup/pool admission, empty-pass idle and timed recovery,
event coalescing, pressure backoff/reset, fault-cleared recovery and shutdown with a fake clock and pool.
`test/access/account-discovery-source.test.ts` fences an Account during delivery backoff. The native source
and current Search summary both withdraw it before recovery delivers the latest revision.

## Check a population change

The shared Access baseline initializes all 4096 census rows with distinct account and claim revisions.
Main and Platform each install their own discovery hooks before accepting writers. Every Account writer, preferences writer and claim writer participates, including
internal commands and direct native maintenance. Census and heads advance transactionally; sequence allocation
is nontransactional, survives row purge and consumes rolled-back allocations. Claim changes write only their own
anchor's intent/head; the Account command permanently records consumed claim-partition high water. New rows
contain keys/revisions only and are registered with the existing Access erasure discovery owner. Source intent
rows coalesce and are drained into the existing event log. Census rows contain no Account identity.

[The reduction reader](account-discovery-reduction.ts) records an ordered observation for each requested home.

`account-discovery-reduction.ts` exports `AccountDiscoveryReductionHead`,
`AccountDiscoveryReductionBinding` and
`readAccountDiscoveryReductionBinding(pool, partitions, {deadline})`. The immutable copied binding is
`{owner:'accounts', heads:[{partition, epoch, revision, claimRevision}]}` sorted by partition. Each call requires
1–100 deduplicated integer partitions in 0–4095 and uses one bounded native REPEATABLE READ snapshot: one
`readPartitions` full-key batch and one population full-key batch, with no Account/claim row join. Each requested
home must have current active ownership and installed positive Account and claim heads. Missing, partial,
uninstalled, fenced, moved and expired observations throw existing typed unavailability. There is no omitted
home, successful empty proof, truncation at 100, per-row expansion or foreign checkout inside the snapshot.

The shared registered Source enumerates its fixed configured **whole Account and claim domain** in bounded
caller pages, including empty/excluded, zero-hit, NOT, order and count populations. Selected Account partitions
cannot establish hashed foreign claim coverage. A native binding says nothing about whether a caller supplied
the complete domain. It is useful only when the actual shared Source retains it inside its registered immutable
capture and compares every head and exact home coverage against that **original** binding at start and final
observations. A current start/final match or later repair ACK cannot replace the original binding. Changed native
heads invalidate the old capture even when current hits/counts look equal again; a fresh capture after actual
repair can succeed. No structural binding supplied by a caller grants query authority.

Exact registered root AST, order/read definition, whole owner-domain closure and actual Source/Search physical
incarnation remain independently mandatory. `epoch` is the current kernel ownership epoch, not a physical
backup/engine incarnation. Unknown/restored Source incarnation stays unavailable at its owner until real
activation. This observation creates no readiness/ACK, permission mirror or retained Accounts query store.

The native writer audit reuses the existing installation and counters: Account INSERT/UPDATE/DELETE hooks
cover state, fences, operator, handle, display name and all other Account fields, even on excluded rows;
preferences dirty the Account revision; claim INSERT/UPDATE/DELETE hooks cover pending/active/former-reserved,
release and rename phases on their actual hashed homes. Administrative Account/claim TRUNCATE advances heads.
Allocation serializes on the existing partition population row and uses the noncycling native sequence. Native
mutation, counters and durable intents commit or roll back together; async redrive cannot substitute for the
immediate claim head. No new counter or baseline installation is needed. Repair must preserve these heads and
sequence high water, never reset them or infer them from consumed cursors or `core.partition.position`.
Missing baseline/history remains unavailable until actual native installation and bounded default catch-up;
metadata cannot fabricate restored physical readiness.

## Atomicity, late writers, rollback and restore

On each Account partition, revision, native public mutation, population-census delta, durable event and reduction/dependency intent commit
or roll back together. Cross-anchor handle lifecycle already has reserved/held/publication phases: only exact
active claims can supply handle text. Each phase which changes either native side commits its own keyed reduction intent and partition-position
custody on that side. A claim command cannot increment an Account row on a foreign partition in the same
transaction. Its durable intent schedules an idempotent Account-anchor re-projection command, which advances
`discovery_revision` and records the consumed claim key/position before an index writer may publish that handle
version. Account source reads still check the live exact claim; a changed foreign dependency immediately
invalidates old query safety even while this command is pending. A writer must match both the Account revision
and consumed claim dependency position to its source snapshot, or resnapshot after the re-projection command.
This prevents two claim states with one Account revision from overwriting one another. No distributed SQL
transaction or duplicated claim authority is introduced.
The Search whole-query observation must reject an old immutable index/PIT after reductions on **either** anchor,
including NOT, zero-hit, order and broader count populations; checking returned IDs is insufficient.

Every derived write carries `(source key, source revision, partition position, physical incarnation)`; deletions
retain the winning revision until stale writers are impossible. Redelivery is idempotent, delayed lower versions
cannot overwrite or recreate, worker rollback cannot advance checkpoint, and partial bulk success cannot certify
activation. Initial backfill enumerates bounded native active keys, snapshots current rows and catches up events
before atomic activation of a complete generation. Failed activation keeps the previous safe incarnation; it
cannot serve stale unsafe observations. Deployment rollback disables the Account registry entry and writer
atomically with its wire capability, invalidates affected cursors and retains reduction/erasure custody until
all copies are reclaimed; never roll native fences or revisions backwards to match an old binary.

Lifted fences require current native active/unfenced truth and a new revision. An old recovery receipt cannot
clear a later fence. Additions may wait for index catch-up, but a settled restored generation must discover the
account again. A restored database/index backup receives a new physical incarnation, replays durable reductions
and erasures, repairs all dependents and catches up **before** activation. A tombstoned/erased account never
returns through backup replay, late bootstrap or old claim publication. Retained former-handle attribution is
not permission to reindex the old text. Restoration does not rewind erasure progress or identity epochs.

## Native public-filter maintenance

Account and handle-claim triggers publish the internal Account-domain pending key
in the original Semantic Source home in the same authoritative transaction. The
Account population and Source head use a consistent lock order. Rollback removes
both the native revision change and its pending work. Preference invalidation,
old and new claim identities, deletion and reset retain their original native
revision and terminal-account guards. Native Account revisions remain separate
from Semantic privacy-log positions.

The default Account discovery worker advances the retained Source reverse-key
frontier after its ordinary intent work. Each receiver applies its coverage
summary and registration generation in its own committed transaction before the
Source home advances its frontier. Sending an intent or applying a summary does
not acknowledge repair. Unknown receiver custody retains the pending interval; a
later enqueue survives retirement of an earlier captured interval.

`enrollAccountDiscoveryHome` retains the original native tuple and compiler-key
frontier under the same writer locks. Its receipt proves only that home enrollment
step. It does not certify population repair, a complete baseline, physical
publication or public-filter readiness. Population reads retain their existing
fail-closed guards until the original complete Source handover is available.

The returned `AccountDiscoveryEnrollment` keeps the native `epoch`, `revision`
and `claimRevision` separate from `sourcePosition`, the original creation/change
`creationPosition` and the Account-domain `enqueueRevision`. `keyDigest` binds the
complete compiler closure; nullable `receipt` remains absent until the retained
key frontier completes. A step inserts at most 450 keys and respects the narrower budget supplied by Source. Each admitted key reserves
its enrollment edge and foreign-key check along with the native controls. Replays of a
sealed receipt retain its original positions and tuple rather than current heads.

Mixed Discovery can enroll up to sixteen fresh contiguous homes in one native
transaction when the full compiler closure fits each home's allowance. Writer
locks are acquired in partition order within each owner. A retained receipt or
pin sends the group through the existing single-home path, with the probe
charged to the Source allowance.

`semantic/public-filter-coverage-baseline.ts` verifies a page of exact committed owner receipts
after releasing the writer homes, then adopts the verified contiguous prefix in one registration transaction.
The predecessor/root chain and the Source cursor advance through every original home in that transaction. The original covered
generation is pinned before the first home; only the contiguous 4096-home chain
can seal the Source bootstrap. Existing enrollment rows without these original
receipts stay unknown. Each adopted baseline records its own outstanding repair
obligation on the existing home summary. Enrollment never copies an older
baseline's ACK or changes an immutable covered cut. Native Source settlement now combines the original
independently verified Subject and Account/claim window chain with genuine Search mixed physical
settlement. Each funded step acknowledges only one original baseline prefix on the same coverage
summary locked by apply, recording its actual observation/execution/settlement locator. It rechecks
original native authority around foreign work and retains later enqueue/revision/claimRevision
obligations. ACK does not change the registration change generation or an old covered/start cut.
The original terminal retains crash-resumable home progress after that ACK commit; Source pending
retirement still requires complete captured registration apply receipts and home/key revision CAS.
The bounded maintained population reader and complete response root remain sequential work;
current serving stays unavailable until those native bindings replace the old head sweeps.

## Physical growth and all-copy custody

Use existing limits, not a new allowance: source pages/batches 100, exact claim full-key batches charged to actual
homes, current Subject source/summary maximum 256 only for those existing calls, sitemap maximum 1000 only for
sitemap. Count and summary work share Search's existing selected-page physical envelope; planner settings alone do not
establish a measured bound. Account source/bootstrap cost is one
partial-index seek plus O(page) native rows and grouped exact-claim probes; its total backfill work is linear in
eligible finite input. Source progress never walks fence receipts, old handles, event or lifecycle history.
Current hydration has O(selected keys + explicitly bounded dependencies) rows, logarithmic native index blocks,
one connection per database and no per-kind connection/query loop. Actual engine iterator/shard work, Access,
bytes and denied/rejected/refill input count too. Text seek/rank growth must be measured by Search's native
engine harness, not inferred from partial-index EXPLAIN or a short result array.

The [native growth cases](../../test/access/growth-account-discovery.test.ts) fix three selected
accounts and vary unrelated live accounts, excluded rows and history at 64, 512 and 4096 rows.
They cover rows, blocks, statements and native index names. A complete measurement also needs
independent growth in mixed text matches, corpus size, configured kinds and copies. Include
denied attempts, a stale observation after repair, a restore and erasure cleanup.

| Copy / custodian                                                                                                 | Locator, reduction and erasure obligation                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native account/claims, lifecycle handle operations/effects and registration work (Accounts)                      | account anchor + exact claim key, immutable receipt/operation locators; deletion/retirement rules and bounded native purge retain only owner-authorized tombstones                        |
| Outbox/events/receipts, producer checkpoints, failed/retry payloads (Kernel + Accounts)                          | source key/revision and partition position; index intent contains keys rather than biography/private identity; retained payloads join existing deletion inventory                         |
| Public Account index current/building/retiring generations, replica segments, refresh/PIT/search caches (Search) | source-key-to-physical-generation locator; remove text, keys, ranking fields and stale summaries across all generations; old PIT remains blocked; physical reclaim/expiry is durable work |
| Exact query counter/witness/dependency rows, source coverage and privacy observation data (Search)               | query population and source full key; atomic reduction invalidation, bounded reclamation, no permission mirror or reason-coded counters                                                   |
| Retained/prepared results, sort/text positions, cursor server state, frontiers and abandoned jobs (actual owner) | owner/output/generation + Account source key; participant registration and bounded locator work; encrypted cursor payload still has finite lifetime and no reusable authority             |
| Summary/Web response/session caches, recorded fixtures and telemetry (Search/Web)                                | no persistent profile cache proposed; ordinary public cache invalidation/expiry must obey current disclosure; never log handle/displayName/text as reduction diagnostics                  |
| Avatar variants/CDN and verified Semantic label copies (Content/Semantic)                                        | existing native owner erasure plus Account dependent locator; do not erase the independent catalogue Person merely because an Account is deleted                                          |
| Backups/restore and late producers (each custodian)                                                              | retained deletion ledger and incarnation fence; restore scrub before serve, late item registration and purge through existing erasure coordinator                                         |

Search must join the actual versioned erasure participant/locator protocol before the first Account copy is written;
no empty acknowledgement or declaration of no data substitutes for cleanup. Completion waits for late items and
all retained frontiers; exceptions have explicit purpose/expiry under deletion policy. Measure heap/TOAST, indexes,
text positions, MVCC/WAL, engine replicas/segments, retained generations and cleanup storage. Grow unrelated
history separately from current input and holders separately from accounts; reclaim steps remain bounded and
total work linear in the finite located copies.
