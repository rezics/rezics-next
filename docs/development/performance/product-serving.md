# Serving readers during publication

**Single-host A still misses the mixed floor.** At fixed capacity, require timely correct
reads, durable receipts and both indexes keeping up.

## Admission and placement

Run HTTP and the worker separately with one writer authority per home.
Share CPUs with PostgreSQL and OpenSearch. Limit ingress, executor queues
and worker sessions separately. Retain [defaults](../../../services/kernel/docs/listeners.md#default-admission)
unless comparing named configurations. Reserved CPUs can idle beside a backlog.

B shares 15 logical CPUs under 8 GiB. [Subject placement](../../../services/kernel/docs/listeners.md#place-subject-operations-on-private-executors)
uses two HTTP entries and a Search and Create executor. Two B deployments of
`e83b4ea6e9b83` cleared 2/3 and 3/3 live Book offers. Use B for development.
Repeatability remains open and A needs its own evidence.

| Component | Comparison settings |
| --- | --- |
| HTTP | 48 native permits, four bearer and four health permits, 19 shared-policy data sessions and a 200 ms checkout timeout |
| Subject work | Six active writers, 112 waiting places **per entry**, 96 for Search and 192 for Create. Leave the separate Search permit and global Normal queue overrides unset |
| Publication | 18 worker sessions in total including 10 for the relation executor, Subject placement `relations` and one primary search shard |

The settings define an experiment. For each deployment record the actual limits, queue
occupancy, CPU masks, parent quota and active physical generations. A listener count
change can reduce sharing even with fixed aggregate limits. Keep every refusal.

## When to reopen capacity work

At `82722942ca81a` three 90-second offers of 1,010/s on shared A delivered 77.96–81.89
timely creations/s with 5,475 refusals. Both read floors held twice. All 21,819 births
reached both indexes within 5.027 s. Anonymous lookup still missed three of 20 acknowledged
probes. Reserving two of twelve CPUs for publication lowered timely creation in every offer.

Reopen for a changed workload or a proposal that can meet both limits at fixed read load.

1. **Writer time.** Six occupied slots at 100 timely creations/s allow 60 ms per success,
   including failures, retries and time waiting to run. Saving worker CPU alone can leave a writer blocked.
2. **CPU through delivery.** Divide all CPU seconds through drain by offered seconds (`C`).
   At `x` timely creates/s, hold read-only cores `R` fixed and scale the rest linearly.
   The target `t` needs `R + (C − R) × t / x` cores. At 100/s and the earlier read controls
   (4.208 and 4.494 cores), staying within `C` requires saving 10.67–14.28 CPU ms per creation.
   Remeasure reads on matching state before using this estimate.

For a PostgreSQL proposal, measure exclusive CPU across writers, readers and both receivers.
Keep system time and unresolved samples in the denominator. If the entire targeted cost is
below the gap, stop. Otherwise compare the same engine with one change in both orders.
Keep durability, cold starts, disclosure and drain fixed. Measure runnable time separately.

## Which Book visits count

Choose the workload before preparing data.

- The [public catalogue run](../../../scripts/performance/mixed-api.md#mixed-api) uses frozen
  requests, full Detail digests and independently captured orders on the selected catalogue.
  A later import can displace titles even if the selection is deterministic. Preserve the
  order and external bindings across both arms. Restore the complete database and serving
  indexes. A different population needs its own reference.
- The [native Book run](../../../scripts/performance/book-capacity.md#native-book-capacity-run)
  isolates contention with a known catalogue. One Search means First, Next, exact exhaustion
  and the chosen Detail. The two winners must remain ordered across ties. Titles with the
  wrong tag, absent quantity or a word count one below the threshold stay excluded. Each
  signed Create needs its own original and a replay must reproduce the same receipt.
- The [product mix](../../areas/performance.capabilities.md#product-mix) also includes posts,
  votes, community pages and reading. Its [simultaneous visits](journey-status.md#joint-arrivals)
  answer a separate question. Keep the [database and interactive controls](journey-status.md#capacity-and-growth)
  independent too.

## Score one offer

Use a single fixed arrival window. Count only correct completions within it, in originals/s.
The supported mix is `min(Detail / 0.75, complete Search / 0.15, durable Create / 0.10)`.
For example, 800 Details, 160 Searches and 80 creations per second support only 800/s.
The [single-A floor](../../areas/performance.md#acceptance) needs 750, 150 and 100 together.

1. Reconcile the plan against issued, missed, unfinished, failed, late and timely originals.
   Check signed authority, content, order, durable identity and exact replay. Report p95 and
   p99 by action. Time the first usable page separately. A late success stays late.
2. Join each timely creation to the **same** physical event in Subject and Discovery. For
   every birth, including setup, probes and writes with lost responses, require both
   confirmations within 15 seconds of the conservative lower bound on birth. Neither two
   separate counts nor a later quiet queue proves the join.
3. Independently find each acknowledged probe by exact ID through both the signed Subject
   lookup and anonymous filtered Discovery. Require both within 15 seconds of acknowledgement.
   Record probe creation failures, missing hits, replay failures and unavailable polls.
   These probes sample user-visible discovery. They cannot certify every original.
4. Require unchanged registrations, a successful issuer and two quiet samples covering
   outstanding effects, canonical delivery and pending publications. Keep missing offers,
   failed rounds and the first cold start in the result. Report withdrawal and
   [restart recovery](search-service.md#withdrawal-and-restart) independently.

## Repeat the comparison

Use a disposable, [approved check host](../verification.md#check-placement) with the
[pinned issuer](../../../scripts/performance/book-capacity.md#native-book-capacity-run).
From the repository root this reproduces the live workload on A. It adds 3,500 Books
through signed requests four at a time before measuring the opening and two repeats.
Keep the deployment intact across all three offers. Use a fresh label and a fresh
deployment for every independent repetition.

```sh
run="livea$(date +%s)"
result=".temp/book-capacity-$run"
bun scripts/remote-check.ts --allowed-hosts a --slots 2 --memory-gib 8 --bind-source \
  --estimate-ms 4090000 --max-ms 7390000 --returns "$result" . -- env \
  REZICS_CAPACITY_RUN="$run" REZICS_CAPACITY_RATE=1010,1010,1010 REZICS_CAPACITY_SECONDS=90 \
  REZICS_CAPACITY_POPULATION=3500 REZICS_CAPACITY_LIVE_WIDTH=4 REZICS_CAPACITY_WRITERS=240 \
  REZICS_CAPACITY_LISTENERS=4 REZICS_CAPACITY_SESSIONS=19 REZICS_CAPACITY_HTTP_PERMITS=48 \
  REZICS_CAPACITY_PLACEMENT=subjects REZICS_CAPACITY_SUBJECT_WRITERS=6 \
  REZICS_CAPACITY_SUBJECT_QUEUES=112,96,192 KERNEL_SEARCH_PRIMARY_SHARDS=1 \
  KERNEL_WORKER_POOL_SIZE=18 KERNEL_WORKER_RELATION_SESSIONS=10 KERNEL_WORKER_SUBJECT_PLACEMENT=relations \
  KERNEL_CHECK_CONCURRENCY=1 KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CAPACITY_BUFFERS=1 \
  python3 -B services/kernel/test/performance/support/place.py --reserve 0
```

For the A pair use `--reserve 2`. The [launcher](../../../services/kernel/test/performance/support/place.py)
keeps physical siblings together within the assignment. On B use host `b` and four slots.
For the matching CPU set replace `--reserve` with `--primary 0-10,12-15 --publisher 0-10,12-15`
(shared) or `--primary 0-10 --publisher 12-15` (split). Compare other sets separately.
Keep the [actual run limit](../../../scripts/docs/hosts.md#compute-capacity) separate from
the scheduler reservation. Record both. The ordinary
[confirmation run](../../../scripts/performance/book-capacity.md#native-book-capacity-run) offers
1,050/s for 60 seconds and retains its own pass conditions.

Use Python 3.10+ and a nonidentifying label for each private return. For `--budget` supply
measured read cores, active writer slots and target creations/s. The example uses historical
inputs. `pg_cut_min_pct` assigns all extra CPU demand to PostgreSQL, an optimistic lower
bound on the cut required from that engine alone. An unpriced row carries its reason.

```sh
tools=docs/development/performance/models
python3 -B "$tools/window_service.py" series="$result"
python3 -B "$tools/public_discovery.py" series="$result"
python3 -B "$tools/capacity_service.py" --placement series="$result"
python3 -B "$tools/capacity_service.py" --budget 4.494 6 100 series="$result"
```

Match series and zero-based arms by start time against the plan. Only finished offers have rows.
`http_mix` scores timely completions. `delivered_mix` requires physical confirmation of each
counted write. `complete_offer` adds probes, replay, errors and drain. A growing queue,
missing interval or incomplete run leaves capacity open.

Replace `--placement` with `--pressure` for residency, reclaim and stalls. Keep signed sample
offsets. Count worker CPU only inside application CPU. Placement and budget charge the
drain to the original offer duration.

## Measure the serving thread

For diagnosis alone enable `REZICS_CAPACITY_COSTS=1`. Use the same `tools` and `result`
variables with [listener attribution](../../../scripts/performance/book-capacity.md#native-book-capacity-run).
For example, run `python3 -B "$tools/parallel_service.py" schedulers series="$result"`.

| Reducer and arguments in the models directory | Question |
| --- | --- |
| `parallel_service.py schedulers series=PATH` | Was a serving thread running or waiting to run? Compare its CPU with process totals and sample offsets. A missing or stationary queue counter cannot establish zero delay. |
| `parallel_service.py listeners series=PATH` or `conflicts` | How much connection time went to clean, retried and refused writes? A conflict identifies detection, which can occur after the deciding read. |
| `parallel_service.py ranks series=PATH` or `handoffs BASE=PATH OTHER=PATH` | What changed in reused rank groups? For the handoff estimate use one matching rate, duration and listener count per series. The replay cannot establish eligibility. |
| `admission_observations.py placement series=PATH` | Did queued writers actually start farther from occupied homes? Compare conflicts and completions before crediting a scheduling change. |
| `admission_observations.py tails series=PATH` or `room` | Which request and result classes waited? At terminal refusal, what occupied the queue? Repeated observations may count the same job. |

For a **separate** worker observation enable `REZICS_CAPACITY_WORKER=1` and omit both
`KERNEL_WORKER_RELATION_SESSIONS` and `KERNEL_WORKER_SUBJECT_PLACEMENT`.
Run `python3 -B "$tools/publication_work.py" series="$result"`
to count worker calls, CPU, changes and conflicts through the last sample. Use `--sites`
before the series for conflict categories. One worker sample cannot describe the
two-executor deployment. Preserve that boundary when comparing costs.

## Decision sequence

1. Freeze revision, actors, permissions, ordered requests, reference answers, resource
   limits and [journey outcomes](journey-status.md). Include sparse, denied and cold paths.
2. Prove disclosure and replay with the actual owners. Exercise concurrent changes,
   [expiry and recovery](search-service.md), lost responses and withdrawal.
3. Compare candidate and fallback in both orders with identical starting state. Hold
   workload and placement fixed when changing code. Include setup, queues, publication
   age, the final drain and the [visible visit](web-visits.md). Repeat without instrumentation.
4. Reject a disclosure, correctness or durability regression. Report local improvements
   at their actual boundary. Stop if removing the measured cost still leaves the complete
   visit outside its budget.
