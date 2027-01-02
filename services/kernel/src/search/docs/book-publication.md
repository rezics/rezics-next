# Publishing a Book rank

[Kernel Search](../README.md)

A fresh First must account for every possible entrant. A signed Next preserves its original order and still has to pass disclosure.

## Pending Book publications and fresh ranks

A first [Book copy intent](../discovery-copy-intent.ts) can prove the previous
image absent from the original birth lineage, intact inventory and receiving
state. Only a pending INSERT of a live Book with that explicit empty image,
a write attempt, positive position and zero copy revision can defer its rank
transition. Require a proposed word-count array and either a keyword array
or the explicit JSON `null` that keeps the entire keyword range open.
The repair revision and lane lock still apply at intent. At PIT opening,
retention and FINAL the strict or scoped cut checks pending images first.
Even with equal tips a possible match blocks the request.

After physical visibility, settlement checks the exact position and attempt
and stamps the copy from the last rank tip to the new repair revision.
Two images already excluded by a missing facet still need no transition.
A lost readback leaves the intent pending. Retries follow the ordinary update
rules and a changed pending image loses proof of its predecessor. Removing
the copy raises the lane loss floor.
[Pending and settled openings](../../../test/search/book-pit-rank-copy-cut.test.ts)

For a named Book request the writer and reader can sometimes prove that a copy with
the requested tag and word range still cannot match. The [term bounds](../book-rank-terms.ts)
count distinct terms produced by the installed `search_text` analyzer. One count covers
ASCII-only tokens and the other covers all remaining tokens. These are properties of
native tokens after analysis. A script label on the original text cannot supply this evidence.

The ordinary single-Book birth relay analyzes every name, alias and description together,
in parallel with the existing sort and listing reads. A missing required facet already
excludes the copy. The term proof is optional for inputs outside 64 values or 4 KiB of JSON,
empty analysis, historical copies and other writer paths. The reader uses only mandatory
AND terms in the published Book grammar. Repetition creates no extra obligation. The
reader retains up to 128 physical-target and operand digests with their counts and one
obligatory term fingerprint. A cold
operand uses one metered analysis request after the target's analysis settings and
`copy_to` roster qualify. Rank and FINAL recheck that contract on their physical observations.

If the required count in either class exceeds what **both** the previous and proposed
images could supply, neither image can match. For example, a Book about Tokyo with
several English names and the single bigram 東京 cannot meet the three distinct
bigrams of 海風航誌. A matching alias or description contributes its own terms.
Unknown prior images and malformed bounds cannot prove shortage.

The [term position check](../../../db/search/migrations/20261225185303_search_baseline.sql)
can distinguish two terms of the same family and length. Use the high twelve bits of
SHA-256 on the UTF-8 bytes of each **analyzed token**. The reader needs one mandatory
term. The writer records every distinct term's fingerprint for images with one to
sixteen terms, including collisions. Anything larger keeps count evidence only.
The pending GiST key encloses the previous and proposed fingerprint ranges. An
image already excluded by the required facets contributes an empty range.
Missing or incomplete evidence contributes the full range. Inspect at most two
candidate pairs for gaps inside those ranges. A third candidate still refuses the
claim before any detailed checks. A fingerprint is never a positive match, a
lexical score or a term supplied by the caller.

The [indexed pending proof and fixed history](../../../db/search/migrations/20261225185303_search_baseline.sql)
use the same upper bounds. The opening claim binds the counts and mandatory position to the exact
canonical capture and carries the same demand through PIT retention, delta checks,
enrolled first-page borrowers and FINAL. Each lane retains at most four pairs of bounds.
Each pair uses two 13-bit fields for counts up to 4096 and an unknown value of 4097.
A changed allocation, missing interval, matching intermediate image or unproven withdrawal
still blocks an opening. The engine executes the full original query and scores on the fresh
PIT. The proof never selects a past reader, changes the corpus for scoring, settles a write,
or waives current Source, Access, expiry, erasure or continuation checks.

