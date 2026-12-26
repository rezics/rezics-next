# Measure Search pagination and worker capacity

[Capacity workloads](README.md)

Separate the cost of opening and continuing a result page from the cost of keeping the index current. Check [Search under change](../../docs/development/performance/search-service.md) when a worker falls behind.

## Overlapping published Search pages

On an isolated, ready native Kernel database and index, run
`bun scripts/performance/discovery-pit-overlap.ts REFERENCE.json` with the ordinary server
environment. The command starts a loopback Kernel and a forwarding OpenSearch proxy. Supply
the physical Discovery index, raw query and language order as `physicalTarget`, `text` and
`languages`. Supply the page `limit`, the exact `total` (more than one page), and `keys` for
the first two pages in independent rank order. Each key is an array containing owner, kind,
numeric route and ID. The test holds the first physical PIT opening while an identical request
completes, then follows both returned cursors and checks their orders.

### Full first page at exhaustion and with eligible lookahead

Run `bun scripts/performance/discovery-page-boundary.ts` after the scored window on
the disposable registered A capacity stack. The script uses `KERNEL_URL`,
`DATABASE_URL`, `KERNEL_DATABASE_CONTAINER` and the Book writer in
`CAPACITY_STATE/actors.json`. The HTTP pool must use the application name
`capacity-http` and have no other foreground traffic during the check.

The check creates two Books with the same unique title. A wider anonymous read
checks the published order after each create. It then compares identical one-hit
requests, the complete first key, the cursor, and the next page's key and EOF.
Transactionally installed row triggers count committed HTTP changes on Search's
public-filter tables. The check removes its observation schema and stores the
counts, HTTP outcomes and Book IDs in `CAPACITY_STATE/full-page.json`. The query
has no aggregate count. Run count confidence and its final currentness checks on
their own admitted shapes.

## Search worker capacity receipts

Inspect the registered host's route-level capture offline (not the k6 aggregate report):

```sh
node scripts/performance/search-worker-receipts.mjs <capture.json> ordinary/create-100 rebuild/create-100
```

Foreground successful responses, distinct durable commits, active-generation native settlements and non-serving
generation progress are different measurements. The summary labels a generation active only at the observed edges;
it does not claim uninterrupted ownership, an acknowledged client read, or empty backlog. In particular, compare
the interior sampled rates and their interval separately from whole-window counters that include startup transients.
A routing-authority/certificate mismatch makes an absent visible result unsuitable for attributing relay lag.
The diagnostic does not accept freshness: the route-level aggregate lacks individual exact subject IDs, complete
route observations, and the serving authority's qualification.

An ordinary Subject capture can supply an `ordinarySubjectQueue` object alongside those aggregates. Use one clock,
one `consumer` and one physical `incarnation` per `intervalMs` window. Captures without these observations report
the field as `null`.

- `books` identifies each original by `id`, `home`, and `birth` (`epoch` and decimal-string `position`). Include
  `durableAtMs` only when the durable enqueue boundary is observed. `core.outbox.recorded_at` records transaction
  start, and a client ACK can arrive after commit. `enqueueBracketMs` preserves a request-to-ACK bracket for a
  fresh publish. The readout leaves exact age unknown when only a bracket is available.
- For `settlement`, supply `atMs`, `id`, `home`, `incarnation`, `epoch`, decimal-string `sourcePosition` and
  `physicalVersion`, and the exact native `visibleTransactionId` and `settledTransactionId`. The capture must verify
  the original intent with a matching physical readback. For `checkpoint`, independently supply `atMs`, `consumer`,
  `home`, `epoch`, and decimal-string `position`. Use `timing: 'first-observed'` for an `atMs` captured after a
  positive read. The readout preserves that frontier and leaves exact age unknown. The two frontier observations
  can arrive in either order.
  An authoritative negative read on the same clock can supply `previousNegativeReadStartedAtMs` for that frontier.
  With an in-window enqueue bracket, `durableToSettlementBoundsMs` and `durableToCheckpointBoundsMs` independently
  report an age range. The lower bound subtracts the enqueue bracket's end from the negative read's start and floors
  at zero. The upper bound subtracts the enqueue bracket's start from the positive observation's end.
  The installed fixture observes checkpoint ownership, epoch and reset revision in one query. It omits the lower
  timing bound across a lineage change, disappearance or rewind.
