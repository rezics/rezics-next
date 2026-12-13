# One Character across communities

## How much work should a credit page need?

A guest reads 25 works by one author or follows a signed cursor to the middle of a translator's editions.
The [mounted check](../../../services/kernel/test/semantic/growth-current-credit-pages.test.ts) retains
the part filter, role qualifier, English label, statement, source, ordering and continuation. Grow the
number of credited holders from 64 to 512 to 4,096 against 2,048 unrelated Books.

For this fixture, 25 visible credits require at most 26 ordered incoming keys with lookahead. The summary
set has at most 28 IDs, comprising the 25 holders, one Person and two shared qualifiers. If each summary
selects up to 12 representative editions, the total selected keys `K` cannot exceed 336. The proposed
[ordered read](../../../services/kernel/src/semantic/summaries-representative-editions.sql) needs at most
28 range starts, `K` matching keys and `K` exact payload probes in a single SQL call. Only the last
two terms count matched outbound rows. This bound excludes tree descent, selected facts, authorization,
private overlays, redirections and pages with different qualifier fan-out.

**Decision before the next trial.** At 512 credits, B `mxjpzxjn-760b055a` examined 84 unrelated outbound
rows on the translator page. With no representatives, expect 609 − 84 = 525 rows and the same 26
non-control SQL calls. For a plan examining `M` outbound rows, the two probes per selected key save
examined rows only when `M > 2K` at equal per-row cost. At `M = 84` that means fewer than 42 keys.
The actual break-even includes index descent and heap fetch cost. Compare blocks and rows independently.
An already selective dense plan can lose. Require the unforced ordered index, the same physical bounds
at every scale, exact pagination, [representative cover and language choice](../../../services/kernel/test/semantic/graph-summaries.test.ts)
and rejection of a mismatched home. Stop on an order, authorization, freshness or evidence mismatch.

B `mxjppv93-20357689` found 33,410 and 34,617 rows on the first two midpoint scales. At 512,
20,569 were Subjects and 13,701 were revisions. Checking the supplied home against the requested
route and the stored route against that exact key reduced those totals to 525 and 609 in
`mxjpzxjn-760b055a`. The first author page used 525/525/525 rows, 1,572/1,574/1,602 blocks and
26 calls. The midpoint still selected `outbound_link_source_rows` at 512, so that run failed.
The [joint growth check](../../../services/kernel/test/semantic/growth-inverse-pages.test.ts) also adds
500 unrelated Books per credit. B `mxjoi8mr-b06d8afb` exceeded 60 seconds on both attempts. Preparing
the first 32,000 Books alone took 46.90 and 43.32 seconds. Large-data qualification remains open.

B `mxjqkax0-bb4b21fa` then selected the ordered index, returned the correct pages and held at
525 rows and 26 calls at every scale in both attempts. First-page blocks were 1,559/1,560/1,588
and 1,552/1,554/1,582. Midpoint blocks were 1,619/1,671/1,775 and 1,605/1,664/1,775. Both midpoint
series failed the constant-block bound. The first attempt spent 114 additional blocks in
`semantic.fact`. There were no sequential scans of that table.

**Decision before changing the fact reads.** A 3% interval at each endpoint allows differences
of 101.82 and 101.4 blocks. The 156 and 170 observed differences exceed those by 54.18 and 68.6.
Here 28 image and 25 date slots are empty. Their descriptive index does not grow with incoming
credits. Both page validation and final reread also probe 25 identical slot and candidate heads.
If the wider index adds one level, eliminating these descents saves `53 + 2m` blocks of growth
for `m` matching heads, with separate proofs in the two snapshots. At `m = 25`, predict gaps
of 53 and 67, at most 475 examined rows and 26 calls. Recompute the interval from measured blocks.
At equal probe cost, reuse pays only when the saved descents exceed the extra cost of reading
the head fields. Require the older same-slot candidate to survive, an expanded slot to retain
editorial control and current cover withdrawal to remain immediate. Retain the original bound.

**Verification boundary.** The last measured revision is `5660c4bc89be9`. The same B check
passed source withdrawal, graph summaries, language selection and release cards. Setting up the
101-tuple cover case stopped on a 429 before its read. The [fixture](../../../services/kernel/test/semantic/support/shared-summary-cover-fixture.ts)
at `950fa565626e6` permits one delayed retry of an explicitly unapplied acceptance or adoption
using the same key. The fact-read changes at `35aa205df61dc` and that fixture remain untested.
The two failed midpoint series and interrupted cover setup remain open evidence.

## What changes when a community forms?

[Create the cited Character](../../../services/kernel/test/community/character-reuse-http.test.ts)
before either Realm. Each adoption keeps the same Subject ID and Work link. A Realm's local selection
survives a Global correction. Removing its adoption removes only its association. The
[separate source test](../../../services/kernel/test/community/character-reuse-source-http.test.ts)
checks current disclosure with the worker paused, including historical explanations. A historical
citation cannot override a current takedown. A private discussion stays outside the public visit.
The [membership checks](../../../services/kernel/test/community/membership.test.ts) require current
consent after a competing join. Removing an implied follow on a ban requires the same Realm and
publication transaction, including replay after lost acknowledgement.

For `r = 0, 1, 2` visible adoptions the direct Character GET held at 18 SQL calls. The public directory
medians fit `17 + 45r` then `17 + 20r` across 12 visits per width on C (`mxjicmxw-02221dbd` and
`mxjk0klz-e439b398`). Reusing the Realm observed during final publication validation saves 25 calls
per admitted row, 50 at two. Keep the Subject, publication head, exact container, current membership
and ban checks. Skipped private rows and later cursor pages need separate measurement.

The [fixed-width read](../../../services/kernel/test/community/growth-character-reuse.test.ts) in C
`mxjnapnl-28607d97` used 229 calls in all 15 samples. It combined direct entry, one Realm, one Work
and overview. Each axis added 64/512/4,096 adoptions, incoming references, revisions, posts or votes
while retaining earlier axes. At 64 incoming references it still examined 41,070 rows, falling to
1,558 at 512 and 4,096.

### Can an unrelated population make a fixed page grow?

C `mxkst7ry-d9d63e93` started five independent databases at `cdb3143d4867f`.
Each started with two Realm candidates, one incoming credit, one revision,
two discussion candidates and zero votes on the selected discussion. At every
step all four non-selected counts had to stay at their initial values. A guest
in Traditional Chinese opened the same Character, its first Realm, its first
Work credit and its Overview. Each read had to preserve its selected identity
or fact. The worker was stopped before measuring. The Overview check covers
the selected Character, not every discussion child or posting permission.

All five growth cases passed. All 75 accepted native repetitions used 215
statements. The [ledger](models/character_growth.csv) keeps all 90 four-step
probes including 15 warmups. Each cell below has six timed probes. Both p95
and p99 equal the maximum. Read each triple in order of 64 / 512 / 4,096
additional records.

| Growing population | Examined rows | Blocks | Four-step median ms | Four-step maximum ms |
| --- | ---: | ---: | ---: | ---: |
| Realm candidates | 4,303 / 3,779 / 3,779 | 525 / 501 / 501 | 179 / 158 / 168 | 380 / 188 / 201 |
| Incoming references | 12,918 / 1,356 / 1,356 | 1,737 / 1,973 / 1,979 | 180 / 163 / 157 | 380 / 205 / 189 |
| Revisions | 2,723 / 2,566 / 2,566 | 492 / 499 / 499 | 147 / 158 / 128 | 395 / 165 / 157 |
| Discussion openings | 3,436 / 3,370 / 3,370 | 472 / 461 / 461 | 189 / 175 / 142 | 389 / 186 / 169 |
| Votes on one discussion | 2,982 / 2,982 / 2,982 | 462 / 429 / 429 | 159 / 157 / 159 | 350 / 170 / 171 |

