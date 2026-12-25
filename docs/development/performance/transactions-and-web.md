# Transactions and Web critical paths

[Runtime performance index](README.md) · [Capacity and measurement](capacity.md)

## Create: long, shared exclusive sections

- **Current writer:** [identity birth gate](../../../services/kernel/src/command/gate.ts) keys the native advisory
  lock by the exact command home. Commit `571a41ceefd64` introduced the certified home birth and replaced the
  old `home % 64` key. The waiting path can acquire a session lock, prepare fresh authority while holding it,
  and transfer that lock to the writing transaction. The transaction releases it on completion. At each
  actual home, compare arrival rate, hold time, skew and complete retries.
- **Historical measurement:** All 12 sampled HTTP-to-HTTP heavyweight blocker pairs in one mixed sample mapped
  to the earlier identity-birth gate. Its keys used `home % 64`. Individual collision causes and the share
  of all waiting time remain unverified for that sample.
  A separate registered 100/s Create window recorded 1,562 serialization failures across attempts including retries
  and 1,902 durable commits. Attempts and unique grants or commits are different units.
- **Measured separately:** In 12 sequential Book creates, deferred-constraint checking wrote 15 erasure sources,
  15 erasure locators and one provenance row per command; its median WAL insertion delta was 23,508 bytes and
  measured phase time 3.40 ms on a tmpfs-backed fixture. This quantifies work under the lock, not disk commit time
  or proof that those records are redundant.
- **Already fixed in part:** `00af5958bac` coalesces same-writer title-home invalidations. In paired 12-create
  components, relevant WAL records fell 21 → 3 and record bytes 1,323 → 222 at the median. This is not a mixed
  throughput or commit-latency measurement.

Compare creations in the same home and in distinct homes, including historical stripe siblings. Capture key
identity, acquisition-to-commit time, retry causes, WAL and correct durable outcomes. Any change to protected
work must preserve global namespace identity uniqueness, deduplication, current authority, erasure and
uncertain-commit replay. The transaction commits provenance and outbox atomically with native state.

