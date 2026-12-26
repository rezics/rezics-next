# Serving readers during publication

**Keep separate limits on shared CPUs. Single-host A has yet to meet the mixed floor.**
Readers need correct results before the deadline. Authors need durable receipts.
Both indexes have to keep up as new work arrives. Hold the deployment budget fixed
throughout the comparison.

## Admission and placement

Run the HTTP service and ordinary worker as independent processes with one writing authority
per home. Share the available processors with PostgreSQL and OpenSearch. Bound ingress,
executor queues and worker sessions independently. Keep the existing
[listener defaults](../../../services/kernel/docs/listeners.md#default-admission) unless measuring
a named configuration. Reserving an idle lane can strand waiting work in another lane.

For the live Book workload, the working B configuration shares 15 logical CPUs under an
8 GiB run limit. It uses [Subject placement](../../../services/kernel/docs/listeners.md#place-subject-operations-on-private-executors)
with two HTTP entries and a Search and Create executor. On build `e83b4ea6e9b83`, two shared
deployments cleared two of three offers and three of three respectively. B is useful for
development. That variation leaves repeatability open and B cannot qualify A.

| Component | Comparison settings |
| --- | --- |
| HTTP | 48 native permits, four bearer and four health permits, 19 shared-policy data sessions and a 200 ms checkout timeout |
| Subject work | Six active writers, 112 waiting places **per entry**, 96 for Search and 192 for Create. Leave the separate Search permit and global Normal queue overrides unset |
| Publication | 18 worker sessions in total including 10 for the relation executor, Subject placement `relations` and one primary search shard |

The settings define an experiment. For each deployment record the actual limits, queue
occupancy, CPU masks, parent quota and active physical generations. A listener count
change can reduce sharing even with fixed aggregate limits. Keep every refusal.

## When to reopen capacity work

On shared A at `82722942ca81a`, three consecutive 90-second offers at 1,010 originals/s reached
77.96–81.89 timely creations/s. Both read floors held together twice. The deployment refused
5,475 creations. All 21,819 physical originals reached both indexes in time, yet three of 20
acknowledged lookup probes missed public discovery. Reserving two of the same twelve logical
CPUs for publication reduced timely creates in every offer. These observations explain the
decision to stop tuning this configuration. They supply no current release pass.

Reopen when a proposal addresses both of these constraints at the same read load, or when a
changed product workload exposes another limit.

1. **Writer time.** Six occupied positions at 100 timely creations/s allow
   `6 × 1,000 / 100 = 60 ms` per timely creation, charging failed work and retries too.
   Going from the observed rates to 100/s takes 22–28% more completions.
2. **CPU through delivery.** Let `C` be the CPU seconds used through drain per offered second,
   `R` the cost of the same reads alone and `x` the timely creates/s. Holding reads fixed and
   scaling the remainder linearly gives `R + (C − R) × 100 / x` cores at the target. To stay
   within `C`, remove `10 × (C − R) × (100 / x − 1)` CPU ms per creation or show where the
   extra service comes from. For example, `C = 9.32`, `R = 4.494` and `x = 81.89` imply
   about 10.7 CPU ms per creation. The read price came from a separate deployment, so
   remeasure it on the candidate before relying on that estimate.

These clocks overlap. A CPU saving in a worker might leave a writer blocked. An earlier
acknowledgement might increase the oldest pending change. Measure both through recovery.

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

For the paired A comparison use `--reserve 2`. The [launcher](../../../services/kernel/test/performance/support/place.py)
keeps physical siblings together and uses only the assigned CPUs. On B select host `b` and
four slots. On a matching assignment use `--primary 0-10,12-15 --publisher 0-10,12-15`
for sharing and `--primary 0-10 --publisher 12-15` for the split. Supply these instead
of `--reserve`. A different CPU set needs its own comparison.
Keep the [actual run limit](../../../scripts/docs/hosts.md#compute-capacity) separate from
the scheduler reservation. Record both. The ordinary
[confirmation run](../../../scripts/performance/book-capacity.md#native-book-capacity-run) offers
1,050/s for 60 seconds and retains its own pass conditions.

Reduce each private return with Python 3.10 or newer. Each command reads the directory
and writes aggregate rows to standard output. Use a nonidentifying series name.

```sh
tools=docs/development/performance/models
python3 -B "$tools/window_service.py" series="$result"
python3 -B "$tools/public_discovery.py" series="$result"
python3 -B "$tools/capacity_service.py" --placement series="$result"
```

Match rows by series and zero-based arm in start order. Check the count and order against
the plan first. Only finished offers have rows, so an interrupted run cannot establish
which slots passed by ordinal alone. `http_mix` scores timely completions. `delivered_mix`
restricts successful writes to the matched physical confirmations. `complete_offer` adds
the probe, replay, error and drain checks for **that offer**. Check worker debt during
the window as well. A growing queue, missing interval or incomplete run leaves capacity open.

Use `--pressure` in place of `--placement` to see sampled resident memory, reclaim and
stall counters. Keep the signed sample offsets. Charge process and engine CPU once each.
Worker time is already inside application time. The through-drain columns for placement
divide the complete cost by the original offer duration, so a slow drain cannot reduce it.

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
