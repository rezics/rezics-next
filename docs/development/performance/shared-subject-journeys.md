# Shared Subjects and independent user journeys

A contributor can cite a Character, link a work and share the direct URL before a community exists.
A Realm may adopt the existing Subject and start a discussion. A second Realm can use a different
Context. Neither adoption creates a new Character or transfers authority over Global statements.
Count a new translation as a language selection where appropriate. Distinct works, adaptations,
editions and characters keep their own identities. The same checks apply across books, games, film and music.

This record links the [acceptance cases](../../goals/performance.capabilities.md),
[release gates](../../goals/performance.md#acceptance) and
[compared alternatives](neon-proposals.md). Preserve the excluded alternatives and their reasons.
Engineering trials below use synthetic readers. The mix is provisional. No live delivery deadline is
assumed for forum posts.

Use the [measured work and replacement budgets](unified-capacity.md) to screen designs before
increasing load. The [Character and adoption observations](character-journeys.md),
[production Web visits](web-visits.md) and [posts and reactions](posts-and-reactions.md) cover separate workloads.

## What to measure

| Case | Observable result | Owner and failure to reject |
| --- | --- | --- |
| W1, W2 | Direct entry, links, sources and history before a Realm exists, two independent adoptions, one approved correction and separate withdrawals | Semantic, Community and Content. Reject copied Subjects, moving the original URL, a proposal displayed as fact, stale citations, lost local selections or a hidden source in a public result. |
| F1, F2 | First eligible feed, next page, selected reply in context, Back, new post, reply and edit | Content and Library. Separate the receipt from another visitor's first eligible read. Reject missing or duplicated posts, reordered pages, disclosure changes or broken retry. |
| R1 | Local vote feedback, acknowledged change, private readback, cleared choice, public count and drain | Content and Web. Preserve enabled kinds, lost response replay, per-viewer state and the existing Following failure contract. Time a stalled projection separately. |
| J1, J2 | Early input, Traditional Chinese composition, known title with and without filters, correct edition and return | Web, Search and Semantic. Check the final target, focus and scroll. Reject a missing winner, leaked cursor, concealed result or lost input. |
| J3, J4 | Selected chapter bytes, navigation, saved paragraph and reopened position | Content, Library, Access and Web. Separate acknowledgement, owner read, fresh session and rendered paragraph. Reject stale permission, changed revision, crossed accounts and lost saves. |
| J5, J6 | Draft, preview, publication, later private edit, discovery and compensation | Content, Semantic, Command and Search. Charge writes, retries, indexing, refresh, repair and backlog. Require exact replay and immediate withdrawal. |
| J7, J8 | Return after authentication, private activity, notifications and selective public citations | Accounts, Content and Web. Keep the existing integrated walk and exposure gates. Preserve private siblings, language and user state. |
| M1 | Independent, concentrated and unrelated arrivals during publication, editing and replies | Performance and the participating owners. Reject a gain bought by a failure elsewhere. Count background work and all original arrivals. |
| C1, C2, C3 | Public latency, Book capacity, publication stability, growth, placement and outstanding cost evidence | Keep the independent [workloads](../../goals/performance.md#workloads-and-scoring) and [cost audit](../../research/performance-cost-audit.md). A small working set cannot qualify the deployment. |

Use X and Reddit for post browsing and discussion tasks, Wikipedia and Fandom for source verification
and connected entries, and Open Library, Libby and Kobo for choosing an edition and returning to the text.
These comparisons specify tasks. There is no competitor latency measurement in this record.

## One Character, two adoptions

On C, the initial visitor in `mxjicmxw-02221dbd` opened the cited alias "Baoyu" on
`/zh-Hant/subjects/01a26716-d671-74ba-836f-567963286da6/賈寶玉`. Statement
`70eae785-425a-8df9-9418-5679776f30b8` cites the
[Wikisource catalogue](https://zh.wikisource.org/zh-hant/%E7%B4%85%E6%A8%93%E5%A4%A2%EF%BC%88%E7%A8%8B%E7%94%B2%E6%9C%AC%EF%BC%89/%E7%B4%85%E6%A8%93%E5%A4%A2%E7%9B%AE%E9%8C%84)
and Work `01a26716-d6ab-770b-8eb3-7c15cce71645` links back through `schema:character`.
These are disposable test identities. The mounted Kernel assertion checks the Subject and links. The URL
is the expected Web route and needs a separate browser visit.

[The reuse case](../../../services/kernel/test/community/character-reuse-http.test.ts) repeats on a
new database in C `mxjk0klz-e439b398`, revision `fcfc98c952538`. It holds the Character fixed across
both adoptions inside each run. The directory now returns the title from the final allowed Realm head,
after checking both the head and the adoption again. This avoids an extra Realm visit. The directory
grows by one visible result at each step. Each row covers 12 successful samples per run and operation.
With 12 samples the nearest-rank p95 and p99 are both the maximum.

| Adoptions | Direct SQL, both | Direct p50 / max ms, before → after | Directory median SQL | Directory p50 / max ms, before → after |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 18 | 8.17 / 9.43 → 8.95 / 18.99 | 17 → 17 | 3.59 / 8.91 → 3.77 / 7.95 |
| 1 | 18 | 8.13 / 9.71 → 7.80 / 10.02 | 62 → 37 | 15.96 / 20.33 → 10.08 / 22.80 |
| 2 | 18 | 8.22 / 20.99 → 7.19 / 9.89 | 107 → 57 | 16.30 / 19.59 → 9.22 / 10.25 |

In one correction a proposal took 38.21 ms and 53 SQL calls. The contributor's attempt to approve it
was refused. Review, list and adoption by the Global authority took 150.08 ms and 270 SQL calls. The first
three visits after approval completed in 21.21 ms (Global), 27.58 ms (inherited) and 31.76 ms (local).
Only the first two selected the correction. The prior citation and local choice survived. The Character
advanced from revision 3 to 6, the Work stayed at 1, both publication heads remained and five events
were added. Worker settlement took another 2.29 s. Three verified views do not establish the total
number of dependent pages in a larger graph. The [withdrawal case](../../../services/kernel/test/community/character-reuse-source-http.test.ts)
also checks the source while the worker is paused. The remaining Realm and original Subject survive
withdrawal of the other adoption.

## Reading and withdrawal

The [private reader](../../../services/kernel/src/library/README.md#private-hosted-reading-and-checkpoint-pagination)
must keep the account lock and active home on each visit while releasing the connection during the Content
read. Reading only the authority fields removes three redundant account statements from a point resume.
On B at `e211d3fb9cd0c`, native run `mxjjxtsg-b43da6ef`, the
[growth test](../../../services/kernel/test/library/growth-hosted-reading.test.ts) found four examined
rows, six statements and 16 blocks at each of 256, 1,024 and 4,096 neighbouring accounts. Adding the
first, deep, tied and exhausted checkpoint selectors to that point read gave 49 rows and ten statements
throughout, with 38, 38 and 45 blocks as checkpoint count grew independently.

A text output alias changed the sort order of numeric checkpoint sequences. With 106 mutations the old
page started at 99 and placed 9 ahead of 89. The repaired reader starts at 106. The comparison below
uses equal digit widths so every control and candidate page contains the same 21 full addresses.
Native C run `mxjjbeqp-b38f4ef2` on `4973fb8b5d0c3` compared the selector from
`32c29d0557f3a` and the new indexed ranges in one migrated database. At each scale, 100 alternating
pairs per cursor used the same connection and checked every row. All 1,600 queries returned the expected
page. Blocks include the index and heap touched by the statement plan.

| Checkpoints | First page p50 / p95 / p99 ms, original | First page p50 / p95 / p99 ms, indexed | First page blocks | Deep p95 ms, original → indexed |
| ---: | ---: | ---: | ---: | ---: |
| 256 | 0.818 / 1.048 / 1.257 | 0.736 / 0.970 / 1.371 | 10 → 3 | 0.597 → 0.769 |
| 4,096 | 7.548 / 10.908 / 11.972 | 0.751 / 1.086 / 1.357 | 111 → 4 | 0.563 → 0.717 |
| 65,536 | 119.906 / 121.747 / 121.999 | 0.932 / 1.243 / 1.347 | 1,772 → 4 | 0.586 → 0.767 |
| 131,072 | 243.020 / 255.711 / 258.873 | 0.901 / 1.261 / 1.446 | 3,543 → 4 | 0.591 → 0.748 |

Only the first-page selector at 131,072 checkpoints exceeded a 100-fold p95 reduction in this trial.
The deep case had only 99 older rows and paid extra planning cost. This isolates the selector. Owner
admission, metadata, opening the body and scrolling to the saved paragraph have separate costs.

The same alias issue could simulate a missing withdrawal between positions 9 and 10 or 99 and 100.
The [privacy log](../../../services/kernel/test/semantic/growth-privacy-reduction-page.test.ts) checks
those boundaries, the last four positions, exhaustion and a real missing entry. C measured 20 examined
rows, 11 statements and 30, 33 and 33 blocks at 256, 1,024 and 4,096 reductions respectively. A real
gap still withholds the projection.

### Citing an exact revision from a private notebook

In J8 a contributor creates a public Character and a private notebook, then selects
a revision for publication. A separate reader keeps personal writing and publishes
a citation to that revision. In each of two orders grow siblings from one to eight
and saved revisions from two to eight. Keep outline size fixed. Exercise guest and
reader views before and after withdrawal. A public citation may load the selected
citing body only. The private head, sibling identities and other notebook must stay
concealed. The [196 slots](models/knowledge_visits.py) include expected denials.

The [first A result](models/knowledge_first.csv), `mxk9umqm-ecc9a017`, issued 196
requests. Of 184 correct responses 183 took at most 250 ms. All 30 expected
concealments passed. Issued p50/p95/p99 were 19.41/1,908.23/1,918.21 ms. Correct
responses alone took 18.91/40.86/77.41 ms. During the calls the application issued
8,437 statements and Auth issued 999. The fixture did not run the link projection
worker. All 12 public Character reads returned 503 at the initial projection wait.
Treat the whole journey as failed and charge worker work on the next offer.

All 24 plain versus citing pairs completed. A plain read selected twice and a citing
read selected four times, with only one body each. The median premium per group of
four pairs was 32 submissions and 9.33–17.50 ms. Each withdrawal's next exact read
returned the expected denial 4.09 / 3.72 ms after acknowledgement. The next citing
response was redacted after 25.67 / 21.69 ms. These are upper observations from
serial requests. The latest private head and independent note still opened. Discovery,
cross-account erasure, browser interaction and larger populations remain separate.

The [next A observation](models/knowledge_active.csv), `mxkh35sv-49af3c8f`, kept
all 196 positions and ran the Links relay on a separate pool. Its 2,579 statements
were additional to 8,437 application and 1,036 Auth statements. Exactly the same
12 Character requests failed at the initial projection wait. Issued p50/p95/p99
were 26.00/1,910.58/1,922.35 ms. Of 184 correct, 183 met 250 ms. All 30
concealments and 24 citation pairs passed. Citation cost another 32 submissions
per request and 10.52–24.34 ms at the group medians. Exact denial followed the
two withdrawals by 5.73/5.59 ms and the redacted citation by 34.47/38.14 ms.

The [third A offer](models/knowledge_relay.csv), `mxkpafk5-45187df1`, supplied
the Context relation repair callback. The relay paid 2,534 calls and the same
12 public Character reads still failed. Running the right consumer on the
fixture template cannot advance the isolated application's checkpoint.

At `20dbe4ead5069`, A `mxkqbyxl-e3f5078f` took the worker connection from the
[application clone](../../../services/kernel/test/content/support/native-system.ts)
and kept a separate pool. The [196 planned visits](models/knowledge_clone.csv)
all completed correctly within 250 ms at 16.74 / 59.19 / 160.54 ms, including
the 12 public Character reads and 30 expected concealments. The native exit was
zero. Count 8,310 application and 154 Auth calls in the slots and 603 observed
worker calls. Shorter waits also change background exposure. This fixes the
experiment and establishes no production speedup.

The 24 citation pairs still cost 32 more submissions each at the group medians.
Median time differences ran from −2.93 to +20.99 ms. Withdrawal to the next
exact denial took 3.57 / 3.46 ms. Redaction followed after 20.43 / 18.78 ms.
Keep a new writer's private draft, sibling identities and unrelated notes out
of the public payload. Browser use, larger populations and member erasure
remain separate.

Run `python3 knowledge_visits.py ARTIFACTS --stages` from the models directory
for stage counts. To score, supply `--native-exit` with the recorded exit
instead. The default output includes growth comparisons, failed positions and
private and public costs. Require the exit and all slot proofs together.

### Growing a private notebook around a public citation

B `mxkwesn2-e6d6394f` used `cdb3143d4867` and an isolated mounted observer.
The command exited zero. The transport failed on cleanup. The terminal receipt and
a byte-identical recovery of the bound artifact established completion. The outer run
cost 146.84 CPU seconds in 466.37 s with 6,241 MiB peak memory, including preparation.
Do not charge that interval to a reader.

All [602 original requests](models/private/mxkwesn2/notebook_slots.csv) completed
correctly within 250 ms at 14.44 / 33.94 / 77.66 ms. This includes 553 reads,
49 writes and 68 expected concealments. The [request groups](models/private/mxkwesn2/notebook_groups.csv)
paid 9.85 s foreground service and 4.97 process CPU seconds, 25,945 application
and 335 Auth submissions. Reweighting the previous A means predicted 11.8 s,
8.46 CPU seconds, 25,628 and 307 respectively. The submission estimate missed by
1.22% on the application alone. The CPU price did not transfer.
[Whole-run counts](models/private/mxkwesn2/notebook_totals.csv) include 26,874
application, 3,472 Auth, 1,445 worker and 431 diagnostic submissions. The native
observation took 31.37 s including 18.28 s of setup. Worker time can overlap.

Every one of [144 pairs](models/private/mxkwesn2/notebook_pairs.csv) in both orders
added 32 submissions and two exact checks with the same single public body lookup.
The citing minus plain differences were 8.79 / 15.38 / 27.27 ms. Keep the original
citation, the selected public bytes and the last visibility decision. After withdrawal
the very next exact access was denied in 3.58 / 3.10 ms and the citation was
[redacted by 18.65 / 36.28 ms](models/private/mxkwesn2/notebook_withdrawal.csv).
These serial clocks include intervening reads.

The population fixture adds private rows with constraints active, then uses five
mounted append commands and six private saves. A synthetic structural baseline
cannot price thousands of individual edits. At visible limit one, outline still
requests up to 129 child candidates. Only 65 were available at 64 siblings.
For the other order hold siblings at 128. Each observation below returned 129
candidates and paid 11 application submissions. Medians use three visits after a
separate calibration. The [45 plan probes](models/private/mxkwesn2/notebook_plans.csv)
replayed observed binds after each cell. Root buffers include descendants. A fresh
custom plan cannot prove which prepared plan served an earlier request.

| Retained revisions | Median outline ms | Outline blocks | Execution ms | Exact history rows |
| ---: | ---: | ---: | ---: | ---: |
| 64 | 5.363 | 670 | 0.386 | 2 |
| 128 | 5.323 | 803 | 0.444 | 2 |
| 512 | 6.376 | 1,601 | 1.008 | 2 |
| 4,096 | 9.249 | 9,045 | 4.094 | 2 |

The opposite order at 128 revisions gave 5.90, 5.94 and 5.82 ms for 128, 512 and
4,096 siblings. At 4,096 of both, 5.76 ms and 535 blocks. Both 128/128 controls
matter. History-dependent work can hide behind a fixed query count and zero
sequential scans. Test an exact current-head lookup per placement while keeping
the outer page limit after the joins. Reject lost titles, premature truncation,
incorrect continuation or a similar slope on the new query.

All [28 auxiliary actions](models/private/mxkwesn2/notebook_preparation.csv)
completed. The small third account took 1,560 ms for deletion and 108 ms for
Knowledge disposition with 21 pages including a replay and 62 units found. The
surviving public bytes, detached authors and independent notebook remained correct.
This covers neither erasure at the largest population nor the full site workflow.
Reproduce with `python3 notebook_growth.py ARTIFACTS/j8-growth.json OUT`.
Require the native receipt, teardown and deadlines in addition to capture coverage.

### Rejecting a forced join order for every notebook

B `mxkxsx44-b1d9d960` forced a document lookup and then the exact current
revision lookup for each placement. The [same 602 originals](models/private/mxkxsx44/notebook_groups.csv)
passed within 250 ms, including all 68 concealments. p50 / p95 / p99 were
15.63 / 39.39 / 64.88 ms compared with 14.44 / 33.94 / 77.66. The 144
citation pairs still added 32 calls. All [49 writes](models/private/mxkxsx44/notebook_writes.csv)
completed but foreground attribution changed from 3,212 to 3,042 application
and 74 to 69 Auth calls. Give the read change no credit for that movement.
The [whole observation](models/private/mxkxsx44/notebook_totals.csv) charged
26,712 application, 3,600 Auth, 1,660 worker and 557 diagnostic submissions,
including 126 added probes. The wrapper used 150.27 CPU s over 470.72 s
and peaked at 6,236 MiB.

Compare the [two plans](models/private/mxkxsx44/notebook_comparisons.csv)
in both orders on the same snapshot per cell. At 128 siblings and 4,096
revisions, lookup work fell from about 8,703 to 387 rows examined.
The [paired saving](models/private/mxkxsx44/notebook_deltas.csv) was 8,506 blocks
and 3.44 / 3.33 ms of execution. Yet the mounted median only changed from
9.25 to 9.14 ms across the two runs. At the earlier 128/128 cell, the new
[document scan](models/private/mxkxsx44/notebook_scans.csv) discarded 8,643 rows
across 129 loops. Overall work grew from 523 to 9,030 rows and 22 to 611 blocks.
Keep the original implementation. A smaller dense prefix with one lookahead
and the existing sparse resume rule remains unmeasured. No production query or
write was changed. To reproduce, run the growth reducer above first, followed
by `python3 notebook_prices.py ARTIFACTS/j8-growth.json OUT --baseline-slots private/mxkwesn2/notebook_slots.csv`.

## Equal-rate interference around a shared Subject

The [mounted schedule](../../../services/kernel/test/performance/shared-subject-http.test.ts)
measures the time from each original arrival through the answer and its correctness checks.
Each lane offers four actions/s for three seconds. Run two orders. Keep the same two member
accounts for voting. A vote is a private action and readback on the ordinary post page. Use
either the current discussion or an unrelated target. For the last two phases also schedule
one chapter release, reply and cited correction at 750 ms. These are synthetic interference
observations on B with workers, elevated write limits and no OpenSearch. The provisional
late thresholds are 250 ms for ordinary arrivals and 1,000 ms for those extra writes.

All three complete pairs returned correct answers for all 588 original actions with no missing
arrivals. The [model inputs](models/shared_demand.csv) retain the two orders and worker drain
separately. Times in the last column are p50 / p95 / p99 in ms at `54f427599a6ee`.
The other two revisions are `364faf842524a` and `432d1de63f177`, in that order.

| Action | Originals per pair | Late, first / second / third | Third pair ms |
| --- | ---: | ---: | ---: |
| Following | 84 | 10 / 5 / 3 | 109.1 / 212.9 / 329.3 |
| Post page | 84 | 4 / 6 / 4 | 112.7 / 179.6 / 493.7 |
| Character | 60 | 0 / 1 / 0 | 28.9 / 74.5 / 138.2 |
| Related work | 60 | 5 / 4 / 4 | 47.3 / 363.9 / 642.5 |
| Chapter | 60 | 33 / 41 / 5 | 174.7 / 325.1 / 601.2 |
| Resume | 60 | 21 / 9 / 5 | 174.5 / 529.4 / 792.2 |
| Vote and private readback | 168 | 55 / 52 / 52 | 226.2 / 460.6 / 731.9 |
| Cited correction | 4 | 4 / 4 / 2 | 567.2 / 1601.2 / 1601.2 |
| Chapter release | 4 | 4 / 2 / 2 | 642.0 / 1436.8 / 1436.8 |
| Reply | 4 | 2 / 2 / 2 | 548.8 / 1169.2 / 1169.2 |

| Active lanes in third pair | Offered | Late | p50 / p95 / p99 ms |
| --- | ---: | ---: | ---: |
| Forum only | 24 | 0 | 96.3 / 129.6 / 130.5 |
| Encyclopedia only | 24 | 0 | 37.6 / 62.5 / 62.7 |
| Reading only | 24 | 0 | 146.1 / 206.2 / 211.0 |
| Votes only | 24 | 4 | 211.6 / 315.5 / 357.1 |
| Forum and votes on the same thread | 48 | 5 | 146.8 / 286.2 / 345.9 |
| Forum and votes elsewhere | 48 | 4 | 121.7 / 288.6 / 339.0 |
| Four lanes, same Subject | 96 | 10 | 134.3 / 308.9 / 435.2 |
| Four lanes, separate Subjects | 96 | 8 | 132.0 / 297.7 / 462.8 |
| Same Subject plus simultaneous writes | 102 | 24 | 176.4 / 731.9 / 1436.8 |
| Separate Subjects plus simultaneous writes | 102 | 24 | 166.1 / 642.0 / 1380.2 |

For each release phase below, the first pair of numbers covers the same Subject and the second
covers distinct Subjects. Show both orders in ms. Readback is the additional time from the
acknowledgement through the first eligible read, including the read itself.

| Action | Same, ACK | Same, readback | Separate, ACK | Separate, readback |
| --- | ---: | ---: | ---: | ---: |
| Reply | 772 / 335 | 288 / 212 | 230 / 839 | 263 / 327 |
| Publication | 1159 / 440 | 276 / 190 | 470 / 1086 | 171 / 292 |
| Correction | 1545 / 416 | 52 / 17 | 548 / 1471 | 17 / 16 |

On the latest pair, vote queue time was 0.1 / 3.2 / 204.7 ms, request to ACK was
58.5 / 151.0 / 326.5 ms, and personal readback took 156.9 / 248.2 / 552.7 ms.
Do not sum percentiles. Votes account for 52 of the remaining 79 late actions.
[The dedicated reaction trial](posts-and-reactions.md) owns local feedback, deliberate lag,
lost responses and convergence. Both release placements had 24 late actions out of 102.
Worker drain took 1,047 / 1,142 ms for shared and 1,040 / 839 ms for separate placement
in the two orders. Delayed and maintenance queues have separate custody. These timings do
not establish peak capacity, a process speedup or equivalence at other rates.

### Incomplete comparisons

The earlier `mxjos70r-2efc937a` lost both orders in host preparation, leaving all 588 unissued.
B `mxjpsaph-92fd6453` used the parent `dcdaea7267871` under high pressure. An unissued
clear can leave a real vote. The prior check still required zero after drain and stopped
the forward schedule twice. Preserve the retry separately. No unobserved phase earns credit.

| Attempt | Planned | Unreached | Unissued in reached phases | Failed | Late | Timely |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Forward | 294 | 51 | 17 | 4 | 160 | 62 |
| Forward retry | 294 | 150 | 2 | 0 | 99 | 43 |
| Reverse | 294 | 0 | 2 | 0 | 169 | 123 |

Do not attribute the difference to one source change. The revised driver retains skipped
ordinals, reads each account privately after drain, and checks the public count against their
actual choices. A lost reply stays failed even if the private read resolves the outcome.
Charge the additional two private and one public observation separately. A disagreement
still fails the run after the remaining phases are recorded. The following A run uses this accounting.

### First and second release on A

Run `mxjxmzdy-3b97fc1c` used `59db2b7c6db50` on A. Its private comparison switched
the opening shortcut, current Post metadata reuse, Commerce buyer query and two counter
layers together. Reference restored those four earlier paths. Both kept the current
encrypted cursor, Realm, credential, worker and coverage rules. One Kernel at a time,
fresh native databases, synchronous durable commits, order reference / candidate /
candidate reversed / reference reversed. The issuer used the same ten phases and
thresholds as above. Each arm has two directions. Elevated write limits and the
omitted OpenSearch still exclude a capacity claim. Two preceding launcher failures
were local missing dependencies and a missing binary. Neither selected a host or
issued traffic. Each left 1,176 M1 actions and 72 timed F2 pages unissued, plus
10 F2 trace requests, outside the successful launch below.

Both arms returned all 588 correct actions and all 844 handler responses. Nothing
failed, went unissued or remained unfinished. The [action ledger](models/combined_actions.csv)
counts original arrival to completed check, including any queue. Each arm also
confirmed all fourteen vote outcomes after drain with 42 additional checks.

| Actions per arm | N | Reference late | Candidate late | Reference p50 / p95 / p99 ms | Candidate p50 / p95 / p99 ms |
| --- | ---: | ---: | ---: | --- | --- |
| Without simultaneous writes | 384 | 3 | 0 | 120 / 209 / 249 | 115 / 175 / 196 |
| During release phases | 204 | 48 | 60 | 151 / 895 / 1,548 | 185 / 987 / 1,587 |
| All | 588 | 51 | 60 | 128 / 494 / 1,202 | 125 / 545 / 1,290 |
| Following | 84 | 5 | 4 | 90 / 265 / 480 | 86 / 243 / 509 |
| Post page | 84 | 5 | 6 | 97 / 280 / 590 | 102 / 309 / 632 |
| Character | 60 | 0 | 0 | 22 / 92 / 244 | 25 / 65 / 185 |
| Linked works | 60 | 5 | 5 | 41 / 294 / 544 | 41 / 386 / 590 |
| Chapter | 60 | 5 | 8 | 152 / 474 / 818 | 161 / 459 / 694 |
| Resume | 60 | 6 | 8 | 146 / 494 / 703 | 143 / 545 / 751 |
| Vote through personal readback | 168 | 20 | 22 | 167 / 668 / 1,202 | 151 / 556 / 1,290 |
| Cited correction | 4 | 2 | 4 | 774 / 1,911 / 1,911 | 1,041 / 2,055 / 2,055 |
| Chapter release | 4 | 2 | 2 | 654 / 1,720 / 1,720 | 970 / 1,899 / 1,899 |
| Reply | 4 | 1 | 1 | 448 / 1,340 / 1,340 | 706 / 1,587 / 1,587 |

**Order matters.** Across both versions, 65/204 actions were late in shared release
phases and 43/204 with separate Subjects. The first release phase in each direction
lost 90/204 and the second lost 18/204. Both placements came first twice. The first
release lost more in all four runs. Placement moved with direction. These observations
do not separate cache state, first use of a writer, database retries or background work.

| Order | First release phase, late / 51 | Second release phase, late / 51 | First / second drain ms |
| --- | --- | --- | --- |
| Reference forward | Shared 28 | Separate 3 | 930 / 207 |
| Candidate forward | Shared 31 | Separate 9 | 732 / 212 |
| Candidate reverse | Separate 14 | Shared 6 | 1,267 / 314 |
| Reference reverse | Separate 17 | Shared 0 | 930 / 311 |

The [250 ms arrival groups](models/combined_bursts.csv) show who waited. Excluding the
three extra writes, the first release phases had 1/48 late actions before the burst.
Of the next 48, **44 were late**. All sixteen visitors due at the instant of the writes
waited too long. They were reading replies, following links, resuming a chapter and
checking a vote. Over the next two 750 ms blocks the losses were 25/48 and 10/48.
Second release phases lost 1, 11, 3 and 1 respectively. The first 750 ms after writes
includes the simultaneous arrival. Journeys due earlier can still span the burst.

[Phase costs and visibility](models/combined_phases.csv) keep the write acknowledgement
and its additional first readback separately. The first candidate release in forward
order took 1,369 + 528 ms to publish and verify, 1,112 + 472 ms to reply and read,
and 2,011 + 39 ms to correct and read. In reverse the first was a separate Subject,
with 952 + 221, 755 + 230 and 1,472 + 31 ms. The four phases include eight independent
approval and publication checks per arm. All passed. The drain is time to the journey
checkpoint. Maintenance jobs remained pending.

Attribution covered all 102,521 / 94,672 foreground SQL submissions during visits.
Process CPU was 26.88 / 26.99 seconds, excluding PostgreSQL and worker processes.
Less database traffic coincided with nine additional late actions, all of the net
loss in release phases. Keep the [measured long-page improvement](posts-and-reactions.md#the-same-discussion-under-both-implementations)
separate. Next distinguish the first use of each write path from concurrent writes.
Time handler stages and retries, move only one of the three writes per comparison,
and charge the background response and displaced readers at the original clocks.

### Moving one correction on A

Run `mxk22kwq-68a907f3` kept the candidate at `59db2b7c6db50` and the same eight
lead-in phases. Publication and reply stayed at 750 ms. Only the cited correction
moved from 750 to 1,500 ms. Four fresh fixtures ran together / offset / offset /
together. Shared came first twice, then separate came first twice.

All [1,176 actions](models/onset_arms.csv) completed correctly. The 1,688 handler
responses accounted for 188,786 foreground SQL submissions and 35 contention
retries. All [84 checks after drain](models/onset_confirmations.csv) agreed,
including the two private choices and the public counts in each group. The checks added
12,136 SQL calls. Each pair offered 588 actions with no failed, unknown or
unissued slots. Measured from original arrivals the together and offset pairs
lost 69 and 44. Their p50 / p95 / p99 were 135 / 514 / 1,214 and 125 / 415 /
1,144 ms. A writer has 1,000 ms and an ordinary action has 250 ms.

| [Release actions](models/onset_actions.csv) | Together late | Offset late from original arrival | Offset late from shifted arrival |
| --- | ---: | ---: | ---: |
| First release, 102 | 49 | 38 | 36 |
| Second release, 102 | 19 | 6 | 4 |
| Both releases, 204 | 68 | 44 | 40 |
| Cited corrections, 4 | 2 | 4 | 0 |

Deferring the correction left the initial delay in place. Of the 24 [ordinary
arrivals](models/onset_bursts.csv) at 750–1,499 ms on first exposure, 22 were late together and 21 with
the offset. Second exposure lost 7 and 2. In the [first 250 ms after the
writes](models/onset_bins.csv), all four first releases together issued **zero**
foreground SQL calls and missed the deadlines of all 16 ordinary arrivals. Second releases issued
4,243 calls and missed three deadlines. The first [publication and reply handlers](models/onset_writers.csv)
waited 273–428 ms from entry to first SQL, against 1.5–3.6 ms on second exposure.
The listener's 10 ms heartbeat overran by 240–248 ms within each first window.
The separate worker still issued an estimated 1,260–1,945 calls across them.

The offset reduced late visits on the original clock but delayed every correction
past its original budget. Total [release drain](models/onset_costs.csv) rose from
2.30 to 5.32 seconds. [Worker samples](models/onset_worker.csv) put release-drain
SQL issues at 9,476–11,050 together and 28,528–30,281 offset. Keep the original
arrival. Price first-use listener work separately. The overlap identifies neither
the cause of the stall nor a production capacity limit.

For every heartbeat interval, remove its excess over 10 ms only when the excess
exceeds 60 ms. Credit each action only for the overlap between this excess and
its own original arrival to completion. [With all other work held fixed](models/onset_gaps.csv)
each first release had two such gaps totaling 445–603 ms. None appeared on the
second releases. Among 192 ordinary first-release arrivals, only 17 of the 75
late arrivals would cross the threshold. The other 58 need savings elsewhere
or a change in the queue after the pause. This sensitivity does not predict how
much of either delay is recoverable.

The [reducer](models/release_onset.py) accepts the four
[recorded fixture and worker pairs](models/onset_receipts.csv). Nearest-rank
percentiles charge every original slot. Within a phase, calls overlap and request
CPU excludes PostgreSQL and the worker process. A worker pulse contributes to a
lower count when wholly contained, and to an upper count on any overlap. Across
the complete worker lifetimes all 766,042 submissions ended, with 81 serialization
and five uniqueness errors. The 336 committed reactions used 448 kind changes and
336 aggregate statements. These totals also include setup and work outside visits.

### Preparing the first reply

During an ordinary chapter release a reader can open a discussion while another
person submits its first reply. The listener then compiles three validators on
the request path. Move those specific checks to listener startup. Keep the
original body check before coercion, input shape and strict response on every
call. Do not create any synthetic posts, warm the database, defer the cited edit
or skip authorization. Reject this change if the first release does not improve
in both directions or the later visits lose the gain.

On A, `mxk7rnp4-c004e5b6` at `59db2b7c6db50` used the same simultaneous
releases as above with [four instrumented arms](models/compile_receipts.csv).
Each had 192 lead actions, then two sets of 48 ordinary actions and three
writers. Forward put the shared work first. Reverse put unrelated works first.
Every writer was due at 750 ms with a 1,000 ms budget. Every other action had
250 ms from its planned arrival, including time waiting to start.

| [Order](models/compile_arms.csv) | On time / 294 | Correct / 294 | p50 / p95 / p99 ms | [First release](models/compile_costs.csv) on time / 51 | Second / 51 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Lazy forward | 256 | 293 | 141 / 588 / 1,668 | 25 | 40 |
| Prepared forward | 271 | 294 | 136 / 310 / 826 | 41 | 39 |
| Prepared reverse | 286 | 294 | 120 / 247 / 894 | 44 | 50 |
| Lazy reverse | 270 | 294 | 134 / 542 / 1,188 | 30 | 48 |

The first lazy arm left one vote unissued at 1,750 ms with all 16 positions
occupied. It counts as a miss and occupies the slow end of the percentile
denominator. The native run failed. All [84 post-drain checks](models/compile_confirmations.csv)
passed for the work that reached the server. They cannot confirm the unsent vote.

The [first reply](models/compile_stage_writers.csv) waited 321 and 343 ms to
submit its first SQL with lazy compilation. Preparation reduced these to 10
and 6 ms. The two [event loop pauses](models/compile_gaps.csv) on each first
release totaled 533 and 544 ms above the heartbeat interval. Neither prepared
first release showed a pause over the same threshold. The [three sites](models/compile_stage_sites.csv)
occupied 528 and 531 ms during first use. On the prepared arms all three hosts
together spent 986 and 854 ms compiling them during startup. That is added
work before readiness, including two extra raw body compilations. These are
summed spans, not an estimate of the change in elapsed boot time.

Across [all arrivals](models/compile_actions.csv), on-time completion rose from
526 to 557 of 588 and p95 fell from 550 to 275 ms. The first release accounts
for 30 of the 31 extra timely arrivals. Lead traffic stayed at 383/384. The
second releases changed from 88 to 89 of 102, with one fewer in the forward
order. The prepared arms still missed 19 votes, seven chapter opens, three
resumes, one Following read and one correction. They spent 94,515 foreground
SQL submissions versus 94,313, plus 6,068 versus 6,072 checks' submissions.
[Worker lifetimes](models/compile_worker.csv) used 334,519 versus 336,140
submissions and 41.76 versus 43.94 CPU seconds. All ended. Serialization and
unique-key errors still occurred. These runs are too few to attribute the small
cost differences to compilation.

Keep preparation selective in the HTTP host. Measure the combined listener
startup with the other list validators separately. Price chapter access during
a warm release independently.
The [onset](models/release_onset.py) and [stage](models/compile_stages.py)
reducers both use `--prepared` and retain the incomplete arm.

### Confirming the reader's vote on one Post

Keep the existing signed Post read. On A, `mxkx5tvs-4a5f9e05` at
`cdb3143d4867f` compared [six isolated runs](models/private/mxkx5tvs/m1/arms.csv)
in the order below. The list confirms through a full discussion page. The point
reads one Post as Web can do after a vote. Joined uses that same point and a
single fresh closing check after attribution, the viewer's choice and the
projected totals. Only point and joined promise the same result. All three
retain ordinary Thread pages, Following, reading, cited edits and both releases.

[Read SQL](models/private/mxkx5tvs/m1/vote_cost.csv) counts the 84 confirmations.
Vote p95 includes waiting from the original due time, writing and reading.
The last four columns count on-time actions. Each [release](models/private/mxkx5tvs/m1/phases.csv)
includes the three writers. Shared ran first in forward order and second in reverse.

| Run | Read SQL | Read p95 ms | Vote p95 ms | Votes / 84 | Shared / 51 | Independent / 51 | All / 294 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| List forward | 12,005 | 175 | 245 | 80 | 45 | 49 | 285 |
| Point forward | 10,754 | 165 | 255 | 79 | 43 | 49 | 283 |
| Joined forward | 7,730 | 129 | 231 | 81 | 44 | 51 | 284 |
| Joined reverse | 7,730 | 151 | 278 | 77 | 42 | 38 | 267 |
| Point reverse | 10,754 | 163 | 301 | 79 | 47 | 41 | 276 |
| List reverse | 11,948 | 234 | 335 | 72 | 46 | 42 | 270 |

All 1,764 actions returned correctly. All [504 confirmations](models/private/mxkx5tvs/m1/votes.csv)
matched the voter, Post, revision and choice. All [126 full-page checks](models/private/mxkx5tvs/m1/convergence.csv)
after drain passed, including guest omission. Every voting phase ended with
both choices cleared. This establishes convergence to zero in this schedule.

Each [paired point](models/private/mxkx5tvs/m1/paired.csv) saved 36 submissions.
Both point variants delivered 158 of 168 votes on time. Joined improved the
two releases together from 92 to 95 on time forward and fell from 88 to 80
in reverse. In reverse, six fewer [resumes](models/private/mxkx5tvs/m1/actions.csv),
two fewer votes and one fewer publication met their budgets during releases.
One more discussion page met its budget. This misses the requirement to improve
both orders without shifting delays to other readers. One comparison per order
cannot identify the cause of those delays.

Across both orders, phase submissions fell from 97,867 to 92,283 while fixture
CPU rose from 30.61 to 31.44 seconds. These include drain and settlement.
Each run separately spent 410 submissions on saved-reading withdrawal and
resume. The counters exclude independent worker SQL and worker and database
CPU. The enclosing command shared resources with other journeys. Its samples
cannot establish M1 memory demand or sustainable throughput. Reproduce with
`python3 release_confirmation.py ARTIFACTS --out NEW_DIRECTORY` in the models directory.

## Capacity controls

Single-A pre-change run `mxjia7lw-e65d76f2` at `32c29d0557f3a` used PostgreSQL 19.0,
four vCPUs, 2 GiB of memory, 256 MiB of shared buffers, one million accounts, 24 clients and four
threads. Each 30-second cell used fsync, synchronous commit and full page writes. No operation
failed, retried or skipped. These controls reached both database floors.

| Operation | Successes / offered | Successful/s | p50 / p95 / p99 ms |
| --- | ---: | ---: | ---: |
| Indexed read | 65,844 / 65,844 | 2,195.42 | 0.226 / 0.323 / 0.402 |
| Indexed read, higher rate | 479,423 / 479,423 | 15,983.54 | 0.136 / 0.229 / 0.290 |
| Durable update | 16,519 / 16,519 | 551.02 | 0.791 / 1.420 / 2.129 |
| Durable update, higher rate | 165,003 / 165,003 | 5,500.16 | 0.483 / 0.961 / 1.882 |

Single-A `mxjioohb-d6bbea69` at the same revision used a separate PostgreSQL instance with 32 MiB of
shared buffers. The 20-second diagnostic had one CLI listener, 40 data connections, 32 normal permits,
400 virtual users, 100 authenticated writers, 24 Books, one ranked filter, both publishing workers and
the ordinary durability settings. Search requires both ordered pages and the exact linked Detail.
The [mixed workload](../../../scripts/performance/README.md#mixed-api) issued all 20,000 originals.
The table includes all correct completions in its service percentiles. Every all-offered p50, p95 and
p99 was unavailable because fewer than half succeeded. An HTTP retry cannot replace a missing original.

| Action | Offered | Failed | Late correct | Timely correct | Timely/s | Required/s | Successful p50 / p95 / p99 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Detail | 15,000 | 12,669 | 47 | 2,284 | 114.20 | 750 | 400 / 658.5 / 814.1 |
| Search | 3,000 | 2,834 | 23 | 143 | 7.15 | 150 | 2,246.5 / 3,023 / 3,244.9 |
| Create | 2,000 | 1,967 | 4 | 29 | 1.45 | 100 | 1,106 / 1,825 / 1,934.1 |

Search yielded 484 exact first pages, 211 exact continuations and 166 exact linked Details. The first
page alone lost 2,508 starts to overload. All 33 acknowledged creations were present in both physical
indexes after drain. One acknowledged command replayed exactly. Each publisher had two pending positions
at client drain and zero at the next observation. The sampled peaks were seven and eleven pending positions.
This short window leaves sustained stability, individual exact-ID visibility and the public read gate open.

During the offer, normal permits averaged 31.96 out of 32 occupied. Detail including linked visits held
14.94, Search 11.46 and Create 5.56. The HTTP pool averaged 3.79 active backends and 14.91 idle in
transaction. Listener CPU averaged 1.27 cores and observed RSS peaked at 814 MiB. There were 849 primary
Detail batches for 1,325 admitted leaders but still 1,325 separate summary reads. Even freeing every Detail
permit would leave the observed Search and Create costs far above their target budgets. Compare independent
pressure on each lane before changing admission. Keep the [placement calculation](../../../scripts/performance/README.md#mixed-record-placement)
independent of this traffic mix.

### What displaces ordinary Detail reads

Single-A `mxjnjfj8-d75cfc2e` repeated the schedule at `32c29d0557f3a`. Disabling a lane
leaves its arrival slots idle, without redistributing its rate or renumbering the other requests.
Each restored catalogue uses the same 20-second schedule, authenticated writers, two publishers
and exact checks. The whole 20,000-slot schedule ran in each cell with zero k6 drops. The single
unaccounted Detail completion in the second cell receives no credit. Percentiles cover successful
operations, including late ones. The all-offered p50 is 165 ms for Detail alone. Every other
all-offered median and every all-offered p95 and p99 is unavailable.

| Enabled lanes | Operation | Offered | Missing | Failed | Late | Timely | Timely/s | Successful p50 / p95 / p99 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Detail | Detail | 15,000 | 0 | 3,253 | 98 | 11,649 | 582.45 | 143 / 285 / 480.54 |
| Detail and Search | Detail | 15,000 | 1 | 12,635 | 61 | 2,303 | 115.15 | 476 / 783.7 / 907.74 |
| Detail and Search | Search | 3,000 | 0 | 2,832 | 40 | 128 | 6.40 | 2,776.5 / 3,723.2 / 3,822.59 |
| Detail and Create | Detail | 15,000 | 0 | 10,128 | 63 | 4,809 | 240.45 | 234.5 / 379 / 502 |
| Detail and Create | Create | 2,000 | 0 | 1,909 | 18 | 73 | 3.65 | 1,195 / 1,922 / 1,999.2 |
| All | Detail | 15,000 | 0 | 12,847 | 51 | 2,102 | 105.10 | 455 / 707 / 828.48 |
| All | Search | 3,000 | 0 | 2,840 | 24 | 136 | 6.80 | 2,440.5 / 3,005.6 / 3,332.65 |
| All | Create | 2,000 | 0 | 1,969 | 3 | 28 | 1.40 | 1,030 / 1,939 / 1,993.5 |

The listener averaged 1.11, 1.18, 1.15 and 1.24 cores with RSS peaks of 808, 783, 741 and
784 MiB respectively. Under all three lanes, a successful leader held a permit for a mean
257.2 ms on Detail, 723.9 ms on Search and 854.9 ms on Create. Mean statement counts were
13.7, 39.1 and 56.8 respectively. Search causes the largest observed reduction in useful
Detail throughput. The first page, continuity proof, next page and linked Detail all matter.
The index size sampler requested an unsupported metric and supplied no physical index sizes.

Single-A `mxjlwgls-932d7d82` compared independent and grouped public Book summaries in one
binary using the same restored inputs. Timely Detail, Search and Create per second were
98.75 / 6.85 / 0.85, 90.60 / 5.00 / 1.00, 96.70 / 5.70 / 1.10 and 101.65 / 6.10 / 1.10
in control, grouped, grouped, control order. All 80,000 originals were issued. Both grouped
arms lost Detail and Search throughput. Reject this change and retain independent reads.

#### Reading an unchanged work with its current references

A reader opening the same public Book still needs its own language, current visibility, complete
facts and an eligible reference. A `mxk0weid-630c2d4a` held the issuer, restored catalogue, admission,
durability and listener fixed at `32c29d0557f3a`. The one binary selected the old holder or the
[bounded holder](../../../services/kernel/src/semantic/book-detail-compact.ts) from `62cdb1aa265a3`.
All 15,000 Detail originals per arm ran. The 5,000 masked Search and Create slots stayed idle.
The separate index probes still wrote and searched. No original was retried, dropped or unfinished.
Each exact result satisfied the frozen zh-Hant,en digest. After each offer all 24 additional English
responses returned 200 and matched their counterparts byte for byte across all four arms.

| Order | In 20 s | Late exact | Overloaded | Exact p50 / p95 / p99 ms | Under 100 ms | Under 100 ms from slot | All-offered p50 from slot ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bounded | 14,050 | 78 | 872 | 88 / 171 / 244.73 | 8,982 | 8,814 | 92 |
| Original | 13,268 | 95 | 1,637 | 127 / 206 / 279.38 | 2,678 | 2,529 | 134 |
| Original | 12,660 | 107 | 2,233 | 137 / 226 / 327 | 1,911 | 1,813 | 147 |
| Bounded | 13,788 | 91 | 1,121 | 103 / 188 / 264 | 6,265 | 6,104 | 108 |

The exact percentiles use k6 dispatch through response validation, including late completions.
Both budget columns require arrival before the window closes. Scheduled latency also charges the
original slot's dispatch delay. All-offered p95 and p99 are unavailable in every arm. The native
fixture completed, and all four k6 exits were 99. Two paired differences support the narrower
holder. They leave the 750/s and sub-100 ms requirements open even before mixing other lanes.
Each bounded arm observed 3/3 visibility probes. The controls observed 3/3 and 3/4, with one
failed probe creation in the second control. Keep the controls' failed trial in the denominator.

Keep the optimization specific to visible native first revisions. The holder can fold only a
bounded set of sole assertions and Global previews using the caller's disclosure and source checks.
An edited object, ambiguous slot, ninth entry or inconclusive proof retains the ordinary reader.
There is no shared final response. The current root Summary and the later target observation
remain separate. See [lease demand and the next comparison](unified-capacity.md#the-cost-of-an-additional-independent-read).

### Process count at fixed total resources

A `mxjq4ihl-5956bc83` used the same instrumented `32c29d0557f3a`, fresh independent databases,
identical seed and actor digests, two active publication families and the same 400-VU, 20 s
schedule. Split 40 data connections, four health connections, 32 normal permits, 32 waiters,
four bearer permits and two reserved returns across one, two or four processes. The four-way
return split was 1 / 1 / 0 / 0. Each process handled its own simultaneous visits to the same
Subject. Reuse the listening port. Preserve total ingress budgets and synchronous durability.
The issuer accounted for **120,000** originals with 10,458 timely, 494 late, 109,048 failed
and zero missing or dropped. Every all-offered p50, p95 and p99 is unavailable with this loss.

| Arm in run order | Timely D / S / C per second | Late | Failed | Normal slots occupied | Listener cores | Sum of listener peak RSS, MiB | Paid leaders per successful Detail HTTP |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| p1 | 88.70 / 0.30 / 0.50 | 94 | 18,116 | 31.94 | 0.89 | 700 | 48.2% |
| p2 | 78.05 / 3.20 / 0.55 | 80 | 18,284 | 31.94 | 1.49 | 1,362 | 69.7% |
| p4 | 76.65 / 4.80 / 0.70 | 66 | 18,291 | 31.84 | 2.65 | 2,601 | 85.4% |
| p4r | 65.35 / 1.95 / 0.25 | 68 | 18,581 | 31.84 | 2.29 | 2,463 | 83.5% |
| p2r | 90.70 / 7.15 / 0.95 | 88 | 17,936 | 31.94 | 2.19 | 1,413 | 70.3% |
| p1r | 96.80 / 5.45 / 0.85 | 98 | 17,840 | 31.93 | 1.24 | 765 | 50.9% |

A pair of arms gives only two observations per setting. Listener CPU excludes the database,
search engine and workers. The sum of separate RSS peaks need not be simultaneous. Per-arm
successful p50 / p95 / p99 below include late replies. Detail, Search and Create have 15,000,
3,000 and 2,000 original arrivals per arm. The [reduced counters](models/process_demand.csv)
give each route's exact outcome counts. One sampled durable Create per arm replayed exactly.
Both index counts and checkpoints covered the same set after drain. Final observed backlog
was zero for each family. This does not establish stability at the requested 100 creations/s.

| Arm | Detail ms | Search ms | Create ms | Durable Creates | Peak sampled pending positions, Discovery / Subject | Oldest sampled pending ms, Discovery / Subject |
| --- | --- | --- | --- | ---: | ---: | ---: |
| p1 | 718 / 1278.75 / 1529.1 | 2921 / 3775.75 / 4009 | 1594 / 1964.85 / 2023.37 | 12 | 8 / 8 | 1229.18 / 1347.08 |
| p2 | 562 / 1324.8 / 1654.44 | 2626 / 3394.8 / 3676.6 | 1414.5 / 1877.35 / 1957.87 | 12 | 5 / 10 | 1546.41 / 1959.77 |
| p4 | 429 / 1103 / 1693.9 | 2211 / 3276.9 / 3476.82 | 1023 / 1872.6 / 1974.52 | 15 | 5 / 12 | 994.76 / 1352.2 |
| p4r | 659.5 / 1421.7 / 2875.41 | 2943.5 / 4046.35 / 4382.26 | 1391 / 1752.5 / 1804.1 | 7 | 6 / 10 | 1305.04 / 2258.66 |
| p2r | 444 / 727.25 / 856.8 | 2332.5 / 2981 / 3229.35 | 1287.5 / 1904.55 / 1937.6 | 22 | 6 / 10 | 847.37 / 1249.91 |
| p1r | 546 / 787.45 / 962.09 | 2848 / 3286.2 / 3366.04 | 1269 / 1944.4 / 1997.68 | 19 | 7 / 9 | 583.08 / 1078.63 |

Two processes improved mean timely Search from 2.875 to 5.175/s while Detail fell from
92.75 to 84.375/s. The total fell from 96.30 to 90.30/s and then to 74.85/s with four.
More requests paid for separate work with split in-flight sharing. Failure cost also varied
by arm. No tested split met the mix or preserved every lane. Keep one process as the next
comparison baseline. See the [failed hold-time prediction](unified-capacity.md#repricing-on-different-processes).

### Public visits on the same catalogue

The two public trials surrounding the summary comparison each ran 720 visits over 60 seconds,
12/s with 32 VUs. No arrivals were dropped. Both failed the default threshold and correctness.
The second used grouped summaries. A wrong response remains a failure even when HTTP returned 200.
Each row has 120 originals per trial. Times are p50 / p95 / p99 in ms for correct visits.
A two-page visit has twice the single-request budget.

| Journey | Correct, first / second | First | Second |
| --- | ---: | ---: | ---: |
| Home | 100 / 98 | 160 / 627 / 1,813 | 171 / 1,315 / 1,940 |
| Detail | 120 / 120 | 13 / 60 / 558 | 14 / 204 / 676 |
| Composed page | 120 / 116 | 198 / 654 / 1,997 | 193 / 727 / 1,779 |
| Kind | 99 / 96 | 198 / 866 / 2,125 | 194 / 863 / 1,566 |
| Text | 102 / 100 | 234 / 782 / 1,632 | 235 / 1,162 / 1,732 |
| Pagination | 98 / 98 | 377 / 1,162 / 2,590 | 399 / 2,275 / 3,502 |

Both trials lost Search availability near the 50-second mark. A separate instrumented run
`mxjoqu9s-a162b5dc` had no valid Home or Kind from the start. Detail, composed page,
text and pagination completed 120, 117, 115 and 105 correct visits respectively out of 120
each. Count all 121 Home and 120 Kind attempts. All 221 observed point-in-time opens and
107 closes succeeded in this different state. Treat initial readiness and sustained pressure
as distinct failure modes.

### When the public feed never becomes available

Single-A `mxjryzbb-e858b381` at `32c29d0557f3a` restored a fresh database and both
index generations for each arm. The writer fixture enrolled 100 accounts, 24 Books
and two Concepts. The [public sample](../../../scripts/performance/public-read-fixture.sql)
contained 60 Persons, 11 Books and one Concept. At 12 visits/s for 120 seconds,
1,440/1,440 visits were issued, 939 were correct and 238 met both correctness and time.
The [public ledger](models/public_visits.csv) counts 100 ms for a single visit and
200 ms for pagination, both strict. Times are nearest-rank p50 / p95 / p99 in ms
for correct visits. Report HTTP latency independently of usable results.

| Action | Correct / 240 | Correct but late | Correct ms | HTTP requests | All HTTP ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home | 0 | 0 | unavailable | 240 | 38 / 71 / 224 |
| Detail | 240 | 4 | 14 / 31 / 144 | 240 | 13 / 31 / 142 |
| Composed page | 240 | 240 | 194 / 279 / 1,587 | 441 | 121 / 211 / 801 |
| Kind | 0 | 0 | unavailable | 240 | 60 / 105 / 578 |
| Text | 235 | 233 | 269 / 507 / 1,344 | 240 | 265 / 504 / 1,816 |
| Pagination | 224 | 224 | 437 / 664 / 2,182 | 468 | 215 / 389 / 1,170 |

All Home responses were HTTP 200 without the required ready page. All Kind responses
were 503. Text lost four visits to 409 and one to 503. Pagination lost fifteen to 409
and one to 503. Composed pages include 201 HTTP 308 responses. The [page owner](../../../services/kernel/src/presentation/page-application.ts)
directs active account Subjects to the current handle after the Subject proof. Preserve
the public address, permissions, identity, target and automatic redirect cost.

The node reported the default limit of 300 PIT contexts. Its inventory rose from 3 to 231
with 445 successful opens and 218 successful closes and was still 231 at the final sample
30 seconds after traffic stopped. The sampled inventory and listener deltas differ by one.
Retain both observations. Exhaustion cannot explain the initial Home and Kind failures in this
arm. Look for an attachable name-ordered parent and its verified source and acknowledgement
positions before changing any engine limit. Other arms lost availability later.

### Admission before a visitor can browse

A `mxjtbjmy-35a33b61` used `32c29d0557f3a` with listener work, capture and receiver
observation. Two fresh restores of the same catalogue ran at 12 public visits/s for 120 s.
The second enabled the existing ordered Home view. The issuer started one additional Home
at the boundary. Keep that action, the redirects, and every incorrect 200 in the
[public ledger](models/owner_visits.csv). The correct totals were 934/1,440 and 941/1,441.
Only 236 and 253 respectively met the diagnostic elapsed budgets, 100 ms for the first
four pages and Text, 200 ms for Pagination. A late valid result remains valid.

| Journey | Ordinary valid / offered | Valid p50 / p95 / p99 ms | Ordered valid / offered | Valid p50 / p95 / p99 ms |
| --- | ---: | ---: | ---: | ---: |
| Home | 0 / 240 | — | 0 / 241 | — |
| Direct Subject | 240 / 240 | 12 / 27 / 325 | 240 / 240 | 10 / 28 / 95 |
| Composed page | 238 / 240 | 196 / 299 / 1,158 | 240 / 240 | 168 / 239 / 1,084 |
| Kind | 0 / 240 | — | 0 / 240 | — |
| Text | 235 / 240 | 236 / 375 / 1,330 | 238 / 240 | 196 / 304 / 455 |
| Pagination | 221 / 240 | 364 / 534 / 2,011 | 223 / 240 | 313 / 467 / 1,289 |

The [listener](models/owner_routes.csv) reported preparation on every Home, including
215 / 223 repair decisions, and 239 / 240 Kind actions, including 210 / 216 repairs.
One ordinary Kind capture reported pending source work. All 481 Home actions returned
200 without the page. All 480 Kind actions returned 503. Each arm had 184 page redirects.
The [engine](models/owner_contexts.csv) peaked at 225 / 233 contexts and rejected no
opens. The observed starts and closes need not balance at the end of the 30 s drain.
The [listener](models/owner_resources.csv) used 0.646 / 0.587 cores and peaked at
776 / 781 MiB. Other processes and publisher work are separate.

The ordinary [receiver samples](models/owner_progress.csv) first show one native gap
on an older Home generation. The gap disappears by the second sample. The successor
still goes through a full preparation. Its sampled Semantic scan reached home 3,917
after 50 s and its Account scan reached 3,737 after 100 s. At 120 s both arms had
acknowledged zero homes for the new Home and the three Kind registrations. Around
150 s Home had reached 4,041 / 4,084 of 4,096. Book, Person and Concept reached
3,546 / 3,761 / 426 and 4,096 / 4,096 / 1,588. A settled older generation does
not prove that the exact new query can attach. Prefer a verified, covering
[population](unified-capacity.md#sharing-a-verified-population-across-name-orders) and
price the extra retained contexts before increasing the number of readers.

### Physical pressure after population reuse

A `mxjv429d-397cc0e1` restored `32c29d0557f3a` with the 14-key population from
`5cfbae1101da1`. It added both name-order dependencies to the worker's ranked enrollment.
The [receiver](models/names_progress.csv) reached home 4,096 for the enlarged proof and
the separate 10-key Home registration before the first sample. The [custody ledger](models/names_pressure.csv)
distinguishes immediate parents from descendants. At the 50 s sample there were 301 open
observations and 299 with publication ancestry. Four named the enlarged parent directly.
Do not attribute all 299 to a direct attachment or equate observations with engine slots.

**Withhold the change.** The [public offer](models/names_visits.csv) ended with 891 correct
visits out of 1,441. An extra boundary Home counts. There were 408 HTTP 503s and 142 wrong
Home responses with HTTP 200. Only 244 correct visits met their elapsed budgets, compared
with 236 in the earlier ordinary control. Different fresh seeds and the diagnostic overlay
preclude a matched estimate of the treatment effect. Use the within-offer change and native
errors to identify the immediate bottleneck.

| Journey | Correct / offered | Valid p50 / p95 / p99 ms | Correct within budget |
| --- | ---: | ---: | ---: |
| Home | 99 / 241 | 154 / 1,055 / 1,954 | 0 |
| Direct Subject | 240 / 240 | 11 / 30 / 181 | 235 |
| Composed page | 240 / 240 | 168 / 257 / 2,011 | 3 |
| Kind | 98 / 240 | 200 / 1,099 / 2,081 | 0 |
| Text | 117 / 240 | 219 / 620 / 1,750 | 6 |
| Pagination | 97 / 240 | 373 / 1,683 / 2,807 | 0 |

Split by completion time relative to the first inventory clock. In the first 50 s the
candidate delivered 590/599 correct versus [375/598](models/owner_pressure.csv) previously.
After that it delivered **301/842** versus 559/842. No further Home, Kind or paginated
visit succeeded. Only 21 more Text visits succeeded. All remaining Subject and composed
page visits succeeded. Count 200 page redirects and 75,813 Page SQL statements in the
[listener ledger](models/names_routes.csv). The [listener alone](models/names_resources.csv)
averaged 0.582 cores and peaked at 771 MiB.

The [engine inventory](models/names_contexts.csv) rose from two to 243 at 40 s. The first
native capacity rejection completed at 49.521 s. At 50.007 s all 300 contexts were occupied.
There were 380 successful POSTs, 81 successful DELETEs and 545 POST 429s with capacity
and circuit indicators. A single visit can involve several physical attempts. At 150 s
298 contexts and 545 uncertain claims remained. A refusal after dispatch cannot substitute
for an exact negative ownership receipt. See [lease costs](unified-capacity.md#physical-readers-once-admission-succeeds).

The ordered arm never passed the Book current-proof check in the 650 s seed window.
All 1,440 planned visits were unissued. The run exited 1. The first packing attempt had
also ended before admission, with zero observations. The subsequent writer arm used the
same restored seed as the ordinary arm. During a 20 s offer at 60/s it issued 1,200/1,200.
Timely Detail, Search and Create were 899/900, 79/180 and 102/120. One Detail was late.
The [stage ledger](models/names_stages.csv) gives successful nearest-rank p50/p95/p99
of 39/161/203, 664/1,254/1,635 and 138/1,665/1,841 ms. The issuer aggregates in the
listener ledger interpolate quantiles separately. Of 180 initial searches 47 were
unavailable. Of 133 continuations 23 were unavailable and 31 required restart. No exact
visit met 100 ms. All 102 commits were durable, replay succeeded and both physical
owners covered them by drain. The twenty queue samples peaked at 24/17 with oldest
observed ages 528/395 ms. The [writer](models/names_cost.csv) recorded 345 serialization
errors across original and auxiliary HTTP work. This is a short diagnostic only.

### Exact native reader comparison on A

On `mxjyzak8-e7fa7e47`, the [independent visitor ledger](models/reader_visits.csv)
compares the same restored 72 Subjects and actors, durability, 40 data sessions, 32 Normal
permits, single listener, workers and 14-key publication. Each 120 s arm offered 12/s and
one extra boundary Home. The shared arm ran first. The source was the frozen
`32c29d0557f3a` service with the name dependencies and a diagnostic overlay of the
[reader comparison](../../../services/kernel/src/search/discovery-reader-lease.ts)
through `fdcf91217e743`. An earlier startup `mxjyjv7e-f371c6d7` stopped on generated
PG19 index spacing before issuing any of the two planned 1,440-visit schedules. The
corrected startup completed. Both k6 arms failed their thresholds.

| Visit | Separate correct | Shared correct | Shared valid p50 / p95 / p99 ms | Within elapsed budget, separate → shared |
| --- | ---: | ---: | ---: | ---: |
| Home | 99/241 | 240/241 | 160 / 360 / 1,242 | 0 → 0 |
| Subject | 240/240 | 240/240 | 13 / 35 / 174 | 234 → 235 |
| Composed page | 240/240 | 240/240 | 195 / 346 / 1,698 | 2 → 0 |
| Kind | 98/240 | 240/240 | 204 / 402 / 1,802 | 0 → 0 |
| Text | 116/240 | 238/240 | 231 / 438 / 1,398 | 9 → 3 |
| Two ID pages | 95/240 | 238/240 | 442 / 720 / 2,086 | 0 → 0 |

Separate had 411 HTTP 503s and 142 wrong Home responses. Shared had two Text and two
pagination 503s and one wrong Home, all completed between 2.441 and 3.021 s. The two
[completion periods](models/reader_pressure.csv) separate cold misses from sustained
pressure. Before 50 s, separate served 587/599 and shared 592/597 correctly. After 50 s,
separate served 301/842 and shared **844/844**. Total correct rose from 888 to 1,436.
Only 245 and 238 respectively met the visit budgets. Short refusals, fewer second pages
and displaced work change the observed latency population. Claim availability only.

The [engine](models/reader_contexts.csv) started with two contexts in each arm. Separate
reached 300 by 50.004 s, incurred 546 capacity rejections and ended with 546 uncertain
claims. Shared reached three and never rejected an opening. Each listener had one successful
pre-offer opening. Within the offer shared used one new physical reader. At 130 s it held
720 members and 205 transfers with all 925 claims scheduled. An additional audit at 150 s
added one member. All 925 native comparisons including that audit confirmed equality at
2 / 4 / 9 ms. These are probe durations only. Refreshing and multi-shard populations
remain distinct. The [custody samples](models/reader_leases.csv) peaked at 76 expired
claims pending cleanup. At 430 s one member recorded release, 925 recorded transfer and
the engine showed zero contexts. By 460 s no member claims remained. The issuer listener
saw no physical DELETE in the shared arm. The independent reaper is outside that trace.
Count the release marker and the engine gauge separately.

The [post-offer audit](models/reader_replay.csv) got ordered disjoint pages in both arms.
Changing language failed with 400. The shared replay 189.700 s later rejected the spent
first cursor with 409 as required, but its trace contains an attempted stop of the member.
The older frozen consumer predates the latest-position protection in `128eefb6ca2db`.
Neither a successful second page nor a refused repeat proves survival of the current cursor.
Exercise an unused next position after an older member expires, including the spent-cursor
attempt and a second independent reader, before relying on that guarantee.

Charge [both HTTP and SQL](models/reader_routes.csv). Separate used 1,733 listener
requests, 172,262 submissions and 233.096 Normal seconds. Shared used 1,876, 267,247
and 377.920. Both include 197 page redirects. The [listener samples](models/reader_resources.csv)
rose from 0.584 to 0.808 cores and 794.60 to 1,009.73 MiB peak. These exclude the
database, engine and relay. The [disjoint timing model](unified-capacity.md#which-discovery-stages-can-close-the-latency-gap)
prices the remaining work. No claim of stable concurrent publishing follows.

### Reusing a search position and rendering the first page

On A `mxk2s8sv-25db3c1a`, restore the same 72 Subjects and actor population for
each arm. Use `32c29d0557f3a` with the shared reader and `128eefb6ca2db` throughout,
one listener, 40 data clients, 32 Normal permits, ordinary publishers and the same
12/s for 120 s. Add Profile reuse (`27a160d6f01a6`), type closure reuse
(`d9af4fdaaf622`) and paired Account mappings (`54885059fb48f`) cumulatively.
The four single passes ran in this order with listener sampling on. The earlier
shared offer used a different population. Keep it out of these comparisons.

| Arm | Correct / issued | 503 / wrong | Within budget | Page correct / 240 | Valid page p50 / p95 / p99 ms | After 10 s, valid page p50 / p95 / p99 ms | Listener exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Latest position | 1,436/1,441 | 5 / 0 | 237 | 240 | 167 / 288 / 1,891 | 164 / 232 / 288 | 0 |
| + Profile | 1,423/1,440 | 15 / 2 | 243 | 237 | 149 / 220 / 1,501 | 145 / 197 / 220 | 1 |
| + Type | 1,426/1,441 | 15 / 0 | 252 | 238 | 154 / 294 / 1,699 | 153 / 210 / 294 | 1 |
| + Account | 1,422/1,441 | 19 / 0 | 270 | 237 | 129 / 354 / 1,791 | 126 / 183 / 237 | 0 |

The [issuer ledger](models/latest_visits.csv) includes all 5,763 visits and three
extra Home arrivals. The [opening](models/latest_onset.csv) starts at the earliest
observed issuer start (wall finish minus elapsed). All 56 misses were among its first
481 arrivals, including two Home results with HTTP 200. The earlier fixture did not
identify the failing field. The [listener](models/latest_listener.csv) took its last
failing HTTP request within 3.36 s of the first start in each arm. Each opening had
three intervals over 200 ms on a 20 ms timer. Combined excess was 949, 1,073, 1,234
and 1,175 ms. None recurred in the remaining 110 s. A stalled event loop can include
descheduling. Attribute the interval before choosing what to move to boot.

All 5,282 later visits were correct, including 220 composed pages per arm. Only
0, 8, 19 and 37 of those pages met 100 ms. The [preparation counters](models/latest_pages.csv)
show 434 Profile reads including 194 redirects in every arm. Profile elapsed totaled
7,610 → 57 ms with 433 exact hits and at most 106,688 extra serialized bytes observed.
Across 240 type projections the second and third arms took 3,626 → 583 ms with 45 → 238
hits. These clocks can overlap. The type increment alone missed the whole-visit prediction
in this order, including a later p95 of 197 → 210 ms. Require a paired comparison.
All arms missed the visitor gate. The [identity ledger](models/latest_identity.csv)
shows no paired Account opportunity on these ID pages. Text saw only single-home groups.
Do not attribute a faster fourth arm to a treatment that never applied.

The [position check](models/latest_replay.csv) in the first arm spent the original cursor
and changed languages (400), then tried the spent cursor again at +189.736 s (409).
None attempted the membership stop statement. The latest cursor still advanced at
+189.798 s. An independent unused cursor advanced at +189.980 s to the same second
page. All [comparable ordered keys and full summaries](models/latest_copies.csv)
matched. No Account appeared in those first six hits. At 450 s two members still shared
one reader. By 460 s the [inventory](models/latest_leases.csv) showed 923 transfers,
one release and zero outstanding claims. No query, locator or visitor ID is exported.

The two middle listeners failed during observation close. The native receipt exited 1
and every k6 threshold run exited 99. Preserve both failures. In the absence of a final
control, the [statement window](models/offer_routes.py) uses the two inventories
bracketing k6 only if every surface's HTTP count reconciles. The [resource samples](models/latest_resources.csv),
[HTTP work](models/latest_routes.csv), [completion periods](models/latest_pressure.csv),
[engine counts](models/latest_contexts.csv) and [phase times](models/latest_phases.csv)
cover the two listeners with complete controls. Listener CPU averaged 0.747 and 0.735
cores, peak RSS 1,310 and 1,342 MiB. Background and load generation are outside those
figures. All four arms together used 5,951 CPU seconds over 2,919 s, peaking at 8,001 MiB
for the A run including preparation, publication and drain.

The first arm waited 490 s for the cursor audit. At a shorter 150 s, Profile failed
with 724 fresh memberships on one reader while Account exited successfully with 728.
Age and count do not identify the cause. Measure the [checkout and custody path](unified-capacity.md#retirement-while-cursors-are-still-young)
under the same short window and require the terminal receipts. Keep sharing opt-in
until the failure can be accounted for.

### Fresh readers at shutdown and failures at first use

A `mxk5pepz-cd474728` restored the same seed, 72 Subjects and actors twice on
`32c29d0557f3a` with the single-primary reader, Profile reuse and the same listener
instrumentation on 63 pinned files. The second arm enabled the pool window only during
close. Both retained the 150 s schedule, the original checkout allowance and the
10 s factory limit. The [attempt ledger](models/retire_shutdown.csv) includes every
observation seen at close, including seven and two with only a fence left to check.

| Dispatch | Attempts / peak | Owned before → after | Transfers before → after | SQL | Factory / full exit ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 734 / 734 | 727 → 0 | 187 → 913 | 5,922 | 2,359 / 5,791 |
| Pool window | 725 / 40 | 723 → 0 | 191 → 913 | 5,834 | 2,390 / 5,758 |

Each made one engine deletion and recorded one release. The [engine](models/retire_contexts.csv)
peaked at three contexts and finished at zero. The [retention ledger](models/retire_leases.csv)
still has scheduled cleanup for 907 and 912 claims. Do not infer that every worker has
drained. For the common eight-statement transfer, p50 / p95 / p99 after dispatch fell
from 2,186 / 2,226 / 2,250 ms to 125 / 164 / 208 ms. The second arm waits outside that
clock. Keep the pool bound for its hard peak, without claiming faster retirement or
establishing which call failed in the earlier listeners. Both exited zero. Both k6
runs exited 99. A prior diagnostic with an invalid probe declaration failed before
the offer. No visits from that launch qualify.

The [visitor ledger](models/retire_visits.csv) counts the extra boundary Home per arm.
Correct results were 1,390 and 1,416 of 1,441. Only 218 and 229 met their budgets,
all direct Subject reads. Ten [incorrect Home responses](models/retire_failures.csv)
said the source was preparing. The other 66 failures returned 503. Of visits starting
in the [first ten seconds](models/retire_onset.csv), 70/120 and 97/121 were valid.
Afterwards 1,320/1,321 and 1,319/1,320 were valid. The shutdown treatment starts after
the offer. It cannot explain differences during traffic.

[Five heartbeat intervals](models/retire_stalls.csv) over 200 ms occurred during opening.
The first validation of the Subject thread list, author posts and author threads spent
1,013 / 267 / 360 ms and 708 / 218 / 338 ms inside the three compilers. Their combined
2,904 ms cover 96% of the 3,017 ms in these intervals. Of 1,099 CPU samples in complete
interior 100 ms buckets, 1,087 included TypeBox and 921 ended there. Charge each
interval once. The containing validation and the compiler overlap. The
[listener reducer](models/listener_startup.py) checks profile timing and sums
instrumented intervals independently. The two [route compilations](models/retire_sites.csv)
already took 14.60 and 14.66 s before visitors arrived. Prepare only those three large
success validators on the HTTP host and measure incremental boot cost and initial
errors with the same requests. Preserve closed-schema checks on every response.

In **both** arms the [remaining 503](models/retire_sponsors.csv) started on the first
pagination leg 86.917–86.918 s after the first visit. It was the 660th matching native
comparison. SQL enrolled no usable observation, rolled back and reported
`observation_lost` before query. The previous matching request was a Kind read which
also stopped a membership. Its response ended 80 and 103 ms after pagination began.
The trace does not record the reserved donor or the state change time. This is a
reproducible overlap, not a causal result. Keep the [separate position checks](models/retire_replay.csv)
and [ordered full response comparisons](models/retire_copies.csv). Both advanced the
second page and refused changed languages. No position audit counts as a timed visit.

The [listener CPU and RSS](models/retire_resources.csv) were 116.08 s and 1,424 MiB,
103.79 s and 1,387 MiB. The complete A job took 3,189 CPU seconds over 1,617 seconds
including preparation and publication with peak memory of 7,300 MiB. See the
[HTTP work](models/retire_routes.csv), [completion periods](models/retire_pressure.csv),
[inner costs](models/retire_phases.csv), [listener periods](models/retire_listener.csv),
[page work](models/retire_pages.csv) and [identity counts](models/retire_identity.csv).

### Preparing public lists before the first request

A `mxkuyy3i-7b2f1986` restored the same seed for each listener at
`32c29d0557f3a` with diagnostic overlays. Six 120 s offers at 12 visits/s
used fresh independent publication. The runner exited zero. All six issuers
failed their thresholds. Count 100 ms per ordinary visit and 200 ms for the
two-page journey, including redirects. Never infer a successful mix from the
[per-route samples](models/sweep_visits.csv).

| Cumulative change | Correct / offered | Timely | Home / direct Subject / two pages, valid p95 ms | Listener CPU s |
| --- | ---: | ---: | --- | ---: |
| Deferred validation | 1,432 / 1,441 | 245 | 326 / 63 / 516 | 87.95 |
| Prefer an older donor | 1,428 / 1,440 | 296 | 503 / 42 / 564 | 87.19 |
| Prepare three lists | 1,441 / 1,441 | 358 | 201 / 21 / 373 | 74.66 |
| Group Account mappings | 1,441 / 1,441 | 283 | 234 / 24 / 431 | 81.91 |
| Group Account sources | 1,440 / 1,440 | 373 | 224 / 49 / 382 | 73.82 |
| Physical alias | 1,440 / 1,440 | 362 | 237 / 22 / 426 | 76.48 |

The two deferred arms had eight and twelve [503s](models/sweep_failures.csv)
and the first had one incomplete Home. Their first three response compiler
intervals totalled 1.14 and 1.24 s. In the other four arms those
[compilations](models/sweep_sites.csv) took 0.81–0.92 s before admission.
All 960 direct Subject visits there met 100 ms. The remaining routes still
missed most deadlines. Keep preparation. Neither a donor preference nor
the alias established a consistent advantage. This three-validator offer
cannot price additional routes in the current server.

All arms used the [single-primary comparison](../../../services/kernel/src/search/README.md).
The [engine](models/sweep_contexts.csv) reported zero capacity rejections.
The [last observations](models/sweep_leases.csv) showed 922 or 923 successful
comparisons per arm, no remaining owned member and one release. The aggregate
engine gauge still ended at one through six across the six successive arms.
Do not infer complete engine reclamation from ledger settlement. All
[listener shutdowns](models/sweep_shutdown.csv) completed. Initial and next
pages were independently correct and changed languages were [refused](models/sweep_replay.csv).
Although identities and order matched, the separate publications produced
different whole-hit digests. They do not give an identical-output Account
latency comparison.

The outer job cost 7,688 CPU seconds across 3,431 s and peaked at 8,192 MiB.
[Listener samples](models/sweep_resources.csv) and [SQL](models/sweep_routes.csv)
exclude publisher startup. Preserve the [initial intervals](models/sweep_onset.csv),
[listener periods](models/sweep_listener.csv), [stalls](models/sweep_stalls.csv),
[phase times](models/sweep_phases.csv) and [physical samples](models/sweep_pressure.csv)
with the unsuccessful attempts.

### A fixed mix below the target

The other three offers in `mxjryzbb-e858b381` used 400 VUs and 20 seconds each, one listener,
the same actor and seed digests, the normal 32 permits and 40 data connections. The schedule
kept 15/3/2 originals per 20 arrivals. All 4,000 were issued. Of these 3,151 were correct
before cutoff, 53 correct after cutoff and 796 failed. The columns below use k6's interpolated
successful p50 / p95 / p99 in ms including late responses. The [issuer reduction](models/offer_stages.csv)
also retains nearest ranks from integer step timestamps for reproducibility. Cutoff and latency
are different tests.

| Offered/s | Action | Originals | Failed | Late | Timely | Successful ms |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 20 | Detail | 300 | 0 | 0 | 300 | 27.5 / 81 / 119.1 |
| 20 | Search | 60 | 11 | 1 | 48 | 323 / 655.6 / 812.4 |
| 20 | Create | 40 | 0 | 0 | 40 | 127.5 / 415.1 / 464.4 |
| 60 | Detail | 900 | 0 | 1 | 899 | 42 / 121.1 / 172.0 |
| 60 | Search | 180 | 131 | 0 | 49 | 693 / 997 / 1,113.6 |
| 60 | Create | 120 | 15 | 1 | 104 | 270 / 1,517.6 / 1,736.4 |
| 120 | Detail | 1,800 | 239 | 31 | 1,530 | 379 / 583 / 669.4 |
| 120 | Search | 360 | 210 | 12 | 138 | 1,838.5 / 2,296.6 / 2,345.6 |
| 120 | Create | 240 | 190 | 7 | 43 | 1,177 / 1,885.5 / 1,950.4 |

| Offered/s | Exact first / second / Detail | First within 200 ms | First / second index unavailable | Restart at second | Overloaded first / second / Detail | Create deadline / contention / overload |
| ---: | --- | ---: | --- | ---: | --- | --- |
| 20 | 54 / 49 / 49 | 31 / 60 | 6 / 1 | 4 | 0 / 0 / 0 | 0 / 0 / 0 |
| 60 | 114 / 49 / 49 | 19 / 180 | 66 / 30 | 35 | 0 / 0 / 0 | 12 / 3 / 0 |
| 120 | 260 / 151 / 150 | 0 / 360 | 38 / 17 | 74 | 62 / 18 / 1 | 93 / 57 / 40 |

All 113 second-page restarts matched the refusal at the [final stock rank check](../../../services/kernel/src/search/book-rank-window-reader.ts).
This signal combines the current retained window, bound parent and keyword. It cannot
identify which proof was missing. Preserve the earlier [settled-cut rejection](neon-qualification.md#matched-a-decision-on-late-cut-recovery)
when considering any retry. At 60/s the listener recorded 9–14 contention retries on the
twelve deadline errors. The observed 105 successful creations happened on distinct homes.
Do not infer absence of transaction conflicts from different homes.

The following backlog counts are pending positions for the **Subject / Discovery** families,
sampled once per second in each offer. The final sample time is relative to the end of the
offer, including issuer drain and inspection. Each family ended with zero pending positions
and all acknowledged births in the checkpoint and physical evidence. One sampled scored
receipt per arm replayed exactly. None establishes sustained capacity at 100 durable creates/s.

| Offered/s | Durable by cutoff / through drain | Peak positions | Oldest sampled ms | At client drain | Final sample ms | Listener cores / peak MiB | Global WAL delta MiB |
| ---: | --- | --- | --- | --- | ---: | --- | ---: |
| 20 | 40 / 40 | 8 / 8 | 203 / 203 | 2 / 2 | 1,350 | 0.60 / 642 | 36.86 |
| 60 | 104 / 105 | 53 / 59 | 942 / 942 | 0 / 0 | 5,078 | 1.09 / 710 | 81.11 |
| 120 | 43 / 50 | 15 / 20 | 639 / 639 | 11 / 10 | 8,567 | 1.24 / 776 | 55.93 |

The physical WAL span includes concurrent cluster activity from the pre-offer sample through
the last observation. No database deadlocks were recorded. The separate three publication
probes per arm used 13, 17 and 3 searches. At 20/s all three became visible, with maximum
ACK-to-visibility of 1,551 / 2,251 ms. At 60/s all three became visible within 2,709 / 5,084 ms.
At 120/s two probe commands failed. One became visible after 3,992 / 1,216 ms. Every successful
probe replayed exactly. Exclude these probes from scored throughput and charge their HTTP
work to the [observed demand](unified-capacity.md#which-prices-survive-higher-traffic).

### Combining initial Book page evidence

A `mxjtbjmy-35a33b61` also compared the original Book birth with the
[combined initial page](../../../services/kernel/src/semantic/initial-book-page-inputs.sql)
from `fbd4ba80199e6`. Each arm restored the same dump, used a fresh server and publisher
and matched the ordered Book reference before offering traffic. The 20 s offer used one
listener, 40 connections, 32 normal permits, 400 issuer slots and the same 100 actors.
The 24 Books have keywords and word count. The two other catalogue entries are Concepts.
The authenticated writer uses the ordinary receipt and complete serializable transaction.
Only the initial Book page path changes between the two versions. Each of the 4,800
originals was issued. Each visit below is **on time / after cutoff / failed** followed
by p50 / p95 / p99 ms on all successes, using the issuer's interpolated distribution.

| Arm | Detail (900) | Search with continuation and Detail (180) | Unique durable Create (120) |
| --- | --- | --- | --- |
| Original | 899 / 1 / 0 · 37 / 149 / 198 | 61 / 1 / 118 · 812 / 1,191 / 1,299 | 102 / 0 / 18 · 142 / 1,534 / 1,794 |
| Combined | 899 / 1 / 0 · 30 / 100 / 134 | 68 / 0 / 112 · 444 / 903 / 956 | 112 / 1 / 7 · 141 / 1,550 / 1,967 |
| Combined, reverse | 899 / 1 / 0 · 29 / 118 / 177 | 66 / 1 / 113 · 380 / 1,059 / 1,145 | 110 / 1 / 9 · 119 / 1,479 / 1,851 |
| Original, reverse | 899 / 1 / 0 · 52 / 139 / 190 | 64 / 2 / 114 · 738.5 / 1,042.5 / 1,118 | 93 / 1 / 26 · 327.5 / 1,587 / 1,918 |

Keep the combination for this shape. It raised timely creates from 195 to 222 of 240
and timely search visits from 125 to 134 of 360. Useful throughput moved from
52.95 to 53.85/s at an offer of 60/s. Create p99 increased in the forward pair.
The [route ledger](models/owner_routes.csv) records zero of 720 whole searches within
100 ms. Of 720 first pages, 217 failed. Among 503 first successes, 105 second pages
were unavailable and 135 required a restart. All 263 completed second pages reached
the correct Detail. The [stage ledger](models/writer_stages.csv) uses nearest ranks for
individual ordinals. The separate 200 ms first-page arrival budget improved from
42 to 101 of 360. Failure at either cut remains a failed visit.

The [cost ledger](models/writer_cost.csv) includes publication commands and their replays
in 126 / 126 / 126 / 125 in-window HTTP Create starts. The [sampled resources](models/owner_resources.csv)
charge the listener inside each offer and the cluster-wide WAL delta through inspection.
The [pressure ledger](models/writer_pressure.csv) separates failed occupancy from successful
leader cost. HTTP outcomes, retries and probes never add to issuer success.

| Arm | 40001 / deadlocks | HTTP Create SQL calls / seconds | Held normal seconds / failed | Listener cores / peak MiB | WAL MiB | Peak positions, Subject / Discovery | Probe max ms, Subject / Discovery |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 375 / 0 | 15,478 / 62.488 | 68.337 / 32.436 | 1.022 / 707 | 110.09 | 26 / 19 | 2,066 / 3,672 |
| Combined | 318 / 0 | 13,184 / 42.316 | 46.797 / 12.202 | 0.980 / 717 | 86.97 | 18 / 19 | 2,210 / 2,925 |
| Combined, reverse | 307 / 0 | 12,913 / 42.979 | 47.310 / 16.340 | 0.992 / 704 | 105.58 | 25 / 29 | 2,502 / 3,667 |
| Original, reverse | 574 / 0 | 21,128 / 83.735 | 92.256 / 48.022 | 1.115 / 757 | 72.42 | 21 / 18 | 1,385 / 2,448 |

Three independent probe commands per arm produced 3 / 3 / 3 / 2 visible results.
One reverse-original command failed. Every scored durable birth reached both final
checkpoints and both physical projections. Both queues emptied by the last sample,
1.48–4.99 s after cutoff, and one sampled receipt per arm replayed exactly. These
short offers establish neither a sustained publication rate nor the 750/150/100 floor.
Use [the next budget](unified-capacity.md#the-remaining-cost-of-a-successful-birth)
to select the next single change.

### Initial resource roles and competing searches

On A, `mxjwf7b0-b98fa742` repeated the same 20-second arrivals on four fresh copies
of one seed. The frozen serving source was `32c29d0557f3a` with the combined birth
closure from `fbd4ba80199e6`, a passive publication observer and a passive rank observer
in all four arms. Only the inside arms changed the fresh insertion in
`access.index_current_resource_role` on the private restored database. They returned the
processed time at version one directly and kept the ordinary strict increment on conflict.
The test kept one listener, 32 Normal permits, 40 data connections and the same workers.
The [request ledger](models/role_routes.csv) and [publication ledger](models/role_stages.csv)
retain separate clocks. Every original was issued. In-window counts below exclude late success.

| Order | Detail / 900 | Search / 180 | Create / 120 | Late D / S / C | Failed D / S / C | Within 100 ms D / S / C |
| --- | ---: | ---: | ---: | --- | --- | --- |
| Original | 900 | 45 | 110 | 0 / 0 / 0 | 0 / 135 / 10 | 827 / 0 / 40 |
| Direct | 899 | 65 | 114 | 1 / 2 / 0 | 0 / 113 / 6 | 851 / 0 / 57 |
| Direct, reverse | 899 | 61 | 91 | 1 / 1 / 1 | 0 / 118 / 28 | 599 / 0 / 29 |
| Original, reverse | 899 | 54 | 101 | 1 / 0 / 1 | 0 / 126 / 18 | 654 / 0 / 20 |

The original pair delivered 2,109 on time out of 2,400. Direct insertion delivered
2,129/2,400. It lost six on-time writes and 31 sub-100 ms Details. Whole-search
successful arrival p50/p95/p99 went from 374/1,105/1,205 to 423/1,006/1,118 ms
in the forward order and from 875/1,311/1,497 to 1,165/1,644/1,728 ms in reverse.
The first page met its separate 200 ms diagnostic 123/720 times. No whole search
met 100 ms. These successful-only distributions cannot bound the tail of the offer.

[Create listener work](models/role_cost.csv) includes publication probes and replays.
Each side has 251 HTTP starts. [Resource samples](models/role_resources.csv) include
other routes, process CPU, peak RSS and cluster-wide WAL.

| Order | 40001 reports, first 6 s + later | At grant / Fact | SQL calls | Create leases s | Normal held / failed s | Listener CPU s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 220 + 107 | 35 / 38 | 13,344 | 46.314 | 49.866 / 17.961 | 19.546 |
| Direct | 180 + 93 | 15 / 47 | 11,867 | 35.188 | 37.975 / 10.220 | 18.748 |
| Direct, reverse | 186 + 224 | 15 / 92 | 15,283 | 84.543 | 87.935 / 52.974 | 20.571 |
| Original, reverse | 204 + 216 | 74 / 69 | 15,200 | 77.425 | 82.073 / 33.842 | 22.133 |

All 418 acknowledged writes including two late ones reached both final checkpoints
and both indexes. Final queues emptied by the last sample 1.90–2.85 seconds after
cutoff. All four sampled receipts replayed exactly. Ten of twelve auxiliary writes
became visible and two failed at creation. Across the original 480 writes, 51 failed
at deadline and 11 exhausted retries. Preserve the ordinary role function. The change
failed its decision rule in reverse and neither order cut serialization failures by 20%.
The grant reports fell 109 → 30 but those at Fact rose 107 → 139. These locations
cannot assign causality. The [overlap model](unified-capacity.md#when-two-search-attempts-see-a-pending-copy)
uses the same records to assess a separate timing proposal.

### History checks and Fact projection during Search

A `mxkev8pr-6c88d8d1` restored six identical 24-Book catalogues in A B C C B A
order. The [source and cost reducer](models/writer_variants.py) checks the
fixture hashes, server replies, matched seed and actors, durability, 40 connections,
32 Normal permits and every 20-second offer. Start at `32c29d0557f3a` with the
same combined page closure from `fbd4ba80199e6` throughout. A uses the previous
History guard. B uses the [exact History key](transactions-and-web.md#hold-the-account-seal-when-inserting-a-new-key)
at `933b554cb466a`. C also obtains the selection-state lock through the unique
arbiter and reads a fresh slot's expansion flag from its insertion, retaining
the separate read on conflict. Both publication workers remained active.

Every arm dispatched 900 Detail, 180 Search and 120 Create originals. A complete
Search includes the second page and a linked Detail. The [issuer ledger](models/commands_routes.csv)
separates **ending within the 20-second offer** from **finishing within 100 ms
of arrival**. Each row below combines the two orders. The latter count includes
only correct responses. All 7,200 originals remain in the denominator.

| Path | Detail in offer / ≤100 ms | Search in offer / ≤100 ms | Create in offer / ≤100 ms | Create late / failed | Replayed original |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 1,797 / 1,550 | 132 / 0 | 206 / 82 | 2 / 32 | 2/2 |
| B | 1,798 / 1,751 | 110 / 0 | 233 / 106 | 2 / 5 | 2/2 |
| C | 1,798 / 1,779 | 138 / 0 | 232 / 95 | 2 / 6 | 2/2 |

The [six individual runs](models/commands_writers.csv) show why the second
change stays out. B → C changed serialization reports by +36 in forward order
and −85 in reverse. It bought 27 more completed searches forward and one
in reverse, and lost nine and two 100 ms Creates. The B guard alone reduced
reports in both orders, from 339 to 267 and 335 to 263. Of 144 fewer reports
in aggregate, 149 fewer came in the initial six seconds and five more later.
Only 21 → 10 reports surfaced at the guard itself. Neither the statement
reporting the conflict nor the warmup boundary identifies its cause.

| Path | Create SQL calls | Normal seconds / spent on failures | Normal ms per in-offer Create | Listener CPU seconds | Cluster WAL MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 26,546 | 123.851 / 57.543 | 601.2 | 40.35 | 157.47 |
| B | 23,707 | 62.969 / 8.131 | 270.3 | 36.94 | 182.63 |
| C | 21,997 | 57.299 / 9.082 | 247.0 | 37.52 | 154.44 |

Include every listener start inside the offer, probes and retries through
drain. [CPU](models/commands_resources.csv) covers the sampled listener span
and WAL covers the cluster between inventory readings. In [both orders](models/commands_stages.csv)
B lost complete Search visits against A, 56 → 49 and 76 → 61. Of 360 queries,
the first pages within their separate 200 ms budget increased from 81 to 136 but correct first pages fell
from 254 to 242. In B the next request found the index unready 61 times and
needed a restart 69 times. Two of the other 112 visits finished after cutoff.
The 27 additional A → B in-offer births therefore came with 22 fewer complete
Search visits. Do not attribute a capacity improvement to the guard.

All 677 durable originals across the arms were covered by both owners at the
first drain check and present in both physical reads. The wider publisher queues
still had up to 15 Subject and ten Discovery positions pending. Maximum sampled ages
reached 567 ms and 499 ms respectively. [Publisher intervals](models/commands_births.csv)
and [predicate samples](models/commands_homes.csv) retain activity outside the
originals, including attempts that do not supply new writes. Keep the exact
History guard for its single-key contract. Price [home page sharing](unified-capacity.md#can-unrelated-homes-stop-sharing-an-index-page)
on the old A path with identical controls and require benefits across all three journeys.

From `models`, pass the returned run directory to `writer_variants.py`. In
scheduled order pass its six expanded writer directories to `offer_routes.py`
with and without `--resources`, `journey_stages.py` and `birth_intervals.py`.
Keep per-arm p50/p95/p99, late slots and every failure separate. Pass the
artifacts directory to `home_pages.py` and both run directories to `publisher_boot.py`.

### Can a reader find a Book as soon as the catalogue appears?

The [publisher records](models/publisher_boot.csv) start at publisher boot on A.
The table uses the first two logs, four Role and six command arms. The third log
holds the [layout comparison](unified-capacity.md#wider-spacing-does-not-reliably-improve-visits)
separately. Each fresh clone has the same
24 seed Books within its comparison. These are cold observations before the
scored 20-second offers. Neither clock measures the lag of a subsequent birth.

| First observation, seconds after boot | Fastest | Median | Slowest |
| --- | ---: | ---: | ---: |
| 20,480 Discovery population entries complete | 60.08 | 60.17 | 60.31 |
| Source and receiver sealed through home 4,096 | 60.08 | 60.17 | 60.31 |
| Physical Discovery identity and seed rows | 60.10 | 150.33 | 180.38 |
| Repair acknowledgement through home 4,096 | 150.28 | 165.43 | 210.90 |
| Unfenced Subject pass after the first | 150.28 | 180.44 | 240.91 |
| Both owners cover the seed | 206.14 | 236.17 | 281.13 |
| Native Book readiness | 223.40 | 243.26 | 295.38 |

Medians average the two middle times. The first five rows use roughly 30-second
samples. The [reducer](models/publisher_boot.py) keeps the preceding sample and
the first positive one. Each boot reached another Subject pass. One reached a
third. In **five of ten** first active-row queries the alias was already readable
but the query found no active publication. All five positive observations recorded
a fenced pass and a retained engine cut. Readiness followed owner coverage by
5.22–18.31 seconds per boot. Neither a negative sample nor a later success
establishes the exact moment when the publisher released its fence.

Keep the original reading. Observe activation, fence release and the original
repair acknowledgement again at readiness, the verified reference and drain.
For runs of n consecutive eligible stock pages, grouping up to four could remove
at most `n − ceil(n/4)` scheduling steps. With 120 pages, saving ten seconds
would require 111.1 ms net per removed step. Count actual eligibility before
changing the schedule. Reopen custody and definition at each page, persist its
own progress and keep the final physical check, reconciliation and writer release.

### Placement rejection

The [mixed placement inventory](../../../scripts/performance/README.md#mixed-record-placement)
in `mxjnjfj8-d75cfc2e` measures a fixed-column lower bound. Each 100 logical objects include
six Books, four cited Subjects, two adoptions, four threads with opening posts, 20 replies,
ten retained revisions, 40 active votes, two chapter releases and 12 private checkpoints.
The two search projections each need ten documents per 100 objects. The lower bound excludes
both indexes, variable payloads, physical overhead, extra history and maintenance headroom.

| Records | Documents per projection | Fixed GB | Fixed GB excluding Book inventory |
| ---: | ---: | ---: | ---: |
| 1 billion | 100 million | 208.04 | 141.44 |
| 3 billion | 300 million | 624.12 | 424.32 |
| 10 billion | 1 billion | 2,080.40 | 1,414.40 |

At ten billion even the smaller fixed bound exceeds one nominal TiB. Including heap
headers and primary keys [also rules out three billion](shared-placement.md#cost-of-the-current-rows).
At one billion, the pending inventory with selected indexes exceeds an 80% disk budget.
Use [the measured prices and sensitivity](shared-placement.md#calibration-and-what-could-fit)
to screen replacements. None of these estimates qualifies a physical deployment.
