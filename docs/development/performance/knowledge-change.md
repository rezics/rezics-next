# One knowledge change

Count an authorized change once, even when it affects many views. The unit
a member buys is an acknowledged durable original with its actual relations,
a recoverable result, and discovery in both physical indexes by the deadline.
A missed read, a missing receipt, stale disclosure or a growing delivery
backlog spoils the result. The [mixed gate](../../goals/performance.md) charges
all of those resources on the same machine.

## Which work must multiply?

A Subject and a post are distinct kinds of knowledge. Their versions,
language choices, permissions and links belong to their respective owners.
One chapter used by several Books can require several changes to membership
and order while retaining one version of the post. The same distinction
applies to a new review of software or a changed classification referenced
by many pages. Count independent effects by the facts that changed and the
destinations that must observe them. A receiver confirming a delivery does
not by itself establish another fact for every reader.

Track three quantities independently.

1. The number of original commits, ordered positions and event slots.
   Only sequence zero starts a position. The remaining event IDs in a
   position still matter to replay.
2. The work to settle each destination. A durable private witness,
   a compare-and-set on progress and a physical index update have
   different prices. Several positions can advance in one transaction.
3. The foreground occupancy, CPU through complete delivery and oldest
   unfinished publication. These include duplicate work and failed attempts.
   Concurrency can shorten the foreground path while increasing the bill.

[Native observations](models/origin_work.csv) for Home A, 60 seconds at
1,000 attempted journeys/s, reconciled 3,002 committed Subjects with
16,749 event slots in 10,233 positions.

| Head of the position           | Count | Question for the receiver                                                       |
| ------------------------------ | ----: | ------------------------------------------------------------------------------- |
| Subject created                | 3,002 | Which facts and ordered identities already exist?                               |
| Semantic links projected       | 3,715 | Did a holder merely acknowledge installation or did another destination change? |
| Subject page work committed    |   512 | What still needs an independent composition delivery?                           |
| Search identity writer changed | 3,004 | Was there a new ownership transition or a confirmed dispatch?                   |
| Other                          |     0 | Is this still the population being modeled?                                     |

Seven consumers each advanced by 10,233 positions. That is 71,631
logical advances. Physical transaction and row counts come from native
counters. Neither the number of events nor the distance traversed says
how many commits, WAL writes, flushes or CPUs were required.

## Replace repeated announcements with private settlement

Use the [validated original](../../../services/kernel/src/semantic/subject-birth-original.ts)
where its bounded shape and live owner state allow it. Reuse the exact
ordered event IDs. The first receiver may deliver related items in one
operation. Each receiver still owns its eligibility decision, authority,
predecessor, failure recovery and erasure. A private settlement must bind
to the delivery it can prove. It cannot represent a new global log position.
Unknown commit outcomes require a read of the matching durable witness.
A missing or conflicting witness is insufficient to report success.

For N births and P positions, let H count qualifying source-holder
settlements and S count qualifying Search confirmations that actually
avoid a new position. Count at most one of each per birth in this model.
Preserve target deliveries, page work, ownership changes, repairs,
and every change outside this case. Holding those other counts fixed gives

```text
positions per birth = (P - H - S) / N
advances saved = (H + S) × number of fully following consumers
```

Even perfect coverage would leave 4,229 positions or 1.409 per birth,
down from 3.409. The upper ratio on this counter is 2.42. Batch packing
and races can change the other counts. Reconcile each component again
after implementation. This arithmetic gives no speedup on the foreground
path unless removing the work also relieves a shared bottleneck.

## What limits useful concurrency?

For U average occupied writer sessions and T milliseconds of occupied
service per timely creation, throughput is 1,000 U / T. Include failed
and retried work in the numerator of T. Increasing the limit only helps
if occupancy rises faster than the price. Home A held 3.174 sessions at
a price of 63.91 ms per timely creation. Delivering 100/s at the same
occupancy requires at most 31.74 ms. Even four continuously busy sessions
would need 40 ms. The clean observed service alone was 48.47 ms.
The [command breakdown](command-boundary.md) already includes pipelining
and the [parallel controls](parallel-creation.md) already share work.

There is a second constraint. At eight or more resident cores the writer
can wait for a busy application thread, a database process, another
transaction or durable storage. Replacing a round trip by more SQL on an
already busy backend may move a wait without changing the limit. Evaluate
each intervention against both occupied time and the machine-wide CPU
budget. Use complete fixed-proportion journeys and check each operation,
late responses, wrong answers, offered load and publication tails.

## Discriminating experiments

- Hold the relays at an idle boundary, charge the entire offer to the
  live foreground including idle workers, confirm zero advances, release
  all relays and follow the same real originals through complete delivery.
  Include an active control in each order. This is a counterfactual for
  contention and deferred cost. It is ineligible for the capacity gate.
- Keep two read event loops and their shared-port distribution. Move
  original submission to an independent event loop while holding total
  sessions, admission, authentication, storage and index work fixed.
  Check whether a clean commit becomes cheaper, retries fall and reads
  recover. Separately addressed diagnostic traffic requires a subsequent
  integrated public-path test.
- Run each durable settlement change against the ordinary path and
  measure coverage, private work, retained positions, both physical
  deliveries, replay, dismissal on withdrawal and processing through
  drain. Compare the joint path for interactions. A measured gain on
  an intermediate counter has to survive the complete mixed offer.

## Reproduction

Pass named returned capacity directories to the [reducer](models/origin_work.py).
It checks the original cohort, reports incomplete consumer distances,
and rejects a paused arm with observed advances. CPU samples bracket
the issuer interval approximately. Keep both sampling errors and the
extra recovery interval. The client backend WAL fields refer to
cumulative timed operations at close and drain. Empty fields predate
that observer.

```sh
python3 -B models/origin_work.py homeA="$E/homeA/data"
```
