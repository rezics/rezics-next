# Deriving a feasible serving design

[Capacity evidence](capacity.md) · [Acceptance and workload](../../goals/performance.md#acceptance)

A current-cost model can rule out a build. An inverse model instead asks how much work a correct
design may do. It does not establish that a proposed implementation can reach those service demands.

## Feasible region

At 750 Detail, 150 Search and 100 durable Creates per second, let each route have measured mean
CPU demand (c_r) and occupied admission time (a_r), both in milliseconds per operation. At steady
load, charge foreground faults, background work and other traffic to their own residual budgets.
The host controls imply the following necessary conditions:

- `750*c_D + 150*c_S + 100*c_C + background_cpu_ms_per_s < 12000`.
- `750*a_D + 150*a_S + 100*a_C + other_permit_ms_per_s < 32000`.
- Apply the same demand inequality independently to PostgreSQL connection time, contended lock or
  home ownership, durable storage and physical index submission. In aggregate, every busy home
  still needs its own stable queue; an average cannot hide one overloaded key.
- At 100 ordinary Book births/s, the two required publication lanes need combined mean grant
  demand below 90 ms/birth if nine grants were available exclusively to them. Surplus grants do
  not prove convergence: measure complete distinct settlements, oldest pending age and exact-ID
  search visibility, with ordinary workers active. Use route-specific latency and error criteria;
  mean resource feasibility says nothing about p95 during a burst.

An example **design allocation, not a benchmark or revised SLO**: CPU budgets of 4/18/20 ms for
Detail/Search/Create consume 7.70 cores and leave 4.30 for everything else. Permit holds of
12/45/50 ms consume 20.75 of 32. A combined 60 ms grant cost per Book consumes six of nine grants.
This point is inside these three resource inequalities; whether remaining resource, latency and
freshness constraints hold has to be measured. In particular 60 ms is occupied grant time, not
a requirement or promise of visibility in 60 ms.

## Serving design

1. **Detail:** read exact public presentation from a revision-addressed projection of current
   facts, then prove current authority for that revision before returning. Work should follow
   the result and its real dependencies, not retained edit history. Missing, changed or denied
   evidence may not turn into an authorized stale response.
2. **Search:** run the admitted ranked query, batch materialization and current authority for the
   affected candidates, and finish with the authoritative whole-query observation. Validating
   only returned IDs cannot certify revoked/changed results, relevant absences, order or cursor.
   Budget examined candidates and repair, not just visible results.
3. **Create and publication:** keep the canonical write, receipt and durable outbox atomic. Move
   derived work off the request only where owner semantics permit. Persist bounded obligations for
   affected homes, batch ready work without introducing dwell, and do not hold a producer's
   database connection or admission grant while waiting for external visibility. A separate bounded
   stage must verify per-item completion and publication before acknowledging that obligation.
   Retain retries, ordering, revocation and catch-up; no “success” for an unverified effect.

First prove the same full bodies, ordered results and cursor, current grants and revocation, durable
replay, and visible convergence at the owner boundary. Measure each candidate's CPU and resource
hold on matched inputs, including one hot home and one rare or sparse path. Reject savings that
move cost or backlog to the worker without shrinking the combined bill. Only then combine
independently qualified changes in the unchanged mixed workload with ordinary indexing.

## Single-host sensitivity at 3,000 useful requests/s

At the same 75/15/10 mix, 3,000 useful requests/s means 2,250 Detail reads, 450 exact searches,
and 300 distinct durable Creates per second. The necessary host budget is
`2250*c_D + 450*c_S + 300*c_C + background_cpu_ms_per_s < 12000`. That gives 4 CPU-ms per
useful request at saturation, or 3.2 CPU-ms with 20% CPU headroom. Publication, retries and
recovery consume this budget as well. The low ends of the earlier illustrative operating
regions consume 20.25 CPU cores and 50.70 foreground permits in design A, or 15.075 CPU cores
and 41.25 permits in design B, at 3,000/s before common work. Both exceed the available 12
cores and 32 permits at those assumed costs. The two ordinary publication lanes would have
at most 30 combined grant-ms per committed Book at 300/s with exclusive use of nine grants.
[Earlier operating regions](serving-design-derivation.md#a-conditional-operating-region)

On the same 12 cores, the low end of design B gives a useful sensitivity around 2,000/s.
Using the earlier common reserves of 1.3 cores and two foreground permits, the foreground
CPU and permit ceilings are approximately 2,129/s and 2,182/s. At 2,000/s that model uses
11.35 cores and 29.50 permits. With 3.1 of the nine relay grants reserved, the 200 ordinary
Creates per second would need under 29.50 combined grant-ms per Book. At the earlier low
estimate of 36 grant-ms per Book, the corresponding mixed rate is about 1,639/s. These
are conditional capacity screens. The ordinary publisher must sustain complete distinct
settlements and a bounded oldest pending age on the same input as the foreground reader.

The first architectural comparison should price a complete ordinary Book result card read
against a typed, page-sized read of the maintained Semantic selections. Start with the
existing selected statements and relation locators. Covered common requests should consume
one ready versioned payload path, with current Access, selection and publication
dependencies verified at the retained page's native disclosure boundary. Keep the independent
opening authorization. The close has to bind the published version, active release and head,
selected and related Subject identity, provenance and consent, source fences, and the current
Rating observation. Keep a whole-prefix rank proof to detect new higher-ranked matches.
A missing or changed proof uses the existing exact recovery path.
[Native selected-statement reader](../../../services/kernel/src/semantic/public-filter-projection-page.sql) ·
[Current Book card reader](../../../services/kernel/src/semantic/list-presentation.ts) ·
[Retained ranked-page control](../../../services/kernel/src/search/public-filter-consumer.ts)

The bounded anonymous Book page now closes local card owners and Rating on the successful
ranked FINAL snapshot. This removes the separate card transaction and Rating pool checkout
while keeping the opening reads and every owner comparison. Retain the separate path for
imported selections, larger owner sets and other actors. A moved rank attempt prepares
a fresh Access decision and security revision floor before trying the replacement cut.
Keep the full selection and provenance checks. Account erasure can suppress an existing
adoption and scrub its provenance without advancing the selection head. A matching head
alone cannot authorize publication.
[Card owner close](../../../services/kernel/src/semantic/list-presentation.ts) ·
[Account erasure](../../../services/kernel/src/semantic/account-erasure.ts)

Test an authored Book with current author and word count, and a two-window query with a tie
at the cursor. Compare exact returned cards, match evidence, order, continuation and current
authority. Include an unrelated write, a matching predecessor, author withdrawal, a release
activation returning to the original digest, and a Rating change with the same visible
number. The first comparison must eliminate a complete foreground owner transaction on
covered requests and record the price of validation, uncovered requests and publication.
The earlier two-factor card prototype could replace only 200 of 8,874 SQL submissions on
its covered signed singletons. Another payload-only substitution has to show additional
work removed before it justifies a writer or cache. Price the ready-view/PIT opening
separately: two of seven historical warm first pages already exceeded 200 ms when the
ranked query returned. Removing 100 ms from every complete response in that fixture puts
only three of seven under 200 ms at HTTP, before browser work. Current percentiles and a
release forecast require a new matched comparison.
[Card prototype evidence](single-a-work-bounds.md#search-response-cost-and-the-industry-comparison) ·
[Compound HTTP stage evidence](serving-design-derivation.md#route-measurement)

The historical card compiler replay reached a changed property classification on the current
source. Archived original 23 expects `schema:genre` in the scalar basis. The current
Definitions rule assigns it to target-slotted relation evidence. Build the next card
comparison from new owner outputs under the active release and treat the original replay
only as old-version evidence.
[Current property classification](../../../services/kernel/src/semantic/core/item-projection.ts)

An embedded reader and durable store would also need to reproduce the deployed scoring
snapshot, the publication/replay contract and the current Authority decision. Preserve the
current physical scorer in the first comparison so any saved work can be attributed to the
reader and publisher design. The existing two-term Book control shows that an ineligible
document can reverse Book order while sampled aggregate refresh observations stay equal.
Any exact continuation depends on the actual scoring reader alongside its order boundary.
[Physical reader evidence](serving-design-derivation.md) ·
[Rank-change control](../../../.temp/book-birth-guarded-settlement/reader-counterexample.test.ts)

## Ordinary Book qualification order

The first product milestone is a clickable, correctly ranked page for title, tag and word count,
followed by exact continuation and readable Detail. Measure at least 95% of all submitted actions
reaching that first page within 200 ms in a near-region desktop browser with ordinary workers active.
Record refusals and restarts on the original action. Time durable Create, Create-to-searchable,
and recovery of the surviving page after withdrawal separately. Keep the existing new-Subject
15-second scenario, healthy edit freshness and immediate current disclosure requirements.
[Search freshness contract](../../goals/search.capabilities.md#freshness-and-recovery)

1. **Prepare the ordinary Book card before the request.** Use the writer's selected values under
   the current Definitions release, including target-slotted relations. Bind the exact Book and
   representative Edition selected for the requested languages, with explicit evidence for absent
   cover and relation inputs. Consume the card after a batched live check of its selected version,
   current Access, related subject and cover visibility, provenance, consent, and Rating. A missing
   or changed proof uses the live reader on the retained request. Complex Discovery keeps its
   exact general path. Load independent facet options outside the ranked page wait.

   Compare complete cards with direct and representative Edition covers, the actual consumed
   cursor boundary, a newly matching predecessor, author withdrawal, and a Rating state change
   with an unchanged displayed number. The candidate must remove a complete foreground owner
   transaction on covered pages. Charge preparation and repair to publication and count original
   actions that take the fallback. [Card and scoring constraints](#single-host-sensitivity-at-3000-useful-requestss)

2. **Amortize ranked admission.** Use the publisher's named view of the existing mixed corpus and
   share its immutable inputs. Group compatible visitors already waiting before a fresh native
   transaction. Keep each visitor's rank predicate, cursor, paid execution and current disclosure
   independently bound. A pending Book that matches one visitor and is disjoint from another must
   produce different admission decisions. A shared physical scorer requires proof of the actual
   admitted reader. Use one ranked OpenSearch query in the common case and bounded refill where
   needed. Price both sides of QUERY and the complete permit hold.

   Compare a disjoint birth, an eligible predecessor, and withdrawal while a cursor is open.
   A fresh request must return the surviving page after the affected work settles. Use two valid
   filter forms to distinguish recovery by the changed home from a catalogue-wide rebuild.
   The historical first page spent 426.22 ms before its ranked query returned and 255.29 ms
   afterward through FINAL. At 150 offered Search/s, 1,240 originals were refused before ranking.
   Another control had removed the withdrawn Book from the physical index while shared repair
   remained incomplete at 30 seconds.
   [Request stages](serving-design-derivation.md#route-measurement) ·
   [Withdrawal evidence](serving-design-derivation.md#common-family-publication) ·
   [Admission receipt](single-a-work-bounds.md#which-work-was-present-at-150-offered-searchess)

3. **Bound ordinary publication.** Acknowledge Create after committing canonical state, the
   original receipt and the outbox. Batch already-ready publication across compatible homes.
   Cap external refresh and readback separately from active worker grants. Advance each lane's
   checkpoint from the verified version and settlement of its own items. Track applied versions,
   age from Create to searchable, active grant residence, and oldest pending age under continuous
   ordinary writes. The historical 764 grant-ms/Book demand exceeded even the exclusive
   90 grant-ms/Book budget at the earlier target Create rate.
   [Publisher cost and controls](indexing-and-relays.md#ordinary-publication-the-resource-budget-cannot-meet-the-target-at-observed-cost)

### Cold Book publication after physical activation

At Performance `21b5427c6b5ca`, a private test seeded six Books through the signed
Kernel handler and ran the default worker and HTTP server. At 120.13 s after the
server began waiting for publication, the active physical copy held all six Books.
All five owner populations were certified and the six Book home checkpoints matched
their source heads. The title, tag and word-count request still returned
`index_not_ready` from `population-bootstrap`, and the named Book view had not
published. The two concurrent mixed repair executions still had partial receiver
acknowledgement prefixes during the wait, at 957 and 732 of 4,096 homes in one
native observation. The Subject publication had acknowledged all 4,096. This
control establishes the cold refusal and separates receiver readiness from physical
indexing.
[Functional receipt](../../../.temp/book-http-focused/lean-in-process-1.log)

The extended private replay at `b6cd4f906dd73` reached the named view after
140.88 s. At 60.14 s the Book capture had enrolled all 4,096 homes. At 105.27 s
it held 165 verified repair steps and had acknowledged zero homes. Its prefix
reached 1,564 at 120.34 s and 3,404 at 135.37 s. The ordinary HTTP checks passed
exact first-page order, match evidence, cursor continuation and opening both Book
details. The first two successful anonymous first pages took 715 and 435 ms at
HTTP. The intervals from ranked QUERY to the completed FINAL observation were
364 and 267 ms, including work between the two observations. These samples
price two foreground actions on the private fixture. Installed throughput and
browser latency still need evidence. [Extended functional receipt](../../../.temp/book-http-focused/lean-current-1.log)

The configured replay at the same source reached the named view after 129.63 s.
Its anonymous first pages took 831 and 438 ms, and its retained continuation took
458 ms. The complete private check passed with 152 assertions. The new Book was
durably acknowledged and appeared in the exact ranked page 1.29 s after the
acknowledgement. A repeated HTTP Create returned the original body, location and
ETag. After a withdrawal, the Book detail returned 404 and a fresh search returned
the exact surviving page 1.53 s after search recovery observation began. Both
transitions returned one temporary 503 and recovered on the next search attempt.
These are single outcomes on one private catalogue. [Configured functional receipt](../../../.temp/book-http-focused/lean-configured-1.log)

The QUERY-to-FINAL interval across the four first-page samples was 251–364 ms.
A separate private run traced two consecutive equal first-page requests.
Their stable native FINAL SQL took 159.8 and 158.9 ms. In the second interval,
the route submitted 242 PostgreSQL statements across 50 pool checkouts. The
small card opening read took under 1 ms. [Request trace](../../../.temp/book-http-focused/lean-foreground-ledger.log)

PostgreSQL 19 planned the full stable FINAL statement in 89–124 ms on a
missing-observation control with the production schema and JIT unavailable.
Removing the unused settled-withdrawal SQL from the clean statement reduced
custom planning in that control to 8.5–8.8 ms. A reused generic plan for the
full statement planned in 0.22 ms after its 85 ms first plan. This control
isolates planning. Current attachment, pending and epoch checks, page and
cursor custody, and the ranked seal still run on the closing snapshot.
[Planning control](../../../.temp/book-http-focused/foreground-final-plan-summary.txt)

The configured candidate used the smaller statement on both the first page
and cursor continuation. The same two first-page requests spent 49.6 and
38.0 ms in FINAL, with HTTP times of 643 and 394 ms versus 870 and 493 ms
on the traced control. The continuation's FINAL took 22.3 ms. That
continuation still spent 124.3 ms on its earlier START and 479 ms at HTTP,
versus 459 ms on the control. Withdrawal used the full scoped FINAL and
returned the exact survivors after two temporary refusals. Create,
replay, detail, match evidence and ranked pagination passed in the same
functional test. These are individual timings with instrumentation.
[Candidate receipt](../../../.temp/book-http-focused/lean-foreground-clean-final-1.log)

The resumed Book page already joins the original Source cut before its
native START. START uses a smaller statement when that join found an
attached PIT without a withdrawal operand. The native statement binds the
same bootstrap and checks the current publication, receiver, lease and
privacy state before allowing candidate dispatch. Two focused runs spent
13.7 and 13.9 ms in that START and returned the exact continuation in 413
and 246 ms at HTTP. The earlier control spent 124.3 ms in START and returned
the continuation in 479 ms. A fresh alternate filter returned a temporary
503 in the first run and succeeded in the second. In the second run, a
new cursor after withdrawal returned the exact surviving continuation
through the full proof. The old cursor returned a readiness refusal
without hits or a replacement token. These are individual private
functional samples. [Resume comparison](../../../.temp/book-http-focused/book-resume-comparison.txt) ·
[Cursor and withdrawal receipt](../../../.temp/book-http-focused/lean-foreground-clean-resume-recovery-1.log)

On a populated withdrawal observation in the native fixture, the full inlined
START spent 80–102 ms in planning and execution together. FINAL took 84–90 ms.
Removing the unrelated mixed branch left most of the planning cost. Moving the
retained withdrawal proof to a plain reusable SQL function still cost 76 ms on
its first START. Giving that function a fixed join order for the bounded parent
and receipt lookups lowered the total to 5–7 ms at START, including first use,
and about 10 ms at the subsequent FINAL. Each alternative returned the same
admitted row on the same snapshot. The Semantic function runs at each role's current observation
and shares the exact live check with first-page capture.
[Native plan receipt](../../../.temp/book-ordinary-settlement/withdrawal-plan-boundaries-fixed.log) ·
[Withdrawal proof](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261204080000_plan_discovery_book_withdrawal.sql)

In the ordinary HTTP recheck, the fresh continuation after Hide used 27.1 ms
across START and FINAL, down from 231.5 ms in the previous fixture. It returned
the expected surviving Books in 205 ms at HTTP versus 403 ms. The old cursor
returned a readiness refusal without hits or a token, and Detail returned 404.
The first recovery page still spent 410–421 ms in withdrawal capture. The cold
named view took 139.4 s, and Create became searchable 1.09 s after its durable
acknowledgement. The two normal first-page samples took 652 and 362 ms. These are
individual private observations with ordinary workers. The installed rate and
first usable browser page still need measurement.
[HTTP receipt](../../../.temp/book-http-focused/native-book-withdrawal-ordinary.log) ·
[Trace comparison](../../../.temp/book-http-focused/native-book-withdrawal-ordinary-comparison.txt)

A normal ranked window can contain a covered Book that definitely lacks the
requested tag. Requiring every keyword probe to be positive sent the entire
window through repeated home reads and Definitions observations. The shared
opening now supplies ordered positive and negative outcomes when the native
reads prove every probe. A negative requires an active owner, an absent
selected key, and a singleton target identity. A retained probe cursor
that needs advancing or resetting uses the ordinary write and recheck.
The current closing snapshot still checks the original evidence. In the
native three-home fixture, the grouped read preserved two positives and an
absence, and refused the retained absence when the missing tag was adopted.
[Mixed native fixture](../../../.temp/book-ordinary-settlement/book-keyword-mixed-progress.log)

The same ordinary six-Book HTTP fixture passed all 217 assertions. Its two
initial pages took 558 and 305 ms, versus 652 and 362 ms in the previous run.
On the second request for the first page, the interval from engine response through the
final privacy query took 123 ms versus 170 ms. SQL submissions decreased
from 253 to 107 and checkouts from 52 to 20 in that interval. Create replay,
current Detail, ranked continuation and refusal of the withdrawn cursor all
passed. Cold named-view readiness still took 123.8 s. These individual
observations leave installed mixed-load throughput and browser latency open.
[Default-server fixture](../../../.temp/book-http-focused/book-keyword-mixed-ordinary.log) ·
[Matched route traces](../../../.temp/book-http-focused/book-keyword-mixed-comparison.txt)

The ranked attachment on an active copy first looks up the original parent
named by the published Book view. The native proof qualifies the child
capture and checks the current allocation, release head, registration,
effective homes and pending privacy keys before admitting that parent. If
the named proof cannot admit the active request, mixed coverage still
resolves it. The Source budgets for both attempts. Ready and retiring copies
still require the named view.

In the PostgreSQL control with 512 unrelated guest registrations on the
same active target, the two repeated attachment and rank grants took
36.6 and 36.9 ms with generic enumeration, and 10.1 and 10.2 ms after the
keyed Book lookup. Both paths retained the exact physical observation and
initial reference. The ordinary six-Book HTTP fixture passed all 214
assertions, including ranked continuation, current Detail, Create/replay
and withdrawal. Its clean attachment median was 29.9 ms versus 23.0 ms in
the previous small fixture. The native comparison establishes the cost of
unrelated registrations. The HTTP sample leaves ordinary first-page
latency and installed throughput unqualified. A separate planner-only
candidate did not reproduce its small native reuse savings in that HTTP
fixture and was dropped.
[Active attachment control](../../../.temp/book-ordinary-settlement/ranked-named-product-native.log) ·
[Ordinary HTTP trace](../../../.temp/book-http-focused/ranked-named-product-comparison.txt) ·
[Attachment migration](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261204104000_prefer_named_book_attachment_parent.sql)

The clean handoff and resumed population roles already name the retained
parent bootstrap. Mixed coverage now reads that bootstrap by primary key
before deriving its consumer. The exact scope lookup checks the active
registration and receiver. Preparation without an original bootstrap can
still discover a compatible parent. A ready or retiring copy must qualify
its named view. The native checks reject a missing original or a receiver
that falls behind. They exercise a moved view on both active and ready
copies to preserve the different custody rules.

With 512 unrelated guest registrations, the actual clean handoff cost
about 30 ms in stock planning and execution, and 7–9 ms after the keyed
change. The compared statements moved the same claim and the ordinary
START qualified its proof. An independent control that removed repeated
checks from the attachment showed no consistent saving. The retained
change avoids selecting unrelated registrations for a pinned request.

The six-Book HTTP fixture passed 217 assertions covering the exact first
page, continuation, Detail, durable Create and replay, publication and
withdrawal. Its median clean handoff was 14.1 ms versus 12.5 ms on the
preceding source. This small fixture leaves end-to-end latency and
installed capacity open. Cold readiness took 147.7 s in this run.
[Pinned parent comparison](../../../.temp/book-ordinary-settlement/book-pinned-product-native.log) ·
[Ordinary HTTP trace](../../../.temp/book-http-focused/book-pinned-product-comparison.txt) ·
[Pinned coverage migration](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261204105000_resolve_pinned_mixed_coverage_parent.sql)

An eligible first-page request now shares the ready view's published registration.
Its own bootstrap binds the complete visitor capture and owns an independent PIT claim.
Engine dispatch, rank movement and FINAL check the original capture against the live
named parent. A request outside clean named coverage uses the existing exact path.
In three local samples against the same published view, bounding the joins reduced
the new attachment's elapsed time from 20.5–48.4 ms to 2.4–3.3 ms. The ordinary HTTP
fixture passed 235 assertions, including continuation, Create replay, publication
and withdrawal recovery. The full fixture crossed the live change to planner settings.

In four warm first-page observations from that fixture, engine reply to FINAL took
89–117 ms and submitted 103–104 SQL commands per page. The ranked engine round trip,
first-window completion, rank seal, FINAL privacy role and terminal commit were
serial and alone consumed **38.2–52.8 ms**. This is a lower bound on residence in
these observations and already consumes the modeled 30–36 ms for a complete Search.

Compare on two boundaries. At Semantic's existing identity and Access snapshot,
prepare one page of versioned result-card inputs and exact keyword witnesses.
Keep live currentness for the selected facts, related identity, account and source
disclosure, and Rating. A keyword target can be hidden or merged on another home
without changing the Book revision. A keyword absence must cover all requested
alternatives and any retained probe progress. Charge the maintenance for any work
moved to publication. At the Search boundary compare one terminal native transition
for a stable completed window with the current window completion and FINAL chain.
The public query contract already returns a retained execution. A private provisional
Book window can defer completion until selection determines the exact consumed prefix.
Preserve the pre-dispatch durable charge and settle a known complete result through the
existing path when it needs a refill or the provisional page is abandoned. Keep the
failed-dispatch custody for an unknown engine reply. Exercise lost acknowledgement
and refill alongside success. The ready page still needs the live allocation, current
Access and exact prefix-rank proof, including entrants outside the returned cards.
[Planner comparison](../../../.temp/book-shared-route/attach-query-control.log) ·
[HTTP receipt](../../../.temp/book-http-focused/book-named-request-route-v2-1.log) ·
[Shared registration migration](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261204110500_bind_ranked_book_request_capture.sql)

A sparse first page retains the exact visitor capture when it advances to another
ranked window under the same publication. The private HTTP fixture used OpenSearch
to nominate three earlier Books with a wrong tag, a low word count or a missing
word count. Native current disclosure rejected all three. The refill submitted the
same visitor predicate and the original last raw sort key, produced the usual first
result, and its signed continuation returned the remaining matching Book. The
ordinary Create, publication and withdrawal checks passed in the same fixture.
[Sparse HTTP receipt](../../../.temp/book-http-focused/named-request-sparse-refill-1.log#L111)

Four ordinary HTTP pages compared the clean FINAL statement under several planner
settings on their exact sealed transactions. All settings returned the same admitted
rows. The second custom-plan call took 15.5–22.0 ms. The second generic-plan call
took 5.2–5.6 ms with existing join settings. A backend's first generic plan still
needed 14.9–17.1 ms in three fresh-plan samples. The clean linked FINAL now asks
PostgreSQL to reuse a generic plan for that transaction. The withdrawal and unlinked
roles retain their own planning and proof. The mounted route passed 238 assertions,
including the setting before FINAL, exact ranked continuation, Create replay,
publication and withdrawal recovery. Three warmed first-page samples spent 6.4–7.4 ms
in the FINAL SQL. First-use role timings still exceeded 20 ms on some connections.
[Paired SQL rows and timings](../../../.temp/book-http-focused/clean-final-role-paired-1.log#L98) ·
[Mounted HTTP receipt](../../../.temp/book-http-focused/clean-final-plan-route-1.log#L180)

On a disposable PostgreSQL replay, a first-window transition completed the same armed
child, sealed the exact prefix and retired its handed PIT claim in one page revision.
The split operations used two revisions. Both reached the same live Source FINAL on
the original observation. Rollback restored the exact charge and handed claim, and a
moved rank cut withheld completion. One control exhausted an empty window. The other
consumed one of two ranked originals, released the original request reference and
retained the observation for a cursor. Both used one outer transaction. Their timing
prices SQL. A separate check crossed real PostgreSQL transaction boundaries with
the cursor case. Rollback left the original reservation retryable. After commit and
a simulated lost reply, the finished original remained readable and neither completion
operation could claim it twice. The mounted provisional path still needs its own
request cancellation and process-loss checks.
[Exhausted terminal receipt](../../../.temp/book-ordinary-settlement/fused-ready-first-window.log) ·
[Cursor terminal receipt](../../../.temp/book-ordinary-settlement/fused-ready-first-window-cursor.log) ·
[Commit and reply receipt](../../../.temp/book-ordinary-settlement/fused-ready-first-window-commit-complete.log)

The mounted Book reader uses the combined transition for a stable page that fits
its first window under the ready named publication. It still commits the engine
dispatch reservation before ranking. The private selector hands either the final
prefix to the combined transaction or a fully retained first window to refill.
The closing transaction proves current Access, presentation, rank and Source
coverage. A known abandoned window drains under its exact original reservation.

The first mounted draft spent 30–41 ms in the combined statement. On the same
armed native input, join planning took 23–28 ms. Keyed lateral reads reduced that
to 2–3 ms with the same result and 3–4 ms of execution. The scoped control also
refuses moved rank and excessive consumption, and rollback restores the armed
reservation and its claim.
The bounded mounted route passed 282 assertions. After first use, successful
ordinary first pages spent 3.5–5.4 ms in the combined SQL. Sparse refill completed
its first window before dispatch. Abandoning a known result closed its original PIT.
After simulating a lost reply to a successful terminal commit, the request exposed
no cursor, closed the original observation, and an independent visit returned the
same exact first result. Create, replay, publication and withdrawal also passed.
The timings describe the terminal statement. The complete page still needs a
paired residence and mixed-throughput measurement.
[Same-window planning control](../../../.temp/book-ordinary-settlement/mounted-fused-terminal-plan.log) ·
[Bounded mounted HTTP receipt](../../../.temp/book-http-focused/mounted-bounded-fused-first-window-ack-1.log#L200)

Separate the three background phases when comparing readiness changes. Range
enrollment and independently verified replay both precede the first receiver
acknowledgement. The current receiver then reopens Search settlement for each
prefix, with at most 24 homes per reopen even if all other work were free.
Compare independently funded receiver ranges backed by one qualified Search
settlement against the current reopen per prefix. Require exact Source windows
and contiguous effects, with a closing comparison of the original writer,
physical allocation and shard checkpoint. Refuse a primary handoff with an
unchanged SQL receipt and exercise a lost commit reply. Preserve the per-home
receipt facts that mixed coverage consumes. Charge cumulative owner, engine
and database work through the first exact page, including any displaced replay.
[Mixed receiver acknowledgement](../../../services/kernel/src/semantic/public-filter-source-binding.ts) ·
[Search settlement custody](../../../services/kernel/src/search/public-filter-custody.ts)

### The Discovery refresh boundary

At Performance `972426f2668c`, the ordinary Discovery runner counts parked homes against
its total admitted width. With ten worker connections it admits nine homes, even when all nine have
returned their shared relay grants while waiting for transport. A successful new Book copy on
one serving shard can defer visibility. The runner settles it after the refresh and exact
version and document checks. This refresh coordinator freezes the admitted cohort at
dispatch and spaces starts at least 100 ms apart.
[Admission](../../../services/kernel/src/search/runner.ts) ·
[Parked homes](../../../services/kernel/src/events/relays.ts) ·
[Refresh coordinator](../../../services/kernel/src/search/discovery-book-visibility.ts) ·
[Ordinary settlement](../../../services/kernel/src/search/account-discovery.ts)

For sustained singleton homes on one active Discovery generation and one runner, that
configuration gives at most nine such Books per refresh, or 90/s before applying, verifying
and settling costs. In that cohort the 10% Create mix caps at 900/s even before considering
Subject publication or interactive latency. This source bound prices the deferred-visibility
path. Other paths and multiple Books covered by one home turn need their own batch
distribution. The dev pin `d7653966dfe2` does not have this deferred-visibility path.
The 1,639/s grant-based sensitivity above depends on a publisher whose total admitted
residence and batch sizes also fit.

A disposable PostgreSQL control used the ordinary width calculation, ten singleton homes
and the production refresh coordinator with a held OpenSearch reply. Nine homes parked,
no grants remained occupied and the tenth stayed pending until the first reply. All ten
checkpoints advanced after release. With a separate cap of ten and the same nine active
slots, all ten could wait before the first reply. Both arms issued two refreshes and
reached ten checkpoints. A separate active-width-one control showed that a second home
can settle while the first is parked with the same single active grant. These controls
check scheduling and checkpoint order. The installed path still needs elapsed freshness
and competing-work measurements.
[Scheduler control](../../../.temp/book-relay-parked-width/postgres.log)

The ordinary Discovery runner gives deferred Book visibility a separate wait budget
equal to one ordinary cohort. The home can transfer its admission to that budget only after
the original write attempt and closing physical check, when it holds no database session.
With ten worker connections, up to nine homes can wait outside the ordinary width of nine.
The same bounded wait covers the refresh and exact physical readback. Native settlement
reacquires ordinary admission, a shared grant, and writer custody. It verifies the current
physical allocation and single serving copy, then settles only complete homes whose original
write attempts and versions are still current. A generic transport resumption already holds
ordinary admission and can finish ahead of a visibility resumption that is waiting for one.
A full visibility budget uses ordinary parking. The original relay keeps its exact home through checkpoint, including
any remaining effects. Process loss still replays the original native outbox.
[Visibility handoff](../../../services/kernel/src/search/account-discovery.ts) ·
[Ordinary resumption](../../../services/kernel/src/events/relays.ts)

A matched PostgreSQL control with a scripted OpenSearch refresh kept ordinary width at nine.
When the first reply was held, the original arm admitted nine of eighteen homes and the
separate visibility arm admitted all eighteen. Both committed eighteen checkpoints.
The same refresh coordinator issued three barriers in the original arm and two in the
visibility arm. With nine ordinary and nine visibility admissions, a frozen cohort can
contain at most eighteen singleton homes. A 100 ms minimum between refresh starts bounds
that path at 180 such Books/s per runner and generation even with free application,
verification, and settlement. At a 10% Create share that is an optimistic ceiling of
1,800 mixed arrivals/s for this singleton workload. Larger batches per home, alternate
paths and a different worker topology require their own accounting. The check measures
realized membership under the held schedule. The installed
comparison still needs eligible-to-admitted delay, total admitted residence, cohort size,
each native settlement, oldest pending age, exact public visibility and the cost to
competing consumers. If that comparison reaches a different limit first, address the
constrained stage using the measured work.
[Matched visibility control](../../../.temp/book-visibility-admission/postgres.log)

The ranked reader checks the transitions recorded when Discovery retains a copy
intent and when that copy settles. Each write advances one of four
physical-generation authority rows, so independent homes assigned to the same row
serialize. Any wider partition needs to carry the same transition history, deletion
floors and receiver witness in its PIT cuts. Before increasing read fanout, separate
row wait from bulk, refresh and readback. Compare that wait with a bounded cohort of
compatible retained effects that shares native readback and settlement while checking
each original attempt and advancing only its own home checkpoint.
[Book rank transition](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/search/migrations/20261203073000_book_rank_pit_open_history.sql) ·
[Discovery publisher](../../../services/kernel/src/search/account-discovery.ts)

### Installed comparison

The first installed comparison pairs the archived ordinary path and the current branch on the same data,
actor mix and worker configuration. Split elapsed time between admission, PIT and ranking, owner and
card work, and the clickable result. Include both request forms and a continuation whose boundary has a
score tie. A faster isolated query or fewer SQL calls can guide the next change. Product progress requires
more original actions reaching the same complete result, and withdrawal recovery with the same safety.
