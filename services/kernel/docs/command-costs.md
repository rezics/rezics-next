# Bound command execution, replay and paging

The [service table](../README.md#cost) cites the checks. Use the
[cost units](costs.md#units-and-assumptions) for the measured executor paths. The
[command module](../src/command/README.md) owns the execution policy and any specialized preparation.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

The following statement decompositions describe the named fixtures, with their supplied callbacks.
Include current [account admission](costs.md#command-actor-admission), History, real authorization,
domain SQL and any additional owner work when sizing a product command. Measure its actual path.

## New command

The fixture preloads 4,096 full-shape receipts, outbox rows and write bases before the first scale.
It grows all three histories with the command anchor fixed. Captured plans check the receipt point
lookup and one-row partition fence.

1. `time.sql` touches no relation. Authorization runs before the receipt read.
2. Probe `core.receipt` for one row by `receipt_pkey`. On a miss, run the body.
3. Enforce `MAX_COMMAND_EVENTS` (k ≤ 1,000). Excess events roll back with `too_many_events`.
   Validate registered types and stored JSON in memory before finalization and the fence.
   Each event needs one lookup and one precompiled check. CPU grows with total event data bytes.
4. `fence.sql` reads and writes one `core.partition` row via `partition_pkey` and writes k
   `core.outbox` rows via `outbox_pkey`, one `editorial.write_basis` row via `write_basis_pkey`
   and `write_basis_partition_no_position_key`, and one receipt. Each inserted child also probes
   the partition foreign key.

R/W is O(k + 1) and shared blocks are O((k + 1) log N) without a core scan. A = 3 + authorization
and body SQL. T = 5 (`BEGIN`, three `SET LOCAL`, `COMMIT`). Count body work even on rejection
because the event cap applies after the body.

## No-effect command

The command body and authorization finalizer run as for a new command. With a receipt,
`no-effect-fence.sql` reads one `core.partition` row via `partition_pkey` (`FOR SHARE`) and
writes one `core.receipt` row via `receipt_pkey`, including its partition foreign key probe.
Without a receipt the statement reads only the partition row. Neither path writes the outbox,
write basis or partition.

The fixture uses constant rows and statements, with logarithmic blocks in the receipt index.
Add the bounded command body and authorization callback costs.

## Write wait probe

`waitForWritable` sleeps without holding a connection. Its `boundedRead` runs `BEGIN`,
`SET LOCAL statement_timeout`, one `core.partition` primary-key read and `COMMIT`.
The released-command fixture fixes three probes. Grow partition and receipt history with
the deadline and poll count fixed, then account separately for deadline-dependent polls.

Each probe reads one row and writes none. Count one application statement, logarithmic
blocks and three transaction-control statements. For deadline D, at most ceil(D / 25 ms)
probes add rows and statements linear in D. The deadline is configurable and independent
of history, so lifetime statement count has no fixed cap.

## Idempotent replay

Time plus authorization, then receipt R 1 by the full `receipt_pkey`; no fence, body, basis or outbox write.
Grow total and anchor receipts/history; fix key, response bytes and authorization.

Constant R (one receipt) and W (zero), logarithmic shared blocks in N, A = 2 + authorization SQL; T = 4
(BEGIN, two SET LOCAL, COMMIT). Digest mismatch substitutes ROLLBACK.

## Denied replay

Time plus authorization; rejection before receipt means no receipt read or write; an account `receipt-only`
check can read one receipt by `receipt_pkey`, and denies on a miss (a matching receipt is an allowed
replay). Grow total and anchor receipts/history; fix denial path and authorization.

Constant core R (0/1) and W (zero), constant or logarithmic shared blocks in N; A = 1/2 + authorization SQL, T = 4 ending in ROLLBACK.

## One contention retry

Repeat time, fresh authorization/evidence, receipt and body after module or Access-reported
40001/40P01/55P03; same relations/indexes as new command, failed writes roll back. Grow total and anchor
N/P/H; fix k and exactly one injected conflict, excluding fence polling.

The check injects one conflict and makes two attempts, costing at most twice new-command R/W and blocks, A ≤
6 + twice callback SQL, T ≤ 10 (ROLLBACK then COMMIT). Production retries contention with capped exponential
backoff until the deadline; per-attempt work remains logarithmic in N and linear in k.

## Same-partition concurrency

`runCommand` queues same-partition serializable attempts by `(pool, partition)` in FIFO order; queued
attempts hold no connection, and each pool and partition pair admits at most 64 waiters. Grow concurrent new
commands in one anchor partition at scales 2, 8 and 32 while growing the seeded population.

For c concurrent commands, rows, writes and statements are linear in c, while shared blocks are linear in c
and logarithmic in N per command (O(c log N)); the same-pool fixture observes one serializable transaction
per command. Independent conflicts still require a new attempt. Each command retains the new-command cost.

The [gate](../src/command/gate.ts) serializes same-process attempts. Writers in other processes
can still contend at the partition position and retry within the deadline.

## Partition state

`readPartition`: `core.partition` R 0/1 through `partition_pkey`, W 0. Grow total and anchor content/history
while fixing partition key; grow partition rows where representable.

Constant R (0/1), logarithmic shared blocks in N, A = 1, T = 0 standalone; `boundedRead` adds T = 3 (BEGIN,
SET LOCAL, COMMIT/ROLLBACK).

## Import identity history

The [import growth fixture](../test/imports/identity-growth.test.ts) checks fixed public bulk
grant changes and reduced-scope native Auth and Access against actual history at 1×, 8× and 64×.

## Replay authorization and aborted commands

Measure revoked replay and aborted attempts separately from successful commands; trusted authorization fixtures
isolate executor work while the owning Access checks retain their callback bounds.
Measure native SQL statement aborts alongside thrown callback failures.

- Touches: each attempt mints time and authorizes before the full partition/principal/kind/key receipt seek.
  Revoked account and anonymous authorization reads no receipt, even when the key has a committed outcome.
  Anonymous `receipt-only` authorization also refuses before receipt access. Account `receipt-only` reads the
  matching outcome or reports a digest conflict, without running the body or finalizer. Failed bodies, SQL-aborted
  bodies and failed finalizers seek a fresh receipt key, update one `core.partition` row by `partition_pkey`, then roll
  back. The finalizer-failure fixture updates that same row twice. No failed attempt advances the partition or stores a receipt.
  The SQL-aborted fixture adds one relation-free division-by-zero statement and preserves PostgreSQL error `22012`.
  Separate account and anonymous sequences retry the aborted key successfully and replay that committed result;
  the failed mutation, rollback, successful retry and replay all remain inside the measured operation.
- Bound: constant statements and examined rows, logarithmic receipt-index buffers. The fixtures grow 512, 4,096 and
  32,768 same-principal receipts distributed across the anchor and unrelated partitions, holding the replay key,
  response bytes and callback work fixed. Rollback work includes the attempted updates; application callback work
  remains additional in real commands. No history scan, runtime funding protocol or invisible MVCC charge is added.
- Growth check: `test/growth-command-edges.test.ts`: “account revoked command stays bounded as receipt history grows”;
  “anonymous revoked command stays bounded as receipt history grows”; “account receipt-only command stays bounded as
  receipt history grows”; “anonymous receipt-only command stays bounded as receipt history grows”; “account conflict
  command stays bounded as receipt history grows”; “account body-failed command stays bounded as receipt history
  grows”; “anonymous body-failed command stays bounded as receipt history grows”; “account sql-aborted command stays
  bounded as receipt history grows”; “anonymous sql-aborted command stays bounded as receipt history grows”;
  “account finalizer-failed command
  stays bounded as receipt history grows”; “anonymous finalizer-failed command stays bounded as receipt history grows”.
  Same-key retry checks in that file: “account SQL-aborted key accepts a fresh retry as receipt history grows”;
  “anonymous SQL-aborted key accepts a fresh retry as receipt history grows”. Each fixes one abort, one successful
  one-event command and one replay, adding their constant rows/statements and logarithmic index buffers.

## Write wait deadline refusal

The three-scale deadline-refusal fixture advances the test clock after two native fenced probes so the
poll count stays fixed while history grows; the existing real-time deadline outcome remains covered separately.

- Touches: one time mint, receipt miss, failed fence and partition-state read, followed by two native bounded
  partition reads. The partition stays fenced; no receipt or outbox event is retained. Seed receipt, outbox and
  write-basis histories at 2,048, 8,192 and 32,768 rows, holding the command key width and authorization fixed.
- Bound: four fixed application statements plus two probe statements; constant examined rows and statements,
  logarithmic index buffers. Transaction control and the failed fence remain captured. In production the probe
  term is linear in the independent deadline budget, as derived in [Write wait probe](#write-wait-probe).
- Growth check: `test/growth-command-wait.test.ts`: “Write wait deadline refusal stays bounded at three receipt
  history scales”.

## Partition subject keyset continuation

- Touches: `pageSubjects` reads one `core.partition` primary key, then seeks
  `semantic.subject` by its `(route, subject_id)` primary key within that partition's route range. The materialized
  page admits at most `size + 1` subjects, including the discarded lookahead. Each admitted subject probes
  `semantic.term_head` and `semantic.fact` through `current_term_fact` to assemble labels; the lookahead also pays
  that expansion. Obtaining a deep cursor by walking earlier pages is setup, charged separately from resuming it.
- Bound: two application statements in one read-only repeatable-read transaction. With page size `s`, examined term-head
  count `h` per subject (including filtered heads) and surviving fact revisions `f` per head, examined rows are bounded by
  `1 + (s + 1) * (1 + h + h * f)`, with logarithmic index buffers per probe and local label sorting/aggregation
  proportional to admitted term rows. There is no offset or scan of subjects before the full cursor key.
  `s` is capped at 100; this helper does not cap `h`, so its label expansion is not universally constant.
  The label-empty fixture fixes `s = 2`, `h = 0`: at most four examined rows, five index descents and one discarded
  subject for a deep page; empty exhaustion reads only the partition row and seeks beyond the last subject.
  History and unrelated subjects grow independently from 512 to 1,024/4,608/33,280 rows; all selected history uses
  the same route and sorts before a fixed tail. Empty setup removes the outstanding, fact-free lookahead after
  normal pagination issued its cursor. This measures native continuation SQL, not removal cost or eligibility.
  Native plan rows include filter/recheck discards; every repetition checks the ceiling and subject access path.
  Token-only decode is measured separately with zero SQL/plans/rows/buffers. Token CPU follows the [cursor cost](costs.md#cursors-and-seal). Native SQL measurements exclude CPU and a callback's Access cost.
- Growth check: `test/growth-keyset-continuation.test.ts`:
  “Deep keyset continuation stays bounded as selected history grows”;
  “Deep keyset continuation stays bounded as unrelated population grows”;
  “Empty keyset continuation stays bounded as selected history grows”;
  “Empty keyset continuation stays bounded as unrelated population grows”.

Production continuation: `createContextDirectory.list` is the owner-supported viewer/query-bound pagination
boundary. Its opaque cursor binds the original viewer, normalized query, page size, deleted selection, authority and
directory epoch. A request selects at most 100 raw candidates, including rejected candidates and lookahead; for
`k <= 100` raw rows, at most `k` unique Context IDs reach one `authorizedContextMetadata` call and its fixed three
Access actions. Native Context metadata, owner-grant/account anchors and final eligibility revalidation remain
bounded by those IDs and their homes. Candidate rejection still pays that Access work. Each emitted Context expands
its admitted labels within the existing 64 KiB response bound.

Growth check: `test/growth-keyset-continuation.test.ts`, “Viewer/query-bound deep and empty production continuation
retains bounded native SQL and Access work at three independent history and unrelated scales”. The mounted route
issues every cursor and resumes it with the same viewer and full query. At fixed `limit = 100`, the deep suffix
examines 100 candidate rows, admits two bilingual Contexts and denies 98; the resulting cursor examines the last
three denied rows and reaches empty exhaustion. Selected matching history and nonmatching unrelated Contexts each
grow independently through 100, 200 and 400 rows. Native measurements assert candidate and Access relation rows,
plan rows, statements and buffers; cursor CPU is outside those SQL/Access measurements.

Retain `pageSubjects`' partition-only cursor boundary for the raw SQL proof and use the production Context
directory for viewer/query-bound eligibility. The helper has no viewer or Access argument, binds only the partition
and returns no cursor on its terminal page; its disappearing-lookahead fixture remains SQL evidence only.
Measure the production binding independently.
