# Inspect one Main home

Use the [impact reader](../partition-impact.ts) to price a proposed placement before allocating another
database. Supply private observations of **one source** and the relay consumer names required by its
deployed worker. A missing required checkpoint must be visible even if no consumer has started.
The report never authorizes a handoff. It cannot fence writers, prove a target's contents, admit a
restore or sign a receipt.

## Offline use

From the repository root, compare an earlier observation with the current one. Omit the last file
for one snapshot. The consumer argument accepts comma-separated names. Use `-` for an unknown
inventory. Neither invocation needs database access.

```sh
bun --no-env-file services/kernel/scripts/partition-impact.ts .temp/home.latest.json effects .temp/home.first.json
bun --no-env-file services/kernel/scripts/partition-impact.ts .temp/home.latest.json -
```

`effects` illustrates a single known consumer. Include every required name from the deployment.
The report also lists checkpoints observed in either input. Additional checkpoints may belong to
retired consumers. Confirm their disposition with the owner. A truncated list, missing consumer,
missing next log envelope, regressed checkpoint or unknown prepared count needs separate resolution.

- A home owns 16 routes, including the reported endpoints. The route encoded in an ID stays fixed.
  An active source can still accept writes. Fencing any home invalidates complete co-location.
  A moved home cannot answer an ordinary read at its old location. See the [placement
  dependencies](../../../../docs/architecture/scale.md#placement-dependencies).
- `remaining`, `advanced` and `appended` count log positions, serialized as decimal strings.
  Each position may have multiple events and different work. A relay checkpoint can precede
  completion of asynchronous effects. Do not infer completion of dependent work from zero lag.
- Compute deltas only inside the same installation, restore generation, home, node, epoch,
  placement generation, active copy domain and relay reset. Clock reversal and a source rewind
  invalidate that comparison. Start with fresh observations after any such change.
- For a continuously backlogged interval, use arrivals (`appended`), completions (`advanced`),
  outstanding work (`remaining`) and elapsed time in the [capacity model](../../../../scripts/performance/README.md#mixed-record-placement).
  Pass `elapsedUs` unchanged as `windowUs` and use log positions throughout. Recheck the limiting resource
  and oldest unfinished operation separately. A positive drain rate under one load cannot price another.

## Capture during an authorized maintenance window

[Observation SQL](observe.sql) uses a read-only snapshot against Main. Use an explicitly selected
private inspection connection and keep both files outside Git. Platform and Auth do not own these
tables. Empty output, timeout or a missing relation leaves the observation unknown. For example,
with the inspection profile already selected, the following captures home 42.

```sh
psql -XqAt -v home=42 -f services/kernel/scripts/placement/observe.sql > .temp/home.latest.json
```

The query reads only point witnesses and the first 65 checkpoint keys of this home. It returns at
most 64 consumers, with one indexed lookup of the next envelope per lagging consumer. It checks the
local delivery queue and lifecycle lag by home. The database-wide prepared count is instantaneous
and outside the data snapshot. It is withheld when the cluster limit exceeds 256. Any preparation
can hold relevant locks. Resolve decisions through [Main recovery](../../../platform/README.md#storage-and-recovery-prerequisites).
The statement and lock timeouts are five seconds and 500 ms. The reader accepts up to 64 KiB per
file. It performs no retries. Keep output private even though it carries no user data.

## Feed maintenance

During an authorized inspection of Main, use the [lag query](../../src/content/feed-maintenance-lag.sql)
with the installed [retention interval](../../src/content/feed-activity.ts) in milliseconds.
This example uses 30 days. Run it on demand before and after a sweep, never on a request path.

```sh
PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5s -c lock_timeout=500ms' \
  psql -X -v ON_ERROR_STOP=1 -v retention_ms=2592000000 -f services/kernel/src/content/feed-maintenance-lag.sql
```

- Require `missing_homes = 0` to interpret the whole inventory. A timeout gives no observation.
- Compare the count of writable homes with due work and the oldest overdue age in seconds
  independently of blocked homes. Two expired sources in the same home count once.
  An empty category has no age. A zero age can mean a row is due right now.
- `oldest_repair_seconds` and `repair_restarts` refer to the same oldest pending discussion.
  Both are null when no opening awaits repair. A new oldest opening can replace the previous
  one between samples. Unrecoverable discussions need separate source review.

The query uses at most two ordered expiry probes per home and one partial-index seek for the
oldest pending repair. It returns a single aggregate row. Neither recent scheduling activity
nor progress in a different home can clear the blocked count.

## Affected operations

A fence can affect readers outside its home. [Placement policy](../../../../docs/architecture/scale.md#placement-dependencies)
keeps these operations on their certified topology until the owner can prove a replacement.

| Dependency | Behavior when a home is fenced or moved | Requirement before a placement change |
| --- | --- | --- |
| [Point reads](../../src/database/read-snapshot.ts) and single-home commands | Fenced rows can serve reads that require no active writer. A moved home withholds its result. Initial commands require the owning writer. | Keep receipts and the original ordering domain with the owner. Preserve idempotency across response loss. |
| [Feed cleanup](../../src/content/feed-publication.md#retention-and-recovery) and [poll disposal](../../src/content/community-poll-erasure.ts) | Independent active homes can make progress. An empty local cleanup range leaves a global obligation pending. | Persist progress at the owner and revisit every skipped home. |
| [ISBN resolution](../../src/semantic/isbn-editions.ts) and other ordered readers requiring full coverage | A missing certification can invalidate the whole result even for an unrelated fence. Only readers with an admitted routed alternative may select it. | Establish complete routed ordering with disclosure checks, or keep the affected feature on its certified placement. |
| [Library deletion](../../src/library/erasure-participant.ts) and [original-copy roles](../../src/access/live-copy-erasure.ts) | Incomplete owner coverage blocks terminal proof. | Retain every original obligation and collect matching native evidence before acknowledgement. |
| [Prepared Main writes](../../../platform/README.md#storage-and-recovery-prerequisites) and [workflow history](../../../../docs/operations/database-restore.md) | The original installation still owns decisions and recovery. | Carry the unresolved tail, restore identity and writer fences through independently qualified recovery. |

## Handoff boundary

Pin an immutable source cut and inventory with its owner before copying anything. Copy in bounded
pages with the original route, receipt and history coordinates. Persist each cursor with the accepted
page. Carry the log tail and all outstanding delivery obligations. At the final fence re-read the
source end, settle prepared decisions through their original issuer, and compare exact target state,
retention, lineage and downstream dispositions independently. A fence changes the placement generation.
Never reuse an older ordered read or infer inventory equality from matched counters.

Keep the original writer fenced after target activation. Before activation a rollback needs proof that
the target never wrote and native admission of the original source. After a possible target write,
recover the new tail under [isolated recovery](../../../../docs/operations/database-restore.md).
Do not restore service by flipping a flag or decrementing an epoch. A failure to establish either
writer's history leaves both isolated. Physical transfer and its qualification remain separate work.