There is no observed call per additional Realm. The 64-reference case still
examined 9.5 times as many rows as the 512-reference case, despite fewer
blocks. The largest first-repetition read at 64 included a Fact index scan
and examined 2,881 rows. The other axes retained small sequential Fact scans.
Do not infer that adding references speeds up real visits. All first scales
paid first-use costs. Vary statistics and physical placement before inferring
a stable large-population price.

The probes paid 12.90 process CPU s over 15.70 elapsed s. Seeding wrote 69,665
rows in 16.92 s plus 85.91 s settling, including vacuum. The larger wrapper
used 1,159.73 CPU s and peaked at 5,268 MiB including preparation and a separate
Global draft fixture. That fixture's grant failed with 403. The wrapper exited 1.
[character_growth.py](models/character_growth.py) takes the archive directory
and retains that exit after writing the table. For a fresh isolated capture,
select one `REZICS_CHARACTER_GROWTH_AXIS` value per database from `realms`,
`inbound`, `revisions`, `posts`, `reactions` in the
[owning case](../../../services/kernel/test/community/growth-character-reuse.test.ts).
Leaving it unset retains the cumulative exercise.

### Two standalone communities and an independent source withdrawal

A `mxkqbyxl-e3f5078f` at `20dbe4ead5069` first opened the cited Character,
checked both directions of its Work credit and selected the imported evidence.
Then the two organizers created public Realms without catalogues. Each premature
publication was refused (403). Each configured a Context and replayed the same
command against the original head. The [nine censuses](models/character_withdrawal_census.csv)
show two Realm revisions before configuration and four after, with no extra
revision from replay and no early placement. Both adopted the existing Subject.

* The first community inherited the fact. The second selected it locally and
  retained an independent cited alias. Only the second displayed its discussion.
  Neither visitor was an author. A private Thread stayed concealed.
* Stop the worker. Withdrawing the underlying source left both adoptions, hid
  the imported value and its support in every current view, and concealed all
  five source-bearing revision explanations per reader. The unrelated local
  history, credit and discussion survived.
* With the worker still stopped, remove only the first adoption. Its addressed
  page resolves to Global with no removed community metadata. Its publication
  disappeared and shelf emptied. The other community kept its own choice.
  After recovery the same answers held.

| Visitor sweep | Verified | Expected 404 | SQL | p50 / p95 / p99 ms |
| --- | ---: | ---: | ---: | ---: |
| Both adopted | 48/48 | 2 | 5,654 | 17 / 276 / 416 |
| Source withdrawn | 48/48 | 12 | 5,493 | 16 / 223 / 305 |
| First adoption removed | 44/44 | 14 | 4,756 | 13 / 205 / 264 |
| Worker caught up | 44/44 | 14 | 4,773 | 13 / 207 / 356 |

The [184 checks](models/character_withdrawal_visits.csv) cover 142 positive
answers and 42 required concealments. Of the positive answers, 136 took under
250 ms. Separate the real pages from the smaller probes. The 24 composed pages
used 11,473 of 20,676 SQL submissions and took 176 / 356 / 416 ms, with 19 under
250 ms. Direct Detail took 18 / 38 / 41 ms across 20 reads. Each page matched
eight requested components, seven successful and one closed Collections result.
That component returned the required 503 on 12 Realm pages and 403 on 12 Global
pages including fallbacks. Collections remains closed.

The [work ledger](models/character_withdrawal_work.csv) counts 23 commands,
two refusals, two replays, nine setup reads and eight directory polls in addition
to those 184 visits. Discovery was observed after four polls per adoption at
185 and 216 ms from acknowledgement. The 228 mounted calls paid 23,165 SQL.
Including separately observed setup, recovery and census work gives 23,935
on the observed pool. The source and adoption withdrawals took 33 and 22 ms.
These are sequential observations. They cannot establish a maximum visibility
delay during competing changes, or measure all work on other pools.

## How does a wider page change the cost?

C `mxjlt2fc-db63e09a` and `mxjmheg3-771ac8b0` measured 12 mounted visits per cell. The formulas
fit median SQL counts for `w = 1, 8` linked works at a limit of 20 and the same two languages.
They describe those widths only. Each additional work originally cost seven guest calls or nine
signed calls. [Batching visibility and pending merges](../../../services/kernel/test/community/character-credit-http.test.ts)
removed this slope while preserving current labels and immediate credit withdrawal.

| Visit | Guest, zh-Hant | Signed, en |
| --- | ---: | ---: |
| Incoming works, original → batched | `40 + 7w` → 44 | `50 + 9w` → 53 |
| Overview, original → batched | `232 + 7w` → 236 | `316 + 9w` → 319 |
| Empty local relation preview, original → checked | 44 → 36 | 60 → 44 |

For the [local preview](../../../services/kernel/test/community/character-context-http.test.ts),
a negative check avoids eight ordered merges and, for the owner, eight private listings. A positive
check can add one query when all properties need their original reads. If each SQL call costs the
same and `p` is the fraction of empty visits, expected savings in this two-case model are
`8p − (1 − p)` for guests and `16p − (1 − p)` for owners. Break-even is 1/9 and 1/17 respectively.
Partially populated previews and unequal query costs need their own distribution.

### Five incoming properties on one Character

Even a single visible Work requires five distinct incoming ranges on the
[Character template](../../../packages/composition/profiles/platform.json). Four empty ranges still
read the two current Global heads and open a fresh page. A permission change between ranges can
alter their answers. Do not join a coverage poll that predates a new reader.

An independent, unmetered read of the fixed Global route and Context can observe both heads and
set a local deadline in one implicit transaction. A cold body still needs one snapshot containing
its heads. Each eligible inverse transaction can also send its BEGIN and local timeout together.
Caller-owned snapshots, metered checkouts and writes keep their own controls. No new cache stores
an authorization decision, coverage, row, label, visibility or query result.

For H eligible Global observations and T eligible relation transactions, predict `2H + T` fewer
driver submissions and H fewer timeout restores. All authorization and data queries remain.
The archived widths suggest H = 1 and T = 4 on the direct list, H = 5 and T = 8 on the overview.
With warm bodies that would move 44 / 53 to 38 / 47 and 236 / 319 to 218 / 301. This estimate
does not price the extra parse on a simple query.

A `mxk0bmoj-2e564720` compared `59db2b7c6db50` with the observation and setup changes
in `42b8d9eb7968f`. Both orders covered a guest, a signed outsider and a member in English
and Traditional Chinese at 1, 8 and 24 credits with 64 unrelated entries. Each cell included
one read after evicting the release bodies before each route and six repeats. Other caches
remained live. All 1,008 offers returned the required identities, labels, citations and order.
All 42 additional checks passed, including immediate withdrawal and the surviving credits.
Each entry below gives p50/p95/p99 in ms, with late counted above 100 ms.

| Request and bodies | Pairs | Reference | Combined controls | Late before / after | Faster pairs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Incoming, cold | 36 | 250/308/349 | 249/292/326 | 36 / 36 | 22 |
| Incoming, warm | 216 | 28/46/55 | 28/43/54 | 0 / 0 | 109 |
| Overview, cold | 36 | 341/422/890 | 361/441/444 | 36 / 36 | 12 |
| Overview, warm | 216 | 124/167/184 | 123/164/181 | 177 / 180 | 102 |

