# Why Home and Search spend hundreds of database calls on one page

## Finding

The interactive Kernel repeatedly builds a full Subject for each logical partition represented in a page of search candidates. Most candidates in the sampled page belonged to different partitions on the same PostgreSQL database. Disclosure, summary hydration and the final currentness check revisit those keys. A page therefore pays for transaction setup, routing, facts and permissions many times. A separate readiness failure affects catalogue lists ordered by collection count.

## Measurements

The November 23 local Aspire dashboards contained these successful Kernel requests. PostgreSQL counts include transaction control and timeout statements. Times are individual request durations. Database spans overlap.

| Request | Rows | HTTP time | PostgreSQL operations | OpenSearch requests |
| --- | ---: | ---: | ---: | ---: |
| Home feed, managed dashboard | Unrecorded | 2,003 ms | 1,464 | 17 |
| Home feed, standalone dashboard | 20 | 750 ms | 1,478 | 17 |
| Book list with descriptions, standalone dashboard | 20 | 1,862 ms | 808 | 13 |
| Discovery text search with descriptions and kind metadata, standalone dashboard | 10 | 1,971 ms | 3,369 | 17 |

The managed Home trace ID is `b2bf659a0ea79c4c98fd2e88a8e0092f`. The standalone traces are `a15a8e7789832899a357f881d4f3b6a7` (Home), `cb7b4881f28d4c4ce4ca2cdf06d70019` (Book) and `c3542f66b4411377a3d84df7aad15d46` (Discovery). Their row counts came from the HTTP responses. Aspire omits query parameters and row counts.

A separate Kernel on the same development database and index counted calls at the PostgreSQL client. Each pair used the same anonymous reader and language preferences (`zh-Hant`, `en`). Home requested the home stream, Book requested `schema:Book` with descriptions, and Discovery searched for `CLANNAD` with descriptions and eight kind slots. All six returned the requested number of rows. The counts include the first request's initialization work where applicable.

| Request | SQL for one row | SQL for the normal page | Repeated work on the normal page |
| --- | ---: | ---: | --- |
| Home | 257 | 1,452 for 20 | 78 Subject-header reads, 78 term reads, 78 public-rating reads and 143 permission-clock reads |
| Book | 158 | 808 for 20 | 40 each for Subject headers, terms and public ratings, plus 84 timeout saves and 84 restores |
| Discovery | 576 | 3,364 for 10 | 396 commits, 281 identical partition-metadata statements and 225 permission-clock reads |

## Repair the shared read path

