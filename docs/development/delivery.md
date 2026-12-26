# Delivery

Start from the tracked Goal, current owner contracts and existing source and evidence. The resident owns scope and
allocation. Execution units own implementation. [Brief schema](../../tools/goal/README.md#briefs-and-routing)

## Maximum efficiency mode

This is the default for development on `dev`. It takes precedence over routine development checklists.

- [Discuss open outcomes](#before-assigning-work) and parallelize [independent journeys](#parallel-ownership).
  The manager resolves routine decisions, handles small shared edits and integrates ready commits manually
  while other owners continue.
- [Reuse the decision](#reuse-a-decision) and investigate the uncertainty that could change the fix.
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

Start from the change a caller needs. `bun run guide --path <file>` finds nearby documents, module
owners and public entries from the [architecture map](../../scripts/architecture-map.ts). It also lists
task examples in the same directory, even when the requested file is new. For example,
try `bun run guide --path services/kernel/src/search/discovery.ts`. For an interface, add the task
or search by it alone, such as `bun run guide pagination`. Read the owning rule, follow the public
entry to a real caller and check what assumption makes the example fit. A popular pattern can be stale.
If the rule and the implementation disagree, resolve that difference with the owner.

When agents repeat a mistake, trace the first plausible wrong turn. Search with the words in the brief.
If the right entry is hard to find, improve its name or the existing guide. If the caller must reconstruct
the same behavior from parts, move that behavior behind the public API and make the usual case easy to
express. Keep product decisions with their owners. Put a necessary exception where its constraint applies.
Remove misleading exports, examples and checks in the same change. Reserve mechanical enforcement for
boundaries that can be recognized without guessing the user's intent.

For a recurring mistake, try an ordinary case with the original task wording and no solution hints.
When independent work is warranted, give a fresh owner the outcome and look at the first approach before
diagnostics or review steer it. If the approach is still wrong, improve the source that directed it there.
Reuse the result across callers. This is a way to investigate the cause, with no standing review stage.

Keep the smallest useful record. A constraint or [focused behavior test](verification.md#test-value)
can carry the result. For example, the [Collection test](../../services/kernel/test/library/collections.test.ts)
removes one of two entries for the same Subject and checks which survives. Keep a non-obvious reason beside
the code or, for a cross-product choice, in the owning document with the condition that would change it.
Link to that source. Skip extra records when the change explains itself.

## Before assigning work

During a Goal, follow a discovery that could change what is worth doing next. Managers and owners
can reorder work within scope. If a higher priority would displace an agreed outcome, tell the
responsible manager what would slip and why.

Before opening a native thread, ask what the other person could own after the first reply.
If you would both read the same evidence to answer the same question, investigate once here.
Take a problem in another area to its active owner. If it needs independent follow-through and
has no owner, open a thread for it now. Share the evidence you have and keep advancing the
independent part of your Goal.

For example, while building a shared review section you discover that authors struggle to find
their own reviews. The Ratings owner can pursue that problem while you finish the shared controls.
If you already own Ratings, follow writing, finding, editing and withdrawing the review yourself.
The same author may have reviewed the same book both globally and in a reading group.

Assign directly when the intended result is clear. Otherwise start with what someone is trying to
do and the moment that raised the question. Share the example, real constraints and what you suspect.
Ask what the owner would change, if anything, and why. Leave room to overturn your interpretation.
The owner investigates, replies and stops. Hold implementation, further delegation and Goal creation
for that issue. [Parallel discussion cases](../research/parallel-discussions-codex.md)

Read each full reply as it arrives. If an assumption could change the decision, bring
a concrete case back to the same owner. For example, “Can I share my progress on one book while
keeping another private?” distinguishes a single switch from visibility on each record. If the
disagreement is visual, compare the same content in both layouts. Stop asking when the choice is clear.

Decide whether to drop, defer, investigate or [assign the work](#visible-dispatch-and-continuity).
Carry forward the outcome, what must stay possible and any boundary that changed. Removing a permanent
spoiler icon can still leave a hint on hover and keyboard focus. [Keep only the useful decision](#reuse-a-decision).
A bounded change can finish in one turn. Use a [chat Goal](supermanager.md#scheduling-and-progress)
when work needs to persist across turns.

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
  Follow [Goal scheduling](supermanager.md#scheduling-and-progress) for new outcomes and closeout.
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
can continue on `dev` while a release is qualified or repaired. Target-specific control-plane publication follows
[checkout discipline](#checkout-and-landing-discipline).

For each changed behavior, [review the nearest coverage](verification.md#test-value) against current `dev`
and the other handoffs. Resolve duplicate cases and fixture setup across owners in the combined diff.
Preserve product contracts, authorization, money invariants and production input validation.
Route observed blockers to the owner while unrelated landings continue. The publisher qualifies and advances
the pinned release independently. Behind platform grants, choose evidence by impact on shared behavior and granted users.
[Public exposure](../scope.md) follows its own scope rules.

## Implementation and acceptance

Before allocating an increment, name its observable source outcome and acceptance owner.
Record feature and interface requirements in the [capability evidence](verification.md#capability-evidence).
A source assignment ends after integration and a handoff of outstanding evidence to its owner.
A worker waiting on a remote check takes ready independent work or returns the
slot. A Goal stays open until its adopted outcomes meet [release qualification](release.md).

Verification reports reached assertions, unavailable evidence and the first actionable failure on an identified
revision. Route product, fixture and runner defects to their owners. Preserve usable source and evidence on either
side of a failure. The resident resolves genuine cross-owner decisions.

A workaround can restore service but does not close a repair. Confirm the cause against the failing path, fix it
at the owning boundary, and preserve the smallest reusable regression check in that owner’s repository module.
The check must distinguish the failing behavior from the corrected behavior; reuse a matching baseline receipt
instead of rerunning it. For a delivery or test-runner failure, fix the owning tool or procedure and verify the
next comparable run, following the [incident method](efficiency.md#incident-method). Put any durable explanation
in the existing owner contract, not just a task transcript. If cause, preventive change, or proof is missing,
keep that part open with its owner and next decisive check. This is an acceptance rule, not a new premerge gate.

## Source batches

Size each increment for independent integration. Before coding, state the invariant, owner, transitions, partial
failure, retry behaviour and growth cost. Use shared contracts. Scope acceptance to the change.
[Phase ownership](#implementation-and-acceptance) · [Sizing](efficiency.md#planning)

Keep ready increments for available writers. In each brief, name the installed interfaces, write boundary and useful
work available if a dependency is held. Around ten minutes after launch, check for a coherent diff, new commit or
decision that unblocks writing. Count new product code separately from imported commits, generated output, tests and
uncommitted changes. When evidence is missing, find the first blocker and fix the brief or admission, advance
independent work or record the blocked operation's next step. Reuse existing progress events.
[Direct source integration](#direct-source-integration)

Use native subagents for bounded implementation, review or verification. Give each a concrete deliverable and
only the necessary files. Keep advice read-only and concurrent writes disjoint. Select the intended helper profile
when required. The parent keeps advancing independent work, owns integration and cross-journey acceptance,
and records the useful result in the visible chat. Use managed capacity, allowance and check-host admission.
[Direct ownership](ownership.md#from-brief-to-delivery)

## Brief preflight

On dev, the product worker checks concrete brief premises against its base before design. The responsible owner
checks control-plane, stabilize-target and verification briefs before dispatch or reshape, within existing authority.
Verify:

- paths, counts, package owners, exports, fixtures, Storybook locations and code dependencies on the recorded base;
- acceptance against current contracts, the [nearest existing case](verification.md#test-value) for each
  changed behavior and the specific gap behind any proposed test;
- risk areas against paths and target in parsed metadata;
- skill reads and commands against the installed skill. [Skill instructions](#skill-instructions)
- `after` with `afterSource` only for indispensable unlanded implementation, linked to its Goal contract;
- the defect, boundary and repair rationale for each guard. [Agent conduct](agent-conduct.md#briefs)

Report incorrect premises and build on observed source. Prepare briefs while workers write. A held brief names the
first writable boundary, missing dependency, owner, release condition and affected portion. Dispatch a coherent slice
against an installed or adopted contract. Defer only dependent binding, activation or checks. Record reversible
assumptions and preserve authorization, money, data integrity and acceptance. Label temporary adapters and mocks.

Use declared paths to guide scope and let overlapping work proceed through rebase or direct integration. Treat shared
files, review and check scheduling as coordination. Prefer the oldest ready dependency, confirm current task state
before changing it and preserve live attempts with unchanged contracts.
[Integration mechanics](../../tools/goal/README.md#integration-promotion-culprit-isolation-and-attempt-fencing)

Name assertions affected by behaviour changes and update them in assigned acceptance. Repair conflicting checks at the
smallest boundary and report why. Coordinate minimal adjacent edits with the risk owner and cover affected checks.
Agree shared interfaces and update consumers and fixtures.

## Skill instructions

Use the installed skill for applicable work. Run documented skill commands with launchers from the
skill directory. On launcher failure, use its documented fallback, keep source and valid evidence, and fix product defects.

If an instruction causes failure, correct its owner document and active brief in the same turn. Preserve archived
attempts, link later briefs to the owner and verify wording against the installed skill. Report when the change lands
and when existing workers receive it.

## Checkout and landing discipline

Any change under `tools/goal/` is a control-plane task that lands on `main`, where the control plane runs. Put companion
changes outside `tools/goal/` in a separate task targeting `dev`; integrating a control-plane change only into `dev`
does not make it live. Follow the [control-plane landing mechanics](../../tools/goal/README.md#integration-promotion-culprit-isolation-and-attempt-fencing).

Use the [contribution workflow](../../CONTRIBUTING.md#worktree-lifecycle) for worktrees and cleanup.
Keep ongoing benchmark work on a named branch. Follow [temporary checkout cleanup](../../CONTRIBUTING.md#temporary-checkouts)
for isolated runs and record any remaining holds at task closeout.
Address Git operations explicitly to the assigned worktree and preserve other writers' unfinished changes.
[Direct source integration](#direct-source-integration) owns source merging. The controller retains promotion;
publication keeps its existing owner. Ref updates preserve the current head and peers' required changes.

Role boundaries and allocation are in [direct ownership](ownership.md).

Record lasting decisions in the owner document. Route [cross-owner conflicts](ownership.md#owner-communication)
directly. Propose independent repairs with the observed failure, write boundary and smallest useful check.
Dot can help with unresolved priorities without becoming an approval step.

Use [direct source integration](#direct-source-integration) when it applies; otherwise use the controller's retry
process. A landing failure or a tool blocker of product work on dev resumes the same worker
session with the error and needs no manager turn while the attempts make progress; the same failure twice, or two
attempts in a row without a new commit, stop the task and notify its manager
([integration mechanics](../../tools/goal/README.md#integration-promotion-culprit-isolation-and-attempt-fencing)).
Report specification conflicts with the conflicting outcomes and evidence. Do not create informal gate exceptions.

Release acceptance and Goal closure follow [release qualification](release.md).

At wrap-up, checkpoint promptly and preserve source and evidence. For retired assignments, follow
[Goal queue and completion](ownership.md#goal-queue-and-completion).

# Delivery ownership

See [direct ownership](ownership.md) for allocation and independent work.
[Existing runtime identities](supermanager.md) retain their authorization and incident procedures.
If first source stalls, inspect the prompt's first writable function and remove irrelevant context or stale
check demands. Use the existing hourly Traditional Chinese [delivery report](efficiency.md).

Runtime release, authenticated authority receiving, physical custody, workflow execution and delivered evidence are
distinct facts. Source integration and a successful compiler command do not certify native runtime release or consume
an operational allowance.
