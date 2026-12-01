# Direct ownership workflow

The maintainer decides outcome-changing product choices and can work with owners directly or through a Supermanager.
The Supermanager coordinates dispatch, evidence and cross-owner dependencies. Each owner runs their Goal, chooses
the path to acceptance and collaborates directly. Reuse the existing owner and visible session.

Route new project worker sessions through the maintainer's designated Supermanager session. Existing Goals keep
their owners and authority. Bounded research may use temporary native subagents directly.

## Owner communication

Send useful decisions, evidence and blockers directly to the affected owner. Keep routine progress and completion
evidence in the owner record. The Supermanager reports project status on request.

## Feedback is not a gate

Design, share the plan and keep moving within scope. The coordinator shares concrete problems and supporting evidence.
Pause only the dependent operation awaiting a maintainer decision, named approval, dependency or an existing safety,
tool, release or authority gate.

## From brief to delivery

1. Assign one owner the outcome, constraints, acceptance and relevant contracts. Reuse the owner's session and
   worktree for follow-ups. The owner chooses the approach and keeps one integration writer.
2. The owner inspects relevant references and records useful patterns, rejected options and access limits. Before
   implementing a user-facing redesign, share desktop and mobile proposals covering section purpose, data sources
   and empty states. Use real output for native proof. [Reference browser hygiene](#reference-browser-hygiene)
3. Use a separate Astra session for complex mathematical modeling. Specify workloads, correctness, assumptions,
   resource bounds and a falsifiable performance budget. If the bound misses the target, revise the model, scope or
   target. If implementation misses a feasible bound, find the engineering cause and preserve correctness.
4. Use Sol for routine implementation and engineering verification. The owner may delegate bounded slices to native
   subagents with disjoint write paths in the unit worktree and remains responsible for integration.
5. Verify through the actual entry point. Record the tested revision, observed results, remaining checks and next
   owner action. Record the observed integration and publication revisions. [Acceptance phases](delivery.md#implementation-and-acceptance)

## Carry research forward

Before closing a research-backed milestone, record the question, sourced evidence, ruled-out options and unknowns.
Put adopted decisions and their evidence links in the owner document. The next owner starts there and checks what has
changed or remains open. Keep raw runs in local state. [Research records](documentation.md#research)

## Frontend previews

Demonstrate the implemented project Storybook story with `go-task screenshots` or a verified preview link. Mark fixture
data and check desktop and mobile states. Handle compatible Storybook upgrades independently of the demo.

## Reference browser hygiene

Inspect relevant pages at target desktop and phone sizes. Distinguish observations from assumptions. For a blocked
reference, tell the coordinator the site and exact browser tab so the maintainer can take over. Keep one necessary
challenge tab and continue with accessible references. Close only task-owned tabs after use.

## Continuation after a checkpoint

Before ending a turn with an open outcome, continue ready work or record its owner, trigger, evidence and exact next
step. Send counterexamples to the existing decision owner and change the next experiment. Record the
specific gate and resumption event for a blocked operation. Continue independent work. Use the existing result event
or a bounded check, and reuse pending requests.

## Goal queue and completion

Keep one project-wide index linked to adopted briefs. Each owner records the current item, status, evidence, blocker
and next ready item at state changes and before Goal completion. Maintain one bounded native Goal per active owner in
the existing visible session where supported. Advance it without waiting for another message. Coordinator follow-ups
supply evidence, constraints or decisions. Preserve the original execution authority and identify the specific blocker
if the native Goal cannot run.

At completion, record acceptance and the next ready item in one continuation event keyed by native identity.
Deduplicate repeated events. Allocate ready backlog first and retain the owner where appropriate. Open a visible owner
chat only for an independent unowned task and link it from the index.

## Worktree lifecycle

Follow [CONTRIBUTING](../../CONTRIBUTING.md#worktree-lifecycle).

## Local Codex launch permissions

Use the requested Full Access profile for ordinary owner sessions on the maintainer's workstation. Keep explicit
read-only work and enforced security boundaries. Use the desktop permission selector or an authorized connection to
the same app server.

- Set the approved profile explicitly in `thread/start`. For an existing session, use `thread/settings/update` for
  subsequent turns or specify it in an authorized `thread/resume`.
- Keep the session and Goal. Read `thread/goal/get` and use native Goal controls to resume only an ordinary paused
  Goal after its blocker clears.
- Verify effective permissions on the next admissible turn before reporting readiness. Report unavailable controls.

## Existing Goal installations

Existing manager identities, urgent grants and registered sessions retain their authorization and recovery rules.
Use these identities for registered operations and use direct ownership for staffing. Report missing authority.
[Compatibility runbook](supermanager.md)
