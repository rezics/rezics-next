# Existing Goal manager identities

[Direct ownership](ownership.md) is the current workflow. Do not appoint a dedicated manager or start a resident
manager session for new product work. The procedures below apply only to already-registered Goal installations and
authorized maintenance of their runtime identities. A configured identity, grant or inbox is not a staffing role.
Keep existing release, operational authority and evidence boundaries until their owners explicitly change them.

## Desktop dispatch

The direct owner workflow uses visible Codex sessions; the existing resident-specific dispatch procedure below is
retained for previously configured installations only.

Proactive desktop dispatch is the first control-plane delivery priority. Under the maintainer's standing REZICS
dispatch authorization, the resident allocates eligible work and starts each unit as an independent chat in the
Codex desktop app. It starts a persistent native Goal in the assigned worktree and registers the actual session.
Routine launches within that authorization use the configured project, host, pool, allowance and capacity without
per-unit confirmation.

Use a supported dispatch interface that honors standing authorization and reaches the desktop runtime. Register
the app host and thread ID so the operator can reopen the same live Goal. After an uncertain launch, reconcile
the assigned unit before retrying. If the desktop route is unavailable, keep the assignment queued and expose
the cause in the control plane.

Make desktop dispatch the default after a live acceptance run shows that the resident can pick an adopted brief,
start its Goal without an operator action, and let the operator reopen that same running chat in the app. Replaying
the same assignment must keep one thread and one worktree. Existing terminal units keep their registered sessions.

## Execution units

The resident adopts ready Goals directly and commissions a Goal author when research or cross-owner agreement is
needed. Execution units consume the adopted brief through a native Codex Goal and own implementation, including
tooling, except for an explicitly authorized emergency correction. Units may use native subagents and Grok CLI
for independently useful slices. Domain names identify product contracts and code ownership.

Each unit has one shared worktree for its native session, subagents and Grok CLI. Different units use separate
worktrees. Within a unit, assign disjoint write boundaries and designate one integration writer for staging and
coherent commits. Preserve ongoing source when consolidating work; do not restart a useful attempt merely to change
its worktree. An independent editor unit retains its own tree and interface authority.

Register the unit's actual native session, Goal and shared worktree through the supported
[Goal tooling](../../tools/goal/README.md) entry point. The termspaces entry point also verifies the pane. Keep
runtime identities in local state and preserve the same Goal and session across ordinary continuation. Source
coordination inside a unit does not grant live controller, pool or publisher authority.

Units decide implementation order and routine choices. Allocate implementation, acceptance and infrastructure repairs
under [phase ownership](delivery.md#implementation-and-acceptance); a shared failure does not silently expand a unit's
assignment. The manager resolves cross-unit conflicts; only a genuinely dependent operation waits.

## Writing briefs

Use the [Goal contract](../goals/README.md#outcome) and [brief preflight](delivery.md#brief-preflight). Include the
outcome, write boundary, owner links, real dependencies and observable acceptance. Keep runtime state in the native
Goal and existing inbox.

## Scheduling and progress

Reserve coding capacity for ready independent development when scheduling a release. Set coding and check admission
separately using actual writing, runnable outcomes, host capacity and allowance. Release repairs get priority on
their critical path. Only dependent work waits. Apply the [allocation and throughput rules](efficiency.md#operating-discipline).

Assign one owner per outstanding release outcome. The owner selects checks, records verdicts and owns cleanup.
Route repeatable diagnostics, scheduling and result delivery through the existing tools. Use the existing inbox and
requested checkpoints for failures, capacity trade-offs and [release decisions](release.md#candidate-and-time-budget).
When a check repeatedly fails before its relevant assertions or exceeds the forecast, record the narrower check,
deferral, owner repair or revised forecast. Required acceptance remains open until its evidence is available.
Use the [progress measures](efficiency.md) to separate development from repairs and checks. Fix the largest loss
under the [incident method](efficiency.md#incident-method).

## Environment incidents

Route repeated environment failures under [check selection](verification.md#check-selection-and-failures).
Group affected operations into one owner repair and keep independent work moving. Use the existing incident notice
and inbox; an additional timer or report is not a repair.

## Questions for the maintainer

Never ask a blocking question while useful work can proceed. Ask only for money, third-party accounts,
outcome-changing product direction, irreversible actions or a change to standing directions. Decide routine
engineering and operating choices, continue the reversible default and report it. When the maintainer is present,
state the choice, recommendation and independent work continuing. Otherwise use the project's authorized question
channel. Telegram remains a notice channel for progress, alerts and question links.

## Resident supervision

The token-free watcher leaves full event bodies in the native inbox. It sends a short mailbox notification only when
actionable personally unread mail is at least 60 seconds old and the registered resident has been explicitly idle for
ten seconds. Busy turns, long tools and transcript silence do not establish idleness. Codex activity comes from its
identity-verified transcript lifecycle; an unsupported activity source stays unknown. New mail coalesces while the
resident is busy or a notification is outstanding.

The authenticated resident reads full oldest-unread pages with `inbox read <manager>`. Only returned rows advance its
durable personal cursor. An explicit initial `--cursor <id>` may bootstrap a backlog already consumed; acknowledgement
and foreign inspection do not consume the resident's inbox. The watcher uses `--start-after <id>` only until that cursor
exists and requires the registered transcript. Its transport journal prevents duplicate submitted notifications across
restarts. Recovery and report producers emit inbox events instead of independently typing prompts into the pane.

Register the resident from its own session with `bun tools/goal/src/cli.ts manager register-supermanager`; its native
provider session is the authority. Registration creates no managed session, Goal or budget, and host recovery does not
resume the resident. Resume the registered Codex thread in the same window with `codex resume <registered-thread-id>`;
never start a second manager.

For an explicit role transfer, stop the previous resident and watchdog, update the host, then register with
`manager register-supermanager --replace-session <previous-thread-id>` from the new session. The atomic comparison
invalidates the old identity while retaining the manager and inbox; a missing or changed previous thread refuses the
transfer. Restart supervision against the new provider session and transcript.
