# Indexing, relays and fanout

[Runtime performance index](README.md) · [Search capability acceptance](../../goals/search.capabilities.md)

## Duplicate public Book inputs across the two ordinary indexes

In the two retained physical indexes, all 3,498 Book pairs had equal values for every field of the ordinary Subject document. Discovery added six fields. The two publishers used different source positions for 3,463 Books, in both possible orders. Both implementations read the native credit-enriched Subject source. A credit edit in another home can change that input at an unchanged Book position. Only two already eligible requests for the same fresh owner read could share the work directly. Each physical writer still owes its own versioned write, settlement and checkpoint. The per-Book schedule does not establish a positive rate of such joint requests. The capacity model credits zero savings until common source-read residence and the first writer's own cost are measured. [Native bodies, source owners and counterexample](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/cross-lane-source/decision.md)

## Ordinary publication: the resource budget cannot meet the target at observed cost

Both ordinary publishers load the Semantic Subject snapshot. In the retained
eight-Book title-only cohort, the Subject writer made one empty nonrelation
statement read and one empty relation selection read for each Book. The
[singleton selection witness](../../../services/kernel/src/semantic/search-source-cost.md#ready-read)
removes both reads when that snapshot proves the active prefix empty. Independent
credit observations, physical writes, and visibility settlement still apply.

The index-only credit producer uses the same active prefix in each of its two
independent snapshots. A proven empty prefix skips the property-specific credit
seek for a singleton. An empty-credit observation uses the exact work header
and home epoch and can omit the canonical progress sequence read. This
removes four SQL submissions per publisher for a ready title-only Book. The
released credit plan still has to admit the work. A newly selected credit or
changed epoch between observations causes a retry.
[PostgreSQL control](../../../.temp/book-empty-credit-cut/focused.log)

The ordinary rated Source can supply the first empty-credit observation for a single public
Book with an empty active selection and an admitted released credit plan. It uses the current
native Subject header, release and home epoch already observed with the rating. The owning
credit reader takes a fresh second snapshot after release of the first. A changed or missing
witness stops publication at the original checkpoint. Other inputs or decorated credit sources
use their ordinary projection.

In a paired PostgreSQL read of the same signed Book, the completed Source snapshots matched.
Statements went from 24 to 16, and repeatable-read snapshots and checkouts each went from
three to two. The ordinary relay then emitted one versioned document and covered the original
Create checkpoint. An active credit key committed between snapshots with an unchanged work
header and home position stopped the attempt before bulk dispatch.
[Rated Source](../../../services/kernel/src/search/rated-source.ts) ·
[PostgreSQL publication control](../../../.temp/book-credit-source-opening/proof.log)

Rating figures read on the live Semantic snapshot use its observed home position.
The partition and client must match. A position without an eligible observation
is read by the Rating owner. Reusing the position removes one partition query per
same-snapshot batch. The figures are still read from the same repeatable-read
transaction, including when a newer rating commits before that figure read.
The singleton Book comparison now runs 23 statements in the stock Source and
15 with the opening credit witness. The two arms still use three and two
snapshots, respectively. The same relay control covers Create after one bulk
and leaves the checkpoint pending if a credit changes between cuts.
[Rated snapshot control](../../../services/kernel/test/semantic/credit-search.test.ts) ·
[Publication control](../../../.temp/book-rated-source-position/publication.log)

In the registered diagnostic at 350 offered requests/s, 166 durable Book births were correlated with both index
applications through drain. Subject held about 467 ms of grant time per birth; Discovery held about 297 ms.
At the measured cost, nine grants exclusively for these two lanes imply `9 / 0.764 ≈ 11.8 births/s`. The target
100 Books/s would require at most `9 / 100 = 90 ms` per birth combined, before reserving room for other work or
variation. This is a conditional resource bound for this cohort, not a global capacity ceiling.

| Stage                                          | Subject mean | Discovery mean |
| ---------------------------------------------- | -----------: | -------------: |
| Commit acknowledgment to first eligible scan   |     2,219 ms |       2,259 ms |
| Eligible scan to grant                         |     1,980 ms |       1,995 ms |
| Grant to native outbox intake and verification |        19 ms |          19 ms |
| Index application through completion           |       428 ms |         257 ms |

The scan/grant sample had 162 exact observations per generation; four births per generation were picked up
beyond a captured head. Through-drain Discovery visibility p95 was 7.047 s. Do not add rows from different
cohorts, tail statistics, or composite phase measurements as if they were an exact decomposition.

The 166 births were spread over 163 homes. Replaying their actual timestamps shows no additional within-home
combinations with up to 1 s of intentional dwell. A 3 s window saves two same-home starts and introduces about
2,974 ms of mean hold. Another sample at 120/s had 158 births in 156 homes and no same-home merges even at 5 s.
This does not rule out batching already-ready work with no dwell; it rejects delaying these cohorts to force it.

## Two independent costs

On a fresh local OpenSearch 3.9.0 fixture with the ordinary 100 ms Subject refresh interval, eight public Books in eight homes produced **64 individually validated write receipts** across two arms and four versions. First inserts cost 116.659 ms per Book over eight serial single-item calls and 35.685 ms per Book over two four-item calls. Over all versions the two indices each performed 32 writes and recorded 32 versus eight refreshes. The mean four-insert call took 142.739 ms. All four items were already available. This prices external transport with refresh on a local two-CPU engine. It excludes durable preparation, recovery and both home checkpoints. The working Dockerfile targeting 3.10.1 has a separate version qualification. [Native first inserts, updates, raw replies and engine counters](../../../.temp/handoffs/rezics-serving-model-2026-11-28/hour-joint/enrollment/owned-bulk-price/result.md)

If 12 of 64 Books defer at 100 births/s, one serial sender has 53.333 ms per deferred Book before saturation. At the observed insert prices it would need over 78.20% of deferred items already groupable in fours even with free recovery and settlement. At 80% occupancy the requirement is 91.38%, leaving 6.982 ms for other work even with full groups. A uniform 18.75 deferred arrivals/s would add up to 160 ms of fill delay to the oldest item if the sender waited for four. Preserve each durable dispatch tuple, item receipt and independent home checkpoint. A missing or truncated response leaves each uncertain item pending. [Demand and fill-delay calculation](../../../.temp/handoffs/rezics-serving-model-2026-11-28/hour-joint/enrollment/owned-bulk-price/local-1/grade.json) · [Existing writer boundary and partial-error replay](../../../.temp/handoffs/rezics-serving-model-2026-11-28/hour-joint/enrollment/owned-publication-batch/README.md)

**Discovery can miss work that is ready.** In [relay scheduling](../../../services/kernel/src/events/relays.ts),
the original iterator can remain marked pending after yielding its last home until dispatch obtains a spare
grant. The discovery pass skips pending consumers, so saturation can delay rescanning an already exhausted
inventory. Detached `9ce07e31935` passed five native consumer-lag tests (25 assertions) on the registered host.
The identical patch is now in local dev as `cf02d40e78d` (matched stable patch ID). An independent native
control reproduced the failure on the reference and passed on both candidate and integrated code. It removes the
exhausted marker and avoids re-enqueuing active homes. It does not eliminate real service demand.

A three-home PostgreSQL 19 control distinguished pending inventory from an occupied grant. A new home
remained outside discovery while an older home was waiting to be issued. Its first scan could then finish
while the older home still owned the grant. The new home acquired the grant after release. The observed
grant order therefore limits the value of scanning an existing queue again. [Scheduler control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/relay-admission-probe.log)

The historical 350-offer/s window used about 8.78 of its nine shared relay grants. At
the observed 764 grant-ms per Book for both indexes, filling all of that idle grant
time would add at most about 0.29 fully published Books/s at the same cost. Earlier
discovery can still affect individual waits. Increasing sustained publication requires
reducing the work or wait charged to an occupied grant.

A separate control locked a due `core.consumer_lag` row before discovery. The stock write waited on that
transaction and withheld an available grant. With nonblocking lag updates, the home acquired the grant and
committed its checkpoint while the lag row stayed locked. The next scan updated the heartbeat after release.
Other rows could write during the hold, and two concurrent first observations retained a single row.
The historical receipts leave this lock's share of end-to-end publication delay unresolved. [Worker and checkpoint control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/relay-lag-candidate-scheduler.log) · [Concurrent observations](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/relay-lag-nonblocking-probe.log)

**A PostgreSQL session stays occupied during external visibility.**
[Discovery writer](../../../services/kernel/src/search/account-discovery.ts) holds a connection and home/generation
locks across target verification and an OpenSearch `refresh=wait_for` bulk operation. The
[relay](../../../services/kernel/src/events/log.ts) advances its native position after the effect. For 165 distinct
physical bulk-to-visible intervals covering the 166 traced births, this part alone consumed 96.2 ms of occupied
session per birth. At unchanged wait cost, 100 births/s would occupy about 9.62 connections just waiting for that
external stage. This time is included in grant occupancy where the two lifetimes overlap; do not add it twice.
Even removing all of that observed Discovery wait only moves the optimistic grant model to about 13.5 births/s.
The opportunity is to remove or overlap substantial other repeated work and separate resource ownership, not
merely change refresh settings. An inspected working candidate set-batches intent/settlement SQL but retains
the external wait boundary; it is not a dev result.

The current writer combines the copy high-water lookup and durable intent in one PostgreSQL statement.
It retains eligible writes and returns the existing row for refused positions, account revisions, deletions
and settled replays. Settlement and the original engine proof remain separate. The native copy test checks exact
large external versions and confirms that refused intents leave the repair authority revision unchanged.
[Native intent test](../../../services/kernel/test/search/discovery-copy-intent.test.ts)

After acquiring both writer locks, the ordinary writer overlaps the PostgreSQL
generation admission read and the OpenSearch physical identity read. Both
must complete before it prepares an intent or releases the locks. The gating
test holds one read while the other fails, and checks that the writer drains
the held read before returning the connection. The historical 350-offer/s trace
measured 23.98 ms per Book from prepared actions to bulk submission. That
interval includes both reads and other work, so it is an upper bound on the
time available to save here in that trace.
[Admission control](../../../.temp/book-discovery-opening-admission/projection.log) ·
[Retained stage timings](/home/edge/projects/rezics/rezics-next/.temp/latency-goal/index-queue-admission/all-stages.log)

An isolated PostgreSQL and OpenSearch control received an exact bulk acknowledgment while refresh was disabled.
The generation lock was available before the document became searchable. Settlement succeeded after an exact
visible winner appeared. A competing newer version, erasure and physical recreation each refused the old
settlement. This establishes a candidate handoff after a verified mutation acknowledgment. Shipping it requires
a bounded visibility barrier for all serving copies and evidence that the added proof and reacquisition cost
leave room for effective publication. Coalesce ready waits by physical allocation and test lost acknowledgment,
erasure and Book-view rotation with the original writer still active. [Native handoff control](../../../.temp/handoffs/common-book-filter-2026-12-02/independent-cutover/discovery-ack-visibility-native.log)

An unsettled copy can accept a replacement intent at the same external version.
If the replacement fails before publication, the engine can still return the
original exact winner. A PostgreSQL control showed that the former position-only
settlement would mark the replacement intent settled. The existing Discovery
intent statement now assigns each Book index attempt its own UUID. The
settlement statement requires that UUID on the unsettled row and a successful
one-row update before the relay can advance. An older writer reopening the row
clears the inherited UUID. Other Book write paths still retain their existing
physical custody. The attempt check uses the existing intent and settlement
submissions. A split still needs to re-establish physical allocation custody
and prove visibility across serving copies before settlement.
[Same-version counterexample](../../../.temp/book-empty-credit-cut/settlement-control.log) ·
[Native settlement control](../../../services/kernel/test/search/discovery-copy-intent.test.ts)

An older ordinary Book action now waits if its higher-version copy remains
unsettled. A PostgreSQL replay control presents an earlier captured envelope
after a newer copy has retained an intent. The checkpoint stays at its
predecessor until the newer copy settles. The same earlier envelope then
advances without dispatching an older write.
[Older-frontier PostgreSQL control](../../../.temp/book-discovery-opening-admission/postgres.log)

In OpenSearch 3.10.1, the explicit refresh response aggregates counts from
replication actions. Skipped copies can increase the total without increasing
the failure count. A segment-replicated replica can also acknowledge a refresh
whose engine method does no work. An exact hit proves the view of the copy
selected by that query. A deferred-write comparison needs to bind the concrete
allocation and verify the serving topology. The installed one-primary,
zero-replica index definition is the starting profile for that proof. Freeze
each refresh batch before sending the request so later acknowledgments receive
their own barrier.
[Refresh aggregation](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/action/support/replication/TransportBroadcastReplicationAction.java) ·
[Replication groups](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/index/shard/ReplicationGroup.java) ·
[Segment-replica engine](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/index/engine/NRTReplicationEngine.java) ·
[Discovery index definition](../../../services/kernel/db/search/indices/discovery.json)

Using two existing custody scopes for a split would add one checkout, one
lock and unlock pair, one native generation read and two engine identity
reads. The explicit refresh and winner proof add separate engine requests.
When other Books write to the same shard, its full sequence checkpoint can
change while this Book's exact winner and allocation stay current. An
admission check based on equality of whole-shard sequence checkpoints would
retry unrelated writes. Price checkout savings after reacquisition and
measure refresh work and complete publication before changing the writer.
[Existing whole-shard checkpoint](../../../services/kernel/src/search/public-filter-repair-checkpoint.ts) ·
[Controlled winner and placement observations](../../../.temp/book-discovery-opening-admission/visibility-control.log)

The ordinary single-primary Book birth path now splits after a validated positive bulk
application. It releases the database session and both writer locks before yielding the
relay grant during the refresh. A publisher shares one refresh across acknowledgments
already waiting at dispatch and spaces explicit starts by the installed 100 ms refresh
interval. A later acknowledgment needs its own barrier. The publisher reacquires its
home and physical generation, checks the one-copy topology and exact searchable version
and body, then settles the original attempt UUID. Core advances the original checkpoint
after this completes. Replicated allocations use the existing visibility path. A version
conflict recovers under the existing writer custody and verifies every sibling if the bulk
used deferred visibility.

Create-sized Books can exceed the native response ceiling together. An ordinary 48-birth
fixture uses valid name statements and a resolved creation receipt below 64 KiB per item.
Discovery stores the statement text in both name and statement fields. One exact winner read
exceeds the 4 MiB transport cap even though each half fits. A replay of the accepted bulk used
the same oversized read and held the home checkpoint behind the batch. Both Book visibility
paths now bisect the IDs after a successful HTTP response exceeds the cap. The two halves
read after the existing refresh under the original writer custody. All winners must establish
exact index, ID, external version, full body and single-copy completion before settlement.
The replay control exercised mixed conflicting and successful bulk items. A changed winner
in the second half withheld the replay result. An accumulated Book document can exceed the cap
on its own. After that refusal the same one-copy writer can use a keyed, version-constrained
non-realtime document GET under the original custody. It checks the physical index, ID and exact
version in the metadata, then compares the entire stored JSON with the original write as bytes
arrive. The fallback consumes the already-refreshed copy with no additional refresh and uses a
4 KiB metadata buffer. A different raw representation, truncated response or changed body
withholds settlement. A local HTTP control exercises large source, conflict and mismatch
replies using the same streaming client. Installed OpenSearch confirmation remains open.
[Bounded winner control](../../../services/kernel/test/search/discovery-book-visibility.test.ts)

The focused native control exercises Create, its outbox, the ordinary projector and the
original checkpoint with a scripted OpenSearch transport. Both advisory locks were
available during the parked refresh and held during application and verification.
A same-version replacement attempt prevented settlement despite a matching engine
readback. The subsequent replay recovered that exact visible winner and advanced.
The change adds an independent reacquisition and exact winner read. Its net installed
refresh cost, publication freshness and mixed-request throughput remain open.
[Book birth publisher control](../../../services/kernel/test/search/discovery-book-birth-publication.test.ts) ·
[Refresh cohort control](../../../services/kernel/test/search/discovery-book-visibility.test.ts)

A prior recoverable-settlement candidate improved the 120/s sample (118.30 → 119.50 correct/s and lower backlog)
but lost at 350/s (211.60 → 190.95), so it was not promoted. Better freshness alone did not compensate for
lower durable input rate and worse per-route service.

A separate candidate combined four native source reads within one index home. Both registered arms matched
144 ranked preflights, 144 full detail responses and dedicated source snapshots. At 350 offered/s correct
foreground increased 183.10 → 193.60/s, native sampled arrivals 12.32 → 14.21 Books/s, but settlements only
7.58 → 7.87/s; active backlog growth rose 4.74 → 6.34 Books/s. At 120/s the candidate increased every
route's successful p95 and returned more 503s. This paired diagnostic did not qualify the candidate for dev.
It shows why foreground completions and native effect capacity require separate acceptance.

## Discovery classification of complete outbox envelopes

The reference Discovery consumer sends writer notifications through the locked read and calls the projection
with an empty key set. A candidate selected all applicable Subject, Account, Space, Collection and release
events before that read. A disposable PostgreSQL comparison advanced the same 32 independent home cursors.
In reference/candidate/candidate/reference order, the reference issued 32 additional transactions and 32 locked
reads per run. Candidate WAL was 21,576–21,600 bytes versus 24,672 bytes and elapsed time was 77–79 ms versus
99–100 ms. These are totals over 32 home obligations on the component fixture.

The two registered arms restored the same 7,271-Subject fixture, used four HTTP processes, ordinary consumers
and the same admission and connection budgets. Rankings for 72 original multilingual titles with both principals,
144 complete Details and the native rank audit agreed. The 20-second windows included every planned arrival.

| Offered/s | Version | In-window correct/s | Detail / Search / Create correct/s | Successful p95 by route, ms | 503 | Late | Backlog growth, Books/s |
| ---: | --- | ---: | --- | --- | ---: | ---: | ---: |
| 120 | Reference | 110.65 | 84.70 / 15.75 / 10.20 | 508 / 1,247 / 1,322 | 164 | 24 | 3.94 |
| 120 | Candidate | 105.50 | 81.25 / 14.90 / 9.35 | 640 / 1,371 / 1,534 | 264 | 26 | 3.38 |
| 350 | Reference | 165.90 | 139.15 / 15.70 / 11.05 | 570 / 1,028 / 1,410 | 3,621 | 61 | 4.57 |
| 350 | Candidate | 173.75 | 144.80 / 17.95 / 11.00 | 526 / 932 / 1,334 | 3,462 | 63 | 3.69 |

The candidate reduced observed backlog growth in both windows. Maximum in-load public visibility observations
went from 8,004 to 5,361 ms at 120/s (two books per arm) and 9,670 to 6,177 ms at 350/s (two versus three
books). The lower offered rate had more failures and higher latency on every route. The candidate was rejected
for integration. This short comparison leaves site-wide capacity unqualified.

## Cross-home batching must make progress under its own grant limit

The event-log snapshot lease ends before [projectBatch](../../../services/kernel/src/events/log.ts) calls
apply. The checkpoint obtains its own connection after apply succeeds. This is distinct from the Discovery
writer's still-held physical-target session and the [scheduler's](../../../services/kernel/src/events/relays.ts)
grant, which lasts until the awaited relay turn returns. Track each lifetime separately.

