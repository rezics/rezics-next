# Reading while people add to the index

2026-12-14 · [Serving decisions](../development/performance/product-serving.md#decisions-after-the-trials)

A reader following clues between the Wiki, a discussion and a work should be able to keep reading
when someone contributes. Two questions matter. Can the reader continue safely? Can the system serve
the next reader while the first one is still waiting?

## Providing the works

Measure [direct delivery](../architecture.md#providing-content-at-scale) from the requested
work to the first usable passage and the return to the same location. A Post already has revisions
and its document can declare a language. For a chapter based on that Post, charge one exact
read plus the Book's decisions about placement, title, language binding and consent. A manuscript
has its own source and grants. Both use the same document format. Count repeated body loads
and validation passes. Vary paragraph count and bytes independently of catalogue size.

On C, four focused cases passed in a [native Content composition](../../services/kernel/test/content/support/native-system.ts)
without a configured Search service. A [second reader](../../services/kernel/test/content/book-publish-resume-journey-http.test.ts)
saved a Chinese translation and recovered the same published bytes after the manuscript changed.
[Language selection](../../services/kernel/test/content/hosted-chapter-languages.test.ts)
kept exact older links and enforced revocation. The [metadata and removal cases](../../services/kernel/test/content/hosted-occurrence-metadata.test.ts)
kept bodies out of metadata and returned no document after removal between byte selection
and final disclosure. These checks establish direct reads in that composition. They do not
simulate an outage of a previously active Search service.

### One revision in several Books

On A, the [cross-Book disclosure test](../../services/kernel/test/content/hosted-book-page-disclosure.test.ts)
published the same private Post revision under two chapter titles. Both placements returned
identical bytes. The direct Post stayed private. Revoking one grant closed only that placement.
A source restriction then closed the remaining route, including its metadata. Measure a shared
body once per read and count the distinct placement and authorization work for each route.

The [exact reader](../../services/kernel/src/content/hosted-chapters-disclosure.ts) already uses
the Post disclosure. It decoded the body into a new object and serialized it again for each
chapter. A manuscript checked the schema and then normalized the parsed document, repeating
the validation. Both now use [the existing eight canonical texts](../../packages/document/src/snapshot.ts).
A hit compares the entire text and returns the frozen snapshot. A miss for a manuscript
validates during normalization and compares the canonical form. Cold Post normalization stays
outside the database checkout. Keep all digest, attribution, grant and final checks. A hit
cannot supply bytes in the absence of the current source read.

Run `bun scripts/performance/chapter-body.mjs` for the [document comparison](../../scripts/performance/chapter-body.mjs).
One repeated body models perfect reuse. Twelve in rotation exceed the retained set. Both
produce identical base64 and validate the digest. Three fresh local processes ran both orders
twice per policy. Cells are medians of 12 block means in milliseconds. Each block checked
1,200 one-paragraph bodies or 120 hundred-paragraph bodies. The first payloads were 275
and 19,472 bytes.

| Source | Paragraphs | Repeated, prior → shared | Rotation, prior → shared |
| --- | ---: | ---: | ---: |
| Post | 1 | 0.0504 → 0.0032 | 0.0427 → 0.0449 |
| Post | 100 | 2.582 → 0.063 | 2.656 → 2.662 |
| Manuscript | 1 | 0.0599 → 0.0021 | 0.0652 → 0.0404 |
| Manuscript | 100 | 4.689 → 0.049 | 4.749 → 2.644 |

For Post-backed chapters the rotation was slightly slower. Keep the bounded reuse and
measure the actual hit fraction before expanding it. Even saving the entire repeated
100-paragraph Post cost here would recover less than 3 ms on this machine. Price selection,
live permission checks, transport and rendering independently. This comparison excludes all
four. It cannot qualify a page turn.

### What a reader pays to turn a page

The [phone session](../../apps/web/tests/native/hosted-book-sustained-next.host.test.ts)
on B repeatedly opened chapters backed by Posts. Use a signed reader, 390 × 844 pixels,
40 ms added latency, 10 Mbit/s down and 2 Mbit/s up. The reader traversed five chapters
under 15 levels of Parts, switched language, saved a paragraph and returned after publication
changed. Score the first unobscured paragraph and four stable frames separately.

| Revision | Valid moves of 50 | Ordinary Next first / stable within 500 ms of 20 | First p95 | Stable p95 |
| --- | ---: | ---: | ---: | ---: |
| `04257d8f559a6` | 46 | 20 / 17 | 448.3 ms | 542.7 ms |
| `6f9ed1c991d6e` | 46 | 20 / 17 | 451.1 ms | 510.3 ms |
| `ae66899099f17` | 50 | 20 / 20 | 409.6 ms | 494.3 ms |

In each failed session two old-release visits failed and the last two moves were unissued.
At `6f9ed1c991d6e` the previous chapter opened at y = 731 in an 844-pixel viewport.
The Post and placement were correct. Two rows of navigation covered the text.
[Reserve their measured height](../../apps/web/src/books/reader/hosted-book-reader.tsx)
before arming saved-position restoration. Existing scroll and fragment destinations take priority.

Both old-release openings then began at y = 605.75 above the navigation at y = 702.
One placement remained in the newer release and the other had been removed. Both read the
selected versions. Withdrawal returned no body. The signed visit to the new release closed
independently of the anonymous catalogue read for saved-position recovery.

In the last run, each ordinary Next used nine Kernel requests. One fetched the Post body.
The rest were three catalogue reads including the title, one placement metadata read,
a Part path, two neighbours and the private checkpoint. The browser measured median admission
of 134.4 ms and 213.4 ms in the subsequent body request including its dependent work.
Measure the two sequential requests together before spending more on document CPU.
The [session reducer](../development/performance/models/sustained_reading.py) counts 487
non-fixture Kernel requests across the session window and one checkpoint write. Outside
the timed turns, browser counters recorded two failed server function requests and two
responses with status 400 or higher. Their causes and overlap are unknown. These shared-host
sessions have no matched control.

On the same host at `6f9ed1c991d6e`, [linked reading](../../apps/web/tests/native/linked-reading.host.test.ts)
passed 49 steps across a guest desktop and signed phone. The earlier run had expected the second
Following page to end after the four remaining new discussions. Sixteen older activities also
qualified. Check the full continuation against the native inbox while still verifying all
24 new destinations independently. After voting, Back returned the phone reader to the same
row at y = 277.375 with the vote selected. These checks cover navigation and current state.
They cannot establish throughput or a latency improvement.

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

### When equivalent filters take different paths

Two failures on C happened before the first candidate. With no additional enrolled properties,
the mixed filter returned 503 after 813 capture inputs and one frontier write. With the five
[trial properties](../development/performance/product-serving.md#filtered-catalogue-and-recovery)
and a privacy reduction, both edits and the privacy case passed. All five later filters
returned 503 on capture. Host pressure interrupted the command after it printed those results.
The refill rule cannot help before capture. Enrolling properties alone did not recover this run.

On B, the same five properties with [withdrawal tracking and restart](../development/performance/product-serving.md#incremental-catalogue-receiver)
passed all eight selected cases. Restart took 10,548 ms. The four fresh keyword reads completed
by 11,986 ms and the receipt closed by 11,995 ms. The mixed query took 363 ms to first page and
855 ms through all three pages and six Subjects. The five-property and receiver controls differ
in host and work. Keep the receiver experimental.

A user can write `tag AND (A OR B)` or `(tag AND A) OR (tag AND B)`. The previous
[planner](../../services/kernel/src/search/prepared-catalogue.ts) required a literal on the
direct AND path. It could miss the shared tag in the second form. Now each subtree proves
its necessary positive tags. AND takes their union, OR their intersection and NOT supplies
none. This keeps the full expression, including the typed exclusion. A tag found only on one
branch cannot discard another branch. Mixed kinds never use Book-only pruning.

In a finite check, two Book alternatives each required any subset of four tags. Of 256 pairs,
175 shared at least one tag. Across each of those pairs and all 81 assignments of present,
absent or unknown, definite absence of the selected tag ruled out both alternatives.
The [regression](../../services/kernel/test/search/prepared-tagged-output.test.ts) also exercises
missing types, negative branches and a Recipe alternative.

On B, repeat both edits and the privacy reduction with the five properties, receiver and
restart enabled. The worker returned in 9,174 ms. The four keyword visits completed by
10,548 ms and the receipt closed by 10,555 ms. All six [catalogue cases](../../services/kernel/test/search/freshness-recovery-user-cases.test.ts)
used the original publication. Both spellings returned the same six IDs over three full pages,
in order with exact exhaustion. Each first capture used 168 keys and four frontier writes.
Each first page examined eight candidates. The direct conjunct took 357 ms to first page
and 808 ms to exhaustion. The repeated tag took 313 and 776 ms respectively. Both openings
missed 250 ms. These single visits check equivalence, without estimating a speedup.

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

## What one listener can do

Suppose a new work connects to a performer, a translation, a game, an explanation and a community
debate. Most visitors will follow an existing connection. Each new contribution may change the
answer for many languages or Realms. Charge the writer for maintaining shared facts, the visitor
for selecting the right facts and the operator for withdrawal, eviction, correction and replay.
A set of precomputed pages for every language, permission set and Boolean expression grows with
their product. A maintained ordered relation costs entries for its actual edges and index directions.
It can still be expensive for one popular Subject. Price degree, query selectivity and concurrent
readers separately from the number of Subjects.

### Engineering comparisons

| Evidence | Transfer to REZICS | What the experiment must still establish |
| --- | --- | --- |
| [TAO](https://www.usenix.org/conference/atc13/technical-sessions/presentation/bronson) supports a fixed set of graph operations. [FlightTracker](https://www.usenix.org/conference/osdi20/presentation/shi) follows writes across read stores. | Use bounded ordered ranges, point verification and the original publication receipt. | Arbitrary AND, OR and NOT require additional candidate and absence proofs. One reader seeing a write cannot certify global withdrawal. |
| [Noria](https://www.usenix.org/conference/osdi18/presentation/gjengset) compiles parameterized reads into shared, partially maintained state. | Consider an ordered discussion interval or credit posting used by many readers. Keep private choices out. | Include cold fills, misses under eviction, change fan-out, repair and extra peak bytes. |
| [Zanzibar](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/) orders authorization changes with object updates. | Match the original identity, source epoch and policy boundary when reusing work. | Independent homes can move. A local transaction still needs current external evidence. |
| [Dapper](https://research.google/pubs/dapper-a-large-scale-distributed-systems-tracing-infrastructure/) instruments common boundaries. [The Mystery Machine](https://www.usenix.org/conference/osdi14/technical-sessions/presentation/chow) reconstructs dependencies and tests a scheduling change. | Compare plain runs with a separate traced arm. Measure overlapping waits on each visit. | A callback interval includes time waiting for the application to resume. Only a causal trace could assign the whole critical path. |

For one reusable result, let `r` count eligible reads/s, `h` be their hit fraction, `s` the work saved
per hit after revalidation, `m` additional work per miss, `u` relevant changes/s, `f` updated entries
per change, `w` work per entry and `b` repair work/s. Maintain the result only when
`r × h × s > r × (1 − h) × m + u × f × w + b` on the limiting resource. Repeat for CPU,
connection occupancy and storage traffic. Bound resident and rebuild bytes separately. A rare
complex query can justify a shared posting without justifying its own maintained answer.

### How to falsify a design

The [model](../development/performance/models/product_demand.py) accepts private native logs as
arguments and extracts numeric receipts. Without arguments it reprices the
[saved cells](../development/performance/models/product_demand.json). Keep one name per distinct
attempt. Never price incomplete visits or a failed publication crossing as a cheaper workload.

* Over the client replay and drain, [Linux scheduler counters](https://docs.kernel.org/6.13/scheduler/sched-stats.html)
  on the listener give on-CPU and runnable time. Process CPU includes the client worker and other
  threads. Missing counters leave the cell unpriced. Zero runnable time alone is inconclusive.
* For 100 delivered originals, divide listener CPU ms by 100 to obtain `D`. At rate `R`,
  one listener with 20% reserve needs `D ≤ 800/R`. Equal-cost listener equivalents are
  `R × D / 800`. These include startup work during replay and assume unchanged costs. Check
  [lost sharing with more processes](../development/performance/shared-subject-journeys.md#process-count-at-fixed-total-resources)
  before using the arithmetic for placement.
* Separately sum foreground action slot-ms inside the offer and in the drain. Their sum divided
  by 100 gives `H`. At fixed prices, mean client slots required are `R × H / 1000`. Remove all
  forum and Wiki time for an optimistic sensitivity. A browser action can issue several requests.
  This cannot estimate Normal permit demand or queue tails.
* Add `REZICS_PRODUCT_READS=1` to the [native diagnostic](../../scripts/performance/README.md#native-diagnostic)
  for the [driver observation](../../services/kernel/test/performance/support/product-reads.ts).
  It covers only forum and Wiki handlers. Report p50 and p95 per handler. For each, take the union
  `U` of outstanding SQL intervals and the remainder `G` of elapsed time. Count responses with
  `G + k × U` within the target at `k = 1, 1/2, 1/4, 1/8, 0`. Require HTTP 200 and no pending
  query. Use the independently validated arrival score for acceptance. Parallel work, callback
  scheduling and queueing can all change under intervention.
  Each dispatch also contributes one fixed operation label. Count the first transaction
  command, otherwise the first recognised relation, otherwise a clock or settings reference
  or an unclassified operation. A combined BEGIN and SET counts once. These labels and
  schema groups are two separate cuts through the same calls. Their totals must agree.
  Neither attributes the cost of a join or isolates time spent in the database.
* Use `REZICS_PRODUCT_PROFILE=1` in a separate run for the [listener stack sampler](../../scripts/performance/product-native.mjs).
  It requests a 1 ms interval. The first source with a location and the first recognized Kernel
  module along the same stack provide two classifications. Keep unclassified samples in both
  denominators. Never add the two histograms or export stack frames.

### What changed for a member

The previous mounted path checked the Thread again after the Post interval. In a complete,
uncited discussion the opening is itself one of the authorized Posts. The
[reader](../../services/kernel/src/content/reads.ts) now matches its original chain and the
Thread and Realm epochs, decides the Posts and closes the Thread in that snapshot before
loading bodies. The Realm still confirms after the transaction. Each side of private hydration
does this independently. A continuation, missing proof, intervening enrichment or denial cannot
use that shortcut.

The [denial case](../../services/kernel/test/content/post-page-batch.test.ts) revokes the
Thread after selection and requires a concealed response. At that checkpoint the count of linked
reopens across erasure fell from six to four. The [concurrent reply](../../services/kernel/test/content/conversation-activity-native-source.test.ts)
keeps the selected interval and exposes the appended reply on the next page. Both passed.

On C at 20/s the traced before and after runs delivered 100/100 with both publication checks.
The 35 forum handlers went from 14,214 to 11,992 SQL calls. Median submissions went from 403
to 339. Both p95 peaks were one outstanding forum query. The 25 Wiki handlers submitted 6,741
in each run. On the second run their p95 summed query time was 861 ms and p95 union time was
721 ms. These percentiles can belong to different handlers.

| Fraction of each observed SQL interval retained | Forum handlers within 150 ms of 35 | Wiki handlers within 100 ms of 25 |
| ---: | ---: | ---: |
| 1 | 0 | 0 |
| 1/2 | 1 | 2 |
| 1/4 | 5 | 8 |
| 1/8 | 32 | 20 |
| 0 | 35 | 25 |

Even the 1/8 sensitivity misses the 34 and 24 needed for p95 on these handler samples. This test
holds everything outside the driver interval fixed. It cannot predict the effect of a smaller
queue on every other request. The measured call reduction alone cannot justify a latency claim.

### What the interventions bought

These are the six foreground blocks on C at 20 originals/s. Plain retains the clocks and load
sampler. The separate SQL and stack runs change the measurement cost. All six held readers
verified publication and continued. The runner repeated a failed plain block. Preserve both.
The first A snapshot lacked the diagnostic module and failed at import. The corrected baseline
on A stopped **before** the offer with one workflow pending after 90 s and three
maintenance jobs enqueued. The two relay checkpoints were current. It supplies no timing.

| Saved cell | Thread close | Issued / complete | Listener CPU ms per original | Running % / runnable ms | Forum / Wiki arrival p95 ms | Mean client ms per original |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| trace1 | Separate | 100 / 100 | 44.97 | 87.86% / 2.42 | 836 / 598 | 348 |
| joined1 | Together | 100 / 100 | 48.01 | 92.41% / 2.29 | 1,019 / 761 | 518 |
| plain1 | Separate | 82 / 43 | — | 55.83% / 7.74 | — | — |
| plain2 | Separate | 100 / 100 | 47.65 | 91.51% / 5.61 | 987 / 708 | 482 |
| plainjoin1 | Together | 100 / 100 | 48.48 | 92.36% / 3.26 | 1,220 / 841 | 678 |
| samples1 | Together | 100 / 100 | 47.15 | 90.81% / 1.36 | 1,411 / 1,045 | 801 |

Running is CPU time divided by observed elapsed time. Runnable is total scheduler wait in ms.
The failed block had a 629 ms observation gap. Several remote checks overlapped. The plain pair
got slower on both arrival measurements. These runs cannot isolate a regression or a speedup.
Repeat in both orders under fixed resources before crediting a latency change.

Of 4,132 stack samples, 758 first showed the PostgreSQL driver, 585 Access and 403 Content.
By nearest recognized Kernel caller, Content accounted for 1,034, Access for 879 and unknown
for 1,228. This is a whole-block sample. Driver code can run on behalf of Content or Access.
It identifies where to instrument next. It cannot attribute statement execution on the server.

**Two independent limits.** At the plain joined cost, 60/s would need 3.64 listener equivalents
with reserve and 40.66 mean client slots, already above 32. Even eliminating every forum and
Wiki slot-ms would leave 14.03 slots. At one listener the CPU cut required is 72.49%.
These are fixed-price sensitivities. A shorter queue can also reduce the hold time of other visits.

The joined SQL trace counts 18,733 driver submissions over 100 originals for these two families
alone. Scaling only their counts to 60/s gives 11,240 submissions/s. One listener with 20% reserve
could spend at most 71.18 µs on each even if everything else were free. At 1,000/s that becomes
187,330/s and 4.27 µs. Transaction commands alone account for 2,560 forum and 1,956 Wiki calls.
Template groups count the first matching schema and cannot establish ownership of a whole join.

For a placement test, suppose each disjoint interval remains serial and crosses one remote hop.
The median forum visit permits at most 150/339 = 0.4425 ms per round trip and Wiki 100/211 =
0.4739 ms, even ignoring data access, queuing and application work. A hypothetical 0.5 ms costs
169.5 and 105.5 ms respectively. The clock measures local driver intervals. It cannot establish
the actual cost or causal dependencies of that future network.

**Placement decision.** Move the ordered range, exact keys and set verification together at the
owning home. Bind them to the initial definition and a bounded identity and version witness.
Check independent homes again before returning current results. Repeat the decision after personal
hydration. Keep erasure, denials, grants and release heads live. Count transactions, proof bytes,
listener CPU, server work and complete arrivals together. Reject a lower call count that moves
the bottleneck into an unbounded join, a write fan-out or a longer queue.

### Grouping work at the owning home

On `26472463a54b8` the signed discussion still opened the ordered range and its heads
separately. [F2](../../services/kernel/src/content/read-discussion-heads.sql) now reads up to
21 keys and their unrestricted heads on one snapshot, then reopens them after Access preparation.
Only the same checkout can use those rows for ordinary eligibility. Each side of private hydration
still checks policy, erasure, order and the Thread. Paid and exceptional chains keep exact reads.
[W1](../../services/kernel/src/semantic/adapters/context-relation.ts) reads Context and live custody
together when possible, preserving explicit grant order. Public inverse pages verify warm release bodies on their
assertion snapshot. No grant or personal result survives the page.

The [native replay](../../scripts/performance/README.md#native-diagnostic) offered 100 originals
at 20/s. The new reader includes `ec1836154dd19` and `50d2ffc31d49a`. The A candidate also
includes the fresh ID refill. Only the C run traced SQL. Each A version failed and repeated once.
Every held reader verified publication and continued. The three failure columns are disjoint.

| Saved cell | Issued | Correct within 5 s | Client full | HTTP deadline | Missing slow-mode state | Forum / Wiki on target |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| controlA1 | 90 | 60 | 10 | 29 | 1 | 0 / 0 |
| controlA2 | 88 | 55 | 12 | 32 | 1 | 0 / 0 |
| setsA1 | 95 | 75 | 5 | 19 | 1 | 0 / 0 |
| setsA2 | 90 | 64 | 10 | 25 | 1 | 0 / 0 |
| setsC1 | 100 | 100 | 0 | 0 | 0 | 13 / 5 |

On A, the first forum visit in each block lacked current slow-mode evidence. Preserve that
failure even when the Post bodies match. The candidate listener ran for 95.97% and 95.46%
of its two intervals. The runs share machines with other jobs. Keep all four unpriced.
One later console copy interleaved a phase summary. The intact original and rejoined copy
matched byte for byte. Count the original once.

Compare C with the earlier traced `joined1` cell. Forum submissions fell from 11,992 to
11,135 and Wiki from 6,741 to 6,504, a combined reduction of 5.84%. Median disjoint intervals
fell from 339 to 315 and from 211 to 194. The new arrival p95 was 625 ms for the 35 forum
visits and 479 ms for the 25 Wiki visits. These are unmatched runs. They establish the work
removed on this fixture and leave the latency effect unresolved.

**Stop treating call reductions of this size as the capacity solution.** In the new cell
`G + k × U` admits 14, 22, 27, 35 and 35 forum handlers and 5, 16, 19, 24 and 25 Wiki handlers.
Only the one-eighth and zero intervals clear both p95 thresholds in this sensitivity. Even
0.5 ms per serial remote exchange would cost a median forum visit 157.5 ms before other work.
Keep the ordered read, dependency check and construction together at the owner. Test a
bounded request per owner and observation against exact pages, including corrections and
revocation. Expanding the number of remote calls with the number of Posts fails this screen.

At 40.657 listener CPU ms per original and 251.85 mean client ms, the same prices at 60/s
require 3.049 listener equivalents with reserve and 15.11 client slots. One listener would
need 67.21% less CPU. These are sensitivities on a short run. The separate
[single-A control](../development/performance/unified-capacity.md#book-control-on-one-a)
requires 900 Details, 300 Search pages and 100 Creates per second. Neither that workload nor
the 60/s block is qualified by this replay.

### How much of the gap can fewer calls close?

A signed reader now checks the opening against the complete Post set after private
author admission. Each side of hydration still discloses the Thread and checks the
Realm. This leaves two linked point reopens. A direct account can check for an empty
role range with its preparation clock. Every nonempty range still needs full authority.
The Wiki reader checks scanned holders, live assertions and unresolved redirect identities
on one fresh snapshot for eligible warm native pages. It releases that snapshot before
waiting for a merge. Related items still need independent permission.

On C, the [single discussion journey](../../services/kernel/test/content/discussion-vote-journey.test.ts)
at `74f86c315d5ee` took 75–114 ms for twelve signed openings, with a median of 93 ms.
The located reply page reached 173 ms. These sequential visits use a different fixture.
They cannot predict the mixed arrivals below.

The [mixed replay](../../scripts/performance/README.md#native-diagnostic) ran on C at
20 originals/s with driver observation. Each block issued 100 originals. The last two
columns give the arrival p95 in ms. Other jobs shared the hosts. Keep each attempt separate.

| Saved cell | Source | Correct in 5 s | Publication and cursor | Forum calls | Wiki calls | Forum p95 | Wiki p95 |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: |
| dispatchC1 | `581b5ea68cf71` | 100 | yes | 10,918 | 6,505 | 660 | 530 |
| closeC1 | `d3c0fdd1096ef` | 100 | no | 8,392 | 6,305 | 1,135 | 1,144 |
| closeC2 | `0c883fe97295d` | 99 | yes | 8,627 | 6,304 | 1,190 | 1,030 |
| closeC3 | `d70f3b19f0b4b` | 100 | yes | 8,399 | 6,304 | 1,064 | 1,023 |

Between the control and `closeC1`, forum calls fell 23.1% and Wiki calls 3.1%.
Of the 2,726 fewer submissions, 482 were transaction controls, 141 matched the
partition table and 841 referenced a clock without an earlier matching relation.
Wiki saved 200 control submissions but its median count of disjoint intervals went
from 196 to 213. Fewer submissions alone did not shorten the observed critical path.

* Before either candidate, `1e9f6448d0055` stopped after six minutes with no current Book
  proof. No actions ran. On `closeC1` passive setup succeeded. Both publishers covered
  the write, but the guest Discovery query returned 503 about 8.17 seconds after the
  attempt. Subject and Suggest returned 200. The old probe kept only the HTTP status.
* In `closeC2`, explicit recovery still reported `current-proof` at 45.7 s. Passive proof
  passed at 67.4 s. A later successful check cannot establish which work restored it.
  Forum action 32 lacked current slow-mode advice. Its actor had a reply scheduled
  400 ms later. The trace did not distinguish a live permit transition from a failed
  dependency. Only stable advice can return the final countdown.
* On A, the [slow-mode plan](../../services/kernel/test/content/board-slow-policy-journey.test.ts)
  filtered out 8,192 rows in the permit scan. Separate digest lookups used the active-only
  index on C under the same growth check. The same test advances the clock through
  countdowns and withdraws a permit during the read.
* The diagnostic in `closeC3` counted pending bits from the two permit observations.
  All 35 pairs were clear. This cannot diagnose action 32 in a different run. A growth
  check shared the machine. The two complete blocks differ by 2,720 submissions
  (15.6%). The control met the arrival targets on 8/35 forum and 4/25 Wiki visits.
  The latest run met them on 14/35 and 7/25. Both missed p95 in both lanes.

**Capacity decision.** Keep both failed blocks unpriced. At 42.970 listener CPU ms per
original the control requires 3.223 listener equivalents at 60/s with reserve. As a
sensitivity, assign all listener CPU equally to the 17,423 observed dispatches and hold
the unit price fixed. Only 5,406 would fit the budget for 100 originals. Removing 2,726
would close the gap only if each saved about 1,087 CPU µs, over four times the assumed
247 µs. The observer counts dispatches, so this assumption needs independent timing.

The complete candidate used 40.468 listener CPU ms and 412.68 client ms per original.
At 60/s the same prices imply 3.035 listener equivalents and 24.76 client slots.
One listener still needs 67.05% less CPU. Even cutting each observed SQL interval
to one eighth leaves only 29/35 and 18/25 handlers within budget in this cell.
Stop using small statement reductions as a capacity forecast. Compare complete decisions
per owner, including transaction setup, permission preparation, result construction and
the cost of validating them again after a concurrent change.

### What happens as an author's history grows?

The [author admission check](../../services/kernel/test/content/author-erasure-admission-http.test.ts)
now gives the test manager the actions required to revoke one owner's grant through
the public command. Revoking the first reply denied admission despite a later reply
by the same author. The growth check keeps the opening fixed and verifies the advancing
upper endpoint at each scale. Creation timestamps stay immutable.

With one unrelated authored Post on B, adding 4, 16 and 64 replies to each of two
Threads charged 405, 717 and 1,123 examined rows. The chain statement accounted for
219, 555 and 961. The whole read failed the growth check. With 256 unrelated authored
Posts already present on C at `d2e1f01dc5e87`, the same additions charged 199 rows
and 106 statements at each scale, with 323, 324 and 323 blocks. Both captures at each
scale agreed. The query and growth bounds were unchanged. This establishes a bounded
sample on a populated forum. It leaves the small-population plan change open.

### When complex predicates run out of useful candidates

The [window model](../development/performance/models/search_window.py) follows the
[retained reader](../../services/kernel/src/search/useful-page.ts) for a fresh first page.
Assume a long stream and full raw windows. Each raw position independently contributes a
distinct, currently disclosable matching Subject with probability `p`. Start with `s` slots.
Spend at most three rounds and `min(600, 6s + 3)` candidates on the direct point-in-time (PIT)
path or two rounds and `2s + 2` on the prepared path. With `d` slots still empty, request up to
`2d + 1` positions. Only the final round of a fresh direct ID page uses `6d + 1`. Cap every
window at the remaining allowance and `min(200, 2s + 1)`. The first native read also caps
at 101. The earlier wide-window calculation missed the [producer's per-query cap](../../services/kernel/src/search/public-filter-consumer.ts).
That proposal could not spend the entire remainder on one refill. For each
possible binomial count, recurse on the remaining slots, rounds and budget. Charge the full
window including unused suffixes. Real end evidence, correlated duplicates, refusal at FINAL,
continuations, time, point and byte limits require separate observations.

| Reader | Slots | Minimum p for 95% fill | Fill at p = 0.30 | Mean examined at p = 0.30 |
| --- | ---: | ---: | ---: | ---: |
| Prior PIT | 2 | 33.30% | 92.19% | 7.61 |
| Last ID refill | 2 | 29.45% | 95.41% | 7.98 |
| Prior PIT | 20 | 44.18% | 46.37% | 63.96 |
| Last ID refill | 20 | 28.90% | 95.85% | 75.09 |
| Prepared | 2 | 58.18% | 57.98% | 5.53 |
| Prepared | 20 | 58.99% | 1.21% | 41.99 |

For two slots, all 32,768 direct accept/reject sequences under each rule and 64 prepared
sequences matched both recurrence outputs at p = 0.50. The TypeScript collector received
distinct synthetic identities without end evidence. For 20 slots a
[paired synthetic replay](../../scripts/performance/search-window.mjs)
of 10,000 streams at p = 0.30 filled 4,712 and 9,603 pages, examining 63.99 and 75.05
candidates on average. Each new stream used the same positions under both policies.
The [regression](../../services/kernel/test/search/retained-useful-page-unit.test.ts) checks
three windows of 41, 17 and 25, a fourth match past the former budget of nine, an unconsumed
successor, and the final check. Extra positions still count against all producer budgets.

At a constant p = 0.50 the prior and revised 20-slot paths fill 98.92% and 99.95%. Split visits equally
between p = 0.20 and p = 0.80 and the same mean yield gives 52.30% and 81.14%. Record by query shape,
language, edge degree, original kind and publication age. A mixed two-slot success is insufficient.
An exhausted stream with fewer real matches can be a correct answer. Fill is only a workload
diagnostic for streams known to have enough results.

Two alternatives remain offline. At p = 0.30 and 20 slots, requesting the maximum last window
fills 99.72% at 92.32 candidates. Growing that window to the forecast 95% quantile within
the same caps yields 96.14% at 74.75 candidates with perfect knowledge. Forecasting 0.40
instead gives 85.18% at 69.97. At p = 0.10 even the widest last refill fills only 0.58%.
Keep the fixed rule for ID order. Leave prepared results, existing cursors, suggestions and
other orders alone. The model cannot establish the cost of live disclosure or recovery.

Prefer a necessary selective posting shared by every eligible branch when the expected savings
cover maintenance. Verify that multiple properties of a relation hold on the same edge. Preserve
the canonical order, consumed prefix, current disclosure and live proof of absence under NOT.
Unknown evidence cannot qualify an exclusion. Compare identical ordered results and continuations
through edits and withdrawal before pricing extra windows or activating a new reader.

## Which work survives a change?

**Choose the protocol for a cold read first.** A new work, a correction to a popular
credit and a withdrawal can each invalidate many readers at once. A warm public page
can shorten a visit and still leave the service unable to handle its next change.
The proposed unit of reuse is an ordered set of references with its own dependency
evidence. The unit of execution is one bounded decision per independent authority
and observation. The unit of acceptance is the whole user journey.

For example, two Books can place the same Post revision at different positions. A
translation edit changes the selected text for affected readers. Moving one placement
changes one order. A vote changes a personal choice and eventually a count. None of
these requires rebuilding every Book, translation or Realm that can reach that Post.
An opening withdrawal must still hide a protected discussion before any text or
personal state leaves the service. Record both positive and absent dependencies.
A newly eligible candidate can change a first page even if every old ID still matches.

Use [Noria's partial materialization](https://www.usenix.org/conference/osdi18/presentation/gjengset)
as a guide to maintaining shared inputs and evicting unused ones. [RAMP-TAO](https://engineering.fb.com/2021/08/18/core-infra/ramp-tao/)
addresses partial visibility of transactions. Atomic visibility alone allows an old,
internally consistent result. For REZICS preserve the order of authorization and
object changes, as in the [Zanzibar design](https://www.usenix.org/conference/atc19/presentation/pang),
and check the current disclosure boundary. No external performance figure enters the model.

### Compare the alternatives on the same resource

Run `python3 -B docs/development/performance/models/decision_frontier.py` from the
repository root. The [calculation](../development/performance/models/decision_frontier.py)
at `b7c1cac3fbb30` separates three populations. All projections below hold named
prices fixed. A changed queue, hardware or hit distribution can change those prices.

**Original single-A workload.** At [750 Details, 150 ranked visits and 100 Creates](../development/performance/unified-capacity.md#book-control-on-one-a)
per second, pay for 900 Details, 300 Search pages and 100 Creates. Counting one leader
per call at the [historical 20/s holds](../development/performance/models/offer_pressure.csv)
would require 25.21, 62.54 and 15.31 simultaneous Normal permits respectively. Allow 25.6
of 32 for planning. This optimistic screen omits paid failures and retries. The historical
arm itself completed only 48/60 searches on time.

* Even free Search leaves 40.51 permits. Free Detail and Create still leave 62.54.
  Redistributing permits at those prices cannot fund either case.
* Holding Create fixed leaves 10.29 permits for reads, 11.73% of their projected demand.
  Even if Detail reaches 9 ms and Search reaches 18 ms, Create must stay within 121 ms
  before skew or fallbacks. Reprice the complete write, both publishers and retries.
* A new grant of service to a hot reader can take capacity from publication.
  At 105 births/s a 30 s pause leaves 3,150 unsettled births **per family**. To clear
  them in 60 s after unpause with another 10 s lost to startup, each family needs
  (3,150 + 6,300) / 50 = 189 settlements/s while active. This is a recovery scenario.
  Check the oldest outstanding receipt, physical acknowledgement and independent guest reads.

**Seven journeys on C.** The measured `closeC3` block spent 4,046.75 listener CPU ms
per 100 originals. At 60/s one listener with reserve allows 1,333.33 ms. Suppose a
single replica fills the first discussion interval once for 35 visits and each of
[three Wiki contexts](../../scripts/performance/character-journey.mjs) once for 25 visits.
This gives at most 34 and 22 subsequent hits for those keys, even with zero eviction
and no invalidation. Let s be listener CPU ms saved on a hit after live validation.
The required saving is

```text
34 × s_forum + 22 × s_wiki ≥ 2,713.42 + extra fill, maintenance and recovery CPU ms on this listener
```

That requires at least 48.45 ms per ideal hit on average, or 79.81 ms for the forum
alone. This is an inverse requirement. No measured exclusive CPU share establishes
that so much work can be removed. Record separate worker and database charges.
The Wiki fixture has no discussion entries. It demonstrates no cross-surface Post hit.

Four balanced listeners with a 10% allowance for skew would spend 0.668 of the busiest
core at 60/s, leaving 8.02 CPU ms per original for added dispatch or lost sharing.
The shared issuer would use 24.76 of 25.6 planned client slots. At 120/s this becomes
1.335 cores on the busiest listener and 49.52 client slots. The original arrival targets
failed even at 20/s. Compare four listeners as a control for queueing only. The earlier
[fixed-resource trials](../development/performance/shared-subject-journeys.md#process-count-at-fixed-total-resources)
lost sharing. Track duplicate leaders and preserve every admission cap.

### Why the size of a repair matters

**Proposed single-A protocol.** Reuse the [hypothetical service budget](../development/performance/unified-capacity.md#a-falsifiable-budget-for-the-replacement)
and [permit replay](../development/performance/models/book_schedule.py). Keep every
fast path the same. Let f be the fraction of affected calls per route, and r the extra
cost per affected call as a fraction of the old slow surcharge. Hold f × r at 0.005.
All rows therefore cost 24.96 Normal permits on the mean model. Compare contiguous
bursts in route order over 63,000 originals, 60 s, two listeners, 150 virtual users
and placement seeds 27–29. The finite replay rounds counts down and costs up. The
ranges below include all three seeds.

| Affected calls | Surcharge on each | Peak clients | Lost originals | First Search within 200 ms of 9,450 |
| ---: | ---: | ---: | ---: | ---: |
| 0.5% | 100% | 150 | 5,780–5,864 | 8,478–8,495 |
| 5% | 10% | 150 | 4,867–5,185 | 8,329–8,401 |
| 25% | 2% | 150 | 1,031–1,337 | 8,525–8,694 |
| 50% | 1% | 42–46 | 0 | 9,450 |
| 100% | 0.5% | 30–34 | 0 | 9,450 |

This changes the concentration of work. It gives no reason to manufacture additional
misses. The replay models permits and client slots, assumes every issued result is
correct and counts late completions separately. Even the final row on seed 27 had
8 late Details, 9 late ranked visits and 6 late Creates. No row qualifies a release.

If **every** route must sustain the extra work continuously, the inverse resource
screen allows a common r of only 0.5951% with reserve or 1.5470% at saturation, for
either two or four listeners. These fractions apply to the specified surcharge vector.
Actual repairs can have a different mix of CPU, I/O and lease time. Compare measured
vectors against each resource separately. A full recomputation behind a rarely missed
cache has no such bound. A cold or withdrawn item must retain a safe path to an exact
answer, explicit preparation, or refusal. Charge every refusal to the original offer.

### Can the same posting budget fill more ordered pages?

Run `bun scripts/performance/ordered-candidates.mjs`. The [offline experiment](../../scripts/performance/ordered-candidates.mjs)
uses the [Kernel iterator](../../services/kernel/src/search/useful-page.ts), including
its refill limits, actual consumed positions and first unconsumed useful successor.
The source, order, retained execution and eligibility oracle are synthetic. This measures
candidate work. It cannot measure physical posting visits, publication, latency, real
cursor custody or withdrawal correctness.

A catalogue has 1,000 unique ascending IDs, one winner every ten positions and a page
of 20. A mandatory positive tag is exact for 80 winners and uncertain for 20. Retain
all positives and **all uncertain IDs** in original order, then decide the full predicate.
Rotate the evidence through every offset. Every simulation checks the exact prefix
and the unconsumed next winner. A short page in this long stream must signal preparation.
Across the two experiments the iterator ran 78,000 times.

First, move only the location of the uncertain rejects. For 140 such rejects the
candidate set always contains 240 entries, of which 100 qualify. No winner moves
between the even and clustered variants at a given offset.

| Uncertain rejects | Placement | Filled direct ID pages / 1,000 | Filled prepared pages / 1,000 |
| ---: | --- | ---: | ---: |
| 900 | All retained | 0 | 0 |
| 140 | Even | 1,000 | 0 |
| 140 | Clustered | 790 | 699 |
| 60 | Even | 1,000 | 1,000 |
| 60 | Clustered | 950 | 788 |

The prepared allowance can benefit when rejects cluster far from most openings.
Average selectivity cannot price an ordered prefix. Dropping every uncertain candidate
gives an incorrect top 20 on all 1,000 offsets in every first-experiment variant.

Second, keep the 140 uncertain rejects and 20 uncertain winners. Add 20 known tag
matches that fail another condition. Compare equal counts of pre-publication checks.
Spread selects midpoints of equal slices of the sorted unknown list. Density checks
one ID from the block with the most remaining uncertainty, breaking ties by earliest
block and taking the last ID in it. Only unknown positions are visible to the scheduler.
A check can reveal a positive. No plan gets the oracle's answer in advance.

| Checks of 160 | Clustered, direct spread / density | Clustered, prepared spread / density |
| ---: | ---: | ---: |
| 0 | 795 / 795 | 692 / 692 |
| 40 | 846 / 900 | 698 / 692 |
| 80 | 1,000 / 1,000 | 732 / 745 |
| 120 | 1,000 / 1,000 | 814 / 951 |
| 160 | 1,000 / 1,000 | 1,000 / 1,000 |

Each count is per 1,000 openings. Density uses 50-ID blocks here. At 120 checks,
25 and 100 IDs give 916 and 950 prepared fills. With evenly spaced uncertainty, both
schedules already fill every prepared opening at 80 checks. Equal numbers of checks
can have different costs on disk. Keep density as a challenger and measure the
distribution of unresolved IDs before the Kth distinct eligible result. A high overall
posting hit rate or one favorable block width cannot select this policy.

### The first architecture decision

Start with one authenticated discussion, one corrected Character credit, and one
filtered result that gains a winner. Keep the existing writer and exact readers as
references. Price the following changes independently.

1. At the responsible owner select a bounded ordered interval and its dependency
   versions together. For the first discussion window use the opening and 20 replies.
   Carry placement, parent, revision, digest, owner epoch and boundary evidence. For
   a credit retain the statement, direction and qualifying role before grouping by work.
   Resolve a local pin independently. Preserve the original release and reader identity.
2. Reuse verified immutable components across compatible visits. On a change, recompute
   only the affected dependency set where completeness is provable. A new earlier key
   requires checking range membership again. If the bounded proof cannot close, retain
   the existing exact fallback and charge it. Keep authorization, erasure, purchases,
   private choices and a fresh close after hydration. Never return a stale positive
   while a worker catches up.
3. For Search, begin with an all-Book ID-ordered predicate whose every alternative
   requires the same literal tag. Retain exact postings plus uncertain cases. The
   [existing marker](../../services/kernel/src/search/book-keyword-pruning.ts) applies
   under its own Book identity proof. Any new sparse list of uncertified IDs needs
   writer coverage of the entire physical generation. Missing legacy coverage must
   preserve candidates. Recheck the original predicate including same-edge qualifiers
   and exclusions on a stable cut. No negative result follows from an unknown.
4. Stop on any mismatch in IDs, ordering, evidence, Next, receipt, withdrawal or
   authorization. Pause one publisher, withdraw the opening or credit during hydration,
   insert a new winner before the cursor and deliver an older change last. Compare
   both directions of change and the resume path. Measure the work of every losing
   attempt and the cost per invalidated reference at increasing degree.

**First falsifier.** On fixed resources compare current execution and bounded decisions
in both orders, with shared result reuse disabled. Count exclusive listener CPU, owner
CPU, database lease time, publication and queue time separately. Keep the same actors,
arrivals and independent result oracle. Then vary shared selection and placement one
at a time. If eligible computation costs less than the required saving even at free reuse,
drop that route as the capacity solution. If a cold miss still needs a whole traversal,
measure its burst cost before scaling the experiment. None of the simulations enables
a new production read path.
