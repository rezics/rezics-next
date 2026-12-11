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
