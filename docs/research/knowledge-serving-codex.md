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
