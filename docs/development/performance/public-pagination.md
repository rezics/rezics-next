# Public catalogue and Search pagination

Number the result windows a visitor has reached from the first page. Keep the native continuation on arbitrary queries. Reserve an exact total and random page jumps for a published catalogue whose membership, display unit and order the publisher can reproduce. The current Books Zone TypeList serves a live source union with `subjects` and `next`. It supplies no catalogue-wide versioned count.

## What a number means

| Claim | Required evidence |
| --- | --- |
| Current window number | A ready successor reached from window `j` in the same visit has ordinal `j+1`. A direct opaque cursor with no known predecessor and its descendants keep an unknown ordinal. |
| At least `n` works | Witness `n` distinct public work keys at a common observation. Union overlapping Sources and group editions only for a catalogue that defines that work mapping. A later visit can report what it has seen even when intervening changes prevent a current lower bound. |
| Exactly `N` results | Exhaust the entire eligible, deduplicated population on a consistent basis, or address a manifest for that same population. Packed pages of size `p` then have `ceil(N/p)` nonempty pages. |
| Estimated result count | Identify the sampled population, time and method. A whole-table estimate cannot establish the filtered total, an end cursor or a page boundary. |
| More navigation available | A native continuation permits another traversal step. A full raw window, a page of fewer than `p` displayed items, or an inconclusive next read cannot establish how many further presentable works exist. |