A collector awaited inside every admitted turn cannot rely on a flush threshold above the number of grants
that can reach it. In the deterministic witness, two grants admit homes A and B; they wait for three distinct
homes to fill the collector, leaving no grant for C. This is a constraint on a proposed design, not evidence
of a live deadlock. A timer or immediate partial flush restores progress, but each waiting home still spends
its grant until it returns. Sending one bulk request in place of two does not by itself return either grant.

Before a network or load probe, run the two-grant/three-home witness against the candidate. Require that C
can reach dispatch even if A and B initially block, that oldest pending work has a bounded wait, and that
bounded handoff does not create an unbounded queue or bypass same-home ordering. Include a mixed response
(A succeeded, B failed) and a lost response after an external effect. Only allow independently verified durable
obligations to advance their own checkpoints. Compare HTTP counts, summed per-home grant intervals, PostgreSQL
checkout time, unique fully completed Books, and oldest wait together. Do not use just one producer's
completion to score an end-to-end Book.

The 350/s receipt reports in-window mean occupancies of 3.44 Subject plus 2.30 Discovery grants. These are
the two measured publication lanes, not 5.74 grants of competing work to subtract from their budget. The
90 ms target above is still the optimistic full-budget case. Any reserve for other consumers must come from
separately attributed measurements, not counting these same grants twice.

