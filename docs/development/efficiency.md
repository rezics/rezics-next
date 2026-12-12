# Delivery efficiency

## Output and flow

Use the existing hourly report for development, repairs and release separately. Track accepted user journeys, landed
product additions, throughput and elapsed time. A journey is an adopted user path that passes real integrated
acceptance. Keep the published walkthrough cadence of at least every three hours where the campaign requires one.
Report remaining journeys and the finish forecast.

Measure product additions across `apps/`, `services/` and `packages/` per elapsed hour and per attributable active
coding worker-hour. Keep the denominators visible and separate. Count useful added production lines without
subtracting deletions. Exclude tests, stories, fixtures, recordings, documentation, JSON, snapshots, generated
files, verification tooling and moves or formatting without functional change. Report those work classes
separately. Keep quality, deletions that simplify the product and completed small repairs visible as outcomes.

The coding diagnostic target is 1,000 landed product lines per attributable coding worker-hour on comparable
implementation work. Treat a miss as evidence to investigate, never as a reason to pad a change. During the Web
reconstruction campaign, the existing target remains 50,000 useful Web product additions per completed UTC hour.
Count `apps/web/src/**`, `apps/auth/src/**` and `packages/ui/src/**` from the pinned `dev` revision. Report gaps in
Web attribution as unknown. Apply the [review publication cadence](storybook.md#review-publication-cadence)
and replan immediately after six hours without useful visible reconstruction delivery.

Compare time and allowance on matched task class, scope, stage and model profile. Split worker occupancy into active
writing, diagnosis, preparation, check wait, integration wait and idle capacity. Keep native and managed attempts,
retries, and parent and child usage deduplicated. Use observable source checkpoints and execution events. Label
unattributable activity unknown and keep it out of active coding time.

| Observation                                                     | Manager action                                                                                                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Little product source during acceptance while ready work exists | Restore independent coding slots from the same allowance. Reduce competing broad checks or staff their actual critical path.                 |
| Long delay to first useful source                               | Supply the first writable boundary, usable input and a focused brief. Remove unrelated reading or split only at an actual dependency.        |
| Slow repair before the first actionable failure                 | Reuse prepared inputs and capture the earliest failing phase. Route repeated setup faults to the fixture or runner owner.                    |
| Source ready but late to land                                   | Remove the queue or ownership conflict that held the coherent increment; apply direct integration.                                           |
| High active coding time for a small exact change                | Inspect a bounded sample of reads, tool steps and repeated work. Tighten the brief or compare routed profiles on matched output and quality. |

Use `goal report --flow` at the existing cadence. The existing alert targets are flow efficiency at least 40%,
oldest queue entry at most 60 minutes, landing p90 below 30 minutes and attempts per integration at most 1.5.
Use the existing hourly alarms and handle breaches the same day. Read each hourly bucket once and report
conflicting attribution as unknown. Inspect the hourly diagnostic ledger and preceding twelve-hour window at the
established cadence. Use allowance, wait requests, replacement input, compactions and acceptance failures to
identify avoidable costs.

## Make each hour useful

At the existing hourly checkpoint, record the strongest outcome per active lane: an accepted user
journey, an integrated product change with focused evidence, or a decision that rules out a costly
approach. Record the concrete evidence and what it changes. A dispatched task, rerun with unchanged
inputs, or test that never reached its assertion is not an outcome. If there is none, record the
first unreached step, time spent waiting there, its owner, and the next independently runnable action;
do not start a second worker or physical check for the same outstanding action.

Before committing to a costly approach, check whether its best case can meet the target. Use the cheapest
reversible test that can rule it out. If the evidence rules it out, note what would reopen it in the existing
[continuation](ownership.md#continuation-after-a-checkpoint) and pursue another approach within the agreed scope.

For performance, name the work removed and compare its maximum possible saving with the gap to the target.
Measure the full workload, including background work. Preserve correctness and reuse matched results until inputs,
environment or acceptance change. Run mixed acceptance when the comparison justifies the host slot.

For release, count previews separately and require populated native journeys to close their acceptance.

## Release and repair metrics

For each [release batch](release.md#candidate-and-time-budget) track time from first in-scope source integration to
verified publication and time from qualification entry to its terminal outcome. Count held, withdrawn or reduced
batches against the original scope; report the number released in 12 hours over all started batches. Record
time to first actionable failure, time from reproducing it to a qualified fix, check-host time, repeated physical
starts and cumulative agent occupancy per release. Report rollbacks and hotfixes beside speed.

Measure development during release windows too. Compare useful source and accepted development outcomes on matched
work, and report capacity diverted to verification or repair. A shorter release at the cost of stalled independent
development is a scheduling failure. Use these measures in the existing progress report.

## Daily improvement

Use existing evidence to repair the largest recurring cost. Reuse validated results and repeat work when a conflict,
changed input or missing proof changes a decision. Measure the next comparable outcome.

Price guards by defects prevented and observed attempts, time and allowance. Let owners repair mismatches in place
while preserving money, authorization, data integrity and release proof. Count distinct firings over the last seven
days and each firing's immediate next attempt. Token totals include input, including cached input, and output.
[Briefs](agent-conduct.md#briefs) · [Guard research](../research/gpt-defensive-programming-opus-5-5.md)

## Planning

- Plan [complete journeys](delivery.md#parallel-ownership) with independent owners and one integration writer.
  Estimate effort from the affected decisions, callers and risks. Use line counts for diagnostics only. A
  simplification may remove most of an implementation. Prepare the next coherent increment for the same owner.
  When a producer is missing, finish independent behavior and name the remaining dependency.
- Admit ready work in order under the 32-task limit per Goal. Count retries, released dependencies, waiting checks
  and landings. Dependency-held, urgent and control-plane tasks are exempt.
- Route broken dev type, boot and test outcomes through the manager's urgent grant. Estimate repairs and batch
  related failures by owner.
- Finish released capability rows through composed acceptance. Obtain explicit authority for proactive work in
  closed or deferred systems. [Scope](../scope.md)
- Commission research for a named decision and consumer. Use one report by default. [Research](agent-conduct.md#research)
- Hand off the revision, open decision, proposed answer and affected consumer. Co-owner review returns acceptance or
  one counterexample.

## Operating discipline

Set implementation width using ready work, observed writing, allowance and host capacity. Admit checks separately.
Keep a writer on the next independent increment during asynchronous checks. At each checkpoint restore development
capacity displaced by release. Route failures through existing events and fix recurring alarms at their owners.
[Direct source integration](delivery.md#direct-source-integration) · [Check placement](verification.md#check-placement)

Track allowance per landed outcome and useful product line by Goal, task class and profile. Use short briefs and
handoffs, build on accepted source and change the approach after equivalent failures. Follow controller retry
limits, routes and pacing. Compare profiles on matched accepted work before changing a default.

Use the [project model](../../.codex/config.toml) for every new assignment and retry. Pass it explicitly to
native App chats. Use medium effort for routine implementation and verification, low for mechanical edits,
high for design and diagnosis, and xhigh for complex contracts or failure recovery. Narrow the brief before
escalating effort. Reuse evidence and automate deterministic work.

Use bounded controller retries for capacity errors and ambiguous usage limits with fresh allowance. Use Standard Codex
tier (`serviceTier: "default"`) and obtain maintainer permission for Fast. Prefer the eligible pool with the earliest
reset when work is ready. Honor reserves, pauses and host limits. Keep account settings private.

## Incident method

When a milestone slips or work repeats, trace one attempt from its last success to the first missing result.
Use the existing progress record to identify the largest avoidable delay, its evidence and owner. Preserve the
original forecast. Attribute a delay to a model or prompt only with evidence.

Have the owner test a reversible correction. On the next comparable run, compare time to decisive evidence,
repeated work, accepted outcomes and cost, including the intervention. Keep the improvement unverified until
measured. Put proven corrections in the owning procedure or tool.
