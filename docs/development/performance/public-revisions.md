# What a shared disclosure revision can replace

Keep the existing [Detail](../../../services/kernel/src/semantic/book-detail-publication.ts)
and [rank](../../../services/kernel/src/search/README.md#public-book-rank-publication)
checks. Both already retain public bytes. Even a new native revision over five
more stores saved about a quarter of the measured repeated read time on C.
Transferring the native savings to a mixed arm on A would buy roughly 2–4%
of total CPU under favorable assumptions. It would also put a new write on
the Links path.

## Should people wait for the next ranked reader?

**Keep the current checkout bound.** On A, combining more readers nearly
halved renewal CPU per enrolled page in the pair with comparable demand.
It also increased complete Search p95 by 114 ms, and 335 fewer creations
finished on time. In the other order the old service had already lost
most of its Search traffic. Serving those missing readers was worthwhile
but did not establish enough creation capacity to warrant the longer wait.

At `5c041d1cf772f`, use the [same offer](creation-service.md#does-the-check-host-withhold-the-missing-service)
at 1,010/s. Hold the grant limit at six with the usual seventh data session.
Keep separate First and signed Next grants, ordinary Detail grouping,
both publishers and fresh opening and closing observations. The private
treatment changed only pending checkout on the same immutable two-page
slot. After three funded rosters in 40 ms, a new checkout could take up to
16 members and gather up to 60 ms from the earliest original arrival.
Ordinary checkout takes up to eight and waits at most 20 ms for a predecessor.
Neither case admits a visitor after the first database grant.

Each deployment begins with an ordinary opening. Compare the following
four intervals in both orders. The table always reads ordinary → extended.
The [ledger](models/paid_disclosure.csv) charges completed renewal CPU per
enrolled member and the entire service through drain per offered second.

| Host, arms | Members per checkout | Renewal PG ms/member | Total CPU s/s | Search p95 ms | Timely Create/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| A 1 → 2 | 6.36 → 10.08 | 1.89 → 1.02 | 9.89 → 9.49 | 2,007 → 859 | 58.02 → 70.42 |
| A 4 → 3 | 4.17 → 10.06 | 2.05 → 1.04 | 9.33 → 9.52 | 476 → 590 | 72.02 → 66.43 |
| B 2 → 1 | 3.36 → 13.44 | 2.03 → 0.56 | 9.70 → 8.74 | 142 → 179 | 100.76 → 100.91 |
| B 3 → 4 | 3.26 → 13.18 | 2.04 → 0.61 | 9.59 → 9.06 | 156 → 184 | 100.76 → 100.89 |

A used 60 s per arm. Arm 1 lost 100 Search pool contacts and enrolled
only 4,650 members against 17,368 in arm 2. Arms 4 and 3 enrolled 18,165
and 18,176. Their completed Search pool CPU fell by 14.86 s. Application
CPU rose by 14.91 s and both writer pools still had to deliver every
physical original. Across all five arms A missed 433 starts, failed
23,161 journeys and delivered 19,499/19,499 originals to both indexes
by 15 s. Only 14 of 19 acknowledged public probes found both results
and ten further probes were rejected. The activation test passed on B
at 45 s per arm, where all four post-opening offers already met the
full gate. Its opening failed 187 journeys. The changing catalogues,
instrumentation and host prices preclude attributing the entire rate
difference to grouping.

Run [paid_disclosure.py](models/paid_disclosure.py) with
`fundedCutA=RETURNED_DIRECTORY fundedCutB=RETURNED_DIRECTORY`. Reconcile
the five assignments, grants and actual group histogram before pricing.
Use [mixed_floors.py](models/mixed_floors.py) for acceptance. One B
rollback bin reported more running plus runnable time than elapsed.
Exclude creator scheduling estimates from this comparison. Retain the
complete CPU bill and all lost contacts.

## Can a reader prove that a released answer still applies?

Retain the ordinary [closure](../../../services/kernel/src/search/public-book-session.ts).
The question is whether to spend capacity on a new way to renew a shared
answer. The price includes withdrawal and proof of negative predicates.
Count both how many readers each proof serves and what the proof costs.
See [which changes invalidate an answer](engineering-precedents.md#which-changes-invalidate-a-shared-answer).

In the four sustained 45 s `cohortCostA` offers, the
[completed Search statement](models/cohort_service.py) closed 3,262,
3,305, 3,345 and 3,247 groups for 13,616, 13,630, 13,620 and 13,614
ranked page requests. The corresponding Search pools lost 4, 1, 2 and 1
contacts across all statements. The four completed populations cost
0.565–0.602 PG cores through drain. In the opening offer 2,484 groups
were formed and 2,479 closures completed. Counting starts as completions
would be incorrect. The roster forms before Global admission and
preparation, while a completed statement can still decline disclosure.

Use **half the PG cost per served population** as the investment threshold
for this design. That is about 0.3 core on A, with no direct reduction
in time holding a creation permit. At the same number of page requests,
let `r` be the ratio of new to old completed groups per member. To halve
the bill a new check plus its misses and setup can cost at most
`old / (2 × r)` per group. Fewer overlapping visits can shrink a group.
At B4's and C2's group sizes relative to A4, the necessary savings rise
to 56.7% and 59.1% per statement. These are sensitivities to aggregation,
not estimates of a faster reader's group size.

### Which evidence takes the time?

Start from `0d97b672f1bb0`. On the mounted
[two-Book HTTP case](../../../services/kernel/test/search/book-word-filter-http.test.ts)
retain the real First and signed Next closing statements. After their
ordinary comparison, replay both with their original parameters on the
same repeatable read-only snapshot. Warm each variant, then measure it in
four blocks, reversing the order for the two inner blocks. Compare the
original stock, freshness, parent, stamp, scope and keyword results on
both pages in each block. Keep the temporary changes inside the fixture,
roll back and end the comparison. This tests neither cross-snapshot
authority nor the remaining HTTP cases. Never send these substitutions
to a real visitor.

The first screen binds outputs already proved on that snapshot. The
source replacement includes the Semantic inputs, figures and keyword.
The published replacement also binds parent eligibility and scope.
Stock alone replaces only custody and current membership. The rank
variant additionally binds Review and skips Realm on the published
replacement. The minimum leaves Global with those other outputs fixed.
The [ledger](models/renewal.csv) charges elapsed time and whole PostgreSQL
CPU, including any background work. Each cell here pools four blocks
of 20 statements.

| Host | Ordinary PG ms | Free source | Free source, parent and scope | Free stock alone |
| --- | ---: | ---: | ---: | ---: |
| A | 7.392 | 3.785 | 2.212 | 7.192 |
| C | 4.130 | 1.536 | 0.846 | 2.594 |

On A the entire source saving is 48.8%. To also replace the parent
and scope, **all** their evidence and the source evidence together
would need to fit 1.484 ms at unchanged group size. Do not add separate
substitutions together. They include overlapping work and the order
affected even the independent CPU prices.

### A proof without new writes

In a separate C comparison, restrict the roster to direct originals
at revision one. On the same snapshot as a successful ordinary close,
bind the full title clocks, active release and lineage. Verify the
directory and native registration, original basis, account state,
active homes and Link checkpoint. Re-read the complete bounded active
selections, Global outgoing members and rating figures, with negative
checks for membership, associated account and rejected alternatives.
Compare digests of ordered PostgreSQL binary records. A changed title
clock can cause an ordinary recheck even when the extra Subject was
unrelated. This test gives initial capture and rechecks away.

For a second comparison, replace fixed parent metadata with thirteen
positive version probes, including the verified repair tip. Retain
the live activation, source stamp, pending changes, coverage of each
home, publication fence, scope, custody and fresh membership. Price
this only on the original snapshot. A tuple ID, a single current
transaction bound or silence from a listener is insufficient evidence
on a later request.

| C, four blocks of 60 statements | PG ms per check | Reduction |
| --- | ---: | ---: |
| Ordinary | 2.680 | — |
| Source proof and ordinary parent | 1.561 | 41.8% |
| Source proof and positive parent probes | 1.567 | 41.5% |
| Source proof, all fixed parent metadata free | 1.509 | 43.7% |
| Source proof, even changing parent evidence and scope free | 1.087 | 59.5% |
| Changing parent evidence with source and fixed metadata free | 1.034 | 61.4% |

The two real costs overlap too little. Even waiving the entire fixed
parent binding leaves live privacy, current eligibility and the source
proof above the budget. Replacing a large join with positive lookups
did not remove those decisions. Stop here. A future design has to
change how both source and withdrawal evidence are maintained, pay for
every mutation, and prove its value across several reader paths.

Run `python3 -B models/renewal.py` from this directory. To rebuild use
`proofPriceC=LOG proofPriceA=LOG witnessC=LOG` with the three returned
comparison logs. The mixed charges use the same input directories as
[the creation budget](knowledge-change.md#how-much-work-must-a-replacement-remove).

## Size of the opportunity on A

The [statement prices](models/revision_basis.csv) cover paidHandoffA2 through
publisher drain. PostgreSQL evicted statements during the 1,000/s arm. Only
independent CPU totals are shown for it. At 600/s, 22,413 Detail point calls
took 13.22 s and 7,657 warm rank calls took 50.20 s including planning. Charging
each millisecond as one busy core would account for 12.75% of 497.28 CPU seconds.
These statements include mandatory work and can wait, so the fraction describes
a sensitivity.

Two [mapping queries](../../../services/kernel/src/semantic/identity-epoch-page-mappings.sql)
ran 8,232 times each in the same arm. Their nested signatures totaled 6.63 s
of planning and 0.78 s of execution. At the mean 0.90 ms per pair they could
explain 13.7% of warm rank time. The nested population includes other readers.
Never add this charge to the enclosing statement.

The [activation reader](../../../services/kernel/src/search/public-book-session.ts)
also ran the standalone Semantic input and rating statement 116 times, averaging
1.66 ms execution. Its standalone plans do not belong to the warm reader.
Transferring that execution price and the nested pair price, then removing
the entire Detail point too, would save `13.22 + 7,657 × 0.00256 = 32.82`
seconds, about 6.6% of the total CPU budget. The corresponding 360/s
component prices were 1.22 and 0.70 ms.

## What the existing producer clocks miss

[Title revisions](../../../services/kernel/db/semantic/schema.sql) cover
Subject edits, Facts, term heads, statement disclosure, identity mappings
and control homes. A late first outbound Link or a new active Search selection
can change the answer while that revision stays fixed. A rejected alternative
on an empty slot is another independent input. A transaction can reserve a
sequence value and commit after the read. A sampled sequence cannot prove
the absence of that change.

The [List guard](../../../services/kernel/src/semantic/list-identity-confirmation.sql)
also checks the directory and its native registration. Reclamation can remove
retired entries without changing a live title revision. Account and editorial
authority, ratings, current ownership, Links coverage, release and restore
lineage remain independent. Account withdrawal must take effect even when no
new Book has entered the window.

## Isolated comparison on C

In the [mounted word-filter case](../../../services/kernel/test/search/book-word-filter-http.test.ts)
at `1db65d094d3ce`, install a temporary generation and revision per home
in the disposable database after the first publication. Seed all 4,096 keys.
Cover inserts, updates and deletes on `outbound_link`, `search_selected`,
`acceptance_current`, `merge_member` and `account_agent_subject`, including both
homes on moves and all homes on truncate. Skip an increment only when the
same transaction wrote the title or trial row, matching the full transaction
ID and tuple writer. Incoming edges never advance the popular target's row.
Only the test's comparison queries read these stamps as evidence. The worker
and all real HTTP visits keep the stock authority.

A full activation would have to seal both revisions on the original snapshot.
A later sample could bind an old payload to a newer revision. Price only
visible unmerged direct originals at security zero, with each latest revision
and every active selection at revision one. This bounds editorial provenance
to one write per original.

On the same repeatable-read snapshot as a successful stock check, replay the
two captured `search_public_book_session_v3` statements for First and signed
Next with their actual parameters. Replace the repeated
[Semantic inputs](../../../services/kernel/src/semantic/search-public-book-inputs.ts)
and keyword mapping with checks of active home epoch, visible Subject, both
revisions, exact directory and registration XID, original write, account state
and the Book's anchored Links checkpoint. Bind the keyword to the same route,
home and previously proven direct terminal. Preserve the outer Realm, Review,
parent, physical rank, privacy, lineage, rating, Global and release checks.
For Detail, compare the ordinary points for those two Books and their common
Concept against the same points with the extra revision replacing Link content
and absence scans. Keep each active home, visible original, current position,
checkpoint, release, lineage, title and clock. Require repeatable evidence
on both paths excluding clock readings.

Warm each version six times. Alternate adjacent stock and reduced blocks in
both orders twice. Each block contains three First/Next pairs or twelve
three-point Detail statements. All four prepared statements promoted under
the stock auto policy. Time client dispatch, decode and comparison. Separately
run four pairs of PostgreSQL `EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON)` per
shape with generic plans forced only in that diagnostic transaction.

| Mean ms per statement | Stock client | Trial client | Stock native execution | Trial native execution |
| --- | ---: | ---: | ---: | ---: |
| First or Next | 2.9031 | 2.1615 | 2.992 | 2.013 |
| Three Detail points | 0.3005 | 0.2370 | 0.247 | 0.148 |

These are independent timed samples. The native column excludes EXPLAIN
planning time. Client means include all blocks, including a slower trial rank block at 3.631 ms
against 2.926 ms. The C test passed in 147.34 s with 1,500 assertions. No
other check in this dispatch overlapped the measurement. Host isolation was
unverified. The comparison excludes listener queues, visitor authorization
and response transmission. Real visits retained all three.

Transferring the absolute execution delta to A gives
`7,657 × 0.979 + 22,413 × 0.099 = 9,715` ms. Applying the fractions instead
to 47.10 and 13.09 s of execution gives 20.67 s. At one busy core per unit
of elapsed time these are 1.95% and 4.16% of the mixed CPU bill. Neither
projects capacity or bounds queue relief under concurrent writes.

### Writer cost and invalidation

Measure 12 rollback updates per operation after four warmups with PostgreSQL
`EXPLAIN (ANALYZE, WAL, FORMAT JSON)`. Reassign the original values of two
selected rows after a title increment in the transaction. Separately update
one outbound Link without a title increment. Trigger time averaged 17.1 µs
per selected row and 38.2 µs per Link. Whole-statement means before and after
the trigger were 0.068 and 0.098 ms for selection, 0.729 and 0.188 ms for
Links. The latter reversal rules out inferring marginal write time by
subtracting the two runs. One trigger per observed insertion or outbound
dispatch on A would add about 0.31 s for 8,585 and 4,361 calls. Dispatches
can touch multiple rows or none. This excludes contention, commit, retries
and the other three stores.

Flipping Link presence and active selection independently changed both
readers' trial stamps while the title stayed unchanged. Each rollback restored
its stamp. One real signed creation through replay wrote one outward Link
and incremented only its holder's supplemental row. The distinct keyword
home stayed unchanged. The case cannot establish coverage of ownership
transfer, reset, restoration, truncation or concurrent mutation.

For a sensitivity, let unrelated births arrive as a Poisson process at
combined rate `r` on the selected homes. Every birth advances the title
immediately and its Link arrives after delay `d`. Over a window of length
`T`, an extra rejection of an otherwise unchanged window needs zero new
births inside it and at least one prior birth whose Link arrives inside.
Independent intervals give `exp(−rT) × (1 − exp(−r × min(d,T)))`.
At 100 births/s uniformly spread across 4,096 homes, three distinct homes,
five seconds and an assumed 500 ms lag give 2.49%. Skew, variable delay
and recapture change this illustration. No mixed miss rate was measured.

## Reproduce the A price bound

From this directory, supply the sealed mixed directory with statement prices.

```sh
python3 -B -m doctest models/revision_basis.py
python3 -B models/revision_basis.py paidHandoffA2=DATA
```

The [reducer](models/revision_basis.py) uses ordered relation names and
top-level classification. It rejects ambiguous signatures. A change in
statement reset or eviction counters prevents pricing that arm. CPU samples
and query counters have different endpoints around recovery. Neither provides
per-request CPU attribution.