- A Book's `phases` can include `{ state, intervalMs }` spans for `ready` (eligible and unclaimed), `backoff`
  (an observed off-grant wait with a definite retry boundary), and `processing` (after actual grant). Leave gaps
  when polling or clock alignment prevents classification. Overlapping recorded spans fail validation. A censored
  Book retains its observed phase times and has no full lifecycle age.
- `readiness` contains `{ intervalMs, homes }` spans with continuous evidence of the distinct ready, unclaimed homes.
  Include `homes: []` for an observed empty queue. The readout allocates time to zero, one, two, three or more, and
  unobserved time over the full capture window. Isolated scan snapshots do not establish an occupancy span.
- An isolated ordinary runner can record `observeSubjectSchedule` events as `scheduleObservations` in the same queue
  capture. Preserve their order and sequence, including events for other Subject consumers. The readout constructs
  scheduler-observed ready spans between successive edges, and reports complete claim/release pairs as
  `observedGrants`. `observedReadyWaits` reports elapsed time from the first continuous observation of a home at
  the claimed head to its claim, including claims whose release goes unobserved. A change in scan head starts a
  new observation. A gap or scheduler replacement ends coverage. `reset` ends ready coverage while admitted grants
  can still drain. Use explicit `readiness` spans only for disjoint time coverage. A scan head or a successful
  grant does not establish an exact Book's enqueue, settlement, checkpoint, or retry deadline.
  A `parked` release ends its active grant. A linked resumption starts a fresh grant without a ready wait.
  `observedParkedWaits` retains complete off-grant spans whose home and grant sequence match. Any gap, reset,
  or scheduler replacement across the span censors it. These spans can include time waiting to reacquire a grant.
  In the installed outcome fixture, enable `observeSubjectSchedule` and read `workerStats.subjectSchedule` as a
  bounded snapshot. Its `events` are the raw observations and `dropped` records evicted events. Keep each worker
  process in a separate capture window around a restart. Its `sampledAtMs` uses that process's local monotonic clock.

Only compare queue ages and rates for matched capture windows and workload. This optional readout reports observed
intervals and custody frontiers. Sustained throughput still requires the comparable native workload.

An optional `ordinarySubjectCohort` compares consecutive complete cuts of a fixed Book roster. Each cut carries the
same run, clock, workload, release, consumer, physical incarnation and checkpoint reset revision. Every Book keeps
its home and active epoch. Record unborn members explicitly and use null for a frontier whose absence was verified
for that Book. An inconclusive read leaves the cut incomplete. Capture the read start and end with the same monotonic
clock. For a common native cut, bind the roster to one PostgreSQL snapshot, verify exact visible physical versions,
and require the relevant native rows to agree on both sides of that physical read.

The summary counts newly born, newly settled and newly checkpoint-covered Book IDs independently. An edit or a
later version of the same confirmed Book adds no new member. Every comparable pair also reports
`outstandingCheckpointWork`. A Book born by the first cut and still uncovered at the next is outstanding for at
least the interval from the first read's end to the next read's start. The result counts those Books and distinct
homes under the unchanged checkpoint lineage. That work can include homes that are claimed, waiting to retry,
or otherwise ineligible. A zero lower bound leaves the rest of the queue unknown.

Fault-injection cuts omit rates. A steady window with comparable cuts can report bounded per-second rates by
dividing each count by the longest and shortest possible elapsed time. A sustained-throughput result also
requires comparable offered load and continuous eligible backlog over the measured interval.

The installed finite drain freezes eight ordinary Book requests before sending any. The paused worker leaves
that fixed roster durable and uncovered at the opening cut. A later cut requires exact settlement and checkpoint
coverage for every member after resume. The receipt includes the actual home distribution and the request and
resume brackets. Each Book's age bounds use the paused negative cut and its first qualified positive cut for
each frontier independently. Finite-drain cuts report frontier counts and omit rates.

The private fixture supervisor reads the frozen request roster before submission, after the first four Books,
and after all eight. It scopes each lookup to the actual fixture editor, command, home and encoded receipt key.
An admitted slot requires the receipt's Book and the exact native birth event at the receipt position. A slot
with no receipt is recorded as unborn. A present receipt that lacks matching birth evidence makes the roster
unavailable. The returned roster carries no receipt-key material. Its observation brackets stay on the fixture
clock alongside the separate public response brackets.