The [Source attachment](../../../db/semantic/migrations/20261225185304_semantic_baseline.sql)
derives the keyword and word-count predicate from the immutable capture on INSERT.
Reject a supplied or modified predicate. Clear it with the original capture on abort.
A change to the meaning of the native grammar requires invalidating or deriving these
values again in the same migration. The stored predicate omits text, language and rank.
Predicates over 4 KiB and missing values use the original decoder.

With writes in flight the [pending and history readers](../../../db/search/migrations/20261225185303_search_baseline.sql)
seek the funded definition point by bootstrap ID and compare the entire capture.
A locator from another visit cannot change the predicate. The rank decision still
checks every current pending image and the complete intervening lane interval.
Each page still pays for its own live parent, release, access and disclosure.
[Concurrent visitors, changed meaning and cleanup](../../../test/search/discovery-book-withdrawal-scope.test.ts)

The [named PIT interval check](../../../db/search/migrations/20261225185303_search_baseline.sql)
can cover a lane beyond the four detailed transitions through the same continuous
term bounds as a public opening. This applies to PIT retention, the paid first
window seal and roster members opening page one. It uses the original history
allowance for four lane keys and one definition. The opening claim must already
bind the demand to this capture. Each advanced lane must still cover the original
tip at or above its loss floor and certify the exact terminal tip. A previous or
planned image with enough terms in a family blocks exclusion by that family's
count even after the detailed transition ages out. Without the certificate, require complete
detailed history or leave the ordinary changed-rank checks in force. The original
physical PIT, its score order and its expiry stay fixed.
[Physical allocation and lost demand](../../../test/search/book-pit-rank-copy-cut.test.ts)

For a [fully consumed first window](../book-page-controls.ts) with no continuation,
check the interval before completing the dispatched execution. Fund the five
additional inputs only on a scoped rank with room for the original close
and any keyword check. Preserve the exact visitor's definition, physical
incarnation, proof of no relevant pending image and original scored cut.
A missing tip, uncertain image or possible entrant leaves this execution
untouched for the ordinary resolver. A successful seal still requires
current disclosure and Source FINAL in the same repeatable-read transaction.
Close only with that transaction, the original observation version and
the caller's reference. A sibling keeps its reference. This proof creates
no reusable page, extra time or replacement rank.

## Public Book rank publication