1. Give Semantic a bounded page read for exact candidate keys. Group keys by physical database, bind the logical partitions in one repeatable-read snapshot per database and read each required row kind in batches. Return the position and explicit result for each requested home and key. Use the existing Accounts multi-home reader and the [data access contract](../architecture.md#data-access) as precedents. Preserve the existing source for consumers that need complete indexing records. [Accounts reader](../../services/kernel/src/access/account-discovery-source.ts) · [Semantic source](../../services/kernel/src/semantic/search-source.ts)
2. Separate qualification from presentation. Home and Discovery currently hydrate the candidate window before trimming it. Discovery also calls the same path for kind counts. Batch the exact evidence required by the predicate and the reader's permissions, including text, relations or ratings when relevant. Construct descriptions, covers and reaction displays for selected rows. Kind counts still need current disclosure evidence for every witness. Book's normal Web request asks for descriptions and takes the full disclosure path. Carry that field through the batched read. Preserve refill, ordering and cursor behavior when candidates drop out. [Candidate selection and counts](../../services/kernel/src/search/discovery-service.ts) · [Book candidate path](../../services/kernel/src/search/service-execution.ts) · [Feed reactions](../../services/kernel/src/content/feed-subject-reactions.ts)
3. After hydration, open a fresh batch to verify each required partition position, identity, type, visibility, redirect and security revision. Preserve source-readiness, permission, coverage and generation checks, with their current restart or refusal outcomes. Reuse observations only within the snapshot and reader that produced them. For Home reactions, maintain both permission checks around the count and viewer reads. [Discovery recheck](../../services/kernel/src/search/discovery-current.ts) · [Batch permission decisions](../../services/kernel/src/search/http/catalogue.ts)

A read-only experiment compared the same 20 Home IDs across 20 logical partitions. Within one snapshot, keyed batches for partition state and position, Subject headers, and latest redirects returned identical rows to individual lookups. Those three row kinds took **3 statements instead of 60**. This validates batching on the sampled keys. Full disclosure, cross-database movement and end-to-end latency still require implementation tests.

The latest isolated Kernel replay on the Aspire database and OpenSearch index returned 20 Home results in 306 SQL calls, 20 Book results in 109 calls, and 10 Discovery results in 311 calls. The Discovery path performed zero per-candidate projection builds, compared with 21 before the read-only owner check. Native candidate and anchor checks retained the same per-page work as 64, 512 and 4,096 unrelated Subjects were added to a base population of 32,768.

Requests for 100 results also exposed duplicate final Source work. Ordinary Subject lists repeatedly looked up the same registration and bootstrap per home. The batched proof uses one registered cut and addresses only the nominated homes through the retained subscription protocol. Discovery reuses its immutable cut across the first serving window and retains independent start and final observations. The unchanged 1,000-input limit held for 100-result Book, Movie/TV and Discovery pages. First and second pages contained no repeated IDs. For a broad 100-result Discovery request, batching slot reads reduced Semantic fact SELECTs from 1,056–1,088 to 8 and separate adoption SELECTs from 392–408 to zero. Two broad text first/second page pairs returned 100 hits on each page in 0.82–1.35 seconds. Some cold probes during concurrent test startup still exceeded the two-second deadline.

## Restore catalogue readiness and remove idle load

The published Home catalogue fallback returned HTTP 200 with all four embedded lists returning `503 index_not_ready`. Each requested collection-count order. All four corresponding builds were still building with `population_verified=false`. Three had finished reading raw candidates, including the empty Recipe list. The active OpenSearch aliases were present. Ordinary preparation has a 1,000-candidate cap, so retrying cannot publish a large unrestricted type. [Preparation completion](../../services/kernel/src/search/public-filter-consumer.ts) · [Durable verification](../../services/kernel/src/search/public-filter-custody.ts)

A native OpenSearch growth replay compared identical ranked results for 12 output slots and one lookahead over 512, 4,096 and 32,768 synthetic Subjects, including exact type terms and many zero counts. The existing name-sorted layout used 662, 5,288 and 42,286 profiled iterator steps for the dense type's first page. Physically sorting by type, count, name and ID used 28, 52 and 72 steps for the same page. After a fixed frontier of 3,000, the physically ranked layout still used 3,984 and 6,162 steps at the larger scales. A packed keyword with a range constraint reduced iterator steps on the dense continuation from 60 to 64, but OpenSearch's reported query time grew from 9 to 27 ms as it expanded the range. A segment sort or packed range alone gives insufficient evidence of deep-page cost. Use an exact indexed tuple seek and prove both first and deep pages under a published cut.

The production rank publisher built 3,545 entries from the active Aspire Subject generation. The full tuple set matched every visible OpenSearch document, including type, count, normalized name and security revision. All four Home catalogue fallbacks returned 200 inside one 151 ms page request. Book and Movie/TV first and second pages matched the engine order. In the PostgreSQL growth fixture, 8,192 matching Subjects per selected type and 16,384 unrelated Subjects required eight index entries per type for seven output slots. The first page and the page after raw position 14,745 had the same row count, with 11–13 shared blocks per seek at that scale.

The managed Aspire replay ran 30 requests at concurrency two. All passed, including the nested Home statuses. Six observations per shape gave median latencies of 682 ms for Home feed, 446 ms for Book 100, 372 ms for Movie/TV 100, 1,018 ms for broad Discovery 100, and 86 ms for Home catalogue. The slowest samples were 897, 493, 448, 1,261, and 137 ms respectively.

During a separate six-second sample, the HTTP Kernel sent and received zero PostgreSQL bytes while the database averaged about 1,118 commits per second and the worker exchanged about 2 MiB/s with it. All 8,192 review receiving rows were ready with no pending work, yet the recovery cursor was updated 25 times in about four seconds. Wake promptly for pending work, schedule the rotating recovery sweep separately, and back off repairs that revisit an unchanged dependency. Retain durable catch-up after missed wakes or worker restarts. Aspire also fetches the Web's real `/en` page for recurring health checks. Keep the meaningful first-page startup check and give recurring liveness a cheap endpoint. [Receiving scheduler](../../services/kernel/src/search/review-discovery-receiving.ts) · [Repair scheduling](../../services/kernel/src/search/public-preparation.ts) · [AppHost probes](../../aspire-apphost/apphost.mts)

An isolated A/B test ran the two native History workers for 2.20 seconds each on equivalent idle PostgreSQL databases. They went from 1,986 SQL statements and 720 transactions to 64 statements and 32 transactions. Native delivery tests also resumed real pending family and provenance work after the idle workers had backed off.

After restart the managed worker retired the obsolete Subject publication scheduler and the exact expired ordinary preparation. The latter stopped its 30-second retry after fencing the original claim, closing its PIT, aborting its Source bootstrap, and reclaiming its prepared header and segments. A native regression also started a fresh preparation under a different bootstrap.

## Acceptance

Replay the three HTTP shapes above at one and full page size, with descriptions and kind counts enabled where the Web requests them. Count SQL by row kind, physical database and phase. Within one batch, adding candidates on the same database should add keyed rows without another transaction per candidate. Compare IDs, order, counts and cursors. Exercise a permission revocation, a redirect and a moved partition between initial and final reads. Report warm p50 and p95 under the same concurrency and worker load. For the fallback, check the status of each embedded list. For the worker, measure idle writes and the time to serve the next real change.
