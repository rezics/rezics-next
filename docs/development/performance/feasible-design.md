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

## One architecture worth trying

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
