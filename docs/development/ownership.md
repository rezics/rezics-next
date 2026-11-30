# Direct ownership workflow

The maintainer may work with owners directly or use a supermanager as the single point of contact.
Supermanager is a coordination role, not a particular assistant or an additional approval layer. The coordinator
routes work, shares evidence and decisions, and reconciles cross-owner dependencies.
Each owner runs their own Goal, chooses how to get to acceptance, and works directly with peers. The maintainer
makes outcome-changing product decisions. Reuse the existing owner and visible session.

Route requests for new project worker sessions through the maintainer's designated Supermanager session.
This is a dispatch path, not an approval gate or a change of ownership for existing Goals. Bounded research
may still use temporary subagents directly without opening a new project worker session.

## Owner communication

Talk directly to the responsible peers for implementation, integration and acceptance. Keep routine progress,
results and completion evidence in the visible owner record.

Contact the coordinator only when it has a concrete action to take, such as allocating a shared resource,
resolving an issue the owners cannot settle, or obtaining a maintainer decision. State the action needed and link
the relevant evidence. When the maintainer asks for status, the coordinator reads current owner records and reports
the verified state.

## Feedback is not a gate

Send useful decisions, evidence, and blockers directly to the relevant peer. No coordinator acknowledgement or
sign-off is required to continue ordinary work. Design first, share the plan, then keep moving within scope.
When the coordinator sees a concrete problem, share the evidence without blocking independent work. Stop only
the step that needs an explicit maintainer decision, named approval, dependency, or existing safety, tool,
release, or authority gate.

## From brief to delivery

1. **Assign one owner.** State the user outcome, write boundary, dependencies, acceptance and known evidence.
   Brief the owner as a colleague: lead with what needs to be true, give the constraints that actually matter,
   and link prior work instead of retelling it. Let the owner choose the approach, delegate, and decide the next
   in-scope step. Do not open another session or worktree for a duplicate assignment. Keep one integration writer
   per unit.
2. **Have that owner design.** If reference sites matter, the owner opens them, inspects the relevant flows and
   records what worked, what to reject and why, and what access prevented inspection. A coordinator's summary
   does not replace this. For a user-facing redesign, write and share the desktop and mobile proposal, section
   purpose, data sources and empty states before implementing it. Sharing does not request approval.
   Do not use mock output as native proof.
3. **Model before committing to a complex design.** Use a separate Astra session for genuinely complex
   mathematical modeling or reasoning, not routine coordination. State workloads, correctness constraints,
   assumptions, resource bounds and a falsifiable performance budget. If the bound cannot meet the target,
   revise the model, scope or target. If the bound can meet it and measured behavior does not, find the
   engineering gap rather than relaxing correctness. Routine changes do not need a separate modeling session.
4. **Implement within the unit.** The owner may write directly or delegate bounded slices to native subagents.
   Use Sol for routine implementation and engineering verification. Give concurrent writers disjoint paths and
   use the unit's shared worktree. The owner integrates and remains accountable for the result.
5. **Verify and record.** Use the actual entry point and the relevant
   [acceptance phase](delivery.md#implementation-and-acceptance). Record the revision, observed results, remaining
   checks and next owner action. Record source integration and publication by their actual observed revisions.

## Carry research forward

The owner doing the work also owns the handoff. Before closing a research-backed milestone, put reusable findings
in the repository's [research records](documentation.md#research). Record the question, the evidence with sources,
what it rules in or out, and what is still unknown. Keep raw runs out of the report; a chat transcript or temporary
file is not the reference for the next owner. Put decisions actually adopted in the owning document, with a link
to the evidence. The next owner starts from that link and checks only what changed or is still missing.

## Frontend previews

Build frontend demonstrations as actual project Storybook stories. Capture the named local story with the existing
`go-task screenshots` workflow, or share a verified Storybook preview link. Keep fixture data marked; a wireframe
or unrelated snapshot is not the implemented story. Check desktop and mobile states before delivery. Upgrade the
Storybook toolchain independently when compatible, without blocking or altering the current demo.

## Reference browser hygiene

The owner directly inspects the relevant reference pages at the target desktop and phone sizes. Record what
was actually observed and separate that from assumptions. If a needed reference is blocked by a browser
verification challenge, tell the coordinator promptly with the site and the precise tab so the maintainer can take over if
needed. Keep one necessary challenge tab, continue with accessible references, and close task-owned tabs after
use. Leave the maintainer's and other owners' tabs alone.

## Continuation after a checkpoint

A finished chat turn is not necessarily a finished outcome. Before ending a turn on an open outcome, continue
any ready, in-scope step or leave the exact continuation with its responsible owner, trigger, and evidence.
If a test rules out an approach, send the counterexample to the existing decision owner with the next question;
do not restart the rejected test. If an operation is blocked, record the specific gate and what event will
resume it, and finish independent work. Use the existing result event or a bounded check when a dependent operation
needs action after the result settles. Do not duplicate pending requests or keep sessions busy just to look active.

## Goal queue and completion

Maintain one project-wide index of outstanding outcomes, linked to adopted briefs rather than duplicating their
requirements. Each owner keeps their own current item, status, evidence, blocker, and next ready item fresh. Refresh this
record on state changes and before ending a Goal. Each active owner keeps one bounded native Goal in their
existing visible session, where supported, and advances it without waiting for another message.
Coordinator follow-ups add evidence, constraints or product decisions; they do not prescribe or authorize each step.
Preserve incomplete Goals and original execution authority. If the native Goal cannot continue, state the
specific blocker rather than reporting a chat turn as an active Goal.

Each completed Goal records acceptance and the next ready item in one continuation event keyed by its native
identity. Reconcile repeated events without redispatching. When a new allocation is needed, consume the ready
backlog first, keep the current owner where it fits, and open a visible owner chat only for an independent unowned
task. Record its link in the owner index. A genuine block affects only the dependent item.

## Worktree lifecycle

See [CONTRIBUTING](../../CONTRIBUTING.md#worktree-lifecycle).

## Local Codex launch permissions

On the maintainer's local workstation, use the requested Full Access profile for ordinary owner sessions.
A local default is not proof of a session's effective profile. Use the owner's desktop permission selector or
an authorized connection to the same Codex app server:

- New local sessions: set the approved profile explicitly with `thread/start`. Existing sessions:
  use `thread/settings/update` for subsequent turns, or specify the profile in an authorized `thread/resume`.
  A follow-up message or an active-turn steer is not a permission change.
- Preserve the same session and Goal. Re-read Goal state with `thread/goal/get`; resume an ordinary paused Goal
  through the native Goal control only after its actual blocker is clear. Never revive a safety-stopped task.
- Verify the effective permission on the next admissible turn before reporting the change or counting the
  owner as ready. If the controls are unavailable, say so; do not silently launch with another profile or
  claim that an API acknowledgement applied to an already running turn.

Explicitly read-only work and enforced security boundaries retain their own rules.

## Existing Goal installations

Goal still uses terms such as `manager`, urgent grants and registered sessions for runtime identity and
authorization. These are not staffing instructions. Do not start a dedicated manager, watcher or new role
session to follow this workflow. Keep existing authority and recovery boundaries; use the
[compatibility runbook](supermanager.md) for already-registered operations, and report any required missing
authority instead of bypassing it.
