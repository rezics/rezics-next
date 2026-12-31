# SDK history at an account seal

[Work](../README.md) · [History coverage](../../history/docs/family-coverage.md) · [Writer retirement](retirement.md)

Main and Platform run the same [SDK installer](../../../scripts/migrations.ts) on their separate stores.
The [shared migration](../../../db/migrations/20261230235648_shared_work_history.sql) binds the native
observer to the local receiver before a worker starts. Only this installer opts in. Auth has its own custody.
The SDK owns all guards in `dbos`. Kernel never writes a status or changes the SDK migration version to
claim ownership.

## Install, retry and transfer

A fresh issuer begins before the first SDK migration. It reserves an absent SDK schema on an empty store
without earlier Kernel schemas or user tables. The SDK locks the eight copy families and the permanent
writer controls while installing its local UUID, restore generation and always-enabled deferred observer.
The observer is outside the positional migration array. Use a clean installation of the pinned Bun patch
in release, schema generation and isolated fixtures. Migration, worker and context registry must use the
same target database.

| Observed interruption | Owner action | Evidence on retry |
| --- | --- | --- |
| Before the schema reservation commits | Rerun the usual installer on the same empty target | An unchanged new store can still acquire its first witness |
| Reservation committed, native observer installation incomplete | Retry migration to restore service. Reprovision only a confirmed disposable empty target if a new clean start is needed | Existing namespace cannot mint another beginning. `sdk-origin-unverified` remains pending |
| Native observer committed, Kernel bind missing or rolled back | Rerun migration before writers start | Same installation survives. A single committed intervening write makes `missed` permanent, even after deletion |
| Bind committed, migration response lost | Resume through the migration ledger | Same local witness and receiver remain bound |
| Old SDK, missing prefix, restored generation or disabled guard | Preserve the source and the gap. Escalate to Work and History with the affected installation and reason | An empty status scan, current producer list, or new execution cannot approve a previous prefix |

A source with no first witness has no supported retrospective issuer in this protocol. The Work and
History owners would need independently authenticated original custody for every previous write,
including deleted copies, before adopting a separate verification path. Keep that case pending today.
Never recreate a nonempty source, clear a gap or borrow another database's installation.

For the platform split, stop writers and verify `core.work_history_transfer_clean()` separately on both
physical stores. Each must have its own uninterrupted, bound origin and have seen no SDK work or original
inventory. Keep every `core.work_history_*` control and the SDK schema local. There are no transfer
sequences for these receipts. The proof is deliberately conservative even after successful normal retention.
A failed check requires preserving the original installation and its ownership until a transfer protocol
supports that history.

## Admission and receipt

The observer sees each inserted or changed row of all eight SDK copy families, including direct
`WorkClient.enqueue`, transaction enqueue, scheduled batches, later steps, raw SDK clients and old
executors on the same physical schema. The callback compares the actual tuple with a same-transaction
status and input at first admission. A committed unbound write permanently charges home zero. Rollback
discards the observation. Deleting a status, changing a current input or reaching a terminal state never
clears an earlier charge.

- **Account-bearing work** must use [scoped work](../history-enqueue.ts). Original and receiving homes
  join by custody UUID, actual workflow fingerprint, owner, request, full role union, original partition
  and transaction. The SDK comparison covers the actual name, queue, partition key and serialized arguments.
  Agent identity also needs its native creation mapping. Library Members needs the operational original,
  SDK creator and input digest. A missing locator or a changed origin invalidates the source evidence.
  Until the real receiving home admits the matching request, every declared account has an outstanding
  entry on its original home. The native transaction clears only those entries it can match. The
  [History minimizer](../../history/adapters/durable.ts) still owns readiness, retirement and absence.
- **Coordinate effects** require the precise outbox epoch, partition, position, event sequence and type,
  plus the original consumer, queue and serialized coordinates. Before admitting either an open or a
  completed receipt, Work locks the committed slot on its active home and verifies an unbroken
  [History writer origin](../../../db/migrations/20261230231522_shared_history_writer.sql), the installed
  roster and the exact observed and approved producer variant. The writer owns the resource check.
  For example, a public subject update can carry its subject ID, and an account-erasure marker can
  carry the erased post ID. A zero-role event must have no inverse accounts. An anonymous report
  also requires its paired command writer. An open associated event charges each original role until
  the same consumer confirms coordinate-only completion. Normal payload minimization leaves the
  observation intact. Changed source identity, missing roles, a full SDK payload or an unapproved
  variant cannot acquire coverage. Withdrawal of approval reopens coverage even after SDK deletion.
  Deferred native delivery creating no SDK rows remains with its native owner.
- **Opaque erasure jobs** require their original native progress record. Access uses the random progress ID
  and exact dispatch turn. Content, Community and Semantic use the random job, original barrier and expected
  operation. A continuation child must share its predecessor's verified job. Raw account arguments are never
  a substitute.
- **Scheduled maintenance** requires a matching live SDK schedule, occurrence ID and time, the pinned
  serialization of the clock and context, and the declared workflow and queue. Content accepts only its
  specific steps and closed outputs. Work retention freezes a numeric clock, the retention setting and
  application, then returns bounded counts. The opt-in write-rate timer carries a partition only.
- **Later copies** remain independently observed. A failed attempt committed with `durableRetries: true`
  can leave the original error even if another attempt succeeds. A successful in-process retry with no
  persisted error creates no such charge. A stored error, free-form result, event, notification or stream
  outside a proven account-bearing owner remains unsupported. Never suppress failure to acquire a cut.

## Seal and work bounds

History calls [lockHistorySdkCoverage](../adapters/history-coverage.ts) inside the transaction holding
the current home seal and History domain. The [lock query](../adapters/history-coverage.sql) verifies
the barrier version and exact timestamp, placement epoch, native restore generation, observer and
permanent controls. The cut contains only the installation ID, generation, partition and epoch. Other
homes cannot stand in for the SDK's receiving home zero. A first unknown copy or an invalid source
revokes the domain in that transaction. Receipt changes wake only the relevant original account roles.

The seal uses one statement with point lookups and indexed existence probes. Once this store has
admitted a coordinate delivery, the seal also checks the current roster and the partial index of
observed writers without approval. Neither check enumerates retained SDK rows. Admission uses at most one current input of 65,536 bytes, a 1,024-byte workflow ID
bound for the indexed identity, 512 bytes for the queue or step name, 1,024 bytes for linkage and
one source lookup by actual ID. One original or effect examines at most 65 role rows to validate a
64-account ceiling. Handoff examines two homes and clears at most 64 entries on each. Later writes do
fixed work per changed row in the existing SDK transaction. The migration builds the initial indexes
offline. No service performs a retrospective scan or polls old histories.

[Regression cases](../../../test/work/history-coverage.test.ts) cover interrupted initialization,
pre-bind writes, transaction rollback, deleted unmapped roots, exact two-home receipt, missing roles,
timer and erasure inputs, late checkpoint changes and coordinate-only completion. Inspect the durable
gap through the owner workflow. No public API exposes SDK identifiers, arguments or individual receipts.