[Driver submissions](models/overview_route.csv) fell from 82,352 to 76,267. Counting known
multi-command submissions gives at least 82,520 and 80,971 server commands. A warm overview
used 19.82 versus 19.97 process CPU seconds across 216 reads and 26.88 versus 26.98 elapsed
seconds. The combined change missed its whole-page condition and was withdrawn. Inspect
[width](models/overview_width.csv), [order](models/overview_direction.csv) and
[viewer and language](models/overview_cell.csv) with the [paired reducer](models/character_overview.py).
The next intervention must explain both the roughly 220 ms first-use premium and the
remaining warm composition cost. An incoming list alone cannot establish either improvement.

### Which part is paid at first use?

A `mxk4mz4m-4df9710d` repeated that schedule in three arms. The second reused only
[verified Presentation bodies](../../../services/kernel/src/presentation/profiles.ts)
and current release-bound type metadata. The third also checked seven fixed generated patterns
once in the [native validator](../../../packages/definitions/src/adapters/compiler-host.ts).
All other input still passes the original checker. The 361.86 ms initialization was outside
the requests. At the observed 173 ms difference between the second and third cold incoming
medians, three such reads in one process would cover that price. A cold release body here
means eviction before the visit. It does not measure listener startup.

| Request | Offers per arm | Correct in all three | Reference ms | Presentation ms | Plus checker ms | Within 100 ms by arm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Incoming credits, cold | 36 | 36 | 273/345/375 | 271/343/354 | 98/134/137 | 0 / 0 / 20 |
| Incoming credits, warm | 216 | 216 | 33/48/60 | 32/48/54 | 33/49/59 | 216 / 216 / 216 |
| Overview, cold | 36 | 32 | 379/561/1,006 | 371/447/463 | 195/233/250 | 0 / 0 / 0 |
| Overview, warm | 216 | 193 | 141/201/251 | 110/163/253 | 108/160/242 | 16 / 70 / 83 |

Latencies are p50/p95/p99 on the common successes only. Every one of the 36 cold credit
lists and 32 matched cold pages was faster in the third arm than the first. Across all 216 warm
pages, including failures, process CPU was 23.15 / 14.85 / 14.82 seconds. The [route ledger](models/composition_route.csv)
keeps every offer, elapsed cost, SQL and failed durations. Inspect [width](models/composition_width.csv),
[order](models/composition_direction.csv) and [viewer and language](models/composition_cell.csv)
with `character_overview.py --composition --losses`.

The run failed. Of 1,575 originals, 1,539 met their correctness checks, including all 63 controls.
A 200 page concealed a 503 on 9 / 14 / 13 visits, all at one credit. Even with the expected
403 on a closed product, this leaves a required child missing. Isolate that prefix with
per-child identity, proof differences and duration before qualifying any Overview.

### Which child failed?

A `mxk6pqkt-7f00470e` retained the first 504 scheduled visits from the three-arm
offer and attached the outcome of each mounted child. All 252 direct credits were
correct. Only 231 of 252 Overview pages were correct. Of 84 per arm, 75, 77 and 79
passed and just 1, 13 and 15 met 100 ms. The [per-arm distributions](models/w1_child_arm.csv)
separate successes and failures. Keep [both orders](models/w1_child_order.csv) and
the failed requests in the denominator. The wider sizes remain open.

All 21 failed pages returned HTTP 200 with a [discussion 503](models/w1_child_cause.csv).
The position used to confirm the Subject changed between reads. The other compared
fields, including identity, label and epoch, stayed equal. After this serial offer,
a bounded lookup at the intervening positions on the same home found erasure locator
advancement in 17 intervals, dependency changes in five and six work commits in four.
[Intervals can overlap by event family](models/w1_child_writers.csv). This identifies
concurrent work. It does not prove that any individual advance can safely be ignored.
Keep the current comparison and reject stale publication even when the label matches.

The [discussion](models/w1_child_discussion.csv) accounted for 20,752 of 69,933
Overview submissions. Its median was 43.4 ms on successes and 46.2 ms on failures.
The failed pages alone cost 5,358 submissions including 1,570 for discussion. Joining
transaction setup on each of two short snapshots would save at most 504 submissions
(0.72% of the total). Measure the interval exposed to writes as well as response time.
Do not hide a retry in the page budget. The [reducer](models/character_children.py)
checks the original dispatch order, child statuses and paid calls.

### When the same policy supplies the discussion

For a Global discussion the authorized Board comes from the exact
[`publication_policy` row](../../../services/kernel/src/content/read-chain.sql).
The [entry reader](../../../services/kernel/src/content/subject-entry.ts) can
use that row and partition for the source in each phase. It still resolves
the destination, obtains fresh Board authorization on both sides of page
work and compares the complete source, advice and policy revision. Keep
the extra read after a separate Realm presentation. A change to the Subject
position still fails the discussion.

This removes a checkout and five submissions for each reached Global source
probe, at most two per page. Even if every Overview above reached both probes,
the reduction would be at most 2,520 of 20,752 discussion submissions, or
3.60% of the whole page work. As a sensitivity, assume unrelated commits
arrive independently at a constant rate and assume the exposed interval
shrinks in proportion to discussion calls. The expected misses would be
`252 × (1 − (231/252)^(1 − 2520/20752)) = 18.55`. Falling below one expected
miss would require leaving less than 4.57% of the original exposure under
that model. The observed work arrives in bursts. These are assumptions for
rejecting an insufficient strategy, not a reliability forecast. Compare the
same width, first-use order and background load, track both source cuts, and
reject any stale placement, permission or policy after a change.

### Entry and placement on A

A `mxke5pzs-03dcb1d2` paired the two snapshot setups in `53050bb97e9c2`
and the Global Board observation in `0dfe6e4891d48` on the same `59db2b7c6db50`
fixture. Direct visits ran once. Each page ran in both orders across the original
cells. The [ledger](models/entry_ledger.csv) accounts for 756 Character and 576
correction requests, 431,409 driver submissions, no late calls outside the visit
and no unissued requests. The earlier `mxkbk8sa-c2076d4d` issued the same offers
and reported 32 and seven failures respectively. The combined delivery exceeded
the return limit of 64 files. Its per-request measurements are unavailable.
Keep both attempts. A single file now retains the independent credit workers.

| Visit and entry mode | Native correct | Usable by 100 ms | Usable p50 / p95 / p99 ms | Driver submissions | Process CPU ms |
| --- | ---: | ---: | --- | ---: | ---: |
| Direct credit | 252/252 | 216 | 42 / 344 / 485 | 12,795 | 15,873 |
| Overview, baseline | 239/252 | 16 | 176 / — / — | 69,771 | 41,371 |
| Overview, joint | 242/252 | 12 | 168 / 617 / — | 66,763 | 40,020 |
| Correction Global, baseline | 30/32 | 6 | 145 / — / — | 8,524 | 4,404 |
| Correction Global, joint | 31/32 | 4 | 149 / — / — | 8,116 | 3,159 |
| Correction Realm, baseline | 255/256 | 0 | 212 / 361 / 445 | 132,979 | 32,072 |
| Correction Realm, joint | 256/256 | 0 | 209 / 347 / 403 | 132,461 | 32,334 |

[Usable quantiles](models/entry_visits.csv) keep the original denominator.
An unsuccessful, unconfirmed or incomparable response is behind all valid
answers. A dash means too few usable responses. Raw elapsed time includes
failures. The sequential correction comparison also charges each second
observation for failure to match the first. Count both sides together when
choosing a change. The [pairs](models/entry_pairs.csv) retain traversal order.
Of 233 Overview pairs with two usable sides, 133 were faster with the joint
reader. It saved exactly 2,796 discussion submissions on those pairs, 12 each,
and 2,751 across the full page. Only nine pairs met 100 ms in both arms.

