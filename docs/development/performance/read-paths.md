# Search, authorization and read paths

[Runtime performance index](README.md) · [Search capability acceptance](../../goals/search.capabilities.md)

## Access cost: evidence against a blanket redesign

| Evidence                                                                                                                                                                                                                                           | What it establishes                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 12 successful low-load title traces: median 88.5 PostgreSQL commands, 14 named clock/formula permission calls, 2.78 ms summed in those named spans, 63.68 ms full HTTP. Small 1- or 3-hit cases had 14 named calls; 11 hits had 16.                | These named calls did not dominate this traced cohort or scale one-for-one with hits. This excludes other policy-dependent work and does not attribute loaded latency. |
| Independent 72-request low-load medians: anonymous Detail 23 SQL, 3 named permission calls, 0.62 ms summed named spans, 8.40 ms HTTP; Discovery 87 SQL, 14 named permission calls, 2.59 ms, 43.63 ms HTTP.                                         | Point and list paths have different costs. Do not divide medians to claim a causal percentage.                                                                         |
| A request-local policy graph candidate preserved 672 decisions. Four isolated arms for 80 rounds took 948/661/585/902 ms (control/candidate/candidate/control); registered 350/s mixed 222.40 → 193.55 correct/s; 150/s Search-only 83.60 → 76.35. | The candidate was rejected. Faster evaluation does not establish lower end-to-end cost.                                                                                |
| Anonymous Home exact batching: 2,952 → 144 policy evaluations over 36 reads with equal payloads, no repeatable HTTP improvement.                                                                                                                   | Policy call count alone is not an acceptance metric.                                                                                                                   |
| Committed staged list presentation `c9355017c89`: 72 identical full ranked results and continuation presence, SQL 12,151 → 6,537; p95 91.01 → 57.95 ms in the paired sequential test.                                                              | Reusing exact shared presentation evidence is useful. The mixed/freshness outcome still needs its own gate.                                                            |

## Initial registration and repair

Change `e6136033e50` bounds ordinary registration by the size of one native enrollment group and the live
input budget. The last group seals the original cut. A subsequent repair turn opens its PIT. In a fresh
native registration, the old backend executed two enrollment transactions for the first 18 homes (16 and
2), followed by receipt verification and adoption. The candidate used one enrollment transaction and
adopted its 16 receipts. Over the next 144 homes from the same starting position, statements fell from
176 to 144 and commits from 24 to 18. All 4,096 homes acquired distinct, complete original receipts on
both runs. The regression verifies monotonic progression, the 16-statement ceiling on every continuation,
and actual PIT adoption on the original bootstrap. The initial capture request is outside these per-turn
figures. Later consumer repair still fails the one-frontier bound or exhausts the existing small fixture's
256-turn loop. The isolated enrollment proof does not qualify full repair or steady-state Book indexing.

## Subject Detail admission

The mounted Subject Detail read shares its live normal permit with sequential Access preparation. The earlier path
released the permit, prepared through a separate admission, then reacquired to continue the same read. The existing
Access preparation API can share an active permit from the same request. Explicit waits for unrelated work still
use the separate yield boundary. On disposable PostgreSQL 19, the anonymous Book HTTP regression returned the
expected Subject with one normal admission and released all permits. The measurement covers the single request's
composition. Mixed-load queue time and throughput need their own paired run.

Global Detail can use the exact effective revision release from its authorized Subject snapshot. The mounted
scalar Book case preserved the Subject and its property labels with zero additional release existence probes.
The control on `fb28226f64b2e` issued one probe. The mounted historical case reads the original Book after a
new active release removes its property. Other Contexts retain the stored release custody lookup. The current
activation read used by related summaries and viewer actions remains separate. [Native HTTP controls](../../../services/kernel/test/semantic/subjects-http.test.ts)

For an unmetered anonymous Global Detail with an effective revision release validated in the Subject snapshot,
the main Subject read and current reference labels now share one normal admission. They keep independent database snapshots. The
label snapshot supplies the original reference visibility to the existing Access decision for every requested ID.
Only allowed references proceed to redirect resolution, which still checks the target in that snapshot. The final
imported-Source disclosure check still observes current custody before returning the answer. Other shapes retain
their existing admission and evidence path; metered work requires its own accounting proof.

The mounted PostgreSQL 19 pair used the same scalar Book and a Book with public and moderated author references.
The linked request went from two normal admissions to one and from one standalone reference visibility statement
to zero. The scalar request used one admission in both arms. The public author label and signed Detail session
were returned, and the hidden author was absent from the response. Both arms passed the mounted HTTP file.
Candidate `mxcu3yie-328fafc0` also passed the Source withdrawal file, for 16 tests and 248 assertions.
The baseline `mxcu3x41-b57f3f5f` used `9fa99999c5bac`. The identity writer then gained a native receipt
and exact Source history. Its corrected related-read suite passed all four tests; a second rename now
records the previous and current physical label revisions with two Source append calls. The read still uses
the term head's support transaction for disclosure.
[Identity writer contract](../../../services/kernel/src/semantic/README.md) ·
[Native identity custody check](../../../.temp/neon-performance-audit/side-effects-wave-5/identity-history/native-identity-custody.log) ·
[Derived-agent guard](../../../.temp/neon-performance-audit/side-effects-wave-5/identity-history/native-derived-agent-guard-final.log) ·
[Mounted HTTP control](../../../services/kernel/test/semantic/subjects-http.test.ts) ·
[Source withdrawal control](../../../services/kernel/test/semantic/subject-detail-source-withdrawal.test.ts) ·
[Candidate receipt](../../../.temp/neon-performance-audit/side-effects-wave-4/detail-references/mounted-candidate-final.log) ·
[Baseline receipt](../../../.temp/neon-performance-audit/side-effects-wave-4/detail-references/mounted-control-final.log)