### Two ready Subject homes per grant

A candidate selected up to two pending homes under one Subject grant. Each home enrolled its own writer,
read its own Source and durably authorized its external version. If both reached the same physical bulk
boundary, their actions shared a request. Each receipt and checkpoint still belonged to its original home.
There was no dwell timer. Six real Books with existing writer gates took 672 and 679 ms in the reference
runs and 329 and 333 ms when paired. Native bulk calls fell from six to three. The SQL count stayed at 300.
The native checks covered mixed per-item outcomes, a lost response after a visible write, allocation rotation
and recovery on a one-connection pool.

Registered A run `mwz1r6yz-6f6c7d21` restored the same 7,271-Subject fixture for each arm. Four HTTP
processes and the ordinary worker used the same capacity and durability settings. All 144 ranked title
preflights, 144 complete Detail responses and the independent physical rank audit matched.

| Offered/s | Version | Correct Detail / Search / Create per second | Successful p95 ms in route order | 503 / 409 / late | Unique commits | Active Books born / settled per second |
| ---: | --- | --- | --- | --- | ---: | --- |
| 120 | Reference | 86.00 / 16.30 / 10.80 | 486 / 1,055 / 1,435 | 130 / 1 / 8 | 217 | 10.95 / 8.28 |
| 120 | Paired | 84.30 / 16.30 / 10.85 | 514 / 1,165 / 1,275 | 158 / 1 / 13 | 219 | 11.47 / 7.01 |
| 350 | Reference | 157.60 / 20.65 / 14.10 | 472 / 842 / 1,390 | 3,092 / 0 / 61 | 291 | 14.30 / 8.61 |
| 350 | Paired | 163.90 / 22.55 / 14.70 | 436 / 813 / 1,124 | 2,917 / 2 / 58 | 304 | 14.82 / 7.63 |

All planned requests were dispatched and no wrong result passed. The recorded 120/s groups with a bulk
included 124 one-writer and 25 two-writer operations. At 350/s there were 111 and 37 respectively. These
removed 14.4% and 20.0% of the individual native requests within those groups. The counters omit singleton
turns and groups without a bulk. Dropping the first second of buffered observations gave the same counts.

At 350/s mean HTTP pool checkout / hold changed from 0.103 / 15.727 to 0.080 / 14.735 ms.
Worker checkout / hold changed from 7.774 / 10.927 to 7.990 / 11.762 ms and window WAL from
2.71 to 2.62 MiB/s. Public visibility was observed for two reference probes and one paired probe;
one and three probe creations failed respectively. This sample cannot establish improved visibility.
The paired scheduler was rejected. Its 350/s foreground gain accompanied lower native settlements
and faster backlog growth at both offered rates.

An independent registered run linked every overlapping ordinary search grant to its captured Book creation
event when present. At 350/s, 92 of 224 Subject turns contained a birth and used 61.55 of 68.79 grant-seconds.
The 92 birth-bearing Discovery turns used 38.04 of 45.92 grant-seconds across 223 turns. At 120/s the
corresponding fractions were 60.29/66.31 and 40.80/47.63. Time was clipped to each 20-second window.
Birth-free turns can still perform legitimate work. Eliminating *all* such turns would remove at most 10.5%
of Subject grant time and 17.2% of Discovery grant time in the 350/s sample. Reordering those turns cannot
close the publication capacity gap on its own.

Combined, the observed birth-bearing turns retained 99.59 out of 114.71 grant-seconds (86.8%).
Even an infeasible policy that removes every other turn without altering arrivals, useful completions,
grant occupancy or correctness has an optimistic same-cohort multiplier of only
`114.71 / 99.59 ≈ 1.152`. This is not an improvement forecast; the removed turns can be necessary.
Keep this diagnostic separate from the above 166-birth cohort. In that other cohort, reducing 764 to
90 ms needs roughly 8.5× less grant time per birth, or 674 ms saved. Even a hypothetical zero cost for
the full 96.2 ms Discovery visibility wait would leave about 578 ms per birth still to remove from the
original demand. Measure each birth-bearing lane's command, SQL/lock time, physical index submission,
visibility and settlement separately before nominating a larger candidate. See the [Subject phase
discriminator](subject-relay-phase.md) for native evidence and its limits.

### Ordinary Subject writers in different homes update the same revision row