Every Overview failure coincided with a change of the Subject home position.
In the 23 missed windows, [post-drain evidence](models/entry_terminal.csv)
found 33 intervening positions. Twenty were locator advances. Four of 13
baseline windows and six of ten joint windows crossed only standalone empty
reverse-dependency terminals. This identifies a possible cause in ten windows.
It cannot predict which attempts would succeed under a different schedule.
The [receiver](../../../services/kernel/src/semantic/subject-page-publication-relay.ts)
can commit an empty terminal in the same envelope as its reverse membership
when no role or further event is involved. Keep the source comparison, the
consumer, the delivery record and every real locator. Measure foreground work,
extra receiver probes, failed commits and the eventual relay work independently.

For the correction, three Global discussion failures saw a position change.
A Realm pair differed in Access and policy positions. Across the two entry
modes 28 of 32 Global pairs and 254 of 256 Realm pairs retained complete equal
evidence. Two Global comparisons were unavailable. The [recorded differences](models/entry_fields.csv)
also include two Subject position changes and one Realm authority change
between entry modes. The correction still requires the complete current cut.
Closed Global collection reads and known unavailable scoped collections remain
charged separately. A faster partial answer earns no full publication claim.

Run [character_entries.py](models/character_entries.py) with the returned
artifacts directory and `--table ledger|visits|pairs|fields|terminal|evidence`.
The first five outputs are retained here. The last breaks out both Board
observations, including the additional checks for a Realm.

### Does committing an empty locator receipt with membership help?

A replayed the width-one offer on four fresh clones in control, inline,
inline, control order. Each clone retained 252 direct credits and 504
Overviews split equally between both entry readers. The only treatment was
the reverse membership receiver in `80bf55da7d6df`. All 3,024 visits have
[ordered charges](models/position_runs.csv). The [wrapper](models/position_receipt.csv)
returned no resource samples and exited 1. All four assertion sets failed.
This is diagnostic evidence.

| Receiver | Overview offers | Discussion HTTP 503 | Entry withheld on 200 | Usable | By 100 ms | All-offer p50 / p95 / p99 ms | SQL |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Control | 1,008 | 51 | 0 | 957 | 112 | 152 / — / — | 273,083 |
| Inline | 1,008 | 34 | 1 | 973 | 150 | 136 / 453 / — | 272,769 |

A dash means that the required rank did not receive a usable page. Among
usable pages alone the same percentiles were 150 / 432 / 553 and
135 / 409 / 484 ms respectively. Keeping every scheduled visit in the
comparison prevents a fast error response from improving the tail.

Every [503](models/position_losses.csv) crossed a change of Subject position
on the forward traversal. Keep that comparison. One signed inline visit
confirmed the Subject but lost its current posting entry after both authorized
Board observations. The differing entry field is unknown. The [pairs](models/position_pairs.csv)
gained five and eleven usable Overviews. All 504 direct reads per treatment
passed, with 434 and 437 timely. Direct timings also moved. The [visits](models/position_visits.csv)
do not isolate a latency effect.

[Control windows](models/position_windows.csv) contained 19 failures crossing
only eligible empty receipts. Inline had none. Its [worker](models/position_probes.csv)
paid 144 probes for 132 audited pairs. The other 12 provisional insertions
earn no commit credit. Of the 34 remaining failures, [16 to 21](models/position_writers.csv)
crossed only standalone locator advances of unproved origin. Resolve their
original producers before extending this optimization. Neither removal nor
lost-checkpoint recovery was exercised. The [reducer](models/character_positions.py)
keeps each lost visit behind the valid answers in the original denominator.

Run the reducer against the returned journey directory with `--out` pointing
to a new directory. This receipt exits 1 after exporting the loss tables. It
does not establish qualification or attribute the entire latency change to
locator work. Only four of the 34 remaining conflicts were inside the original
100 ms. Even if those four were free to correct within their observed times,
854 of 1,008 Overviews would still be late or unusable.

### When a Character has no discussion yet

A contributor can publish a sourced Character before a Realm or discussion exists.
Do not make a visitor restart a still-empty discussion solely because a receiver
advanced the Subject home. [Content](../../../services/kernel/src/content/README.md)
compares both authorized observations and the original candidate anchor. Only a
raw empty, unfiltered first Global discussion can repeat the same bounded range
on the final Subject snapshot. A change in security revision, label, visibility,
place, authority or epoch disqualifies it. Even one new concealed key prevents
confirmation. Use the actual final reference for context, entry and session.

The archive lacks raw counts, the intermediate anchor and security revisions.
Assume for a ceiling that all 85 position losses meet these conditions. That
would add 51 range reads over 273,083 control submissions and 34 over 272,769
inline. Holding elapsed time fixed would allow at most 118 and 154 pages under
100 ms, gains of six and four. The separate loss of posting advice remains open.
Reject any recovered response without an identical second range on the final
authorized snapshot, unchanged posting evidence and the actual committed source.
Count empty retries, active changes, direct links and worker work separately.

### Reconfirming the same empty range on A

In `mxks1ide-2a8c2feb` the inline receiver ran in **all four** fresh databases.
Only the two middle arms added the observation in `9ede6d0dfd7bd`. Eviction makes a release
body cold. It leaves the listener running. The [order and charges](models/empty_runs.csv)
cover 3,024 issued and returned originals. No selection differed. The
[wrapper](models/empty_receipt.csv) exited 1, with no bound physical resource
record. Its separate log reported 1,261.556 CPU s in 1,085.758 s including
installation, with a 6,233 MiB peak. Each process total covers a narrower scope.
All four strict assertions failed.

| Width one, identical offer per treatment | Usable | Within 100 ms | Useful p50 / p95 / p99 ms | SQL |
| --- | ---: | ---: | ---: | ---: |
| Direct, control | 504/504 | 452 | 26.5 / 237.8 / 277.4 | 25,607 |
| Direct, repeat enabled | 504/504 | 452 | 27.0 / 246.7 / 293.4 | 25,588 |
| Overview, control | 974/1,008 | 417 | 107.3 / 368.3 / — | 272,572 |
| Overview, repeat enabled | 1,006/1,008 | 426 | 106.1 / 348.7 / 465.1 | 272,853 |
| Current validator and joint entry only, control | 160/168 | 88 | 98.3 / 245.4 / — | 44,417 |
| Current validator and joint entry only, repeat enabled | 168/168 | 92 | 96.3 / 204.8 / 266.9 | 44,462 |

The last two rows are a subset. Unusable originals sort after usable results.
All [34 control losses](models/empty_losses.csv) returned HTTP 200 with a required
discussion 503. With the repeat enabled, [37 different advances](models/empty_proofs.csv)
each paid exactly one more empty-range read, proved the original anchor and
current revision, and recorded the final position. Twelve finished within 100 ms.
Two other pages lacked posting evidence, one signed observation changing from
current to unavailable and one guest pair concealed both times. Keep both unusable.
The [paired visits](models/empty_pairs.csv) gained 19 and 13 usable Overviews in
the two orders, but just eight and one timely. [Both cold offers](models/empty_visits.csv)
had zero timely pages out of 144. The two repeat-enabled processes spent
207.81 CPU s and their workers 65.14 s, against 204.01 and 63.50 s.