In the observed arm of A's earlier durable mixed run `mxbv9hr6-eb4c2467`, all 1,769 captured successful Details
had two normal admissions. Detail accounted for 499.282 of 640.737 measured permit-seconds. The 1,721 successful
Details with two positive in-window holds spent 419.457 seconds in the first and 74.279 seconds in the
second. The reference work still uses permit time. This change removes a queue re-entry and a statement.
Current mixed-load p95 and correct throughput require a matching load run.
[Observed admission trace](../../../.temp/neon-performance-audit/a-mixed-durable-result/observed-http/listener-0/admission.json) ·
[Managed A workload](capacity.md#post-merge-mixed-diagnostic)

On an authorized Detail snapshot, the Link checkpoint query now carries the first remaining caller
requirement and the pending merge result for a viable local suffix. The existing native outbox read
still verifies every envelope in that suffix before either observation can establish readiness.
The mounted comparison deliberately leaves the checkpoint behind the Link worker's own completion.
Checkpoint and merge-probe statements fell from two to one with a same-home session and from three
to one when a foreign session component also had to be checked. Each arm retained the independent
suffix read. An ahead same-home requirement, an uncovered foreign component and an unfinished merge
each refused Detail. A current foreign checkpoint allowed the complete response.
[Baseline native receipt](../../../.temp/neon-performance-audit/side-effects-wave-7/detail-link-freshness/control-native.log) ·
[Candidate native receipt](../../../.temp/neon-performance-audit/side-effects-wave-7/detail-link-freshness/candidate-exact.log)

## Calendar search opening metadata

Calendar-filtered Subject and released Search share one mapping observation for the name-sort format
and calendar readiness marker. Released Search also uses the exact UUID from the marker's live settings
check as its opening physical identity. The separate closing recheck still observes current native state.
The native mapping-control sequence fell from two mapping and two settings requests to one of each.
The replacement-incarnation control still refuses a marker from the previous physical index.
[Native mapping control](../../../services/kernel/test/search/native-generation-metadata.test.ts)

## Source-level mechanisms

**Repeated presentation and proof.** [Discovery currentness](../../../services/kernel/src/search/discovery-current.ts)
already batches summaries. The staged list change shares preparation and closing evidence; it does not remove all
repeated reads. A guarded intrinsic path in the inspected working candidate reads the terms and complete summaries
again at closing. This candidate is not a committed baseline. Use terms, presentation, policy dependencies, identity
mappings and authoritative revisions from an opening read, then close against compact exact evidence where the
owner can prove completeness. Fall back to the full owner read otherwise.

A separate committed cross-home metadata read (`5d6ed07532d`) reduced 505 SQL statements to five for an
equal ordered 101-home response in one owned snapshot. On 72 ordinary Details, commands fell only 1,872 →
1,800 and p95 did not improve (18.08 → 20.26 ms). Batch the proven hot shape; do not extrapolate its large
cross-home win to point reads.

**Related-item projection.** `8c8813e6349` replaces repeated linear searches for an already checked related
target with lookups in the request-local map. A persisted 1/4/8/16-work growth fixture counted 1/10/36/136
visited keys before and 1/4/8/16 lookups after; returned facts and labels matched (123 assertions), and
three native suites passed 20 tests / 543 assertions. This changes the lookup term from quadratic on that
shape to linear in the number of facts and mapped inputs; it does not eliminate other projection costs.
The ordinary 72-title HTTP corpus did not exercise these generic related-item lookups, so it cannot measure
the change's throughput impact. A separate summary-proof candidate cut native summary statements 144 → 72
for the same title corpus but moved full HTTP p95 from 65.17 to 67.39 ms; it was not promoted.

**Search candidate positions.** `9c978309e0e` checks each candidate only against the current Source position
of its own home. Previously each of `H` homes walked all `N` Subject candidates. Regrouping by the already
validated routed identity makes the total candidate-position comparisons linear in `N`. Every nomination,
including a duplicate with a later position, must still pass its own check. A native HTTP comparison matched
all 72 original title searches and six 6-, 20- and 50-result catalogue pages. The title cohort used 346 versus
112 position checks and recorded p95 61.58 versus 54.71 ms. A 50-result page with lookahead used 2,601 versus
51 checks. These timings came from alternating sequential requests with counters enabled. They do not establish
mixed-load capacity.

In a registered A comparison, each arm restored the same 7,271-Subject snapshot and ran the ordinary worker,
four HTTP processes and the same 20-second open-loop mix at 350 arrivals/s. Only the candidate-position
loop changed. Both arms matched all 144 ordered preflights and 144 complete Detail digests. Reference and
candidate respectively delivered 176.55 and 159.80 correct in-window responses/s. Successful p95 for
Detail/Search/Create was 527/1,121/1,441 ms and 580/1,153/1,606 ms. HTTP 503 counts rose from 3,409 to
3,746. There were zero wrong and zero missed arrivals in both arms. Both had one HTTP 409. Late completions
of 60 and 57 were excluded from correct throughput.

Sampled Book arrival/settlement rates moved from 11.77/6.83 to 9.70/6.73 per second. Slower arrivals
account for the smaller backlog increase. In-load visibility had only two successful observations on the
reference and one on the candidate. Mean HTTP PostgreSQL checkout was 0.124/0.136 ms, compared with
17.67/19.79 ms of connection hold time. This single pair fails the mixed-service gate. The linear
comparison bound still holds.

**Preparing repeated SQL on a physical connection.** Four list, slot, rating and review reads used the
same SQL and parameters with per-connection statement names. In 144 alternating original-title reads per
arm, SQL text sent to PostgreSQL fell from 1,517,831 to 706,463 bytes and title p95 from 52.81 to 48.20 ms.
The 12 catalogue pages per arm had p95 of 375 and 440 ms. All 156 paired responses matched.

On the frozen 7,271-Subject fixture at 350 offered requests/s, both arms matched 144 ordered Search
responses and 144 full Detail digests. k6 dispatched 7,001 requests per arm for the 7,000 planned slots.
The results below exclude late successes from correct throughput. The latency columns cover successful
responses. The baseline also returned one HTTP 409. Neither arm returned a wrong result or missed a dispatch.

| Variant | Correct/s | Successful p95 in ms, Detail / Search / Create | HTTP 503 | Late successes | Books committed / settled per second in sampled window |
| --- | ---: | --- | ---: | ---: | --- |
| Reference | 168.00 | 538 / 1,041 / 1,506 | 3,579 | 61 | 11.39 / 6.91 |
| Four named statements | 161.30 | 593 / 1,201 / 1,610 | 3,717 | 58 | 10.23 / 6.72 |

Mean foreground checkout/hold was 0.119/18.324 ms on the reference and 0.164/19.495 ms on the candidate.
Two reference Books became visible during load, with a maximum observation of 5,496 ms. On the candidate
one became visible in 2,338 ms and three additional probe creations failed. These windows support retaining
the reference. Reducing SQL text transmission left the number of required native observations intact.

**False restarts on broad signals.** A committed Discovery path compares partition position before comparing the
matched subjects. A write to any selected home can invalidate proof even when no relevant data changed. If
independent unrelated writes arrive as Poisson processes with rates `λ_i`, a proof window of duration `Δ` sees
no such write with probability `exp(-Δ × sum(λ_i))`. This is an explanatory model, not a measured restart rate.
`373cd93ad8a` already closes one Detail case using a bounded link-neutral suffix; relevant pending changes still
refuse the read. Prefer exact owner revisions, including negative dependencies, or a bounded verified event slice.
Checking returned IDs alone gives no proof of new eligible candidates, ordering, NOT, facets, or lookahead.

**Relationship fanout.** [Character/person projection](../../../services/kernel/src/search/character-person.ts)
reads implicated source homes in sequence and revisits them after matching. Invoking it per accepted person can
produce up to `2 × K × H` awaited home reads for `K` results with `H` homes each in one 256-key group, before other
relation checks. The shape is reachable; this is not a measured cause of simple-title latency. Group unique
`(home, key, authority snapshot)` dependencies across the page while retaining edge provenance and per-result
qualifiers. For homogeneous acceptance fraction `p`, returning `K` visible matches needs about `K/p` raw
candidates on average; safe predicate pushdown can reduce that input cost. Never expose withheld hits through
counts or pagination.

**Realm and Reader.** [Space read](../../../services/kernel/src/community/space-read.ts) reads and authorizes
a Space before and after a separately authorized Realm check. A closing owner-version check can avoid the second
full Space payload only if it preserves Realm bans, lifecycle, authority and the deadline.
[Reader native mapper](../../../apps/web/src/books/reader/native-mapper.ts) takes `7+d` catalogue calls on a
successful same-release chapter with `d` parent nodes: opening and closing revision pairs, body, two neighbors and
`d` serial parent requests. The idealized network depth is `4+max(d,1)`. A bounded owner-side breadcrumb read can
make the network traversal one operation without making examined work constant. Preserve per-node visibility,
order, fixed release, depth, cycles and the terminal currentness check. See [the Reader ancestry candidate](reader-ancestry.md) for the
owner seam and the remaining mounted proof.

## Industry designs and limits

- [Google Zanzibar §§2–3](https://www.usenix.org/system/files/atc19-pang.pdf): batch relation reads, deduplicate
  simultaneous work, reuse intermediate results, and use specialized set indexes for deep/wide groups. A token
  sets a causal freshness lower bound. It does not by itself guarantee a newer revocation made by another actor
  is visible to someone presenting an older token.
- [Meta Unicorn §8](https://www.vldb.org/pvldb/vol6/p1150-curtiss.pdf): return lineage identifying the edges
  that support a match; a privacy authority verifies a sufficient visible path. End-node authorization does not
  prove the edges. This suggests carrying exact Realm/credit/spoiler dependencies, not trusting the search
  index as final authority or inheriting Unicorn's semantics for counts and pagination.
- [AWS Cedar level validation](https://docs.cedarpolicy.com/policies/level-validation.html): bound dereference
  levels to select sufficient policy inputs, with freshness and physical input retrieval remaining caller concerns.
- [Meta FlightTracker](https://www.usenix.org/conference/osdi20/presentation/shi): session tickets can preserve
  read-your-writes through caches and cross-shard projections. They do not replace authoritative Access checks.

## First proof

Use a frozen candidate with two principals and shared cross-home dependencies. Compare ordered full payloads,
withheld lookahead, counts/facets and cursor presence, not just IDs. Race unrelated same-home writes against a
relevant hide, deletion, role change, redirect, expiry and a previously absent candidate becoming eligible.
Require an unchanged page for the irrelevant case and the existing correct refusal or recomputation for the
relevant case. Count touched keys, commands, remote round trips and foreground permit-time on the exercised branch;
report fallback cohorts separately.

## Current Subject summaries on Collection previews

The current-summary reader validates the requested home owners on each observation. For active homes
on one physical node, one statement seeks the exact routed original IDs. Other readable topologies
keep individual home bounds. Moved and missing homes fail the read. The initial projection and final
verification each prepare fresh authorization. Root Access can decide visible IDs together. Derived
Access and metered callers keep their individual permission adapters.

Four fresh mounted Kernel processes read clones of the same database in reference, candidate,
candidate, reference order. The public Collection contained 18 distinct native Subjects, including
15 subsequently hidden through the mounted API. Each process served 12 anonymous
`GET /v1/collections?view=FULL&preview=3` requests for the same curator. All 48 response bodies had
the same SHA-256 digest and the same three ordered, currently visible members. The client used the
Kernel's HTTP handler in-process and consumed the full body.

| Reader | Calls | Median SQL commands | Median latency (ms) | p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Per-home and per-original | 24 | 228 | 68.03 | 132.83 |
| Colocated homes and bounded Access decisions | 24 | 78 | 26.24 | 85.75 |

The table includes the first request to each process. Excluding those first requests gave 22 reads
per arm and p95 79.84 and 35.61 ms respectively. Native regressions also covered 100 sparse original
IDs, a later visibility change and a collection mutation during projection. The mixed workload has
no Collection list requests.

## Ranked candidate homes and lexical evidence in the same statement

Candidate `75cc1c01b4f` on `codex/search-candidate-source-roundtrips` reads the original home,
Subject, term heads, active release digest and presence of selected statements together. The query uses
the requested routed keys and returns a home witness for absent Subjects. Positive selected statements
still require their native source, release, lifecycle and disclosure checks. The separate closing
observation is retained. A concurrent native home move was admitted during the opening read. The
snapshot returned its original state and the next read refused the moved home. The terms-only regression
passed on the candidate and failed on the reference when it counted more than one data statement.

Both readers returned identical results for 144 ordinary title searches (the 72 inputs repeated) and
12 catalogue pages with 6, 20 and 50 requested results. Total title SQL commands fell from 14,417
to 12,761 and title p95 from 61.56 to 55.15 ms. The small 12-page sample included a first request to
each process and its p95 rose from 399.41 to 874.42 ms. A separate 54-pair catalogue sample with
fresh processes matched every response and had p95 of 157.21 and 127.68 ms respectively.

A 20-second open-loop comparison restored the same 7,271-Subject native and search snapshots on
registered host A for each arm, with four HTTP processes, the ordinary Worker, synchronous durability
and 350 scheduled arrivals/s. Each arm sent 7,001 requests, matched 144 ordered signed/anonymous
preflights and 144 complete Detail digests, and returned zero wrong results. Success p95 excludes
errors. The in-budget counts include every offered slot in their denominators.

| Source | Correct/s, Detail / Search / Create | Successful p95 in ms, Detail / Search / Create | Correct in <100 ms, Detail / Search / Create | 503 / 409 / late success | Durable unique creates |
| --- | --- | --- | --- | --- | ---: |
| Separate reads | 134.95 / 14.65 / 9.85 | 540 / 1,264 / 1,508 | 67/5,251 · 0/1,050 · 0/700 | 3,748 / 2 / 62 | 208 |
| Combined read | 135.45 / 16.45 / 9.90 | 576 / 1,178 / 1,576 | 103/5,251 · 0/1,050 · 0/700 | 3,701 / 0 / 64 | 206 |

Sampled Book births/settlements per second were 10.12/6.73 and 10.38/6.61. The active index backlog
grew by 3.39 and 3.78 Books/s. The reference observed two in-load visibility probes (maximum 5,393 ms)
and one failed probe creation. The candidate observed one (6,819 ms) and two failed probe creations.
Mean HTTP database checkout/hold was 0.139/19.862 and 0.118/18.876 ms. Mean Worker checkout/hold was
8.544/11.860 and 9.386/12.088 ms. WAL was 3.61 and 3.69 MiB/s. The trial reduced foreground Search
service time, while Detail and Create p95 and the sampled index backlog rose. The combined reader
remains on its candidate branch.

### Reusing lexical evidence for the closing anchor

An isolated HTTP comparison removed the intermediate Subject anchor query on the branch whose
closing lexical observation already reads every nominated Subject and home. It retained the separate
summary authorization, release observation and whole-query closing check. Two alternating passes
used all 72 unchanged titles and six catalogue pages of widths 6, 20 and 50. All 156 pairs agreed on
ordered hit payloads and continuation presence. The title checks also required the expected Subject
and match evidence. These checks cover stable inputs, without concurrent revocation or mixed writes.

| Input per arm | Subject anchor/term statements, reference / candidate | All PostgreSQL commands | HTTP p95 in ms |
| --- | ---: | ---: | ---: |
| 144 original titles | 432 / 288 | 12,905 / 12,473 | 50.55 / 54.84 |
| 12 catalogue pages | 24 / 24 | 1,127 / 1,128 | 344.91 / 591.34 |

The combined p95 moved from 104.57 to 86.03 ms even though both individual cohorts had higher
p95. The per-route results stopped promotion before a mixed-capacity run.

## Temporal exposure reads

Ordinary gated requests check the opening at their request time in one standalone read. Metered requests and reads with a native time witness still acquire the partition evidence and opening in the same repeatable-read transaction. The exposure management API now seeks all selected groups in that snapshot. It checks the management grant and action advice both before and after the read.

On one freshly migrated database, 28 alternating pairs of authorized HTTP requests to the installed management route returned byte-identical full pages containing 18 groups. The number of temporal opening statements fell from 18 to one. Median/p95 elapsed time was 20.06/30.20 ms before and 11.39/22.26 ms after. The control failed the one-statement regression and the candidate passed. Temporal boundaries, concurrent grant withdrawal, private-beta handling and signed keysets retain their owner checks.

A separate paired run of the ordinary gate change compared 144 ranked responses to 72 unmodified catalogue titles and 12 catalogue lists of width 6, 20 or 50. All ordered result and continuation checks matched. SQL commands on the original titles fell from 12,761 to 12,473. Their sequential p95 was 51.32/51.64 ms. In the smaller width cohort p95 was 350.92/484.89 ms. These runs do not establish mixed-load throughput for the gate change.

## Global statement display on Subject Detail

A proposed statement can create a slot expansion marker before it contributes anything to
Global display. The original Detail read treated any statement history as a reason to resolve
the release's declared properties. On 72 unmodified titles, all 72 Subjects had statement
history and imported term provenance. Of these, 63 had no compact assertion, Global adoption
or current Global rejection. Nine had a Global adoption. Three had current Global links.

Candidate `600acf3b433` seeks compact assertions, Global adoption, current Global rejection,
private statement disclosure and the existing relation evidence on the original snapshot.
A positive input hands the Subject to the ordinary resolver, which retains compact values,
deprecated rejections, authorizations, source checks and Context selection. A mounted native
regression first creates an unselected proposal, then rejects it and reads its deprecated
value. It also reads a separate compact assertion. The candidate passed all 19 assertions.
The original classifier failed the expansion-only check. The committed service and test
also passed in a clean export of the candidate branch.

Eight alternating passes over the same 72 originals compared public Detail bodies byte for
byte to the independently captured local reference, using `zh-Hant,en`. All 576 pairs matched.
The reference and candidate issued 14,281 and 13,273 SQL commands. Mean request time fell from
7.13 to 6.24 ms, median from 6.16 to 5.04 ms, and p95 rose from 10.96 to 11.79 ms. Candidate
latency was lower in 465 pairs. These numbers use sequential mounted HTTP and the local catalogue.
The registered mixed workload uses its own frozen catalogue and independent body digests.

An ordinary anonymous Global Detail now carries the original Source from the support revision
already joined to each active term head in the main snapshot. The first sequence carries the
payload for that head. Eight aliases in one language contributed one Source value, alongside
one for the label head. Native revisions contribute known null evidence. An absent first
sequence or a separate statement revision uses the existing exact revision lookup.

The mounted pair went from one standalone support statement to zero for the imported
term-only Book. A Book whose terms and selected statement used different Sources retained one
batched statement and reduced its input from two revision keys to the statement key. The
ordinary fence read and fresh closing disclosure check retained their own snapshots and owner
proofs. The tests compare both Sources in the live result and then withdraw one while retaining
the other's selected statement and attribution. The historical 72-title sample establishes
the prevalence of imported terms. Aggregate p95 and correct throughput require a load pair.
[Baseline receipt](../../../.temp/neon-performance-audit/side-effects-wave-6/detail-term-source/control-provenance.log) ·
[Candidate receipt](../../../.temp/neon-performance-audit/side-effects-wave-6/detail-term-source/candidate-provenance.log) ·
[Source support contract](../../../services/kernel/src/semantic/source-record-attribution-contract.md)

On the frozen service source, the existing Context-default suite passed on both readers. Both
also failed the same two of six decision cases and thirteen of seventeen attribution cases.
Those failures remain open. The two Global adoption and rejection cases passed on both readers.

On registered host A, a fresh restore of the same 7,271 Subjects and search index ran the
ordinary Worker, four HTTP processes and 350 mixed arrivals/s for 20 seconds. The reference
window was recorded earlier on the same configuration. Each arm matched all 144 ordered Search
preflights and 144 Detail preflights. Every successful Detail also had its complete body
checked during traffic. Correct throughput counts only responses completed inside the window.

| Classifier | Correct/s, Detail / Search / Create | Successful p95 in ms, Detail / Search / Create | Correct in <100 ms, Detail / Search / Create | HTTP 503 / late successes | Unique durable load Books |
| --- | --- | --- | --- | --- | ---: |
| Statement history | 149.65 / 20.35 / 13.00 | 471 / 932 / 1,495 | 305/5,251 · 0/1,050 · 0/700 | 3,280 / 61 | 271 |
| Native display inputs | 127.70 / 15.85 / 8.70 | 662 / 1,316 / 1,506 | 132/5,250 · 0/1,050 · 0/700 | 3,891 / 64 | 186 |

Each arm scheduled 7,000 requests. k6 dispatched one extra Detail on the reference.
Both runs had zero missed arrivals, unfinished requests and wrong completed results.
Sampled active Book births/settlements were 13.24/8.04 and 8.83/5.96 per second.
The reference observed two in-load visibility probes within 6,468 ms and one failed creation.
The candidate observed one within 2,251 ms and three failed creations. Mean HTTP database
checkout/hold was 0.102/16.079 ms and 0.150/20.188 ms. Mean Worker checkout/hold was
7.526/10.953 ms and 9.441/11.704 ms. WAL was 4.30 and 3.29 MiB/s. The candidate missed
the foreground and active-index throughput gates and remains on its experiment branch.

## Reading current titles after repeated corrections

An ordinary term correction moves the active language head to a new fact slot. The old summary
could start at the subject/language index and test each retained assertion against the active
head. Current label readers now start at the active heads and access each backing slot by its
routed subject, slot ID and first sequence. Views of current labels return the head's support
transaction with the selected fact. This read adds no stored copy or work to the write path.

The [native regression](../../../services/kernel/test/semantic/current-label-history.test.ts)
creates a three-language Book and commits 127 English corrections using the terms API. On
a clean local dev source export with PostgreSQL 19 and 48 unrelated Books, the old summary
visited 3, 18 and 130 fact rows at revisions 1, 16 and 128, even when selecting only Japanese.
The new summary visited 3 for all languages and 1 for Japanese at every revision. Both returned
the same expected titles. The first head-based implementation still visited 18 rows at revision
16 on this small catalogue. Applying the label predicates after the slot range fixed that case.

A second isolated run populated 7,270 unrelated subject/head/fact rows for planner statistics.
It compared alternating executions of the complete native summary statement at each revision.
Whole-plan shared buffer hits for all languages were 19/86/538 on the old reader and 19/21/21
on the new reader. At revision 128 its two timed executions took 0.375–0.385 ms and
0.171–0.174 ms respectively. Deleting the English label left French and Japanese present.
The native language and term-correction suites also exercise language fallback and support.

The native title-input suite ran against both dev source variants, each with its own PostgreSQL
and OpenSearch. Four tests passed on each. The identity merge returned 503 and the lifecycle
proposal returned 500 on both versions, leaving these two outcomes unqualified.

In a separate short-history HTTP comparison, 432 pairs across 72 catalogue Books matched the
complete independently captured Detail bodies. An earlier inline head-based summary used
10,715 PostgreSQL commands in each arm and moved p95 from 12.91 to 13.51 ms. That sample
preceded the final slot-range change. The verified improvement is the cost of reading current
labels as edit history grows. Mixed service capacity and shallow-history HTTP latency require
their own measurements.

The final eight SQL readers and migration were also exercised on private restores of the
portable PostgreSQL and OpenSearch fixture (7,271 Subjects, original local index generation).
Two isolated Kernels alternated three serial passes of the 72 original inputs. All 216 Detail
pairs matched the independent body digests for that local fixture. Both arms issued 5,356 SQL
commands. Detail p95 was 17.59 ms before and 19.29 ms after. The registered generation uses
different Detail digests for 71 of these 72 Subjects.

All 216 ranked Search pairs matched each other, carried current evidence and matched the
physical rank reference archived with the registered 1,000/s run. The original input order
file predates that qualification and differs for one title, `空の境界 (下)`. Comparing to that
older file initially misclassified three correct responses in each arm. The archived physical
order and retained per-hit keys resolve all three. Correct Search p95 was 68.94 / 72.23 ms.
Each arm issued 19,354 SQL commands. A prior restore saw one reference 503 for `Portal 2`.
These isolated serial reads with no running index worker qualify neither mixed service nor
indexing freshness.

Extending the same change to all term kinds requires a different access plan. Seven existing
native readers produced identical full rows on a fixture with five active heads (three labels,
a description and 16 aliases) and 127 committed label replacements. A generic lateral slot
range reduced some buffer counts but could still choose a route-only bitmap scan and filter the
whole Subject's history once per head. At the last revision the original candidate-term query
visited 147 fact rows and probed five heads per fact. One proposed range visited 740 fact rows
across the five heads. The generic view was kept on its original definition.

## Current terms in indexing and descriptive publication

The credit name, catalogue term and full search source readers previously joined each Subject's
retained facts to its current term heads. A named PostgreSQL generic plan for a Book with 165
active term heads and 127 English title corrections examined its head roster 307 times for the
full search source. The descriptive publication query selected a ten-key page and evaluated
the current-term join again for each key to obtain immutable fact metadata.

These four readers now seek the primary key from each active head's current sequence and read
the first group of equal slot IDs. A slot has at most 33 sequences. The outer slot equality
rejects a neighboring group if the intended slot has no qualifying row. The publication window
materializes its key list and reads those native facts by their full primary keys in the same
statement. Its continuation and source budget still use the original key order.

The fixture used PostgreSQL 19, 7,270 unrelated Subjects for planner statistics, 16 aliases, a
description, three primary labels and either zero or 160 additional language labels on the
measured Book. The 127 corrections used the Book terms API. Each revision (1, 16 and 128) ran
the complete prepared queries in reference/candidate/candidate/reference order in a single
read-only snapshot. Both widths returned identical complete rows in every comparison.
At revision 128 for the wider Book the whole statements recorded:

| Reader | Shared buffer hits before / after | Execution time before / after (ms, two samples per arm) |
| --- | ---: | ---: |
| Credit names, ten results | 41,109 / 626 | 15.85–15.93 / 0.89–0.90 |
| Catalogue terms, up to 65 | 2,777 / 638 | 3.09–3.11 / 0.96–0.97 |
| Full index source terms | 7,311 / 626 | 7.91–8.15 / 0.89 |
| Descriptive publication, ten keys | 452,212 / 741 | 150.31–151.16 / 0.95–0.96 |

For the five-head Book at the same revision, publication used 5,226 / 113 buffer hits.
The wider source visited 50,655 / 165 heads and publication visited 1,815 / 165. A prior
candidate that kept the second membership join used 7,077 buffer hits and still visited
1,815 heads. The complete active roster can still contribute work once per page.

The [regression](../../../services/kernel/test/semantic/current-term-history.test.ts) checks
current aliases, descriptions and multilingual labels through revisions, walks the mixed term
and statement pages to exhaustion, and advances a slot past its last fact inside a rolled-back
transaction. The native publication repair and Relay suites passed on both arms, including
the source budget, recovery, replay and tombstones. The separate current-selection growth suite
in the tested clean source compared a 917-byte observation with an uninitialized zero-byte
baseline on both arms. Initializing that fixture value in an isolated rerun exposed a second
shared failure on its required nonrelation selection index. That selection path remains
unqualified by this suite.

Two Kernel processes then called the installed `subjectSource.read` in alternating order on the
same migrated database. At each of the two widths and three revisions, all 20 pairs returned the
same hash of the entire index-source snapshot (120 pairs). At revision 128 both processes issued
ten PostgreSQL commands per read. For five heads, median/p95 fell from 2.53/2.94 to 2.31/2.64 ms.
For 165 heads, median/p95 fell from 9.90/12.27 to 4.36/6.18 ms. At revision 1 with 165 heads,
median fell from 7.60 to 4.32 ms while p95 rose from 10.99 to 13.65 ms. This comparison measures
the complete source call through result assembly. External indexing, checkpointing and service
admission are outside that call.

The four final SQL queries and migration also ran against private restores of the original
7,271-Subject portable PostgreSQL and search fixtures. Across three passes of the same 72 raw
titles, the candidate passed 216/216 ranked searches (correct complete order, current expected
hit and continuation presence), 216/216 independent local Detail digests and 216/216 index
source comparisons. The reference returned one `index_not_ready` 503 for
`My Little Pony Friendship is Magic Season 4`; all 215 successful Search pairs matched. Correct
p95 in ms was 10.67/10.59 for Detail, 64.42/68.01 for Search and 9.74/10.07 for the full
index source. Both arms issued 5,356 commands for Detail and 2,154 for the index source.
Search issued 19,278/19,354 commands including the refusal. This serial short-history sample
shows no general reduction in HTTP or PostgreSQL round trips. The ordinary Worker and concurrent
writes were absent. The registered mixed capacity result is documented in [Capacity](capacity.md).

## Strict results on the integrated Kernel source

The portable PostgreSQL and engine snapshots can run with different Kernel source. The frozen
service already includes a terminal discovery reader and a combined candidate window. Those two
implementations are absent from the integrated Kernel at `9a114bf83f3`. On one instrumented
pass of 72 original titles the frozen service issued 216 combined candidate-anchor commands.
It never called the four readers from `3827b0adbb9`. Matching SQL text containing the generic
term view counts the combined anchor and cannot establish that a particular changed query ran.

Two private restores compared the Kernel source at `9a114bf83f3` with a control using the
preceding four SQL readers and statement names. Both used the same migrations, package sources,
7,271-Subject snapshot, physical engine snapshot and three warm-up requests. All 72 raw titles
were issued serially without an indexing worker. Each arm issued 13,343 PostgreSQL commands,
produced 62 correct responses, five HTTP 503s and five HTTP 200s whose expected hit had
unavailable match evidence. The same ten titles failed in both arms. The successful content
count requires both the complete archived rank order and valid current evidence.

Three of the five evidence failures discarded all reasons when one excerpt matched multiple
current field/language identities. Two failed the excerpt parser. The flat-field projection
now validates the bounded source inventory once, skips ambiguous excerpts, deduplicates proven
reasons, and enforces the response span limit after validating the full fragment. The engine
encodes literal source markup separately from its highlight tags. An excerpt with no matching
current source, malformed markup or an oversized source inventory still fails verification.
With only this change on the integrated Kernel, all 67 HTTP 200 responses passed strict checks;
the same five requests still returned 503. All six native projection tests passed. The reference
failed both new cases. This fixes real match evidence without changing the input text or
the required ranking query.

On two successive passes of these 72 titles, the integrated Kernel before the excerpt change
issued 216 registration work-save updates and 72 registration work-clear updates in each pass.
Session-and-input tracing found no identical command and parameters reissued within the same
observed repeatable-read transaction on the initial capture. Equal parameters in separate
transactions establish neither the same snapshot nor permission to reuse prior disclosure.

### Multilingual evidence on physical Subject documents

The active Discovery index in this snapshot declares `match_atom_format: 1`. On each of the five
pages that returned HTTP 503, at least one actual Subject document contained the corresponding
nested field. The strict decoder at `fdd3e7ace8b` rejected that field. Admitting its exact bounded
type restored all 72 HTTP responses. One still lacked current evidence. Two languages shared the
same flat title on that Subject, so the flat highlight could not identify the matching language.

The ranked query now also requests a bounded, zero-score nested match for positive leaves.
The projector binds the highlighted nested value to the same physical parent and named query leaf,
then requires its field, language and value in the current authorized Subject. Existing flat
values still use the original projection. Subject and Discovery generation builders preserve
duplicate identities in the typed field on capable physical targets. Replay to an older target
uses that target's original field set. Mapping validation rejects a partial capability declaration.

The integrated reader ran against two fresh private engines from the same PostgreSQL/OpenSearch
fixture. The first run contained only the corrected document decoder (71/72). The second added
the attributed query and projector, then served the original 72 requests in forward and reverse
order (144/144 correct). Both complete ranks and expected current hit evidence were required.
There was one client and no ordinary indexing worker. Median/p95 in the two passes were
336.89/475.18 ms and 288.71/373.86 ms. These measurements do not qualify mixed-load throughput
or publication freshness.

Even the reverse pass issued 13,388 PostgreSQL commands and 504 top-level updates of registration
and observation work/state. The four observed UPDATE shapes together generated 1,025,622 bytes
of WAL in that pass; the forward pass issued 13,914 commands and those updates generated
1,256,322 bytes. Each pass included 216 work saves and 72 work clears on registration alone.
The counts exclude nested statements and the byte figures refer only to the four UPDATE shapes.

The combined reader/writer source passed eight evidence cases, five registry cases, two native
physical-write cases and all eight generation cases. The native writer round-tripped the same
ambiguous Subject through attributed and historical physical mappings. The generation suite
covered publication, failed reconciliation, recovery and malformed mapping evidence. Two fixture
corrections await the startup allocation before querying it and include the physical writer
aliases in the native resolve receipt. The registry test now checks the shared analyzer and the
separate index sort settings; its previous whole-settings equality failed on the reference too.

### Transfer of an adopted mixed Discovery PIT

A mixed first-page Search took three durable steps after Source adopted its original point-in-time
index view. It saved adopted work on the registration, copied that work to the observation, then
cleared the registration. It now uses the same atomic transfer as the existing Subject page path.
The statement locks the original registration, verifies its work and bootstrap, and conditionally
updates its own open, empty observation before releasing the registration. The prior PIT intent
remains recoverable until that statement commits. Source adoption, physical binding, the independent
whole-query closing check and current owner disclosure still execute.

On a fresh copy of the 7,271-Subject fixture per arm, the checked-in reader plus this change and
the control both passed the 72 original titles in forward and reverse order. Each complete page
retained the archived ranking and the expected current evidence. The lightweight phase observer
included the entire duration of each client PostgreSQL command, plus complete engine requests.
The single-client control spent a mean 267.4 ms in outstanding PostgreSQL commands and 22.6 ms
in engine requests in the reverse pass (unions within each resource). Wall time averaged 318.5 ms.

| Ordered then reversed, 72 Search requests each | Control | Atomic handoff |
| --- | ---: | ---: |
| PostgreSQL commands | 13,914 / 13,388 | 13,770 / 13,242 |
| Mean HTTP (ms) | 361.03 / 318.48 | 329.76 / 298.67 |
| Median HTTP (ms) | 339.74 / 299.62 | 307.04 / 276.54 |
| p95 HTTP (ms) | 611.43 / 431.88 | 470.26 / 366.64 |
| Whole-instance WAL insert advance (bytes) | 8,094,504 / 5,194,272 | 7,901,776 / 5,125,736 |

The median paired saving by title was 21.51 ms in the forward and 23.76 ms in the reverse pass.
The transfer reduced three control statements to one across all inputs; its two row updates
remain durable. The native storage regression checks the persisted owner after stale work,
wrong bootstrap and wrong target attempts, then races two transfers and retries after the winner.
One transfer succeeds and the winner's work remains on that exact observation. No freshness or
mixed-load claim follows from this single-client comparison.

### Producer readiness and generation witness validation

A Review producer's native readiness probe reads the first actual Review page and verifies its
source cut. Both admission and later generation witness comparisons used to run that probe. The
producer expressly declares that it returns status only; neither its ready nor its preparing
result can contribute a generation witness. Discovery still classifies its readiness to admit the
owner. At the separate generation check it now reads Space, every bound kind, and every producer
which can supply a witness. A missing, changed or newly appearing witness still fails that check.
Per-page native owner fences, permissions and the whole-query FINAL are independent of this change.

The one-result native readiness read now captures the root cut with the candidate selection when
the raw prefix is empty. In the PostgreSQL control, the empty sample used two data statements
instead of three. A home advance between the opening and closing reads still changed the native
page. Native population admission needs only status. Its empty sample now uses one statement and
one read transaction. A sample with candidates still runs the same dependency, owner and closing
checks. Regular readiness and actual pages still reobserve the empty cut. The fraction of serving
requests whose sample home is empty and the installed latency effect remain unmeasured.
[Content source contract](../../../services/kernel/src/content/README.md#public-review-discovery) ·
[Native request-order control](../../../services/kernel/test/content/review-discovery.test.ts)

On the same fixture and reader as the atomic-handoff control, changing only capability selection
preserved 144/144 correct raw title searches. Review cut reads fell from six to two per request.
The two passes issued 12,618 and 12,090 PostgreSQL commands, compared with 13,914 and 13,388
for the control. Median per-title wall time saved was 39.08 and 23.75 ms. The forward-pass p95
fell from 611 to 426 ms; the reverse-pass p95 rose from 432 to 567 ms. That second pass had a
1,493 ms request with 1,441 ms in PostgreSQL commands. The structural reduction is reproducible;
this isolated trial does not establish a consistent tail-latency improvement. All 13 generation
capability tests passed with the native composition and pool fixtures; the control failed the new
status-only/undeclared capability case.

A second pair of restores ran the complete reader/writer at `4ae709395b1` with identical
PostgreSQL WAL timing enabled. The candidate also included the atomic PIT transfer and the
capability selection. All 144 responses per arm passed. The warm reverse pass moved from
13,387 to 11,946 SQL commands, median 293.33 to 247.19 ms, p95 368.20 to 367.27 ms. Forward
p95 moved from 554.44 to 677.62 ms. These two changes remove about 20 commands per Search but
do not reach the HTTP budget.

During the warm 72-request window PostgreSQL client backends performed **1,645 vs 1,448 WAL
fsyncs**, taking **12,443.14 vs 11,670.16 ms** cumulatively. This is 22.85 vs 20.11 syncs and
172.82 vs 162.09 ms of backend WAL sync time per offered Search. WAL writers are excluded from
these counts. Counters are cluster-wide within one private instance; interval boundaries can
include delayed publication of per-backend statistics. Fsync time sums across backend processes,
so it is a resource demand and cannot be subtracted directly from an individual HTTP latency.
In the forward pass client backends performed 1,725 vs 1,649 syncs. The cost persists on the
second pass with no foreground mutations, rebuild or ordinary indexing worker. Store the
publication and recovery state at its real ownership boundary and test how many durability
barriers a fully current search still requires. Row count and connection-pool size alone do
not explain this case. [PostgreSQL WAL I/O counters](https://www.postgresql.org/docs/19/wal-configuration.html)

### Search plan coverage of the original-title suite

The portable service snapshot includes an alternate live reader which can prove exhaustion of a
bounded, ordered result on the current physical generation. Instrumenting its actual choice
on all 72 untouched inputs showed that **all 72** used this reader in both passes. Both passes
met the same full-rank and current-evidence checks. The warm pass took 44.39 ms median and
60.07 ms p95, with 6,451 PostgreSQL commands and zero client-backend WAL fsyncs. The alternate
service and the integrated Kernel are different source trees. Their difference is not a
single-change attribution. These results establish the coverage bias of this catalogue sample
and the attainable cost of this type of read in isolation.

A separate native check exercised the regular API with three common terms (`Fate`, `魔法`,
`the`) and page size two. It followed the real returned cursor through the first three pages
for each term. It also exercised one empty search and two original titles, including
`ヴァルキリープロファイル2 -シルメリア-` pasted literally. All 12 pages on each service had
the same ordered owner/kind/route/id keys and continuation presence. There were no duplicate
keys across pages. All nine pages of the common terms and the empty search used the portable
service's retained path. Its three common-term first pages took 666, 193 and 143 ms; the first
was also the first request to that process. Their six second/third pages took 84–163 ms.
The integrated control with the attributed reader took 217–288 ms on those six continuations.
These are individual observations.

An independent comparison restored the identical physical index archive and opened one PIT on
the active Discovery target. For each raw input it compiled the public text query with the
ordinary kind filter, used DFS relevance and traversed the entire result in pages of 128.
The sort was score descending, then ID, kind and identity ascending. Every query returned an
exact total, complete shards and distinct owner/kind/route/ID keys. The physical totals were
16 for `Fate`, 30 for `魔法`, 214 for `the`, zero for `の`, one for the raw hyphenated Japanese
title and eight for `Fate/Zero`. Both services matched the physical keys, page lengths and
continuation presence on all 12 observed pages each. This establishes the tested prefix and
terminal cases on the frozen public fixture. Live revocation and later pages still have
separate acceptance cases.

### Batched Global statement display on the integrated Detail route

The integrated Kernel read Global adoption and rejected candidates separately for each expanded
property while constructing one native Detail response. Each observation belongs to the same
Subject snapshot. Resolve the addressed property slots together using the existing batch reader.
For display, include each expanded slot's latest rejected set, capped after counting the selected
facts. Exclude selected candidate IDs after taking that per-slot cap, preserve display order and
apply current hidden-candidate filtering. The effective selection used by previews and authority
continues to omit display-only rejections. Non-Global Context resolution still uses its own rules.

On separate private restores at 7,271 Subjects, all 144 full Detail-body digests per arm matched
the independent local reference. Forward/reverse SQL commands were 3,439/3,435 on the reference
and 2,744/2,737 on the batch reader. Median times were 12.89/10.42 vs 8.89/7.85 ms. Corresponding
p95 was 20.89/19.69 vs 17.30/12.37 ms. Both warm runs had zero client-backend WAL fsyncs.

A separate comparison alternated the two Kernels on the same database for three passes. All
216 full-body pairs matched. Mean SQL commands dropped from 47.73 to 38.05. Mean Bun process
CPU was 6.89 vs 6.12 ms per request; the private PostgreSQL container's mean CPU delta was 5.38
vs 3.98 ms. The application counter includes the local issuer in the same process. The database
cgroup also includes any background activity during that request. Measured HTTP p95 was 20.39
vs 16.61 ms. The measured CPU reduction across these two processes is approximately 2.18 ms
per Detail. At 750 Detail/s that is a conditional saving of 1.63 cores, excluding all other
routes, background work and any change in demand under contention.

The native slot suite compared the scalar and batched display values on the same PostgreSQL
snapshot, including a real Global rejection and an absent property. It also verified that the
rejected candidate stayed absent from the effective selection and that display used one batch
rejection query. The candidate passed all 49 assertions; the control failed the batch-query
assertion after its values matched. In the mounted decision suite the HTTP Kernel and the
fixture's authentication adapter now bind the same dedicated receipt keys. Previously the
Kernel inherited process keys and the adapter attempted to install different keys on that pool,
causing valid fixture actors to receive 401 before Create. With the explicit keys, the two
Global decision cases passed 50 assertions on a fresh database using the actual signed actors.
A separate full-suite run on each slot reader passed four of six cases. Two pre-existing
expectations differed on both readers: invalid selection returned 404 instead of 400 and a
Community Context view returned 404 instead of 200. The 216 paired anonymous HTTP bodies and
native slot suite exercise separate surfaces. Registered-machine Detail uses its own full-body
reference.

### Concurrent first pages of one published Discovery query

Two requests for the same query used one mutable registration to hold their unfinished work.
Pausing the first real HTTP request immediately before its OpenSearch PIT opened, serving a
second identical request, and resuming the first produced an HTTP 503 on the original. The
result was repeatable with a forwarding HTTP proxy on the 7,271-Subject restore. Both arms
opened two physical PITs. Published Discovery first pages now use the existing recoverable
per-request PIT claims. Adoption checks the exact original coverage, registration, physical
target and incarnation. Each request retains its own observation and signed continuation.

With the same inputs, both first pages and both continuations matched the independent order.
A separate process-death check killed the service after a different original PIT was retained
and before its Source adoption. A restarted process using a different target prefix left the
original untouched. After expiry, the owning prefix removed the claim, aborted its source,
closed its observation and released its PIT. The live sibling cursor continued at the correct
position. The release-fixture suite also exposed a Bangumi bulk-import setup failure before
it reached Search. The mounted HTTP regression runs directly on a populated native stack.
See [the physical-overlap check](../../../scripts/performance/discovery-pit-overlap.ts).

Each serial run issued the 72 original titles twice. The prior source passed 144/144 with
11,946 PostgreSQL statements and 1,448 client-backend WAL syncs on the second pass. The two
candidate runs passed 143/144 and 144/144. Their second passes issued 10,640/10,650 statements
and 1,269/1,295 syncs. One page spent 1,855 ms at its seal and returned HTTP 503 at 2,018 ms.
The two candidate second-pass successful p95s were 438 and 308 ms, compared with 367 ms on
the prior source. All successful pages passed full rank and current expected-hit evidence.

## Published population reads and retained continuations

Mixed Discovery admits the complete assembled page before retaining or signing its cursors. The signed cursor
encoders enforce the same nonempty token limit used by the page schema. The builder reuses this admission
while inserting only those two bounded strings, and the wire adapter still admits the enriched output. A fully
exhausted page with no input or output cursor skips the kind-directory digest entirely. The focused service and
wire suite passed 24 cases, including malformed metadata before signing, invalid wire cursors, and final refusal.

An exhausted mixed Discovery result can finish without writing a page observation. The Search
owner checks the published alias, physical UUID, allocation, analyzer and live primary. A mandatory
operand nominates a bounded physical search. That search runs the original predicate and ranking,
including tie-breaks and match evidence, and checks every examined row and shard. A full page with
more candidates, an ineligible projection, a different owner or an unsupported physical shape
uses the retained path. Each call reopens the native population and source certificate. A locator
from an earlier call identifies a possible parent and grants no disclosure authority.

The native window and receipt bind all examined candidates to this request. The service observes
their identity and security revisions and reruns the full current candidate selection at FINAL.
Both observations include the current release, permission, summary and predicate. The Account
census checks both later XID allocations and lower XIDs that were active at START. Missing homes,
invalid revisions, takedowns and incomplete population evidence prevent publication. Freshness
on an anonymous read follows the ordinary index observation. A write with an idle indexer does
not constitute a successful visibility probe.

The durable path can use a sealed original whose physical target, consumer, release, source,
kind domain, covered keys and enrolled dependencies cover the child's request. It calls the
existing exact-parent settlement verification, including the publication root, epoch and native
acknowledgement, before accepting that parent. In an archive with newer functions, four broad
queries had appeared ready even though the stock database function returned 503. Restoring the
stock function, applying the new migration and running the previous service with no exhausted-page
reader recovered all 12 sampled HTTP pages. The comparison includes empty exhaustion, continuation
presence and each exposed key in the independently qualified PIT order.

On 7,271 Subjects, the final candidate served all 72 unedited titles on both passes. Warm p50/p95
were 76.54/106.16 ms, versus 220.80/307.71 ms in the retained reference repeat. The first pass p95
was 122.34 ms. The warm passes issued 10,503/10,650 PostgreSQL commands (candidate/reference).
The client-backend WAL sync delta was zero versus 1,295. These runs used one client. All 12
broader-shape pages also passed on the final service. A paused real ranked response followed by
a committed Account insertion or a Subject takedown returned 503 with no hits. An overlapping
retained pair and both continuations returned their independent orders. The native engine test
also examines a discarded foreign-owner candidate and a changed physical mapping.

### Relation directions for the observed Definitions release

On the prepared 7,271-Subject physical restore, sampling 72 warm original-title
searches attributed 640 ms beneath the release digest calculation during list
presentation. Each visit rebuilt the relation direction resolver, which hashes the
entire release and indexes its types and properties. Credit search already retained
this index for immutable release bodies. List presentation can use the same index
after observing the active release. A different explicit digest still verifies its
own pin, and a caller-supplied mutable release still gets a fresh resolver.
Each visit computes its own work plan and retains its independent closing observation.

Two Kernel processes alternated requests, one client at a time, against the same
PostgreSQL and OpenSearch instances. All 144 request pairs matched the independent
ordered corpus, current match evidence, complete hit payloads and continuation
presence. Forward/reverse order and which process went first were balanced.

| Pass | Median ms, original / shared | p95 ms, original / shared | Mean process CPU ms, original / shared | PostgreSQL commands per arm |
| --- | ---: | ---: | ---: | ---: |
| Forward | 76.77 / 65.92 | 100.03 / 87.97 | 41.24 / 30.69 | 10,506 |
| Reverse | 68.24 / 58.59 | 88.96 / 73.26 | 32.99 / 26.25 | 10,503 |
| Both | 71.33 / 62.28 | 94.22 / 84.66 | 37.11 / 28.47 | 21,009 |

The process CPU counter includes the local HTTP issuer and instrumentation. The
mean saving was 8.64 ms per request in this paired workload. The experiment
measures foreground assembly. Mixed capacity, SQL demand and index settlement
remain independent measurements.

A fresh PostgreSQL regression exercised verified reuse, an incorrect explicit digest and
a subsequent edit to a mutable draft (eight assertions). A separate run compared both
readers on six shapes and matched all twelve expected pages per reader, including order,
current evidence and continuation presence. An earlier attempt stopped at a page-status
or length assertion before recording the failing page. That attempt is inconclusive for
cold readiness.

### Settlement decoding on the current Discovery observation

In the qualified `bab799855fc` mixed run, the native population statement took
3,673 ms across 343 calls. On the qualified physical restore, five public original
titles produced the real parameters for the opening, point and closing reads.
Nested plans for the exact published parent contained seven evaluations of the
immutable settlement decoder, one in each of seven fence predicates. Adding a
lateral evaluation boundary inside the exact-scope SQL function kept the original
predicates, physical joins, access census and independent closing read.

In a single repeatable-read comparison in original/candidate/candidate/original
order, all 528 checks agreed, including changed physical identity, absent bootstrap
and absent Subject. Median warm SQL time for the successful opening reads moved
from 2.003 to 1.666 ms. For the closing reads it moved from 1.924 to 1.578 ms.
The change was rolled back. Four serial HTTP passes of the 72 original titles in
the same arm order matched every full hit payload and continuation flag. Forward
p95 was 96.54/76.24 ms for original/candidate, and reverse p95 was 72.26/72.21 ms
for candidate/original. Both warm reverse passes issued 10,503 PostgreSQL
commands. The last pair showed no endpoint p95 improvement, so this experiment
did not advance to a database migration or another mixed load.

### Ordinary ranked Subject search

A first-page Subject search used to create retained query state even when the
ranked physical reader had exhausted its candidates. The Search service can now use
the active Subject publication and one bounded native ranking for this case.
The mandatory text operand bounds the examined domain. The same reader evaluates
the ranked query with its actual filter, boost, named clauses and highlights.
An eligible lookahead or an unbounded operand goes through the existing retained
path. That path now requests and decodes named match evidence for text searches.

The publication observation checks the physical incarnation, the sealed 4,096-home
coverage, current release, route meaning, privacy frontier and pending source work.
The request binds every examined physical row, including a candidate rejected by
the full query. Before returning, it checks disclosure, row identities and security
revisions again, then verifies the current physical incarnation and the complete
publication again. The kind directory retains its own count confidence.

On the schema-qualified portable snapshot with 7,271 Subjects, the native
Subject relay first consumed two outstanding events. Both were older than the
five-minute freshness limit. Before this catch-up, ordinary requests returned
503 even for unchanged original titles. The following comparisons used the same
caught-up database and index, one caller and a fresh HTTP process per pass.
Every request used its original title, an actual type filter and a limit of ten.

| Version and input order | Correctly ordered pages | Pages with current evidence on every hit | PostgreSQL commands | p50 ms | p95 ms | Within 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Candidate, reverse | 72/72 | 72/72 | 8,353 | 43.24 | 352.69 | 68/72 |
| Original, reverse | 72/72 | 0/72 | 15,056 | 318.02 | 788.30 | 0/72 |
| Original, forward | 72/72 | 0/72 | 15,056 | 327.40 | 611.70 | 0/72 |
| Candidate, forward | 72/72 | 72/72 | 8,353 | 45.94 | 416.49 | 65/72 |

Both orders matched an independent ranking on the physical Subject PIT. All
public Subject fields outside match evidence, kind values and counts, freshness
state, response fields and continuation presence agreed. Encrypted continuation
bytes and each request's observation timestamp vary. Four inputs needed retained
execution. In a separate native test, a committed visibility withdrawal after the
ranked response and before its publication produced 503 on the outstanding request
and its immediate successor. A stable copied index and an active Search worker
are separate conditions when interpreting this comparison.

A separate restore validated the delivery source, including the filter-document
fallback. All 72 pages matched the independent ranking with current match
evidence. This fresh pass used 8,405 PostgreSQL commands with p50 55.85 ms and
p95 471.20 ms. It was a correctness repeat on a fresh restore. The four paired
rows above provide the timing comparison.

### Distinguishing examined candidates from matching Subjects

A complete mandatory posting can contain more rows than the public page once
the remaining terms and filters have been evaluated. Search used the public
page size as its limit on both populations. Four original inputs on the portable
fixture consequently needed retained preparation even though all of their
matching Subjects fit on one page.

The physical reader now takes at most the Source candidate allowance plus one
lookahead. It discards the shortcut when that window overflows or more than a
public page satisfies the full query. It binds the original and canonical identity
of every examined row, including rows rejected by the query. Its iterator limit
still uses the public page size. The native engine regression includes multiple
nonmatching candidates, a growing posting, a second matching Subject, an
oversized posting and an ineligible query shape.

Two serial pairs on the same 7,271-Subject restore compared this change with
the preceding ordinary Subject reader. Each version started a fresh HTTP process
per pass. Every page matched the independent physical ordering and the other
arm's complete hit projections, including match evidence, kind counts, freshness
state and cursor presence. A continuation's encrypted bytes and request time
are request-specific. All four formerly retained queries completed through the
publication on both candidate passes.

| Input order | Previous p50 / p95 ms | Candidate p50 / p95 ms | Previous / candidate within 100 ms | Previous / candidate SQL commands |
| --- | ---: | ---: | ---: | ---: |
| Reverse | 50.81 / 402.30 | 54.18 / 98.39 | 68 / 69 of 72 | 8,353 / 7,828 |
| Forward | 46.67 / 463.68 | 47.40 / 89.65 | 66 / 70 of 72 | 8,353 / 7,828 |

An independent delivery restore passed all 72 ranked pages with current evidence.
Its p50 was 54.42 ms and its p95 was 100.09 ms. A committed withdrawal between
ranking and disclosure again produced 503 before a response could disclose
the withdrawn Subject. An instrumented eight-hit request still opened and
committed 100 repeatable-read transactions. This is an ordinary Search endpoint
comparison with one client.

On registered A, four signed original-title Subject searches on each arm returned
503. A single acknowledged Book and its idempotent replay had the same ID.
The physical document was present and the Subject consumer's backlog was zero
during the continuing refusals. Every captured refusal came from the first-page
retained capture returning preparation. A separate four-request observation
found the active published job and Source, but the database returned zero rows
for the sealed parent coverage lookup, even though its adopted bootstrap recorded
4,096 enrolled homes and 4,096 account homes. An available physical index alone
does not qualify the public search result.

The terminal Subject and Discovery readers name the complete mandatory posting
filter and the exact ranked match. Internal operands of the posting filter need
no fetch-time witnesses of their own. OpenSearch prepares a weight for each
named query and tests its membership for the fetched hits. Leaving those operands
unnamed removes one to eight weight preparations per terminal request, depending
on the chosen filter, plus the corresponding fetch checks and reply labels. The
native iterator admission, raw-row coverage and projected ranked evidence still
use their original proofs.
[Terminal posting query](../../../services/kernel/src/search/terminal-postings.ts) ·
[OpenSearch 3.10.1 fetch phase](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/search/fetch/subphase/MatchedQueriesPhase.java#L77-L81)

On a private OpenSearch 3.10.1 index, four alternating pairs each for a single
term anchor, a two-operand conjunction and a phrase anchor returned identical
raw rows, scores, ordering and remaining evidence. Each ranked window included
one matching Book and one examined BookSeries excluded by the kind filter.
The measured native iterator counts per window fell from 26 to 24, 36 to 32,
and 30 to 28, respectively. Native response bytes fell from 2,035 to 1,935,
2,371 to 2,167, and 1,988 to 1,886. A second paired comparison on the
Discovery engine fixture kept the ranked and examined rows, their scores and
order, and retained fallback for overflow and the excluded Account owner.
Across its four windows, iterator counts fell from 252 to 239 and native
response bytes from 36,390 to 35,768. These are engine measurements.
[Paired probe](../../../.temp/neon-performance-audit/side-effects-wave-9/terminal-anchor/isolated-postings.log) ·
[Discovery pair](../../../.temp/neon-performance-audit/side-effects-wave-9/terminal-anchor/pair.log) ·
[Discovery regression](../../../services/kernel/test/search/terminal-discovery-engine.test.ts)

Terminal Discovery fetches a projection of the tagged identity, route, position
and revision for each examined row. It binds the physical index and ranked tuple
and retains the original match evidence. Catalogue and account documents still
use their complete validation at publication. A valid non-Subject row still
selects retained custody, and a malformed projected row refuses the window.
Home uses the same projected decoder with its native name sort key.

Name-ordered Discovery reads the indexed `name_sort` doc value with the hit
and compares it to the returned sort key. OpenSearch can normalize the stored
spelling when it indexes that field. In a private OpenSearch 3.10.1 PIT, the old
comparison rejected `Alpha` with the sort key `alpha`. The normalized key
matched the doc value on both pages, including `İstanbul` and the unnamed
Subject's last-place sentinel. Retained Discovery and shared Home use the same
native-key check and preserve the raw key in continuations.
[Native name-order control](../../../.temp/neon-performance-audit/side-effects-wave-10/terminal-projection/native-home-fixed.log)

On a private OpenSearch 3.10.1 index, four alternating pairs at each of two
widths used writer-normalized multilingual data and included a BookSeries
examined by the mandatory posting and rejected by the Book kind predicate.
All pairs kept the complete examined population, scores, order, highlights,
named evidence and iterator profile. The two-row reply fell from 11,500 to
7,364 bytes. The 21-row reply fell from 68,398 to 24,970 bytes, with 154
additional request bytes in both cases. In a separate local decode comparison,
the expanded 21-row fixture's median process CPU fell from 276.87 to 69.44 µs
per JSON parse and decode. The measurements cover the engine response and
application decoder as separate boundaries.
A separate wire pair through the Discovery fixture kept the exact Account
fallback and overflow outcome. Its four ranked replies dropped from 35,768
to 32,196 bytes in total. A native Collection, review and Space control
preserved nullable owner versions and decimal revisions beyond the JavaScript
safe integer range.
[Native width pair](../../../.temp/neon-performance-audit/side-effects-wave-10/terminal-projection/native-width.log) ·
[Discovery wire pair](../../../.temp/neon-performance-audit/side-effects-wave-10/terminal-projection/native.log) ·
[Owner versions](../../../.temp/neon-performance-audit/side-effects-wave-10/terminal-projection/native-owner-versions.log) ·
[Decode pairs](../../../.temp/neon-performance-audit/side-effects-wave-10/terminal-projection/decoder.log) ·
[Projected decoder](../../../services/kernel/src/search/discovery-query.ts)

The retained Discovery PIT reader uses the same row projection for ID, name
and relevance order. The requested name projection adds the stored name and
uses the native doc value to bind the name sort key. Each receiving owner
still checks its exact revision, Source position and applicable version,
including the null version on Collections. Text evidence and credited-name
inner hits retain their existing decoders and page allowances. PIT renewal,
raw consumption, current disclosure and FINAL still run.

A paired OpenSearch 3.10.1 control used the same PIT for full and projected
requests. Each order returned the same seven Subject, Account, Collection,
review and Space hits across three pages. Exact scores, tuples, versions
and text evidence agreed. A separate credited-name query retained its exact
nested witness. The three-page replies in bytes were 11,958 / 5,055 by ID,
12,350 / 5,640 by name, and 13,487 / 6,585 by relevance with text evidence.
The credited-name reply was 4,002 / 1,615 bytes. These comparisons measure
the engine replies for this fixture.
[Retained PIT comparisons](../../../.temp/neon-performance-audit/side-effects-wave-11/retained-projection/pair.log) ·
[Native PIT reader](../../../services/kernel/src/search/public-filter-consumer.ts)

The mounted mixed fixture includes the Account and its separately indexed graph
agent. Both match the synchronized Account name and remain current after the
two ordinary catalogue Subjects are withdrawn. The full-document control also
returned the agent. The fixture derives its expected Subject identity from the
Account ahead of time and checks the exact identities through continuation.
[Account-agent contract](../../../services/kernel/src/semantic/README.md#account-agents) ·
[Full-document control](../../../.temp/neon-performance-audit/side-effects-wave-11/retained-projection/control-trace-c.log)

### Reading ordinary text candidates across Subject homes

One ordinary eight-hit text page opened 100 repeatable-read transactions. Each
disclosure visit read Subjects separately by their home even when it needed
only current catalogue terms. The native multi-home reader already supports
terms for arbitrary Subject kinds. The ordinary text caller now uses it when
eligible. Each disclosure pass retains its own snapshot, release, route,
security and fence checks. A richer property projection, relation predicate,
prepared scope or rating continues through its own reader.

On the same 7,271-Subject restore, all 144 pairs of original-title responses
matched the independent physical order and each other's complete Subjects,
match evidence, kind values and counts, freshness state and cursor presence.
Each arm used a fresh process per pass. The eight-hit request fell from 754 to
100 SQL commands and from 100 to eight repeatable-read transactions. A
three-hit request fell from 167 to 100 commands.

| Input order | Previous p50 / p95 ms | Candidate p50 / p95 ms | Previous / candidate within 100 ms | Previous / candidate SQL commands |
| --- | ---: | ---: | ---: | ---: |
| Reverse | 48.46 / 87.50 | 51.97 / 70.86 | 70 / 71 of 72 | 7,828 / 6,525 |
| Forward | 45.57 / 90.35 | 42.67 / 64.21 | 69 / 71 of 72 | 7,828 / 6,525 |

A fresh restore resolved the serving physical alias, verified the live Subject
publication and drained its two outstanding events with the ordinary native
consumer. All 72 pages passed, with p95 of 76.11 ms and one request above
100 ms. Committing a takedown between the ranked read and disclosure withheld
the affected Subject on the in-flight and following requests. Both returned
503. The matched-source engine and current-disclosure suites passed 80
assertions. These measurements use one client and the ordinary Subject result
representation.

### Release checks on terminal Discovery pages

Call traces on four original-title pages located 24 independent release reads
inside the per-kind disclosure checks, in addition to the native population
opening and FINAL. A private candidate used the outer digest and monotonic
activation head to cover the two inner release reads when a candidate kind had
no remaining filter predicate. Both full current Subject checks, relation
projection reads and the native FINAL still ran.

On the 7,271-Subject restore, both arms passed 72 original-title pages in each
order. Each pair matched the independent ordered IDs and the complete response
after normalizing the observation timestamp and opaque continuation values.
Statements fell from 10,519 to 9,535 per pass. The candidate's forward p95
increased from 90.78 to 105.95 ms. Reverse p95 decreased from 98.77 to 89.33 ms.
Mean process CPU per page excluding the first request changed from 33.92 to
34.29 ms forward and from 33.83 to 33.23 ms in reverse.

In a separate interleave, the normal Definitions activation command committed
a new head for the same digest immediately before the final population read.
The in-flight route returned 503 and withheld all hits. The candidate remained
outside the serving implementation because the latency and CPU comparisons
gave no consistent improvement.

### Retention of analyzed text on a serving generation

The historical Discovery service retained each physical target's completed
analysis by name. The current Catalogue and Discovery matcher keeps in-flight
analyses, query-only inputs and prefix matching in the request. A shared entry
contains process-keyed input and CJK token fingerprints plus token positions.
Admission and reuse require a freshly selected public Source value and the
same physical index name and UUID. The public disclosure closes before a
request contributes completed entries. The shared cache holds at most 4,096
entries and charges up to 4 MiB for encoded keys and tokens. Request allocations
and runtime overhead are separate.

The private OpenSearch 3.10.1 fixture used one Analyze call for a cold public
phrase, zero for its warm repeat, and one after replacing the index with a
fresh UUID under the same name. Each query-only probe analyzed its unique
query operand. Against an in-memory analyzer control the warm fingerprint
matcher added a median 95 microseconds per request for eight Books and
41 distinct inputs. That CPU comparison excludes OpenSearch transport,
the native Source and the complete HTTP response.

The approved mounted Catalogue test `mxc4z2fq-3e5b9ab1` returned two exact Book
rows and no continuation. A repeated request returned the same complete rows
before a gate on the physical index's Analyze request fired. The focused matcher
and engine suites passed 17 tests. Withdrawal retains the independent native
owner controls. The mounted warm case measures request reuse during a stable cut.
[Mounted regression](../../../services/kernel/test/search/current-text-coverage-native.test.ts)

A historical single-client retention test used one matcher, a deterministic analyzer and
32,768 distinct values. Between 4,096 and 32,768 values, live objects after
forced garbage collection increased by about 172,000 on the previous matcher
and fewer than 150 with bounded retention. The first value required a new
analysis only on the bounded matcher. Both reused the most recent value.

On the 7,271-Subject native restore, 144 original-title pairs matched their
complete hit payloads, independent physical order, current expected-hit
evidence and continuation presence. Forward p95 was 107.15/84.44 ms for the
previous/bounded matcher. Reverse p95 was 80.00/80.38 ms. Both issued 10,506
PostgreSQL commands in each pass. These runs establish a memory bound and
response compatibility. They do not establish an increase in mixed throughput.

### Decoding each native ranked hit once

The Discovery reader checks each physical hit's document against its registered owner format and
matches its owner, kind, ID and route to the encoded hit identity. The candidate reader now uses
that same validated document for ranking evidence. It previously validated the full document a
second time to retrieve it. The position, sort tuple, physical target, duplicate detection,
match evidence and subsequent current authorization checks still run for each input.

On a frozen 7,271-Subject index, a single HTTP client searched 72 original titles in forward
and reverse order. Both passes matched the independent ranking and agreed on every returned
hit body and continuation presence. In the forward comparison p95 went from 98.90 to 87.56 ms
and mean application CPU from 33.14 to 31.44 ms per request. With the candidate first and
the titles reversed, p95 went from 86.96 to 79.59 ms and mean application CPU from 33.30 to
32.26 ms. Each arm issued 10,506 PostgreSQL commands per pass. These samples cover the
anonymous Discovery route with one caller.

## First-use prefix suggestions from a published Subject generation

On a restored 7,271-Subject generation, the ordinary Subject consumer caught up before the test. The
standing worker then stopped. Each API process received the same 72 original titles, six additional
five-character prefixes and one absent prefix. The retained request path returned 79 readiness failures.
Its first 72 requests issued 720 explicit Search or Semantic writes. A stable published generation could
answer all 79 from its existing coverage. Each new response matched the first ten IDs in a separately
opened physical PIT executing the retained bool-prefix ranking, including the empty result. Every complete
title returned its own Subject. The request observed both population boundaries with zero explicit
Search or Semantic writes. The write count does not measure generated WAL.

A separate multilingual error appeared after enabling the published path. The initial projection
retained every label when the request omitted languages. The final check reapplied an empty preference
list and compared a different projection. This returned 76 conflicts across the 79 requests. Using the
same language selection at both boundaries closed that discrepancy.

Two HTTP processes served the same publication. They alternated the order of both the request and
the implementation over two passes. The candidate used cross-home term reads for START and FINAL.
The first timing run returned unavailable work context for every row in both arms. The native context
adapter had passed an empty language array to the Semantic list API, which rejects that input.
The corrected comparison omits the optional preference in both arms. Every one of the 158 pairs
had identical complete rows. In each pass the 72 full titles returned 574 empty creator contexts and
86 inapplicable ones. A separate native Book with an author returned the current creator with both
implicit and explicit English language selection. Withdrawing the author invalidated both observations.

| Original-title order | Per-home / cross-home SQL commands | Per-home / cross-home p95 (ms) | Per-home / cross-home within 100 ms |
| --- | ---: | ---: | ---: |
| Forward, per-home first | 35,877 / 11,625 | 157.72 / 104.04 | 46 / 68 |
| Reverse, cross-home first | 35,858 / 11,611 | 119.32 / 75.26 | 64 / 72 |

These timings include reading the HTTP response body. The forward pass includes the first request
to each process. The 100 ms p95 target was exceeded in that pass. The baseline with per-prefix
preparation returned 503 and supplies no successful latency comparison.

A production moderation command committed an unrelated withdrawal in the isolated database between
the two population reads of a previously empty prefix. FINAL returned 503 with no suggestions. The
physical-reader test also changes the index after opening, verifies that the candidate is discarded,
and checks the receipt against a different START and size. Cold publication remains a separate
failure on a fresh fixture. A native test waiting five minutes for its first published prefix expired
before the HTTP withdrawal check. These measurements describe stable published reads on one client.

## Full Home Discovery pages and Subject reaction reads

On the 7,271-Subject fixture, a request for 20 Home cards returned an empty page with
Discovery still preparing. The same site served populated pages for limits 1 and 5.
The first 20-card request selected 41 candidates. It charged 41 Access points and 353 dependency
points against a limit of 344. Adopting its independently opened PIT had already consumed 47
Source preparation inputs before ranking. The meter had counted those inputs against the global
limit but omitted them from the preparation denominator. Registering the adoption as preparation
and reusing its exact recovered cut for the matching query allowed the page to finish. The
original candidate window, input ceiling, deadline and independent final observation still apply.

The mounted Home adapter had also passed its thread and post Realm Access wrapper to the
Subject reaction reader. That wrapper forced individual Subject checks at each observation.
Supplying the configured Subject Access reader enables its cross-home decisions. A caller
with a restricted Subject reader still goes through that reader. A native test withdrew one of
two selected cards through moderation after the initial read. The final mounted projection
returned just the other card.

Both HTTP arms used the corrected PIT adoption and ran with one client. In each pass the client
requested the first 20 cards and the next 20 twelve times. Every pair had identical complete
card bodies in the same order. The two pages had disjoint IDs and supplied continuations. Four
successive five-card pages also matched the first 20-card page. Individual permission checks
used 263 SQL commands on the first page and 256 on the second. Batched permission checks used
107 and 100. Each figure includes the rest of the mounted Home request.

| First arm in pair | SQL commands, individual / batched | p95 (ms), individual / batched | Mean application CPU (ms), individual / batched |
| --- | ---: | ---: | ---: |
| Individual, 24 pairs | 6,228 / 2,484 | 399.91 / 287.18 | 83.03 / 66.34 |
| Batched, 24 pairs | 6,228 / 2,484 | 269.85 / 274.59 | 60.44 / 46.74 |

The second pass exceeded the individual arm's p95 by 4.74 ms. Both passes exceeded the 100 ms
target. In the batched arm, the summed driver times per first and second page averaged 144.8 and
143.6 ms. Independent whole-query START and FINAL, durable page transitions and PIT succession
account for most of that time. This comparison covers anonymous Home and the restored publication.

### WAL on the serving connections

With the background worker stopped, one client visited eight original title searches, eight Home
pages and eight full Subject details on PostgreSQL 19. The driver identified the physical backend
for each command. Samples cover the same PID and backend start time at both boundaries and flush
backend statistics outside the measured windows. Each route used one backend. Home alternated
the first and second 20-card pages. All eight had full, ready cards and a continuation. Every
original title contained its expected Subject.

| Mounted route | HTTP time summed (ms) | Retained page plans | WAL records | WAL bytes | Full-page images | WAL syncs | WAL sync time (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Discovery title | 757.86 | 0 | 19 | 59,979 | 16 | 0 | 0 |
| Home | 3,019.87 | 8 | 1,190 | 574,321 | 124 | 108 | 2,013.46 |
| Full Subject detail | 83.58 | 0 | 0 | 0 | 0 | 0 | 0 |

The records and bytes come from `pg_stat_get_backend_wal`. The WAL row of
`pg_stat_get_backend_io` supplies the separate sync counts and time. These route-level deltas
include all work on the observed backend during each window. They quantify the retained Home
path's durable cost without assigning individual records to particular SQL statements.

## Mounted relation pages on the published catalogue

Incoming and outgoing link reads use the authorized Subject identity from their repeatable-read
transaction for the home, epoch, position, visibility and redirect. A Global property page has one
ordered layer. Its index range uses the existing filter value, tuple boundary, order and scan
limit. Scoped overlays and qualified incoming ranges keep their existing resolution. Each result
still resolves its current statement, related summaries and disclosure.

Two HTTP processes served the same 72 real Subjects from one 7,271-Subject published fixture,
alternating English and Traditional Chinese. Each process received one request at a time.
In each arm and order all 72 complete page bodies matched their paired response, including every
mounted leaf. Two native cases also compared signed qualified credits, roles, character statements
and anonymous reverse membership against their stored Subject statements on freshly migrated
databases. Both cases passed before and after the changes.

| Change and first arm | Total SQL, before / after | Page p95 (ms), before / after | Mean application CPU (ms), before / after |
| --- | ---: | ---: | ---: |
| Authorized identity, before first | 27,729 / 25,961 | 131.39 / 129.80 | 114.07 / 108.62 |
| Authorized identity, after first | 27,684 / 25,919 | 98.71 / 95.67 | 67.28 / 68.98 |
| Global range over authorized identity, before first | 25,963 / 25,961 | 155.26 / 133.20 | 113.75 / 110.24 |
| Global range over authorized identity, after first | 25,920 / 25,919 | 96.23 / 88.36 | 69.17 / 71.70 |

The identity change removed about 6.4% of mounted statements in each order. The range change
affected the work inside each property query. One order still exceeded the 100 ms page target.
These serial results leave mixed-load capacity unqualified.

### Representing empty relations on public Search cards

The public card reader has a separately priced application cost for constructing and comparing empty relation evidence. On 68 source-qualified archived originals with two builds each, the dense form averaged **0.14441 local Bun CPU-ms per original**, including 0.13076 on 53 singleton originals. A sparse representation tied to the complete ordered property plan cost 0.00185 and 0.00138 ms, respectively. Positive locator order, revisions and the fourth lookahead item must survive reconstruction. Four originals lack the required comparison and earn zero savings credit. This measured operator is too small to explain a 21.55 CPU-ms/Search whole-route deficit at those prices. The next structural candidate remains the public page read across the display owners on each required observation. [Paired source and operands](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/sparse-relation-basis/decision.md) · [Budget and transferable design](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/industry-cut.md)

### Signed singleton Search on the mixed title rotation

A serial signed capture used the same 72 ordered title inputs, language alternation and reference orders as the frozen mixed issuer. Its 53 warm one-hit requests issued 9,202 SQL commands and made 2,805 pool connect calls. The historical grouping candidate preserved both counts for every singleton. Stock spent 1,868.263 CPU-ms in the combined reader and Kernel process on these 53 alone. Even giving the cold first request and all 18 multi-hit requests away leaves 25.948 process CPU-ms per original across the 72. Reaching the conditional 18 server CPU-ms/Search envelope requires at least 572.263 ms of that subtotal to be genuine savings or separately measured issuer/instrumentation overhead if the other prices transfer. The signed Search experiment used one actor with ordinary publication stopped. [Reconciled signed data, conversion and limits](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/signed-one-hit/README.md)

The original anonymous stage used Traditional Chinese first throughout. Its component payloads match its own workload. On the mixed issuer, 31 of 68 source-qualified originals select a different released label on 48 work type terms. The same VideoGame appears in both *Portal* and *Portal 2*, with different language requirements. A matched page reader must preserve the requested language order and bind any reused target dictionary to its current owner. The mixed issuer now supports checking these public terms against a pinned release. [Two-workload replay](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/language-coverage/README.md) · [Mixed issuer procedure](../../../scripts/performance/README.md)

A private packet combined the checkpoint and holder read with current scalar slot heads when the relation holders were proved absent. On the fixed-language component inputs, the original slot decoder preserved all 456 views across 124 eligible visits, including 178 expanded heads with null adoption. PostgreSQL 18.6 verified the original and replacement SQL on four reduced tables. Across four paired comparisons its median standalone CPU saving was 0.03192 ms per covered visit. Changed selection, positive holder and missing checkpoint controls passed. At the historical eligibility frequency, a dispatch-only fix would need about 12.51 net CPU-ms per removed submission to cover the historical Search deficit by itself. The small-table comparison supports retaining the packet as a bounded component. [SQL, accounting and scope](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/signed-one-hit/README.md#executed-native-comparison-for-the-data-packet)

#### What a complete Search card costs after data retrieval

The full historical signed answer is recoverable on all 72 titles, including a page where both source archives contain the eight correct works in the wrong order. A separate ranking reference fixes the order of the fixture. The stored digests independently confirm every corrected hit and viewer row. A candidate must produce the correct order itself. An isolated Bun 1.4.3 replay of just the caller's POST and JSON consumption took 0.052–0.112 CPU-ms per warm one-hit request across eight blocks. The 53 responses carried 242,202 bytes per pass. All 72 reconstructed bodies carried 396,700 bytes. At 150/s with this exact rotation that is 0.826 MB/s of uncompressed JSON payload before HTTP framing. A separate measurement of the current public page shaper and JSON encoding over all 72 fully populated inputs took 0.104–0.160 CPU-ms/page. Each shaped page preserved the normalized values. The serializer's nested object member order changed in one field. Both experiments exclude fetching or constructing the page from owners. Their different cohorts and processes preclude subtracting their prices from the historical server bill. [Signed answers and order counterexample](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/signed-one-hit/frozen-page-reference/README.md) · [Issuer CPU blocks](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/signed-one-hit/issuer-replay/README.md)

The 53 warm one-hit controls issued 1,003 read-only BEGINs, 1,003 COMMITs, 532 partition reads and 477 active-release reads. An independently sampled serving process places 44–49 PostgreSQL driver write samples inside eighteen signed singleton visits. The observations identify a design cost for serving a small result through many owner reads. Command counts and sample counts alone assign no CPU-ms to an individual read. Prioritize a page-sized typed read of the bounded public bibliography fields at each existing presentation observation. Charge its full row selection, decoding, version checks, uncovered fallback and maintenance. Preserve independent observations for current access, rank and publication. On common five-title component inputs even immediate reuse of previously parsed rows across three public operations bought only 5.307 CPU-ms per visit. A full-route candidate must also remove other recurring work or establish a different cost distribution on the matched fixture. [Server sample bounds](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/signed-one-hit/server-attribution/README.md) · [Component counterfactual](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/industry-card-cut/README.md)

The 112 returned hit occurrences contain 111 distinct owner/kind/route/ID keys. The only repeated key has the same Source revision in both positions. Its chosen summary label, label map, type labels and query evidence differ between the English query at ordinal 45 and the bilingual query at ordinal 60. A complete rendered-hit cache keyed by ID and revision already fails on this small catalogue. Use addressable public source facts, bind locale and release at rendering, and obtain query evidence and current viewer data from their existing owners. Price the cold first pass over unique keys and the ordinary write path. Vespa's summary classes and explicit fill operations illustrate how physical retrieval can select a representation before fetching. Filtering response fields after retrieval leaves the underlying read cost. [Recorded differing field paths](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/signed-one-hit/frozen-page-reference/version-key-counterexample.json) · [Vespa document summaries](https://docs.vespa.ai/en/querying/document-summaries.html)

### Sealing a completed Discovery window

On the published Home route, the last raw window previously paid one synchronous transaction
to record its consumed prefix and another to seal that same page. Both actions can join one
guarded update after all dependent reads. Refills keep their durable prefix before subsequent
engine work. The whole-page final observation follows the seal.

Both arms used the same restored PostgreSQL and OpenSearch data, with synchronous commits.
The full PostgreSQL schema dump after migration differed from the qualified original only in
the page transition guard. The 16 requests per arm in each order alternated first and second
Home pages. Each returned all 20 ready cards, the same full card bodies as the paired arm, and
a usable continuation. Adjacent pages had disjoint identities. A separate request consumed
20 of 41 raw candidates. PostgreSQL rejected a foreign tail, a prefix of 42 and a replay, and
accepted the original tail exactly once. A native migration test also checked an unfinished
child, an unset prefix and a negative prefix.

| First arm | SQL, separate / combined | Serving-backend WAL syncs | WAL records | WAL bytes | HTTP p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Separate | 1,656 / 1,640 | 216 / 200 | 2,404 / 2,343 | 1,180,370 / 1,177,550 | 620.47 / 489.36 |
| Combined | 1,656 / 1,640 | 216 / 200 | 2,454 / 2,380 | 1,169,042 / 1,157,393 | 263.06 / 207.54 |

One command and one WAL sync per page were removed in both orders. Backend WAL sync time was
2,125 / 2,270 ms in the first order and 1,706 / 1,371 ms in reverse. These single-client
windows had variable storage latency. In an earlier run, the fourth window stopped after a
control first page supplied no continuation. Its dependent request was unsent. The complete
comparison counted missing continuations and unsent requests explicitly. Home still exceeds
100 ms in both completed orders.

### Anonymous read time on mounted Subject pages

The final domain verifier and Access formula use one instant for each read attempt. A configured
kernel clock already supplies that instant. The formula still reads current policy and checks
the evidence deadline on the PostgreSQL clock. A domain can deny from its own evidence before
the formula executes. That path still observes the original resource client. The first candidate
misclassified a disconnected client on that path as a denial and was rejected.

On the restored 7,271-Subject fixture, each order exercised 72 mounted page requests in two
languages at one client. Every full response matched, including the Subject document and
the status and body of its 12 leaves. Process CPU includes the in-process HTTP caller.

| First arm | SQL, original / revised | Mean process CPU (ms) | HTTP p95 (ms) |
| --- | ---: | ---: | ---: |
| Original | 25,961 / 24,057 | 110.95 / 107.29 | 132.45 / 119.11 |
| Revised | 25,920 / 24,015 | 66.55 / 65.01 | 95.10 / 89.54 |

Each arm also exercised a current eligibility boundary at two configured instants and a
disconnected native client on an early denial. Both existing permission and kernel-clock
suites passed in both arms. The original-first p95 still exceeded 100 ms.

### Native population transactions on retained pages

A retained Home page used individual synchronous transactions for its plan, opening population
check, paid reservation, dispatch fence, seal and closing population check. Search now commits
the plan with START, the paid dispatch decision with its child, and the seal with FINAL. Each
role still executes its own native SQL. Composed Book batches and external Source owners keep
their own connection and scheduling contracts.

Both processes used the same restored 7,271-Subject database and physical index. A full native
schema comparison identified the existing final-prefix guard and the added dispatch function,
including its owner. Starting a fresh database with the final-prefix migration already
applied and installing the earlier-numbered dispatch migration through the normal migrator
kept both versions and passed the native dispatch case. In each order the 80 requests per process alternated a first Home page
and its actual continuation. All 320 responses had 20 ready cards, distinct IDs within each
page, disjoint adjacent pages, and a continuation. Paired complete card bodies matched.

| First arm | SQL, separate / grouped | Serving WAL syncs | Serving WAL records | Mean HTTP ms | HTTP p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Separate | 8,200 / 8,440 | 1,000 / 761 | 11,759 / 10,927 | 189.46 / 163.26 | 241.27 / 211.61 |
| Grouped | 8,202 / 8,440 | 1,000 / 760 | 11,700 / 10,862 | 187.62 / 168.74 | 254.80 / 212.13 |

Separate / grouped WAL bytes were 5,691,769 / 4,431,448 in the first order and
3,621,669 / 3,878,449 in reverse. WAL sync time fell from 7,251 to 5,952 ms and from 7,961 to
6,300 ms. Explicit transaction commands increased the SQL count. An earlier 16-request sample
had higher grouped p95 in both orders. A separate cold candidate attempt returned a preparing
page before its first native plan. A dependent continuation was unsent when its warm-up caller
required a cursor. Neither that attempt nor these single-client latency measurements qualify
the capacity workload.

A native test checked the paid child from an independent session before and after commit for
a successful dispatch, a retained-only window and a lost work comparison. Replaying each
reservation left the charge and dispatch state intact. On the HTTP path, PostgreSQL transaction
IDs matched between plan and START, and between seal and FINAL, with distinct opening and
closing transactions. Dropping the completed FINAL reply withheld all cards and the cursor on
both versions. The grouped transaction rolled back the seal, left the original paid page open
with zero reader leases, and the next request served a complete page. Native custody can retire
an abandoned open page through its existing recovery path.

### Shared ordered view for anonymous Home

The opt-in Home view moves the independent native population capture to the Search worker. One
active Search allocation and Semantic release own the view. Only anonymous Home without kind,
Space, or rating-question selectors uses it. The existing page consumes raw order through omitted
rows and repeats current disclosure after Content enrichment. The cursor expires 45 seconds after
capture, and the worker retires the exact native PIT through its durable claim. The grouped Home
control above used 760–761 serving WAL syncs for 80 pages per process.

The shared reader applies the retained consumer's page-wide ceilings. It charges each candidate
that enters an owner read, each non-control SQL and engine dependency, cumulative SQL operands
and rows, and the larger of the engine's exact wire or logical byte charge. All raw windows and
the closing verification use the same allowance. The engine's response reader receives that
allowance's remaining bytes before each dispatch. The raw source projection carries only native
identity, position, security revision and order proof. Current disclosure still reads card fields
from their owner.

The retained page funds its point and row ceilings on the larger of native candidates and actual
preparation inputs. The shared reader funds its ceilings on the larger of raw candidates and actual
owner visits. The worker's publication adds no credit to a foreground page. At the route maximum
of 20 cards, the raw ceiling is 123 candidates across three windows. Opening and closing current
checks can each visit all 123. Content can reopen up to 20 selected cards once. These at most 266
owner visits bound one page to 2,144 Access and dependency points and 4,320 returned rows. The
absolute limits remain 1,000 inputs and 4 MiB.

A loopback transport control used three 1.30 MB replies and a 0.45 MB current Source query result.
The initial window and first refill fit, and the second refill crossed the single 4 MiB allowance.
The same three windows fit when the control omitted the Source read. On the bundled native engine,
three writer-normalized Book, Series and Edition documents produced identical decoded raw hits
under both projections. The responses were 2,559 bytes with the full source and 2,114 bytes with
the 11-field projection. The approved mounted Home fixture drops its own database and index at
completion. The historical retained comparison and the private checkout controls cover different
workloads, with no matched serving and worker price.

The first budget candidate funded the current and closing owner reads only with raw candidate
counts. The mounted fixture reached an active publication and timed out waiting for a shared
first page. Charging each owner visit against the input limit and also using those visits in the
point and row formulas restored the existing mounted behavior. Native check
`mxc737wk-412bdef4` passed 364 assertions, including concurrent cursor reuse, application expiry,
held-lease drain, ambiguous task evidence, and exact physical retirement.

A private PostgreSQL 19.0 control held the read-only checkout for one second. The closer refused to
settle while it was held and acquired the advisory lock after rollback. The reader emitted zero WAL
records. A separate abrupt-loss control terminated the reader backend while a tagged native
OpenSearch 3.10.1 coordinator and query-phase child ran. Exact PIT deletion and 404 for a fresh lookup
left both original tasks active. The closer's task inventory refused at 123 ms and accepted after the
original request completed at 1,375 ms. Missing or malformed task evidence and node or task failures
also refused. This establishes the combined check on the bundled single-node engine.

Each eligible raw window has one data-pool checkout held across the native engine request, with up
to three windows per page. Card composition runs after that checkout returns. The default HTTP
admission has eight permits including two reserved, with ten data-pool sessions. At `R` eligible pages
per second, the engine-window holds consume `R × mean(sum of checkout seconds per page)` sessions.
A private 41-row name-order read from 8,000 synthetic documents held the checkout for mean/p95
8.47/9.71 ms at one client and 23.14/70.40 ms at six clients. The six-client mean would occupy 3.47
sessions at 150 pages/s with one raw window per page. This control used a point-read stand-in for the
live view proof and omitted Content, concurrent writes and the worker.

The focused approved mount passed 454 assertions in `mxc5ufk4-a9c175cf`. It observed concurrent
cursor replay, application expiry, a held checkout that blocked erasure retirement, malformed
task evidence retaining the exact locator, and confirmed physical retirement. The earlier mixed
fixture reached the anonymous checks, then could not qualify its signed-in Continue lane.
[Mounted and private engine receipts](../../../.temp/neon-performance-audit/side-effects-wave-1/home-view/mounted)

A local mounted pair used two identically warmed servers on the same PostgreSQL 19 database,
OpenSearch 3.10.1 index, and ordinary worker. Twelve alternating first/continuation pairs per arm
returned the same ordered complete bodies and valid cursors, with 20 cards on each page. Against
retained reads, the shared view moved p50/p95 from 194.72/307.93 to 79.22/99.07 ms, native
statement dispatches from 2,496 to 2,065, and checkout count from 1,056 to 552. The mean summed
checkout time per page moved from 186.67 to 72.98 ms. Shared engine-window holds accounted for
17.32 ms of that mean. The stable serving backends went from 3,116 records, 672,557 bytes, and
138 each for WAL writes and syncs to zero. At 150 pages/s, the shared single-client mean projects
to 10.95 session equivalents before load effects, above the default ten data sessions.

The worker emitted 23,776 WAL records, 2,846,777 bytes, 835 writes, and 834 syncs during the
pair. The same Home claim served the whole comparison. This measures total concurrent worker
activity and foreground savings on a ready view, with incremental publication renewal still unpriced.
[Matched local mount and harness](../../../.temp/neon-performance-audit/side-effects-wave-1/home-view/paired)

A bounded separate pool protects ordinary data-pool slots at the cost of extra database sessions or
a smaller ordinary pool. An engine-only drain would remove the hold and requires exact task
termination evidence across nodes after lost transport. Leave the shared reader opt-in until a
loaded comparison on the intended topology prices renewal alongside data-pool occupancy,
continuation outcomes, publication lag, and retirement.

### Current disclosure for candidates of different catalogue kinds

A Search page can nominate several catalogue kinds backed by the same Subject source. After
specializing the filter for each kind, the checker groups the candidates whose remaining
predicate is true and whose text uses the ordinary catalogue fields. Each original nomination
carries its own kind and security revision through the shared check. Publication uses the
accepted nominations in their original order. Statement predicates and credited-creator text
retain their separate proof bounds. Source reobservation and whole-query FINAL still run.

On the published 7,271-Subject restore, 7 of 72 original titles returned two or three catalogue
kinds. One signed reader alternated the old and revised Kernel on each title. All 72 pairs
matched their independent reference order, signed viewer facts and complete response after
normalizing observation time and opaque continuations. The 72-title pass used 12,683/12,563
PostgreSQL commands and 3,863/3,823 borrows, respectively. Interpolated p95 was 114.0/111.0 ms.
A second pass with all seven mixed-kind titles and five one-kind controls used 2,222/2,102
commands and 682/642 borrows. Its p95 was 106.9/107.9 ms. Both runs had one caller and the
indexing worker stopped. This bounds the savings for the original catalogue mix.

A regression with a Book and a Movie included earlier-revision and other-kind nominations for
the same Book ID. The old reader admitted an extra nomination. The revised reader returned the
two current nominations in input order and observed the release before and after disclosure.