A signed eight-Book publication fixture used eight distinct homes. Five mapped to revision lane 3 and three to lane 0. The Subject writer and its gate have row triggers that advance a revision under the unique key `(physical_target, home % 4)`. Consequently, a change to one home's dispatch, receipt or settlement can update the same PostgreSQL row as a different home's work on the same physical index. Each Book still owns its normal external version and independent checkpoint. [Writer and gate triggers](../../../services/kernel/db/search/schema.sql#L5736) · [Revision upsert](../../../services/kernel/db/search/schema.sql#L87)

The local PostgreSQL 19rc1 log and the application's unsuccessful SQL statements agree by backend and writer stage. All 48 errors on the four measured cells' backend PIDs arose inside this revision update. PostgreSQL reported 35 concurrent updates and 13 serializable read/write dependency errors. The latter identify where PostgreSQL detected the problem. The log identifies the point of detection but leaves the other edges of each dependency cycle unknown. Two additional errors outside those PIDs occurred while initializing a generation lock. [PostgreSQL serializable transactions](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-SERIALIZABLE)

| Ordinary cell, eight visible Books each | Distinct homes | Failed transactions detected at gate creation / dispatch / receipt / settlement | Worker connection-ms per Book |
| --- | ---: | --- | ---: |
| One Book per home, stock | 8 | 6 / 4 / 7 / 1 | 138.43 |
| One Book per home, credit-read candidate | 8 | 4 / 8 / 8 / 4 | 154.84 |
| Two Books per home, stock | 4 | 1 / 1 / 0 / 0 | 70.03 |
| Two Books per home, credit-read candidate | 4 | 1 / 0 / 1 / 2 | 71.48 |

For the singleton stock cell, even removing the longest 18 leases on the corresponding backend PIDs leaves at least 93.9 connection-ms per Book at fixed surrounding prices. The same calculation leaves at least 81.5 in the credit-read cell. The actual timing of other transactions can change when conflicts disappear. Per-stage application counts, database errors and the numerical bound are reproducible from the original receipts. [Attribution and inputs](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/writer-lanes/attribution.json) · [Reproducer](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/writer-lanes/attribute.py)

A second check replayed the observed times when individual Books were ready for their engine call. A two-millisecond collector paired zero requests across six blocks of eight distinct-home sends. Even giving the entire transport interval away leaves 153.53 occupied grant-ms per Book in the singleton stock Source cell and 172.33 in its credit-read counterpart, at the recorded prices. At 100 Books/s the lower of those values would require 15.35 grants against nine shared by all relays. Shortening the bulk wait alone cannot qualify this path. [Per-block ready times and grant sensitivity](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/cross-home-submit/ready-window.json) · [Official bulk item and visibility behavior](https://docs.opensearch.org/latest/api-reference/document-apis/bulk/)

Each singleton cell completed 32 successful serializable writer commands for eight visible Books, four per Book. Suppose a single writer process admits these four phases by revision lane and a fraction `p` of Books maps to the hottest lane. At 100 Books/s the sum of their mean occupied lane times per Book must be below `10/p` ms. Perfectly balanced arrivals allow less than 40 ms total, or 10 ms per command on average. Repeating the observed 5/8 lane share allows less than 16 ms total, or 4 ms per command. Other writers, retries and utilization reserve consume additional time. These are capacity thresholds for the proposed admission policy.

The direct writer comparison admits ordinary database commands touching the same revision lane one at a time **before** they acquire their serializable snapshot. Release that turn after the command settles and before any external request. Keep the native triggers, isolation, original retry behavior, per-home receipt CAS and checkpoint intact. Price the resulting queue alongside retries, held grants, leases, engine visibility and oldest unacknowledged Book. A lower retry count alone does not establish more settled Books per second.

A local live-writer comparison ran the stock and lane-queued versions in stock/candidate/candidate/stock order. Each arm published the same eight distinct-home Books twice, with five homes in lane zero and one in each other lane. Each of the 32 effects across all four cells had its exact expected document and external version and reached its independent checkpoint. The source input was ready before the worker was enabled. Timings below cover publication of that prepared input. [Native comparison, timing scope and cleanup](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/writer-lanes/result.md)

| Paired local outcome | Stock | Whole-command lane queue |
| --- | ---: | ---: |
| Revision-trigger errors in native conflict contexts, both replays | 15 | 0 |
| All native serialization errors, both replays | 18 | 5 |
| Occupied relay grant-ms / Book | 245.32 | 220.67 |
| Worker database connection-ms / Book | 158.97 | 126.82 |
| Mean local worker window through checkpoint observation and scheduler stop, ms | 703.59 | 649.61 |

The hot lane spent **61.47 and 61.89 ms per Book** executing the four protected commands. Its 5/8 arrival share allows **less than 16 ms** per hot Book at 100/s. At these measured prices even eliminating the two most expensive phases completely leaves **28.55 ms**. The four-stage policy would need to remove more than **45.68 ms** per hot Book, while preserving the separate durable dispatch and the genuine external response before retention. Keep the scheduling change out of serving. A new design must shorten work across at least three existing phases or change which shared resource orders those phases. The registered 218.8/s mixed A reference also recorded this writer function in 38 worker conflict stacks. That count supplies no per-error time or candidate throughput on A. [Local stage prices and bounds](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/writer-lanes/hot-bound.json) · [Registered A stack attribution](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/writer-lanes/a-stack-summary.json)

#### What the previous increase to sixteen physical lanes established

The retained A comparison at 350 mixed offers/s distributed a physical target's writes over sixteen counters. Its SQL folded them back to the original four logical lanes by summing each group, preserved missing lanes, and took ordered shared locks where the reader required them. Existing witnesses matched. The writer's function appeared in 119 failure contexts on control and 18 on the split layout. Yet mixed correct completions fell from **194.15 to 172.95/s** and timely Create from **13.55 to 11/s**. The two arms returned the same 144 sampled Detail bodies. Their active-generation birth/settlement observations were 283/283 and 234/234, respectively. This is a different load from the four-process 100-Create experiment. [Paired native output](/home/edge/projects/rezics/rezics-next/.temp/latency-goal/registered-repair-writer-lanes.log) · [Executed aggregation and row locking](/home/edge/projects/rezics/rezics-next/.temp/latency-goal/repair-writer-fanout/split.sql)

Extending the same representation to 32 counters also preserves four logical values in a portable arithmetic check. A move from home 5 to 37 must increment the old and new keys even though both map to the same physical counter. With a base of four the result is six. A single coalesced increment would return five. The replay covered 288 one-event pairs and a sequence including missing lanes and rollback. The smaller native trial has already tested the governing design. A lower address-collision probability alone gives no reason to promote a 32-way repeat. Price the **work done while holding a foreground Book lease** alongside the independent publisher work. The ordinary enrollment, dispatch, receipt retention and settlement have separate native transaction IDs and outbox positions. Share physical work across independently ready Books only where those observable positions, replay and each external handoff are preserved. Grade timely durable responses, both publishers and aggregate lease occupancy in the same window. [Portable counterexample](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/writer-factor-proof/portable/receipt.json) · [Lease service and exact boundaries](transactions-and-web.md#how-much-database-occupancy-is-inside-the-scoring-window)

### A pending Subject writer has one repair eligibility state

Repair winner verification refuses a live writer token before checking its
receipt. Subject dispatch and receipt retention under the same writer
custody can leave the shared repair revision unchanged. The gate enrollment
counter still advances for native publication barriers. The repair verifier
checks gate custody and the writer's live eligibility.

Writer insertion, removal, entry from a token-free state, and changes to
native custody still invalidate the revision. Gate creation, removal and
fence changes also invalidate it. Discovery continues to advance its
existing replacement witness.
[Winner verification](../../../services/kernel/src/search/public-filter-custody.ts) ·
[Revision triggers](../../../services/kernel/db/search/migrations/20261203124854_skip_blocked_writer_repair_revisions.sql)

Two PostgreSQL writer homes mapped to the same revision row and completed
dispatch and receipt retention while a repair reader held a shared lock on
that row. The previous trigger blocked the control. Enrollment and
settlement each made an earlier repeatable-read proof fail its final lock
check. An ordinary signed Book with an existing gate advanced the target
revision three versus one times before bulk and five versus two through
settlement. Both arms sent one versioned write and covered the Create
checkpoint. Their single pre-bulk grant samples were 43.38 and 63.84 ms.
The outbox checkout alone varied from 8.35 to 29.52 ms in those samples.
The comparison establishes removed shared writes and the lock outcome.
[PostgreSQL control](../../../services/kernel/test/search/subject-writer-repair-authority.test.ts) ·
[Signed Book comparison](../../../.temp/subject-writer-repair-revisions/)

An exact acknowledged Subject relay can also settle without a new shared
revision when the same writer attempt clears its token and records settled
visibility. Enrollment already invalidated any earlier cursor. At the
enrolled revision, a new cursor cannot advance past a relevant live token.
The native reader still locks the exact writer when it reaches that key.
Recovery without a retained positive receipt, cancellation, repair evidence,
and changes to writer custody require their own revision.

Under a held shared clock lock, the candidate settled an acknowledged
ordinary writer and the reference waited on the clock write. A snapshot
from before settlement could still be refused by the exact writer row.
Settlement with retained repair evidence invalidated the old clock.
The signed Book fixture with an existing gate and a controlled engine
reply emitted one versioned bulk and covered Create in both runs. Shared
revision writes through settlement went from two to one. The local
checkout timings varied between the two runs.
[Exact writer control](../../../services/kernel/test/search/subject-writer-repair-authority.test.ts) ·
[Publication controls](../../../.temp/subject-repair-acknowledged-settlement/)

On OpenSearch 3.10.1, the native maintenance verifier finished a prepared
repair and retained its winner basis. An unrelated Book was created after
that cut. The same verification succeeded after the Book's ordinary relay
had saved the positive receipt and again after settlement. The stored
winner basis was identical across those last two verifications. This
covers continuation of that original proof alongside publication.
[Prepared repair control](../../../.temp/subject-repair-acknowledged-settlement/population-proof.log)

### Ordinary Book publication and the cost of delayed enrollment

The ordinary scheduler retains one newer observed head per active consumer and home. A successful
turn that stops before the newer head releases its grant, then offers that work at the tail for
another ordinary grant. The next turn reads the committed checkpoint. Work already covered by
the first turn needs no extra grant. The local control held the next discovery scan closed and
still saw the newer work start without overlapping the original grant. This measures a same-home
publication wait. The historical 166-birth run used 163 homes, and the saved poll interval in this
control has no measured end-to-end contribution to that run.
[Scheduler control](../../../services/kernel/test/search/subject-relay-schedule-observation.test.ts)

A productive ordinary turn that yields to a waiting grant now also retains the unprocessed tail
of its original scan. The waiting scheduler receives the released slot first. The original
home joins the ordinary queue and rereads its committed checkpoint when it acquires a new
slot. A later observed head supersedes the captured bound. A completed bound or a batch
without progress needs no retry from the captured head. The paired scheduler control blocks
the following scan and verifies that the 65th position still gets its turn after the peer.
An isolated PostgreSQL check also commits 64 and resumes the exact Book creation at 65
through the same scheduler and native checkpoint path. The contribution to installed
Create-to-visible latency and sustained throughput remains unmeasured.
[Scheduler receipt](../../../.temp/book-relay-captured-tail/after.log) ·
[PostgreSQL checkpoint receipt](../../../.temp/book-relay-captured-tail/postgres.log)

Ordinary homes waiting inside the same scheduler now also receive a turn at the
batch boundary. The one-grant PostgreSQL control starts one home with 65 envelopes
and another with a single Book birth. After the first home commits position 64, the
waiting Book's home commits its checkpoint. The first home then resumes at 65
using the captured head. With an empty local queue the portable control keeps one
grant through both batches. The older mixed receipt does not attribute any share
of its queue wait to this case.
[Scheduler controls](../../../services/kernel/test/search/subject-relay-schedule-observation.test.ts) ·
[PostgreSQL receipt](../../../.temp/book-relay-local-fairness/postgres.log)

Ordinary Discovery now overlaps the independent collection-count read and physical name
normalization after validating its Subject snapshot. Both reads finish before writer custody,
intent or bulk dispatch. A gated local check allows analysis to begin while listing is held,
then verifies that a failed listing drains the engine read before returning its error. A second
check compares exact serialized bulk lines for nonzero and default-zero counts and an old-kind
deletion. The scope is preparation on a working publisher. The historical ACK-to-visible and
queue receipts do not price this removed serial wait.
[Discovery preparation](../../../services/kernel/src/search/account-discovery.ts) ·
[Gated and byte-equivalence checks](../../../services/kernel/test/search/discovery-listing-preparation.test.ts)

The two retained November 25 local workloads have 1,025 and 2,473 native Book births. Every Book has a live ordinary Subject and Discovery root in the archived G3 read indexes, matching the lane's own retained native version and home, with both birth checkpoints covered. The higher-rate workload's public probe recorded two failed probe Creates and two acknowledged Books still unseen at its 30 s horizon. These observations answer different operational questions. The engine and native archives preserve a later state and do not share a timed snapshot. [Per-Book shard and native comparison](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/publication-coverage/README.md)

The ordinary writer also records its enrollment and settlement coordinates. For all 3,498 Books, both resolve to the expected same-home writer-change envelope and the retained visible transaction matches settlement. On the 1,025-Book cohort, median transaction-start spacing from birth to retained enrollment was **71.818 s**, and from enrollment to retained settlement **0.378 s**. On the 2,473-Book cohort the medians were **226.718 s** and **0.376 s**. Spacing includes time spent off CPU, and a writer record can be overwritten on later enrollment. These metrics do not identify first visibility, oldest queue age, pure HTTP time or a cause of scheduler delay. The record at a physical source coordinate is often a control event with no named Subject. Its position cannot count a Book's edits. [Coordinate proof, clock and distributions](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/publication-coverage/timeline/result.json) · [Enrollment overwrite rules](../../../services/kernel/src/search/identity-epoch-participant-enroll.sql)

A separate indexed check examined **every intervening home position** between birth and the retained writer enrollment. All envelopes were complete. For 1,022 of 1,025 Books in the lower cohort and 2,467 of 2,473 in the higher cohort, no earlier writer-change event occurred in that interval. The birth envelopes themselves contained only the creation event. Restricted to these Books, the median birth-to-enrollment transaction-start spacing was **72.114 s** and **226.585 s** respectively (p95 **146.273 s** and **393.060 s**). This rules out an earlier enrollment on the same event-emitting path for those Books. The nine remaining Books have earlier anonymous writer events that cannot be attributed individually. The historical source build is not pinned, and the data do not establish which scheduler, hold, retry, or overlapping rebuild delayed enrollment. [Interval verification](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/publication-coverage/timeline/result.json)

A transport candidate can release the shared relay grant while an already-dispatched HTTP request is in flight. Its leverage is the occupied grant interval, including the effect of released capacity on other homes' enrollment. A separately recoverable ready action can defer the initial send and must revalidate changed Source before claiming it. Price first eligible scan, grant, enrollment, durable dispatch, parked time, reacquisition, native settlement and each checkpoint separately. Keep the ready-home cap and report independent progress when another home loses its ACK. At 100 births/s, all nine grants provide at most 90 grant-ms/Book before other work or reserve. In the separate local singleton experiment even free transport left **153.53 grant-ms/Book**. At those fixed prices this requires cutting **more than 63.53 additional grant-ms/Book** to provide headroom. With different concurrency, grouping or prices, use the measured new total. The decisive outcome is more durable Books through both publishers with stable oldest age while Create runs. [Singleton price](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/cross-home-submit/ready-window.json)

The observed home distribution also limits what same-home batching can save. The larger archived cohort had **1,351 singleton homes and 396 two-Book homes for 2,473 births**. Give groups of three or more free service, remove the entire measured bulk wait, and allow unlimited delay. At the most favourable local prices of 153.567 grant-ms per singleton and 143.998 per pair, the cohort still needs **10.695 grants at 100 Books/s**, before other consumers, failed attempts or reserve. If the pair price holds, singletons must cost less than **122.54 grant-ms** even with all nine grants dedicated to this lane. The smaller cohort gives a stricter 95.51 ms threshold. These are conditional prices on exact retained home counts. The native A singleton service price, actual age through both checkpoints and sustained mixed throughput remain open. [Home census, optimizer and measured-price inputs](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/home-price/decision.md)

On the actual 20-second target **input schedule**, 2,000 planned Book Creates use 1,602 homes, including 1,264 singleton and 289 two-Book homes. At the same optimistic prices this finite cohort demands **11.786 grants** if it must retire its work at its birth rate without adjacent cohorts. Its singleton ceiling falls to **109.48 ms**, requiring over 44.08 ms of direct saving if the pair price holds. The separately matched local singleton spent **83.020 grant-ms** from acquiring a positive turn through enrollment, Source validation and durable dispatch up to the first bulk call. That interval is large enough to contain the required saving. Its component stages lack separate native timestamps. The 60-second stress input, outstanding work from other windows, and native A service have different bounds. [Emitted routes and distribution](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/natural-basis-books/fresh-route-proof/README.md) · [Disjoint measured grant intervals](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/home-price/singleton-component.md)

## Large reverse dependencies

[Discovery reverse credit lookup](../../../services/kernel/src/search/account-discovery.ts) paginates in 500s
and gathers `D` dependent works in a map before [the indexer](../../../services/kernel/src/search/indexer.ts)
updates `H` target homes in sequence for the original event. For one creator chunk, memory grows as `O(D)`,
the scan needs roughly `floor(D/500)+1` page reads when pagination reaches an empty final page, and the native
critical path includes the sum of affected-home latencies. This is not the ordinary Book bottleneck.
`077e6cf15b2` already removed quadratic list copying during home grouping; `4623c145028` rejects incomplete
reverse search results before acknowledging an event. Those fixes do not remove the remaining linear and
serial costs.

For large fanout, consider a durable paginated obligation journal with bounded, independent home drain and a
completion barrier for externally claimed currentness. Separate normal online work and rebuild/replay budgets
without losing a path for catch-up. Prove no skipped dependency, bounded memory/fanout, duplicate page/replay
handling and correct handling of a changing source version.

### Return the Subject grant during ordinary bulk transport

The installed Subject runner now uses its existing active width as the cap on active plus
parked homes. Once the original dispatch is committed, the first refresh-visible bulk can
return the shared scheduler grant while the engine reply is pending. The original home
remains admitted. It reacquires a grant before using the reply to settle the writer and
advance the checkpoint. An unknown reply leaves the exact dispatch for ordinary recovery.
[Installed worker binding](../../../services/kernel/src/search/work.ts) ·
[Bounded Subject runner](../../../services/kernel/src/search/runner.ts) ·
[Native writer order](../../../services/kernel/src/search/writer-guard.ts)

The controlled PostgreSQL comparison holds the ordinary Book bulk at a loopback transport
with one shared grant and two Subject homes ready. With inline transport the peer
checkpoint stays behind the signed Create. With parking it commits past the Create
while the held Subject checkpoint and writer row stay fixed. Only one Subject home
enters the transport in either arm. A successful reply settles the original after
reacquisition. In the lost-reply arm the original intent and checkpoint stay pending.
This establishes overlapping publisher progress under contention. Installed throughput
and acknowledgement-to-searchable latency await measurement.
[Paired native receipt](../../../.temp/book-subject-publication-parking/native-final.log)

The ordinary Subject writer also parks the scheduler grant during its first physical index and
write-alias lookup. It has no enrolled writer at that point. It resumes inside the same admitted
home before native enrollment and still checks the allocation again before dispatch. With one
shared grant, a paired PostgreSQL control held the first lookup open and let the peer advance
its checkpoint before the original writer enrolled. The successful arms sent one bulk apiece
and observed three physical allocation reads each. A replacement UUID at the second lookup
left the original checkpoint pending, cancelled the enrollment, and sent no bulk.
[Ordinary writer](../../../services/kernel/src/search/writer-guard.ts) ·
[Allocation control](../../../.temp/book-first-allocation-parking/postgres.log)

In the older eight-Book singleton fixture, all 24 physical allocation GETs together cost
49.679 client-ms, or 6.210 ms per Book. The initial GET is a subset of that charge. The
receipts support a bound on this operation's historical cost and a fault-isolation result
under a held lookup. First enrollment age and installed capacity stay open.
[Singleton phase evidence](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/home-price/singleton-component.md) ·
[Measured cell](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/source-66ceb2c9/receipt.jsonl)

### Sharing a fresh negative reverse-credit lookup

The ordinary Discovery relay now returns its shared grant during the
creator-dependent OpenSearch read, after its outbox and key reads release their
database connections. The scheduler counts parked homes against the same
Discovery concurrency cap and reacquires a grant before the relay uses the
result. An incomplete read still leaves the source checkpoint pending. The
write uses its existing visible bulk acknowledgment. The gated local control
checks that an independent relay starts during the lookup and commits before
Discovery can apply the lookup result. The mixed receipts leave the
occupancy saved by this read unpriced.
[PostgreSQL scheduler control](../../../.temp/book-discovery-credit-parking/postgres.log)

All 3,498 archived Book births emitted their own Subject-created event, across 2,332 source homes. The Discovery consumer runs its reverse-credit lookup for a nonempty batch of changed Subjects, including a Book that has only a label. A continuously enrolled generation consuming these events once without retries or unrelated inputs would incur 2,332–3,498 logical creator lookups. The final G3 reader contained zero reverse postings for these IDs. Neither that reader nor a covering checkpoint establishes how many same-reader lookups were ready together during publication. A prepared burst of five negative homes reduced five physical POSTs to two. Independent singletons saved zero. Give the combined candidate capacity credit only for the measured distribution during a live worker run. [Outbox join, runtime conditions and physical reader](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/reverse-credit/matched/book-birth-exposure.md)

Ordinary Discovery publication looks up every changed Subject in the physical generation's reverse credit index. A Book can previously have had another type, and a credit may use an original ID whose redirect now resolves elsewhere. Its current type does not establish that no work cites it. A rename, hide or release change can require other works to be projected in their own homes. The normal runner installs one projection per generation binding and shares it between the home workers of that relay. [Subject change](../../../services/kernel/src/search/indexer.ts) · [Projection installation](../../../services/kernel/src/search/runner.ts)

A complete negative result for a union of creator IDs proves absence for each operand on that search observation. The private release sends a direct lookup for idle work. When one lookup is active, it can group up to 16 waiting requests and 256 creator operands on the next event-loop turn. The group detaches before the physical request. Its query asks for one unsorted-by-score parent and fetches no source. A positive hit or an incomplete response returns each home to its ordinary paginated lookup in its own async context. Later arrivals get a fresh observation. Release-wide invalidation keeps its separate traversal. Each home still applies its own effects and advances its own checkpoint. Multiple shards retain the ordinary distributed search observation. No global atomic reader across shards is assumed. [Private candidate](../../../services/kernel/src/search/credit-dependent-batch.ts) · [Ordinary lookup](../../../services/kernel/src/search/account-discovery.ts) · [OpenSearch nested query](https://docs.opensearch.org/latest/query-dsl/joining/nested/)

The frozen G3 Lucene shard contained four credit target IDs in nine live child postings under three works. None of the 3,498 confirmed Book IDs appeared as a credit target at that cut. On the same reader, a mixed group with singleton parent counts 3, 0 and 0 produced three distinct parents. That positive result cannot be divided unambiguously without additional evidence. Two negative inputs produced zero parents in independent exact and grouped reads. All five parent-set comparisons passed, including duplicate keys. The archive has no observation of the order in which those keys and credits became visible. [Physical census](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/reverse-credit/physical/decision.md) · [Parent-set contrasts](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/reverse-credit/physical/group-decision.md)

For a group of `b ≥ 2` ready homes, a complete negative union replaces `b` one-page reads with one. A positive or unusable union adds one request before the original reads. With matched, stable native outcomes, the reduction in request count across groups is `Σ(b × complete_negative − 1)`. At constant size and equal request cost it breaks even only if the complete-negative group fraction exceeds `1/b`. Unequal service costs require pricing the actual old reads, union, fallback, admission delay and cross-home effects. With two isolated simultaneous calls from idle, the first starts directly and the other falls back to a singleton. The scheme saves no request in that case. Each existing home grant remains held through this lookup, including the scheduling turn and any fallback. Two requests sharing one engine call can each accrue the full elapsed wait. A reduction in submitted queries therefore needs a separate grant-time measurement. The union keeps the ordinary generation-wide shard fanout. An index with more physical shards can still require more shard probes per union. A large number of absent keys on disk does not establish simultaneous ready work. The 25 archived failures join to scheduler dispatch on the proper generation and home, but none times the reverse lookup. Grade the two arms on physical calls and CPU, spent grant time, per-home age and both covering checkpoints under ongoing births. [Timing evidence](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/reverse-credit/timing/decision.md) · [Integrated source and installed tests](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/reverse-credit/installed-result.json)

The installed reader and combined candidate returned equal per-home results on a fixed portable transport. Five simultaneous negative home lookups from idle used five search POSTs on the reader and two on the candidate. One or two ready homes saved none. A positive group containing a 501-result traversal and a group with partial shard evidence each increased four POSTs to five. The latter kept the independent home failure. Both arms issued one mapping GET per nonempty fresh projection. [Matched cases](../../../.temp/handoffs/serving-acceptance-2026-11-30/publication-real-engine/reverse-credit/matched/decision.md)

## External precedents and smallest proof

- [OpenSearch Bulk API](https://docs.opensearch.org/latest/api-reference/document-apis/bulk/) batches transport
  but reports each result individually. Bulk success does not allow advancing every home after a partial failure.
- [Kafka design: delivery and external output](https://kafka.apache.org/22/design/design/) separates consumed
  position from side effects; an external store needs its own protocol for replay and completion.
- [Google Percolator](https://research.google/pubs/large-scale-incremental-processing-using-distributed-transactions-and-notifications/)
  uses small independent incremental mutations to reduce index age, a useful model for partition ownership rather
  than waiting globally for a big batch. [Amazon's backlog guidance](https://aws.amazon.com/builders-library/avoiding-insurmountable-queue-backlogs/)
  motivates separate service classes, queue age and backpressure.

Start with two already-ready homes under equal caps. Co-issue only compatible physical work or park external
waiting behind a durable fenced obligation. Keep target generation, exact receipts, per-home source version
and erasure custody; do not drop locks before proving equivalent fencing. Inject one failed bulk item, a crash
after one external effect before checkpoint, generation rotation and concurrent hide/erasure. Require exact
replay and no early acknowledgment or stale public disclosure. Then compare grant-time, PostgreSQL session-time,
effect rate and visibility. Promote only on that proof and a matched mixed workload.

## Concurrent publication and freshness checkpoints

Of 127 Worker serialization failures in the registered full-Detail 1,000/s run, 89 reported
`search.maintain_freshness_home` during the outbox write. The other 38 reported the public
filter repair writer. PostgreSQL retries and refused HTTP requests count different events.

A native interleaving held a serializable publishing transaction's snapshot open, committed a
checkpoint on another connection, then advanced the source head on the first connection. The
reference received SQLSTATE 40001 for a generic checkpoint, a lagging Search checkpoint and
a caught-up Search checkpoint. Removing the shared ceiling and folding only a caught-up point
allowed the first two transactions to commit. The caught-up checkpoint still wrote the
foreground publisher's point. A separate prototype kept native head and checkpoint changes
on their respective rows. A Search consumer maintained its own checkpoint group and could
compact a separate head snapshot. All three publishing transactions committed in that prototype.

The isolated PostgreSQL 19 tests checked full and incremental behind counts and first pending
timestamps against the native outbox for two Search consumers, a missing generation and a generic
reader where applicable. Cases included an open older transaction, a later same-transaction
publication, checkpoint rewind and retirement, rollback and checkpoint-before-head replica order.
The ordinary cascading truncate still triggered the operational History guard.

| Native write fixture | Reference WAL bytes | Caught-up fold | Native progress with detached groups |
| --- | ---: | ---: | ---: |
| Two consumers tracking eight homes over 16 rounds | 453,104 | 416,472 | 286,232 |
| Two consumers advancing on two of the 16 rounds | 158,248 | 170,600 | 140,968 |
| Two consumers tracking 64 distinct homes | 328,912–328,936 | 307,808 | 216,512 |

WAL covers committed source, envelope and checkpoint work in dedicated databases, including
the freshness writes. It excludes the HTTP and search engine paths. Dropping group summaries
entirely reduced write volume further, but an uncached caught-up observation then visited more
than 8,000 tuples at 4,096 homes. The repository's bound for that read is fewer than 512.
The detached groups needed 195 tuples (196 with two dirty homes), against 129 and 130 on the
reference. Warm full-query execution with two dirty homes was about 0.98 ms against 0.82 ms.
This rules out an unconditional native scan and quantifies the read cost of isolating writers.

### Registered mixed load with a caught-up head fold

Each 20-second window restored the 7,271-Subject fixture, used the ordinary Worker and four HTTP
replicas, and offered 350 requests/s at 75:15:10. The original run's reference replica exited at
startup with a terminated PostgreSQL connection. It produced no load sample. The reference below
comes from a fresh registered A run with the same configuration. Both scored arms matched the
frozen 144 original-title Search ranks and 144 complete Detail digests before load and checked
complete public Detail bodies and Search order in the window.

| Version | Correct/s, Detail / Search / Create | Successful p95, ms | Correct under 100 ms | HTTP 503 / 409 / late | Distinct load Books after drain |
| --- | --- | --- | --- | --- | ---: |
| Reference | 149.65 / 20.35 / 13.00 | 471 / 932 / 1,495 | 305 / 0 / 0 | 3,280 / 0 / 61 | 271 |
| Fold only at caught-up checkpoint | 125.75 / 13.85 / 8.60 | 608 / 1,333 / 1,491 | 35 / 0 / 0 | 3,974 / 1 / 62 | 177 |

All 7,001 issued requests settled in each run, including one extra boundary iteration. There were
zero wrong results and zero dropped starts. Overall correct throughput fell from 183.0 to 148.2/s.
Worker serialization failures containing the shared freshness trigger fell from 49 to 4. Mean HTTP
checkout/hold rose from 0.102/16.079 to 0.132/21.642 ms, and Worker checkout/hold rose from
7.526/10.953 to 11.596/13.998 ms. WAL fell from 4.30 to 3.31 MiB/s while fewer Books committed.
Sampled active generation births/settlements fell from 13.24/8.04 to 8.90/5.84 per second.
Two of three reference visibility probes became searchable (maximum 6,468 ms). One of three
candidate probes became searchable in 3,828 ms. The other probes failed to create. The candidate
failed the mixed-service gate and remains outside the serving code.

### Separate native head and checkpoint writers under load

The second candidate recorded head changes on the native partition and checkpoint changes on
the native consumer row. Independent snapshot cuts bounded the changed-home read. On 4,096
homes, the indexed reader visited 197 tuples when caught up and 198 for two dirty homes.
Old and new readers agreed across rollback, out-of-order commits, replica arrival and a
position above the JavaScript safe integer limit. A first registered attempt stopped before
traffic because the offline SQL compiler lacked two query analyses. The scored retry included
both analyses and used the same frozen reference as the preceding comparison.

Each arm dispatched 7,001 requests at 350 scheduled arrivals/s. Both passed 144 ordered
Search checks, 144 complete Detail checks, and the live payload checks. The reference served
183.0 correct in-window requests/s and the separate writers served 149.2. The candidate
served 125.60 Detail, 14.40 Search and 9.20 Create per second. Their successful p95s were
645, 1,231 and 1,493 ms. The candidate recorded 3,954 HTTP 503s, 63 late successes, zero
wrong results and zero missed starts. Only 49 Detail responses and no Search or Create
responses finished correctly under 100 ms.

The shared freshness function appeared in 49 Worker serialization failures on the reference
and zero on the candidate. Worker serialization failures across all functions fell from
202 to 110. Nevertheless, distinct durable load Books fell from 271 to 193. Active births
and settlements fell from 13.24/8.04 to 9.32/6.87 Books/s. One of four candidate visibility
probe Books was created and observed, in 2,772 ms. Reference probes created and observed
two of three. Mean foreground checkout/hold rose from 0.102/16.079 to 0.155/21.012 ms,
Worker checkout/hold from 7.526/10.953 to 8.019/11.785 ms. WAL fell from 4.30 to 3.43
MiB/s with fewer commits. The shared-write conflict is real. Removing it did not increase
useful mixed capacity in this comparison, and the separate-writer migration was withheld.

### Sharing change capture across independent schedulers

Retain the [current intake](../../../services/kernel/src/events/change-page.ts).
The trial let independent receiving schedules share one bounded log read on the same
worker turn. A passive tail of one to three homes could join a read for an overlapping
home. Each receiver retained its own grant, pending checks and checkpoint comparison.
The trial kept the limits of 64 consumer/home pairs, 32 homes and eight positions per
home. It added no collection delay.

On B, one listener served 20-second offers with ordinary publishers and durable writes.
The candidate worker also counted how the previous code would have packed the same
offers on each actual turn. The counts below cover the nearest worker samples through
drain. The old packing sends short tails to ordinary delivery outside the shared read.

| Offer/s | Shared reads, old → trial | Home visits in those reads, old → trial | Short tails, homes advanced / offered to shared reads |
| --- | ---: | ---: | ---: |
| 15 Create | 436 → 419 | 3,229 → 3,073 | 179 / 442 |
| 105 Create | 664 → 633 | 15,015 → 14,392 | 18 / 23 |
| 1,000 mixed | 342 → 365 | 3,773 → 3,566 | 297 / 518 |

Separate native runs on `cde03e89eec0a` and the trial on `5312bafcb0ef1` served
22.4 and 38.15 timely Creates/s at 105 offered. They committed 466 and 780 Books.
Scalar reads rose from 4.31 to 4.79 per committed Book. All shared, scalar and granted
cohort reads accounted for 3.50 of 120.23 and 2.20 of 73.29 ms of top-level PostgreSQL
planning and execution per Book. These are elapsed times. The unmodified post-apply
checkpoint statements alone moved from 10.61 to 7.39 ms.

Mixed throughput rose from 232.1 to 718.3/s, including 1.75 and 13.5 timely Creates/s.
Both runs drained and confirmed both indexes within 15 seconds. The trial missed the
Ranking, Create and mixed gates. At 105/s the same-turn comparison removed only 4.15%
of shared home visits, and all intake reads together occupied about 3% of statement
time. Timing, load and the committed populations varied between runs. The observed
work reduction cannot explain the throughput difference. Reject the additional scheduling
logic.
[Trial counters and method](../../../.temp/owner-bounds-01a26c5e/isolation/intakeB/README.md) ·
[Native comparison](../../../.temp/owner-bounds-01a26c5e/isolation/intakeB/summary.txt)

## Subject generation enumeration

During the physical index pass, the Subject publisher uses each composite bucket's ID, physical
target, document ID and stored partition to identify the original home. It then verifies the
current writer's actions against the target. Only the two source fields used to locate a Subject
are requested in this scan. The Discovery publisher needs the full document for its own validator.

A single client compared full and projected rows on the same frozen OpenSearch PIT, alternating
the first arm on successive pages. All 7,271 Subject locators, versions, bucket multiplicities and
147 page boundaries agreed, including the final empty page. Uncompressed response bytes fell
from 5,936,916 to 2,604,927. Aggregate request and decode time was 1,031 and 1,024 ms respectively,
with page p95 of 14.29 and 15.57 ms. These times cover enumeration alone.

On a separate deliberately wide 50-row page the original 5,017,950-byte response exceeded the
standard 4 MiB transport limit. The projected 16,700-byte response returned all 50 locators.
A native publication test with 48 wide Subject rows also reached the current home check and
withheld publication when that source was unavailable. The previous implementation stopped at
the transport limit before reaching the source.

### Close ordinary Book copies under the current index allocation

For an ordinary Discovery home, the versioned, refresh-visible write is followed by the
closing physical UUID and incarnation observation under the same generation and home
locks. Settle all new Book positions in that write together after this observation. A
changed physical identity or missing matching copy leaves the batch pending. A newer
pending Book copy cannot cover an original write until the newer copy is settled.
[Ordinary Discovery projection](../../../services/kernel/src/search/account-discovery.ts) ·
[Physical and grouped settlement control](../../../services/kernel/test/search/discovery-projection-custody.test.ts)

For an ordinary batch consisting of newly created Books on a single serving copy, the
writer can release its PostgreSQL connection, advisory locks and relay slot while waiting
for a shared refresh. The indexer nominates Books only from validated same-home creation
events. The current source still determines the written version and document. After the
refresh, the writer reacquires original home and generation custody and checks the full
source, external version, UUID and serving copy. Settlement requires every original
attempt to remain current. Other batches use the refresh-visible write path.

An admitted set of up to four homes sends the writes already prepared on the first ready turn. A home still
preparing proceeds through its ordinary custody when ready. This removes the old preparation wait of up to
100 ms before the already-prepared siblings get their disposition. The existing pacing of physical refresh
remains. In eleven portable trials per arm with two ready writes and one withheld peer, median prepared
disposition went from 100.19 to 0.02 ms with the same two-item bulk and late singleton. Three immediately ready
writes stayed one bulk. When the third became ready 10 ms later, the new policy sent two requests and released
the first two about 10 ms earlier. This comparison prices scheduling rather than end-to-end publication.
The approved native check passed the affected 89 cases across bulk visibility, refresh cohorts, dispatch,
Book visibility and projection custody.

A matched mounted pair with signed Books and a private PostgreSQL and OpenSearch deployment sent the same
four bulk widths, 3, 2, 1 and 1. A malformed reply held all checkpoints. In the partial-refusal phase the
two independently visible Books settled and the refused original stayed pending. Its singleton replay left
all three Books visible in both indexes and the original durable Create replay matched. With the third
writer withheld, the first bulk began at 166.35/58.35 ms from phase start and Discovery grant demand was
542.14/202.53 grant-ms on the reference/candidate runs. In the ambiguous-reply phase grant demand instead
rose from 362.91 to 389.42 grant-ms. The reference ran first on the same engine with independent homes;
this comparison does not qualify sustained mixed throughput.
[Ready dispatch](../../../services/kernel/src/search/discovery-book-dispatch.ts) ·
[Held sibling regression](../../../services/kernel/test/search/discovery-book-dispatch.test.ts)

A ready peer can return its ordinary relay grant while waiting for its own result from the
shared physical bulk. The first ready home still owns the dispatch grant. The group keeps
the PostgreSQL session and all home locks, and a parked peer reacquires its ordinary grant
before interpreting the reply or attempting settlement. The existing bounded refresh wait
retains its separate admission. An ambiguous or failed effect leaves its original
checkpoint pending for replay.

The native check held the one group reply with two original homes active. An independent
consumer advanced through the returned grant while both original checkpoints stayed put.
The acknowledged home then advanced and the refused peer stayed pending. Native projection
custody and dispatch controls ran in the same preparation.
A separate two-home Book check killed the indexer process after OpenSearch applied the
group and before it returned the reply to Discovery. Both original copies and checkpoints
stayed pending until replacement replay settled each original without changing the physical
documents or Create identities.
[Peer grant receipt](neon-qualification.md#return-a-peer-grant-during-grouped-discovery-bulk) ·
[Process interruption receipt](neon-qualification.md#recover-grouped-discovery-writes-after-process-loss)
[Visibility control](../../../services/kernel/test/search/discovery-projection-custody.test.ts) ·
[Relay admission control](../../../services/kernel/test/relays-order.test.ts)

The restored four-listener comparison found 26.156 sampled HTTP backend-seconds in `WALWrite` with
the worker stopped, against 61.554 HTTP and 103.140 worker backend-seconds with ordinary publication.
These are overlapping samples across connections. They establish a shared write-pressure signal and
leave intent, settlement, checkpoint and other worker transactions unattributed. Identify the write
phases on the pending Book cohort before changing concurrency or regrouping transactions. Compare
fewer native commits across already-ready inputs against distributing the same commits over time. Require
a lower foreground cost alongside faster coverage of both original checkpoints. Keep durable intent,
each versioned engine receipt, and independent restart recovery.
[Matched observations](../../../.temp/neon-performance-audit/side-effects-wave-15/book-create-matched-comparison.json) ·
[Offer and settlement comparison](transactions-and-web.md#create-long-shared-exclusive-sections)

An ordinary-arm attribution repeat on C captured 98.635 worker backend-seconds of `WALWrite`. The
identified Subject enrollment, dispatch, and receipt/settlement commits accounted for 2.200 seconds.
Checkpoint statements accounted for 6.200 seconds. Unclassified statements and commits accounted for
86.036 seconds. The window produced 1,529 timely durable replies, with 1,277 Subject and 1,160 Discovery
positions still pending after the observation. This repeat used a fresh author roster and prices sampled
waits in that cohort. A wider Subject commit batch needs evidence that the identified phases generate
a substantial share of the WAL. Localize the unidentified writes before testing a physical change.

The complete wait stream returned. Native WAL crossed 285,201,784 bytes and exceeded the initial capture
limit. Read the durable interval in chunks aligned to native record starts, suppress block contents, and
correlate sampled backend transaction IDs with relation groups. A small native fixture matched block
record bytes across 43 chunks and one unbroken read for both its partitioned writer and Discovery copy.
[Phase and wait counts](../../../.temp/neon-performance-audit/side-effects-wave-16/ordinary-wal-waits.json) ·
[Native attribution run](../../../.temp/neon-performance-audit/side-effects-wave-16/ordinary-wal-profile-c.log) ·
[Chunk control](../../../.temp/neon-performance-audit/side-effects-wave-16/wal-chunk-primitive-check.log) ·
[PostgreSQL WAL inspection](https://www.postgresql.org/docs/19/pgwalinspect.html)

The expanded trace matched 280 of 287 sampled worker commit waits. Its largest identified commit
group submitted 695 canonical-generation announcements through the Semantic source worker and
accounted for 7.546 sampled backend-seconds in `WALWrite` and 1.800 in `WalSync`. Those native
commands write a home announcement marker and outbox event. The generic fence SQL includes a
conditional receipt statement and this caller supplies no receipt. Unclassified worker queries and
commits still account for 58.961 of 99.210 sampled worker backend-seconds in `WALWrite`.

The existing Rating reader requires full home coverage of the current Semantic generation, including
an empty ranked continuation. A fresh Book invalidates that coverage under the current contract.
Putting the service-owned notification in the authored Create envelope would attach the author's
History and erasure obligations to it and change the expected shape of the Book rank proof. A
replacement needs an exact Rating-owned coverage certificate or a native system command that serves
both Source announcement and receiving work while preserving independent recovery. Measure the
receiver and its backlog before moving work to the foreground transaction.

The profiling interval's oldest segment was recycled before the chunk read. The diagnostic now holds
a temporary physical slot for the interval on the disposable check database. In the small native
control, the slot retained the original block references across six switches and a checkpoint with
a 32 MiB WAL target, then disappeared on connection close.
[Expanded sampled trace](../../../.temp/neon-performance-audit/side-effects-wave-16/ordinary-wal-chunked-waits.json) ·
[Native retention control](../../../.temp/neon-performance-audit/side-effects-wave-16/wal-slot-primitive-check.log) ·
[Rating coverage contract](../../../services/kernel/src/rating/cost-realm-order.md#scored-canonical-call-and-update-protocol)

The retained C run joined sampled PostgreSQL transaction IDs to their WAL block references. Of 96.842
sampled worker backend-seconds in `WALWrite`, 34.618 belonged to transactions that modified DBOS
workflow tables and 28.810 to transactions that modified the consumer checkpoint. Those two sets were
disjoint in the capture. They identify the waiting transactions. The aggregate WAL interval also contains
75,355,532 bytes of relation-tagged records for Semantic erasure locators and immutable Source records.
Keep that writer inventory recoverable. Test worker delivery and checkpoint changes against the same
durable originals, physical documents, and pending ages in both indexes.
[Retained native run](../../../.temp/neon-performance-audit/side-effects-wave-16/ordinary-wal-retained-c.log) ·
[Transaction and relation attribution](../../../.temp/neon-performance-audit/side-effects-wave-16/ordinary-wal-retained-attribution.json)

Canonical scan and identity bootstrap wakes enqueue only the original event coordinates. Both read work
from their native pending state, and the canonical continuation carries its full page request. The same
effect IDs, queue ordering and consumer receipts remain required. The C check replayed a Book wake after
a failed inventory read, verified the smaller durable DBOS input through the effects relay, and checked the
completed original receipt. All 14 canonical-generation and generic effects cases passed. Measure future
wake coalescing by actual durable workflow admissions per original and oldest pending native work.
[Canonical generation delivery](../../../services/kernel/src/semantic/canonical-generation-delivery.ts) ·
[Native effects check](../../../.temp/neon-performance-audit/side-effects-wave-16/coordinate-wakes-corrected-checks-c.log)

### Shared transport and distinct search corpora

On private OpenSearch 3.10.1, two indexes used the shipped Subject analyzer and mapping plus a keyword lane
filter. Two fixed Books tied at 0.3151 and the ID tie-break placed the first Book ahead. After adding eight
non-Subject documents containing just the first Book's matching term to the other index, the lane filter still
returned exactly the same two Books, but their order reversed at scores 0.9057 and 0.0666. A shared physical
corpus with a type filter therefore fails exact existing Subject ranking. Continue sharing Source and transport
where their proofs agree. Reopen physical sharing when a qualified scoring representation retains the expected
corpus statistics and exact rank alongside the separate publication receipts.