Mixed Discover requests 10 hits and a separate kind directory of 8. Its PIT keyset sorts by UUID, kind and canonical identity, preceded by descending score for relevance or missing-last name for name order. Keep every tie component. Equal UUIDs in different kinds can identify different results. The mixed engine query disables global total-hit tracking. Existing kind/facet evidence has its own predicate, exactness and availability. The ordinary direct mixed path examines up to `min(600,6p+3)` raw candidates in up to three windows of at most 200, including rejects, duplicates and lookahead. Prepared tagged-work and the Collection directory have distinct allowances reaching 600. [Request builder](../../../apps/web/src/search/search-request.ts) · [Engine ordering](../../../services/kernel/src/search/discovery-query.ts) · [Mixed page work](../../../services/kernel/src/search/discovery-query.md#complete-page-work-and-retained-state) · [Tagged work](../../../services/kernel/src/search/tagged-work-plan.ts) · [Collection directory](../../../services/kernel/src/search/collection-discovery.md)

The Books definition requests 24 `schema:Book` rows in native name/ID order. The slot checks its planned raw length before keeping the first occurrence of each canonical Subject ID. Its ordered read can spend up to 147 candidate keys, subject to the remaining shared Zone allowance. Source work, other composed slots and the independent 20-row Subject catalogue search have different costs. [Book TypeList](../../../packages/definitions/presentation/book/zone.json) · [Slot admission](../../../services/kernel/src/presentation/slot-bodies.ts) · [Zone comparator and work ledger](../../../services/kernel/src/zones/membership.ts) · [TypeList consumer](../../../apps/web/src/features/pages/type-list.tsx)

## Numbered cursor navigation

Search keeps at most 12 admitted cursor/ordinal pairs for the bound request. The first window is 1. Evicting its address preserves the absolute ordinals of surviving successors. A different checkpoint or request resets the applicable history. The ordinal counts traversal steps even when a ready window is sparse. The history stores addresses only. Returning to one can still require its normal page read. TypeList can adopt this convention if its consumer binds the Zone, slot, request and checkpoint. [History and bounds](../../../apps/web/src/search/search-window/history.ts) · [Visit admission](../../../apps/web/src/search/search-window/use-search-window.ts)

Displaying known numbers adds **zero result or count requests** and at most 12 entries of client-side work. Reaching an unvisited page `j` by cursor alone can require all `j−k` successor reads after its nearest known predecessor `k`. Identical observed prefixes can have different tails. Even an exact total would supply no missing address.

## Optional lookahead budget

First use any conclusive evidence already returned. For a stronger hint, a speculative continuation may send **at most one extra physical result request per original page**. Use the original bound size, predicate, order and token. Coalesce duplicate triggers and stop on cancellation, restart or uncertainty. The foreground path keeps its ordinary restart behavior. In particular, the shared web reader can turn a continuation 409 into a second send for page one. A speculative path using that retry cannot satisfy the one-send contract. Enable probing only where reading the token independently preserves the user's original Next. [Web restart path](../../../apps/web/src/search/search-request.ts) · [Native continuation issuance](../../../services/kernel/src/search/discovery-service.ts)

A newly observed distinct eligible work establishes existence at that observation. A sparse, exhausted-budget or unavailable probe leaves the hint unknown. Two traces can agree on 63 unusable candidates while differing on the 64th. Keep the ordinary Next in both cases. Do not hold the current page open to obtain a hint.

Let `λ` be original pages/s, `q` the fraction probed, `C` the total CPU-ms across services for a sent probe including failed and cancelled work, and `R` residual cores after foreground, publication and reserve. Extra sends/s are `λq`. Extra CPU-ms/original are `q E[C | probe]`. Require `λq E[C | probe] < 1000R`. Apply the same service-demand test to available permits, each replica's DB sessions and the remaining engine/I/O service. When the bottleneck service per probe equals that per original, usable page throughput falls from `μ` to `μ/(1+q)` unless a later required read is actually displaced.

| 150 original Search pages/s with one illustrative residual core | Extra sends/s | Mean CPU ceiling per probe |
| --- | ---: | ---: |
| All pages probed | 150 | <20/3 ms |
| One quarter probed | 37.5 | <80/3 ms |
| One tenth probed | 15 | <200/3 ms |

At full uptake the ordinary 10-hit shape can add 9,450 examined candidates and 450 hit windows/s. The 750/150/100 workload would offer 1,150 physical result/operation requests per second before other retries. A hard CPU maximum needs bounds on per-call and scorer work, per-candidate cost, output and cleanup, or an enforced inclusive CPU limit. Raw rows and wall deadlines supply no measured CPU price. For a 100 ms burst, one spare core supplies at most 100 CPU-ms. Fifteen 8 CPU-ms probes demand 120. Suppress or defer speculative work if foreground service cannot accommodate it. Record current-page and click-to-next p95/p99 separately, including contention from background probes. [Single-A workload and tail policy](../../goals/performance.md#acceptance)

## Fixed published catalogue

Build one ordered stream of distinct public work keys for a specified catalogue, source/configuration version, filter and order, including the locale/collation when relevant. Publish its count, optional anchors and rows under one atomic version switch. A live withdrawal, reordered name or membership change can break equivalence with a live TypeList. Serve versioned totals or jumps only where the population still matches and the release remains publicly disclosable.

* A normal response can include the scalar from an indexed manifest lookup. Counting an already ordered, unique stream needs one counter and `Θ(N)` visits during a full build. For `M` raw contributions, also charge membership checks, deduplication and ordering. Full rebuilds every `T` seconds require at least `M/T` raw visits/s and their I/O.
* For incremental maintenance keep distinct contributions per catalogue/work. A transition from multiplicity `a` to `b` changes the count by `1[b>0]−1[a>0]`. Replay gives zero. Charge indexed updates for every one of the `F` affected memberships, changed sort keys, publication, repair and retained versions. Broad rule edits can require reconstruction.
* With a boundary before every `g`th group of `p` rows, store the start sentinel and the complete predecessor keys for pages `1+g`, `1+2g`, … . There are `ceil(N/(gp))` anchors for `N>0`. Seek the preceding anchor and skip at most `(g−1)p` published rows before returning up to `p`. This costs one indexed seek and bounded range, or up to `g` sequential page reads. A raw engine position cannot certify the same bound on displayable works.
* At 24 rows/page, an illustrative 240,001-work release has 10,001 nonempty pages. A 16-page stride needs 626 anchors and examines at most 384 published rows per jump. Inserting one leading work in the next release can replace every one of the 625 noninitial predecessor keys. An exact count alone incurs none of these anchor writes and supplies no random jump.

Open Library exposes count exactness with `numFoundExact`. Its deployed `minExactCount` is unverified. LOC caps paging at the 100,000th item and notes earlier failures are possible. Algolia distinguishes hits from reachable pages. OpenAlex attaches `record_count` to snapshot manifests and files. Each precedent describes a different scope for a number. [Open Library](https://openlibrary.org/dev/docs/api/search) · [LOC paging limits](https://www.loc.gov/apis/json-and-yaml/working-within-limits/) · [Algolia hit and page counts](https://support.algolia.com/hc/en-us/articles/6462133423761-Why-do-I-see-fewer-nbPages-than-expected) · [OpenAlex snapshot manifest](https://help.openalex.org/access/snapshot/)

## Implementation and acceptance

Start with the send counter and an independently followed original Next. Test the address labels without speculation first, then enable one probe on the identical fixture. Compare the complete delivered rows, ties, order, typed outcome and continuation suffix against the existing reader. Opaque tokens may be nondeterministic. Following both through the same ordered suffix tests their meaning.

| Paired input | Reject the change on |
| --- | --- |
| 13 ready windows from the root, clipped history, back/forward, unknown direct link and successor, request/checkpoint change | Invented ordinal, lost known ordinal, stale history or any extra required count/read. [History cases](../../../apps/web/tests/search-window-history.test.ts) |
| 0, `p−1`, `p`, `p+1` items, score/name ties, same UUID in different kinds, overlapping work sources, rare visible successor or a sparse TypeList | Any loss of displayable results, changed order, missing Next or false end. [Sparse TypeList cases](../../../apps/web/tests/type-list-planned-page-bound.test.tsx) |
| Duplicate triggers, 409, cancellation and a real click racing a slow probe | More than one extra physical send, consumed original continuation, changed foreground outcome or current page waiting for a hint. |
| Same arrivals and bursts with probes off/on | Failed residual-resource inequality, fewer correct originals than the named target, or current-page/click-to-next p95 or p99 above its declared journey budget. Account separately for speculative work, aborts and cleanup. |
| Two releases with 0, 24, 25 or 385 distinct works, a leading insert, reordered name, duplicate contribution, removal of last contributor, replay and interrupted publication | A count, page or anchor disagrees with the independently sorted distinct public release, versions mix, or page 17 fails across its stride boundary. Record publication time, bytes and retained storage. |
