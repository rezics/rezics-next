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
| W1/W2 · Follow and correct a Character | Global identity, released facts, evidence, independent Realm choices and exact old citations | Prototype shared Global display components plus keyed local overrides. Keep private actions out of the public body. | Selection synchronously visits adopters, pins change on inheritance updates, a withdrawn source survives, or rebuilding costs more than it saves |
| J5/J6 · Save and discover | PostgreSQL command, receipt, events, generation-specific Search acknowledgements | Keep derived work off the durable reply path. Collect replay, first eligible read and both publisher ages independently. | Lost-response retry duplicates a change, delayed replay wins, or backlog grows through steady offers |
| R1/J4/C2 · Retain personal history | One current choice per voter and target, exact saved revision and conflict handling, erasure | Price compact current records and immutable history separately, with independent Search and body placement | Removing a copy destroys recovery, privacy or erasure, or peak bytes exceed the declared placement |

The first three changes have source implementations. The [100-action block](../../../scripts/performance/README.md#product-journeys)
also exercises the existing Wiki, chapter, reaction and write paths. Shared Wiki display, additional budget
splits for writes, reactions, publishers and rebuilds, and physical relocation remain design decisions pending
their own evidence. No production latency, throughput or freshness improvement is established here.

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
A stale fragment may never authorize itself. Keep the current exact reader until the candidate meets this test.

**Storage.** [Current row and primary key floors](shared-placement.md#cost-of-the-current-rows) alone reach
1.46 TB at 3B objects and 4.86 TB at 10B. Reject one TiB for those populations. Even the proposed
[packed scenario](models/placement_budget.csv) at 1B needs about 819 GB at peak and about 926 GB with larger
indexes, crossing an 80% budget of 880 GB. Price hot metadata and current interactions on their routed homes,
immutable bodies and compressed history separately, and both search generations including old PIT segments.
Require exact revision retrieval, authorized erasure, replay and rebuild overlap before adopting a layout.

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
