# Serving the product under concurrent publication

**Decision.** Keep one application and one authoritative content graph. Separate the work done at commit,
publication and disclosure [by product](../../architecture.md#serving-a-shared-subject). Start with a reader
turning a page during a write. Stop tuning isolated SQL counts, queue depth or startup requests without a
specific change to the complete journey and a reason it can close the measured gap.

[Experience and freshness](../../goals/performance.md#product-experience-and-freshness) ·
[Product mix](../../goals/performance.capabilities.md#product-mix) ·
[Release controls](../../goals/performance.md#acceptance) · [Unresolved outcomes](journey-status.md)

## Which work goes away?

| Journey | Keep | Change | Reject the design if |
| --- | --- | --- | --- |
| J2 · Select a Book during publication | One query, current first page, authenticated cursor, live Source and visibility, exact linked Detail | For [complete ranks](../../../services/kernel/src/search/README.md#complete-book-continuations), replace comparing unrelated changes on Next with point reads of the original members. Retire the settled delta GiST index. | An unrelated published Book alone forces restart, a changed original escapes validation, or a new visit misses an eligible winner after publication |
| F2 · Read and reply | Current Thread, Realm, ancestors, account, viewer actions, exact private choice and durable reply | [Decide the unrestricted page](../../../services/kernel/src/content/README.md#current-thread-reading-page) as a set on each side of hydration. A purchase cannot change the public floor. | A denial or changed parent leaks bytes or controls, a protected Post loses its purchase check, or the ordinary signed page still visits Commerce per Post |
| M1 · Read while others search | Total admission limits, health, authorization, deadlines, preferred returns and durable write retry | Compare a [fixed Search allocation](../../../services/kernel/README.md) with the shared scheduler. A linked Detail still uses ordinary admission. | The split raises total limits, loses recoveries, starves either side or merely transfers failures from readers to searches |
| W1/W2 · Follow and correct a Character | Global identity, released facts, evidence, independent Realm choices and exact old citations | Use [shared Global selection, local choices and grouped empty relations](character-journeys.md#sharing-the-character-overview). Reuse only immutable release admission across visits. | Selection synchronously visits adopters, pins change on inheritance updates, a withdrawn source survives, or rebuilding costs more than it saves |
| J5/J6 · Save and discover | PostgreSQL command, receipt, events, generation-specific Search acknowledgements | Keep derived work off the durable reply path. [Reconcile the birth](../../../scripts/performance/product-publication.md) with both publishers and three independent public reads. | Lost-response retry duplicates a change, delayed replay wins, or backlog grows through steady offers |
| R1/J4/C2 · Retain personal history | One current choice per voter and target, exact saved revision and conflict handling, erasure | Keep decisions on routed homes. [Price all immutable bodies and Search separately](shared-placement.md#separating-current-state-from-immutable-bodies). | Removing a copy destroys recovery, privacy or erasure, or peak bytes exceed the declared placement |

Search, discussion, admission and Wiki have source implementations. The [100-action block](../../../scripts/performance/README.md#product-journeys)
now reads 25 complete Character Overviews alongside the other six families. Score Global, inheriting
and pinned visits separately. The publication audit runs after the block. No measured improvement is
established for these changes. Further budget splits, full rendered page copies and physical relocation
remain unapproved.

## Why these boundaries

* [MediaWiki](https://www.mediawiki.org/wiki/Manual:Parser_cache) shares rendered revision output. For
  REZICS, key reusable material by Subject, selection identity, release and language. Resolve current Source
  metadata, withdrawal and viewer rights separately. An unchanged display string cannot prove unchanged evidence.
* [Home Mixer](https://github.com/twitter/the-algorithm/blob/main/home-mixer/README.md) separates candidate
  selection, filtering and hydration. Apply that split to the ordered discussion interval. Share the interval
  and body inputs where possible, then evaluate the actual viewer. A feed candidate confers no access.
* [Reddit's ingestion account](https://redditinc.com/news/the-search-for-better-search-at-reddit) separates new
  posts from subsequent ranking signals. Keep personal confirmation independent of public totals and popularity.
  A lagging public counter cannot be used to decide whether a vote committed.
* [OpenSearch PIT](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/) preserves
  a view across writes and retains old segments. Price pinned bytes and cleanup through expiry. Use REZICS's
  already retained exhaustive order where available. A frozen index alone cannot authorize an item.

## Cost and stopping rules

**Search.** At [60 arrivals/s](shared-subject-journeys.md#a-fixed-mix-below-the-target), 131 of 180 searches
failed while mean ordinary occupancy was about 9.18 of 32. This rules out explaining the whole loss by
ordinary queue saturation. It does not attribute all 131 failures to continuations. The old change comparison
could exhaust its 24-change budget even when every new row was outside the original rank. For a qualifying
continuation, the new copy proof has four lane comparisons and at most 32 primary-key lookups, independent
of publication volume. There is no additional candidate fetch. This may cost more on a quiet catalogue.
Price the common unchanged case as well as the busy case. Keep expired observations, first-page failures,
changed members, pending identity work and lost history visible as separate outcomes.

**Publication.** In a separate [search window](../../../scripts/performance/product-publication.md#hold-a-filtered-page-across-a-new-book),
hold an existing filtered result open. Publish a Book without those filter facts. Prove that the
new Book is discoverable before using the original cursor once and opening the chosen Detail. A mixed
run with no demonstrated crossing cannot settle this question. Report the save, replay and publication
separately even on a lost response. A single probe within 15 seconds can bound a positive observation.
It cannot establish first eligibility, steady backlog or recovery.

**Discussion.** On the [21-item signed example](posts-and-reactions.md#a-comparison-with-the-full-current-actions),
the baseline had 642 SQL submissions. Two passes over 21 selected Posts took 42 individual purchase observations.
For an eligible page the replacement needs zero purchase observations, two viewer-home checks and two set
decisions over at most 100 distinct Posts including ancestors. At 35 such visits per 100 product actions,
that avoids 1,470 purchase observations. Account and permission work remains. These are counts of operations,
not milliseconds or a forecast for the entire page. Compare complete guest, signed, sparse and protected paths.

**Isolation.** For a single listener with 32 Normal permits, try 8 for Search and 24 for ordinary work.
At 80% planned occupancy and 1,050 Book originals/s, the [older candidate prices](unified-capacity.md#a-falsifiable-budget-for-the-replacement)
require 315 × 18 ms = 5.67 Search slots and 945 × 9 ms + 105 × 52 ms = 13.965 ordinary slots.
That leaves 0.73 and 5.235 slots for unpriced demand within the planning allowances. The historical
saturated prices at just 1,000/s require 90.69 and 205.85 slots. Redistributing the existing 32 cannot
solve that deficit. Do not make a split the default on the strength of the arithmetic.

For the product mix at rate R, let H be mean Normal permit-ms per original, including repeated calls,
shared work charged once and failed attempts. Search pages must fit
`0.10 R × H_pages / 1000 ≤ 6.4`. Charge linked Detail to ordinary work along with the other six families.
At 100 actions/s the two pages together can spend at most 640 ms on average before other Search work.
At 1,000/s this falls to 64 ms. Neither limit is a latency target. Recompute the
[resource vector](unified-capacity.md#from-product-actions-to-work) for bearer, per-listener skew,
CPU, leased data sessions, device, publication and cleanup. Split no further until the constrained resource
and wasted idle capacity are known.

**Wiki.** Compare a full per-Realm body with shared released components on the
[existing correction case](character-journeys.md#measuring-the-reach-of-a-single-selection).
With E corrections/s, A inheritors and B rebuilds/s after deduplication, the independent-copy proposal
pays B rebuilds with up to A affected bodies per change. Sharing wins on a resource only if
`B × rebuild cost > E × shared update cost + reads/s × extra lookup cost + repair cost/s`.
Measure each term at 0, 1, 8 and 64 adoptions, then increase readers independently. Use a Global correction,
a local pin equal to the previous value, a language fallback and a source withdrawal with the worker paused.
A stale fragment may never authorize itself. Keep current evidence and access on the request path.
The [cost comparison](character-journeys.md#sharing-the-character-overview) counts the work the
shared selection can avoid without assuming a gain on the complete page.

**Storage.** [Current row and primary key floors](shared-placement.md#cost-of-the-current-rows) alone reach
1.46 TB at 3B objects and 4.86 TB at 10B. Reject one TiB for those populations. Even the proposed
[packed scenario](models/placement_budget.csv) at 1B needs about 819 GB at peak and about 926 GB with larger
indexes, crossing an 80% budget of 880 GB. With [separate tiers](shared-placement.md#separating-current-state-from-immutable-bodies)
and explicit costs for votes, saves and locators, moving only historical bodies still leaves 913 GB hot
at 1B. Reject that option. Moving all immutable bodies gives an optimistic hot limit of 1.333B objects.
Both native vote prices and sampled Book journal prices individually break the 1B budget.
Require exact revision retrieval, authorized erasure, replay and rebuild overlap before adopting a layout.

## Native reader checks

Two independent Kernel runs on B, at `8e788dcce08a0` and `48b9939810613`, exercised the
[ranked Book reader](../../../services/kernel/test/search/book-word-filter-http.test.ts). The six
seeded Books and selected physical Book view took 59.33 and 52.41 seconds to become observable.
Keep that cold cost separate from an edit on a running publisher. The following elapsed times
include the visitor probes and any wait between them. They are single observations in milliseconds.

| First exact public result | First run | Second run |
| --- | ---: | ---: |
| Newly published Book | 169 | 224 |
| Existing Book now meeting the filter | 535 | 519 |
| Remaining results after withdrawal | 733 | 970 |
| Editor query after withdrawal | 271 | 318 |

Both files passed their held-order, current evidence, replacement and withdrawal assertions.
Requiring one native Book proof before capturing the reference matters. A generic HTTP 200 during
initial publication can lack the mandatory disclosure confirmation. Retain the check on every page.

In the separate [shared Subject test](../../../services/kernel/test/performance/shared-subject-http.test.ts)
all 51 originals completed correctly in each release arm. With shared targets, 48 and 40 met the
case deadlines. With independent targets, 51 and 48 did. Four chapter reads, five vote visits, one
Following read and one correction were late in the second shared arm. The case allows 250 ms per
scheduled visit and one second for each of three release actions. These runs included other tests on
the same host. Keep the contention case and its original deadlines. The two observations cannot price
an individual change or substitute for the seven-family mix.

## Restored mixed visits

The [native block](../../../scripts/performance/README.md#native-diagnostic) ran on C at
`01c2ec9d6f7da`. Each arm used one listener, 32 Normal permits and 40 data connections.
Each rate restored the same sealed population in the order shared, 8 Search, 8 Search, shared.
A separate client scheduled 100 originals per arm with up to 32 in flight and a one-interval dispatch
window. Each rate used a new seed. The file failed and the runner repeated it in isolation. The
[24 individual blocks](models/product_blocks.csv) exclude echoed failure reports and preserve arm
order, completions by family, issued failures, milestones, maintenance and drain. Neither attempt
used the later experimental Subject property enrollment.

Each row combines the two arms of one policy at one rate. All 200 originals count. **Complete**
requires a correct result by five seconds from the planned arrival, including any required follow-up
reads and replay. **Milestones** count the earlier forum, Wiki, chapter, first Search page and reply
acknowledgement deadlines of 150, 100, 300, 250 and 300 ms. **Wiki** splits those timely views into
Global, inherited and pinned. **Crossings** count extra readers with verified publication and the
original continuation through Detail, out of two.

| Attempt | Offered/s | Search permits | Issued | Complete | Milestones out of 70/50/30/20/8 | Wiki out of 18/16/16 | Crossings |
| --- | ---: | --- | ---: | ---: | --- | --- | ---: |
| 1 | 20 | shared | 200 | 189 | 8/5/16/11/4 | 4/0/1 | 2 |
| 1 | 20 | 8 | 200 | 188 | 4/3/12/7/3 | 3/0/0 | 1 |
| 1 | 60 | shared | 89 | 70 | 0/0/0/0/0 | 0/0/0 | 2 |
| 1 | 60 | 8 | 89 | 66 | 0/0/0/0/0 | 0/0/0 | 1 |
| 1 | 120 | shared | 70 | 54 | 0/0/0/0/0 | 0/0/0 | 2 |
| 1 | 120 | 8 | 71 | 53 | 0/0/0/0/0 | 0/0/0 | 2 |
| 2 | 20 | shared | 200 | 190 | 4/3/12/6/2 | 3/0/0 | 2 |
| 2 | 20 | 8 | 200 | 194 | 5/4/28/18/6 | 4/0/0 | 2 |
| 2 | 60 | shared | 87 | 67 | 0/0/0/0/0 | 0/0/0 | 2 |
| 2 | 60 | 8 | 95 | 84 | 0/0/1/0/0 | 0/0/0 | 2 |
| 2 | 120 | shared | 69 | 47 | 0/0/0/0/0 | 0/0/0 | 2 |
| 2 | 120 | 8 | 72 | 52 | 0/0/0/0/0 | 0/0/0 | 1 |

The first attempt dispatched 719 of 1,200 originals and completed 620. Of the 99 issued failures, 90 were forum
503s, three were signed thread check failures and six were Wiki 503s. All 69 issued two-page
searches passed. The 20/s blocks lost no dispatches, yet only 12 of 140 forums and eight of 100
Character visits met their first deadlines. At 60 and 120/s no first milestone met its target.
All 12 births had verified receipts and both generation proofs. All held readers opened the next
page and Detail. Discovery returned 503 to the separate guest in the second arm at both 20 and 60/s.
Those two blocks also took 28.1 and 28.8 seconds to drain residual effects and links. The other ten
drained within 0.55 seconds. Scheduled maintenance remained active with 3–17 outstanding items at
the final observations. These samples cannot establish the cause of the stalls or a steady backlog.

The second attempt dispatched 723 of 1,200 originals and completed 634. Of 89 issued failures, 84 were
forum 503s, three failed the signed thread checks and one ordinary search returned 409.
One Global Character Overview failed its discussion check despite a 200 response for that child.
At 20/s only nine forums and seven Global views met their first deadlines.
No inherited or pinned visit met 100 ms. Across the two higher rates only one chapter met an
early milestone. All 12 receipts, both publisher proofs per birth and all 12 continuations through
Detail succeeded. The separate Discovery guest received 503 on the third arm at 120/s. Its block
drained in 27.4 seconds. The other eleven drained within 0.35 seconds.

Across both attempts, the guest Discovery response arrived 8,111–8,188 ms after the write attempt.
The held readers waited 8,420–9,764 ms after the first page, then took 52–112 ms from resumption
through Detail. Three visits lacked independent confirmation of discovery between pages. Count
21 of 24 verified crossings even though all 24 returned the expected second page and Detail.

At 60/s the split changed complete visits from 70 to 66 in the first attempt, then from 67 to 84
in the second. At 120/s just 141 of 400 arrivals started in each attempt. Even making every issued
response correct at the observed dispatch times would leave 259 originals missing in each.
Neither comparison varies the Book reader. Attribute no speedup to that reader from these results.

A sustained offer of R originals/s with 32 active clients requires a mean in-flight time no greater
than `32/R` seconds to dispatch every arrival. This is 533 ms at 60/s, 267 ms at 120/s and 32 ms at
1,000/s. The short blocks include startup and drain. Their missing arrivals bound the delivered
experience, without identifying server capacity or distinguishing a late client wake-up from a full
client. Later diagnostics distinguish both conditions and report individual forum checks without
logging private responses.

A separate 20/s shared block at `3c53f0c9b1507` on C dispatched all 100 originals. It completed 98
and verified the extra reader across publication. Both failures were signed forum 503s explicitly
reporting a changed page during hydration. Only 10 of 35 forums met 150 ms. This message can arise
from the [activity confirmation](../../../services/kernel/src/content/application/reading-page-activity.ts)
or the [final page comparison](../../../services/kernel/src/content/reading-page.ts). It cannot
distinguish them or explain earlier unclassified 503s. Retain the refusal and the original arrival.
Even an instant fix for both failures would leave 23 other late forum visits in this block.

## Filtered catalogue and recovery

The [Subject publication experiment](../../../services/kernel/src/semantic/public-filter-coverage-baseline.md#serving-from-published-catalogue-coverage)
asks whether new filter combinations can share one generation's enrollment across 4,096 homes.
Sharing removes that enrollment from an attached capture. It leaves per-query materialization,
candidate checks, retention, continuation and disclosure work. The publication must now maintain
every additional dependency, including for readers that use only a subset.

At `3c53f0c9b1507` on A with word count and keywords enrolled, three of six native cases passed.
Both healthy edits became filterable within 60 seconds. The Book query over one million words
returned its exact ordered set and terminated. Three cases returned 503 `index_not_ready`.
Two added literary form, with and without word count, and one required vegetarian diet and cooking
time. Each needs properties outside the additional pair. These results do not establish why the
independent paths were unavailable. Do not infer general catalogue readiness from text convergence.

The five-property trial sets
`KERNEL_SEARCH_CATALOGUE_PROPERTIES=schema:keywords,schema:wordCount,wdt:P7937,schema:suitableForDiet,schema:cookTime`
on the worker before the first publication. This raises the minimum number of cold enrollment
turns from 274 without additional properties to 316, up from 293 with two. An independent
enrollment needs at least 256 turns at 16 homes per turn. Avoiding even one such enrollment can
pay for the extra cold turns by count. The turns have different costs. This comparison excludes
ongoing updates and cannot establish a net saving of CPU or connection time.

At `6c4481b33c3b9` on C and `84663a8d96fd9` on B, the five-property trial passed four of
the same six cases in each run. The two healthy edits passed. Both successful catalogue visits
fit on one page. The B run checked the active publication's five keys and observed the native
capture before cleanup. Counting surviving bootstraps after exhaustion had missed both attachments.

| Original anonymous query, two slots | B first capture | Completed result |
| --- | --- | --- |
| Over one million words | Published coverage | One exact result and EOF in 311 ms |
| Light novel and harem | Preparing | 503 before page one |
| Over one million words, light novel and harem | Published coverage | One exact result and EOF in 297 ms |
| Vegetarian cooking within thirty minutes | Preparing | 503 before page one |

The change from three to four passes across revisions and hosts is descriptive. Neither run
estimates a latency distribution. Both multi-page visits failed before a cursor existed. The five
keys were present, but the two unfinished captures do not establish whether they attached.
Adding more keys would not remove their need for a usable first page.

Separately, the prepared [continuation](../../../services/kernel/src/search/public-filter-consumer-contract.md)
at `1f21ab9254127` on A kept its consumed prefix when fewer than two candidate slots remained.
The 71-Subject sparse case returned all seven matches on four ordered pages without restarting.
The withdrawal case still returned zero of two expected results **before** the hide, even after
reported publisher lag reached zero. This supplies no post-hide cursor evidence.

The catalogue now prepares its own public subjects. The previous setup at `ad40127964690`
failed while recording personal progress (409) before any of those catalogue queries ran.
Keep the full Library sources and duplicate occurrences mandatory for the curated and Zone cases.
The 409 remains unresolved.

Keep extra properties **off by default**. In the
[withdrawal case](../../../services/kernel/test/search/freshness-recovery-user-cases.test.ts)
at `ebb0bdf579b06`, a hide after the engine response blocked disclosure. After the worker resumed,
the query missed its 60-second recovery bound (60,027 ms). Later text probes did not converge.
Scenarios that failed common setup supply no independent withdrawal evidence. In the separate
`891ad28a78d61` run the two healthy edits passed, but sparse continuation returned a restart and
the initial privacy query returned zero of two expected results.

In the five-property [withdrawal case](../../../services/kernel/test/search/freshness-recovery-user-cases.test.ts)
at `d9b1e0bf4910a` on C, the server correctly withheld the in-flight response after the hide. At 60,014 ms the
new visit still had no usable page. The private bootstrap had enrolled 4,096 homes and reached
verified ordinal 202 across 202 steps. Its largest ACK prefix was zero. This snapshot distinguishes
enrollment from completion. It does not show whether verification had reached its terminal step
or why the ACK had not advanced. Four later cases shared one failed setup and add no independent
evidence.

### Bounded catalogue and withdrawal experiment

**Retest the unit of work.** An overflow marker can nominate every Book for a tag. The
[prepared reader](../../../services/kernel/src/search/public-filter-consumer-contract.md#attached-catalogue-preparation)
checks the raw identities in one batch and keeps raw ordinals even for rejected Books.
A foreground append for two slots is limited to 15 candidates. The ready reader can still examine
at most six. Both parts count towards the visit.

At `8da8bd36cf8e9` on C, five of the six clean cases passed. The Recipe query delivered four
ordered results across two pages. The light-novel and harem query emitted an incorrect empty
page. A separate diagnostic on C found ten raw Books, six after a necessary tag, and five
on the first serving read. Two matches survived the individual checks, but one changed opening
retired the entire batch. At `cb233b340245a` an observed advance from 132 to 133 led to a 503.
The unchanged type, visibility and security revision could not explain the intervening event.
The capture reported 15 candidates and eight frontier writes. A successful page alone cannot
qualify the preparation budget. The reader now carries the original owner epoch through the
rating read and requires the [existing native proof](../../../services/kernel/src/semantic/search-candidate-page.ts)
for an advance.

At `09b414ec28d9d` on C the Book conjunction still failed. In a diagnostic run at
`d92f498245af0` the same Book visit completed in two pages but the Recipe visit stopped at
the first page. Another trace found both locator scheduling and advancement in the intervening
[erasure work](../../../services/kernel/src/semantic/erasure-locator-receipt.ts). A scheduled
locator does not establish completion. To avoid using it as evidence, the new prepared reader
can reobserve all original rows in a moving home once. It compares their full current contents
at the exact closing epoch and position. Any change, second advance, lost relation or failed
final check still withholds the page.

Two independent clean publications on C passed all six cases at `c0296c62d7678` and
`bb77863df5fca`. Both healthy edits became searchable within 60 seconds in each run. All four
visits attached to published coverage and reached exact exhaustion. Elapsed times include
continuations. These observations do not estimate a latency distribution.

| Catalogue query | Ordered results | Pages | First run | Repeat |
| --- | ---: | ---: | ---: | ---: |
| Over one million words | 1 | 1 | 378 ms | 204 ms |
| Light novel and harem | 3 | 2 | 750 ms | 637 ms |
| Over one million words, light novel and harem | 1 | 1 | 214 ms | 187 ms |
| Vegetarian cooking within thirty minutes | 4 | 2 | 470 ms | 459 ms |

**Withdrawal**

At `d5f986dee4b5d` on B the two healthy edits passed. The three-Book test
obtained the first page and blocked the paused reads, including both principals’ continuations.
The fresh visit still missed 60 seconds and all four subsequent catalogue queries returned 503.
A separate trace found two live matches before FINAL. The final check classified native JSON null
provenance as an import. It now recognizes exactly the two null representations used by the
[Subject reader](../../../services/kernel/src/semantic/read-subject.sql).

At `afdce3d151525` on C, each independent case below checked one withdrawal. Both used the
same five published keys. Each recovery run requested a keyword and its negation ordered by
ID and by name, with two slots and one shared 60-second deadline after resumption.

| First blocked response | First exact positive ID | Four complete requests including recovery | Retained bind attempts during recovery |
| --- | ---: | ---: | ---: |
| Anonymous and editor fresh and continued reads while paused, two surviving titles | 514 ms | 1,475 ms | 0 |
| Hide between the native engine response and HTTP disclosure, no surviving title | 429 ms | 936 ms | 0 |

All eight responses used a complete terminal window and returned the expected ordered IDs
and end marker. Each negative query rechecked the same raw text hits as its positive query.
The [observer](../../../services/kernel/test/search/support/composed-page-cost.ts) counts calls to
bind a retained request, including attempts before a retry. It does not count publisher CPU,
pending retries without a bind, background work or a read's SQL cost. Zero binds removes a
private 4,096-home enrollment from each of these fresh visits. The publisher still owes its
original ACK. These are individual observations on different runs from the 60-second miss.
A separate A run stopped at initial publication before the withdrawal and supplies no recovery
measurement.

The mixed sequence at `d92f498245af0` on C passed three of seven cases. Both healthy edits passed
and the four withdrawal queries completed together in 820 ms with zero retained binds. The first
positive ID request succeeded after 284 ms. All four subsequent non-text catalogue visits stopped
before page one with 503. Each reported a preparing capture with one frontier write and 823 or
853 input keys. This is evidence of work on those requests. It does not establish how long they
would take to finish. This sequence preceded the additional confirmation for a moving home.
Those failures occurred before a candidate was read, so the clean runs provide no evidence
of recovery for that sequence.

**Keep the limited proof and stop its expansion.** Leave extra publication properties off by
default. The complete text set gives a finite list of identities to check again. A compound
catalogue query can exclude a candidate before that list exists. Do not extend the text
exception to such queries. Further availability work belongs with the receiver that maintains
the shared publication. Process each changed home and all affected foreign references once
for that publication. Do not widen the per-request preparation budget.

Before rollout, withdraw once and keep that same generation for both keyword orders and all
four catalogue filters. Require refusal while paused and a settled shared ACK with recovery
within 60 seconds of resumption. Verify complete, ordered fresh and continued visits, restart
and expiry. Account separately for the shared maintenance and the additional work per filter,
including discarded candidates and repeat reads. Withhold results for every unproved dependency.

Keep the retained preparation, crash and expiry checks open. At `149bfd5156650` the capture charged
13 frontier writes against a limit of one. Establish the cost per delivery as well as the aggregate
before drawing a conclusion about the cause. At `44ae1e7f54611` the status read was unavailable
before the planned kill and the expiry case stopped at `source_pending`. Neither observation proves
recovery. A same-owner Library state or label change still needs prompt work on the active generation
and evidence of progress on the next read. An unavailable response cannot count as retained work.

### Incremental catalogue receiver

**Bound the experiment to one direct withdrawal.** Can unrelated filters share the work of
repairing the current Subject catalogue after a hide? Keep the five properties above, the
ordinary writer and the 60-second limit. In
[freshness recovery](../../../services/kernel/test/search/freshness-recovery-user-cases.test.ts)
run both healthy public edit cases, the privacy reduction and all four original catalogue
cases in that order. The two principals must lose access to the old continuation, including
after convergence. During the pause require refusal on both positive orders, negation and
continuation for each principal. Check the fresh pages through exhaustion.

At `b4010c23952d1` on A, two of seven passed. The first fresh ID visit succeeded in 468 ms.
Another keyword visit returned 503. Each later catalogue visit stopped before page one with
a preparing capture, 823 or 853 input keys and one frontier write.

Enable the [receiver](../../../services/kernel/src/semantic/public-filter-coverage-baseline.md#incremental-catalogue-withdrawal-on-a-new-store)
only on a fresh fixture with `KERNEL_SEARCH_CATALOGUE_WITHDRAWALS=1`. Add
`KERNEL_SEARCH_CATALOGUE_RESTART=1` to kill the owned Search worker while the writer is
paused and include process startup in the recovery clock. The identity, epoch and operation
of the consumed delete matter even for an empty engine result. Check one new receipt, the
original bootstrap and publication, a contiguous ACK and fresh keyword reads in both orders.

At `cee069c1c47a9` on C, the restart sequence passed all seven cases. The separate
projection test also passed. Process startup took 9,962 ms. From the start of restart,
all four keyword results arrived by 10,945 ms. The writer was visible but the home
still owed position one. At 20,457 ms the same publication had one verified receipt
and one ACK. The same four fresh reads finished again by 21,435 ms. Neither set
captured retained work. Both old continuations remained unusable.

The four later visits all used that publication. Elapsed time covers the actual visit
through the last page, excluding fixture creation. Input keys and frontier writes come
from the capture. Candidates are the query meter on the observed opening. These samples
exclude the full cost of continuation, final disclosure and worker maintenance.

| Filter | Pages | Results | Visit ms | Input keys | Frontier writes | Candidates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Word count | 1 | 1 | 199 | 356 | 8 | 4 |
| Light novel and harem | 2 | 3 | 634 | 402 | 8 | 17 |
| Word count, form and keyword | 1 | 1 | 178 | 356 | 8 | 4 |
| Vegetarian and cooking time | 2 | 4 | 416 | 360 | 8 | 11 |

Those four captures charged 1,474 inputs and 32 frontier writes. The failed control
charged 3,352 inputs and four writes before producing any page. The outcomes and hosts
differ. No throughput ratio follows. A capture total of eight cannot qualify the one-write
[step allowance](../../../services/kernel/src/search/public-filter-consumer-contract.md#bounded-repair-status-and-ownership).
Attribute those writes to individual steps before drawing a per-step conclusion.

On A, six of seven cases passed in the combined run at the same revision. A positive
name-ordered page returned 503 before the hide. The four complete catalogue visits in
that run establish only clean behavior. All three projection checks and four custody
checks passed, including expiry and release of retained work under their own fixtures.
The same seven cases alone on A also passed six, failing at the same precondition.

At `b871ec167661c` the fixture traced the initial page without changing serving code
or retrying the request. All seven cases passed on A with ordinary resumption. The first
four keyword results completed by 2,122 ms. The receiver settled once at 11,422 ms.
The second set completed by 12,560 ms. All four catalogue visits used the original
publication, with the same capture counts as C. The initial 503 remains unexplained.
These timings are individual observations. They do not isolate the cost of a restart.

With both experiment settings absent, C passed zero of three at the original
`1cbaeb3ede251` and zero of three at `cee069c1c47a9`. The word-count and tag cases
returned 503 on the first filtered search before the edit. The 71-Subject sparse
case missed its 60-second bound. This control reproduces the existing availability
gap. It offers no evidence about post-edit freshness or post-hide recovery.

The worker kill precedes replay. It does not cover a kill during receipt commit, an
expired original publication during the check or the explicit short retention case.

**Keep the proof for evaluation. Stop this scheduling design as a capacity proposal.** A
successful deletion needs three additional engine calls and two evaluations of the same
home's evidence, plus the scheduling read, locked authority check and receipt transaction.
One direct withdrawal then serves all attached filters. Each retains its own preparation,
authorization, predicate and continuation work. Count membership tracking on the write path
and index probes on the read path. For one billion distinct targets, the 32-byte fingerprints
alone take 29.8 GiB before tuple headers, indexes, receipts or replication. Repeated references
to the same historical target share one entry.

At the [default discovery interval](../../../services/kernel/src/search/runner.ts), one
worker on the periodic timer alone can attempt at most 12 records per minute before turn
time, retries and blocked homes. Returning to the same home also costs a wraparound seek.
A burst of 13 even across separate homes cannot rely on a 60-second periodic drain.
One clean withdrawal provides no sustained load estimate. The next design needs bounded
event-driven delivery, proof for affected referrers and retirement of retained membership
before a mixed trial. Keep tracking and additional properties off by default.

## Decisions after the trials

* **Stop the fixed 8/24 split as a capacity proposal.** Keep the shared default. The split fails even
  at the lowest offer. Changing only admission cannot make an already admitted incorrect page correct.
  Require attributable permit occupancy and a sustained mixed result before proposing another split.
* **Revise F2.** Keep the unrestricted purchase shortcut and both disclosure decisions. Measure a stable
  ordered interval separately from the live activity, watch, voter and reply decisions. Any change to
  the selected interval, authorization or an ancestor must still block stale disclosure. Attribute a
  refusal before attempting to reuse any part of the signed page.
* **Keep the bounded J2 reader for eligible ranks.** Require a verified crossing, current authorization
  and a restart when the underlying Book view actually changes. A successful held reader cannot
  compensate for other search failures. A pair of books provides no evidence about large ranks.
* **Revise W1/W2.** Keep the shared selection and independent evidence checks. The first run met only
  one of 64 inherited or pinned deadlines at 20/s. Measure which shared correction work survives on
  each Realm visit before adding more caches.
* **Keep J5/J6 verification separate from the durable command.** A verified birth and two covered
  positions can coexist with a failed guest query. Retain the publisher and guest gates, including
  under recovery. A single probe measures neither first eligibility nor sustained maintenance.
* **Stop the one-TiB placement proposals above their modeled limits.** No storage move or launch
  qualification follows from these fixtures. The original [acceptance gates](../../goals/performance.md#acceptance)
  still apply.

## Decision sequence

Limit one review cycle to eleven working days of effort. Allow one day for contracts, up to two for
precedents, two for the model, five for prototypes and one for the decision. End each phase early when
the result rules out a proposal. At the limit, record gaps and keep the existing serving path for any
unproved replacement. These are effort ceilings. They do not schedule benchmarks or change release gates.

1. Freeze persona, revisions, workload and refusal semantics. Keep existing launch requirements. Preserve
   the [earlier experimental results](journey-status.md) with their original denominators.
2. First compare a fresh search and the same unexpired second page through a nonmatching birth, a new
   matching winner, an original under repair and a source withdrawal. Include expiry, restart and cleanup.
   Check the signed discussion before and after an ancestor denial and a protected purchase fault.
3. Compare restored blocks at 20, 60 and 120 actions/s in both orders, separately varying the reader and
   the admission split. Keep default workers and rate limits. Count issuance, complete user outcomes, first
   milestones, per-class refusals, maintenance, publication ages and drain. A quiet-only gain is insufficient.
4. For each candidate record **keep**, **revise** or **stop**. Reject any disclosure, durability or replay
   defect. Stop a capacity proposal if eliminating its entire targeted cost cannot fit the measured limiting
   resource. A useful isolated change may remain for its user outcome. Advance to full capacity qualification
   only with plausible joint costs and the independent correctness evidence.