The [receiver audit](models/empty_probes.csv) verified 66 of 66 committed pairs
per clone. [The third clone](models/empty_writers.csv) disproves a broader
assumption about Work. Its [23 crossing intervals](models/empty_windows.csv)
contained 33 distinct positions with 42 envelopes. Seventeen were standalone
locators, nine verified Work/locator pairs, six forward changes and one untyped
Work. All five intervals with Work already contained a pair, so removing that
singleton alone prevents zero advances at these observation times. Thirteen to
15 intervals contained only standalone locators. The aggregate cannot identify
which producer supplied the singleton. Keep the exact pair requirement for
every audited reverse marker.

### How much of the page would have to change?

The [interval model](models/character_budget.py) prices configured setup S, the
parallel children C, final authorization G and everything else E. Each visit
has T = S + C + G + E. The four secondary link groups overlap the required
credit, discussion and collection reads. If all four vanished and each survivor
kept its own elapsed service time, the maximum removable part of C would be
C minus the longest survivor. This is generous even when removing queuing.
Contention relief that changes a survivor needs a new measurement.

Of the 168 current visits above, this [optimistic calculation](models/empty_budget.csv)
moves 92 to at most 119 timely visits. It moves 41 to 46 of 48 warm guest
visits and 51 to 73 of 96 warm signed visits. No cold visit fits even with
the **entire** child phase free. Across the full diagnostic matrix it moves
426 to at most 550 of 1,008. A reduction in submission count can still save
capacity even when it cannot make the page fast enough.

For a proposed setup reduction a, sort max(0, T − 100 − aS) / C over the
originals. A value above one at the desired rank rules that plan out under
fixed other times. Equal reductions use max(0, T − 100) / (S + C). Leave the
guard and residual intact. In [the current subset](models/empty_frontier.csv),
a 25% setup reduction still requires 122.5% of C at p95. Halving setup needs
78.9% of C. Equal cuts require 63.4% at p95 and 76.5% at p99. Replaying the
first clone's 64.0% p95 cut on the second covers 82 of 84 against 80 required.
Fitting warm signed reads separately fails to transfer, covering just 41 of 48
against 46 required. This is a retrospective sensitivity. It establishes no
wall-time gain. Price reuse of immutable release work and fewer authorized
child round trips together. Preserve both current Subject observations.

Run [character_positions.py](models/character_positions.py) with the archive
directory, `--empty` and `--out` followed by a new directory. It emits the
aggregate tables before returning the failed receipt.

### Four empty relationship sections on a Character

A Character can precede a fandom, a local selection or even the first credit. On the
fixed Global Overview the three peer sections cost 8,130 calls in the earlier 168
visits. The proposal adds one query to the fourth section and skips the other three
requests **only** after proof that all four raw ranges are empty. At full coverage
the estimate is 8,130 − 168 = 7,962 of 44,462 calls or 17.91%. An unproductive
probe costs one extra submission. A different release, context, cursor, filter or
unavailable coverage must not manufacture an empty link list. Retain the budget for
all four sections and both independent current Subject checks.

The first [C offer](models/private/mxkuur5v/initial_runs.csv), `mxku9os7-35d2dc20`,
retained 540 of 720 visits under these proof rules, including all direct controls.
The type prediction treated an abstract CreativeWork range as a concrete release
entry. No group activated. A subsequent isolated second clone refused to run before
the first, leaving 180 planned actions unissued. Keep that failure outside the timed
pairs. Test the actual Subject and its declared bases for this prediction. A type
mismatch alone never proves absence.

On C, `mxkuur5v-82724db3` used a fresh application for each of four ordered
[clones](models/private/mxkuur5v/runs.csv) on `cdb3143d4867f`. All 720 slots
closed. Each clone visited both surfaces 84 times as guest, member and outsider
in English and Traditional Chinese, stopped the worker and exercised 12 more visits
after takedown with stale raw credit evidence. Keep these apart from the smaller
18-call entry. All 180 grouped Overviews used the new observation, including 12
after takedown. [No paired eligibility changed](models/private/mxkuur5v/pairs.csv).

| Before withdrawal | Visits per arm | SQL control → grouped | Timely at 100 ms | p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Overview, control first | 84 | 22,179 → 18,548 | 65 → 44 | 188 → 262 |
| Overview, grouped first | 84 | 22,735 → 18,224 | 45 → 71 | 467 → 142 |
| Both orders | 168 | 44,914 → 36,772 | 110 → 115 | 278 → 237 |
| Direct comparison | 168 | 8,546 → 8,546 | 161 → 162 | 95 → 86 |

The 8,142 saving is 18.13%, 180 above the fixed estimate. Updating only the
control's peer term gives 8,359 − 168 = 8,191, 49 above the observation.
Overview process CPU fell from 13,690 to 11,515 ms. Pooled p50/p95/p99 went from
79/278/769 to 68/237/370 ms. **The sign of the p95 change depends on order.**
Neither arm had a timely cold Overview in 24 attempts. Warm guests gained four
timely visits and warm authenticated readers gained one. The removed work is
repeatable in this comparison. The timing difference needs independent confirmation.

The [command](models/private/mxkuur5v/command.csv) took 499 s with 497 sampled CPU s
and 3.44 GiB peak memory, including setup, worker activity and shutdown. Reconcile
the captured command directory using [character_inverse.py](models/character_inverse.py)
with `--out` and a new directory. The reader checks the source, selection, four
ordered seals, worker closure, predeclared offers, subrequests and wire observations.
It writes the visit and child ledgers as well as the smaller comparison tables.

### Independent two-order confirmation on A

A `mxkx5tvs-4a5f9e05` used the same parent with four isolated [Character
clones](models/private/mxkx5tvs/w1/runs.csv) before the separate forum,
release and retirement work. All 720 originals completed correctly including
48 after withdrawal with projection stopped. The 168 grouped ordinary Overviews
all used the intended proof. No advisory or supplied position changed.
The [comparison by order](models/private/mxkx5tvs/w1/pairs.csv) keeps each
guest, member and outsider with the original language.

| Ordinary visits | Calls saved, predicted / observed | Timely at 100 ms | p50 / p95 / p99 ms |
| --- | ---: | ---: | --- |
| Control first, 84 Overviews | 4,029 / 4,023 | 8 → 13 | 142 / 341 / 421 → 127 / 253 / 340 |
| Grouped first, 84 Overviews | 4,029 / 4,037 | 14 → 14 | 135 / 302 / 427 → 126 / 248 / 394 |
| Both orders, 168 Overviews | 8,058 / 8,060 | 22 → 27 | 140 / 311 / 421 → 126 / 251 / 340 |
| Direct comparison, 168 | 0 / 0 | 147 → 145 | 36 / 132 / 209 → 36 / 130 / 177 |

The model with fixed previous inputs predicted 7,962. Repricing with only
the new control's peer work gives 8,058. The actual saving was 18.02% of
44,733. This supports keeping the exact empty-group proof. Both A tails
improved, though only 16.1% met the target. C's original rates cannot stand
in for A. Separate current page setup from first-level children next.

The [full command](models/private/mxkx5tvs/w1/command.csv) took 1,191.49 s,
1,967.11 sampled CPU s and 6.09 GiB peak across all twelve native files.
These are shared costs. The wider run including preparation took 1,644.04 s
and 2,019.06 CPU s. Its successful return left the original sample field
empty. The same physical run on the same boot supplied the durable resource
file. The native receipt parser accepted its identity and 332 samples, of
which 239 belong to the command. Preserve both hashes. The optional
`--resources-sha256` input to the reducer binds the recovered resource file
without changing the original receipt.

## What does an approved correction cost?

