# Cost of reading, publishing and voting

[Shared Subjects](shared-subject-journeys.md) · [Feed guarantees](../../feeds.md) · [Acceptance](../../areas/performance.md#acceptance)

A Character can anchor separate discussions in several Realms. A reader needs the right reply, current access
and a reliable return position. A voter needs their own choice immediately after acknowledgement.
Other readers can see an older, explicitly dated total while the count worker catches up. No delivery
deadline for a live chat stream enters these measurements.

## Screen the candidate before another load test

The original signed-in discussion page cost 1,421 pool submissions. The matched A page now costs
1,169 including all 84 buyer lookups. A signed-in Character list of twenty discussions cost another 1,339.
**The measured changes cannot support a 100× capacity claim.** Keeping the 84 lookups alone
would exceed the 14.21 allowed by a 100× reduction from 1,421.
A statement reduction is only one part of service demand.

These are synthetic native diagnostics with real Kernel handlers, Auth and durable PostgreSQL.
Each timing includes reading and decoding the response. Process CPU deltas include concurrent runtime
tasks and exclude PostgreSQL and separate workers. The client is in process. Pool observations include
transaction controls and run separately from timings. Body sizes are UTF-8 bytes. Times in tables are
milliseconds. Quantiles use nearest rank. Managed hosts B and C were shared. Their elapsed and CPU
costs are inputs for sensitivity analysis, with no qualification of host A.

| Response                                        | Timed requests | Mean process CPU | Mean elapsed | Statements | Body bytes | p50 / p95 / p99             |
| ----------------------------------------------- | -------------: | ---------------: | -----------: | ---------: | ---------: | --------------------------- |
| Following, 20 quiet boards                      |          24/24 |           35.483 |       55.159 |        104 |     15,747 | 46.063 / 88.220 / 130.785   |
| Following, one busy board                       |          24/24 |           47.422 |       46.969 |        104 |     15,744 | 41.610 / 64.482 / 110.163   |
| Guest, opening and 20 replies                   |          24/24 |           64.144 |      131.573 |        348 |    133,121 | 127.111 / 151.785 / 153.916 |
| Member, opening and 20 replies                  |          12/12 |          207.772 |      523.037 |      1,421 |    125,853 | 523.682 / 550.873 / 550.873 |
| Member, selected nested reply with known cursor |          12/12 |           91.924 |      255.731 |        637 |     15,119 | 249.972 / 271.411 / 271.411 |
| Character, member viewing 20 discussions        |          24/24 |          231.209 |      367.480 |      1,339 |    171,247 | 368.021 / 425.712 / 462.668 |

The first five rows come from C `418e0c465cf13`, run `mxjn1wfh-507b91cd`. The last comes
from B `7d021d93b71a2`, run `mxjokel7-26c5caef`. Both used test-only comparison overlays.
The latter run failed two separate diagnostic setups, accounted for below.

### Conditional operating envelope

Use the [feasible design](feasible-design.md) example of 12 CPU cores and 32 normal permits. Let
`r_i` denote completed operations/s of each shape, `c_i` mean CPU-ms per operation and `a_i`
actual mean permit-ms. For 20% headroom require `sum(r_i × c_i) + other_cpu ≤ 9,600` and
`sum(r_i × a_i) + other_permits ≤ 25,600`. Count database, command, retry, relay and failed work.
Replace the budgets with the actual available quota on each host. No permit holds were measured here.

- One signed-in example combines one quiet Following, one member page and one selected return.
  It costs 335.179 process CPU-ms, 833.926 elapsed-ms, 2,162 statements and 156,719 bytes. A fresh
  deep link adds 125 statements to locate the reply. Reading the off-page parent is a separate call.
  At twelve triples/s, unchanged costs give 4.02 CPU cores of process work, 25,944 statements/s,
  1.88 MB/s of bodies and 10.01 requests in flight on average. This excludes think time and retries.
- At that CPU cost the example allows at most 28.64 triples/s before other work. Reserving the
  example Book mix's 7.70 cores leaves 1.90, or 5.67 triples/s before the rest. Holding a permit
  throughout every measured request would allow 30.70 triples/s alone or 5.82 beside the example
  Book allocation of 20.75 permits. Elapsed time only supports this hypothetical hold model.
- Adding one independent guest page gives an equal-weight four-operation sensitivity, 399.323 CPU-ms,
  965.499 elapsed-ms, 2,510 statements and 289,840 bytes. At 1,000, 5,000 and 20,000 such page
  responses/s, even the entire example CPU budget allows just 9.60, 1.92 and 0.48 CPU-ms per response.
  The current mean of 99.831 would need **10.40×, 52.00× and 207.98×** reductions respectively.
  At 5,000/s the same shapes would also ask for 3.14 million pool statements/s and 362 MB/s
  of response bodies. This illustrative mix has no standing as the Book acceptance workload.

Each buyer check costs a separate transaction. [The current decision](#f2--reopening-twenty-visible-replies)
keeps all 84 observations. Price a whole-page disclosure design only when it can preserve every
intervening entitlement change, withdrawal, author and off-page ancestry decision. Measure CPU
and allocation cost per stage before assuming that removing calls removes proportional work.

### Allocation and database traffic

The [three-page growth check](../../../services/kernel/test/content/conversation-card-growth.test.ts)
reads Home, Following and a Character's discussions, with a page limit of 20 and seven Following
slots on personal Home. B `4a8667b26746f`, `mxjoeb7e-5f517b2f`, passed all three files.
Cold use cost 1,727 statements, 26,440 examined rows, 21,748 blocks and 1,480,744 outbound plus
539,190 inbound pool bytes. Six further fixed-population visits were charged before growth.
All 162 selected grants had started at database time.

All 18 points at 256, 1,024 and 4,096 entries along six independent axes passed. The axes were
unrelated content, selected history, account authority, repair backlog, other follows and watch
history. Each point retained 1,356 application statements, 362 controls, 0–6 catalogue probes,
4,212 examined rows, 30,863–30,866 shared blocks and 211,677 combined HTTP request and response
bytes. The two pool directions together cost 1,842,655–1,851,797 bytes per point.

A separate JSON meter on the same inputs counted 6,502–6,505 serializations of 7,153,692–7,154,000
bytes and 396–400 parses of 260,913–266,875 bytes. Serialized volume was **33.8×** the HTTP volume.
At 100 triples/s this shape would process up to 715.4 MB/s serialized, 26.7 MB/s parsed and
185.2 MB/s of pool traffic for 21.2 MB/s of HTTP traffic. These are decimal byte flows.
An additional live copy of that serialized traffic lasting 10 ms would average about 7.15 MB.
Actual object allocations, simultaneous live copies, GC, retained heap and database I/O need separate
measurement. The entire native command, including setup, used 379.119 CPU seconds in 376.452 s
and peaked at 6,267 MiB.

## F1 and F2 measured changes

- [Following](../../../services/kernel/test/content/feed-realm.test.ts) groups the same viewer's
  exact Realm IDs at each observation. On C the 24 quiet-board pairs fell from 22 to four support
  queries and 194 to 104 total statements. The control p50/p95/p99 was 54.580/169.531/183.949 ms.
  The candidate won 18 of 24 pairs. The busy-board control already used 104 statements. It measured
  41.667/67.196/76.903 ms with 36.685 mean process CPU-ms. Its candidate won only 12 pairs and
  increased both mean CPU and p99. There is no demonstrated busy-board win.
- C `cfc92a5932bac`, `mxjke679-f8e77285`, returned 24/24 first pages and 24/24 continuations
  in 36.288/39.401/50.017 and 27.909/31.771/32.579 ms. A late withdrawal in the subsequent B
  control rewound the original interval. Retry returned 19 items and the next cursor still reached
  the same older item. Both count and private slot faults withheld Following at its incoming cursor.
- [Discussion reads](../../../services/kernel/test/content/discussion-vote-journey.test.ts) keep
  the same opening, exact reply, revision and ancestor checks. C `77dbd1a33c669` with the earlier
  point reader, `mxjkf4zv-0cfa1dbf`, and `d1abb8c416e34`, `mxjl5jl7-98dcc585`, returned 12/12
  member pages per arm. The complete member interval fell from 4,583 to 1,421 statements and
  1,696.759/1,925.154/1,925.154 to 491.810/552.762/552.762 ms. All 84 buyer checks remained.
  A later within-run guest comparison on C removed repeated guest preparation, 592 to 348
  statements. The old p50/p95/p99 was 256.120/276.589/286.276 ms. All 24 pairs improved.
- The Character list reads the viewer's exact watch keys twice over the selected interval. In
  the B comparison above this reduced personal queries from 40 to two, and all statements from
  3,344 to 1,339. The previous mean CPU was 594.134 ms and elapsed p50/p95/p99 was
  1,326.866/1,495.860/1,502.655 ms. All 24 pairs improved, with a median paired ratio of 3.583.
  Full responses matched after comparing presence of the opaque continuation. A separate clean
  check passed 13 adverse steps, including two viewers, a guest, unwatch during disclosure,
  faults in each personal read, changed reply ordering, independent unfollow and withdrawal.
  A stale withdrawal returned no card or cursor. Retry read the new order without the withdrawn item.
- B `dccbf0bd48cb4`, `mxjp3cxy-05b9460e`, compared prepared generic and custom plans.
  The earlier generic array query discarded 4,096 unrelated watches and hit 91 blocks for a
  dense viewer. Both new plans made 20 unique-key probes, discarded zero rows and hit 41 blocks.
  A sparse viewer paid 42 blocks instead of four. Its paired plan executions rose from
  0.010/0.007 to 0.041/0.040 ms. The selection stays independent of other viewers watching a
  popular thread. The original row and block growth allowances still apply.

### Publication, visibility and deferred work

C `9e0c48c70ba37`, `mxjmlb8l-91108ad5`, returned the expected status on 211/211 main requests
and 36/36 repeated reads. Visibility starts at acknowledgement and includes the next eligible GET.
One sample gives a single observation. Every timed ordinary reply had a corresponding confirmation.

| Action            |   n | Durable ACK p50 / p95 / p99   | ACK to eligible reader p50 / p95 / p99 |
| ----------------- | --: | ----------------------------- | -------------------------------------- |
| Open discussion   |   1 | 156.281                       | 52.790                                 |
| Ordinary reply    |  20 | 111.835 / 202.223 / 1,532.771 | 52.359 / 75.547 / 302.353              |
| Nested reply      |   1 | 116.526                       | 110.339                                |
| Edit nested reply |   1 | 492.782                       | 111.937                                |
| Board opening     |   1 | 159.621                       | 47.683                                 |

Original keys replayed the opening, nested reply and edit. The author read the edited revision too.
The board returned the acknowledged opening and revision. Replaying the command took 71.480 ms
and a guest refresh took 16.164 ms. Eventual Following delivery and notices have separate clocks.

For ordinary published [commands](../../../services/kernel/src/content/commands.ts), let `t`, `p`
and `e` be new discussions, new replies and edits of already published replies per second.
The domain rows include `t` threads, `t+p` posts, `t+p+e` immutable revisions and `e` head updates.
Each fresh command needs its receipt. Creation and first publication emit two events together,
so these paths emit `2(t+p)+e` base events/s before any extra discovery effects. With just one
new reply/s this generates 86,400 posts, revisions and original receipts each per day and 172,800
base events. Each revision carries the canonical body, 32-byte digest, search text and metadata.
At 2,048 body bytes per revision, bodies and digests alone total 179.7 MB/day. This is logical
generation before retention, compression, grants, index maintenance, WAL and retries.
The 20 ordinary reply ACKs averaged 191.418 ms, followed by 69.016 ms to readback. At ten
reply-and-confirm pairs/s and the same mean times, budget 2.60 concurrent requests on average.
A provisional allocation of one CPU core for those pairs would require less than 100 CPU-ms
per pair including background work. The elapsed measurements alone cannot validate that cost.

The [feed worker](../../../services/kernel/src/content/feed-work.ts) stores one inventory entry
and enqueues work per admitted activity target. Budget each applicable Realm, Subject and category
reason separately. For `f_i` pushed recipient edges per target, delivery can attempt `sum(f_i)`
viewer applications in batches of at most 128. A single pushed target with 1,024 recipients needs
at least eight recipient pages and 1,024 applications. Pull-only or withheld targets need their
own accounting. Watch and reply notices are separate. Stable ranges of `w` eligible thread-watch
keys and `b` board-watch keys take `floor(w/100)+1` and `floor(b/20)+1` page reads respectively
when drained to exhaustion, including an empty final read on exact multiples. Current disclosure
can still suppress each delivery. A reply can target a parent or opening author and suppresses self.

B `b91ee4896c0c2`, `mxjpsx2u-91e89612`, measured 1,046.036, 1,020.940 and 1,015.739 ms to durable
confirmation of one opening-author notice, one parent-author notice and zero self notices.
All nine disallowed deliveries and all nine replays after recovery produced zero notices.
One separately measured watcher received one notice by 68.046 ms in B `mxjokel7-26c5caef`.
The former ran the registered workflow with polling. The latter invoked the effect directly.
Both start from an already committed dispatch and exclude waiting for dispatch. There is no
isolated CPU or WAL sample for a publication or notice in these receipts.

## R1 independent votes

A signed-in reader of a new reply can have a confirmed null choice while the public count is
unavailable. The reading page preserves an authorized body across a reaction fault. A failed
private read withholds the choice, and missing aggregate rows never become invented zeroes.
Guests have no private field. A direct Post read can still fail with 503. Following retains its
whole-lane retry. A held read did not block the independent parent read. A forbidden like returned 403. These behaviors keep votes, ratings, follows and watches separate.

C `mxjmlb8l-91108ad5` ran two voters through upvote, switch and clear together and on separate
posts. Both private confirmation and eventual public confirmation start at ACK. The latter includes
deliberate lag, retry checks and a resumed consumer. A public target shared by both voters uses
its first ACK. Browser feedback is an independent [Web observation](shared-subject-journeys.md).

| Operation                                | Observed / planned | p50 / p95 / p99 ms          |
| ---------------------------------------- | -----------------: | --------------------------- |
| Set, switch, clear ACK                   |              12/12 | 39.856 / 73.224 / 73.224    |
| Same-key retry after losing the response |              12/12 | 25.054 / 66.019 / 66.019    |
| Confirmed private choice                 |              12/12 | 108.937 / 127.491 / 127.491 |
| Confirmed public total                   |                9/9 | 625.095 / 829.286 / 829.286 |
| Hot backlog ACK, one post                |              32/32 | 34.953 / 69.145 / 4,004.630 |
| Spread backlog ACK, four posts           |              32/32 | 32.172 / 44.935 / 54.515    |

The 4,004.630 ms HTTP 200 is late. This receipt alone cannot attribute it to contention. Exact
retry preserved the original receipt, slot and event, even after later writes. Public convergence
survived stale replay. A queued clear survived a worker restart taking 19,223.184 ms, followed by
21.514 ms to finish the effect.

### Cost of one real change

The [actor command](../../../services/kernel/src/content/reactions.ts) reauthorizes before replay.
A fresh same-state command retains its own receipt and emits no event. An actual change mutates
one actor-home slot, records the receipt and emits one event. With `K` targets, `P` contributing
source partitions and two enabled kinds, the normal count projection needs at most `2KP`
partition counts and `2K` totals. The actor stores active pairs. The target retains a contribution
per touched actor-target pair, including cleared tombstones to fence older events.

After cutover, [one ordinary Post or Thread effect](../../../services/kernel/src/content/reaction-projection.ts)
reads the baseline, begins a transaction, checks the target partition, conditionally updates the
contribution, updates both aggregate layers and commits. The measured version sent each
kind to each layer independently. With `d` touched kinds, that was `5+2d` direct statements and
`1+2d` target row mutations on success. A fresh set or
clear has `d=1`, a switch has `d=2`. The stale-event fence can stop before counter changes.
This excludes checkpointing, transport, framework bookkeeping, retries and Subject-only work.

For 32 changes by two actors starting empty, let `H` be the number of distinct pairs. With every
event applied in order, `H` are fresh sets and the rest switches. This yields `288−2H` statements
and `160−2H` target mutations. The relay may instead see a later event first. The table shows the
in-order model alongside finite drains measured once per shape per run, after the consumer resumed.

| Targets |   H | Direct SQL | Target mutations | C mxjmlb8l drain ms | C mxjn1wfh drain ms | Implied changes/s |
| ------: | --: | ---------: | ---------------: | ------------------: | ------------------: | ----------------- |
|       1 |   2 |        284 |              156 |           1,791.058 |           2,682.104 | 11.93–17.87       |
|       4 |   8 |        272 |              144 |           1,772.741 |           2,189.948 | 14.61–18.05       |

A hot aggregate key with rate `r` changes/s and mean serialized hold `h` ms requires
`r × h < 1,000`. At 1,000 switches/s a single hot key has under 1 ms, four equally loaded
targets under 4 ms each. No lock duration was measured. At steady processing rate `μ` above
incoming rate `λ`, a backlog of 32 requires about `32/(μ−λ)` seconds. If the slower observed
drain rates persisted while ten new changes/s arrived, recovery would take 16.57 s hot or
6.94 s spread. At or above service rate the queue cannot recover. These finite bursts give
no sustainable arrival rate or measured CPU cost for each vote. For example, 1,000 switches/s
in order previously implied 9,000 direct projection statements/s and 5,000 target row mutations/s in addition
to the 1,000 private commands. One allocated core would allow 1 CPU-ms per change across both
sides, less than 0.112 CPU-ms per projection statement even with zero foreground cost.

### Ordered changes to two counter layers

The [combined projection](../../../services/kernel/src/content/reaction-count-upsert.sql) sends
the actual accepted changes in one statement, ordered by kind at each layer. A missing source
partition starts at zero on removal. The total follows the difference between the returned new
and old partition counts, so clearing that slot cannot remove a different partition's vote.
A stale actor observation still stops before the counters. A late change from another actor
still applies, keeping the newer watermark. Only the enclosing transaction commits the changes.

This predicts six direct statements per nonempty effect, 192 for either 32-change burst
(92 and 80 fewer respectively), or 6,000/s for 1,000 in-order switches/s. The 156 and 144
mutations, target locks, private command and ordinary personal read stay in the price.
None of the elapsed results above include this change. Even eliminating the entire private
command time on the preferred M1 pair leaves 17 of 168 journeys over 250 ms. Measure personal
state, eligible public confirmation, queue age, lock holds and recovery independently. Reject
any stale or double count, change in replay or enabled kinds, added deadlock, or a slower
drain at equal delivery. The added [overlap, lost partition and rollback cases](../../../services/kernel/test/content/reaction-totals.test.ts)
have not been run.

### Same readers under vote traffic

C `mxjn1wfh-507b91cd` ran 18 closed-loop waves per condition, repeating a full twenty-item feed
and the same member discussion. The voting waves added one accepted change on that thread or
one of six other threads. All 144 requests reached their expected status. With 18 observations
per cell, p95 and p99 both select the maximum.

| Condition | Following p50 / max ms | Member page p50 / max ms | Vote ACK p50 / max ms |
| --------- | ---------------------- | ------------------------ | --------------------- |
| Idle      | 44.94 / 70.65          | 538.03 / 637.63          | No vote               |
| Hot       | 45.21 / 55.18          | 537.00 / 603.05          | 33.60 / 813.89        |
| Spread    | 46.04 / 62.39          | 538.34 / 601.37          | 33.35 / 633.50        |

The largest reader median shift here was +1.10 ms on Following. B `mxjms7ex-c53745b4` also
returned 144/144 expected outcomes, with Following medians of 61.44, 71.21 and 70.77 ms.
Equal counts in a closed loop cannot establish isolation under equal sustained arrival rates.

### F2 · Reopening twenty visible replies

B's member medians for idle, hot and spread were 719.79, 703.76 and 730.25 ms.
The maxima, also p95 and p99, were 967.82, 921.03 and 855.51 ms. All 108 correct
member pages on the two hosts exceeded 250 ms. This is a diagnostic reference.
Each carried 126,428 bytes. The wait is already present without concurrent voting.

In [the published page](../../../services/kernel/src/content/reads.ts), the initial
and final page visits each reopen the selected Post chains twice. Every pass retains its
own buyer proofs, ordinary ancestor decisions and current metadata. A signed-in check can
take the exact reopened Post row from its own repeatable-read transaction after the complete
path matches. It still verifies the ordinary domain formula and ACL. The input row object,
evidence, actor, time and live client must match, including the client's
[deadline wrapper](../../../services/kernel/src/access/deadline.ts).
The binding is removed on completion or exception. An unmatched call uses its scalar point.
The capability cannot be reused for a second observation, a new database snapshot or metered work.

For all visible chains, four passes of `N` targets with `A` distinct separately authorized
ancestors can avoid `4 × (N + A)` scalar metadata reads. The isolated 21-target case
would save 84 of 1,421 statements (5.91%). This shape has no separately checked parent.
The pressure fixture names the opening as parent and would avoid 88, preserving all
84 buyer probes. Each omitted point would have to save 3.27 ms net to close the C idle
median gap by itself. Charge a bounded row map per pass and one additional weak lookup per
deadline wrapper. [Post decisions](../../../services/kernel/test/content/post-page-batch.test.ts)
and [wrapper lifetime](../../../services/kernel/test/access/access-deadlines.test.ts)
have regression cases. The paired experiment below measures these changes together.

The [buyer lookup](../../../services/kernel/src/commerce/content-post-buyer-fact.sql) takes its
partition, eligible account and up to two active entitlements in the first statement of the
same repeatable-read snapshot. The reader distinguishes an unavailable account from no
purchase. Each Post keeps its own deadline, authority clock and transaction. A refund
between two checks must affect the later check. Combining the entire pass into one
transaction would move that observation and could miss the refund. Likewise a fresh pair
of equal membership lists cannot rule out an intervening group denial.

The original 84 checks required six pool commands each (504). With four per check the model
charges 336, saving 168 on the isolated page. Together with the metadata change this predicts
1,169 commands, a 17.7% reduction. It assumes identical branches and no extra catalogue work.
The [purchase and refund case](../../../services/kernel/test/commerce/post-benefit.test.ts)
also distinguishes the future-account and no-purchase rows. Reject an unbounded seek,
changed decision or deadline, and price
any additional pool traffic against the saved commands before claiming a benefit.

For the next price, the [buyer reader](../../../services/kernel/src/commerce/content-post-buyer-fact.ts)
can send the two static setup commands in the same driver submission on an idle backend.
Require both replies and the correct transaction status. The parameterized data read,
COMMIT, release and final deadline check remain separate. Each new Post still sees a
fresh buyer-home snapshot and intervening withdrawals. Metered work admits the commands
separately. With 84 eligible visits the unmetered projection falls by another 84 driver
submissions, from 1,169 to 1,085. This saves zero server statements.

### R1 · Cost of confirming a choice

In the [M1 pair](shared-subject-journeys.md#equal-rate-interference-around-a-shared-subject)
at `54f427599a6ee`, 52 of 168 vote journeys missed 250 ms. Average personal readback was
166.02 ms out of 246.88 ms total. The post page is also a regular visit. A saved choice
does not make that page eligible to skip the latest discussion, access or withdrawal checks.

The [Content reader](../../../services/kernel/src/content/reads.ts) can reuse the opening
of a published discussion when an authenticated first page selects exactly that one Post
and reaches the end. It independently prepares the ordinary root and the selected buyer
checks before and after personal state and counts. The retained source, original deadline
and final page barrier still apply. A missing root conceals the whole page. A buyer
decision cannot replace ordinary access. Charged, withheld, paged, draft, author-admission
and multi-entry paths retain their existing proof.

For an eligible Realm opening this reduces the combined chain reads from six to four,
body selections from four to three, and matching Realm observations from six to four.
Keep both buyer checks. Excluding both shared-release phases gives a conservative
144 eligible readbacks, including 40 late votes, with 23,071.34 ms of observed readback.
Subtracting 25% of just those readbacks from each original and holding the rest fixed
leaves 32 late votes and p95 of 418.5 ms. The longest tail is unchanged. This sensitivity
does not predict a 25% saving or account for changed queue interactions.

[Regression cases](../../../services/kernel/test/content/post-page-batch.test.ts) cover a
private choice, a different account, guest isolation, both buyer failures, a changed or
cleared vote and withdrawal while reading totals. Reject a
mismatch at either observation, missed withdrawal, changed cursor, extra work on an
ordinary reply page or no saving on matched whole visits.

### The same discussion under both implementations

On A `mxjxmzdy-3b97fc1c`, the [matched fixture](shared-subject-journeys.md#first-and-second-release-on-a)
kept one database, Auth, discussion and nested reply for F2. Each round alternated the
first arm. It compared the complete disclosed selection and continuation presence while
retaining each newly encrypted cursor. Guest responses omitted private choices.
One separate [trace per shape and arm](models/combined_pages.csv) charged controls.
All ten traces and all 72 timed visits returned the expected result. No failures,
missing visits or unfinished calls. For twelve timings p95 and p99 both select the maximum.

| Shape | Calls before / after | p50 / max before ms | p50 / max after ms | Process CPU p50 before / after ms | Over 250 ms before / after |
| --- | ---: | --- | --- | --- | --- |
| Member, 21 items | 1,421 / 1,169 | 853 / 1,078 | 650 / 934 | 404 / 291 | 12 / 12 |
| Guest, 21 items | 348 / 348 | 216 / 327 | 213 / 298 | 110 / 102 | 4 / 3 |
| Located nested return | 637 / 629 | 444 / 544 | 428 / 559 | 193 / 173 | 12 / 12 |

The member page retained 84 buyer probes, four opening reads and eight exact body
reads. Elapsed time decreased in 11/12 pairs, including 5/6 when the candidate ran
second and 6/6 when it ran first. Mean elapsed and process CPU differences were
−193 and −101 ms at equal bytes. Guest and return improved in 7/12 pairs each.
The point and location traces went from 247 to 236 and 125 to 121. No separate
timing claim for either point follows. These comparisons exclude browser render time.

The 84 further setup submissions have a separate price. At the prior ratio of
median differences, `84 × (852.587 − 649.901) / 252 = 67.56 ms`. The ratio mixes
changes to the work itself with fewer round trips. The actual benefit could be zero.
For independent top-level Post preparations on an idle pool, let f be the fraction of
the visit divisible across three workers at equal cost. A 500 ms goal needs
`649.901 × (1 − f + f/3) ≤ 500`, or at least 34.6%. Reaching 250 ms needs 92.3%.
Keep each buyer, membership inverse, release, authority and final Post check distinct.
Charge simultaneous checkouts, delayed peers and all time up to settling a failed group.

#### What happens to the other readers?

A `mxk0bmoj-2e564720` held the DB, thread, identities and Auth fixed and used all six orders
of `59db2b7c6db50`, buyer setup `be7deb9372fac`, and setup with a pool-wide allowance for
extra workers `a31fd6fc6aeca`. All 15 separate traces, 108 serial and 90 simultaneous visits
matched, with no missing calls or outstanding checkouts. The [serial traces](models/thread_visits.csv)
kept the same 127,657 bytes, four opening reads, eight exact body reads and all 84 member buyer
observations. The member went from 1,169 to 1,085 submissions in both alternatives.
Here p50/p95/p99 are in ms. With 6 or 12 samples p95 and p99 are both the maximum.

| Visit | Per arm | Original | Setup | Setup and workers | Late above 250 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Member, alone | 12 | 504/682/682 | 537/632/632 | 457/565/565 | 12 / 12 / 12 |
| Guest, alone | 12 | 161/192/192 | 162/217/217 | 165/199/199 | 0 / 0 / 0 |
| Return to reply | 12 | 337/425/425 | 325/411/411 | 331/434/434 | 12 / 12 / 12 |
| Four members and a guest, member | 24 | 661/733/735 | 606/661/670 | 615/648/650 | 24 / 24 / 24 |
| Same release, guest | 6 | 213/260/260 | 198/218/218 | 217/290/290 | 1 / 0 / 1 |

The setup change alone won 5/12 solo member pairs and 20/24 [simultaneous](models/thread_simultaneous.csv)
pairs. Extra workers won 9/12 solo pairs against the original, 10/12 against setup. During the six
shared releases they raised [total checked-out session time](models/thread_resources.csv) from
14.97 to 17.44 seconds relative to setup. Peak use rose from five to seven of ten connections,
and the guest lost five of six comparisons against setup. The waiting count sampled at acquisition
reached two. It can include a client queued briefly for an idle connection.

Withdraw the pool-wide allowance. In the [next comparison](../../../services/kernel/src/content/post-preparation.ts),
admit extra work only to a lone signed listing at idle checkouts. A guest or another member
arriving between groups disables additional workers until every overlapping listing finishes.
An already dispatched group must still drain. Predict the same 336 three-item groups for the
twelve isolated visits and near-zero extra groups under contention. Reject displaced work, any
changed authorization, or no sustained solo benefit. The [reducer](models/thread_preparation.py)
charges from the common due time for simultaneous readers. These small samples describe this
offer, without establishing a population tail or the 250 ms target.

### What still costs time for a signed reader?

A `mxk4mz4m-4df9710d` completed the independent F2 fixture, even though Character checks
in that job failed. The four balanced orders covered 20 SQL traces, 144 solo visits and 160
simultaneous visits. All matched the requested bodies. The last arm also sampled the
database deadline with each target's complete membership inverse after its Commerce read.
This saves one checkout per signed buyer without sharing permission evidence.

| Arm | Member SQL | Solo member ms | Four simultaneous members ms | Simultaneous guest ms | Late guests |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 1,169 | 578/680/680 | 671/731/743 | 251/271/271 | 5/8 |
| Combined setup | 1,085 | 562/672/672 | 670/744/782 | 232/245/245 | 0/8 |
| Lone listing | 1,085 | 477/572/572 | 627/799/801 | 206/290/290 | 2/8 |
| Inverse sample | 1,001 | 451/549/549 | 645/859/908 | 248/341/341 | 4/8 |

Values are p50/p95/p99. Every arm missed 250 ms on all 12 solo and 32 simultaneous member
visits and all 12 returns. [Lone preparation](models/lone_visits.csv) won 11/12 solo pairs
against the original and 12/12 against setup. Each parallel arm dispatched 336 groups of
three on isolated member visits. On eight common releases, each used 2,688 groups of **one**,
peaked at five of ten connections and sampled zero waiters. Keep that admission rule.
The [simultaneous](models/lone_simultaneous.csv) results vary even between arms with identical
group sizes. They show no evidence of an improved tail under contention.

Withdraw `4078e97bc106f`. Although the sample saved exactly 2,688 checkouts in the shared
case, [session time](models/lone_resources.csv) grew from 21.28 to 22.48 seconds, and the guest
lost five of eight comparisons to the lone-listing arm. Do not attribute every increase to
the sample on this small offer. It failed to earn a rollout.

In the [instrumented member trace](models/lone_cost.csv) with all four changes, 161 serial
permission decisions cost 207 ms and 52 content chain reads cost 86 ms. At most 34 ms of
the 542 ms covered by SQL belonged to buyer statements, including overlaps. Eliminating every
one would leave at least 508 ms covered by SQL in this trace. Prioritize the permission
and chain owners. Keep access time, separate decisions, disclosure order and immediate
withdrawal. Reconcile with `thread_preparation.py --clock` and [the interval reducer](models/thread_sql_cost.py).
The SQL traces are independently instrumented visits, excluded from the timing quantiles.

### Reusing plans on a long discussion

A `mxk6pqkt-7f00470e` compared the single-listing path with and without
`2632350df9fe9` on the same thread. Reuse only the parameterized statement plan on
the serving connection. Each execution still reads current rows. The ten individually
traced visits kept byte counts and statement counts equal by shape. A 20-reply
member page still ran 1,085 submissions including 84 buyer checks, four opening reads
and eight exact body reads. Four names covered 74 submissions. The point read and
locate controls used no names and stayed at 231 and 119 submissions.

| Visit | Offers per arm | Unnamed p50/p95/p99 ms | Named p50/p95/p99 ms | Faster pairs | Late at 250 ms, unnamed → named |
| --- | ---: | ---: | ---: | ---: | ---: |
| Member alone | 12 | 546/638/638 | 444/546/546 | 12 | 12 → 12 |
| Guest alone | 12 | 210/242/242 | 150/199/199 | 12 | 0 → 0 |
| Return alone | 12 | 423/503/503 | 309/445/445 | 11 | 12 → 10 |
| Member alongside three members and a guest | 32 | 783/917/920 | 691/764/767 | 32 | 32 → 32 |
| Guest alongside four members | 8 | 261/333/333 | 233/296/296 | 6 | 5 → 2 |

All 72 [solo](models/thread_plans_visits.csv) and 80
[simultaneous](models/thread_plans_simultaneous.csv) visits returned correctly. Eight
matched five-reader releases alternated order. Each arm peaked at five of ten sessions,
with 15,200 checkouts and 2,688 singleton groups. Aggregate [session occupancy](models/thread_plans_resources.csv)
fell from 26.39 to 22.94 seconds and process CPU fell from 6.64 to 5.79 seconds.
Keep the named statements. Eight guest observations give a maximum for p95 and p99.
Do not extrapolate this timing to a sustained feed or a browser.

In the [separate traces](models/thread_plans_sql.csv), 52 serial chain reads fell from
80.3 to 37.7 ms while 161 permission statements stayed at 163.4 ms. The family
name comes from a source relation in the statement, even for a direct actor. Even
eliminating those 163.4 ms would leave 269.4 ms covered by SQL in this member trace.
Next measure repeated proof of the same root within a snapshot and permission work
across siblings. Preserve final publication and viewer checks, reject any disclosure
change and charge connection occupancy under contention. Use `--plans` with both
reducers above. The combined job also recorded [failed Character reads](character-journeys.md#which-child-failed).

### Reusing the Thread row in the same snapshot

A `mxk9umqm-ecc9a017` ran all six orders of the named control, current-row reuse,
and reuse plus joint root confirmation from `13048be98cd6c`. All 108 timed
[single visits](models/root_visits.csv) and 90 [simultaneous visits](models/root_simultaneous.csv)
were correct. The job failed separately on Character projection and erasure fixture setup.
Every member missed 250 ms. Each guest met it. On return, 2 / 5 / 4 of 12 missed.

| Visit | Per arm | Named p50/p95/p99 ms | Reuse | Reuse and confirm |
| --- | ---: | ---: | ---: | ---: |
| Member | 12 | 382/495/495 | 371/451/451 | 372/402/402 |
| Guest | 12 | 131/173/173 | 138/164/164 | 136/164/164 |
| Return | 12 | 225/286/286 | 222/291/291 | 233/258/258 |
| Member with three members and a guest | 24 | 599/656/677 | 574/663/666 | 568/706/713 |
| Guest with four members | 6 | 169/225/225 | 187/241/241 | 184/232/232 |

The [release ledger](models/root_resources.csv) has 11,400 checkouts per arm, peak
five of ten sessions and no acquisition queue. Total held seconds fell from 14.70 to
14.44 and 14.25. The combined arm won only one of the six simultaneous guest pairs.
Both changes lost member and guest p95 under contention. We withdrew both and kept
the named control. Treat the p95 for six or twelve samples as the observed maximum.

The [independent traces](models/root_sql.csv) kept the same response sizes. Member
SQL submissions fell from 1,085 to 1,065 to 1,057. Keeping the original named
control, 161 permission statements accounted for 148.44 of the 503.77 ms traced.
At fixed prices even eliminating them all scales the 381.78 ms median to about
269 ms. Next isolate a direct actor's exact Post permission formula, preserving
the current denial, buyer, grants, deadline and fresh eligibility at each call.
Reject a changed decision, an unpriced failure or harm to another reader. Run both
reducers above with `--roots` for these three arms.

### Direct Post decisions on the signed page

The [Access formula](../../../services/kernel/src/access/permission-discussion-read.sql)
has two grant keys when the authenticated person acts for themselves and the
complete current inverse is empty. It still checks denial, current grants, the
benefit for that exact Post, the authority time and the deadline. A second change
names the [buyer statement](../../../services/kernel/src/commerce/content-post-buyer-fact.ts)
only for unmetered direct sibling preparation. Each target has its own transaction.

A `mxkh35sv-49af3c8f` completed 20 instrumented, 144 [solo](models/direct_visits.csv)
and 160 [joint](models/direct_simultaneous.csv) observations. Every response matched.
The earlier `mxkggh1n-6d6f8f6c` stopped at SQL generation before issuing any positions.
The query now binds the ID array once. The following p50/p95/p99 are milliseconds
within the completed trial. Each arm used the same 12 solo and eight joint releases
per shape. Four members and one guest shared each joint start.

| Read | Named | Direct | Buyer | Both |
| --- | ---: | ---: | ---: | ---: |
| Solo member | 567/795/795 | 506/729/729 | 513/816/816 | 478/658/658 |
| Solo guest | 179/264/264 | 198/289/289 | 183/270/270 | 200/345/345 |
| Solo return | 346/538/538 | 376/451/451 | 365/594/594 | 365/533/533 |
| Joint member | 725/1,064/1,068 | 763/917/932 | 668/841/849 | 633/953/962 |
| Joint guest | 232/337/337 | 251/310/310 | 244/311/311 | 231/329/329 |

Combined won 11/12 solo and 28/32 joint member pairs, but every member and return
missed 250 ms in all arms. The joint [lease total](models/direct_resources.csv)
fell from 24.90 to 22.27 s and CPU from 6.07 to 5.57 s at 15,200 checkouts per arm.
The buyer-only arm had the best joint member tail. The combined guest missed
3/8 joint starts against 4/8 and 3/12 solo against 1/12. Neither treatment ran for
guests. Do not infer a guest improvement or a release pass. Keep charging the
untreated traffic and reject a repeatable penalty.

All member traces used 1,085 submissions. The combined [trace](models/direct_sql.csv)
had 88 direct decisions (38.27 ms), 73 general decisions (92.29 ms) and 84 buyer
reads (17.80 ms of union time). At the observed prices even freeing those three
families leaves at least 259.0 ms of the 407.34 ms SQL union. Grouping only the
84 Post decisions cannot close this gap. The direct-only point read also paid one
extra catalogue lookup for PostgreSQL array types. The reducers count it and
require all application submissions to match. Use `--direct` on both reducers with
the companion cost file beside the slot ledger. Next price an entire page transition
including the membership, publication and title work, all returned Posts and the
next signed action.

### What can be late on a forum?

Separate eligibility, ordering and display. [X's published design](https://github.com/xai-org/x-algorithm)
separates post ranking from visibility. [Mastodon's experimental refresh protocol](https://docs.joinmastodon.org/methods/async_refreshes/)
can report timeline work in progress, without promising that a particular reader will
see an item. [Reddit](https://support.reddithelp.com/hc/en-us/articles/204511579-Why-can-t-I-see-how-many-upvotes-a-post-or-comment-has-sometimes)
can withhold new scores by design. That last example is a presentation policy. None of
these sources specifies a numerical consistency threshold for REZICS.

* A Post or change needs a durable, replayable acknowledgement. Read back the exact
  accepted revision for its author under current permissions. Time its first eligible
  appearance in a board, index, recommendation and notification separately.
* The ranking of candidates and public vote projection can trail a write. Keep the
  native position and page contract, including the original sort order within a
  selected interval. A position is not proof that a viewer may see any of its rows.
  Do not wait for every unrelated projection to drain before serving a discussion.
* Each visible body still needs its current Thread, Board, Realm, parent chain and
  personal permission. Never serve a withdrawn reply, private vote or lost grant
  from a stale candidate. Recheck actions on execution. Preserve the distinct
  [Following retry](../../feeds.md) and discussion degradation policies. A missing
  counter is unknown. An explicit zero needs positive coverage.

For a workload screen only, vary public total refresh windows W independently of page
and command rates. With Poisson demand at r reads/s on a hot key and a renewal on
the first read after expiry, each cycle consists of W seconds plus a mean wait 1/r.
Expected reads reaching the total owner per second are r/(1+rW), before retries and
across one cache instance. Invalidation, independent caches, page batches, kind changes,
readback and worker traffic must all be charged separately. At r = 10 and W = 1 the
idealized owner sees about 0.91/s on this one key. An additional visible delay of up to
W stacks on top of projection lag. Neither a cache nor a new freshness guarantee is
introduced here.

#### How much of a public count could be reused?

[Replay](models/forum_totals.py) the [active count schedule](#r1-active-public-counts)
with one cold total per target at the start of each window. Require all 624 calls,
all 96 private confirmations and all 288 exact, stable guest observations. Require
each first wave around +250 ms to include all acknowledged changes to its target
before considering the second wave around +700 ms. No third party changes the
tally in between. A hit never extends its expiry. Charge commands, projections
and visits at their original times. No permission, body or personal choice is reused.

| Hold after response | Possible hits / 288 | Of which on inactive targets | Different totals | First wave behind / 72 changed target rounds | Both waves behind |
| --- | ---: | ---: | ---: | ---: | ---: |
| 250 ms | 0 | 0 | 0 | 0 | 0 |
| 500 ms | 144 | 72 | 0 | 0 | 0 |
| 1,000 ms | 192 | 96 | 72 | 48 | 24 |
| 2,000 ms | 216 | 114 | 80 | 50 | 30 |
| 5,000 ms | 248 | 126 | 94 | 52 | 50 |

The final row conceals eight more old events whose numbers happen to agree.
[Moving the clock](models/forum_totals.csv) to request start changes the one-second
result to 167 hits and 45 different totals. The half-second result depends on this
specific cadence and assumes one cache and immutable eligibility within a target.
Hits count potential single-target lookups. A batch still issues its statement if
any target misses. On the member discussion below, even perfect public coverage
would remove at most one statement. Retain the aggregate read. Reconsider a bounded
public snapshot if a hot total consumes material time under independent arrivals,
including cold starts, changes of allowed kinds, isolation and relay disruption.

### Two independent page disclosures

In the combined member trace above, removing **all** vote reading would free just
2.611 ms including the following scheduling gaps. The public total alone occupied
1.101 ms. The [frozen screen](models/forum_disclosure.py) prices the whole route,
including overlapping work once. It conservatively keeps every original personal
probe. Run with the original F2 cost ledger to reproduce the
[sensitivities](models/forum_disclosure.csv).

The raw list admits the selected candidates and rechecks survivors after enrichment.
On the composed page the outer reader itself selects, discloses, hydrates, reselects
and discloses again. For one completely visible published interval, nothing is
enriched inside either individual selection. The [reader](../../../services/kernel/src/content/reads.ts)
uses the two outside observations as the disclosure pair. Each retains current
Commerce, Access, ancestry, publication and an independent Thread close. The
[composer](../../../services/kernel/src/content/reading-page.ts) still compares
source, candidate, frontier, cursor and policy. There is no additional grace
period on a permission. A denial observed in either selection cannot be undone by
a later grant on the same page. Sparse intervals, citations, caller enrichment,
page barriers, delegation and standalone lists retain the previous checks.

On 21 visible targets this predicts 1,085 → 773 submissions and 84 → 42 buyer
probes. The removed groups occupied 96.162 ms in a 538.995 ms trace. Scaling that
fraction to the independently timed 477.773 ms median gives 392.534 ms even if
both groups were free. Avoiding the two redundant Thread reads before personal
watch points could bring the model to 673 submissions and 347.283 ms. This is a
sensitivity, not a measured gain. Reject a changed cursor, any missed withdrawal,
a visible private field or a repeatable loss for other readers. Repeat the same
signed and guest pages with idle, concentrated and distributed voting.

#### Paired reading on A

A `mxkmf89l-1cf47741` compared the same published opening and twenty replies.
Use `783e7f6b722d2` as the reference for this offer. Enable the
[paired interval](../../../services/kernel/src/content/reads.ts) at `6ef27c04333ac`,
the [two Watch points](../../../services/kernel/src/content/reading-page.ts)
at `51db94626def9`, or both. All four arms keep the prepared direct permission
and buyer queries. The Watch change uses the already authorized Thread on each
side of enrichment. It keeps two current independent points for the same account.
The standalone Watch operation continues to establish its own authority.

All [144 timed individual visits](models/forum_visits.csv) and
[160 simultaneous visits](models/forum_simultaneous.csv) returned the expected result.
The SQL observer ran on 20 other calls. The table shows median / p95 / p99 in ms.
Each joint release has four members and one guest. Charge the complete response to
each intended arrival, including dispatch. There were eight such releases per arm.

| Change | Single member, 12 | Single guest, 12 | Joint member, 32 | Joint guest, 8 |
| --- | ---: | ---: | ---: | ---: |
| Reference | 393 / 557 / 557 | 151 / 197 / 197 | 641 / 795 / 798 | 237 / 306 / 306 |
| Interval | 332 / 458 / 458 | 144 / 193 / 193 | 490 / 570 / 578 | 183 / 250 / 250 |
| Watch | 392 / 477 / 477 | 156 / 251 / 251 | 622 / 778 / 783 | 264 / 348 / 348 |
| Both | 278 / 382 / 382 | 127 / 179 / 179 | 407 / 488 / 528 | 196 / 235 / 235 |

For the two endpoints of that comparison, the full 127,762-byte member response took
1,089 → 677 submissions, with 84 → 42 buyer points and 88 → 44 direct decisions.
Each arm still read one personal reaction batch, one total batch and both Watch points.
The 412 saved submissions match the model, with four more in each measured plan.
The measured median ratio was 0.706 versus the sensitivity of 0.727 on the older trace.
The two reductions together beat the corresponding member in all 12 individual and
32 shared positions, but only 3/12 and 0/32 completed within 250 ms.
Watch alone lost 20/32 shared member comparisons. Joint guest misses changed from
3/8 to 0/8 with both changes. The interval alone missed one by 0.223 ms.
On the separate edited return, 12/12 completed in each arm. With both changes
p50/p95/p99 moved from 283/412/412 to 262/364/364. Nine still missed 250 ms.

Across the [eight simultaneous releases](models/forum_resources.csv), pool peak held
at five of ten. Checkouts fell from 15,240 to 9,144, database hold time from 21.517 to
14.212 s and measured process CPU from 5.743 to 3.578 s. No scheduled work disappeared.
In the [separate member trace](models/forum_sql.csv) with both changes, calls classified
by the first relation `access.principal_assignment` occupied 63.938 ms exclusively.
Public counts took 0.615 ms. Even making public totals free buys little here.
A budget of 250 ms at the joint median would require saving another 157 ms.
Compare permission work and the effect of active voting on the same visits before
changing a visible contract. The [browser timings](web-visits.md#text-and-actions-after-connection)
use an earlier source and cannot establish the Web gain from this comparison.

The [private Watch case](../../../services/kernel/test/content/thread-reading-watch.test.ts)
completed. A separate [ancestor case](../../../services/kernel/test/content/post-page-batch.test.ts)
stopped before the withdrawal interleaving. Its observer recognized only the general
permission statement. The revised assertion binds each statement's own resource and
requires one exact decision on each side of hydration. Its result remains open.
Keep the failed enclosing run with the [separate credit comparison](launch-costs.md#one-validated-key-per-credit).
For the returned directory run `thread_preparation.py --forum` on `f2-windows.jsonl`
with `--table visits`, `simultaneous` or `resources`. Use `thread_sql_cost.py --forum`
on the directory for the clock partition.

### Confirmed reactions across the same visits

The paired [vote and worker counts](models/combined_votes.csv) include 168 correct
changes and private confirmations per arm. Each arm committed 168 aggregate transactions
covering 224 kind changes. The two counter layers took exactly 448 / 168 driver
submissions. Their measured blocks totaled **164.32 / 173.19 ms**. This reduction in
calls produced no elapsed saving across those blocks. It excludes actor admission,
transaction controls, other effects and queueing. All 42 post-drain checks per arm
confirmed the two personal choices and the public count. These checks took
7,220 / 6,068 additional app SQL submissions.

| Vote stage | Reference p50 / p95 / p99 ms | Candidate p50 / p95 / p99 ms |
| --- | --- | --- |
| Person's preceding vote | 0.16 / 166 / 701 | 0.16 / 55 / 727 |
| Current change to ACK | 43 / 97 / 413 | 43 / 107 / 512 |
| ACK through eligible page | 122 / 217 / 667 | 106 / 213 / 436 |
| Original arrival to confirmation | 167 / 668 / 1,202 | 151 / 556 / 1,290 |

Personal pages used 31,471 / 24,266 SQL submissions. Commands used 9,926 / 9,980.
Outside the two release phases per direction, 3/120 and 0/120 votes were late.
With simultaneous writes, 17/48 and 22/48 were late. The 250 ms decision and p99 both
remain open. A correct post-drain count does not establish time to first visible count.
Keep first-use interference and worker drain as separate investigations.

### R1 active public counts

On A, `mxk7rnp4-c004e5b6` at `59db2b7c6db50` ran six independent
12-second phases before the separate [release experiment](shared-subject-journeys.md#preparing-the-first-reply).
After 98 warm changes it ran idle, hot, spread, spread, hot and idle. Each
second offered one unchanged feed and one signed long discussion. Two guest
thread reads at 250 ms and two at 700 ms sampled the public result. In voting
phases two other accounts set, switch or clear a choice on the same target
or on two different targets. Each read back the entire signed thread after
the command. The limit was eight concurrent chains and 200 ms to start.

| [Call](models/reaction_pressure_calls.csv) | Idle | Same target | Different targets |
| --- | ---: | ---: | ---: |
| Feed, 24 per case | 77 / 105 / 113 | 102 / 131 / 132 | 115 / 145 / 147 |
| Long discussion, 24 | 727 / 1,063 / 1,158 | 953 / 1,276 / 1,302 | 857 / 1,396 / 1,467 |
| Guest target, 96 | 52 / 86 / 106 | 48 / 65 / 75 | 52 / 69 / 77 |
| Acknowledgement, 48 | — | 65 / 84 / 135 | 65 / 98 / 106 |
| Confirmed choice, 48 | — | 188 / 236 / 251 | 185 / 269 / 293 |

Cells give p50 / p95 / p99 ms from the **original due time**, rounded here.
All 624 calls were issued and correct. Only 545 met 250 ms. The 72 long
discussions missed even without any change in the requested page, including
all 24 idle visits. One hot and six spread confirmations missed. The command
and private page are separate calls on one clock. All commands met the budget.
One spread command retried a serialization failure. The discussion used
1,181 submissions per idle visit and the private target used 123 per visit.
The first priority for readers is the long discussion. There is no evidence
here that changing the deployment of votes would bring it under budget.

All [96 changes](models/reaction_pressure_changes.csv) had fresh receipts and
the correct personal result. For a public match, both observations bracketing
the guest read had to agree, including the exact event for each voter and the
expected tally. A matching read had to start after the last acknowledgement
and finish during arrivals. Measured from the first acknowledgement, public
confirmation took 242 / 258 / 264 ms for 24/24 shared target rounds and
239 / 264 / 269 ms for 48/48 individual rounds. These are upper bounds at
the scheduled sampling cadence. They do not time local button feedback or
the instant the aggregate committed.

All 17 failure and replay controls passed, including disabled kinds, a
discarded reply, duplicate and conflicting keys, private state before relay,
clear and a fenced stale event. The [six windows](models/reaction_pressure_arms.csv)
had zero unsettled events at the scheduled samples. Drain was observed 2–103 ms
after the offer window. This does not qualify recovery from a long outage.
Count 129,647 foreground submissions and 48,622 worker submissions including
other work, with four non-effect submissions still in flight at worker sampling.
In the second hot window one effect used eight statements against a prediction
of six. It completed all eight without error, with one counter update and one
commit. The [reducer](models/reaction_pressure.py) keeps this window outside
the strict cost comparison. Identify the two extra statements before attributing
the additional work. This trial predates the pending changes to discussion reads.

### Voting during a full discussion read

A `mxkpafk5-45187df1` used `98a0007051185` with two implementations of the same
read. Compare the earlier interval and Watch work with both changes enabled,
then reverse the order. Each of the twenty replies names the opening as its
parent. The direct-only Post plan cannot explain a difference here. The four
[reader runs](models/voting_arms.csv) completed. Other selections in the same
invocation failed. None of the four met the strict cost prediction below.

Each arm starts with [98 warm changes](models/voting_warm.csv) outside the
offer. Run eight 12-second windows. Use idle, one hot target, separate targets,
then those three in reverse. Finish with impaired hot and separate windows.
Each second, issue a member Following page, a member discussion and two guest
Thread points at each of +250 and +700 ms. In active seconds add two changes
and two independent personal reads against the original due time. Limit
dispatch lateness to 200 ms and concurrency to eight chains. Guest points
observe totals and cannot qualify a guest page.

[All 3,456 positions](models/voting_windows.csv) issued, 3,424 completed with
full service, 32 degraded as designed and 3,038 met their deadlines with full
service. Each ordinary arm delivered 552/624 on time. **All 72 signed pages
missed 250 ms** in each arm. Keep both orders for the 72 matched seconds.

| Ordinary action per arm | Earlier work first, reference → both, p50 / p95 / p99 ms | Both first, reference → both, p50 / p95 / p99 ms |
| --- | ---: | ---: |
| 72 member discussions | 506 / 656 / 718 → 361 / 484 / 535 | 449 / 569 / 648 → 396 / 612 / 646 |
| 72 Following reads | 81 / 112 / 149 → 80 / 112 / 129 | 74 / 101 / 107 → 84 / 113 / 135 |
| 288 guest points | 47 / 68 / 76 → 43 / 60 / 75 | 41 / 66 / 78 → 48 / 65 / 74 |
| 96 vote acknowledgements | 53 / 106 / 140 → 48 / 76 / 87 | 42 / 85 / 123 → 52 / 73 / 113 |
| 96 independent personal reads | 148 / 205 / 236 → 139 / 200 / 228 | 125 / 177 / 228 → 156 / 239 / 248 |

The [per-second pairs](models/voting_pairs.csv) favor both changes on 65/72
and 44/72 member discussions. On hot targets the counts were 23/24 and 20/24.
With separate targets they were **24/24 and 5/24**. The second order's p95
also rose for personal reads. Keep the work reduction. Do not promise repeatable
tail improvement, attribute all drift to votes, or relax disclosure.

On [384 signed positions](models/voting_counts.csv), both Watch observations
remained current and buyer work fell from 84 to 42 per page. A typical ordinary
read went from 1,101 to 683 calls. The extra parent changes the earlier
412-call saving to 418. Foreground SQL for all originals was 168,801 → 128,496
and 168,907 → 128,161. Issuer CPU during these windows was 38.69 → 33.11 and
34.54 → 32.73 seconds. The whole worker submitted 68,043 → 66,018 and 66,980
→ 65,331 calls, using 11.70 → 11.68 and 10.37 → 11.59 CPU seconds. These
[window costs](models/voting_phases.csv) include unrelated worker activity.
Exclude neither that work nor the separately metered warm changes.

All [576 private changes](models/voting_personal.csv) and [432 public target
rounds](models/voting_public.csv) were observed. All 68 [control positions](models/voting_controls.csv)
passed. The [64 dependency incidents](models/voting_failures.csv) included 32
holds of 175 ms and 32 losses across personal and total reads. The latter
retained readable text on 16 discussions and the retry response on 16 Following
pages. All companions and all first clean returns were correct. Across the 12
[paused observations](models/voting_lag.csv) the old value was visible before
the 500 ms resume boundary. First acknowledgement to confirmed public value
was 697 / 706 / 706 ms and resume acknowledgement to observation was
220 / 249 / 249 ms. Both include waiting for a scheduled observation.

The six-statement prediction for 144 committed effects per arm gave 864.
[Actual counts](models/voting_effects.csv) were 868, 866, 868 and 868.
Seven effects also checked freshness for the baseline and the contribution.
This accounts for all fourteen extra submissions in this run. Separate
worker samples still had 2, 3, 3 and 4 open calls. Do not retroactively assign
the same cause to older unexplained events or report complete worker attribution.
Rebuild the counts with `python3 voting_counts.py` in the models directory.
The [latency comparison](decision-model.md#an-independent-voting-offer)
uses the earlier fraction without fitting it to these results.

### Live policy and action decisions

The [first A offer](models/forum_actions_rejected.csv) on `mxksrhkz-cf155728` lost
141 of 324 comparisons despite HTTP success. The Global resource was checked against
a nonexistent Account, reducing the signed result from 127,740 to 25,160 bytes. The
policy branch also lost its marker at the bounded query wrapper. Retain five rejected
instrumented calls, 72 solo timings and 64 simultaneous arrivals. They supply no speed
estimate. Fix both selecting the real Global resource and enrolling only the specific
bounded decision in its live read snapshot before measuring again.

The B calibration `mxktl41v-61538a50` used the same four arms on `cdb3143d4867f`.
[All 324 calls](models/private/mxktl41v/coverage.csv) matched. The member trace kept
127,762 bytes, 42 independent buyer observations and two watches throughout. Policy
activated 20 grouped reads and saved 19 statements net. Two grouped advice reads
saved another 16. The return saved 24 and 16. Guest, point and locator statement counts
were constant. The [solo member](models/private/mxktl41v/visits.csv) went from
222/283/283 to 163/190/190 ms at p50/p95/p99. The return went from 177/224/224
to 131/157/157. The slowest observation sets both tails with 12 visits.

[Joint member](models/private/mxktl41v/simultaneous.csv) p50/p95/p99 went from
312/395/406 to 278/324/330 ms. Timely visits went from 0 to 5 of 32. The eight guests
went from 138/181/181 to 150/183/183. Only three of eight improved. The paired
[release totals](models/private/mxktl41v/resources.csv) give 3,059 → 2,528 process CPU
ms and 11,087 → 9,534 connection ms at 9,144 checkouts in each arm with a peak of
five of ten connections and no acquisition waits. [Individual SQL](models/private/mxktl41v/sql.csv)
covers 104 ms of the combined signed sample. These are calibration measurements.
Keep [A transfer](decision-model.md#can-cheaper-page-decisions-cross-hosts) separate.

### A comparison with the full current actions

On `mxkx5tvs-4a5f9e05` the [four arms on A](models/private/mxkx5tvs/coverage.csv)
closed all 324 originals, including the separately instrumented calls. Use
the [same combined native receipt](character-journeys.md#independent-two-order-confirmation-on-a)
as the preceding Character work. Neither measurement ran during the release campaign.
The signed page retained 127,762 bytes, 42 live buyer observations, current Realm
and Post eligibility, the complete action decisions, Watch checks and totals.
The 20 compact policy resolutions removed 19 statements net. Two action reads
removed another 16. On return the respective savings were 24 and 16.
[Full SQL observations](models/private/mxkx5tvs/sql.csv) kept the guest at
298, point at 231 and locator at 119.

| Reader | Originals per arm | Control p50 / p95 / p99 ms | Both changes p50 / p95 / p99 ms | Within 250 ms |
| --- | ---: | --- | --- | ---: |
| Member alone | 12 | 305 / 405 / 405 | 228 / 294 / 294 | 2 → 9 |
| Guest alone | 12 | 122 / 166 / 166 | 123 / 178 / 178 | 12 → 12 |
| Return | 12 | 256 / 346 / 346 | 199 / 289 / 289 | 4 → 11 |
| Four members alongside one guest | 32 | 469 / 542 / 547 | 357 / 484 / 490 | 0 → 0 |
| The accompanying guest | 8 | 226 / 290 / 290 | 194 / 291 / 291 | 7 → 7 |

The [solo](models/private/mxkx5tvs/visits.csv) and
[simultaneous](models/private/mxkx5tvs/simultaneous.csv) members improved in
11/12 and 31/32 pairs. Guest solo p95 regressed and only five improved.
The [eight releases](models/private/mxkx5tvs/resources.csv) took 4,108 → 3,385
process CPU ms and 16,073 → 12,869 connection ms, still 9,144 checkouts with
peak five of ten and no acquisition waits. Keep the smaller same-snapshot
decisions. Do not grant a deadline pass, browser result or voting rate from
these calls. The changed path needs a further 48.37% reduction in joint p95.

### How much does observing a release cost?

B `mxkuxe6b-825db6a3` used the ordinary signed page on `cdb3143d4867f`. Each
[release](models/private/mxkuxe6b/releases.csv) started four members and one guest
together. Trace off, on, on, off, then the reverse. Each matched the original
Watch and vote states, full visible page, and action catalogue. Use the same
receipt clock from common due time for every [visit](models/private/mxkuxe6b/visits.csv).
With four releases per mode the nearest-rank p95 and p99 are the respective maxima.

| Mode | Members within 250 | Member p50 / p95 ms | Guests within 250 | Guest p50 / p95 ms | Release CPU p50 / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Plain | 1/16 | 275 / 323 | 4/4 | 118 / 144 | 333 / 369 |
| Driver tracing | 0/16 | 333 / 419 | 4/4 | 165 / 211 | 510 / 706 |

All eight releases took 1,143 checkouts, with peak five occupied and zero sampled
waiters. The instrumented releases recorded 3,006 submissions each. Process CPU includes
other runtime work and excludes database CPU. Keep the plain arm for timing. Never
subtract an assumed tracing tax from another trial. Use the instrumented arm for
statement counts and the [non-overlapping cost](models/private/mxkuxe6b/phases.csv)
inside that observation. Per traced member the 42 direct decisions, buyer work,
clocks and inverses cover 252 of 677 submissions. Deleting their exclusive SQL
intervals gives a **328 ms** p95 at the observed prices. Even deleting the full
continuous blocks including intervening local work gives 315 ms. Both sensitivities
keep the other intervals fixed. They do not estimate the effect of releasing CPU
for the other visitors. The private choice and public total together occupy only
1.752 ms of exclusive SQL at p95.

All [twelve writes](models/private/mxkuxe6b/ack.csv) were confirmed, six on a shared
target and six distributed, including four clears. Acknowledgement p50/p95/p99 was
28/74/74 ms and the full confirmed change took 121/198/198 ms. The confirmation
interval is additional to acknowledgement. These are separate native checks and
cannot establish local input feedback, relay convergence or a concurrent write rate.

Use [forum_instrument.py](models/forum_instrument.py) with the private
`f2-joint-stage.jsonl` and a new output directory. It requires all eight releases,
the slot schedule, exact keys for each operation group, twelve confirmations
and the closing receipt. Reject a partial ledger or a changed schedule.

### Where the signed opening still waits

The [seven-journey replay](../../../scripts/performance/README.md#native-diagnostic) on shared B
used `594fd55280e37`, 20 originals/s, shared admission and `REZICS_PRODUCT_READS=1`. All three
issued blocks below missed the full score. Each demonstrated publication and cursor continuity.
Count every attempt separately. A second attempt uses a new disposable population.

| Run and attempt | Issued / correct of 100 | Forum started / HTTP 200 / correct of 35 | Forum handler p50 / p95 ms |
| --- | ---: | ---: | ---: |
| `mxnl316m-21c5155f` 1 | 79 / 30 | 28 / 2 / 2 | 2,006 / 2,027 |
| `mxnl316m-21c5155f` 2 | 97 / 95 | 35 / 35 / 34 | 1,621 / 1,955 |
| `mxnm2q5y-4f36d502` 1 | 82 / 43 | 28 / 9 / 8 | 2,002 / 2,042 |

Two further attempts stopped [before arrivals](../../../services/kernel/test/performance/support/settle-journey-effects.ts).
`mxnlsjmf-ba9d4847` had one pending workflow and the retry of `mxnm2q5y-4f36d502` had two.
Both had current effects and links checkpoints. Neither supplied a visit.

In the first run's second attempt all 35 signed Forum reads returned 200. One reader lost
current slow-mode advice. One pair of permit observations changed from clear to pending.
The aggregate counts cannot match that transition to an individual response. Keep the failure.

Those 35 reads submitted 8,347 driver calls, including 1,040 BEGIN and 1,040 COMMIT calls.
The median and p95 were 234 and 252, with one outstanding at a time. Driver intervals covered
1,562 / 1,902 ms. Holding the rest fixed and cutting every SQL interval to one eighth
still puts only one handler within 150 ms. The listener used 5,699 CPU ms in 6,040 ms across
all journeys. Data connection demand peaked at 36 of 40 with no sampled waiter.
These intervals include scheduling delays. They cannot identify database CPU.

Run `mxnm2q5y-4f36d502` added temporary aggregate timers to the [HTTP observer](../../../services/kernel/test/performance/support/product-reads.ts).
The timers grouped driver calls during each [opening and Post selection](../../../services/kernel/src/content/reads.ts)
on both sides of [hydration](../../../services/kernel/src/content/reading-page.ts). Each mean divides
the sum of the stage intervals, including preparation, by **all 28 started reads**. The sample
includes 19 non-200 responses and 11 handlers with queries still outstanding on return. Many
reads ended before the final checks.

| Stage | Driver calls | Mean ms per start |
| --- | ---: | ---: |
| Thread openings on either side | 1,531 | 558.1 |
| Post selections on either side including author erasure | 1,865 | 586.4 |
| Watch, activity, authors, actions, slow mode, reactions and related fields | 1,426 | 625.4 |
| HTTP, policy, preflight, poll, reply closure and output | 294 | 114.2 |

**Keep the existing Post decision.** The 21 published Posts already share one ACL statement per
completed pass. Removing even the entire Post formula interval would save just 43.1 of 1,884.2 ms per
start at these prices. The viewer's private reaction slots cost 18.9 ms. Never share these slots,
action answers or a prior account decision across viewers. Actions cost 231.1 ms, authors
135.6 ms and independent Realm observations during opening and selection 359.9 ms. These
measurements are subsets of the table above.

**Next comparison.** Move complete source decisions to their owners. The two source stages
account for 3,396 of 5,116 submissions. Test a local executor per home with one bounded request
per observation. Supply the Thread ID and authenticated cursor or opening bound. Content selects
the root and, after private erasure admission, the ordered range with one lookahead. For each,
release the source before fresh actor, membership and Realm preparation. Have Content reopen
the exact chain, check moderation and live Access and select authorized bytes in its local
transaction. Confirm the Realm independently. Repeat both decisions after hydration. Preserve
Watch ordering, exact raw timestamps, ancestry, account fences, erasure and purchase fallback.
A denial or changed witness must still withhold the affected result. Never hold a source
connection across owners.

Budget seven listener exchanges per decision including independent preparation and closing.
At 28 starts and four decisions each, 784 exchanges in place of 3,396 would remove 51% of
all listener calls. Even free source work leaves 1,720 calls, above the 511 allowed for a
tenfold reduction. Measure account and action owners separately too. Charge local queries,
owner CPU, queues and fallback to the original arrivals. Reject changed bodies, cursors,
controls or post-acknowledgement choices and any reduction that only relocates the wait.

## J7 participation and return

The [17 first-public cases](../../../apps/web/scripts/first-public-journeys-paths.ts) still require
the [first-public diagnostic walk](../../areas/performance.capabilities.md#first-public-journey-evidence).
The registered B attempt `mxjqeggp-9393a7c4` used source
`653f84765c7d36e37c52dcba60a0a93335cf8c70` with dev at
`899053053a7eb70eac4f9cca278acf7f5225ac63`. The launcher rejected the missing Goal worker
brief before any seed, persona or viewport. **All 17 were unstarted.** The native exit was 1.
The wrapper also lacked prepared source evidence. The check used 45.269 CPU seconds over
64.380 s, peaking at 5,875 MiB. Neither the launcher requirements nor exposure gates changed.

An independent diagnostic on the same candidate with a test-only Playwright host probe,
B `mxjqegq6-2b2082e8`, recorded 34/34 signed-in entry observations on the bundled client.
It used dev reference `a9e5cf0ca81f8edf610f32aede3e6d99c25c7f45`. Desktop was 1280×860 and
phone 390×844. Sign-in including persona renewal took 11,670 and 31,377 ms respectively.
The complete command used 572.533 CPU seconds over 405.808 s and peaked at 8,192 MiB.

Each cell below is a **single entry observation**, in ms from navigation through hydration and
the requested section check. The section could still be loading. P08 includes an unsuccessful
five-second wait. A fragment reused the current document and provided no new HTTP response.
Required mutations, uncertain-response recovery, viewer comparisons and exact Back assertions
remain untested here. They cannot pass a walk case.

| Case | Entry checked          | Desktop / phone ms | Response | Remaining checkpoint or observed boundary                                                                       |
| ---- | ---------------------- | -----------------: | -------- | --------------------------------------------------------------------------------------------------------------- |
| P01  | Settings Profile       |            62 / 53 | Fragment | Save, private readback, draft and focus                                                                         |
| P02  | Public activity        |           107 / 43 | Fragment | Public fields and flags across three viewers                                                                    |
| P03  | Settings account query |          988 / 900 | 200      | Account panel only. Start the directory case in [Accounts](../../../apps/web/src/accounts/management/pages.tsx) |
| P04  | Account                |      1,420 / 1,194 | 200      | Native security and session return                                                                              |
| P05  | Account                |           160 / 49 | Fragment | Rename and current identity                                                                                     |
| P06  | Account                |            55 / 49 | Fragment | Deletion and recovery                                                                                           |
| P07  | Home                   |      1,379 / 1,385 | 200      | Feed closed. Logout and lost response untested                                                                  |
| P08  | Settings verification  |      6,146 / 7,005 | 200      | Missing section. Reading shown instead                                                                          |
| P09  | Notifications          |           98 / 169 | Fragment | Save, reset and compulsory kinds                                                                                |
| P10  | Reading                |            77 / 66 | Fragment | Suitability, spoilers and reset                                                                                 |
| P11  | Display                |          191 / 207 | Fragment | Type override and removal                                                                                       |
| P12  | Privacy                |           99 / 114 | Fragment | Collection inventory, conflict and recovery                                                                     |
| P13  | Inbox                  |          567 / 494 | 200      | Empty inbox, changed URL. No notice to follow or acknowledge                                                    |
| P14  | Library Following      |          391 / 594 | 403      | Access closed. Separate from the Following feed                                                                 |
| P15  | Labels                 |          690 / 523 | 200      | Labels closed                                                                                                   |
| P16  | Continue               |          746 / 702 | 200      | Shelf unavailable                                                                                               |
| P17  | My published logs      |          424 / 500 | 200      | No access to published logs                                                                                     |

## Accounting limits

The F1/F2/R1 diagnostic ledger includes 28 check attempts, with 47 passed, 29 failed and five
retry-pending **file attempts** across revisions. Three placements were cancelled before admission
and one snapshot failed packing. Those four attempts produced no reports for 15 requested files.
The named timing probes in 30 file attempts scheduled 4,768 calls, with 3,794 observations,
754 unissued calls and 220 unobserved timings. Of those 220, transport recovery lost 208 timing
objects in a file whose status assertions passed. The other 12 had no per-step timing record.
Observed calls included 32 deliberately adverse statuses, one unexpected ordinary-reply 503
and two calls over two seconds. This denominator excludes setup, SQL-only probes and worker polls.
No latency is imputed to missing observations.

Early runs exposed stale fixture identities, a genuine failure on late parent withdrawal, a
future-dated grant population and an array plan that grew with unrelated watches. Retesting used
the exact revision, actual publication place, database authority time and unique watch keys.
The B watch comparison on `7d021d93b71a2` also failed a plan-text extraction and a separate notice
workflow setup. The clean reader and subsequent notice receipts cover those gaps independently.
Passing focused tests neither removes those attempts nor qualifies the public, mixed or large-data
workloads.
