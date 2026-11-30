# Existing Goal manager identities

Use [direct ownership](ownership.md) for new product work. Apply this runbook only to existing Goal registrations
and authorized identity maintenance. Keep release, operational authority and evidence boundaries until their owners
change them.

## Desktop dispatch

Prioritize proactive desktop dispatch. Within the maintainer's standing REZICS authorization, start eligible units
as independent Codex desktop chats with persistent native Goals in their assigned worktrees. Use a supported desktop
interface and the configured project, host, pool, allowance and capacity without per-unit confirmation. Register
the app host and actual thread ID for reopening. Reconcile an uncertain launch before retrying. If desktop dispatch
is unavailable, keep the unit queued and report the cause in the control plane.

Default to desktop dispatch after live acceptance proves that the resident can select an adopted brief, launch
without operator action and let the operator reopen that running chat. Replay must keep one thread and worktree.
Existing terminal units retain their registered sessions.

## Execution units

Adopt ready Goals directly. Commission a Goal author for research or cross-owner agreement. Native Codex units
own implementation and tooling under the adopted brief, subject to explicitly authorized emergency corrections.
Domain names identify contracts and code ownership. Units choose implementation order and routine details.

Delegate independent slices to native subagents or Grok CLI. Share one worktree per unit with disjoint write scope
and one integration writer. Preserve active work during consolidation and keep useful attempts running in place.
An independent editor unit retains its worktree and interface authority.

Register the actual session, Goal and worktree through [Goal tooling](../../tools/goal/README.md). The termspaces
entry point also verifies the pane. Store runtime identities locally and preserve the Goal and session across
continuation. Controller, pool and publisher access require their own authority.

Route implementation, acceptance and infrastructure repairs by [phase ownership](delivery.md#implementation-and-acceptance).
Keep assignments scoped when shared infrastructure fails. Resolve cross-unit conflicts and continue independent work.

## Writing briefs

State the outcome, write scope, owner links, real dependencies and observable acceptance. Use the
[Goal contract](../goals/README.md#outcome) and [brief preflight](delivery.md#brief-preflight). Keep runtime state
in the native Goal and inbox.

## Scheduling and progress

Reserve coding capacity for ready independent work and prioritize critical-path release repairs. Set coding and check
admission separately using observed writing, runnable outcomes, host capacity and allowance. Follow the
[allocation rules](efficiency.md#operating-discipline).

Assign one owner per release outcome to select checks, record verdicts and clean up. Use existing tools for repeatable
diagnostics, scheduling and results. Report failures, capacity trade-offs and [release decisions](release.md#candidate-and-time-budget)
through the inbox and requested checkpoints. If a check repeatedly fails before its assertions or exceeds its forecast,
record a narrower check, deferral, owner repair or revised forecast. Keep required acceptance open for evidence.
Measure development, repair and checks separately and fix the largest loss. See the [progress measures](efficiency.md)
and [incident method](efficiency.md#incident-method).

## Environment incidents

Group repeated environment failures into one owner repair using the existing incident notice and inbox. Continue
independent work. Follow [check selection](verification.md#check-selection-and-failures).

## Questions for the maintainer

Ask only for money, third-party accounts, outcome-changing product direction, irreversible actions or changes to
standing directions. Decide routine choices and report the reversible default. Keep independent work moving. Tell
the maintainer the decision, recommendation and work continuing, or use the authorized question channel when they
are absent. Use Telegram for progress, alerts and question links.

## Resident supervision

The token-free watcher leaves event bodies in the native inbox. It sends a short notification only when actionable
personally unread mail is at least 60 seconds old and verified idle time reaches ten seconds. Verify Codex activity
from its identity-checked transcript lifecycle. Long tools, busy turns, silence and unsupported activity sources
cannot establish idleness. Coalesce new mail while busy or a notification is outstanding.

The authenticated resident reads full oldest-unread pages with `inbox read <manager>`. Returned rows advance the
durable personal cursor. Acknowledgement and foreign inspection leave it in place. An initial `--cursor <id>` may
bootstrap a consumed backlog. The watcher requires the registered transcript, uses `--start-after <id>` until a
cursor exists and journals submitted notifications across restarts to prevent duplicates. Recovery and report producers
send inbox events.

Register from the resident session with `bun tools/goal/src/cli.ts manager register-supermanager`. The native
provider session is the authority. Registration creates no managed session, Goal or budget. After host recovery,
manually resume only the registered thread in its original window with `codex resume <registered-thread-id>`.

To transfer the role explicitly, stop the previous resident and watchdog and update the host. From the new session
run `manager register-supermanager --replace-session <previous-thread-id>`. The atomic swap requires the exact prior
thread and retains the manager and inbox. Restart supervision against the new provider session and transcript.
