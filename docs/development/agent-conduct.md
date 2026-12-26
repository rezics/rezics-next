# Agent conduct

These rules apply to managers, owners and subagents. [Direct ownership](ownership.md)

## Assigned work

Use the brief's evidence and linked owner sections. Record reversible product assumptions briefly and refer
outcome changes to the decision owner. [Delivery efficiency](efficiency.md)

- Follow [phase ownership](delivery.md#implementation-and-acceptance) and [check selection](verification.md#check-selection-and-failures).
  Update affected assertions in the assigned acceptance phase and respect frozen files.
- Keep a foreground command in the open session. For a check running on another host, save its receipt
  and [recover the result](../../scripts/README.md) before reporting an outcome.
- Apply [test value](verification.md#test-value) to the cases you encounter while changing behaviour. Reuse
  existing evidence, close distinct gaps and clean up ineffective checks. Keep [review stories](storybook.md)
  at rest. Follow [maximum efficiency mode](delivery.md#maximum-efficiency-mode) for execution.
- Clean up the processes, containers, volumes and ports your attempt started.

## Blockers and handoff

- Route blockers through the [dispatching manager](delivery.md#worker-questions). Identify conflicting
  requirements, the first failing operation or missing authorization. Continue independent work.
- Committed dev source can land during shared check infrastructure failure. Name unreached checks and their errors.
  Missing receipts remain pending. Report cancellation, physical cleanup and authorization separately.
- Summarize changes, decisions and outstanding verification in the existing channel. Flag edits outside declared paths.
  Keep receipts, receiving notes, status snapshots and census files out of deliverables and blocker evidence
  out of source commits. [Limits](#limits) · [Continuations](ownership.md#continuation-after-a-checkpoint)

## Briefs

- [Brief the remaining outcome](delivery.md#visible-dispatch-and-continuity). Include only current evidence,
  decisions and dependencies needed to act. Name a specific check when it would resolve an open question.
  [Delivery](delivery.md) · [Limits](#limits)
- Rewrite a retry brief around the new fact. Change the approach or split the work after two attempts with the same failure.
- Freeze files only for cross-area contracts. Leave tests writable when the brief changes their asserted behaviour.
- Brief a guard only with its prevented defect, untrusted input boundary and the reason repair in place is impossible.
  Otherwise brief the repair.

## External source

- Before copying or adapting external material, confirm the licence for the exact file and revision permits the intended
  use and distribution. Retain required notices and attribution. Record the upstream URL, revision and licence.
- When permission is absent, unclear or incompatible, use public behaviour, design patterns and interfaces to write an
  independent implementation. Apply this to visible source and examples, including paid components, templates and assets.

## Research

- Research before designing abstractions shared by two or more areas, security, identity, money, data integrity,
  public contracts and formats, performance-critical structures and hard-to-reverse changes.
- Owners inspect their references. Use one researcher from the authorized Codex pool for a named decision by default.
  Justify additional research. Native subagents share the unit worktree.
  [Ownership and modeling](ownership.md#from-brief-to-delivery)
- Brief the decision, evidence, competing hypotheses, evaluation requirements and deliverable. Measure where possible,
  cite retrieved sources, state confidence and identify what would change the recommendation.
- Use current vendor guidance and measurements from the last four months on the models REZICS runs for decisions about
  model behaviour. Treat older evidence as background.
- One owner can diagnose, fix and compare against baseline. Split when independent review or ownership helps.
  Record the decision in the owner document and valuable reports under `docs/research/<topic>-<researcher>.md`.
  [Research lifecycle](documentation.md#research)

## Owners and subagents

- Keep small tasks with the parent. [Discuss open outcomes](delivery.md#before-assigning-work) and read
  the full reply before assigning implementation. Reuse active owners and [existing decisions](delivery.md#reuse-a-decision).
- Follow [visible dispatch and continuity](delivery.md#visible-dispatch-and-continuity). Managers and owners
  can open a native thread when authorized and the work needs its own owner. Give each helper the files,
  outcome and [return path](delivery.md#worker-questions). Omit standing instructions and reminders.
- Prefer `fork_turns="none"` for independent work. Use `fork_turns="all"` if reconstructing essential
  discussion would be costly. Use `followup_task` to resume an existing helper.
- Use the [project model](../../.codex/config.toml) for implementation, parallel work and review.
  Choose reasoning effort based on complexity, uncertainty and consequences. Reassess as evidence changes.

## Limits

Link the relevant owner sections. Keep worker instructions short and task-specific.
Use the [documentation budgets](../budgets.json) for tracked instructions.
