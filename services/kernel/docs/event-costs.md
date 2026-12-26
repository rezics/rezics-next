# Bound checkpoints, relay work and effect dispatch

Use the [cost units](costs.md#units-and-assumptions) and [growth citations](../README.md#cost) with the
[Event contracts](../src/events/README.md). A logical DBOS queue partition alone guarantees neither physical
placement nor atomic enqueue and checkpoint progress.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Batch checkpoints

Ensure outside explicit transaction: `core.consumer_checkpoint` W 0/1, partition FK R 1 on insert; lock R
0/1 with SKIP LOCKED, advance W 1 only after nonempty apply; all checkpoint probes use
`consumer_checkpoint_pkey`, FK uses `partition_pkey`. Grow total C and consumers in the anchor partition;
fix consumer, b and apply. Other `readBatch` callers retain this transaction/lock path. The effect relay
uses `projectBatch`: a short snapshot read releases its connection before enqueue; a separate
compare-and-set advances the checkpoint only from the observed position.

Constant R/W, logarithmic shared blocks in C and N; A = 2 busy, 3 empty/stopped before apply, 4 after
nonempty apply including log read; T = 2 (BEGIN, COMMIT/ROLLBACK); apply SQL is extra. Ensure can wait on an
uncommitted insert despite SKIP LOCKED.

## Batch log

`read-log.sql` locks at most one full-key consumer checkpoint and reads one head by `partition_pkey`.
Generate at most b positions, left join outbox by `(partition_no, position)` prefix of `outbox_pkey`, R ≤ bk
events (at most 64 × 1,000 = 64,000 per batch), with one placeholder instead at each missing position (or
one head row when empty), W 0. Grow total outbox and anchor H, both before and after the checkpoint; fix b,
k and payloads.

Rows are linear in fixed input b × k (O(1+bk)); shared blocks are logarithmic in N plus linear in b log N
and b × k (O(log N + b log N + bk)); A = 1 within checkpoint totals, T = 0 additional; sort/validation
operates on returned rows (sort CPU O(bk log(bk))). With b ≤ 64 and enforced k ≤ 1,000, returned event rows
are bounded independently of H.

## Empty relay and resumable prefix

`projectBatch` uses the full `(partition_no, consumer)` checkpoint key for ensure, lock and compare-and-set;
`read-log.sql` reads one partition head and at most `b ≤ 64` positions, each with at most `k ≤ 1,000` outbox
rows. Parsing stops at the first gap, wrong epoch or invalid payload. Deterministic workflow IDs make
partial enqueue replayable. Empty batches enqueue and compare nothing; failed enqueue leaves the checkpoint
unchanged; successful retry advances only to the last validated envelope.

Each attempt has constant checkpoint/head statements and at most `b × k ≤ 64,000` event rows;
callback/enqueue work is bounded by `b × k` with fixed registered effect/type lists and matches. Full-key
checkpoint and outbox seeks keep work independent of older `H`. Empty and failed attempts omit checkpoint
CAS.

## Relay discovery

Startup, checkpoint reset, or more than 128 candidates use the full 4,096-home reconciliation. Later turns
probe the native partition head-change index for writers outside the previous repeatable-read snapshot. Only
changed and previously pending homes need a checkpoint and first pending outbox-envelope probe. The next
envelope uses the exact outbox primary key. Dispatch remains oldest first.

Steady-state discovery reads O(changed + pending homes) rows up to 128, with logarithmic index probes for
later and previously open transactions. Idle discovery reads zero partition rows. Full reconciliation scans
the fixed topology and sorts the lagging homes. Projection cost grows with dispatch and backlog.

The [consumer lag fixture](../test/events/growth-consumer-lag.test.ts) exercises the idle case.
[Relay discovery](../test/relay-effects.test.ts) grows historical outbox entries independently.

## Effect enqueue

The [dispatcher](../src/events/effects.ts) prepares identity originals, then consults the
subscribers for each event type. Native, no-op and already settled deliveries can skip an SDK
enqueue. Each remaining job receives the deterministic workflow ID
`fx:epoch:partition:position:seq:name`. A partitioned queue
uses `effect-name:partition` for the queue key. Governance is unpartitioned. Locator effects
also register their work in a separate transaction before enqueue.

Within a partition, jobs are sorted by position and event sequence with registration order
breaking ties. The dispatcher enqueues sequentially inside each partition and concurrently
across partitions. In the ordinary fixture DBOS touches one `dbos.workflow_status` row by
`workflow_status_pkey` and zero or one `dbos.workflow_input` row by `workflow_input_pkey`.
Grow workflow history and anchor events with fixed batch, event, match and byte counts, then
grow the registrations separately.

The relay releases its snapshot connection before SDK enqueue. It advances with a later
compare-and-set. A lost race returns busy. Reuse of deterministic workflow IDs deduplicates
already enqueued effects on replay.

In the ordinary path each matching job adds `O(1)` rows and `O(log N)` shared blocks.
The fixture counts two application statements and two transaction-control statements for a
new or replayed job. A new transaction commits and a repeated one can roll back. Multiply
by the jobs across `b × k` events. Sorting `m` jobs in one partition costs `O(m log m)`.
The number of input partitions bounds enqueue concurrency.

## Effect persistence

`effects` uses `queuePartitionKey: ${effect.name}:${partition_no}` and `partitionConcurrency: 1`: one effect
executes at a time for each effect/partition pair, in enqueue order; a failing effect delays only its later
events, while other effects and partitions can progress independently. Each partitioned dequeue sweep walks
distinct keys with ENQUEUED workflows using an indexed loose scan. It checks pending ownership and probes
one eligible head per available key. With a worker budget below 8,192, it selects the oldest runnable heads
first so new arrivals in other partitions cannot displace earlier work. The claim rechecks and locks at most
the worker budget or 8,192 heads, whichever is lower. Per matched event's normal workflow execution, DBOS
reads 0/1 status/input/output rows per keyed probe using `workflow_status_pkey`, `workflow_input_pkey` and
`operation_outputs_pkey`; step completion locks status R 1 and upserts `dbos.operation_outputs` W 1 by
`(workflow_uuid, function_id)` PK; terminal completion updates status W 1 and upserts `dbos.workflow_output`
W 1 by `workflow_output_pkey`. Grow total and anchor workflow history; fix one execution, matches and effect
body.

Each keyed read has constant rows (R = 0/1) and logarithmic blocks in N, A = 1, T = 0 standalone (step
replay check reads status plus step output: A = 2); step recording A = 2/T = 2, terminal recording A = 2/T =
2, each with constant R/W and logarithmic blocks in N. Queue recovery, cancellation polling and effect body
are additional; step body retries ≤ 10, not a lifetime recovery cap.

## Effect registration expansion

With `R` registrations and at most `L` types per registration, startup builds a type-to-subscriber
map in `O(R × L)` work. An event type may have at most 32 consumers. There is no global
registration count cap. Direct enqueue still considers all registrations when preparing identity
originals. Subscriber dispatch then visits the matching list. If `mₚ` is the number of jobs in
partition `p`, the aggregate sorting term is `Σₚ mₚ log mₚ`.

A conservative bound for matching and ordering is `O(b × k × R × L + Σₚ mₚ log mₚ)`.
Each persisted job adds constant status/input rows and logarithmic blocks in DBOS history,
plus any owner-specific identity or locator work. The
[expansion fixture](../test/growth-effect-expansion.test.ts) uses 5, 9 and 17 registrations with
3, 5 and 9 matching jobs. Its type-comparison figure is derived from declared type counts,
not a runtime count of subscriber-map lookups.

Growth check: `test/growth-effects.test.ts`: “Effect enqueue stays within its bound as N grows”;
`test/growth-effect-expansion.test.ts`: “Effect registration expansion, deterministic enqueue replay and
failed ordered progress retain derived native bounds”. The expansion test fixes event count and bytes,
varies matching and nonmatching registrations at 1×, 2× and 4×, and independently measures DBOS histories at
256, 1,024 and 4,096 rows. It checks keyed status/input persistence, deterministic replay, and retry
followed by ordered progress; SDK recovery and polling are reported as background work.
