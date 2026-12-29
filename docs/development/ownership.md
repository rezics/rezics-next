# Direct ownership workflow

The maintainer decides outcome-changing product choices and can work with owners directly or through an integrating manager.
The integrating manager coordinates priorities, capacity and cross-owner dependencies. Within their assignment,
managers and product owners at every level can [open native threads](delivery.md#before-assigning-work)
directly. Whoever opens one manages it and owns its contribution to the parent outcome. Escalate
conflicts and work beyond that authority through the [dispatching manager](delivery.md#worker-questions).

## Owner communication

Send decisions, evidence and blockers to the affected owner. Include options and a recommendation for cross-owner
conflicts. Route [worker questions](delivery.md#worker-questions) through the dispatching manager.
Keep routine progress and completion evidence in the owner record. The integrating manager reports project
status on request. Pause only the operation that needs a decision, approval, dependency or clearance under an
existing safety, tool, release or authority rule.

## From brief to delivery

1. Assign one owner the outcome, constraints, acceptance and relevant contracts. Keep follow-ups in the same
   session and worktree until the assignment closes. The owner chooses the approach and keeps one integration writer.
2. The owner inspects relevant references and records useful patterns, rejected options and access limits. Before
   implementing a user-facing redesign, share desktop and mobile proposals covering section purpose, data sources
   and empty states. Use real output for native proof. [Reference browser hygiene](#reference-browser-hygiene)
3. When changing how data is found, updated or published, follow the
   [complete caller](../architecture/scale.md#bounded-operations) before choosing the algorithm.
   In the owner's existing cost entry, identify the first failing input, the work before and
   after the change, and [whether it keeps up](../architecture/scale.md#can-the-algorithm-keep-up).
   Reuse unchanged decisions and evidence. Use a separate session for complex mathematical modeling.
   Fix infeasible bounds at their source. Changing a release promise needs a maintainer decision.
4. Choose [effort by task](efficiency.md#operating-discipline). The owner may delegate bounded slices to native
   subagents with disjoint write paths in the unit worktree and remains responsible for integration.
5. Follow [maximum efficiency mode](delivery.md#maximum-efficiency-mode) for the handoff. Record the integration
   and publication revisions and any observed blocker. [Acceptance phases](delivery.md#implementation-and-acceptance)

## Carry research forward

Before closing a research-backed milestone, record the question, sourced evidence, ruled-out options and unknowns.
Put adopted decisions and their evidence links in the owner document. The next owner starts there and checks what has
changed or remains open. Keep raw runs in local state. [Research records](documentation.md#research)

## Frontend previews

When a preview is requested, demonstrate the implemented Storybook story with `go-task screenshots` or a verified preview link. Mark fixture
data and check desktop and mobile states. Handle compatible Storybook upgrades independently of the demo.

## Reference browser hygiene

Follow the [interactive browser setup](README.md#interactive-browser) for external references. Inspect relevant
views at target desktop and phone sizes. Distinguish observations from assumptions. For a blocked reference,
send the coordinator the site and exact tab for takeover and continue with accessible references.

## Continuation after a checkpoint

For active work, record the owner, revision, evidence and next source or acceptance step. For a blocker, name
the dependency, its owner and the observation that clears it. Send counterexamples to the decision owner.

## Task completion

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
controls. [Worker questions](delivery.md#worker-questions)