The [editor race](../../../services/kernel/test/community/character-edit-race-http.test.ts) offers
100 reads/s for 3.6 seconds with 12 reader permits under `REZICS_CHARACTER_READERSHIP=1` and
`REZICS_CHARACTER_REALMS=adjacent`. Two editors submit against the same approved head
after 1.2 seconds. The 100 ms arrival budget and equal mix are diagnostic. C `mxjmheg3-771ac8b0`
placed the active Realm and Character on adjacent homes. Each cell gives p50/p95/p99 milliseconds
for 120 original offers, including dispatch delay.

| Additional adoptions and credits | Global guest | Inherited guest | Local owner | Timely |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 9.25/20.12/41.13 | 13.26/23.61/43.09 | 17.25/36.63/42.34 | 360/360 |
| 4,096 | 10.45/22.28/33.51 | 14.18/30.01/42.33 | 18.56/36.32/45.36 | 360/360 |

At 4,096, one approval succeeded in 96.99 ms and the stale attempt returned 409 in 113.03 ms.
The first post-acknowledgement reads finished after 31.6, 16.1 and 28.4 ms in column order. Global
and inherited views showed the winner. The local view retained its own selection. After a separate
review and adoption, both shared views changed again. The Character gained two revisions and two
events. The other 4,099 revisions, 4,098 publications and 4,097 links were unchanged. Three views
bound first observed visibility. They do not certify every dependent page.

For one corrected fact with `h` inheriting views and `l` independently pinned views, `1 + h`
selections change, including Global. All `l` pins keep their own selection. Here `h = l = 1`
were observed. The two approvals each wrote one Character revision and emitted one Character
event. The 4,096 additional pairs measure dependency breadth only.

The two reader rounds including the competing commands used 12,595/12,599 foreground SQL calls,
2,405/2,156 app CPU ms and 3,605/3,610 wall ms. The finite difference is `4 / 4096` SQL calls per
added adoption and credit pair per round. The separate recovery approval used 88 calls at both
sizes. Neither measurement includes the downstream work of publication. Peak readers were five.
At 100 offers/s, 12 permits imply a mean service-time ceiling of 120 ms for steady throughput.
The observed occupancy was only 11.6%/12.4%. Both user checkpoints settled in 1.44/2.00 seconds
with two recurring maintenance jobs outstanding. At 4,096 the pending maintenance witnesses moved
from 4,018 to 3,938. The 80 further direct wakes left the recorded frontier job count at one.

For `D` validated direct Realm wakes and `S` distinct scope invalidations, the
[discovery consumer](../../../services/kernel/test/community/realm-discovery-frontier-effects.test.ts)
keeps `D + S` receipts. New workflow starts for that consumer fall from `D + S` to `S`. At
`D = 2, S = 4` the four scope obligations survived checkpoint replay. Invalid payloads still
reach validation. For 128 direct wakes alone on C (`mxjkvlwr-7bcb7b9d` and `mxjmheg3-771ac8b0`),
dispatch took 168.2/58.0 ms, settlement 7,197.0/59.9 ms and app CPU 838.3/98.9 ms. The samples
measure one batch pair per run. They do not bound the later dependency traversal of a scope.

Host and placement matter. The earlier B run `mxjka322-9495e7d5` at 4,096 produced 257 timely,
101 late and two unissued of 360. Across both scales C `mxjlt2fc-db63e09a` had 712 timely, seven
late and one unissued out of 720. B `mxjm3xm1-72d2f2cc` had 692 timely, 24 late and four unissued.
These runs establish no isolated wall-time speedup or public capacity.

### Measuring the reach of a single selection

The [correction sweep](../../../services/kernel/test/community/character-correction-reach-http.test.ts)
uses the same original Character throughout. With `REZICS_CHARACTER_REACH=1`, grow from 1 to
8 to 64 actual public Realms. Each creates its own Context. Pin the original citation at
ordinal 2 in each complete group of four. For each width, accept one new proposal, visit
every view, then adopt it in Global. Acceptance alone must leave every current selection
unchanged. After adoption, 2 / 7 / 49 selections should change including Global, with
0 / 2 / 16 unchanged local choices. Require one new Character revision and event from the
last command, unchanged Work revisions, Realm publications and local heads, and an accessible
prior citation. All editor and community commands use the mounted driver.

