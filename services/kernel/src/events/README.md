# Event contracts

Every event type committed by a command is registered with a data schema in
`catalogue.ts`. Module catalogues supply product schemas; `registerEventTypes`
adds startup registrations and refuses duplicate types. The first successful
command commit seals the catalogue, including commands without a receipt.

The writer refuses unregistered types and data that fails its registered schema
with a `TypeError` (HTTP 500). It checks the JSON form that will be stored, after
the event-count checks and before authorization finalization and the fence.
Failure rolls back domain writes, receipts and log rows. Schemas are compiled
once at registration; the writer, log reader and effects share the same lookup.
Validation takes O(total event data bytes) CPU for at most `MAX_COMMAND_EVENTS`,
with no SQL or additional partition lock time.

A task that emits a new event type registers its schema in that same task.
Test-only types are registered by the kernel test preload; production code never
imports those fixtures.

## Shared changes at discovery

An outbox position can wake several projections even when only one needs its payload.
[Change pages](change-page.ts) let each owner prove that a complete suffix has no effect.
The owner uses its ordinary predicate, plus an addressed native pending-work check when
events alone cannot prove absence. A page can also submit work after releasing its read
connection. The receiving owner must durably cover each accepted source in full, tolerate
replay and use a single receiving partition. A lost result falls back to ordinary delivery.

One pool admits one page checkout at a time. Each consumer in a scheduler waits
for the result of its current page before offering another. During a receiving
command the source checkout is free for another scheduler to read or commit.
Keep pages with receiving commands within one scheduler tick. Independent
schedulers can still share a page of passive proofs. Every command uses the
existing grant budget and returns to the same checkout queue for its own
checkpoint comparison. A page has at most 64 consumer and partition pairs,
32 partitions, eight consecutive positions and 16 events per partition plus one overflow
probe. Missing checkpoint rows start at zero in the same statement. An uncommitted
insert is invisible to `SKIP LOCKED`, so enrollment limits each lock wait to 1 ms.
On timeout the page retries once on the same checkout with committed rows only.
Individual grants enroll any missing rows and return busy on the same timeout.
Only uncompressed payloads up to 8 KiB enter this path. Validate the log, epoch,
contiguity, count and schema before running owner code. The final checkpoint statement
compares each original checkpoint and current active epoch under lock. A racing reader
can win any subset. No new cursor, coverage inferred from time or process-local success
survives a restart.

