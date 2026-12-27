# Planning one Opening

`@rezics/openings/planner` takes one validated venue, a bounded batch of unique requests and explicit times.
The caller owns participant identity, overlapping commitments, revisions and deadlines. Assignments stay
private. Use `openingPlanSummary` for the organizer, alongside the single-activity summaries.

The entire offered interval must fit the request. Notice runs from the initial time check. Pass that
same origin on subsequent calls, alongside the current clock for rejecting past windows. Omitted
availability permits estimates, an empty reply permits no dates and exclusions always take precedence.

`openingPrice` determines eligibility and the exact amount per seat. With no bid, use the posted price.
An explicit bid must cover that floor and stay within the ceiling. The ceiling never contributes revenue.
Multiply by the party size only when the entire party is assigned. A proposal records no funds received.

`planOpenings` compares every nonempty activity subset per window against waiting at zero cost.
Subtract each activity cost, one window cost and each distinct required resource's cost once.
Shared capacity covers the sum of requested units. Rooms are exclusive after Unicode, whitespace and
case normalization. Among feasible plans maximize net, then attendance, then prefer the earlier window.
IDs break ties. Operating losses rank ahead of proposals missing permissions or attendees in diagnostics.
A null overall choice means wait. Check each window's `optimal` flag before concluding no allocation works.

`planOpeningSelection` fixes the operator's exact bundle. `confirmOpening` uses immutable terms and
explicitly accepted invitation pairs from that revision. It rejects duplicate and incompatible pairs,
recomputes each accepted party's amount and never fills gaps from the queue. Its proof covers just
that roster.

## Assignment and proof

A flexible bidder offers 140 for A or B. One person accepts A at 120, another offers 90 for B.
With one seat each, sending the bidder to A yields 230. Sending them to B yields 260.
Always taking the largest payment for the first activity loses the better combination.

Within a round, identical per-activity lists of eligible request IDs imply identical payment and
party terms. Reuse each connected set of competing activities by that exact membership. Recheck
activation costs, resources and time for each window. Calculate two upper bounds for every bundle.
The sum of the best independent revenues relaxes exclusivity. Giving every party its highest compatible
price once relaxes capacity. After finding a feasible winner, skip only sets proved unable to beat it
using the tighter of these revenue ceilings, attendance and the deterministic tie break.
Neither estimate enters a proposed ledger.

- **Independent activity.** For each party size sort by payment. The best q parties of that size
  form a prefix with concave cumulative revenue. Combine sizes by knapsack on exact occupied seats.
  Within each residue modulo party size the best predecessor is monotone by diminishing returns,
  so each midpoint narrows both recursive searches. Prefer a qualifying total, then revenue and seats.
- **Equal-size parties.** Round minimums up and capacities down to whole parties. With unrestricted
  choices every explicit bid covers all floors. Use the highest bids and reserve the most expensive
  slots for posted payments, filling minimums first. With one price per destination, Hall's condition
  bounds each subset by the parties that can serve it. These coverage bounds are submodular. Reserve
  minimums, then augment by descending price within the remaining bounds. Each transfer reduces
  slack only for reachable subsets excluding the destination, preserving a feasible residual matching.
- **Competing payments.** Successive maximum-gain augmenting paths route demand through at most six
  rooms. Moving a bidder preserves revenue. Moving a posted payment changes it by the floor difference.
  Those two classes suffice for the best residual transfer between each pair. Each path increases
  coverage of minimums first, then revenue, then attendance, including zero-gain paths. An optimum at
  the previous cardinality has no improving residual cycle, so Bellman-Ford finds a best simple path.
- **Competing mixed sizes.** When the full predecessor table fits, dynamic programming keeps the best
  revenue for every vector of room occupancies after each party. Otherwise run the same flow with
  divisible seats. An integral whole-party result proves optimality. Discard any fractional placements
  and refill gaps with unused whole parties. In that case propagate `optimal: false` to the window and
  overall winner. Two rooms of four cannot split parties of three, three and two into two full rooms.
  The fallback can also miss feasible arrangements. No proof extends across rounds.

## Cost

Let n ≤ 2,000 requests, w ≤ 16 windows, a ≤ 6 activities, c ≤ 2,000 seats per room and d ≤ 8 party sizes.
Reject oversized or duplicate batches. Sort requests once. Each window examines all n requests and at
most a activities, w exclusions and w reply IDs per request. Sort the per-room queues in O(an log n).
There are at most 1,008 candidate sets and 912 additional bound evaluations. Each ledger examines at
most 6 × 24 requirements and resolves at most 24 resources against 24 entries.

Charge each distinct connected component of k rooms and m eligible parties once per distinct membership.
Per-round cache keys use at most wan request ordinals. Cached rosters hold at most w(2ᵃ−1)n references,
and expanded winning assignments hold at most wn pairs. Public comparisons carry only aggregates.

- Independent packing costs O(m + dc log(c+1)) work and O(m + dc) storage after sorting.
- Fully flexible uniform assignment takes O(m). Fixed-price uniform assignment costs O(m + gk2ᵏ)
  with g ≤ 2ᵏ−1 alternative sets. Each subset counts a party once even when several rooms qualify.
- Mixed packing with S occupancy vectors uses mS predecessor bytes and O(kmS) work only when
  mS ≤ 2,000 × 2ᵏ. Larger inputs use every party in the flow calculation.
- A flow performs at most F = min(m, kc) successful paths for equal sizes or F = min(8m, kc)
  for mixed sizes. Batch transfers until the first binding limit. Each search checks up to
  (k−1)k² transfers. Lazy transfer stacks add O(Fk²) pushes and removals. Work is O(an + (F+1)k³)
  with O(an + (F+1)k²) temporary storage. Summing over all subsets of size 2 through 6 and all
  16 windows before reuse, batching or pruning gives at most 1,824,000 successful equal-size paths
  or 5,952,000 mixed-size paths. Identical memberships across those dates require one set of solves.

Maximum feasible gross is 6 × 2,000 × 10⁹ minor units. Even all 16,000 requested seats at maximum price
fit safe integer arithmetic. These are source bounds, independent of host throughput and database work.