The [public query contract](../discovery-query.md#request-ordering-and-currentness) permits an
anonymous two-page Book result to retain the original exhaustive relevance order and BM25
statistics for up to five seconds. The five seconds start before the first HTTP admission
wait. Both wall time and elapsed time bound reuse. This interval buys no additional index
lag. Each independent opening still proves that no pending or settled edit could add or
remove a predicate member. The ordinary PIT still scores every new publication. Term
exclusion by itself never chooses a past scorer.

The [listener](../public-book-session.ts) observes the ordinary signed cursor on a complete,
single-round PIT with 2–32 originals. It can finish publication only after the original
Next request succeeds. Both native closing snapshots must agree on their complete
[Semantic input set](../../semantic/search-public-book-inputs.ts). Every raw hit must appear
in the same order in the two disclosed pages. Omitted or hidden rows, a refill, different
language or properties, private fields and unsupported relationships exclude this path.
For each Book and its direct keyword, require a visible singleton and
the [current owner inputs](../../semantic/docs/subject-reading.md#semantic-label-policy).
An independent new original in the same home can leave the existing
title unchanged. This exception only addresses the selected positive
inputs. A fresh First must still account for new matching originals
through the ordinary stock check. A signed Next retains the original
order, expiration and current disclosure requirements.
The provisional and complete pools each hold at most 64 entries, 4 MiB total and
192 KiB per entry including input identities. They store no signed visitor tokens,
authorization verdicts or grants. Timeouts, capacity eviction and process loss return
requests to ordinary custody.

Strip [Book result tags](requests.md#book-result-tags) before storing either page. A selected
keyword in the rank proof cannot authorize unrelated tags or their labels. Require matching
release activations on both closing snapshots. A single replay with spare capacity can request
fresh tags under that activation before the final publication check. A shared replay skips
them so that optional reads cannot queue behind one another on the same permit.

Each completed cut occupies its own slot. A bounded request digest directory points
to the most recently opened complete cut for each predicate. Select it at admission,
then keep that exact slot through live disclosure and signing. Another visitor can
finish publishing a newer cut in parallel. That changes the choice for a later First
without invalidating either the earlier proof or the original Next. Both the original
five-second limit and pool membership still apply at return. A local continuation
credit carries the exact slot digest for one attempt. It cannot substitute for the
signed state or select a different PIT.

An embedded facet preview can wait for its own admission after the ranked page
has been signed. Keep a shared page provisional until the complete HTTP response
is encoded. Recheck the selected slot, both clocks and the request's permission
lifetime before issuing any continuation or Detail credit. On a miss discard
those bytes and reopen once under the same deadline. First takes an ordinary
opening. Next follows the caller's original signed rank. Assemble the requested
facets for the replacement page.

The [issuer](../http/public-book-issuers.ts) lets the stock roster enroll as
usual for a predicate without a prior publication. With at least three Normal
permits, a replacement issuer for a previously published predicate can open
alone. Offer paid waits even to identical Firsts arriving before its stock
roster seals. Use ordinary stock whenever a wait cannot be funded.

Further identical anonymous Firsts on that listener may wait for the
real issuer's signed Next. Each original waiting before admission takes a Normal
queue position, with at most half the Normal waiting room shared across all
issuers. This wait holds no permit. All issuer waits hold no database connection
and cost at most 700 ms or half the remaining request budget including any
admission delay, whichever is smaller. An actual provisional capture
with waiters or a reserved replacement can leave a handoff open after
First returns. Its own
single-use credit must return within 50 ms to keep that handoff alive.
No opening, authority check, token or result comes from the wait itself.
If an issuer fails or is abandoned, one live First waiting in the queue
may open its own replacement. This requires at least three Normal permits,
a previously published predicate with no retained First and more than
50 ms left on that original wait. Outside the dedicated Search listener
there must also be no enrolling stock roster. The nominee
releases its position before its own stock admission. All peers keep
their existing payments and timers. A second failure releases them all.
On wake a live visitor selects a complete publication or takes the
ordinary opening.
A successful promotion by any real reader of the same request on that
listener can also wake these originals. A wake-up conveys no proof.

On a dedicated Search listener with at least three Normal positions,
keep one within the existing total for [replacement](../http/book-turn.ts).
One real First for a vacant, previously published request can use it.
Its signed Next must present the matching credit within the same 50 ms.
The scheduler cannot create either read. Ordinary work stays within the
remaining positions. Database connections still come from the existing
pool. Each competing issuer pays a waiting position. A successor can
only take an immediately free turn. All admissions keep their deadlines.

For that vacancy, dispatch at most one ordinary fallback group for the
exact request alongside the replacement. Run independent retries from
that group in sequence under its grant. A queued group can reselect a
new publication before doing native work. Expiry or cancellation removes
only the caller's own waiting record. A current, disclosed First with
no Next, or a current second page with more results, retires the empty
scheduling hint. No signed continuation or newer publication is removed.
See the [recovery trial](../../../../../docs/development/performance/search-service.md#expiry-under-load).

When there is no single waiting position, a previously published predicate
may use a First roster on its own Normal grant. The bounded First directory
can remember an empty locator after retirement for this scheduling choice.
It cannot select the retired pair. At most floor((Normal concurrency − 1) / 2)
such rosters can reserve this wait across the listener's issuers, including
rosters still in admission. Before dispatch each additional original pays its
own queue position. On dispatch release those positions. The grant can enroll
up to eight originals in total until the issuer wakes the roster. A tighter
joining wait bound takes the ordinary opening. Filling the roster stops
enrollment without waking it. The last cancellation ends its wait.

Seal before selecting the complete slot and running the ordinary warm
reader on that roster's own grant. Each original still needs its own fresh
opening, Access decision and signed state under the warm reader rules.
A miss releases the grant before ordinary reentry. Missing room takes the
ordinary path. The original deadline applies throughout. Other listeners,
predicates and continuations never join this issuer.

The [warm reader](../http/public-book-reads.ts) can group at most eight requests
on one listener for the same entry and page role. Each follower spends a Normal
queue position. One Normal permit funds the sealed group, retaining continuation
priority for Next. An idle page starts immediately. While a read of the same page
is active, the next group can gather for up to 10 ms including its admission wait.
Gathering holds no database lease. The First roster may choose a newer
publication of the same predicate completed while queued. Freeze that exact
slot for all members at grant. Next stays bound to the original slot and each
signed token.

While a physical checkout is pending, separately funded rosters on the same
scheduler can share it after selecting the same immutable slot. A First and
an authenticated Next on that slot can share the physical observation while
retaining both grants. When the last disclosure on this slot is still
running, a new partial roster can wait for its completion before requesting
a backend. Limit this wait to 20 ms from the earliest original arrival,
including admission and the page-role gathering interval. A full roster,
a tighter joining bound or a short remaining deadline can wake it early.
The predecessor supplies only a wake-up. The new roster always takes
its own opening and closing observations, even if its predecessor failed.
Request the current interval if any member needs First.
Evaluate stock custody, current disclosure and the original order for everyone.
A lost opening interval retires that proposal for new visitors. It leaves a
newer proposal alone and preserves a qualifying signed Next on the old cut.
Loss of common custody still retires the complete slot.
The combined limit is still eight. Seal at checkout before sampling the opening
clock or reading any row. Discard abandoned callers, release the backend after
the opening and prepare each live member on its own roster's permit. No later
arrival can use that opening or the final statement. If the earlier checkout
expires before dispatch, live joining rosters can submit their own opening.
Stock must cover the latest deadline in the group.
Each participant still prepares its own Access check. Access evaluates the same
native Global context and integer database timestamp against each participant's
deadline. Each Subject observation closes once, with separate check, expiry and
response signing. The observer can report the number sharing this statement as
`rankGroupSize`.

After at least one successful warm First, one actual visitor in the last second
of that entry's original lifetime takes the ordinary ranked opening. This chance
is consumed on selection, even on abandonment. There is no timer or background
request. All other visitors can still independently qualify for the older cut.
The replacement must obtain its own physical PIT, native proof and signed Next
before it becomes a complete publication. The existing deadlines, rank time
and signed continuations of both cuts remain separate.

On a failed current proof, retire only the checked slot. A fresh visitor releases
its permit before entering the ordinary bounded opening group with the original
request deadline. A held Next goes back to its own retained execution. Live local
credits for the same request and completed window can form a returning roster before
taking a new permit. A missing publication at entry retains the one continuation
preference. A miss after a funded check releases that permit and joins a separate
ordinary entry roster. An expired credit receives neither preference nor grouping.
Every member authenticates its signed original state at the native return and passes
current disclosure checks. No member can reuse another visitor's Access decision.
The optional serving observer reports
which proof failed before `session_changed`, without recording the digest or cursor.

For a new visitor, admission opens the current exposure groups and Global Context.
Its own anonymous Access decision observes current visibility on the same final
statement as the native Realm witness, empty Review prefix, active release, selected
physical identity, Source parent and privacy heads. Every holder and the direct
keyword must still be public singletons. Compare restore lineage, home revisions,
latest editorial writes, selection and account state, the anchored Global link range
and the complete standard Rating inputs, including absent rows. Check every original
copy, the exact retained execution, erasure clock, writer revision and custody expiry.
Apply [List coverage](../../semantic/list-presentation.ts) at each Book's current editorial
write position and epoch. Require a covering links checkpoint on every read and retain
the complete present Global range. A later maintenance position in the same home
does not identify a new Book revision. A missing or behind checkpoint takes the
ordinary path, which can independently prove an unaffected event suffix.
Only after that check can a page use its public bytes. Issue fresh signed cursors
with the original issue time and a separate continuation credit. A continuation
must authenticate the exact original state and recheck all originals. Only its
membership interval is fixed. A matching birth joins a fresh opening. A withdrawal
can invalidate both pages even if the first page already passed that Book.

Check Book link eligibility on the [same ordered Global range](../../semantic/book-detail-proof.ts)
that supplies the digest. For `h` passing Books and one direct keyword this takes
`h + 1` ranges per observation, down from `2h + 1`. The keyword keeps its own digest
without the Book predicate. Empty ranges have a digest. A ninth present link on
any of these Subjects prevents reuse.

First and Next use [one named statement](../stock-book-rank-window.ts) per
database connection. The server binds the role after checking any signed
continuation. The completed public window requires an absent temporary
roster member in SQL. That member belongs only to the earlier opening
protocol, which still checks it. Each execution binds the role to the one
retained row and compares the complete original copy set. Only First computes
the current cut for the four-lane interval check. Next keeps the authenticated
order. Each release still checks current authority. PostgreSQL owns plan
selection and invalidation. The [mounted reader](../../../test/search/book-word-filter-http.test.ts)
checks both bindings, bounded privacy probes and automatic plan reuse on the
fixed native fixture.

The embedded [direct identity point](../../semantic/identity-adapters/identity-epoch-read.ts)
binds one scalar original, route and source home. Form the one-element arrays in
SQL so that PostgreSQL can see the same source cardinality while comparing
[generic and custom plans](https://www.postgresql.org/docs/18/sql-prepare.html).
Control homes still come from the current mapping. Multi-key pages keep
their array parameters. Two prepared plans can have similar visit counts
and different estimated costs. Preserve the automatic plan selection check.

In `mxntu6ul-1c3c1f76`, eight alternating First and Next pairs on one new
connection used five custom plans and eleven generic executions. The separate
names had used ten custom plans and six generic executions. The paired
statement time fell from 255.21 to 167.69 ms. The last four calls took
24.86 and 26.09 ms respectively. The gain was in initial planning. Generic
First used 400 shared block hits against 416 previously, with 370 on Next
in both arms. Although the visited relation rows matched, estimated generic
cost rose from about 26,200 to 76,500. Check plan choice, compilation and
actual area again on a larger population or after statistics change.

For a published pair, the signed window's `publication` field carries the original
UTC ranking time and public freshness state. Only anonymous complete PIT continuations
accept it. An oversized locator skips publication and keeps its ordinary cursor.
After current disclosure, the listener decodes just the requested page from the
pair. Next takes its ranking time and freshness from that same window's publication.
A warm First followed by a warm Next decodes two page objects in total, down
from four. Each visitor still proves the complete set of originals.
A receiving listener without the issuing listener's local credit
must open the original retained execution, verify the selected physical identity
and obtain current freshness and disclosure evidence. It returns the authenticated
ranking time. Neither a change of listener nor replay restarts the clock, creates
a third page or extends the signed lifetime. The original observation grants
no permission to disclose a Book.

For an independent opening the live registered cut checks pending images first.
The [four lanes](../../../db/search/migrations/20261225185303_search_baseline.sql)
each store up to 135 integers on the existing authority row. Beside the certified tip,
each stores the last previous or new image capable of supplying at least 1, 2 or
4 distinct required terms in either analyzer family. One required family above
the certified maximum for the whole interval suffices. The other 128 positions
are two arrays of 64 tips. Update both six-bit positions of every fingerprint in
either image. If either position was untouched since the original cut, that term
cannot have occurred in the interval. Matching both positions proves nothing.
An unknown image advances all positions. After a gap start all positions at the
last unobserved tip. A gap, loss floor, incompatible capture,
changed allocation or possible winner needs the ordinary bounded history or a new
opening. No transition log grows with publication rate.

The warm path uses two database submissions and no engine call. With `h ≤ 32` original
Books it checks four lanes, the bounded registration and owner points, up to three
active selection rows, nine Global link rows and the first 65 fact rows per Book,
plus one tag. Each point or ordered prefix adds logarithmic B-tree block work.
This bound excludes the native Realm installation census on a cold or changed
connection and the ordinary fallback. Measure the actual statement cost and cold
share separately. [Mounted publication and withdrawal](../../../test/search/book-word-filter-http.test.ts)
· [Long intervals and history loss](../../../test/search/discovery-book-withdrawal-scope.test.ts)

Each [input observation](../../semantic/search-public-book-inputs.ts) checks all original
Books, including those already consumed. For a passing window of `h` Books, one ordered
fact range per Book replaces two. Count every row in the prefix toward the 64-row
limit and reject unsupported statements within it. A 65th row of any kind rules out
reuse. An early unsupported statement can now cost the full 65-row prefix.
