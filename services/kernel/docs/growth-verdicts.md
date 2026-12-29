# Interpret growth verdicts

Read the [measured operation](growth-design.md) and [capture attribution](growth-capture.md)
before changing a bound. A check can complete with inconclusive evidence. Read the per-metric
`verdicts` and each `GROWTH_REVIEW` line on stderr.

## Judge a series

Set `bounds` for rows, shared blocks and statements. Set `byteBounds` for `requestBytes` or
`responseBytes` where payload growth matters. Each metric has a constant, logarithmic or linear
bound. Use `series` by default.

[The classifier](../test/support/growth-model.ts) uses the running maximum. A decrease becomes
a plateau. Judge the warmed repetitions at every scale.

| Verdict      | Meaning                                                                                                                                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compatible   | The envelope of medians fits the declared family within uncertainty. Flat or decreasing work qualifies.                                                                                                                          |
| Violation    | Even the envelope allowed by the distribution-free median intervals, widened by uncertainty, cannot fit. With five repetitions the interval spans their minimum and maximum. An established violation raises `GrowthBoundError`. |
| Inconclusive | The evidence cannot resolve growth. The verdict appears in the report and on stderr without blocking the change. Retain it for performance review.                                                                               |

[Series uncertainty](../test/support/growth-uncertainty.ts) for rows is 22, for blocks the
larger of 9 or 3% of the median, and for statements zero. The same values apply to the shadow
series. See the [calibration evidence](../../../docs/research/engineering/growth-calibration.md).
For either byte metric use the greater of the declared absolute and relative `slack` against the
median. Defaults are zero and 10%. That accommodates four additional bytes of integer key text
per 40-byte payload.

For logarithmic or linear block growth, set `indexProbes` to the positive number of descents
into growing indexes per operation. This admits a nondecreasing staircase from zero, gaining
at most that many blocks per consecutive transition. Derive the number from the real queries.
A constant block bound rejects the option.

[Regression arithmetic](../test/support/growth-numeric.ts) permits finite IEEE-754 rounding,
including underflow to zero, with compensated accumulation for normalized variance and covariance.
Uncertainty-factor search clips candidate interval overflow to the finite evidence range.
Reported intervals must be representable. Invalid operands and arithmetic errors propagate
with context. Evidence and summed costs still require strict validation.

## Check the evidence behind a verdict

- After four extra warm-ups per scale, examine `coldBackendExhaustion`. The harness keeps the
  observed costs and occurrences but removes the affected runs from the warmed series. Any
  scale without a warmed repetition makes every metric inconclusive with reason `backends`.
  A complete warmed subset can still fail.
- Check `settleFailures`. A settlement failure makes a blocks violation inconclusive.
- Look for SQLSTATE `40001` or `40P01`. [Retry classification](../test/support/growth-retry-verdict.ts)
  requires complete successful foreground occurrences independently establishing the same
  growth before sustaining the affected violation. Exclude even successful statements inside
  aborted transactions from that independent series. Byte violations stay inconclusive because
  per-occurrence costs lack byte attribution. Inclusive costs always retain retries.
- Check [background work](growth-capture.md#separate-background-and-catalogue-work),
  transaction attempts and counted units separately. These guards can fail even when all
  inclusive series fit.

## Audit repeated commands

Enable `attempts: { commands }` for an exact positive number of committed top-level transaction
commands per repetition. [The ledger](../test/support/growth.ts) records each backend, outcome,
SQLSTATE, occurrences and attempts per command across all repetitions. Retry frequency alone
has no growth bound.

Normally, all committed attempts must have equal statement counts across the run. An abort may
use fewer. For distinct phases on one backend add `serialStatements` with one positive safe
integer per command in commit order. A commit must consume the exact phase budget and advance
to the next phase. An abort stays within the current budget and retries that phase. Reject
trailing attempts.

For a statement observed on at least three scales, compare its most expensive successful
committed or autocommit execution at each observed scale to the row and block bounds. Keep
shorter series as diagnostics. Missing executions never supply zeroes. Mark a retry-affected
per-execution violation inconclusive where it cannot be separated.

## Counted units

Use [`counted`](../test/support/growth-counters.ts) for units such as slots.
`read(value, scale)` returns each repetition's nonnegative safe integer counts.
Measured captures supply `connections` from distinct known foreground backend
PIDs. Use `checkoutAttempts` to count foreground pool requests, including denied attempts,
unused leases and repeated acquisitions on the same PID. This counts `pool.query` once through
its underlying `connect`. A combined count needs telemetry from every participant. Neither
counter alone proves that the caller released a lease before external I/O. For the
[Books page](../test/search/growth-book-composition.test.ts), charge both counters and add
transaction controls to the data statement count.
See [filtered lists](../../../docs/capabilities/search/filtered-list-cost.md#cost) for plan counts.

- `limits` applies to every repetition at every scale. A breach names unit, scale, 1-based
  repetition, value and ceiling.
- `bounds` compares medians over each consecutive triple using the step formulas below.
  Counted slack defaults to zero.
- Admit at most 32 names, 80 UTF-8 bytes per name and 2,560 unique name bytes across
  declarations and each result before sorting or retaining. Reuse the name index for slack,
  presence checks and reporting. Extra diagnostic units may fit within this budget. Every
  declared unit needs coherent repetitions and the correct median. Missing counts cannot
  establish the bound.

## Compare three successive scales

An explicit `check.rule` can select `step` or `series`. The only default step exceptions are
[the baseline](../test/support/growth-baseline.ts). Each names a directly declared `checkGrowth`
call, test path and reason. The source check recognizes finite literal loop and conditional
choices. Rename entries with their checks. Add no entries and set no explicit rule for a listed
check. `GROWTH_RULE=series` also runs baseline checks under series. Other set values fail
configuration. A baseline check with compatible shadow rows, blocks and statements fails
until the entry is removed.

[Step comparison](../test/support/growth-bound.ts) uses three consecutive medians `a, b, c`,
the common scale ratio `r`, `d = max(b - a, 0)` and `s = max(absolute, relative × a)`.
The default absolute and relative allowances are 2 and 10% for rows, 4 and 50% for blocks,
zero and zero for statements, and zero and 10% for bytes. Except for bytes, overriding
`slack` changes only the step rule.

| Declared family | Required comparison       |
| --------------- | ------------------------- |
| Constant        | `max(b, c) - a ≤ s`       |
| Logarithmic     | `c - b ≤ 2 × d + s`       |
| Linear          | `c - b ≤ 1.5 × r × d + s` |

A failing window names the scales, observed growth and allowance. Relation and repetition
lists show up to five entries each and mark omissions. Look for statements with the largest
first-to-last increase, their values by scale, the highest-buffer node and intermittent
execution numbers. Grouping replaces literals, escaped and dollar-quoted strings and `$n`
parameters with `?`. Leading comments and quoted identifiers stay intact. Unterminated quotes,
unclosed dollar strings and backslashes in ordinary strings remain as captured.
