# Delivery efficiency

[Delivery](delivery.md#maximum-efficiency-mode) defines development on `dev`.
Use this guide to decide whether another investigation, owner or check would change the outcome.

## Output and flow

Track the useful change a reader or operator can observe, the integrated revision and the evidence for it.
Distinguish a design decision, source integration, installed acceptance and publication. A reduction in code
or a finding that rules out an approach can be the most useful outcome.

If progress stalls, follow one attempt from its last success to the first missing result.

- **An owner is waiting to start.** Give them the input they need and a writable boundary.
  Resolve overlapping edits with the other owner. Split only independent work.
- **The first failure is hard to reach.** Reuse the existing fixture and capture the earliest
  failing phase. Send a recurring setup fault to the fixture or runner owner.
- **Ready work is waiting for integration.** Review the source and land the coherent increment.
  Follow [direct source integration](delivery.md#direct-source-integration).
- **The same operation keeps running.** Identify the changed input or unresolved question.
  Reuse a comparable observation when it already answers that question.

## Costly work

Compare the best possible saving with the gap to the target. For example, removing 40 ms of query
time cannot close a two-second reading delay. Measure the work on the actual path, including background
jobs. Record the evidence that would justify revisiting a rejected option in the existing
[continuation](ownership.md#continuation-after-a-checkpoint).

Use [check placement](verification.md#check-placement) for an admitted measurement. Check the current
owner and environment before reserving capacity. Keep other independent work moving during a long run.

## Release and repair metrics

For each [release batch](release.md#candidate-and-time-budget), distinguish the time from integration
to publication from the time spent qualifying the candidate. Include holds, scope reductions and
withdrawals against the original scope. Track the first actionable failure, time to repair, repeated
physical runs, check-host occupancy, rollback and hotfixes. Compare like workloads and identify any
development capacity displaced by verification.

## Operating discipline

- Plan [complete journeys](delivery.md#parallel-ownership) under one integration owner. Estimate work
  from the decisions, consumers and risks. Keep independent outcomes separate.
- Use the [project model](../../.codex/config.toml) for new assignments and retries. Select reasoning
  effort for the task. Use the standard service tier. Fast requires maintainer permission.
- Commission [research](agent-conduct.md#research) for a named decision and consumer. Hand off the
  revision, open decision and proposed answer. A concrete counterexample can change the design.
- Check [scope](../scope.md) before starting work on a closed or deferred system. Preserve access,
  data integrity, financial controls and release evidence when simplifying a guard.
  For process checks, compare the defects actually caught with the delay they impose. Remove checks
  that repeatedly stop work the owner can repair in place. [Investigation](../research/gpt-defensive-programming-opus-5-5.md)
- Keep account settings, host configuration and private records outside the repository.

## Incident method

Preserve the original forecast and note the largest avoidable delay, its evidence and its owner.
Attribute costs only to observed work. Distinguish active implementation from preparation, diagnosis,
check waits and integration waits. A parent and its worker can describe the same physical attempt.

Have the owner try a reversible correction. Compare the next comparable outcome by time to decisive
evidence, repeated work, cost and quality. Record the intervention as unverified until measured.
Keep a proven correction in the owning procedure or tool.