An independent [single-home read](read-log.sql) or [ready group](read-log-cohort.sql)
locks checkpoint rows only while collecting the original envelopes. PostgreSQL
[can write the tuple lock to disk](https://www.postgresql.org/docs/19/explicit-locking.html#LOCKING-ROWS).
On an idle checkout these two statements may defer flushing that lock using a
[transaction-local setting](https://www.postgresql.org/docs/19/functions-admin.html#FUNCTIONS-ADMIN-SET).
They have no lasting changes to recover. Enrollment, receiving commands, progress
and confirmation retain their own commit policy. A transactional `readBatch`
can advance a checkpoint in the same transaction and always preserves its
caller's policy. Recheck this boundary before adding any effect to either SELECT.

For an affected home a [validated page](validated-log.ts) can feed the
first individual grant synchronously. It must reach the observed head.
Only an owner without a pending probe or page receiver can offer this read.
The pool, consumer, intake, partition, grant and batch limit must agree.
The offer disappears as soon as the first call returns a promise. A queued
grant, a failed page, a diagnostic that needs raw rows or a different
consumer starts its own read. No shared page grants writer custody.

The [log reader](log.ts) permits an owner to choose a nonempty contiguous
prefix after validating the entire captured batch. A known invalid suffix
or a raw observation disables this cut. Only the selected interval can be
applied and compared. Remaining work reopens from the committed checkpoint.
The [Search owner](../search/docs/generation-publication.md#creation-in-a-shared-log) describes
which notifications may travel with a new original.

When a home starts an independent native read and an engine request, keep
the grant until the native read releases its checkout. Yield the grant for
any remaining engine wait and resume before consulting either result. Drain
both branches on failure. A Source reader collecting peers can also yield
while its invitation is open. It retains ordinary home admission so a full
set of waiting followers cannot prevent the reader from returning to SQL.
Only dispatched visibility work can also give up ordinary admission.
The schedule observer labels an unfinished external input as `inputs`.
If analysis finishes first there is no such pause. Verify the sequence
of grants through shutdown, including the final reentry after dispatch.

Each scheduler visit offers at most eight pages per participating consumer, starting
with four ready homes. Keep the ordered remainder of the native scan, at most 4,096
homes per consumer. Once the current individual grants have started, offer the next
slice, checking blocked and running work again. A page with zero accepted checkpoints
does not predict whether later pages are affected. A failed page falls back to the
ordinary receiver. Pausing drops the remainder and cancels ungranted page requests.
Reopening always rereads the durable checkpoint.

An eligible receiver can wait without a checkout even when every local seat is
occupied. One offer per consumer waits in arrival order. Grant a local seat and
shared pool turn together. Service admitted transport resumptions and urgent
turns first, then alternate a prepared page with an ordinary home when both are
waiting. A home with more batches yields at the next batch boundary. Recheck
active homes and priority before the receiver runs. A refusal still uses its
turn. After 100 ms of waiting, return the page to individual delivery and
allow no new waits in this scan. The bound covers waiting for a grant only.
Pause and stop cancel queued offers and wait for already granted work.
Shared capture and checkpoint normally require at most two statements per page
plus the participating pending probes and receiving commands. An enrollment timeout
adds one read. Every uncovered case keeps the cost of ordinary dispatch. The
[relay order tests](../../test/relays-order.test.ts) include holes, competing grants,
lost receiver acknowledgement, two independent consumers on the same 32 homes,
a fully affected first page with a 320-home backlog, a 32-home acceptance followed
by four refusals behind a saturated local grant, rediscovery of urgent work,
cancellation and passive progress while a different scheduler holds the last grant.

## Consumer lag

`core.consumer_lag` stores one row per consumer with the oldest pending envelope time and the time the relay observed
it. A consumer's first scan visits the whole partition map in a repeatable-read snapshot. Each head change records
its top-level transaction ID in an index on the partition. Subsequent scans probe for changes from transactions
allocated after the previous snapshot or still open at that snapshot. This also discovers an older transaction
that commits after a newer one. Discovery rechecks those homes and previously pending homes against native
checkpoints in the same snapshot. More than 128 candidates trigger a full scan. Covered checkpoints can advance
without exposing a new pending envelope. A checkpoint deletion, truncation, move or rewind changes the native reset
revision in the same transaction and forces a complete scan. Each polled consumer records its oldest pending time, or NULL
when caught up. Equal lag observations refresh the heartbeat after 60 seconds.

The [warm scan](scan-changed-partitions.sql) checks every prior snapshot, reset revision,
pending home and current lag record in one statement snapshot. A pool can collect up to
16 distinct consumers before starting it, for at most 16 ms or one fifth of the polling
interval. Only equal prior snapshots share the indexed transaction probes. Each consumer
retains its own pending set, checkpoint order and lag. Return an explicit empty list for
a covered consumer. An omitted consumer requires a full repeatable-read scan. Write only
changed or due lag observations and check them again on the next native scan. A failed
scan cannot replace the scheduler's previous cut. The [relay tests](../../test/relays-order.test.ts)
cover two different opening cuts, an idle peer and a checkpoint deletion.

The [first snapshot](read-relay-cut.sql) and the warm scan capture the database statement time and each
consumer's previous observation time together. Keep PostgreSQL microseconds for both values. The
[lag write](upsert-consumer-lag.sql) holds the same checkpoint reset revision through commit and replaces
a row only if its previous time still matches and the sample time increased. A scan that saw no row can
only insert. A locked row, competing write or checkpoint reset skips publication without delaying dispatch.
The next scan checks lag again. [Consumer lag tests](../../test/events/consumer-lag.test.ts) interleave
first and warm scans with competing writes and a checkpoint reset.

Relay schedulers on the same worker pool share a limit of one fewer active home batches than pool connections.
A one-connection pool runs at most one batch. A waiting scheduler receives the next available slot, including
between batches on a long home. Each scheduler also enforces its own configured concurrency and scan order.

Scheduled projections share a checkpoint commit for up to 32 independently applied consumers of one partition.
An idle partition normally collects its first batch for up to one millisecond. If an applied writer with a
maintenance tail opens the batch, it collects peers until the next microtask. At that point the paid grant
needs only the checkpoint comparison. There is no checkout while gathering. The first ready submission
sets the policy for that batch. While that commit is in flight, later attempts for the same partition queue
in the worker and other partitions can commit independently. Repeated
attempts by one consumer run in successive batches. Each consumer advances only from its expected epoch and
position. A stale or locked checkpoint reports busy and can retry while the other consumers commit. An apply
failure never enters the checkpoint batch.

Projection intake reads the checkpoint and validates its bounded outbox slice.
A consumer that classifies the entire validated slice as unaffected advances it
on the same checkout using the observed epoch and position. The update skips a
locked or changed checkpoint and reports busy. Batches with effects release the
read checkout before apply and advance only after apply succeeds.
An applied consumer can declare an empty maintenance event it owns. The
checkpoint statement can also cover a contiguous singleton tail of that
event on the same active home and epoch, using at most four positions from
the remaining batch budget. The first unproven position stays pending.
For each distance, [look up slot zero](advance-scheduled-checkpoints.sql)
by its full primary key and reject any positive event sequence at that
position. A scalar probe preserves that key through query planning. A
join over all candidate distances can instead scan the full home twice.
The [crowded-home control](../../test/relays-order.test.ts) checks the
measured rows of automatic, custom and generic plans.

`readConsumerLag(client, consumer)` returns the consumer's `{ oldestPendingAt, observedAt }` with one primary-key
read, or `null` if no tick has recorded the consumer. `consumerReady(lag, { maxLagMs, now })` is true only when the
row was observed within the maximum age and either no envelope is pending or its oldest pending time is within that
age. A stopped relay therefore becomes not ready when its observation expires.

## Effect owner admission

An effect may declare the optional `admit(client, event)` hook, where `client` is a `pg` `PoolClient` and `event` is
the original `CloudEvent`. `relayEffects` runs all matching hooks in envelope-position, event-sequence, then effect
registration order inside one short transaction from the native relay pool. It commits and releases that connection
before `enqueue` starts any workflow. Effects without the hook keep the existing enqueue path.

Only a newly inserted consumer receipt invokes a native subscriber. Its third argument carries
the envelope, event index and exact workflow ID. The relay transfers this receipt on admission
unless the subscriber declares `deferCompletion`. In that case the owner keeps the receipt open
until the last native page commits. The relay never creates a generic job for a native delivery
or claims a pre-existing open receipt on replay. The owner must enroll any required erasure
locator in that same transaction and settle it with the corresponding work.

Each owner uses the hook for one idempotent keyed insert per event in its own work table, with conflicts as no-ops so
existing processed state is retained. Admission uses bounded exact native keys on the supplied client only, including a committed obligation
when needed for applicability; it does not call the network or hold a connection while a workflow is enqueued.
A hook failure rolls back every admission in the batch, skips enqueue and leaves the checkpoint unchanged for a normal retry. After admission commits, enqueue and the existing checkpoint
compare-and-set proceed as before. A failed enqueue or lost compare-and-set can replay the batch, so workflow identity
remains deterministic and owner admission must remain idempotent. The owner `run` path tolerates a processed item and
inserts that same item if it is missing; the work change time comes from the original event's `time`.

Queued, pending and failed jobs keep an unprocessed owner item independently of DBOS history retention. Consumer lag
covers delay before admission. Admission and enqueue are not an owner cleanup acknowledgement or proof of global
erasure closure.

An ordinary effect may declare `isNoop(event)` when its unchanged `run` would perform no work on that input.
The predicate must depend only on validated event bytes and stay identical on replay. Registration captures the
declaration and rejects it for native delivery, owner admission, dedicated queues, coordinate input, erasure locators
and identity originals. Only literal `true` completes this subscriber's exact history receipt during admission.
Each flush handles at most 128 receipts and adds at most one keyed completion statement. Replay closes a matching
open receipt left by an interrupted dispatch and preserves terminal dispositions. Other subscribers and adjacent
events keep their own delivery. An already queued workflow still executes its original handler.

A coordinate-only inventory wake may prove that its native work list is empty during admission.
Every later change must provide a fresh durable wake. After the batch's owner hooks, the relay calls
`idleAtAdmission` once per inventory with a fresh receipt on the same connection. Only literal `true`
closes newly inserted slots as coordinate-only, in groups of at most 128. Only a successful commit
authorizes the relay to omit those workflows. A failed proof rolls the transaction back. Replay
recovers completed coordinate receipts and leaves older open work with its original owner.
Direct enqueue has no such evidence. No owner admission, dedicated queue, erasure locator,
identity original or payload-bearing continuation qualifies. Identity bootstrap checks the installation
frontier, unfinished homes and dirty originals. Canonical generation delivery uses the native population
index directly. Only startup pagination subscribes to a canonical continuation.

When the registered owner can prove an empty original, only a freshly inserted
receipt can use that proof. A previously open receipt may already have a workflow.
Replay can recover its exact completed coordinate-only disposition. Review discovery
checks every retained dependency, including a removed one. A later dependent has
its own durable original. An ordinary new Book also has an authoritative card read
while its bounded warming scan is pending. A missing card cannot suppress the Book.

The [shared intake](#shared-changes-at-discovery) can take one receipt transaction
for two to 32 ready homes with at most 128 subscribed slots in total. Only the sealed
registry can select it. Include a home only if its entire range can close by an
immutable no-op, the locator rule, an empty original or an idle inventory. Run the
ordinary admission proofs and compare the actual committed IDs separately per home.
No transaction in this path runs a native owner callback, attaches a foreign original
or dispatches a job. A remaining open slot leaves its whole range for normal delivery.
The [admission tests](../../test/events/effect-admission.test.ts) lose the receipt
commit reply before checkpoint movement, then mix terminal, busy and native deliveries.

The Semantic locator has a separate [source delivery rule](../semantic/docs/erasure-effects.md).
One position can have several subscribed slots. The owner can transfer a new companion only to the
same position's durable locator barrier, close an already delivered reverse page with native proof,
or certify an empty projection after all native role triggers have committed.
Each history receipt keeps its own slot. The relay intersects returned IDs with the registered owner's
batch of at most 128 slots and discards that decision on rollback. An older barrier keeps its workflow.

## Shared-history erasure

The native preference producer records exact receipt and outbox locators through `declareCommandHistory` in its
serializable source transaction. Each event's typed subject/related-party scope is unioned with the verified native
identity roles. Event locators use the actual `(partition_no, position, event_seq)`, and a local shared guard orders
them against the erasure seal. This delivers preference copy custody and the default preference receipt response
minimizer only. Other command/effect/workflow producers, outbox payload minimizers and durable-copy minimizers remain
actual runtime gaps; the shared-history participant stays pending, including for an empty covered prefix.

An outbox event locator identifies `(partition_no, position, event_seq)`. Its minimized storage form retains that
stable identity, event type and schema version while removing payload and subject fields that carry account data.
Readers must recognize a minimized-event marker and preserve contiguous log positions and event sequences; they must
not invent a replacement payload. Delivery dispatch and business-effect completion are separate obligations:
successful dispatch alone does not prove a registered effect finished. A source may remove payload only after every
applicable downstream consumer has durably taken custody of its own payload or completed its effect and recorded
the source handoff. Durable effect locator completion evidence is required by the erasure coordinator's open locator-
work rule. The exact-slot minimizer now preserves envelope count, position, index and original event identity while clearing
subject/data to the closed minimized storage form. Log readers validate count and sequence before substituting
`com.rezics.history.minimized.v1` at that same index. Generic effects persist exact source-slot consumer dispositions
outside DBOS; their checkpoint still proves only enqueue. Native effects admit on the consumer transaction without
creating a generic personal DBOS input. Actual projection inventory and complete effect/workflow copy conversion
remain gaps. Personal Trash changes carry an empty event scoped to the acting account. Clearing and
expiry grant no permission to minimize a content source. Missing classification still throws.

A successful separate shared-history ACK emits only `com.rezics.history.erasure-acknowledged.v1` with version and
outcome, without account subject, actor basis or generic effect subscription. Its native proof gate currently keeps
ACK pending. This closed marker provides no exemption for ordinary account-updated or tombstone payloads.

## Cost

Shared event costs for relay discovery, batch log reads, checkpoint operations, effect enqueue and effect persistence are documented in the [Kernel service Cost table](../../README.md#cost).

| Operation                 | Touches                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Bound                                                                                                                                                                                                                        | Growth check                                                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Consumer lag record       | One conditional write statement per batch with due samples. Each uses the lag version and minimum from its scan.                                                                                                                                                                                                                                                                                                                                                                                                                                                           | One shared reset revision and constant added work per consumer. Idle warm polls skip the write.                                                                                                                              | `test/events/growth-consumer-lag.test.ts`: “Consumer lag record stays within its bound as consumer rows grow”               |
| Consumer lag read         | One primary-key read by consumer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Constant work, returning at most one row from a table with one row per consumer.                                                                                                                                             | `test/events/growth-consumer-lag.test.ts`: “Consumer lag read stays within its bound as consumer rows grow”                 |
| Released projection batch | `projectBatch` locks the consumer checkpoint and reads its bounded outbox slice in one statement, applies at most the fixed batch size without holding a database connection, then compare-and-advances the consumer checkpoint by the snapshot epoch and position. Success persists the advance; empty input leaves the checkpoint unchanged; a locked checkpoint returns busy before apply, while a lost compare-and-set returns busy after apply without this call committing its advance. Grow checkpoint and outbox history while fixing the batch size and payloads. | Constant rows and statements for a fixed batch, logarithmic blocks in checkpoint and outbox history; successful, empty, busy and lost-CAS outcomes have fixed SQL work, with application callback work bounded by the batch. | `test/growth-projection.test.ts`: “Released projection batch stays within its bound as checkpoint and outbox history grows” |
| Effect owner admission    | When registered effects provide `admit`, `relayEffects` applies matching hooks in envelope-position and event-sequence order in one transaction, releases the connection, then enqueues workflows and compare-and-advances the checkpoint. An admission error rolls back the complete batch and skips enqueue and checkpoint movement. Grow matching events/effects while fixing the bounded batch size.                                                                                                                                                                   | O(matching events/effects) application work, one short transaction, and no connection held during enqueue; no history or partition scan beyond the existing relay.                                                           | `test/events/effect-admission.test.ts`                                                                                      |
