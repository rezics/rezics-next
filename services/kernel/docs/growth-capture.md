# Attribute SQL to a growth check

Trace a single run from [the operation](growth-design.md#prepare-and-measure) to the
[verdict](growth-verdicts.md). Keep each execution, backend and database distinct.
Use the [shared capture budget](../performance-contract.md#native-growth-capture-memory)
when estimating the evidence a native call can produce.

## Choose a capture mode

Use the public API in [growth.ts](../test/support/growth.ts).

- A raw `capture` keeps native notices and their plans. Choose it to inspect every tree
  or [combine databases](#combine-databases). Set `includeBackends` to record backend PIDs
  on statements and plans and count [foreground checkout attempts](growth-verdicts.md#counted-units).
  `checkGrowth` requests these for measured operations.
- `captureWithFoldedCost` or `captureMode: 'cost-folded'` runs the same complete caller and
  returns `CostFoldedCapture`. [Folding](../test/support/growth-cost-fold.ts) retains bounded
  occurrence costs and provenance. Each processed notice releases its reserved bytes and
  tree occupancy. This permits many nested deletes within one operation.
- In folded mode use `retainForegroundPlan` for specific native Query Text. Each selected
  tree stays fully charged. `retainedForegroundPlans` includes its document, notice and
  wire occurrence indexes, exact client SQL and backend PID where available. This is useful
  for an [access-path assertion](growth-design.md#check-the-access-path). Admission rejects
  `aggregateCaptures` with folded mode.

## Measure the actual session

[Instrumented connections](../test/support/growth-capture.ts) from `pool` and `openPool` pin
`max_parallel_workers_per_gather = 0`, `jit = off`, `work_mem = 4MB`, `random_page_cost = 4`,
`effective_cache_size = 4GB`, `effective_io_concurrency = 16` and `default_statistics_target = 100`.
This removes dependence on available parallel workers and container-specific planner defaults.
An isolated test can issue `SET LOCAL`. Reserve `admin` for setup and independent assertions.

`auto_explain` records JSON plans with analysis and buffers during capture. Warm-up and
preparation skip nested notices carrying a PostgreSQL context. Seeding runs without explaining.
[SQL classification](checks.md#classify-sql-and-aggregate-repetitions) invalidates cached settings
on commit, full rollback or rollback to a savepoint, even with leading comments. The next
statement reasserts explaining. Prepared text is classified once resolved. Include bounded
unique-index lookups for foreign-key existence probes in derivations even where PostgreSQL
omits them from plans.

## Follow one execution

1. At wire dispatch, assign an occurrence to one client execution, including a failed one.
   The boundary is `Connection.query` for simple SQL and Parse or Bind/Execute for extended
   queries, including prepared reuse.
2. Keep the producer through `ReadyForQuery`. Nested trigger and function plans belong to
   the dispatched execution even when their Query Text matches another queued statement.
   Completion order cannot transfer ownership. Queue and notice processing are linear.
   Outstanding queries bound pending wire state per client.
3. Use `occurrenceRepetitions` in [the report](../test/support/growth-report.ts) to audit
   each attempt on each side. `statementRepetitions` groups matching foreground SQL.
   With `planStatements`, charge each included plan to its owner's client statement.
   An undefined owner stays ungrouped. Without that array, grouping falls back to Query Text.
   Grouped totals can differ from capture totals through catalogue or background inclusion.
4. A failed statement counts once and records its SQLSTATE in `statementErrors` or
   `backgroundStatementErrors`. PostgreSQL provides no plan for the failure. Leave its
   rows and blocks unestimated. Keep completed work from the same aborted attempt.
5. [Drain](../test/support/growth-capture-drain.ts) registered queries, connection setup
   and nested captures before restoring attribution, even on failure. Include work added
   while draining. Preserve [incomplete evidence](growth-profiles.md#record-an-incomplete-capture)
   if cleanup fails.

## Combine databases

A database allows one active measured capture. Same-database nesting fails before the child
callback runs. A warm-up permits nested captures within that warm-up and cannot replace an
active measured capture. Different databases allow nested captures.

Have `aggregateCaptures` return every native capture, including the primary.
[Composition](../test/support/growth-composed-capture.ts) derives the costed aggregate through
[mergeGrowthCaptures](../test/support/growth-capture-merge.ts). A replacement aggregate that
drops or changes statements, plans, bytes or attribution fails. Unlisted secondary work is
undetectable. Capture all participating pools explicitly.

[Parallel evidence](../test/support/growth-capture-evidence.ts) must be dense and length-aligned
where supplied. Rebase owner indexes, preserve unowned plans and concatenate `planDatabases`
and other parallel evidence. Omit an optional array if every capture omitted it. Compare backend
IDs only where both are known. Treat database names as labels.

Write discovery keeps the physical database, schema and relation from each admitted plan.
A `ModifyTable` needs a Relation Name. Missing Schema means `public`. Deduplicate exact
identities, quote each part separately and use structured identities when a string would
contain quotes or multiple dots. Avoid guessing identifiers from SQL.

## Understand a reported cost

[Plan traversal](../test/support/growth-plan-walk.ts) rejects cycles, sparse or invalid child
collections and malformed documents at the failing path. Each child collection must fit
the remaining node allowance before descent. Costs and diagnostics use the same traversal
session and [plan projection](../test/support/growth-cost.ts).

[CTE accounting](../test/support/growth-cte-cost.ts) matches producers and scans within nested
scopes. When the relationship is ambiguous, keep producer blocks and explain the unmatched
plan paths in `Cost.limitations`. Preserve notes per repetition and in the scale union.
Violations identify the producing scale and repetition. Background notes include plan index
and a statement occurrence where known. Excluded plans add no notes. Limitations provide
context only and leave eligibility, totals, verdicts and calibration unchanged.

Count client payload separately on each side.

| Direction | Charge                                                                                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request   | UTF-8 SQL on each unnamed send or first preparation of a named statement on a connection. Add each node-postgres prepared parameter by UTF-8 bytes for strings or length for buffers. Null and undefined cost zero. |
| Response  | Count field payloads before type parsing. Null costs zero, `bytea` (OID 17) costs decoded length and other text fields cost UTF-8 length.                                                                           |

Exclude command tags, notices, explaining output and harness SET statements.

## Separate background and catalogue work

The operation's async context owns foreground work. A DBOS workflow needs an associated
start from that context. ID spelling cannot establish that relationship. Scheduled starts,
their children and outside loops remain background.

- Report background statement counts against elapsed time. Compare rows and blocks for
  each bounded statement to its first observation at later scales with default constant
  slack. Skip missing executions.
- Within each occurrence sum included plans by statement identity, then take the largest
  occurrence total. Keep nested trigger and function identities separate from inclusive
  parents. Without `backgroundPlanStatements`, conservatively sum by text as one execution.
- Report statements reading only DBOS system tables without bounding their row or block
  growth. The fixture does not grow system history. Check that history under retention.
- Count catalogue-only statements. For Reylo probes selecting `fresh_table`, `fresh_column`
  and `fresh_type` allow one per distinct non-catalogue SQL text and attributed backend
  per 60-second cache window. Without backend IDs use one group. Other catalogue-only
  statements get one allowance per distinct non-catalogue query text. Charge any statement
  also reading data in full.
