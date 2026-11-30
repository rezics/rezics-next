# Direct ownership workflow

The maintainer may work with owners directly or use a supermanager as the single point of contact.
Supermanager is a coordination role, not a particular assistant or an additional approval layer. The coordinator
routes work, shares evidence and decisions, reconciles cross-owner dependencies, and reports verified outcomes.
Each owner runs their own Goal, chooses how to get to acceptance, and works directly with peers. The maintainer
makes outcome-changing product decisions. Reuse the existing owner and visible session.

Route requests for new project worker sessions through the maintainer's designated Supermanager session.
This is a dispatch path, not an approval gate or a change of ownership for existing Goals. Bounded research
may still use temporary subagents directly without opening a new project worker session.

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
5. **Verify and report.** Use the actual entry point and the relevant
   [acceptance phase](delivery.md#implementation-and-acceptance). Report the revision, what passed, what was not
   run and the next owner action. The coordinator verifies what they report without gating continuation. A checked
   candidate is not a merge, and a merge is not a release.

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
resume it, and finish independent work. Use an existing completion notification or a bounded check when nobody
else is watching that event. Do not duplicate pending requests or keep sessions busy just to look active.

## Goal queue and completion

Maintain one project-wide index of outstanding outcomes, linked to adopted briefs rather than duplicating their
requirements. Each owner keeps their own current item, status, evidence, blocker, and next ready item fresh. Refresh this
record on state changes and before ending a Goal. Each active owner keeps one bounded native Goal in their
existing visible session, where supported, and advances it without waiting for another message.
Coordinator follow-ups add evidence, constraints or product decisions; they do not prescribe or authorize each step.
Preserve incomplete Goals and original execution authority. If the native Goal cannot continue, state the
specific blocker rather than reporting a chat turn as an active Goal.

Each completed Goal creates one continuation event keyed by its native identity. The owner records acceptance and the
next ready item and notifies the coordinator directly. Reconcile repeated events without redispatching. Use a bounded scheduled
check if the native completion notification is unavailable. A completion starts a new allocation decision, not
necessarily a new chat: consume the ready backlog first, keep the current owner where it fits, and open a visible
owner chat only for an independent unowned task. Send the maintainer its link. A genuine block affects only the
dependent item; no idle manager or approval relay is required.

## Worktree lifecycle

The primary checkout integrates and publishes `dev`. Start each independent assignment from the current
`origin/dev` in one named branch and linked worktree. Write source, tracked documentation and acceptance
fixtures in that checkout. Reuse it until the outcome lands. Run checks that need source isolation in a
separate checkout.

1. Read the assigned outcome, commits, staged and unstaged changes, relevant untracked files and handoff.
   Read the actual changes in their owning modules. Resolve overlaps against the current contract and bring
   every intended change into a coherent increment on `dev`. For outcomes already delivered, identify the
   covering commit and the affected entry point. Keep separate unfinished assignments in their owning
   worktree and branch, with a specific next action.
2. Integrate the whole batch locally and run the smallest relevant check before publishing `dev`. Reuse
   matching evidence. Repeat a check only when a change invalidates its result. If concurrent edits keep
   the primary checkout occupied, use an isolated integration checkout from the current `origin/dev`
   and fast-forward the primary after those edits have been integrated. Confirm the published target
   against the live Origin head.
3. Record the source, covered outcomes, published commit and focused check. Confirm that the worktree is
   clean, its evidence is still available and its owners and check processes have released it. Remove the
   worktree, its local branch and any published task branch. Retire the completed task's temporary tags,
   stashes, snapshots and recovery refs using their recorded identities. Use the expected old tip when
   deleting a ref that another writer could advance. Verify the checkout and refs are gone.

The completed outcome and its required history live on `dev`. Closure removes temporary history pointers,
including duplicate local and remote task names. Do not create a backup branch, stash, bundle, or archival
ref as a substitute for merging. Use existing archives solely to recover unfinished source and remove them
once their outcomes are published. List any work still open with its owner and next action. Preserve the
maintained release and legacy reference names.

Check transports and frozen check workspaces follow the [check custody protocol](../../scripts/README.md#trusted-check-run-settlement).
Keep check results and source disposition distinct. A source retirement record does not establish that a check ran
or passed.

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