[PostgreSQL explicit locking](https://www.postgresql.org/docs/18/explicit-locking.html) documents advisory
lock scope. Its [serialization retry guidance](https://www.postgresql.org/docs/18/mvcc-serialization-failure-handling.html)
requires retrying the whole decision-producing transaction, not merely rerunning one SQL statement.

A native row-trigger trace on 12 independently created Books found an INSERT followed by a Subject UPDATE
changing only `canonical_name` on all 12. A candidate narrowed the Kind Type Subject trigger to the columns
used by its anchor. In a 48-create reference/candidate/candidate/reference run, the stored fence version for
one/two-label Books changed from 3/4 to 2/2. Successful creation p95 was 61.0/70.2 ms. Holding the actual
anchor row lock blocked a direct canonical-name update only on the reference, while a security revision
update still waited on both. A normal HTTP terms edit still waited on both arms: the reference first waited
updating the Subject and the candidate first waited inserting its revision. Both edits returned 200 after
release and persisted the requested label. The isolated lock shortcut failed to remove the user-visible
wait and was rejected.

Prefilling `canonical_name` on INSERT does not replace the fact-driven UPDATE. That UPDATE advances the
Kind Type anchor, identity writer and dirty witness, home canonical generation and global traversal sequence.
It also takes the changed-row path through the purge hold check and schedules deferred erasure capture.
The label batch intentionally emits a signal for each mutation. Any replacement must compare those exact
effects for ordinary Create and Terms edits, then verify the published name and receiver acknowledgement.

Multi-label mutations now perform one normal canonical Subject update and group the remaining change signals.
That update takes the live row and purge guards, schedules erasure and advances the title witness. The batch
advances the Kind Type, identity and Search generations by their original counts. It removes repeated physical
Subject updates and identical deferred captures for the other labels in the same statement.

A PostgreSQL 19 migrated fixture compared the original and candidate in original/candidate/candidate/original
order, with six observations per arm at each width. At 510 withdrawn labels the holder updates and erasure
trigger calls each went from 510 to one. The name, Kind Type, home and traversal generations, identity writer
and dirty witness, and title revision matched. Median execution of the native term statement moved from
139.83 to 12.60 ms at that width and from 30.78 to 30.70 ms at two labels. The fixture seeding bypassed
triggers, the comparison executed the installed body and real triggers, and each sample rolled back.
These timings exclude COMMIT and the separate flush of deferred capture, and give no mixed throughput credit.
[Native width regression](../../../services/kernel/test/semantic/record-source-set.test.ts) ·
[Book record and replay regression](../../../services/kernel/test/semantic/subject-erasure-source.test.ts)

Another isolated candidate read current-transaction erasure provenance in the same native statement as the
role list. Four blocks in reference/candidate/candidate/reference order created 48 Books. The recorded
locator and source membership counts matched by role and store for each input, and all four sampled
idempotent replays returned the original Subject. Median deferred-constraint time was 3.82/3.75 ms and
p95 was 7.99/8.00 ms. Median self time of the targeted role function was 2.12 ms in each arm. The smaller
statement count did not justify adopting the candidate or running a mixed-load qualification.

A focused tagged and word-counted Book replay on `7b82c68dc255d` timed nested SQL during the mandatory
constraint drain. In the two warmed observations the twelve exact basis and fence reads together took
0.166 and 0.161 ms. The role union, provenance read and completed-home update brought the combined totals
to 0.379 and 0.369 ms. The twelve locator insert statements took 3.045 and 2.894 ms including their Source
record triggers. Pre-COMMIT validation took 6.48 and 5.36 ms. The remaining work includes genuine per-role
locator and immutable Source writes. The measured read cost leaves little room for a cross-trigger authority cache.
[Per-statement deltas](../../../.temp/book-create-constraint-sql/native.log#L13)

The deferred source-set member trigger can visit several fact leaves that carry the same inherited
account and role. A second candidate joined the same leaves to their existing locators and registered
each distinct account/role pair once for the new member. In 48 durable Book creates with zero, eight
or 32 aliases, both versions made zero inherited-role registrations inside this trigger. The new
member did not yet have previously registered fact locators to inherit. This removes that mechanism
from the ordinary Create capacity investigation.

On 48 HTTP term edits to previously committed Books, the 32-alias case reduced total locator
function calls from 100 to 38 per edit. Median time inside the member trigger fell from 11.23 to
3.64 ms. Both versions preserved the extra role attached to a single old alias, source and locator
group counts, relative source/delivery positions, and idempotent replay. Across the eight edits per
arm at this width, whole-request median fell from 54.37 to 45.32 ms and p95 rose from 59.64 to
77.76 ms. These isolated PostgreSQL 19 samples do not justify a serving change.

A registered 15/s Create window traced 2,409 native erasure-role captures for 301 writes.
A single-label Book has seven original stores with distinct actor and operator roles,
plus its actor write-basis locator. A prototype projected native fields once per
distinct store and record in each INSERT, and wrote the distinct role records together.
It used a PostgreSQL INSERT transition table and kept the existing row trigger for
UPDATE. [PostgreSQL transition relations](https://www.postgresql.org/docs/19/sql-createtrigger.html)

An isolated pair on the published 7,271-Subject generation ran four alternating blocks
(reference, candidate, candidate, reference) of twelve authenticated HTTP creates.
Each arm persisted the same 15 or 19 locator/source rows for single- or two-language
Books, including the same provenance and native-field shapes. Eight sampled replays
returned the original Subject. Median deferred-check time moved from 4.59 to 4.38 ms.
The warm final reference block was 4.19 ms against 4.46 and 4.38 ms in the two
candidate blocks. Whole-request medians were 32.13 and 31.38 ms. The comparison
did not establish a repeatable saving worth a trigger and schema migration.

### Future role grants and cross-home Book creation

A controlled ordinary Book test held the first writer immediately before COMMIT. A second writer on a
different home waited on that first transaction inside resource role initialization. The wait reproduced for
same-stripe and distinct-stripe historical placements and also for a different author. PostgreSQL's lock log
identified `access.current_resource_role_subject_frontier` in `touch_current_resource_role_subject`. Initial
revision authorship uses the author route. The standing classification role uses the shared route zero.

A fresh grant with a finite lower bound after its resource projection point only adds a due interval. The
inverse readers bind their current evidence to the earliest matching due boundary. An earlier due can shorten
that interval. At the boundary the readers wait for due promotion, which updates current keys and the subject
frontier together. The Access writer defers the shared subject update only for that fresh future insert.
Immediate grants, mutations, installation and due promotion keep the existing update path.

The candidate returned 201 for each of three independent-home requests while the first transaction remained
open. The independent requests took 145, 89 and 64 ms in the final observations. The same-home writer waited
for the first transaction. The held control used the normal Book HTTP handler, preserved durable replay and
priced a specific lock. Mixed throughput and representative tail remain unmeasured.
[Control](../../../.temp/book-current-birth-home/wait.log#L6) ·
[PostgreSQL lock context](../../../.temp/book-current-birth-home/source/.temp/book-retain-wait/birth-wait-db.log#L528) ·
[Final overlap](../../../.temp/book-role-overlap-final/native.log#L6)

The due worker now combines the subject frontier update within its existing atomic batch. Each successfully
promoted boundary contributes its version increment, and each subject route keeps the latest processed time.
The worker retains exact per-resource key writes and removes each tagged due boundary individually. In a
matched stock, candidate and stock replay after six ordinary Book creates, 14 boundaries changed the same
native keys, queue and frontier values. Subject frontier writes fell from 14 to 2. Foreground and mixed
throughput were outside that comparison. [Native due-batch receipts](../../../.temp/book-role-promotion-final/native.log#L6)

### Book Create with and without the ordinary worker on A

The four-listener ordinary Create cell also sets a lower bound on its successful tail. Across all four listeners the maximum elapsed time to return from one successful normal acquisition through drain was 666.931 ms. Subtracting it from the 1,366.25 ms successful p95 leaves **at least 699.319 ms**, even if every winning original could remove its entire first acquisition and all later work kept the same price. The cell's 100 ms diagnostic threshold therefore requires a change beyond that first wait or a materially different contention pattern. Under the existing route, 2,000 successful originals by cutoff require two normal grants and one bearer grant each. Even the enclosing counts leave at least **568 additional normal grants and 291 bearer grants** to complete. The source and cumulative counters cannot select a larger queue or establish a causal result from higher concurrency. [Original counts, percentiles and listener maxima](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/ordinary-wait-owner/cutoff-and-first-wait.md)

The private comparison runner now binds each original's two normal acquisitions to the first statement of its actual Book transaction callback and the current PostgreSQL client lease. It records repeated callback entry on retry, an unentered callback on replay, and the terminal commit or rollback separately. A mismatched client or request remains unclassified. The instrumented and plain processes matched all 12 portable responses across three installed revisions. The command seam used an in-memory pool and executed zero SQL. A native paired capture is still needed to allocate the per-original delay and price a physical change. [Joined observer and installed comparison](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/ordinary-wait-owner/book-boundary.md)

In a registered Create-only 20-second window at 100 offered/s, four HTTP processes with ten data connections each delivered **99.8 timely replies/s** with workers off. The 2,001 distinct committed Books included five late replies. Neither Discovery generation settled those births. The ordinary scenario delivered **79.65 timely replies/s**, with 1,647 distinct committed load Books and a 1,366.25 ms successful p95 (1,428 ms across all attempts). Its separate acknowledged probe made 57 searches and missed the 30-second observation deadline. The active Discovery generation settled 797 of 1,648 births and the ready generation settled zero. The 220 accounts and ordered public inputs match. The registered driver generated its Create key prefix independently in each setup. The two native Create rosters by key and home were not retained. The counters therefore price each run individually. They cannot isolate the effect of enabling publication. [Grade and scope](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/decision.md)

The four listeners recorded 1,737 successful bearer acquisitions over an interval enclosing all 2,001 ordinary Create originals and their replies. A successful original requires a bearer grant. After the 1,646 successes through drain, at most 91 acquisitions can belong to failed originals, even assigning every probe grant to the scored workload. At least 264 of the 355 failures and at least 230 of the 321 overload replies ended before a successful bearer acquisition. Holding admissions fixed, making every admitted failure succeed gives at most 1,737 replies through drain against 2,000 needed inside the window. A shorter downstream write could still release capacity upstream. Distinguish a full request queue, an expired deadline and an ingress byte reservation at the first terminal failure, and count unique durable replies and publication on the same schedule. [Counts, source binding and latency denominators](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/ordinary-wait-owner/decision.md) · [AWS engineering account of goodput under overload](https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/)

Create placement depends on the account ID, action, full idempotency key and route configuration. A separate pair of historical local mixed runs had 422 ordinals with committed Books in both. None of those ordinals reached the same home in both runs. Match future A arms with a fixed driver incarnation, identical route configuration and actor rotation, independently cloned starting states and separate ACK captures. Check the home for each shared committed ordinal and report the unmatched ordinals separately. [Placement source](../../../services/kernel/src/semantic/subject.ts) · [Paired input check](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/paired-inputs/decision.md)

The registered file hashes identify the same Book creation body, admission gate and transaction retry tail in A and the two installed releases. This includes the 64 identity-birth lock stripes and the two parity retry groups. Both historical arms used them. The independent command preparation clock uses a different connection helper today. The current ordinary publisher also overlaps two reads that A ran serially. Both installed arms already include that overlap. The historical launcher enabled a visibility probe in the ordinary arm and restricted Discovery work to the active generation. Its application manifest omits database DDL. These differences limit what the old rates can predict for a full current run. [Application source joins, preload and exact scope](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/paired-inputs/source-join.md)

Per timely load reply, cumulative HTTP pool counters bound released session time at **48.24–50.72 ms** in the foreground-only scenario and **225.94–240.24 ms** in the ordinary scenario. The latter includes probe traffic. Ordinary pool acquisition cost at most 1.12 ms per timely reply. Both the number of releases and time per release increased. The two cells executed the native identity-birth initializer and closed deferred constraints. For the latter statement mean database executor time rose from 6.85 to 19.51 ms. The separate one-process P3 trial that delivered 9.2 and 7.5/s cannot establish a regression from this run. At the 7.5/s candidate price even its on-time winning writer held **59.20 ms**, exceeding the 55 ms allocation before charging failed attempts. Preserve the same fixture, process and pool placement, ordinary worker and probe load when testing a successor. [Counter bounds](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/result.json) · [P3 winning holds](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retry-cost/receipt.json)

The same-A 9.2/7.5 pair gives a stronger test of a retry-only fix. Keep the measured completion roster and prices of all exact winning leases, including replies after cutoff. Set every other lease charge to zero. Per **timely** original the control still owes **55.277 session-ms** and the candidate **64.581**, against the 55 ms allocation. If even the 20 late control winners were free, the 184 timely winners would leave at most **0.511 ms per acquired serialization failure** at the recorded count of 1,664. The actual time spent in those failed acquisitions is unknown. A redesign can change both the number of failures and when winning requests complete. Grade it on all occupancy and the new timely roster. [Paid-winner derivation](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retry-cost/receipt.json)

In the four-process 99.8/79.65 comparison, matched service-counter spans of about 16 seconds put PostgreSQL at 2.95 cores with workers off and 6.29 cores in ordinary operation. The observed worker and OpenSearch increase combined was about 1.30 cores. Ordinary work can delay foreground SQL or cause more repeated work. Process totals cannot attribute that difference to any one worker. A separate 48-send ready-time replay found zero coalescible pairs at a two-millisecond cutoff. Credit a cross-home sender only for overlap at the actual dispatch boundary. A matched ordinary comparison must show which physical sends disappeared, what happened to database lease time, and whether both publication obligations kept pace. [Component costs and matched clocks](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/ordinary-critical-cut.md)

**Implementation decision.** Keep one home-ordered durable commit for each original Book and its replayable receipt and outbox. Price the independent publishers on the same run. For the four-listener ordinary cohort the existing 225.94–240.24 database session-ms per timely Create would require a reduction of **170.94–185.24 ms** per timely Book to fit a 55 ms allocation at fixed surrounding prices. That is 75.7–77.1% of the observed charge. The foreground-only arm's 48.24–50.72 ms per timely Book shows that this implementation family can cross that resource threshold on a lighter workload. Its 99.80 timely/s is below 100/s. Keeping the critical transaction short, removing unrelated writer contention on shared revision rows, and sharing physical flushes across independently ordered commits are transferable mechanisms. PostgreSQL already provides group commit with synchronous durability. Extra clients or an explicit delay only earn the improvement they produce with ordinary publication enabled. Measure all session holds, including late winners and failed attempts, alongside timely 201s and both publishers. On a single home receiving 40 Books/s the actual ordered resource must still spend less than 25 ms per original on average. [Matched four-listener demands](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/ordinary-critical-cut.md) · [Observed writer contention](indexing-and-relays.md#ordinary-subject-writers-in-different-homes-update-the-same-revision-row) · [PostgreSQL synchronous group commit](https://www.postgresql.org/docs/18/wal-configuration.html)

#### How much database occupancy is inside the scoring window?

In the 100-offered pair, the four HTTP data pools spent **at least 346.722 session-seconds** holding connections entirely inside the 20-second ordinary-worker window. In the foreground-only window, even charging the surrounding idle-to-idle interval gives **at most 101.232 session-seconds**. This counts all instrumented HTTP data leases, including probe work. A checkout can hold a connection through I/O, lock waits or application work. The cost unit is occupancy. [Verified samples, per-pool endpoints and calculation](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/contained-leases.json)

The database CPU counter bounds how much of that residence could have been the checked-out backends actually running. In the ordinary cell the entire PostgreSQL cgroup consumed **at most 148.062 CPU-seconds** in an interval enclosing both scoring edges. The cgroup identity remained fixed. Timestamps precede reads, so the left sample was chosen early enough that the *next* sampling cycle had already begun before the score opened. Giving every CPU microsecond to the foreground leaves **at least 198.660 session-seconds**, or **57.30%** of occupied time, with the associated database backend off CPU. That includes inter-statement application work, IPC, lock and I/O waits, and runnable or idle time. Checkout queueing before a lease began is excluded. Keeping all those durations fixed while making PostgreSQL execution free would still exceed the 110 session-second allowance by **88.660 seconds**, or **44.33 ms per target Book**. Shorter critical sections can also release followers earlier. Credit that indirect saving when measured. The corresponding foreground-only floor is 29.360 session-seconds, below the allocation. The calculation does not identify a particular blocking owner. [Counter join and raw input hashes](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/lease-cpu-bound.json) · [Reproducer](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/lease-cpu-bound.py)

The four actual HTTP listener PIDs behind those pools used only **8.28, 8.09, 7.75 and 8.75 CPU-seconds** over the enclosing ordinary interval, or **32.87 seconds combined**. Credit every listener CPU second to one held connection and every database CPU second to one foreground backend, even when these computations overlapped or served unrelated work. The counter-based remainder is at least **165.790 session-seconds**, exceeding the 110-second allowance by **55.790 seconds** or **27.895 ms per target Book**. A further full second of counter tolerance still leaves 54.790 seconds over budget. The foreground-only cell has no excess under the same calculation. The accounting rejects savings confined to directly attributable execution under unchanged waits. Reducing contention can free many other held connections at once. With database cost fixed, even eliminating all listener computation would need to recover more than **7.20 session-seconds per listener CPU-second** to fit this window. Preserving the database's work and relocating one deterministic request calculation provides no evidence of that multiplier. [Four pool owners, raw digests and window bounds](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/listener-residence.json) · [Offline reproduction](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/listener-residence.py)

A matched portable replay on the eight retained native original IDs and one-label Book bodies quantified two such calculations. Every callback produced an empty relationship delta. Omitting the delta and providing the precomputed label component saved **9.952 µs** inside the callback at the paired process replay's median. Component preparation still cost **1.478 µs** outside. The eight exact receipt replays never called this code. In the byte-matched A writer the preceding step must successfully update the partition's visible Subject count. The ordinary cell recorded 2,604 completed updates of that top-level statement under the measured role through drain. Giving every one the local median saving would recover just **25.915 ms** over the entire run. The fixed-population deficit would require **90.907 net session-ms per such update** from this cut alone. The SQL count includes other callers and retries. Transferring this local operator price to A is a sensitivity calculation. A Book with an author relation does produce an event, and a route-key-bearing label can require native Source evidence. This small cut removes zero SQL commands and supplies no measured lock, retry or queue relief. Prioritize a change that reduces complete acquired attempts or cuts occupied intervals for multiple requests. Measure the client query intervals and their complement on each physical lease, including losing attempts and the exact committed 201. A client awaiting a query may be waiting for its event loop, the driver or the database. The runnable paired fixture binds each physical checkout to the caller that requested it, unions overlapping query intervals, and independently reads the original receipt, revision and outbox before replay. Eleven portable checks cover the source identity, reentrant client delivery, incomplete observations and transaction outcomes. [Full Kernel entry and evidence boundaries](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/ordinary-lease-cut/README.md) [Paired result and exclusions](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/pure-writer-inputs/decision.md)


The same ordinary pools enclose at most 22,122 distinct acquisitions intersecting the window and contain at least 20,677 complete ones. Even spreading the off-CPU floor over the upper count gives **at least 8.980 ms per intersecting lease**. If a redesign preserves that mean, 110 session-seconds buys at most **12,249 leases** with positive headroom even with zero PostgreSQL CPU, or about 6.12 per target Book versus at least 10.34 historically. A design keeping the existing number must materially lower residence per lease. These counts include the auxiliary probe and attempted commands. Shortening a single transaction can release multiple queued commands, so deduplicated work and time saved by followers need separate measurements.

The ordinary historical command can borrow a separate connection to obtain the fresh preparation timestamp after taking the home gate. A receipt-miss retry that already owns a writer reads its timestamp on that connection. The 3,482 successful executions of the matching time statement across all roles through drain are a generous ceiling on removable ordinary clock-and-writer checkout pairs. Even full credit would leave at least 17,195 of the fully contained historical leases. To recover the measured occupancy deficit from this change alone would require 67.98 net held milliseconds per credited pair. The SQL execution counter does not establish such a saving. Moving a timestamp before the home gate can change which decision the request observes. [Matched source and lease-count bound](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/paired-inputs/clock-lease.md)

The pool observer records the full elapsed duration on release. Take two samples strictly inside the scoring interval. Let `R` be their difference in cumulative hold-ms, `L` the number leased at the first sample, and `M` the maximum full lease recorded through the second sample. At most `L` of the releases could have been acquired before the first sample, so **max(0, R − L × M)** is a lower bound on *complete* holds inside the interval. For the upper bound, use cumulative releases between the nearest empty samples enclosing the scoring interval in each pool. Their difference covers every instrumented interval that intersects the window. This method needs neither a throughput extrapolation nor the assumption that opening and closing work balanced. [Offline reducer and input fingerprint checks](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/contained-leases.py)

At 100/s and a 55 session-ms allocation, all **2,000 target completions** together have 110 session-seconds. Even granting the missing timely replies at zero extra cost, the ordinary-window lower bound exceeds this envelope by **236.722 session-seconds**, or 11.84 continuously occupied connections. With this accounting a candidate needs at least a **68.27%** reduction in whole-window occupancy. If probes have a separate allocation, debit their measured occupancy to it. The difference between ordinary and foreground is at least 245.490 session-seconds. If a design keeps that whole difference while eliminating all foreground work, it still misses 110. If it keeps foreground work fixed, it must remove at least **93.18%** of the observed extra occupancy to fit. These are counterfactual bounds for this pair. Measuring which leases grow under ordinary publication requires matching each acquire and release to its request, transaction attempt and overlapping writer. A structural fix can reduce both base service and contention.

At least **20,677** ordinary leases both started and finished inside the interval. Preserving that many acquisitions leaves at most **5.32 ms mean complete hold** even if every crossing lease is free. At eight of nine in-window PostgreSQL samples an HTTP backend was waiting on an advisory lock. The foreground had such a wait at two of ten samples. The archived blocking two-integer advisory-lock statement ran **835 times for 39.173 executor-seconds** in the ordinary level including drain, versus **137 times for 2.462 s** in foreground. The matching source waits on the identity-birth stripe, re-prepares after a contended miss and takes the lock into the writing transaction. The samples contain no key or blocker PID to attribute individual waiters. [Per-sample wait counts and statement deltas](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/contained-statement-comparison.json) · [Native transaction handoff](../../../services/kernel/src/command/gate.ts)

As a deliberately favorable comparison, credit the entire measured executor time of that blocking call, the identity initializer and deferred closure, across all roles through drain, as direct session savings inside the window. Their sum is **88.556 seconds**. At least **148.165 session-seconds** of the deficit remain under that accounting. A narrower writer could still remove that time by preventing retries or releasing *other* leases earlier. Compare distinct homes on the same stripe, distinct stripes and a true-hot home with ordinary workers on. Join original, attempt, key, holder and waiter intervals to identify which extra acquisitions or hold time actually disappear. Preserve exact replay, authority, total order on each true home, deferred validation and durable outbox in each arm. [Matched workload and native SQL scope](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/ordinary-critical-cut.md)

The historical stripe layout suggested routing a ready writer by its physical birth stripe before taking a PostgreSQL lease. The application gate used pool and home, while the native transaction used `home % 64`. That proposal addressed the earlier lock key. The current native gate uses the exact home. Grant the historical proposal all 39.173 seconds of the recorded completed blocking statements at no new cost. The ordinary cell would still need at least **197.549 additional session-seconds** of held work to disappear at fixed prices. Giving away all four disjoint Source-set SQL statements as well (7.597 seconds across all roles through drain) still leaves **189.95 session-seconds**, or **94.97 ms per target original**. These optimistic credits cannot establish the unrecorded cost of aborted statements. A real gain of this magnitude would require fewer or shorter other leases, including followers and retries, beyond the measured blocking statements themselves. Pair the same actor/key schedules across all four listeners and identify which other leases disappear; a moved wait with the same effective gate service leaves the true-home limit unchanged. [Native gate and queue keys](../../../services/kernel/src/command/gate.ts) · [Retained blocking-statement counters](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/contained-statement-comparison.json) · [Source-set costs and independent hot-home bound](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/prepare-independent-command/decision.md)

VoltDB executes a parameterized transactional procedure where its data live and batches its internal SQL. It distinguishes single-partition and multi-partition procedures by the data the procedure actually needs. The transferable design for a new, single-label Book is a single-original native writer for the write and proof steps under the existing transaction. Pass immutable prepared arguments once. Inside the transaction preserve release and authority observations, the fresh-versus-replay decision, exact response, Source and erasure checks, shared ordered basis and outbox. The release pointer and shared basis keep their real dependencies even when a client supplies a single home. Commit each original separately and leave physical index publication on the independent workers. Its possible additional gain is fewer client turns while a connection and the ordered gate are occupied. A correlated 40001 can still repeat the entire writer. Compare complete lease occupancy and time until the next same-home writer can enter under the same retry cohort, including errors. On the separate hot cohort, changing only COMMIT-to-reply would require it to fall from 9.534 to below 3.549 ms. The 40/s input requires a mean serial interval below 25 ms with margin. A reduced statement count alone cannot establish either lower writer occupancy or a shorter same-home interval. [VoltDB stored procedures](https://docs.voltdb.com/UsingVoltDB/DesignProcAnatomy.php) · [Procedure partition scope](https://metrics.voltdb.com/v11docs/UsingVoltDB/ddlref_createprocjava.php) · [Create callback](../../../services/kernel/src/semantic/subject.ts) · [Independent commit and hot-home test](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/prepare-independent-command/decision.md)

The one-process A controls also separate the price of a winner from the price paid by other attempts. On the fixed rosters of timely originals, exact matched winning leases alone consumed **55.277 and 64.581 session-ms per timely original** in the two arms. A 55 session-ms allocation already fails by 0.277 and 9.581 ms with every other lease free. The counterfactual holds the roster fixed. A change that admits formerly late originals must count their actual leases and timely durable replies anew. A retry guard must be justified by the conflict owner's key, a pre-snapshot order for all participating writers, and a measurable reduction in failed lease time. The existing observer distinguishes a direct serialization failure and confirmed rollback from an empty receipt check or an unconfirmed result. Unrelated keys and live authority still take their normal path. The separate four-process comparison above changes the worker setting and has its own denominator. [Source, paired costs and executable lease observer](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/callback-reach/decision.md) · [PostgreSQL serializable transactions](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-SERIALIZABLE)

### What the complete successful SQL counters can explain

In the registered 20-second ordinary Create cell, four HTTP data pools accumulated at least 346.722 session-seconds strictly inside the window. Across all database roles through drain, the entire retained set of successful top-level executions added 192.706 seconds on 294,023 calls. All 646 initial statement keys remained present, 17 new keys appeared and every paired counter was monotone. Even assigning all of that execution time to the HTTP sessions inside the window leaves at least **154.016 session-seconds**. At the conditional allocation of 55 session-ms per target original, 2,000 originals receive 110 seconds. At least **44.016 additional seconds, or 22.008 session-ms per target original**, must disappear outside the directly credited intervals or through a change in contention. This bound also grants free completion of the missing originals. The foreground-only control has 92.698 contained session-seconds and 43.489 recorded execution seconds. It produces no corresponding deficit by this test. [Reconciled raw counters](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/whole-writer-candidate/statement-residence.json) · [Reproducer](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/whole-writer-candidate/statement-residence.py)

This is a bound on the **direct** saving from the recorded executions. Loss of an upstream lock can delay several other sessions. Eliminating that dependency can recover more simultaneous lease time than the lock holder's own service. Planning, failed SQL, unreported work, round trips and application continuations may also occupy leases. PostgreSQL updates execution counters at successful completion. The archive cannot assign the remaining time among those causes. The matched discriminator joins checkout, client query submission and return, SQLSTATE, the Book callback and the first confirmed commit for each original across retries, with both publication lanes running. Use the union of intervals on each actual lease and count overlapping leases independently. [PostgreSQL statement accounting](https://www.postgresql.org/docs/current/pgstatstatements.html) · [Ready request-to-lease join](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/ordinary-lease-cut/README.md)

The diagnostic Book writer on `3a9f39f73a17` joins Source membership, the first English label fact and the home count in their original order. Those three completed statements consumed 13.746 seconds across all roles and drain. The A donor already used a single SQL statement for the separate initial page. In the alternative page implementation, PostgreSQL 17.5 in WebAssembly produced the same four-table images and canonical-generation signals as the stock statements on fresh creation, a generation-2 replay, active and inactive owner links and a unique-position conflict. The latter raised 23505 and rolled back the row changes in both arms. The database kept the sequence advance in both arms. Of 3,498 real retained Books, all had their original immutable label change, while 1,132 had already completed a generation-2 page repair. Compare the original transaction and the independently current page separately. These tests qualify the component behavior and give no mixed throughput or concurrency result. [Writer branch and input scope](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/whole-writer-candidate/third-arm/decision.md) · [Embedded PostgreSQL results](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/whole-writer-candidate/component-pg.json) · [Native Book census](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/page-birth-census/README.md)

### Normal HTTP permits during durable creation

The four-listener Create-100 window with the ordinary worker held over **583.363 normal permit-seconds** in 20 seconds. The same four HTTP data pools held at most **383.934 session-seconds**. At least 199.430 permit-seconds could therefore have no simultaneous one-to-one match to a data lease on the same listener. The 47 ms per target Create allocation allows 94 permit-seconds for 2,000 Books. Even giving away every data lease and every enclosing listener CPU-second at one permit-second saved per second leaves **72.560 permit-seconds above allocation**. The 360.075 seconds of successfully completed admission wait precede acquisition and are charged separately. The foreground-only run’s grant interval was 91.685–100.568 seconds and its data ceiling was 101.232 seconds. The ordinary run included a visibility probe, independently routed originals, and the active-generation-only worker described above. These are scenario-wide bounds. [Sample arithmetic and source hashes](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/permit-overlap.md)

A database change could still save enough by preventing failed attempts or releasing many waiting requests early. Measure the original's grant, its own pool leases and the work or waiting between them over the same time interval. Verify identical durable 201 and replay, original placement, ordinary worker configuration, and the distribution across all four listeners. This tests whether a writer change shortens the whole HTTP path as well as its database work. [Kernel Book entry and physical-lease collector](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/ordinary-lease-cut/README.md)

### A retained workload that delivered 41.08 successful Creates/s

The November 25 private four-listener run offered 1,050 requests/s for 60 s with the 75/15/10 mix. It returned 2,465 successful Creates before cutoff and 2,473 through drain. A read-only audit of the restored catalogue matched 2,473 distinct Books in the corresponding run-key family to a command receipt, revision one, owner transaction and ordered Create event each. Those births occupied 1,853 homes. Two homes had five births each in the entire cohort. The preceding 35-second lower-rate cell had 1,020 timely Create responses, 1,023 through drain and 1,025 native Books. Input ordinals, times and counts support the association. Historical client receipts omit individual ACK IDs. [Client clocks, native work and source limits](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retained-cohorts/README.md) · [Native reconciliation and home distribution](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retained-cohorts/native-births.json)

The high-rate cell already paid for identity birth, deferred checks and erasure capture. All 24 sampled Book transactions across the two cohorts still had 15 immutable inventory records each. The older experiment therefore refutes a universal 9.2/s ceiling implied by the mere presence of those records. Source versions and process placement differed, full Detail hashes and exact ranks were ungraded, and none of the four high-rate visibility probes succeeded. Compare acquired attempts, retry work, writer residence and new native births at identical listener and pool placement before attributing a gain to the physical layout.

The surviving images of **all 3,498 Books** in these two cohorts have now been reconciled. Each has seven store/key pairs with an actor and an operator record plus one actor-only write-basis record. Across 52,470 memberships, all 27,984 groups agreed on every stored user column except role. On this input the stock trigger's branches imply 15 original-store projections and 12 mapping lookups per Book. Reusing input strictly within each eligible INSERT could lower those counts to eight and six while persisting all memberships. These counts follow from surviving data and source. The earlier 48-Create HTTP comparison above found no repeatable service-time improvement from grouping by statement. In a separate temporary native fixture a set-query version was slower and a loop with a statement-local cache was roughly level. Both preserved all 15 memberships, missing-native negative images and the strict explicit UPDATE check. The singleton fallback had no reusable input. [Audit and roster match](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retained-cohorts/role-images.json) · [Temporary native fixture](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/set-capture/README.md) · [Trigger source](../../../services/kernel/db/semantic/schema.sql)

#### Point lookup under growth on one route

During Book capture, the mapping enrichment needs only `(terminal, epoch)` for **one** `(route, original)` at the existing observation. The table has a primary key on that pair and a second B-tree on `(route, erasure_key)`. Three retained Book originals each returned the expected mapping, but both custom and generic plans used the second index with UUID as a residual filter. Those routes discarded zero rows. The densest route in the restored catalogue held just three mappings. A generic miss there touched five buffers and discarded all three. [Installed trigger and 54 source plans](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retained-cohorts/projection-plans.json) · [Comparison receipt](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retained-cohorts/mapping-seeks.json)

With 4,096 unrelated sparse routes in a separate temporary two-index table, increasing one route to 1, 64 and 512 entries made a generic point miss discard 1, 64 and 512 rows respectively. At 4,096 entries PostgreSQL picked the full-key primary index and discarded zero. A rewrite using both inclusive tuple bounds regressed at that size to 4,096 filtered rows and 61 buffer accesses. The equivalent successor query sought the first key at or above the full tuple in primary-key order, limited to one, and tested exact equality **outside** that limit. All non-null successor plans used the full tuple as their index condition and returned at most one visible tuple from the index scan. The four generic hot misses each used two buffer accesses. All four SQL forms returned identical answers across 56 input/plan-mode cases including hits, gaps and nulls. A later visible key, even on another route, has to be discarded. Dead versions and physical I/O after the working set leaves RAM still need separate prices. [Runnable variants and inputs](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retained-cohorts/mapping-seeks.mjs) · [PostgreSQL B-tree order](https://www.postgresql.org/docs/19/indexes-ordering.html) · [Row comparison semantics](https://www.postgresql.org/docs/19/functions-comparisons.html#ROW-WISE-COMPARISON)

The unrestricted successor has a concurrency cost. On a private logged relation under SERIALIZABLE, a miss beyond one route's last key took a heap tuple predicate lock on the next route. Stock touched a tuple in the requested route. Adding an upper bound on the route avoided the other route's heap lock in that case, while the 4,096-entry generic miss regressed to 61 buffer accesses. These predicate locks record possible dependencies. Neither test measured a serialization failure. This leaves a logical point alternative. The installed validated check derives the route entirely from the original UUID, and both columns are non-null and form the primary key. The UUID by itself therefore identifies at most one mapping. A narrow direct UUID index must pay its write cost and, if the table is later physically partitioned, still route to one child. [Serializable footprint](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retained-cohorts/mapping-locks.json) · [PostgreSQL predicate locks](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-SERIALIZABLE)

The direct UUID index has a native read/write price. In a disposable logged two-index control and three-index candidate with 8,192 synthetic rows, an added nonunique B-tree on `original` occupied 278,528 bytes. Both the existing query and UUID-only equality used it on the checked last-key miss in generic and custom mode. The indexed equality miss registered an index-page predicate lock and no heap tuple lock. A 256-row fresh insert generated 68,398 control versus 86,920 candidate WAL bytes, both with zero full-page images. That is **72.35 additional WAL bytes per inserted mapping** on this layout, plus index maintenance and future vacuum. Other full-key plans can already be cheaper than a route scan. Select this index only if actual same-workload saved lookups outweigh the measured update cost and independent writer retries. The native Book population tested here did not establish such a payoff. [SQL, plan and WAL receipt](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/retained-cohorts/original-index/result.json)

#### Upper bound on batching by home

For a cohort containing `n_h` Books on each home, a home-local operation with at most `B` Books per batch takes at least `Σ ceil(n_h / B)` batches, even if every Book is ready at once. Across the higher historical cohort of 2,473 native births, the minimum is 1,961 batches of up to two, 1,855 of up to four, and 1,853 with unlimited capacity. Pooling by home can remove at most **25.1% of one fixed operation per Book** on those successful births. In the 1,025-birth cohort the corresponding ceiling is 10.9%. Arrival times, deadlines and independent failure boundaries only reduce the opportunities. These figures describe the placement of the durable originals. They cannot recover the home distribution of rejected offers. [Cohort histogram and calculation](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/industry-bounds.json)

The clean ordinary Subject writer has four home-ordered control commands per nonempty primary chunk. Applying that protocol to the higher cohort in isolation requires at least `4 × 1,853 = 7,412` control positions before checkpoint work. At 100 Books/s with the same ratio of occupied homes to Books per cohort, that is at least **299.7 control positions/s**. This is a conditional protocol cost. The old run has no corresponding writer-command census. A cross-home WAL flush can share the physical sync while preserving each transaction's independent outcome. It still has to produce those ordered positions. Price any proposal that combines physical work using per-item durable evidence and independent checkpoint progress, including the case where one home fails. A separate true-hot home at 40/s requires under 25 ms mean serial occupation per original regardless of unrelated homes. [Ordinary writer transaction sequence](single-a-work-bounds.md#what-a-same-home-publication-batch-actually-shares) · [PostgreSQL group commit](https://www.postgresql.org/docs/18/wal-configuration.html)

#### Observed home batching on the retained workload

In the higher-rate historical workload, 2,473 Book births actually entered **1,874 enrollment groups** on 1,853 homes. Settlement had the same Book membership in every group. Even an oracle that waited indefinitely for later births on the same home would save only **21 further groups per phase (1.12%)**. The 21 split homes all had two groups. On every one, a later birth had not even started when the earlier group's settlement transaction began. Combining the groups would delay selection for the earlier Books by at least **8.262 seconds at the median split home**. The lower cohort likewise had only 21 excess groups, out of 934. These are actual transaction joins and timing lower bounds, independent of CPU cost. [Observed groups and reproducible calculation](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/publication-coverage/timeline/grouping.md)

Let `D` be the maximum grouping delay after a Book is ready. Let `J` be the spread between the smallest and largest birth-transaction-start to durable-ready delay. Two Books grouped within `D` have birth starts at most `D + J` apart. Covering each home's starts greedily from the earliest uncovered Book gives the minimum number of groups even with unlimited batch size. On the higher trace, reproducing 1,874 groups requires **D + J ≥ 49.988553 seconds**. With a common readiness lag and a 100 ms group window the minimum is **2,471 groups for 2,473 Books**. At 100 Books/s with that ratio, three Subject grants allow under 30.03 grant-ms per group with all other work free. Treat readiness lag as unknown until the sender records it. [Exact input and sensitivity](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/publication-coverage/timeline/grouping.md) · [Reusable TSV calculator](models/single_a_home_batches.py)

Four independent homes can share transport. Within two milliseconds of the observed enrollment starts, 1,874 groups still need at least 1,871 packets. At the other extreme, allowing every instant between enrollment and settlement starts lowers the optimistic minimum to 773. Those windows count preparation and completion as free. [Interval cover and exhaustive checks](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/publication-coverage/timeline/opportunity.json)

A different design can prepare distinct homes concurrently and collect ready actions before transport. On the 2,473 birth **starts**, a 100 ms window can place **2,236 Books in 559 distinct-home fours** and send the remaining 237 singly. At 10 ms only 56 Books fit in fours. These counts are exact for the stated clock, unlimited sender availability and a policy offering a choice of singles or fours. For the upper bound, if the earliest four starts fit, choosing those four preserves an optimum by exchanging the earliest selected items into the first group. If they do not fit, the first start cannot join any four. Iterate on the remaining starts. Each selected four in the stated results had four distinct homes, attaining the unconstrained bound. A packet's readiness requires the last member to finish its own preparation. The actual commit and ready times can change the counts in either direction. Record durable-ready and eligible-to-send times for all members at full load, plus per-home custody time, grant occupancy and retry work. Preserve version checks at claim and independent item outcomes after a partial bulk reply. The batch occupies the hot home's ordered position while it waits. [Clock-specific packet bounds](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/publication-coverage/timeline/portable-group-bound.json) · [OpenSearch Bulk API](https://docs.opensearch.org/latest/api-reference/document-apis/bulk/)

### Duplicate fact and history indexes

A disposable PostgreSQL 19 control on the integrated schema compared the native index method, keys, ordering,
collations, operator classes, predicates and expressions. `fact_pkey` covers `fact_subject_slot_order`, `fact_terms`
covers `search_fact_terms`, and `history_locator_pkey` covers `history_locator_family_page`. Each redundant index
could be dropped while its covering index remained available. Keep the narrower `fact_terms` relation-growth plan
assertion under its surviving name. The change removes a duplicate index update on each eligible mutation. The
control measured index coverage and removal. It did not measure end-to-end Create throughput.

### Which write amplification is visible on A?

At 100 offered Books/s, the foreground A statement and relation snapshots bracket **29,602 locator inserts** and **29,541 Source-record inserts**. Together these account for **40.2%** of the 147,277 inserts across relations present in both snapshots. In the ordinary scenario the corresponding counts are 26,892 and 26,713, or **24.2%** of 221,367 common-relation inserts. These are whole-interval table counters. They include other activity and work that failed. The separate 12-Book native comparison verifies which first images paired on those committed originals. [Sealed A reconciliation](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/capture-amplification/README.md) · [Paired native rows](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/result.json)

If every removable first pair is counted on both sides of the same interval and all other events keep their price, forming one record from two can remove at most the smaller insert count. That gives 29,541 inserts (20.1% of the foreground total) or 26,713 (12.1% of the ordinary total). This bounds direct count savings under that premise. The aggregate carries no measure of eligible pairs, per-insert CPU or extra index maintenance. Observe the full transaction including deferred constraints, WAL bytes, retry work and publisher backlog before extrapolating. Missing baseline rows leave the same per-table deltas unknown in both 35/s intervals.

### One stored first image with independent current and history reads

Fifteen current locators and fifteen immutable Source images per Book shared the same first coordinate and native insertion transaction across twelve committed originals. Two storage representations gave different outcomes. A shared immutable birth plus a sparse current override reduced insert WAL. At 4,096 keys in one home the pending lookup nevertheless visited 8,191 records to return one row and 8,192 to prove empty. A duplicate proposal for a superseded first version also entered the overlay unless the insert checked the original version key. Retire that representation for the ordinary path. [Original coordinates](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/result.json) · [Committed storage pair](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/storage-pair.json) · [Duplicate version](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/superseded-version.json) · [Pending plans](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/pending-growth/README.md)

The alternative keeps one directly indexed physical row per current locator. At birth it also stores the first immutable Source image. On the first locator change the transaction archives the **old** image before changing the head. On a change of source coordinates it also inserts the new immutable image. The two image ranges have disjoint keys and the same total order. At 4,096 keys the current partial index returned one pending row, or zero when empty. The first history page took one qualifying tuple from each range. After bulk updates and before vacuum, that head image scan still hit 46 buffers at 4,096 versus six at 256. A row-return bound alone cannot certify a device or latency bound under ordinary writes. [Current and history plans](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/head-growth/README.md)

| Physical DML on matched zero-full-page-image pairs | Stock WAL bytes | Current head and archive WAL bytes | Difference per affected key |
| --- | ---: | ---: | ---: |
| 150 fresh keys from ten Books | 187,880 | 166,260 | −144.13 bytes |
| First change only to locator work state, 15 keys | 7,992 | 17,313 | +621.40 bytes |
| First advance in delivery coordinate, eight keys | 10,801 | 16,768 | +745.88 bytes |
| First origin change to null coordinates at the same delivery, eleven keys | 13,541 | 19,336 | +526.82 bytes |

For arrival rates per second of fresh keys `F` and first splits `S,D,O` in those three respective classes, the sampled WAL margin in bytes/s is `144.13 F − 621.40 S − 745.88 D − 526.82 O`. Charge all other changed rates, full pages and maintenance separately. At these prices a first delivery advancement on one fifth of the fresh-key rate alone consumes the saving. The short A windows do not measure the lifetime edit mix. These are statement WAL deltas in a private PostgreSQL storage fixture with precomputed fields. The fresh and state arms shared real commits, and the direct coordinate changes ran in rollback. Independent commit cost, CPU, SSI retries, home hold and end-to-end 201 rate remain unpriced. [Fresh and state counters](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/mutable-head.json) · [Direct changes and duplicate proposals](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/direct-version.json) · [PostgreSQL EXPLAIN](https://www.postgresql.org/docs/19/sql-explain.html)

Both arms returned the same locator columns and real locator insertion XID for the checked states, and the same immutable image values. Archiving changed the heap XID of the inventory image for all fifteen locator-only edits. Native custody checks on the underlying Source, current locator XID, locking order, seals, idempotent receipt and ordered outbox remain required. Promote only if actual consumers permit the inventory image to move, bounded vacuum work holds under long snapshots, and a paired complete Book transaction including all losing attempts reduces writer occupancy below the conditional 55 session-ms/original and true home service below 25 ms at 40/s on one home. A storage-only gain cannot decide either test. [Reader and mutation inventory](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/owner-mutations.md) · [PostgreSQL row versions](https://www.postgresql.org/docs/19/ddl-system-columns.html)

An alternative keeps the immutable first image in the current row permanently and appends only later images. Across nine matched Books without full-page images it reduced first-insert WAL from 167,502 to 152,445 bytes. Fifteen first locator-only changes instead raised WAL from 7,992 to 14,018 bytes. Exact update semantics require two decisions. On a report accepted by the existing owner, move the locator whenever its coordinates differ and reset the work state only if the delivery changes. Independently retain the first stored payload for each immutable version key. Coupling the move to a successful image insertion left the wrong current origin after V0 → V1 → V0 at the same delivery. Splitting the decisions restored the stock result and the actual locator tuple XID. A duplicate image-only proposal never moves it. The layout still changes the heap XID of the inventory image and has no complete Book service-time measurement. [Native storage prices](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/anchored-first/README.md) · [Returning-coordinate counterexample](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/current-first-image/anchored-first/returning-report.json)

### Rejecting the first birth-trigger probe as a direct capacity fix

The ordinary initializer inserts a group before its mapping, home gate and original membership. A true `identity_basis_birth(g)` requires a visible original with the same partition, terminal, generation and original identity. If that exact tuple is absent, the answer is false even if one of the scalar fields is null. The existing `AFTER INSERT WHEN (NOT identity_basis_birth(NEW))` therefore still captures its effect. A positive guard must execute the entire existing proof. This preserves the ordered effect and does not save its downstream work. [Initializer](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261122120000_certify_identity_birth_intervals.sql) · [Trigger and predicate](../../../services/kernel/db/semantic/schema.sql)

For a synthetic absent generation, a read-only reproduction of the existing predicate and an exact four-column guard ran on the native private catalogue. Two warm generic comparisons against the installed stock function took 0.070/0.009 ms and 0.057/0.009 ms in stock/guard order. These EXPLAIN observations price an absent tuple on one backend. The guard bound all four columns of `identity_terminal_closure_directory` and skipped the full fallback. First-plan catalogue accesses are a separate charge. This saving is too small to explain the measured 4.20 ms winner-only overrun as a direct execution saving at one call per winner. A change in serializable retries would require an actual paired writer result. A point lookup can still acquire a predicate lock, and an index-only plan may fetch heap pages under writes. [Read-only statements and protocol](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/birth-classifier/plan-check.sql) · [Native plans](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/birth-classifier/warm-function-b3acbef150f8.txt) · [PostgreSQL serializable isolation](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-SERIALIZABLE) · [PostgreSQL index-only scans](https://www.postgresql.org/docs/19/indexes-index-only-scans.html)

### Splitting only the Subject table does not isolate an entire Book creation

Six concurrent pairs used the same twelve fixed ordinary request keys and bodies in three fresh local PostgreSQL fixtures with 861 migrations. Input generation used only request ordinals. The durable rows supplied the home and physical child after dispatch. All twelve original requests returned 201 in every arm. Exact same-key replays, one receipt and created event per original, revision one and native transaction identities passed the verifier. All six pairs used different logical homes and different identity-basis stripes. The earlier route-selected stock sample is excluded. [Paired native grade](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/physical-pair-design/independent-bundle-verdict.json)

| Subject layout | Pairs on distinct physical children | Observed SQLSTATE 40001 | Original session-ms/Book, all 12 | First pair mean | Subsequent ten mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| Existing table | 0 / 6 | 10 | 281.438 | 1,423.078 | 53.110 |
| Route split at 2,048 | 0 / 6 | 10 | 188.694 | 772.358 | 71.961 |
| Route split at 32,768 | 2 / 6 | 11 | 189.249 | 841.229 | 58.853 |

The two pairs physically separated by the balanced split each still raised two serialization failures. The baseline raised two for each of those same pairs. Independent PostgreSQL stderr records matched the application observer by arm interval and backend PID for all 31 serialization errors. Across all arms PostgreSQL reported 13 while draining deferred constraints, 13 during identity initialization, four at commit and one during the Subject page publication update. They establish a counterexample to the claim that putting each side in a separate Subject child eliminates these retries. The first pair dominates the lease mean. Preserve the full cohort and its first-pair breakdown in comparisons. The local six-pair workload does not estimate steady 100/s capacity. [Per-pair input, attempts and native readback](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/physical-pair-design/bundle.json) · [Independent server error reconciliation](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/physical-pair-design/native-error-crosscheck.json)

An original touches the Subject, its revision, redirects and identity mapping, the per-home registration, its identity-basis stripe, the per-Subject publication record, the receipt and the outbox. The executor drains deferred constraints and then commits. One separated pair reported a failure during the keyed update of `semantic.subject_page_publication` and another during identity initialization. Those statement boundaries expose an SSI abort. They do not identify the relation or index page that created either dependency edge. To justify a wider physical change, capture backend transaction IDs, the first native error details, and relation/page/tuple predicate-lock observations at the existing read, identity and constraint boundaries on the same ordinary input rule. Then vary only the implicated physical structure, retaining identical durable 201s and replay, and count all attempts through commit. [Birth SQL](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261122120000_certify_identity_birth_intervals.sql) · [Publication key](../../../services/kernel/src/semantic/subject-page-publication-publish.sql) · [Command commit](../../../services/kernel/src/command/command.ts) · [PostgreSQL serializable isolation](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-SERIALIZABLE)

### A shared Serializable read on distinct Book homes

In the recorded two-Book overlap, homes 1657 and 2303 address shards 57 and 63. Both transactions acquired a Serializable predicate read on the same small `semantic.identity_basis_shard` relation. In one physical layout both Books succeeded despite that shared footprint, so the lock alone cannot attribute an abort. The diagnostic representation puts each of the 64 existing shard rows in its own physical partition. On PostgreSQL 19rc1, 16 sequential positive writes compared four homes, two plan modes and both layouts. The revision update and compensation stayed on the same transaction ID. The flat case read the shared relation in each case. The partitioned case read only its addressed child before the result check. An SIReadLock records a dependency for conflict detection. It does not itself block another writer. [Archived overlap and SQL candidate](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/basis-footprint-cut/receipt.json) · [Positive native lock and write results](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/basis-footprint-cut/positive.json)

The complete basis reader still needs all 64 rows. Median warm execution in eight post-warm observations was 0.0445 ms on the historical heap, 0.0365 ms on a freshly repacked single heap and 0.1545 ms across 64 children. All measured blocks were shared-buffer hits. The additional read cost and the effect on real concurrent retries belong in the same comparison. Replay the two distinct-home originals through the complete Book endpoint. Give the split capacity credit only for observed reductions in failed whole attempts and total occupied session time, with independently correct receipts. True same-home ordering also remains. [All plans and global-read timings](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/basis-footprint-cut/global-price.json)

The local PostgreSQL lock snapshots also distinguish concurrent requests from transactions that had already written. For homes 1657 and 2303 on different birth stripes, samples after initialization and before COMMIT showed two distinct assigned XIDs simultaneously open for at least **257.729 ms** on the unbalanced layout and **89.713 ms** on the balanced layout, on the database clock. The probe paused each writer. The first layout returned 201/503 on those originals and the second returned 201/201. Separate birth stripes therefore already permit overlapping Book writes in this case. A new partitioning scheme needs to demonstrate fewer charged failed attempts or shorter successful leases. The four-original comparison checks all six pairs, distinguishes overlapping HTTP requests from overlapping confirmed writes, and sums resource costs once per original. [Native observations and comparison](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/natural-basis-books/README.md#rechecking-actual-historical-overlap)

The registered 1,000/s driver's first four Create ordinals hit homes **268, 4007, 3779 and 2974**, hence basis shards **12, 39, 3 and 30**, when fresh installations use the pinned catalogue walk. The ordinary registration owner deterministically derives each pilot ID at its route. The Book owner derives the command route from actor, kind and idempotency key and generates a fresh Subject UUIDv7 on that route. The stock retry gate still has two per-pool parity groups after a serialization failure. Compare the flat Book release `3a9f39f73a17` with its two-file split child `103da988c9f9`. The first useful result is four ordinary originals with native receipts and ordered outbox, exact replay and changed-body refusal, observed coordinates and occupied time across all attempts. The four inputs exercise distinct shards. True same-home changes need their own workload. Independently initialized stores can have different histories despite identical routed actors and keys. [Actual routing calculation](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/natural-basis-books/fresh-route-proof/README.md) · [Verified applications](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/natural-basis-books/fresh-layouts/README.md) · [Original-service control](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/natural-basis-books/live-control/README.md)

The same input has a ten-millisecond pair on distinct homes sharing shard 57 at ordinals 116 and 126. The proposed split still puts both on the same shard row. No pair of offers in the short target cell reaches the same true home within 25 ms. The longer stress cell supplies a true same-home pair on home 429, 9.524 ms apart. Use the declared inputs to discriminate these cases and verify actual overlapping transactions. A pair cannot demonstrate sustained 40/s on a hot home. Both fresh Book tooling bundles passed the public provider and seed checks on 220 pilot slots, 3,000 source records and 3,506 Books. They still require ordinary installed sign-in and native durable outcomes. [Natural pair inventory](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/natural-basis-books/fresh-route-proof/natural-pairs.json) · [Executable paired Book verification](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/natural-basis-books/live-control/fresh-pair/README.md)


### Physical overlap depends on the populated Source membership index

The Book candidate `ab12d9002344` on private base `3a9f39f73a17` divides the native Source-member owner into two home ranges. In a non-listening PostgreSQL 18.6 component, a formerly common erasure-key page separated across homes 1657 and 2303. The direct and inherited account roles, immutable seal, per-source digest and transaction identity matched on four native Book operands. Giving a leaf its physical name as the erasure store instead lost canonical member records on every Book. The independent existence and row-version queries both returned the correct key and xmin, and their generic plans executed only one leaf on the split. [Private release](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/member-layout/release.json) · [Native ownership and physical controls](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/member-layout-native/README.md)

The original two Books already shared zero member predicate-lock families on flat after restoring 1,171 complete sealed Source sets and their 1,598 members from 895 unrelated homes. The populated flat and split both accessed 40 shared buffers for the same 16 own/foreign-key probes. With an independent actor/operator enrollment and the actual initial Book term function, both layouts also committed both cross-range originals on an enforced serializable overlap. The diagnostic with an extra inherited fact-author role instead aborted on both layouts before the second append. Keep the split available for a full-entry conflict comparison only if the actual population and earlier commands recreate the footprint. The target still depends on total occupied time, real retries, durability and ordinary publication on A. [Retained data and plan counts](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/member-layout-native/population.json) · [Two-transaction schedules and their limits](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/member-layout-native/prepared/README.md)

## A read path with synchronous write boundaries

Retained Home Discovery uses opening and closing durable work. In 11 warm labelled traces the two synchronous
write COMMIT phases each had a median of 7.04 ms; checks before commit were around 0.10/0.09 ms. In a separate
44-trace cohort, the 762 ms slowest example spent 685.8 ms at its first write COMMIT. This is a tail exemplar.
Neither sample proves underlying disk latency, average site latency or the share caused by that particular commit
in other routes. It does show why optimizing permission CPU alone can miss this path's bottleneck.

Compare an immutable read lease or one durable boundary only if it proves the same membership, cursor, stale
rejection, expiry and crash/replay. Measure durable boundaries, phase histogram, and full externally visible
results. [Spanner's read-only snapshot design](https://research.google/pubs/spanner-googles-globally-distributed-database-2/)
illustrates the benefit of separating reads from write coordination, not a recommendation to clone Spanner or
disable WAL.

A later sequential managed sample agreed on 336 checks covering 14 operations over 24 catalogue records.
Client p95 was 207.4 ms for the 20-item Home feed and 13.8 ms for Detail. One 205.8 ms server feed trace
included 151.7 ms of non-overlapping PostgreSQL spans and 12.5 ms of OpenSearch spans. The slowest traced
feed request took 581.0 ms, including a 470.1 ms PostgreSQL COMMIT. The latter identifies the waiting
boundary, not the portion attributable to storage, WAL or upstream database work. A candidate that removed
inapplicable data-modifying CTEs from each privacy stage matched 48 alternating real feed pairs, including
continuations, but moved successful p95 96.07 → 147.64 ms. It was not promoted.

Local dev change `236f58f3d1e` writes ordinary JSON subtrees directly inside the existing value tag for
completed executions and retained windows. PostgreSQL and JavaScript decoded the same canonical data for
72 persisted payloads. Eight combinations of serving versions and languages traversed three pages with
matching ordered items. Reservation, dispatch, and the independent final disclosure check still execute.

On 96 alternating 20-item Home HTTP pairs the old and new handlers returned identical ordered items, source
statuses and continuation presence. Median/p95 latency moved from 66.21/98.98 to 63.82/81.36 ms. The two
independent 48-pair series had p95 values of 102.39/81.36 and 91.20/78.27 ms, respectively, in old/new
order. Completed execution and window SQL parameters totaled 1,403,840 and 973,504 bytes across the two
arms. These are parameter sizes before database storage. This experiment did not measure WAL or browser load.

A subsequent single-client run against the maintainer's original service returned correct responses for
336/336 requests across 14 operations. Client p95 was 18.1 ms for Detail, 56.3 ms for the composed page,
133.6 ms for 20-item Home, 34.4 ms for literal-title Search, 58.3 ms for Discovery and 47.0 ms for Suggest.
The slowest Home server trace took 402.1 ms, including a 264.2 ms COMMIT.

An independent checkout served 64 correct 20-item Home responses on the same durable database, with WAL
I/O timing enabled only for the observed service connection. An observer took backend-specific WAL counter
deltas around each native COMMIT, forcing statistics publication at the transaction boundaries. The 579
COMMIT calls took 1,090.3 ms in aggregate. Their matched intervals recorded 129 WAL fsyncs taking 868.3 ms,
and 7.2 ms of WAL writes. Of the 579 intervals, 451 recorded zero backend WAL fsyncs. The longest COMMIT
in this series took 84.2 ms, with 24.3 ms of recorded WAL fsync. These measurements explain a recurring
cost of the two durable boundaries. They do not apportion the original endpoint's 264.2 ms outlier or
measure latency without instrumentation.

## Sequential Web requests

Four fresh browser contexts on the maintainer's local Web service returned 200 with zero browser or request
errors. On the first and last Home visits, all 20 real rows appeared at 1,094 and 383 ms, LCP was 1,212 and
460 ms, and hydration finished at 1,642 and 877 ms. Both visits loaded 28 script/link resources counted by
the browser probe. On the two intervening catalogue visits, all 12 books appeared at 231 and 257 ms.
These individual samples include server warmth and do not establish a browser percentile.

The bundled development client now removes formatting whitespace from emitted modules. The browser
still uses the original React Refresh identifiers and source maps. A full navigation on each isolated
server warmed Home and Books. The next five fresh browser contexts per route saw 20 feed entries
or 12 distinct books. At an emulated 10 Mbit/s down, 2 Mbit/s up and 40 ms latency, median JavaScript
transfer fell from 1,507,088 to 1,255,152 bytes on Home and from 1,310,277 to 1,080,872 bytes on Books.
Median hydration moved from 2,351 to 2,132 ms and from 2,031 to 1,836 ms respectively. Median complete
content appeared at 429/419 ms on Home and 323/313 ms on Books (reference/candidate). Both servers
applied and reverted a live route edit while retaining route and component identity and working navigation.
The source map resolved a generated navigation function to its original TypeScript declaration. These
are development-server measurements over five warmed-server visits per arm and route.

A cold [Subject subview](../../../apps/web/src/routes/subjects/$id_.$slug_.$view.tsx) originally sequenced reader identity,
canonical view, admitted page and type frame. Revision `b008c2b2eb99a` started Global subviews with the canonical view. The native reader
helper always returns a null reader without a Realm or Board, so resolving it through the BFF adds no evidence. A
loader test observed two server-function calls before the canonical read on the control, including that canonical call,
and one after the change. A Board subview kept the reader call and its reader identity. This measures a removed
round trip. The later composed Global visit is measured separately.
[Latest subview evidence](neon-qualification.md#anonymous-global-subject-subview)

Realm subviews carry Turnstile configuration with the admitted page response. The signed reader lookup and
reader-bound query stay in the existing order. The admitted overview still supplies Realm-specific canonical
paths, and an unavailable view still checks its overview before redirecting. The focused loader test counts
three server functions for a canonical Realm view including its type frame, two for a stale slug, and three
for overview repair. It verifies the same signed native view and overview reads in all three cases.

Measure cold and warm navigation at fixed RTT, identify when content is actionable, and count serial requests.
Return reusable public type-frame data with the admitted read, or start it early only when the type and version
are already known public inputs. Verify redirects, shell, visible page, authorization and revocations on the
real navigation. [Meta Relay's render-as-you-fetch guidance](https://relay.dev/docs/next/guided-tour/rendering/queries/)
moves independent queries off the render waterfall; it does not make dependent authority reads safe to guess.

## First document paint in bundled Web development

The development document stylesheet is emitted under a digest of the compiled CSS. The route stylesheet
and the hot-update module both reference that asset. A successful HTML navigation can advertise the
current emitted asset with an HTTP `Link` preload. This lets the browser discover it while fetching
the route stylesheet. The server checks Vite's current memory files before emitting the hint.

An alternating browser comparison used two loopback proxies to the same warmed Web and Kernel.
The only response difference was the document preload header. Each arm used seven fresh Chromium
contexts per route at 10 Mbit/s down, 2 Mbit/s up and 40 ms latency. All 28 documents returned 200,
reached hydration and had the same 20 Home entries or 12 unique Book destinations as their paired
controls. Computed body color and heading font matched. No page errors or failed requests occurred.

| Median (ms) | Home, control / preload | Books, control / preload |
| --- | --- | --- |
| First document byte to compiled CSS request | 66 / 21 | 64 / 19 |
| First document byte to first contentful paint | 239 / 214 | 214 / 189 |
| Navigation to complete native item list | 442 / 429 | 319 / 297 |
| Navigation to largest contentful paint | 508 / 500 | 364 / 344 |
| Navigation to hydration | 2,147 / 2,133 | 1,838 / 1,819 |

A separate private Vite server exercised the actual middleware and the same real pages. A CSS edit
produced a different digest and the next document linked the new CSS. The browser observed the new
computed rule, hydrated the native list and focused the search field with its keyboard shortcut.
A fresh compiler still incurred a roughly ten-second first Home content load. These medians describe
warmed development services.

## Revisiting the compiled document stylesheet

Bundled development serves the exact SHA-256-named stylesheet with a private immutable browser
cache lifetime. The middleware only adds the header to successful CSS responses for the
currently emitted asset. Explicit cache policy and cookie-bearing responses keep their own
headers. A changed stylesheet has a new URL.

The same browser alternated Home and Books across four full document navigations per service.
At 40 ms emulated RTT each reference repeat revalidated the stylesheet twice, on the preload
and the import (42–43 ms per request). The changed service used the browser cache for all three
repeat navigations with zero transfer bytes and zero fetch duration. Both first visits transferred
63,449 bytes for the stylesheet. During a live CSS edit the open tab applied the new computed
style, and the next three full navigations used the new hash and rendered the correct 20 Home
entries or 12 distinct Books. These are resource timings.

In a separate 24-navigation comparison, preloading the JavaScript hydration entry at the same
time as the stylesheet shortened median time from the first HTML byte to hydration by 139 ms on
Home and 144 ms on Books. LCP from the first byte increased by 54 and 50 ms and complete SSR
content appeared later on both pages. The JavaScript hint was rejected.


## Reusing negotiated development assets

The managed Vite transport negotiates browser-facing compression after the Worker emulator returns the
document. Eligible anonymous documents and dynamic module responses stream at level 2. For an emitted
JavaScript or CSS file, Vite's current memory-file identity, exact source and weak validator identify
the compressible representation. Concurrent requests can share its encoded bytes. When a second Brotli
response finishes, the server can prepare a smaller level-5 representation. No browser waits for the
upgrade. A replacement memory file starts over with its own bytes and validator.

Each arm used two fresh private Vite processes with the same working application, native Kernel and
real catalogue. Each process served four Home and four Books visits in fresh Chromium contexts at
40 ms RTT and 10 Mbit/s download. The reference reused level-2 variants throughout. All 32 navigations
in the reference and final arms returned 200, hydrated, and showed the same ordered 20 Home entries or
12 distinct Books. Document title, body color and heading font matched, with zero failed requests or
browser errors. Books was the second route visited in each process.

| Warmed-server medians, six visits per arm and route | Home, reference / change | Books, reference / change |
| --- | ---: | ---: |
| Total browser transfer (bytes) | 1,438,494 / 1,275,703 | 1,256,275 / 1,093,474 |
| Complete list (ms) | 414 / 387 | 307 / 284 |
| Largest contentful paint (ms) | 480 / 452 | 352 / 330 |
| Hydration (ms) | 2,102 / 2,018 | 1,840 / 1,749 |

The two first Home visits showed complete content at 10,025 and 10,152 ms on the reference, and 9,835
and 9,922 ms with the change. The respective first Books visits showed content at 757/646 ms and
548/703 ms. Encoding level 5 before the first response had delayed both first Books visits to 976/851 ms
in an earlier two-process trial. The final form serves the original fast bytes on first use. These small
samples measure bundled development transfer and rendering. The initial compiler delay remains open.


### The identity birth update and serializable read predicates

The ordinary fresh self-group branch updates one identity-basis shard by `home % 64` after inserting the group, mapping and gate. The update also checks the current transaction and a positive structural revision. Both native diagnostic layouts contain 64 shard rows. Under their default planner settings, all ten plan-only descriptions selected a sequential scan: one generic plan and four actual home constants on each database. A previous migration sets a function-local planner preference for the separate trigger function `update_identity_basis_shard()`. The later direct update in `initialize_identity_birth()` has no such function setting. The plan inspection executed zero updates. PostgreSQL tracks a sequential scan at relation granularity under serializable isolation. Independent homes can therefore acquire overlapping read dependencies on this small table even when their shard numbers differ. [Exact statement, settings and native plans](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/physical-pair-design/birth-shard-plans.json) · [PostgreSQL serializable isolation](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-SERIALIZABLE)

The four-input native diagnostics on each layout recovered all originals with their exact durable receipts and outbox. One original on the unbalanced layout returned a deadline refusal, then replayed the same committed 201 twice. Both layouts had server serialization failures. One balanced failure surfaced inside the group-insertion predicate `identity_basis_birth`, a different operation from the later direct shard update. Several relations and index pages had overlapping predicate observations. The data establishes a specific source of potential false sharing. Assigning every abort to that update would exceed this evidence. [Unbalanced readback](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/physical-pair-design/p3-lock-diag/unbalanced/reconciled.json) · [Balanced readback](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/physical-pair-design/p3-lock-diag/balanced/reconciled.json)

The earlier A comparison already rejected the compensation-only change, with 9.2 on-time durable replies/s on the control and 7.5/s on its candidate. The full control cohort cost 310.091 held session-ms per durable original, versus the conditional 55 ms allocation. A successor must remove more than 255.091 session-ms/original at that cohort price to leave headroom. It must preserve every original receipt, live authority, ordered outbox and the true same-home serial dependency. Removing a single predicate cannot be credited with that whole saving. [Same-A durations and denominators](../../../.temp/handoffs/rezics-serving-model-2026-11-28/p3-durable-birth-ack.md)

On four listeners with ordinary publication, the historical 100-offered cell returned 79.65 timely durable Creates/s. The active index generation proved 797 of its 1,648 births through the drain. The same window recorded 5,812 successful publication repair-counter upserts and 631.516 ms of summed executor time across database roles. Their observed direct price cannot account for the foreground lease excess. Concurrent blocking and failed attempts still need a joined observation. Reusing the physical session across a contended receipt miss preserves both the first replay decision and the later currently authorized writer, hence neither native transaction disappears. Even granting 559 eligible handoffs, the interval needed to close the four-pool gap at that boundary alone is at least 447 session-ms per handoff. [Counter attribution](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/writer-lanes/registered-counter/decision.md) · [Contended miss arithmetic](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/contended-miss-continuation/decision.md)

The archived two-layout comparator isolates the old 64-row compensation relation. Its portable checks reject
exchanged copies or a competing database client. The prospective sealed native pair and ordinary restored issuer
receipt are absent from the retained evidence. The current initializer and advisory gate both use the exact home.
In the current mounted control, an ordinary Auth session queued at the held home. Another Book from that session
committed on a different home with the same historical stripe while the lock stayed held. Only that independent
home's birth revision advanced. Releasing the hold let the blocked original commit. Native readback tied each
Book to its receipt and creation event. Exact replay returned its original 201 and a changed body returned 422.
[Current mounted control](../../../services/kernel/test/semantic/book-create-home.test.ts) ·
[Historical two-layout entry](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/natural-basis-books/two-layout-native/README.md)

Use the current `create-only` driver to repeat the 100-offered ordinary publication comparison with identical
input keys, ordered accounts, fixture cut, listeners and aggregate caps. Attribute native waits to exact home and
blocking backend. Count all leases and attempts, including late winners, and close both publication checkpoints on
the same original roster. The driver skips the surplus iteration that k6 may schedule at the duration boundary.
Its ACK audit accepts all Create slots in this profile and retains the existing 6/16 check in the two mixed profiles.
[Writer diagnostic and ACK audit](../../../scripts/performance/README.md#repeating-capacity-inputs-and-proving-which-books-were-created)

The four-listener diagnostic on C restored one PostgreSQL 19.0 seed with 100 normally enrolled authors and
two Books. It kept `fsync`, `synchronous_commit` and `full_page_writes` on. Discovery reached its active
physical generation with both Books and all 20,480 owner frontiers complete. The Subject alias never opened
in the 400-second starting window. One run logged repeated PostgreSQL result-shape errors in metered population
and repair. A follow-up traced the default Subject job through home 4,096 on pass one to `reconciled` at
revision 147. It stayed there for at least 211 seconds. That follow-up yielded no classified metered result.
The Book offer window stayed closed. Inspect the original Source bootstrap, repair step and its receiver ACK
at `completeSource` before repeating the capacity workload. The evidence distinguishes a stopped activation
frontier from its preceding progressing population. It gives no Create throughput or post-ACK visibility price.
[Physical opening](../../../.temp/neon-performance-audit/side-effects-wave-14/opening-physical-scope.log) ·
[Worker error](../../../.temp/neon-performance-audit/side-effects-wave-14/opening-physical-scope-worker.log) ·
[Subject phase observations](../../../.temp/neon-performance-audit/side-effects-wave-14/query-shape-c.log)

A smaller native control used the existing cold Subject Search journey. It returned the authored Book over HTTP,
with an active Subject generation, original Source seal, exact repair root, and ACK through home 4,096 on pass two.
Use this mounted HTTP opening as a control when isolating the restored fixture's activation failure.
[Native cold Subject control](../../../.temp/neon-performance-audit/side-effects-wave-14/subject-completion-probe-c.log)

A later trace found that the stalled Subject job had adopted its sealed Source and enrolled the original repair.
The receiver ACK was still at zero. The same fixture reproduced a concrete failure in the Discovery repair writer.
Its metered checkout received two native `SELECT` results from the standalone warm Definition shortcut. The
checkout admits and charges each reply before submitting the next statement. Search now marks that pool adapter
as query-accounted so the Definition reader uses its existing individually admitted statements for repair work.
Standalone unmetered reads keep their single exchange and transaction-local timeout. This repairs the reproduced
query failure. A repeat of the restored fixture reached the original Source ACK at home 4,096 and opened both
serving indexes in each arm.
[Original Source cut](../../../.temp/neon-performance-audit/side-effects-wave-14/activation-source-cut-c.log) ·
[Native result shape](../../../.temp/neon-performance-audit/side-effects-wave-14/activation-writer-failure-c.log) ·
[Statement lifetime control](../../../services/kernel/test/semantic/read-statement-lifetime.test.ts)

The statement-lifetime and Definition suites passed all 16 native cases on C. Three generation-completion
cases failed on both the exact parent and this candidate, with matching enrollment and Source-progress symptoms.
Giving each case its own native catalogue passed the inline replay and original Source ACK cases. It also
advanced the superseded-writer case into receipt renewal, where the first maintenance turn reported
progress while the original receipt remained installed. That case passed with bounded maintenance turns
and a fault injected into the exact Book repair effect. It confirmed no writer or Source ACK change while
the effect was missing, renewed the current writer under the original locator after restoring it, and kept the
original Source witness and effect rows through activation.
[Candidate check](../../../.temp/neon-performance-audit/side-effects-wave-15/metered-pool-c.log) ·
[Parent control](../../../.temp/neon-performance-audit/side-effects-wave-15/generation-stock-c.log) ·
[Independent catalogues](../../../.temp/neon-performance-audit/side-effects-wave-15/generation-isolated-c.log) ·
[Exact receipt renewal](../../../.temp/neon-performance-audit/side-effects-wave-15/generation-renewal-exact-c.log)

The corrected four-listener C run used the same 100 authors, seed, operation keys, and PostgreSQL durability
settings in both arms. Each arm began after the existing Subject and Discovery Books were searchable and
both checkpoints covered the seed. Each scheduled 2,000 Create offers in 20 seconds.

| Observation | Worker stopped after seed | Ordinary publication active |
| --- | ---: | ---: |
| Dispatched offers | 1,832 | 1,734 |
| Unique committed replies through client drain | 1,491 | 1,161 |
| Timely unique committed replies per second | 70.45 | 53.45 |
| Successful Create p95 | 1,665.5 ms | 1,820 ms |
| HTTP 503 replies | 341 | 573 |
| Sampled HTTP pool lease seconds during the offer window | 371.859 | 540.558 |

The native audit joined 980 shared durable originals by ordinal, actor, and home. The worker-stopped arm
published none of its 1,491 Books. At client drain the ordinary arm covered 56 Subject and 83 Discovery
positions. After a further 30-second observation it covered 254 and 353, leaving 907 and 808 pending. An
independent, later physical read found 254 Subject and 354 Discovery documents. The arm measures both
the foreground cost of keeping publication active and the work still owed after drain. Qualification
still requires 100 durable Creates/s within the ordinary mixed workload on single-A.
[Native run](../../../.temp/neon-performance-audit/side-effects-wave-15/candidate-book-pair-c.log) ·
[Receipt, checkpoint and activity comparison](../../../.temp/neon-performance-audit/side-effects-wave-15/book-create-matched-comparison.json)

The separate historical migration `b3ce641136f1` called a SQL function with a function-scoped index planning setting. It kept the exact shard, creating transaction's `xmin` and positive revision predicates, then checked that the update returned a row. Its isolated evidence applies to the 64-row compensation relation. It does not price the other identity, receipt and outbox predicates in a complete Book commit. The 9.2 and 7.5 rates above belong to their recorded releases. No matched-A rate has been identified for this exact migration. The standalone fixture retains the original predicates for an isolated comparison. [Isolated compensation function](../../../scripts/performance/book-birth-compensation.sql)

### History membership under the joint Book input

A Book creates two durable History artifacts, the receipt and the created event. The owner guards each scoped account's seal at the Book home and collects the accounts attached to each artifact. The account-erasure gate is wider than the home-local seal. Four native postimages establish exact single-account membership on both artifacts for each chosen Book, including two pairs of different-home Books with the same owner. Their open seals and absent erasure rows identify the archived state. The earlier overlapping p6 component omitted this History owner, and its transactions do not occur in this donor. The installed entry must still obtain fresh authority. [Native source and postimages](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/joint-installed-owner/README.md)

The mixed driver and native key functions assign 2,000 distinct (account, home) seal keys to the 2,000 main Creates in the fresh 20-second target cell. Across 6,300 overdrive Creates, 16 repeat a key and the shortest repeat exceeds two seconds on the nominal schedule. Two writers in a same-account investigation can still share an account-wide erasure predicate or an index page. Lease extensions and retries change actual overlap. A home-local seal contention explanation for the short cell requires a competing operation or a wider dependency with a real writer. [Input footprint and scope](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/history-key-traffic/README.md)


### Hold the account seal when inserting a new key

The [early command guard](../../../services/kernel/src/history/adapters/gates.ts) uses the
[PostgreSQL 19 conflict action](https://www.postgresql.org/docs/19/sql-insert.html) of the
[locator trigger](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/migrations/20261208134732_compose_history_locator_seal_guard.sql).
Insert the exact account key or lock the conflicting row for share. Require the returned phase
to be open. Keep the stable order of keys before the first business write. The locator trigger
still covers the actual stored key, including producers outside this path. A serialization
failure still restarts the whole authorized command.

This removes an explicit absence probe per fresh seal and the separate conflict lookup when
the competing insert wins. The usual case already used one submission. A unique index probe
and all native locking still cost work. The [concurrency case](../../../services/kernel/test/history/command-custody.test.ts)
holds the first insertion open, admits a second producer under SHARE and then checks refusal
behind a committed seal. The existing serializable command covers producer-before-erasure
and empty-prefix refusal. The [matched A comparison](shared-subject-journeys.md#history-checks-and-fact-projection-during-search)
reduced retries and durable cost in both orders. Complete Search visits also fell
in both orders. Keep the guard's contract separate from a mixed-capacity claim.
