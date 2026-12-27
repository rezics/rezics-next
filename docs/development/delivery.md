# Delivery

Start from the maintainer’s request, [product area](../areas/README.md), current owner contract
and available evidence. One manager owns integration. Each independent outcome has an owner.

## Maximum efficiency mode

This is the default for development on `dev`. It takes precedence over routine development checklists.

- [Discuss open outcomes](#before-assigning-work) and parallelize [independent journeys](#parallel-ownership).
  The manager resolves routine decisions, handles small shared edits and integrates ready commits manually
  while other owners continue.
- [Reuse the decision](#reuse-a-decision) and investigate the uncertainty that could change the fix.
- Skip separate checks for the [Handbook tool](../../apps/handbook/README.md#tool-application).
- For interface design, rendering alternatives, inspecting the actual images and using the changed interaction
  are [part of authorship](interface-review.md). Schedule them with the journey. Keep unrelated browser sweeps
  and release checks out of the merge path.
- If the change can be merged manually, merge it without tests. Skip routine tests, typechecks, builds,
  browser sweeps and benchmarks both before and after integration. Never queue a catch-up run for a skipped
  check. Retire redundant pending requests you own before they start.
- Run a diagnostic only when an observed failure blocks work, such as an application that cannot start,
  a Storybook compilation failure or a blocked publication. Use existing errors first. One owner reproduces
  only what is missing, fixes the cause and confirms the failing operation. Stop there.
- Record the revision and mark untested work as untested. Keep release qualification and publication authority
  separate from source integration.

## Reuse a decision

`bun run guide --path <file>` finds nearby documents and examples, even for a new file.
Try `bun run guide --path services/kernel/src/search/discovery.ts`. The
[architecture map](../architecture/README.md) names engineering owners and public entries.
The [product area](../areas/README.md) can differ, as in [Library](../../apps/web/src/library/README.md).
Add an interface task or search by task alone, for example `bun run guide pagination`.

Read the rule and follow a real caller. State the assumption that makes the example fit.
Resolve contradictions with the owner. When assumptions change, update rules and examples
together. Separate observations from inferences.

When agents repeat a mistake, search with the words in the brief. Fix the first misleading
step. Improve a hard-to-find entry, expose common behavior through a public API or explain
a necessary exception at its owner. Remove misleading examples, exports and checks.
Enforce mechanically only what a tool can recognize without inferring intent.

Try the original wording without solution hints. For independent work, observe a fresh
owner's first approach before diagnostics or review. Improve the source that misled them
and reuse the result. No standing review stage is needed.

Keep the smallest useful record. The [Collection test](../../services/kernel/test/library/collections.test.ts)
removes one of two entries for the same Subject and checks which survives.
Preserve a non-obvious reason near the code or in the cross-product owner document,
including what would change the decision. Link to the rule or
[focused test](verification.md#test-value) when one is needed.

## Before assigning work

Follow a discovery that could change what is worth doing next. Managers and owners
can reorder work within scope. If a higher priority would displace an agreed outcome, tell the
responsible manager what would slip and why.

Before opening a native thread, ask what the other person could own after the first reply.
If you would both read the same evidence to answer the same question, investigate once here.
Take a problem in another area to its active owner. If it needs independent follow-through and
has no owner, open a thread for it now. Share the evidence you have and keep advancing the
independent part of the assignment.

For example, while building a shared review section you discover that authors struggle to find
their own reviews. The Ratings owner can pursue that problem while you finish the shared controls.
If you already own Ratings, follow writing, finding, editing and withdrawing the review yourself.
The same author may have reviewed the same book both globally and in a reading group.

Assign directly when the intended result is clear. Otherwise start with what someone is trying to
do and the moment that raised the question. Share the example, real constraints and what you suspect.
Ask what the owner would change, if anything, and why. Leave room to overturn your interpretation.
The owner investigates, replies and stops. Hold implementation and further delegation
for that issue.

Read each full reply as it arrives. If an assumption could change the decision, bring
a concrete case back to the same owner. For example, “Can I share my progress on one book while
keeping another private?” distinguishes a single switch from visibility on each record. If the
disagreement is visual, compare the same content in both layouts. Stop asking when the choice is clear.

Decide whether to drop, defer, investigate or [assign the work](#visible-dispatch-and-continuity).
Carry forward the outcome, what must stay possible and any boundary that changed. Removing a permanent
spoiler icon can still leave a hint on hover and keyboard focus. [Keep only the useful decision](#reuse-a-decision).
A bounded change can finish in one turn. Keep ongoing work with its owner and preserve the next decision across turns.

## Parallel ownership

For ongoing product work, keep a named owner for each active product area across batches. Give them the
user's goal, product decisions, the real constraints and a starting point. They choose priorities, direct
independent work in their area, fix shared causes and follow through on every affected journey. Send
only unresolved dependencies, conflicts and decisions requiring the manager's input directly.
Record ready revisions, evidence, limits and publication needs once in the shared journey journal.
The manager reads it during integration. Skip progress pings and duplicate completion messages. Reuse the same
owner for the next issue in the area. Distinguish requirements from
suggestions. The owner can replace the proposed design, remove steps or supply a missing capability when
the user's path calls for it. They own affected callers, fixtures, stories and guidance through integration.

- Split when another owner can finish a distinct outcome independently. Where several routes share a cause,
  assign the shared contract and its integration to one person. Agree on the interface before callers diverge.
- Group sampled pages by the decisions a user makes. Keep the entry point, action, resulting state and
  return together. For example, the same owner decides where to offer a review, how to rate while writing
  and what the reader sees on return. If two owners keep waiting for each other's decisions, reunite the work.
- In an ongoing area, keep the next consequential user problem in the existing journey journal. Choose it
  from observed friction, missed routes or an unresolved consequence of the current change. When a change
  is ready, hand off its exact commit and continue unfinished work on the same outcome. The manager integrates
  that commit while the owner works ahead. Leave handed-off history intact and agree before retiring the checkout.
- When a dependency blocks one path, continue independent work. If the area has no useful work left,
  return the slot with the remaining uncertainty. Route new findings to the original owner.
- For a site-wide cleanup, inventory the actual entry points. Trace repeated components to every relevant
  placement. Review ordinary populated pages first, then narrow layouts, missing data, access changes and
  failure recovery. Delete obsolete behavior, strings, examples and tests together.
- The journey owner decides acceptance. Hand off the revision, observed outcome, supporting evidence,
  limits and any dependency on another change. Reuse the existing journal. A single handoff suffices.
  Managers integrate accepted changes without replaying the owner's work. Review how the combined source
  connects at changed boundaries. Return specific gaps to the same owner with the expected outcome.
  [Interface acceptance](interface-review.md#ownership-and-independent-critique) · [Release qualification](release.md)

For example, one owner follows a work from a Home card to its page, image viewer and return. A second can own
collection selection, detail and cover editing. Both use the same image credit renderer. The manager reviews
the combined behavior and handles shared translations. Send [questions](#worker-questions) to that manager.

## Visible dispatch and continuity

Send the [outcome](feature-design.md#complete-a-capability), the useful starting point and any constraints
or overlaps that change the work. For [visual work](interface-review.md#product-owner-brief) give the ordinary
entry point. The manager owns coordination and integration. Product owners decide implementation and acceptance.

Omit standing instructions, workflow reminders and skill lists already available to the worker. Keep checkout,
revision and [contact details](#worker-questions) with the assignment. On follow-up send only what changed
and what remains.

Use a subagent for a bounded independent contribution. For [ongoing ownership](#before-assigning-work),
independent maintainer tracking or a dedicated desktop session, use a native chat. Continue with the
same owner in that conversation when a discussion becomes an assignment.

Record the user journey, owner, write boundary, source revision or check receipt, and next observable acceptance.
Set concurrency by independent outcomes and available capacity. Count active writers from current source and
check evidence.
[Routed profiles](efficiency.md#operating-discipline)

Before releasing a worker with unfinished work, [hand off the next step](ownership.md#continuation-after-a-checkpoint).
Close completed worktrees independently of the product assignment. Keep the current priorities, decisions
and next open issue with the product owner across worktrees.

## Worker questions

The top-level manager owns communication with the maintainer. Apply this rule to native chats, subagents,
research, review and verification, including follow-ups and handoffs. Visibility gives the maintainer a way
to follow work. Route decisions back through the manager who dispatched each worker.

Supply the contact and fallback once per assignment, inline or through a reachable assignment record.
For a native chat, give the manager's host and thread for `send_message_to_thread` and the agreed private
handoff path. For a subagent, the parent channel and worker result supply both. Keep live identifiers
out of tracked files. Reuse a working route until it changes.

Workers send unresolved questions, approval requests and blockers to their manager. Never prompt the
maintainer from a worker chat, tool or final reply. If the manager is unreachable, leave the decision
in the agreed return path. Wait for required approval before the affected action and continue independent
work. Include the impact, relevant evidence and a recommendation. Coordinate technical facts directly with peers.

The manager checks both channels, resolves routine questions, groups duplicates and sends the answer to all
affected workers. A delegated manager escalates to its own parent. Only the top-level manager asks for a
decision or approval that still requires the maintainer. Passing a request up the chain grants no permission.
If the maintainer contacts a worker directly, answer that request and return subsequent decisions to the manager.

## Release progress

When asked for release status, report outstanding backend and frontend outcomes with their owners and smallest
decisive checks. Distinguish a missing API from a defect in its consumer. Report the pinned candidate and its [release time
remaining](release.md#candidate-and-time-budget) separately from source progress on `dev`.

## Direct source integration

The manager reviews the combined diff under [maximum efficiency mode](#maximum-efficiency-mode). Preserve target
history, source identity and both sides' required behavior. Resolve conflicts in the owner module. An unresolved
merge stops only dependent ref publication. Product, urgent, stabilize, specification and verification-source work
can continue on `dev` while a release is qualified or repaired. Follow [checkout discipline](#checkout-and-landing-discipline).

For each changed behavior, [review the nearest coverage](verification.md#test-value) against current `dev`
and the other handoffs. Resolve duplicate cases and fixture setup across owners in the combined diff.
Preserve product contracts, authorization, money invariants and production input validation.
Route observed blockers to the owner while unrelated landings continue. The publisher qualifies and advances
the pinned release independently. Behind platform grants, choose evidence by impact on shared behavior and granted users.
[Public exposure](../scope.md) follows its own scope rules.

## Implementation and acceptance

Name the observable outcome and acceptance owner before assigning work. Record requirements
in [capability evidence](verification.md#capability-evidence). Integrate the change and hand
remaining evidence to its owner. A worker waiting on a remote check takes independent work or
returns the slot. Track [release qualification](release.md) separately.

Identify the revision, reached assertions, missing evidence and first actionable failure.
Send defects to the product, fixture or runner owner. Preserve usable work and resolve
cross-owner decisions through the manager.

A workaround can restore service. Closing the repair requires a demonstrated cause, an owner
fix and evidence that distinguishes the failing and corrected behavior. Reuse a matching
baseline receipt. For tool failures follow the [incident method](efficiency.md#incident-method)
through the next comparable run. Record lasting guidance at the owner and keep any missing
proof open with its next check. This acceptance work adds no pre-merge gate.

## Brief preflight

Name the outcome, owner contract, write boundary, manager and return path. For growing data
include the [case that outgrows one step](../architecture.md#bounded-operations) for the actual
caller. Share decisive constraints and gaps. Put future work in the [task index](tasks/README.md).

## Skill instructions

Use the installed skill for applicable work. Run documented skill commands with launchers from the
skill directory. On launcher failure, use its documented fallback, keep source and valid evidence, and fix product defects.

If an instruction causes failure, correct its owner document and active brief in the same turn. Preserve archived
attempts, link later briefs to the owner and verify wording against the installed skill. Report when the change lands
and when existing workers receive it.

## Checkout and landing discipline

Follow the [worktree lifecycle](../../CONTRIBUTING.md#worktree-lifecycle) from current `dev`.
An owner hands off a clean commit to the integrating manager. Review existing changes on both sides,
resolve shared files once, and include any new upstream work before closeout. Use
`bun run worktree:finish <task-branch>` for the reviewed tip. Keep unrelated worktrees and user
changes intact. Follow [release qualification](release.md) for a separately authorized release.
