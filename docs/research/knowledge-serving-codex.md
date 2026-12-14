# Reading while people add to the index

2026-12-14 · [Serving decisions](../development/performance/product-serving.md#decisions-after-the-trials)

A reader following clues between the Wiki, a discussion and a work should be able to keep reading
when someone contributes. Two questions matter. Can the reader continue safely? Can the system serve
the next reader while the first one is still waiting?

## Mixed visits

I ran the [native block](../../services/kernel/test/performance/product-block.test.ts) on C at
`433c56e32fe93` (base) and `c9a6a846a2ad4` (candidate). Both used `REZICS_PRODUCT_RATE=20,60`,
shared admission, 32 in-flight client slots and the default catalogue. The candidate includes the
discussion and Wiki changes together. The withdrawal experiment was off. Each row covers a fresh
population, 100 scheduled user actions and one extra reader held across a Book publication. These
are short diagnostic blocks on a shared host. The candidate repeat overlapped other diagnostics.
Both files failed and the runner repeated each once. Echoed failure output counts once.

Complete means correct within five seconds of the scheduled arrival. The milestone column counts
the earlier forum, Wiki, chapter, Search and reply deadlines out of 35/25/15/10/4. The last two
columns show outstanding maintenance before and after the block and the time to verify the user work
had drained. [Protocol and deadlines](../development/performance/product-serving.md#restored-mixed-visits)

| Revision | Attempt | Offered/s | Issued | Complete | Milestones | Maintenance | Drain ms |
| --- | ---: | ---: | ---: | ---: | --- | --- | ---: |
| Base | 1 | 20 | 100 | 99 | 0/0/11/6/3 | 2 → 10 | 12.4 |
| Base | 1 | 60 | 41 | 35 | 0/0/0/0/0 | 5 → 12 | 448.6 |
| Base | 2 | 60 | 43 | 34 | 0/0/0/0/0 | 0 → 0 | 16.0 |
| Candidate | 1 | 20 | 100 | 100 | 0/0/2/4/0 | 13 → 10 | 19.4 |
| Candidate | 1 | 60 | 42 | 34 | 0/0/0/0/0 | 0 → 5 | 14.8 |
| Candidate | 2 | 20 | 100 | 100 | 0/0/3/4/1 | 1 → 8 | 551.3 |

Base attempt two at 20/s and candidate attempt two at 60/s stopped during setup. Three and five
tasks respectively remained pending after 90 seconds, despite both relay checkpoints being current.
Neither block reached the client. The other six all verified publication and continuation through
Detail. An observed crossing does not establish when the change first became visible.

The base lost one issued forum visit to a changed page at 20/s. At 60/s the base lost two and three
to changed pages and four and six to deadlines. The first candidate block at 60/s lost eight to
deadlines. All unissued actions in these blocks encountered a full client.

At 20/s the forum and Wiki p95 times from arrival were 1,085 and 672 ms on the base, 1,134 and
770 ms on the first candidate run and 1,479 and 928 ms on its repeat. The targets are 150 and
100 ms. The candidate observations are slower. The runs cannot isolate the cost of either change.
At the observed dispatch times, fixing all eight issued errors would still leave 58 of the first
candidate's 100 arrivals at 60/s unserved. A full client does not identify a saturated server resource.

Even the faster candidate run at 20/s would need to remove about 87% of both observed p95 waits
to reach the targets. Before trying another local change, measure where time goes on the slow
visits themselves. Separate waiting for a connection, executing queries, assembling the response
and rechecking live authority. Overlapping operations count only once toward elapsed time. Keep
the cost of every operation when estimating server capacity.

## What changed on a single read?

The [discussion interleaving](../../services/kernel/test/content/conversation-activity-native-source.test.ts)
at `ef951473f0602` on B paused a signed opening after selecting twenty replies. A real twenty-first
reply arrived. The original twenty IDs and revisions survived both disclosure passes. The activity
count reached 21 and the next page contained only the new reply. A strict consumer still refused
the earlier observation. This one case cannot classify every earlier changed page.

The [Wiki reader](../../services/kernel/src/semantic/definition-release-read.ts) combines the active
base, extension pointers and current custody in one statement for an eligible scoped read. The
[native check](../../services/kernel/test/semantic/custom-relation-types.test.ts) on B counted
one such statement each for the active and revision reads. Even with warm definitions, fencing
the custodian inside a transaction denied the next revision read. Rolling it back restored access.
An absence check can avoid the inverse link merge on empty layers. A nonempty layer can add probes.
Count the cost of resolving the whole view, including evidence and correction work.

Ten of twelve focused files passed on B. Follow-ups on C addressed three failures in the other
two files. The retained board takedown lacked its moderation decision, so the party locator could
never finish. Committing that source alongside the event let the original activity case pass at
`be79ebbaf027e`. Two Context lifecycle cases needed their initial link projection. Once published,
one exposed a 500 when the request looked up a private composition that no write had registered.
Using the layer already proved for that revision fixed the read. Resetting the test clock between
cases kept the strict restoration deadline local to its case. Both cases passed together at
`96510a83c853c` with that clock change. These checks were separate from the mixed run.

## Can a shared catalogue recover?

I used the [five-property fixture](../development/performance/product-serving.md#incremental-catalogue-receiver)
with `KERNEL_SEARCH_CATALOGUE_WITHDRAWALS=1`. On A at `ba483f17ca58c` the worker resumed after a
pause and settled thirteen direct withdrawals in different homes in 6,386 ms. The native test
checked the original publication, deletion receipts and acknowledgement at every home. These were
unreferenced Books. The separate privacy case failed before hiding anything. The anonymous first
name page returned 503 `index_not_ready` after a published query recorded 360 keys, 12 candidates
and 11 frontier writes. This case provides no withdrawal result.

On C at `18d7f91cd2361`, the second burst took 4,704 ms. Both healthy edits and all four original
catalogue visits passed. The same anonymous page failed with identical counts before the requested
worker kill. These two bursts measure resumption. Neither tests interruption during a receipt commit,
long-running arrival rates, referenced targets or a default-enabled catalogue.

Two diagnostic runs on C at `5c9d5961f6166` with local tracing also enabled
`KERNEL_SEARCH_CATALOGUE_RESTART=1`. Both reached the kill after the hide. With the healthy edits
first, restart took 9,823 ms. All four reads passed by 11,676 ms. By 11,683 ms the original publication
had one more receipt and a matching acknowledgement. The privacy case passed. In isolation, restart
took 10,048 ms. The first ID read succeeded by 10,567 ms, then a follow-up returned 503 at the final
terminal check. The trace cannot distinguish a changed population from a lost identity, incarnation
or deadline. Keep that refusal. The first-page failure before the hide remains a separate open issue.

## Complex search

The next comparison starts at `cb48bbd6e6f23`. The changes run in a working copy on C with
the same shared admission and worker defaults. Coverage and withdrawal experiments use only
the five named properties above. All results below are diagnostics on small, changing fixtures.

**Same work, two directions.** A [three-candidate case](../../services/kernel/test/search/character-person-filter.test.ts)
uses two homes and a repeated voice credit. The baseline made seven full reads. The retained
reader uses two opening reads and one batched anchor read. It proves the shared physical credit
once, while preserving a separate unknown inverse result when a role lacks evidence. Changing
a home position, epoch, visibility, receipt or release withholds the page. A short vector fails.
The [fallback](../../services/kernel/test/search/overflow-disclosure.test.ts) still reopens every
home. At 257 candidates in one home the key batches are 256 and 1, twice. Two different credits
cannot supply one joint witness. Neither observation prices a live high-degree search.

**Published catalogue.** On C, all nine selected [native cases](../../services/kernel/test/search/freshness-recovery-user-cases.test.ts)
passed with the interruption and withdrawal controls. Restart took 10,301 ms, the four post-hide
visits finished by 11,703 ms and the receiver closed by 11,713 ms. In the independent barrier
case the receiver committed its delete receipt while the engine response was held. The original
keyword request completed against that exact deletion without a retry. Thirteen homes drained in
4,214 ms. These checks do not identify the cause of the earlier intermittent pre-hide refusal.

| Predicate in the common group | Pages | Subjects | Whole visit ms |
| --- | ---: | ---: | ---: |
| Book word count | 1 | 1 | 237 |
| Book form and tag | 2 | 3 | 835 |
| Book word count, form and tag | 1 | 1 | 181 |
| Recipe diet and cooking duration | 2 | 4 | 551 |

Whole visits include continuation and harness work. They cannot establish the first-page p95.

**A mixed predicate.** The fifth case requires a common tag, accepts either the Book form and tag
or the Recipe diet and duration and excludes Books over a million words. An initial run on A
returned 503 before page one. The same run lost one post-hide name query before FINAL. The prior
one-batch path on C still reported preparation for the mixed query even after the four single-kind
queries passed. Its trace alone does not prove how many raw candidates remained.

The [bounded ID reader](../../services/kernel/src/search/public-filter-consumer-contract.md#attached-catalogue-preparation)
can now start from a retained point in time. On C the independent mixed visit returned the
expected six Subjects over three two-slot pages in 1,032 ms, in exact ID order without duplicates
or an extra cursor. Its first capture used published coverage, 172 input keys, four frontier writes
and five candidates. Those counts cover the first capture only. The proof depends on the enrolled
properties and does not qualify every predicate or enable new public filters.

**After other writes.** Running the mixed visit after the edits and withdrawal found a second
failure. The first page needed a refill and failed at FINAL. A repeat without restarting the
worker reported 8 candidates, 2 engine searches, 711 input keys, 8 access points, 312 dependency
points, 337 rows and 721,944 bytes. The deadline, 1,000 keys and 4 MiB were intact. At least 38
funded inputs are needed for 320 points, compared with 18 for 337 rows. The consumer funds the
larger of actual preparation inputs and examined candidates. The 711 keys include subsequent
work and cannot all fund preparation. Keep the cumulative meter and the original refusal.

With profiling moved to the [diagnostic transport](../../services/kernel/test/search/support/composed-page-cost.ts)
the repeat with restart used 366,720 metered bytes. It still failed at the same point with the
same key, point and row counts. A zero iterator count on a serving request without the diagnostic
transport means unmeasured. The previous profiled query counted 5,046 iterator steps.

**Reusing the original definition.** The [independent PIT](../../services/kernel/src/search/public-filter-consumer.ts)
binds the published definition and its coverage once for the page. Refills keep that definition.
The serving reader persists original and terminal rows, checks current predicates and closes the
same execution under live coverage. No candidate, point or time allowance changed.

On C the combined run included the earlier edits, a withdrawal, a forced restart and the five
queries against the recovered publication. The worker returned in 10,549 ms, the four post-hide
visits completed by 11,790 ms and the receiver closed by 11,797 ms. The separate thirteen-home
backlog cleared in 4,247 ms. Every cursor led to a nonempty page. The final response had no cursor.

| Predicate | First page ms | Visit ms | Pages | Subjects | First capture keys / writes | First page candidates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Book word count | 203 | 204 | 1 | 1 | 356 / 8 | 4 |
| Book form and tag | 364 | 631 | 2 | 3 | 402 / 8 | 17 |
| Book word count, form and tag | 173 | 173 | 1 | 1 | 356 / 8 | 4 |
| Recipe diet and duration | 294 | 477 | 2 | 4 | 360 / 8 | 11 |
| Mixed predicate | 277 | 672 | 3 | 6 | 168 / 4 | 8 |

Timing starts immediately before the first HTTP call and excludes fixture setup. Keys and writes
are sampled on capture, candidates after query including preparation and refill. These are single
visits under shared host load. Three first pages exceeded 250 ms. Repeat with increasing unrelated
degree and rejection density before drawing conclusions about tail latency or scale.

## Where client slots went

`Product arrivals.occupancy` measures the client thread. For each family, `slotMs` sums actual
dispatch-to-return time inside the offer, including failed actions. `tailMs` counts the remainder
after the final dispatch interval. `meanActive` divides the in-window sum by the scheduled window.
`full` counts arrivals refused with all 32 slots held, including missed intervals that also saw a
full client. Each such arrival contributes 32 observations to `atFull`, one per occupant. Repeated
observations describe concurrent waits. They cannot identify the limiting server resource. Keep
the independent arrival scores and the extra publication reader separate.

The [listener observation](../../scripts/performance/product-native.mjs) is a separate diagnostic.
The worker sends start and finish markers around replay including the client drain. The listener
samples its own counters every 10 ms, excluding publication audit time. Normal and bearer counts
include any dedicated Search share, also reported separately for Normal. Waiting includes shared
followers. Non-idle connections include connecting clients. Report the sample mean, peak and
number of nonzero readings. A delayed timer or a short queue can hide pressure. Keep the maximum
sampling gap and both clocks. Do not infer exact permit time, CPU service or SQL execution time.

The next two runs used the same command as the earlier mixed visits, filtered to the seven
journeys. The first measured the client. The second also sampled the listener. Each run and
runner repeat restores its own fixture. Other checks overlapped on C, including installation.
Retain these as failure observations. They cannot estimate an improvement from a specific change.

| Client run | Offered/s | Issued | Complete | Mean active | Full | Forum and Wiki occupants at full | Tail slot-ms | Publication and continuation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| First | 20 | 100 | 100 | 17.10 | 0 | — | 6,208 | Both |
| First | 60 | 43 | 36 | 26.80 | 57 | 1,200 / 1,824 | 16,514 | Both |
| Repeat | 20 | 95 | 73 | 25.16 | 5 | 100 / 160 | 14,572 | Both |
| Repeat | 60 | 36 | 4 | 26.79 | 62 | 1,250 / 1,984 | 138,287 | Neither |

All four missed every early milestone. In the first 20/s block, p95 from arrival reached
1,461 ms for forum and 1,068 ms for Wiki. At 60/s the first block lost seven issued forum visits
to deadlines. On repeat, 32 issued actions failed, two dispatch windows expired without a full
client and one expired while full. The two 60/s blocks have similar mean occupancy during the
offer but very different drain costs. Coverage of the original 100 and the tail both matter.

**Reading work.** The [signed discussion](../../services/kernel/test/content/conversation-activity-native-source.test.ts)
now loads one opening document and twenty replies on an eligible stable page. The former path
loaded eight copies of the opening and forty reply documents across six point reads and two
batches. Each current metadata and authorization round remains. The
[edit and denial case](../../services/kernel/test/content/post-page-batch.test.ts) verifies a
changed revision cannot inherit old bytes or controls. The next request reads the exact replacement.
An [Overview](../../services/kernel/test/community/character-context-http.test.ts) can use a populated
inverse list to prove individual empty ranges. Each unproved peer keeps its normal read. Count
the extra first-key seeks as well as the eliminated requests.

**Listener runs.** The first 20/s run delivered 99 correct actions. One forum visit lacked
current slow-mode information. On repeat all 100 completed. Both missed all 35 forum and 25 Wiki
milestones. Their arrival p95s were 1,577 / 1,083 ms and 1,803 / 1,289 ms respectively. The
first 60/s run issued 43, completed 35 and saw a full client at the other 57 dispatches.
The repeat issued 42, completed 36 and lost 58 to a full client. Forum and Wiki occupied
1,157 of 1,824 and 1,173 of 1,856 slots observed at these refusals. All four held readers
confirmed publication and continued to Detail.

| Offer/s | Samples | Largest gap ms | Mean / peak Normal | Samples with Normal waiters | Peak non-idle data connections |
| --- | ---: | ---: | ---: | ---: | ---: |
| 20 | 452 | 237 | 16.08 / 24 | 0 | 25 |
| 20 repeat | 439 | 261 | 19.01 / 29 | 0 | 30 |
| 60 | 181 | 252 | 23.25 / 32 | 63 | 35 |
| 60 repeat | 182 | 266 | 22.12 / 32 | 56 | 34 |

No sample saw a data pool waiter. The gaps on the listener thread alone exceed the forum
budget. They can reflect CPU contention on the host, scheduling or actual work on that thread.
The counters cannot separate these. Raising connection limits has no support here. Compare
elapsed time to process CPU on an isolated host, then price serialization, SQL and repeated
authorization on the same slow visits. Preserve the independent offer clock.
