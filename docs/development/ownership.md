# Direct ownership workflow

The maintainer decides outcome-changing product choices and can work with owners directly or through a Supermanager.
The Supermanager coordinates dispatch, evidence and cross-owner dependencies. Each owner runs their Goal, chooses
the path to acceptance and collaborates directly. Reuse a visible session only during its active assignment.

Route new project worker sessions through the maintainer's designated Supermanager session. Start a new assignment
with its own authority. Bounded research may use temporary native subagents directly.

## Owner communication

Send decisions, evidence and blockers to the affected owner. Include options and a recommendation for cross-owner
conflicts. Route [worker questions](delivery.md#worker-questions) through the dispatching manager.
Keep routine progress and completion evidence in the owner record. The Supermanager reports project
status on request. Pause only the operation that needs a decision, approval, dependency or clearance under an
existing safety, tool, release or authority rule.

## From brief to delivery

1. Assign one owner the outcome, constraints, acceptance and relevant contracts. Keep follow-ups in the same
   session and worktree until the assignment closes. The owner chooses the approach and keeps one integration writer.
2. The owner inspects relevant references and records useful patterns, rejected options and access limits. Before
   implementing a user-facing redesign, share desktop and mobile proposals covering section purpose, data sources
   and empty states. Use real output for native proof. [Reference browser hygiene](#reference-browser-hygiene)
3. Use a separate session for complex mathematical modeling. Specify workloads, correctness, assumptions,
   resource bounds and a falsifiable performance budget. If the bound misses the target, revise the model, scope or
   target. If implementation misses a feasible bound, find the engineering cause and preserve correctness.
4. Choose [effort by task](efficiency.md#operating-discipline). The owner may delegate bounded slices to native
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

For active work, record the owner, revision, evidence and next source or acceptance step. For a blocker, name
the dependency, its owner and the observation that clears it. Send counterexamples to the decision owner.

## Goal queue and completion

Use the [task index](tasks/README.md) for new assignments. On retirement, preserve accepted results in the
owner record and distill any remaining outcome into a fresh brief. Drop duplicate, superseded and cancelled
requests. Keep unknown check results with their original receipts. A new task receives its own identity and
verification. Do not reconnect a retired thread, reuse its grants or import its retry queue.

## Worktree lifecycle

Follow [CONTRIBUTING](../../CONTRIBUTING.md#worktree-lifecycle).

## Local Codex launch permissions

Use the requested Full Access profile for ordinary owner sessions on the maintainer's workstation. Keep explicit
read-only work and enforced security boundaries. Use the desktop permission selector or an authorized connection to
the same app server.

Set the approved profile for the new thread and verify effective permissions on its first turn. Report unavailable
controls. [Goal coordination](supermanager.md)
