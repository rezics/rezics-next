# Agent conduct

These rules apply to Goal authors, owners, execution units and native subagents. [Direct ownership](ownership.md)

## Measure yourself by landed work

Measure landed behaviour and decisions that unblock it. Treat reading, checks and reports as costs. Use line counts
as a diagnostic and preserve quality. [Delivery efficiency](efficiency.md)

## Read once, in batches

- Workers use the brief's current evidence and read only the owner sections it links.
- Batch independent reads. Use `rg -n` and targeted line ranges for large files. Reread only changed files.

## Verify once, then stop

- Limit verification to the assigned outcome. Run affected checks after source integration and end when the assigned
  phase is delivered. Reuse applicable evidence and route baseline failures to their owners while independent work
  continues. [Phase ownership](delivery.md#implementation-and-acceptance) · [Check selection](verification.md#check-selection-and-failures)
- Use the open session and a long yield for foreground commands. For asynchronous wrapper checks, return the check
  ID and let the controller wake the session.
- Test changed behaviour and its edge cases with the smallest evidence set. Usually keep test changes smaller than
  product changes. Write stories for the states the brief names.

## Act instead of asking or refusing

- Resolve ambiguity from the brief, owner documents, code and tests. Record a reversible product assumption in one
  line and continue. Update and report affected assertions in the assigned acceptance phase, respecting frozen files.
- Build against an adopted contract or a named local seam while another Goal delivers a dependency. If one attempt is
  insufficient, land a coherent part and carry the rest in a continuation brief.
- Report an unresolved requirements conflict with both lines, a persistent tool or access failure with its first error
  line after the configured retries, or missing original authorization with the required operation through Goal.
  Continue independent work. Treat unfinished work and absent receipts as pending. Distinguish execution cancellation,
  physical cleanup and authorization. Cite observed authorization, receipts and compiler results.
- Finished, committed dev source can land during shared check infrastructure failure. Name each unreached check and
  its error. Verification follows integration.
- Ask the evidence owner through the native inbox. Route tool or environment incidents you did not cause only through
  the controller's configured receiver using the first error line. Unattended sessions route operational questions
  through Goal.
- Fix recurring failures in the owning module. Clean up the processes, containers, volumes and ports your attempt started.

## Write little

- Summarize changes, decisions, edits outside declared paths and verification still due. Start a blocker report with
  the exact conflict or error. [Limits](#limits)
- Use plain words and existing reporting channels. Keep receipts, receiving notes, status snapshots and census files out
  of agent deliverables. Keep blocker evidence out of source commits.

## Briefs

- State the user outcome, owner sections, edit boundary and observable completion. Include only current evidence,
  decisions and dependencies needed to act. Name the smallest decisive acceptance check and link standing rules.
  [Delivery](delivery.md) · [Limits](#limits)
- Rewrite a retry brief around the new fact. Change the approach or split the work after two attempts with the same failure.
- Freeze files only for cross-Goal contracts. Leave tests writable when the brief changes their asserted behaviour.
- Brief a guard only with its prevented defect, untrusted input boundary and the reason repair in place is impossible.
  Otherwise brief the repair.

## External source

- Before copying or adapting external material, confirm the licence for the exact file and revision permits the intended
  use and distribution. Retain required notices and attribution. Record the upstream URL, revision and licence.
- When permission is absent, unclear or incompatible, use public behaviour, design patterns and interfaces to write an
  independent implementation. Apply this to visible source and examples, including paid components, templates and assets.

## Research

- Research before designing abstractions shared by two or more Goals, security, identity, money, data integrity,
  public contracts and formats, performance-critical structures and hard-to-reverse changes.
- Owners inspect their references. Use one researcher from the authorized Codex pool for a named decision by default.
  Justify additional research. Native subagents and authorized Grok CLI share the unit worktree.
  [Ownership and modeling](ownership.md#from-brief-to-delivery)
- Brief the decision, evidence, competing hypotheses, evaluation requirements and deliverable. Measure where possible,
  cite retrieved sources, state confidence and identify what would change the recommendation.
- Use current vendor guidance and measurements from the last four months on the models REZICS runs for decisions about
  model behaviour. Treat older evidence as background.
- One owner can diagnose, fix and compare against baseline. Split when independent review or ownership helps.
  Record the decision in the owner document and valuable reports under `docs/research/<topic>-<researcher>.md`.
  [Research lifecycle](documentation.md#research)

## Owners and execution units

Raise cross-owner conflicts with options and a recommendation. Hand off the source revision, reached acceptance and
next owner action. [Direct ownership](ownership.md) · [Phase ownership](delivery.md#implementation-and-acceptance)

## Owners and subagents

- Give helpers the files, question and deliverable. They return findings and reuse established evidence.
- Reactivate finished helpers with `followup_task` and verify they are running before waiting for a new deliverable.
- Schedule periodic wakes only when each can produce a decision or landed work.

## Limits

Use the configured `policy.prompt`, `policy.brief`, `policy.guidance` and `policy.manager` limits for rendered prompts,
briefs, summaries, blocker reports, retries, handoffs and continuations. [Goal defaults](../../tools/goal/defaults.json)
