# Capture and replay Library Members work

[Kernel History](../README.md)

[Library](../../library/members-preparation.ts) owns the reservation. History binds the original transaction, native episode, SDK input and [selected execution](../../work/docs/selected-runtime.md#selected-execution-producer). A local stamp authorizes no destruction.

## Operational Members work

[`registerPositionedOperationalHistoryWork(tx, binding, intent)`](../adapters/operational-work.ts)
accepts the genuine live `OperationalTransaction` from [`runOperationalTransaction`](../../command/operational.ts)
with `operationalHistory`. Library supplies its original `WorkExecutionOriginal`, opened for that
Pool, Work client and absolute deadline. Passing `true` tells the executor to open an original instead.
The executor claims the original once and charges each attempt against it.
Call the registration immediately after Library’s native reservation. This call
owns the only enqueue. The operation must be a request of
kind `library.membersPreparation`, on `partitionOf(route)`, fencing exactly `[ownerAccountId]`. The binding contains
`route`, `ownerAccountId`, `collectionId`, sorted unique new `episodes` and sorted unique `retired` locators. Each of
the 1..16 new episodes supplies `collectionId`, `episodeId`, `reservedIncarnation`, decimal-string
`reservedGeneration`, `canonicalBasis` and lowercase SHA-256 `basisDigest`. Retired locators remain bounded by 32;
canonical basis is `[1, owner, collection, admittedFilter, sort, releaseDigest]`. Library owns reservation
verification and final native episode association. Existing-basis reuse with no new intent calls neither this
producer nor enqueue.

The sole SDK enqueue uses the same checked-out operational client and transaction as the reservation, permanent
native counter and immutable original. It preserves the exact `workflows/library.membersPreparation` name,
`library:members-preparation:<route>:<owner>:<minimum-new-episode>` deterministic ID, sorted locator-only
`accounts/route/episodes/cleanup` input and 4096-byte payload cap. The canonical binding/intent is bounded by
196608 bytes. No positional arguments or additional payload keys are accepted. Same binding/different body
conflicts; an exact durable repeat returns its original locator and position without allocation or enqueue.
The original binds operation kind/mode/partition/accounts/absolute deadline and all actual Access identity roles,
with at most eight distinct accounts. The owner and durable-initiator bits are added independently of record-source
ownership; SDK payload accounts never replace this role union.

`OperationalWorkRegistration { partition, custodyId }` is an opaque serializable lookup key, not a receipt. Fresh
custody/transaction UUIDs identify records only. A successful opted-in original allocates a locked transactional
`core.operational_work_head` position in **operational-work/v1**. Its discriminated `OperationalWorkStamp` contains
`domain`, `partition`, actual `epoch`, family `generation` and positive `position`; bigint generation/position use
canonical decimal strings. This is not the canonical event `Stamp`, and provides no common ordering with command
events. `core.partition.position` and the event log stay untouched. There is no sequence, independent allocation
commit, event, command receipt, effect, relay or second executor.

The counter advances exactly once, monotonically across epoch/family-generation changes. Native constraints bind
its custody/transaction/workflow/digest/deadline to the immutable original and require both its actual source fences
and executor seal at the real commit boundary. An unused allocation cannot commit. Lock order is the executor's
partition/Account fences, family domain, operational head, ordered History seals, SDK restore domain and SDK writer.
The existing-original full-key lookup is immutable and allocates nothing. Original finalization and deferred native
verification run before the actual COMMIT; private transfers activate only after that COMMIT succeeds. Every exit
invalidates live handles. Failed or contended attempts invalidate unused transfers; the original is identity,
deadline and optional WorkClient, not a remaining ledger.

`registerOperationalHistoryWork` leaves records unpositioned. Nullable-position records and
mappings receive only the `legacy-unpositioned` discriminator: no position is backfilled, and even a later call
through the positioned interface reuses that exact legacy record. An older SDK execution remains uncaptured,
including when a genuine new positioned registration encounters it. Neither a dedup hit nor a recreated SDK row
becomes initial positive custody.

`reserveOperationalWorkTransfer(tx, phase)` issues a one-shot post-COMMIT token for each of `resolve`, `verify`,
`receive`, `replay`, `retirement`, after registration while the authentic original is live. Tokens bind the custody
locator, actual Pool, phase and absolute original deadline. Copies, foreign locators/Pools, repeated issuance/spend,
precommit use, expired or rolled-back attempts refuse before checkout. Reusing a durable original cannot extend
that original's deadline. The attempt limit belongs to Work as `WORK_EXECUTION_ATTEMPT_BOUND = 3`; History validates
its original through the Work execution port and does not own a second attempt counter.

`resolveCommittedOperationalWork(pool, locator, transfer)` performs one bounded committed read, holding the actual
partition/family/head/original fences through its source-home COMMIT, then releases the client before returning
an opaque `CommittedOperationalWork` or `null`. The discriminated source contains the immutable original position,
never the current head substituted as an original. It checks current epoch/family generation and that the head
still bounds the exact original. `operationalWorkSource(pool, origin)` returns a defensive copy.
`verifyCommittedOperationalWorkOrigin(pool, origin, verifyTransfer)` independently repeats that exact same-home
held verification and returns the typed stamp. Its success establishes local operational provenance only; it grants
no Source enrollment, cut coverage, currentness, replay or destructive authority. Legacy verification refuses
`operational-work-original-log-position-unavailable` rather than fabricating provenance.

After releasing the source client, `receiveCommittedOperationalWork(pool, workClient, origin, receiveTransfer)`
(also `work/history-enqueue.ts:receiveOperationalHistoryWork`) registers the immutable partition-led
`core.operational_work_mapping`, native `history_work` and exact role inventory. Stamp columns, serialized stamp,
full original body, receiver epoch/family generation and SDK writer/restore generation are read back and bound.
The SDK's real transaction-scoped writer barrier stays held through the receiving COMMIT. Every SDK probe uses
the mapped deterministic workflow ID, never the native custody UUID. Receiving performs no second enqueue and
never inserts `core.agent_identity_work`. It returns `registered-pending-source-currentness` for captured positioned
originals, `registered-pending-position` for captured legacy originals, or `uncaptured` for older SDK executions.
Single-database SDK placement does not prove independent-home/restore closure.

The local declaration lives in `operational-work-budget.ts`. Axis order is candidate keys, native rows, identity
metadata rows, empty seeks, native points, witness keys, statements, bytes. Exact native keys use no semantic
candidate/witness or identity-metadata allowance. Each key's bound covers either a hit or an empty seek.

| Body                                                                          | Complete local bound                  |
| ----------------------------------------------------------------------------- | ------------------------------------- |
| Executor attempt controls and native fence                                    | `(0,7,0,3,3,0,14,768)`                |
| Registration, counter, sole SDK enqueue/callback, inventory and deferred seal | `(0,1191,0,1221,1221,0,464,596352)`   |
| Committed resolution or independent held verification, each                   | `(0,4,0,4,4,0,9,291328)`              |
| Receiving and exact readback                                                  | `(0,1137,0,1136,1136,0,429,678016)`   |
| Replay or guarded retirement probe, each                                      | `(0,29,0,25,25,0,25,318592)`          |
| Original ceiling, three complete attempts including every child reservation   | `(0,7203,0,7254,7254,0,2925,7484928)` |

The literal declaration includes both allocator INSERT and conflict-UPDATE trigger paths, partition FK and PK,
exact head/original deferred constraints, original/episode unique indexes, position index, stamp serialization,
repeated idempotent lookup, all eight SDK physical probes, bounded SDK projection/callback, History role/seal/FK
and family-touch bodies, receiving mapping/index/readback, current writer checks, settings, lock failures, commit
and rollback slots. Registration pays the complete fresh/repeated-path upper bound before its first SQL. The
original prepays executor controls before I/O; each private transfer subtracts its whole child before checkout.
All child queries check the same deadline after connection/lock waits, and commit refreshes the remaining timeout;
raw rollback remains available after expiry. No allowance is copied from identity/preference History or replenished.
These prices cover the operational History producer only. Include separate child costs for
Library’s reservation and association, positive SQL, Access, Semantic enrollment and consumer work.

`verifyOperationalWorkReplay` and the optional `{ origin, transfer }` branch of `durable.ts:minimizeHistoryWork`
recheck the actual receiving incarnation, immutable mapping/roles, account seals and SDK original/writer on the
receiving client through commit. Positioned captured originals then refuse precisely
`operational-work-source-currentness-unavailable`; uncaptured originals refuse
`operational-work-uncaptured-older-execution`. Only an unpositioned record can return
`operational-work-original-log-position-unavailable`. No SDK read, removal or absence probe is performed under a native custody UUID. Native
custody guards continue to forbid readiness, retirement, physical absence and minimized receiving proofs until
real owning operands exist. The remaining operands are released/final held Source enrollment/currentness/cut
coverage, independent SDK and physical-home inventory, restore and retirement authority, and a
verified final native episode. Registration, terminal status, local cleanup, EOF, publication and
acknowledgement cannot prove all-copy completion. Exercise the exact native stamp and refusal
paths in [the position suite](../../../test/history/operational-work-position.test.ts).

## Private selected operational association

[History’s selected adapter](../adapters/operational-work-selected.ts) supplies the Accounts side of
the selected invocation described in
[Work](../../work/docs/selected-runtime.md#selected-execution-producer). Its `SelectedLocator`, opaque `SelectedEpisode` and
`SelectedOutcome` types are server-only. Exported association helpers require the exact private identity attached
to a genuine live selected `OperationalTransaction`; structural identities and synthetic transactions refuse
before SQL. Native transaction construction and live maps remain exclusively in `command/operational.ts`.

`core.operational_work_selection` records a bounded once-only selected identity and immutable original/episode
binding, observed tuple, attempt/domain/deadline and conditional result. `core.operational_work_selected_continuation`
binds a newly transactionally enqueued workflow to that same original and parent selection. Both tables have native
FKs and ALWAYS immutable/no-delete/no-truncate guards. A deferred constraint checks that the continuation and
parent result commit together. Recovery reads the actual result before requiring an episode still to be live;
missing or pending results after durable spend refuse. No durable outcome is inferred from a successful callback.

Selection rereads actual positioned operational-work/v1 original/episode, current home epoch/domain/head and exact
SDK creator/input digest. The original remains immutable provenance, even when its request deadline expired; it
never funds selected work. The first native tuple acquisition locks Collection SHARE and episode UPDATE, verifies
active curated/current curator, <=24-hour live episode, exact basis/digest and reserved/current incarnation/generation,
then records that actual tuple. Source reading occurs after release. Apply/failure takes a new genuine transaction,
holds current SDK owner, rereads original and native tuple and compares all observed fields, including version,
checkpoint, stored observation, prepared generation and completion. Conditional result follows the native version
transition in that same COMMIT. Failure requires the same observed version and a reached native failure field.
Unknown native SQL is refused; foreign update prices and real Source authority remain caller-owned.

The first lock is never carried as evidence into the second transaction. A copied episode, changed tuple, moved home,
restored domain, changed incarnation/generation or new version refuses. Supported ordinary continuation requires
its exact step/version ID, genuine new SDK transactional enqueue and exact committed argument mapping. Changed-
generation repair and cleanup are unavailable until their separate complete authority/prices exist. `complete`
explicitly refuses missing final Source/physical authority. No new Source enrollment, legal erasure or all-copy ACK
is inferred from selection. Existing operational-work/v1 registration/enqueue and transfer expiry guards are unchanged.

[Library Members preparation](../../library/members-preparation-work.ts) registers the selected
step. The adapter checks `library.members_preparation` before reading its row. An absent table
produces `selected-runtime-commerce-native-episode-absent`. A missing current tuple produces
`selected-runtime-native-episode-obsolete`. The final `complete` branch refuses
`selected-runtime-final-source-physical-authority-unavailable`, even when the workflow returned.
Check expired transfer, binding changes, recovery, copied context, owner or restore changes and
no-refill refusal independently.