Probe every Context through both an anonymous Traditional Chinese page and a signed English
Subject read at both stages. This offers 4(2 + 9 + 65) = 304 serial visits. Report the first
completed visit at each address relative to the final acknowledgement. Its delay includes
visits placed ahead of it. It upper-bounds observed availability and cannot estimate when
each selection first became available. Check user work after the sweep and count outstanding
maintenance separately. These widths are cumulative. A later width also has a longer history.
The [fixed-width observations](#what-changes-when-a-community-forms) control unrelated growth.

A `mxk22kwq-68a907f3` used the mounted scenario from `104f3e44c3117` on `59db2b7c6db50`.
All 304 [planned reads](models/correction_audit.csv) completed correctly, with no failed,
unfinished or unissued work. Proposal acceptance preserved the prior values. The separate
selection changed exactly the intended addresses. Both forms retained the original citation.
Every round added one Character revision and one Character event. Work revisions, publication
counts and non-Global adoption row counts stayed fixed during the two reading sweeps.

| Realms | Updated views / local pins | Selection SQL / ms | First changed answer ms | All changed views once / both routes ms | Further drain ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2 / 0 | 102 / 165 | 190 | 287 / 602 | 1,459 |
| 8 | 7 / 2 | 90 / 80 | 148 | 2,773 / 2,798 | 2 |
| 64 | 49 / 16 | 104 / 91 | 302 | 14,314 / 14,339 | 213 |

The [observed reach](models/correction_reach.csv) includes the cost of the preceding probes.
At 64, visiting 65 views on two surfaces means 130 **serial** requests after selection. There
is no independent observation of a 14 s propagation delay. The [write ledger](models/correction_updates.csv)
counts net workflow rows across the measurement interval, including concurrent activity
(+367 / +21 / +1,596). User-work checkpoints reported no pending, failed or behind work.
Maintenance still had 3 / 10 / 1 outstanding tasks. Remaining unready witnesses were 1 / 8 / 0.
These are sampled gauges. The [phase ledger](models/correction_costs.csv) keeps creating
additional Realms, review, adoption, foreground reads and settling separate.

| Surface and phase | Timely / offered at 100 ms | Correct p50 / p95 / p99 ms | SQL submissions |
| --- | ---: | ---: | ---: |
| Anonymous zh-Hant page, accepted | 0 / 76 | 217 / 317 / 1,041 | 35,777 |
| Anonymous zh-Hant page, selected | 0 / 76 | 195 / 314 / 402 | 35,793 |
| Signed English detail, accepted | 75 / 76 | 27 / 53 / 114 | 3,566 |
| Signed English detail, selected | 76 / 76 | 23 / 43 / 63 | 3,559 |

The [visits](models/correction_visits.csv) expose a page problem. Route, viewer, order and
language vary together. Compare the same width, selection, viewer and language on both routes
before attributing the difference. At 64 the last Global page took 245 submissions. The 48
inheriting and 16 pinned pages needed medians of 482 and 474. Their current Context and receiver
coverage are checked both on entry and when resolving the selected relationships. Combining
four owner queries and one pending-range read **within** each of these snapshots would save
at most 40 submissions across five inverse lists. Preserve both observations, denial precedence,
creator eligibility, default inheritance and the exact relation seek. Recheck withdrawal and
all five returned groups. This alone cannot account for the 100 ms gap at proportional prices.

With 100 reads/s, half per surface, uniformly chosen views and one correction/minute, the
[64-Realm sensitivity](models/correction_exposure.csv) prices 26,177 foreground SQL submissions/s,
6.91 process cores and 11.02 concurrent reads at the observed post-selection prices. One shared
selection avoids 48 additional destinations per change relative to rewriting only inheriting
communities. That comparison prices hypothetical copies. The measured workload still pays
for current disclosure at each visit, plus publication and any deferred work. Process CPU
includes fixture work and excludes the database. These are extrapolations from serial reads.

From the models directory run `python3 -B character_reach.py character-reach.jsonl TABLE` on
the private ledger, choosing `audit`, `visits`, `reach`, `costs`, `updates` or `exposure`.
Keep the audit with any subset. A partial sweep cannot establish reach.

### Sharing the Character Overview

Use the current [Global choice and local overlay](../../../services/kernel/src/semantic/README.md#shared-scalar-display)
as the reader's source. One new Global head already changes every inheritor. Read the current choices
together before retrieving selected statement bytes. Do not duplicate the corrected credit across
communities. A Search hit lacks the display history, Context decisions and current disclosure evidence
that this page needs. The [verified release](../../../services/kernel/src/presentation/README.md#selected-subject-pages-and-continuation)
alone can answer which Character fields exist. Localize their labels on each visit.

For one holder snapshot with N expanded inherited scalar slots, suppose each has one correction and
one rejected original. Keep all visible and assume no local rejection. The previous scoped reader
used a shared head call and, per slot, two adoption reads, one selection, one history, two current
local decisions and one visibility read. The new path submits five queries for up to 128 such slots.
The combined head query includes both choices. The next four load selections, history, local decisions
and visibility. At N = 1 the comparison is 8 to 5. At N = 16 it is 113 to 5. These are examples of
submission counts. They exclude source collection, target reads and the rest of the page. Count index
seeks, payload bytes and leased connection time as well. A sparse page might gain very little.

For a [four-section empty group](../../../services/kernel/src/presentation/README.md#aggregate-execution-admission)
on a Realm page, pay two additional coverage queries and two sets of four range seeks in two queries.
That saves three nested requests only when the proof succeeds. At 64 eligible Realm visits the ceiling
is 192 avoided requests for 256 additional submissions inside the retained requests. The cost of the
skipped requests is unknown. Charge the partial proof even if local rows force independent dispatch.
The Global path already groups its four sections.

The historical 314 ms selected-page p95 across all widths would need a 68% reduction to reach 100 ms.
No subquery saving predicts that result. Compare [complete visits](../../../scripts/performance/README.md#character-overview)
by scope and keep the same first and final authority checks. Repeat the correction sweep with pins,
language fallback, local-only relations, pending work and source withdrawal while the worker is stopped.
Reject a stale citation, changed local selection, cross-viewer disclosure or hidden failure in any child.
Stop pursuing this as the primary capacity change if even removing the measured affected work cannot
cover the limiting resource deficit. The new path has no measured speed or capacity result.

### Eight Realms on the same selected fact

A `mxk4mz4m-4df9710d` paired the original authorization sequence with a receiver read
that joins four checks on the same bounded snapshot. Both arms recheck current publication
and revocation. The plan crosses Global and eight Realms, two languages, a guest and a
member, two orders and both sides of editorial selection. Two local pins kept the old citation.
The six other Realms and Global changed only after selection.

All 288 detail reads matched within 100 ms. Reference and candidate p50/p95/p99 were
17.7/40.0/48.6 and 18.1/41.0/51.7 ms. The changed query belongs to the page path, so
this is a control. All 288 page requests ran. The first oracle accepted only 15 initial
values and zero complete pairs. It rejected 256 scoped pages with one synthetic 503,
16 Global comparisons with a 403 in each and one Global response with an additional 503.
Keep the failed receipt. The [page owner](../../../services/kernel/src/presentation/page-application.ts)
deliberately withholds scoped collections. A Global refusal also carries its own correlation ID.
Compare by exact descriptor and wire outcome and validate freshness before removing the one
ID from comparison. Preserve every other field, status and ordering. Reject any other 503.

The [full ledger](models/context_arm.csv) charges 73,314 versus 68,182 page submissions.
The candidate issued 1,280 composed reads across 128 scoped pages. Ten per page replacing
five statements each predicts 40 fewer submissions per scoped visit. That count alone
cannot qualify the result. The [reducer](models/context_snapshots.py) retains the
[scope](models/context_scope.csv), [phase](models/context_phase.csv), [order](models/context_order.csv)
and [viewer and language](models/context_cell.csv) even for incomplete comparisons.

### Does the visible page still match?

A `mxk6pqkt-7f00470e` reran only the 288 pages with the corrected eight-child comparison.
For a closed Global collection it validates the individual request ID and removes only
that field for comparison. In a Realm it requires the exact scoped unavailability
response. These are checks on closed surfaces. No collection is enabled by the offer.
Every request ran and matched the expected selected identity and citation. Two local
pins stayed on their cited revision. Only 141/144 pairs matched at page level, including
127 byte-identical Realm pairs and 14 Global pairs after request ID handling.

| Arm | Correct / offered | Within 100 ms | Offered p50/p95/p99 ms | Submissions | Process CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Reference | 143/144 | 5 | 183/268/745 | 73,329 | 16,168 |
| Combined | 141/144 | 6 | 180/279/unavailable | 68,200 | 15,575 |

The [failed comparisons](models/w2_page_failures.csv) include changed discussion bodies
on one Global and one Realm page. A separate Global discussion returned an extra 503
in the first arm of its pair, leaving no valid first value for the other arm. Preserve
all four misses. The evidence does not identify which change caused either body difference.
Capture the two discussion cuts before changing that owner. None of the 256 scoped
visits met 100 ms. Across the [141 matched pairs](models/w2_page_arm.csv), the combined
arm saved 5,109 submissions. It was faster in 76, with a paired median change of
−1.74 ms. The offered p95 worsened. This does not establish an end-to-end speedup.
Keep [scope](models/w2_page_scope.csv), [viewer and language](models/w2_page_cell.csv),
[order](models/w2_page_order.csv) and [selection phase](models/w2_page_phase.csv)
separate with `context_snapshots.py --pages`.

### Explaining a correction on A

The [production visit](../../../apps/web/tests/native/character-correction.host.test.ts)
at `32d9264e1e410` fixed one Character, the original statement, a proposed replacement,
an inheriting Realm and a second Realm pinned to the original. All
[22 editor and reader calls](models/private/32d9264/correction_commands.csv) returned their
expected status. Acceptance took 96 ms. The old reading still held. Explicit selection
took 120 ms. Withdrawing the new source took 49 ms. Reading its old revision then
returned 404. Both Realm associations still existed. Association withdrawal is
[measured separately](web-visits.md#following-the-same-links-after-the-member-target-change).

The [52 production openings](models/private/32d9264/correction_visits.csv) crossed guest
and member, phone and desktop. The clock runs from navigation through the required
visible statement or refusal, hydration, current viewer and a second check. Only
40 of 44 supported openings had complete evidence. The other eight offers asked
Why this value for a local choice on a route that accepts only Global. Four returned
the required refusal with complete evidence. A refusal cannot explain a local fact.

| State | View | Verified / offered | Ready p50 / p95 / p99 ms |
| --- | --- | ---: | --- |
| Accepted, first visit | Changes | 4 / 4 | 6,517 / 6,579 / 6,579 |
| Accepted | Inherited Sources | 4 / 4 | 1,640 / 2,313 / 2,313 |
| Selected | Changes | 4 / 4 | 826 / 1,386 / 1,386 |
| Selected | Global explanation | 4 / 4 | 1,046 / 1,684 / 1,684 |
| Selected | Inherited Sources | 4 / 4 | 903 / 1,161 / 1,161 |
| Selected | Pinned Sources | 4 / 4 | 1,126 / 1,250 / 1,250 |
| Withdrawn | Changes | 4 / 4 | 1,142 / 1,261 / 1,261 |
| Withdrawn | Global explanation | 4 / 4 | 759 / 1,018 / 1,018 |
| Withdrawn | Inherited Sources | 4 / 4 | 746 / 801 / 801 |
| Withdrawn | Pinned Sources | 4 / 4 | 901 / 994 / 994 |
| Withdrawn | Global Sources | 0 / 4 | Unavailable |

All four first visits began on Changes. The later timings include reuse. Initial requests
started 86 ms after selection and 112 ms after withdrawal. This sequential schedule
cannot establish a general visibility deadline. Of the [343 calls](models/private/32d9264/correction_summary.csv)
five were refused, six fell outside the visit windows and none remained open.
All withdrawn DOM checks held. Of 171 response bodies captured after withdrawal,
150 could be read and none showed the withdrawn value, attribution or citation.
The 21 unread responses affected all four Global Sources visits and all four local
explanation refusals after withdrawal. The host case failed. Keep those eight visits
unverified. The observer now tracks in-flight requests and charges a separate drain
after the visible check, before replacing a document.

From [models](models/correction_browser.py) run `python3 correction_browser.py CHECK_LOG`
with `--table commands`, `visits` or `summary`. Preserve the complete schedule when
a viewer cannot enter or an explanation fails. A local correction or historical
citation must never borrow an answer from another Context.

#### Keeping the local explanation through withdrawal

In A `bfb2379cc5ba9`, all [22 direct observations](models/private/bfb2379/correction_commands.csv)
matched their expected status. The independent Realm choice now has its own Why this value
destination. [All eight local visits](models/private/bfb2379/correction_visits.csv) passed,
including the link from Sources and the retained selection after the Global correction was
withdrawn. Keep this explanation bound to the requested Context and admitted selection.

[All 52 original visits](models/private/bfb2379/correction_summary.csv) reached their
visible check, 50 had complete evidence and none met 250 ms. Usable p50/p95/p99 were
1,102 / 6,524 / 6,582 ms. All-offer p50/p95 were 1,107 / 6,582 ms with p99 unavailable.
Of 327 Kernel requests, five were refused, five fell outside the visits and none remained
open in the final ledger. The separate browser drain took 5.76 s in total.

No withdrawn value, citation or attribution was found in the DOM or 182 readable responses.
One desktop member Inherited visit ended with one open request. Its next Global visit saw
13 bodies against 12 starts and could not inspect one. These adjacent counts suggest a
response crossing the document boundary. They cannot identify it. Both visits fail.
Keep browser observation attached through the asynchronous DOM and Kernel snapshots.
If a new request starts during either snapshot, repeat the bounded settlement interval.
Require an issuing request for every inspected response. Do not move either visible clock.

#### Closing the observation after both snapshots

A `9ddb05ea41aab` kept all [22 command and read outcomes](models/private/9ddb05e/correction_commands.csv)
including the denied reading. With issuing requests tracked through both snapshots,
[52/52 visits](models/private/9ddb05e/correction_summary.csv) have complete evidence.
The 24 post-withdrawal visits include the inherited, local and Global readings.
No withdrawn value or attribution was visible in the DOM or any of the 182 response
bodies. No body was unread, no request lacked attribution and no restart was
needed in this sample. This resolves the observation gap on this offer. The
two unknowns in the earlier arm remain charged.

Of 329 Kernel requests, 323 were within visits and four of those were refused on
withdrawn history. One other refusal occurred outside visits. There were no open
requests at the end. Keep the 5.65 s of cumulative observation drain out of
[visible latency](models/private/9ddb05e/correction_visits.csv) and in the session cost.
The visit p50/p95/p99 were 867 / 6,513 / 6,519 ms. None met 250 ms. At acceptance,
opening History still cost 6,513 ms median, compared with 764 ms after publication
and 1,144 ms after withdrawal. Separate new-document startup from History work
before changing how explanations are admitted.

## What belongs to the links receiver?

Each changed credit in the [projection check](../../../services/kernel/test/semantic/growth-inverse-projection.test.ts)
has three rows for base, role and part. With one receiving home, no redirects and pages of 100,
`n` credits require `ceil(3n / 100)` redirect reads when each command reads its own current heads.
For `p = ceil(3n / 100)`, the measured non-control query counts fit `5 + 5p + 3n` before and
`5 + 6p` after. The saving is `3n − p` because probes are shared only within each command.
Forwarding and a retry each require a new check.

B `mxjpf5ak-bd68a850` and `mxjppv93-20357689` processed the same 500-credit shape. Redirect probes
fell from 1,500 to 15. That factor of 100 applies only to redirect probes. All non-control SQL fell
from 1,580 to 95, plus 48 controls in both. Blocks were 140,979/140,983. Single instrumented elapsed
samples were 1,915.58/1,619.63 ms. Both retained 212,601 examined rows and failed the linear row bound.
Source commits, write bases and erasure provenance accounted for 198,540 of those rows.

To separate the growth of those small tables, B `mxjpzxjn-760b055a` first applied 1,024 independent
receiving commands in 18.52 s, consuming 6.89 app CPU s. At 10/100/500 credits the same limit
then passed with 471/4,623/23,091 rows, 4,905/37,461/183,689 blocks and 11/23/95 calls. At constant
input and growing in-degree it retained 471 rows and 11 calls. This isolates a ledger population
effect. It leaves the original cold-ledger cost visible.

## From a linked Work to an edition

For [a Work followed by its editions](../../../services/kernel/test/semantic/relation-page-summaries.test.ts),
the direct entry cost 13 SQL calls. At 4, 16 and 20 visible editions the original comparison fit
`55 + 9n` calls. Batching membership checks, current fields and provenance reduced that to 53 at
each tested width. Above 20, memberships remain visible and cards are explicitly unavailable.

| Requested | Comparison SQL, original → batched | Original ms, first run | Original ms, retry | Batched ms |
| ---: | ---: | ---: | ---: | ---: |
| 4 | 91 → 53 | 50.47/75.00 | 45.88/75.42 | 56.80/77.73 |
| 16 | 199 → 53 | 118.88/144.04 | 107.64/139.48 | 52.37/62.19 |
| 20 | 235 → 53 | 117.53/180.74 | 117.76/163.50 | 51.63/74.09 |
| 21 | unmeasured → 44 | — | — | 40.36/96.01 |
| 64 | 44 → 44 | 29.44/47.50 | 29.47/44.82 | 70.02/127.45 |

Each timed cell covers 12/12 mounted comparisons, p50 and max, where p95 and p99 both equal max.
C `mxjnmesk-ed6fbfbc` and B `mxjpf5ak-bd68a850` had different host load. Only structural counts
support attribution. B `mxjnc5xv-c27a81f7` first encountered an unsettled Work projection, with
one failed and 11 unissued offers. Across the seven captured runs including intermediate changes
and retries, 468 of 480 offered visits completed. Keep each response width separate.

The original 4/16/64 mixed response still violated the block bound. The same-response checks passed.
Summaries alone at 4/16/64 used 14 calls and 311/1,067/4,122 blocks. Available cards at 1/4/16 used
20 calls and 140/373/1,306 blocks. These lower-level probes exclude the mounted route's other work.

B `mxjppv93-20357689` found that withholding one developer still exposed the other through the
card's shared summaries. B `mxjpzxjn-760b055a` verified that [the whole field stays private](../../../services/kernel/test/semantic/work-release-cards.test.ts)
while the publisher and the visible developer's own page remain available.
