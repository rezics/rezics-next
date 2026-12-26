# Design a native growth check

Use the [Kernel harness](../test/support/growth.ts) to measure one installed operation.
[The point-read example](../test/support/growth.test.ts) holds an anchor key fixed while
the surrounding population grows. Its bound allows constant rows and statements and
logarithmic shared blocks. See the [performance contract](../performance-contract.md)
for domain owners, units and shared ceilings.

## Select the population

Name the tables, partitions and key distributions that grow in production. Include related
history, receipts, outbox, write basis and authorization rows when the caller reaches them.
Vary one relevant axis at a time. Preserve production row shapes, fan-out and placement.
Keep fixed-size roles, definitions or configuration at representative sizes.
Injected planner estimates cannot establish executed cost.

Put growth in `grow(db, scale, previous)`. The previous scale starts at zero. Use the production
writer or [`seed`](../test/support/growth-seed.ts) for the added range. Keep setup and independent
assertions on `admin`. [Seeding evidence](growth-profiles.md#read-a-profile) includes admin writes
but product costs exclude them. Seeding runs without `auto_explain`. The tracker drains submitted
statements, including connection setup, before returning counts or propagating the original error.

[Admission](../test/support/growth-config.ts) snapshots the complete configuration before hooks run.
Supply three to five positive increasing scales with a common ratio of at least four and a maximum
of 4,096. The defaults are 1, 8 and 64, with one warm-up and five repetitions per scale.
Both counts must be positive safe integers.

The total sampling allowance is 64 units. Each check uses
`scales.length × (1 grow + warmups + repetitions + 4 possible cold-backend discards)`.
Five scales at the defaults use 55 units. Three scales with one warm-up permit at most 15
repetitions. Excess work raises `RangeError` before execution. No samples are silently dropped.

`checkGrowth` owns its database through every scale and hook. Calls queue in admission order on
the same database. Independent databases may run concurrently. Use `checkGrowthPair` for two
distinctly named [folded captures](growth-capture.md#choose-a-capture-mode) with identical scales.
Both schedules must fit the same 64 units. At each scale the first profile finishes its grow,
settlement, warm-up, measurement, verification and relation-size read before the second starts.
Charge setup where performed. Preserve separate evidence, failures and verdicts for both.

## Bound each seed batch

[The splitter](../test/support/growth-seed-batches.ts) allows at most **500 rows and 1 MiB of
serialized JSON per batch**, including array framing across tables. Reject a row that cannot fit
before sending that batch. [The atomic ordinal case](../test/support/growth-seed-batches.test.ts)
writes 500 parent rows, one more parent and one child under one commit. When a transaction must
fit those same limits, prove the combined size of the complete ordinals sharing that transaction.
Batch size alone cannot establish it.

- Snapshot the population, range and callbacks before use. Give `finish` a detached `{from, to}`.
  Check persisted rows and finish effects. See [seed identifiers](checks.md#growth-seed-target-identifiers).
- [Value snapshots](../test/support/growth-seed-values.ts) preserve finite JSON values, BigInt as
  decimal text, Date as ISO 8601 and Uint8Array as PostgreSQL bytea hex. Later mutation of a source row
  or nested container cannot change its snapshot.
- Limit traversal to depth 64 and 100,000 visits per 1,000-ordinal input window. Raw byte arrays
  together fit 524,285 bytes per ordinal. Cyclic, unsupported and over-budget values fail with
  the table, row and column before the affected batch reaches SQL.

## Prepare and measure

1. Outside `grow`, `seed` settles with ANALYZE by default. Use `maintenance: false` to manage this
   separately, or specify the affected relations. Inside `grow` defer maintenance to the harness.
   After growth the harness settles the database with ANALYZE. Set `seededRelations` only if the
   list covers every table changed by `grow`.
2. Warm up with the real operation. For consumable state use `warmup` on a spare key through the
   same code. `warmupSettlementOnly` restricts warm-up evidence to writes and transaction closure.
3. Settle pending writes and run optional `prepare(db, scale, repetition)` before each measured
   attempt, including replacement attempts after a cold backend. Preparation runs outside product
   cost. Its nested captures share its ownership. Settle its changes before the operation.
4. Run `operation` with fresh keys where appropriate. The repetition argument starts at zero and
   advances across scales and unmeasured runs. Declare intentional repeated writes.
   Wait for the operation and all registered capture work to drain. Use the optional read-only
   `verify` hook before the next preparation.
5. For each warm-up and measured run, including the last, check the actual transaction tokens on
   every measured database. An open transaction fails even without a write plan. A later transaction
   on the same backend has a different token. The harness never commits or rolls back caller work.

At each scale discard a run reaching a new backend as an extra warm-up up to four times.
Later cold runs retain their costs, occurrences, backend IDs and accepted indexes in
`coldBackendExhaustion`. Only warmed runs establish [the selected verdict](growth-verdicts.md#judge-a-series).

## Settle the affected relations

Use [`settle`](../test/support/growth-capture.ts) immediately before a direct capture if the fixture
wrote data. A bare VACUUM bypasses the transaction checks, target selection and deadline.
Opening a growth database disables autovacuum on non-catalogue tables. Unscoped settlement covers
new tables too. Scoped settlement checks table and TOAST options only for requested relations and
alters only those requiring it.

For each reached database, prior writes identify exact `ModifyTable` targets. Include discovered
trigger and foreign-key effects and `dbos.workflow_status` when present. Between repetitions settle
those identities without ANALYZE. Keep database, schema and relation distinct.
An empty target set still enforces transaction closure without touching unrelated metadata.

The current implementation issues **one `VACUUM (INDEX_CLEANUP ON)` per target**, adding ANALYZE
when requested. A completed call supplies no all-visible guarantee. The
[unrelated snapshot case](../test/support/growth-settle-design-work.test.ts) holds an older snapshot
through settlement. [Transaction checks](../test/support/growth-settle.test.ts) separately detect
an unfinished measured transaction and preserve the physical database identity.

Use one absolute `timeoutMs` per call, 30 seconds by default. `pollMs` is rejected. Retire an
expired admin lease, including a late checkout. On a VACUUM failure report the database from the
held connection or admin URL plus the relation, without another lookup. Preserve the original
cause and keep release errors subordinate. `checkGrowth` records infrastructure failures in
`settleFailures` and shortens later settle timeouts to 900 ms. A measured transaction left open
still fails the check. Inspect competing writers and held locks outside the operation.

## Check the access path

Use [`assertGrowthAccessPaths`](../test/support/growth-access-path.ts) with the measured samples,
for example `assertGrowthAccessPaths(name, report.samples, ['content.report', 'content.report_target'])`.
Check every repetition. For a requested relation larger than eight measured pages, a sequential scan
requires another path. Smaller relations still count fully in the growth series. Verify SQL capture,
retained-plan coverage and usable indexes separately.

Report `reltuples` and `relpages` after settlement. Use the observed footprint directly.
[Metadata lookup](../test/support/growth-relation-identity.ts) uses parameterized chunks of up to
128 measured identities. Require an explicit identity for ambiguous names. Product code must
leave planner method settings (`enable_*`) alone. When a production relation grows, seed it.
Correct a poor plan through query shape, statistics or indexes.