The finite-drain receipt samples the same worker through the supervisor before the opening cut and after the
closing cut. Each sample carries its own worker timestamp and the caller's request-to-return bracket.
`workerClockEnclosure` reports the outer interval on the worker clock only when request order brackets the
whole cohort window and both samples identify the same worker. This interval may include time outside the
cohort window. It establishes neither a clock conversion nor continuous scheduler coverage.

The installed recovery test returns a JSON receipt through the admitted check's artifact stage when that stage is
available. Its three windows keep Book observations on the fixture clock and schedule observations on each worker's
own clock. Its fault-injected cohort includes only the three named Books, with one cut while recovery is held and
one after settlement. It records the evidence and timestamps for that roster without reporting a rate.
In the raw replacement schedule, `independentGrantWhileProofHeld` bounds confirmed overlap from the worker's
first sample of the parked proof through the independent grant's read release. The independent grant must cover
its Book's birth. The proof connection and contiguous scheduler session must persist through that release, or
the overlap is null. This interval uses the replacement worker clock. The two durable Book frontiers remain on
the separate fixture clock, and this witness cannot measure off-grant retry wait.

```sh
node scripts/performance/search-worker-receipts.mjs <receipt.json> \
  installed-book-observations interrupted-subject-schedule replacement-subject-schedule
```

For the finite-drain receipt, select `installed-book-observations` and `finite-drain-subject-schedule`.

The installed paced-write case keeps the worker running. It warms up two fixed Book slots, then offers twelve
ordinary writes at planned 100 ms offsets with at most four requests outstanding. The ledger retains actual
send and completion offsets, request failures, and offers skipped at the limit. The plan itself supplies no
service rate. Select `installed-book-observations` and `paced-subject-schedule` to inspect its receipt.

Paced cuts bracket the native and engine read with the entire planned receipt roster. A change in that vector
leaves the cut unavailable. The terminal roster provides the identity of a Book that was unborn in an earlier
cut. It supplies no earlier birth, visibility, checkpoint, or owner evidence. The reader emits comparable
frontier counts only for complete fixed-roster cuts, while the raw receipt preserves missing cuts and
unresolved slots. The worker-clock enclosure still requires same-worker samples outside the cut brackets.
`paced-writes` omits rates.

The paced admission readout matches the ordered plan and actual offer ledger to the opening and terminal
native rosters. `ordinarySubjectAdmission` reports planned and attempted writes, checked public acknowledgements,
native admissions, skips and failures independently. A failed request can still have a durable birth. Retain
the actual offsets and admitted home distribution when comparing two runs. Warm-up Books do not enter those
counts. A failure without a retained response supplies no HTTP request or response timestamp for comparison.

The raw paced schedule can contain a worker sample after the first interior native cut and another before
the second. This places the worker-clock interval inside the time between the cuts without converting clocks.
`ordinarySubjectBookBacklog` associates a waiting home with a Book only when the earlier cut already records
its exact birth, the later cut still shows an uncovered checkpoint on the same lineage, and the scheduler
scan covers that birth position. Separately report observed active-grant time and portions without a qualifying
trace. Each histogram span contributes to one bucket for its known lower bound. A zero Book-backed bucket
leaves other ready homes outside the evidence. A reset, missing edge or unbracketed interval cannot establish continuous evidence. These observations
corroborate pending scheduler work. They do not prove that every waiting Book can pass its writer gates, that
all worker slots were available, or that the load supported sustained capacity.

To evaluate a worker change, first restore the same verified publication under the serving routing authority.
Compare ordinary and ordinary-plus-rebuild windows on that input, then compare candidate and unchanged control
within each mode. Keep foreground dispatch, ordinary workers, offered mix and durability fixed. Measure live
obligation age and settlements by generation, separately track bounded rebuild progress, and correlate WAL waits
with each lane. Do not credit ready/shadow settlements as serving progress. Count an exact newly committed title
visible only when the real scoped Search and Discovery APIs each return the expected ID. Preserve the native
Search publication and ACK tests, including restart, partial sink response and visibility-fenced ACK. Do not
promote a scheduling change if it improves foreground throughput by starving live delivery or rebuild.
