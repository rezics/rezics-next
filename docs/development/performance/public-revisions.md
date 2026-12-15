# What a shared disclosure revision can replace

Keep the existing [Detail](../../../services/kernel/src/semantic/book-detail-publication.ts)
and [rank](../../../services/kernel/src/search/README.md#public-book-rank-publication)
checks. Both already retain public bytes. Even a new native revision over five
more stores saved about a quarter of the measured repeated read time on C.
Transferring the native savings to a mixed arm on A would buy roughly 2–4%
of total CPU under favorable assumptions. It would also put a new write on
the Links path.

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
