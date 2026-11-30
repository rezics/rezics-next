# Delivery

Start from the tracked Goal and current owner contracts. A brief uses the [Goal tooling
schema](../../tools/goal/README.md#briefs-and-routing) and states the user outcome, dependencies, write scope and
acceptance owner. The resident owns scope and allocation. Execution units own implementation. Resume failed work
from its existing source and evidence.

## Visible dispatch and continuity

Prefer a named, maintainer-visible native Codex task for each ongoing product lane when it is available. Reuse
its existing thread on follow-up. Record the user journey, responsible owner, writable boundary, source revision
or check receipt, and next observable acceptance in that task. A private consultation can support it, but does
not replace the visible delivery owner or count as another active writer. Count active work from current task and
check evidence, not from the number of agents previously launched. Use [routed profiles](efficiency.md#operating-discipline)
for work class and reserve higher effort for a bounded reason.

An attempt ending does not complete its lane. Before releasing a worker, identify the next runnable implementation
or acceptance step and assign it to the same or a named successor owner. Reuse the source and evidence rather than
commissioning the same diagnosis again. If an external dependency genuinely prevents progress, record its owner,
the concrete release condition and how resumption will be triggered; continue independent ready work. A draft,
mock-only preview, or passing isolated probe does not close an integrated user journey. Close a lane on verified
acceptance or an explicit scope change from the maintainer, not merely because all current agent turns have ended.

## Release progress

Report outstanding backend and frontend outcomes with their owners and smallest decisive checks. Distinguish a
missing API from a defect in its consumer. Report the pinned candidate and its [release time
remaining](release.md#candidate-and-time-budget) separately from source progress on `dev`.

## Direct source integration

Each execution unit manually integrates coherent committed increments as soon as they are ready. Preserve target
history, source identity and both sides' required behavior. Resolve conflicts in the owner module. An unresolved
merge stops only dependent ref publication. Product, urgent, stabilize, specification and verification-source work
can continue on `dev` while a release is qualified or repaired. Target-specific control-plane publication follows
[checkout discipline](#checkout-and-landing-discipline).

Source admission has no premerge verification. Schedule tests, typechecks, transpilation, generators, architecture,
schema and Kernel-import checks after integration. Preserve existing tests and report deferred acceptance. Implement
product contracts, authorization, money invariants and production input validation. A unit may use a focused local
probe to write or debug a change. Prioritize repairs that restore Storybook or unblock source work.

The [dev verifier](verification.md#continuous-development-checks) picks up affected checks after integration.
Red checks get owner repairs while unrelated landings continue. The publisher qualifies and advances the pinned
release independently. Behind platform grants, choose evidence by impact on shared behavior and granted users.
[Public exposure](../scope.md) follows its own scope rules.

## Implementation and acceptance

Before allocating an increment, name its observable source outcome, acceptance owner and required checks. Prepare
acceptance alongside implementation so integration can trigger it. Record feature and interface requirements in the
[capability evidence](verification.md#capability-evidence). A source assignment ends after integration and a handoff
of outstanding evidence to its owner. A worker waiting on a remote check takes ready independent work or returns the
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

Size work around a complete source increment that can be integrated independently. Scope tests and acceptance to
the changed behavior under [phase ownership](#implementation-and-acceptance).

Design before coding: state the invariant, owner, transitions, partial failure and retry behavior, and growth cost.
Use the shared contract; tests provide evidence rather than supplying missing design.

Keep enough independent, ready source work for available workers. A brief names one coherent outcome,
the installed interfaces, the write boundary, and what the worker can complete if one seam is blocked.
Use the [sizing target](efficiency.md#output-and-flow) to avoid both fragments and oversized assignments.
The worker checkpoints and follows [direct source integration](#direct-source-integration).

Around ten minutes after launch, use the existing task and worktree evidence to look for a coherent source
diff, a new commit or a concrete design decision that unlocks writing. Count new product code separately
from imported commits, generated output, tests and uncommitted changes. A blank observation is a prompt to
identify the first blocker, not a line quota or an automatic stop. Repair the brief or admission, continue
independent work, or park the blocked part with its exact next action. Use existing observations and events;
do not wake a manager or worker just to report the same state.

An execution unit may use Codex's native subagents for genuinely independent implementation, review or verification.
Give each a concrete deliverable and only the necessary files. Use read-only consultation for advice and distinct
write paths or isolated patches for source work. Select the actual helper profile when required; the existing
consultation uses its configured profile. The parent owns integration and acceptance, keeps writing independent work,
and records the useful result in the visible task. Do not start an unmanaged agent, duplicate a writer or bypass
capacity, allowance or check-host admission.

## Brief preflight

The worker of product work on dev verifies every concrete premise of its brief against its base before it designs
the change: paths, counts, package ownership and where stories or fixtures actually live. It builds on what is there
and records a premise that did not hold in its summary. The responsible owner preflights control-plane, stabilize-target
and verification briefs before dispatch or reshape, subject to existing Goal authorization. A claim that all stories share one Storybook must be checked rather
than assumed. Check:

- required exports, fixtures and dependencies exist on the recorded base;
- the acceptance agrees with current contracts;
- skill instructions distinguish reference reads from executable commands ([skill instructions](#skill-instructions));
- declared risk areas cover the paths;
- the target is recorded in parsed metadata;
- dependencies are real code dependencies;
- Use `after` with `afterSource` only for an indispensable unlanded implementation, and link its existing Goal
  contract;
- a requirement that refuses, rejects, stops or fails work carries its price line ([agent conduct](agent-conduct.md#briefs)).

Prepare the next briefs while workers write. A held outcome's brief names the outcome, first writable boundary, what is
missing, its owner and the observable release condition, and identifies which part actually needs that condition.
When an installed or adopted contract supports independent work, dispatch that coherent slice now and defer only the
dependent binding, activation or check. Shared files, review and test scheduling are not source dependencies. Make
and record reversible assumptions when justified; preserve authorization, money, data integrity and present
acceptance obligations. Do not represent a temporary adapter or mock as installed behavior.

Declared paths never hold a task. Overlapping tasks run side by side; use the controller's rebase process or
[direct source integration](#direct-source-integration) to resolve conflicts without losing required behavior. Shared
READMEs, fake data, messages, package manifests and routes are not dependencies merely because multiple tasks edit
them. See [integration mechanics](../../tools/goal/README.md#integration-promotion-culprit-isolation-and-attempt-fencing).

Prefer the oldest ready dependency. Do not restart a live attempt for an unchanged contract. Check actual task state
immediately before changing it.

A behavior-changing brief identifies existing assertions that depend on the old contract. Update them in the
assigned acceptance. Repair a contradictory check at its smallest boundary and report the evidence and reason.

Declared paths guide scope. A minimal adjacent correction must respect risk ownership, include its affected checks
and notify its owner. Agree shared interfaces before consuming them; include consumers and fixtures in the change.

## Skill instructions

When a brief uses a skill, link its installed `SKILL.md` and name reference files as reads. Run only commands the
skill documents, resolving its launcher from the installed skill directory rather than assuming a bare command
exists on PATH.

If the launcher fails, follow the skill's documented fallback. Preserve the source and valid evidence, and fix any
product defect found during that review.

When an instruction caused the failure, correct its owning document and the affected active brief in the same
turn; a temporary decision or retry message alone does not repair future instructions. Keep archived attempts as
evidence and link subsequent briefs to the corrected owner. Verify the replacement wording against the installed
skill and state separately whether the document change has landed and reached existing workers.

## Checkout and landing discipline

Any change under `tools/goal/` is a control-plane task that lands on `main`, where the control plane runs. Put companion
changes outside `tools/goal/` in a separate task targeting `dev`; integrating a control-plane change only into `dev`
does not make it live. Follow the [control-plane landing mechanics](../../tools/goal/README.md#integration-promotion-culprit-isolation-and-attempt-fencing).

Each execution unit uses one shared worktree for its native Goal session, subagents and Grok CLI. Different units
use separate worktrees. Assign file ownership before concurrent writes and designate one integration writer for
staging and coherent commits. Keep identifiers in commit metadata, never code or documents. Preserve other writers'
unfinished changes; do not reset, stash, clean or rebase shared work. Keep the live checkout stable and address Git
operations explicitly to the assigned worktree.
[Direct source integration](#direct-source-integration) owns source merging. The controller retains promotion;
publication keeps its existing owner. Ref updates preserve the current head and peers' required changes.

Role boundaries and allocation are in [direct ownership](ownership.md).

On dev, units resolve routine ambiguity reversibly from the Goal and owner documents. Record lasting decisions in
the owner and raise actionable conflicts directly with affected owners. Only the genuinely dependent operation
waits for missing authority. Preserve coherent source and propose independent repairs with their observed failure,
write boundary and smallest useful check. Coordinate directly with peers. Dot can help with unresolved priorities
without becoming an approval step.

Use [direct source integration](#direct-source-integration) when it applies; otherwise use the controller's retry
process. A landing failure or a tool blocker of product work on dev resumes the same worker
session with the error and needs no manager turn while the attempts make progress; the same failure twice, or two
attempts in a row without a new commit, stop the task and notify its manager
([integration mechanics](../../tools/goal/README.md#integration-promotion-culprit-isolation-and-attempt-fencing)).
Report specification conflicts with the conflicting outcomes and evidence. Do not create informal gate exceptions.

Release acceptance and Goal closure follow [release qualification](release.md).

A wrap-up instruction means checkpoint and pause promptly. Preserve work and write a continuation containing current
state, owner links, blockers and next actions. Resume only when authorized.

# Delivery ownership

See [direct ownership](ownership.md) for allocation, independent work and worktree cleanup.
[Existing runtime identities](supermanager.md) retain their authorization and incident procedures.
If first source stalls, inspect the prompt's first writable function and remove irrelevant context or stale
check demands. Use the existing hourly Traditional Chinese [delivery report](efficiency.md).

Runtime release, authenticated authority receiving, physical custody, workflow execution and delivered evidence are
distinct facts. Source integration and a successful compiler command do not certify native runtime release or consume
an operational allowance.
