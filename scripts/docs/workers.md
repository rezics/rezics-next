# Launch and recover a worker check

From the checkout containing the intended inputs, start the exact owning command.
For example, to investigate a Kernel compiler failure, keep its original workspace
and arguments.

```sh
bun scripts/worker-check.ts -- bun run --cwd services/kernel typecheck
bun scripts/worker-check.ts --wait <id>
```

The first command prints `check: id <id>` after the detached runner publishes
its physical identity and any configured registration. Save that logical ID.
The second waits up to ten minutes. Read the accompanying line before deciding
what to do with exit 75.

| Output | Next action |
| --- | --- |
| `check: still running` | Resume `--wait <id>` on this same ID. Inspect the printed log path and last nonempty line, including during queueing. |
| `check: exit status 75` | The command exited. Diagnose its recorded placement or infrastructure phase. |
| `check: exit status <n>` | Read the recorded result, including failure output and any separate cleanup failure. |
| Missing, cancelled or unverified run | Inspect its [physical history](#durable-worker-check-custody). Waiting cannot start a replacement for an unknown or cancelled check. |

Use `--returns <path>` before `--` for each [declared output](results.md#bounded-returned-artifacts).
`--local` cannot bypass [check placement](checks.md#check-hosts). Only
`--run -- <command...>` is a command-launch alias. The runner owns
`--run <id> [--physical-run <uuid>]`. Malformed identifiers and an empty alias
are refused before a new command can start.

## Waits and retries

Memory admission and remote slot waits report capacity immediately and at least
every minute to stderr and the check log. `slotWaitSeconds` measures actual
admission with a monotonic clock. `phases.wrapperTotal` includes the wrapper’s
lifetime. Keep [queue and command measurements](measurements.md) distinct.

The silence monitor watches log growth across waits. CPU progress keeps a quiet
local command alive. After ten minutes without output or CPU, the same verified
stop and drain path applies as for an explicit stop. Liveness requires a matching
host, Linux boot ID, process start, process group and command line in the immutable
physical record. A working directory, PID or recent log alone is insufficient.

- A dead or silent runner can receive one infrastructure rerun only after its
  local process group, remote run and result have terminal proof. A second
  infrastructure failure ends with status 1. Retain the infrastructure failure
  even if the rerun passes. Unverified remote teardown blocks replacement.
- A separate load retry applies once under the same admission if every reported
  failure is HTTP 503 `deadline_exceeded` or `overloaded`. Retry the attributed
  failing files or the whole command when attribution is unavailable.
  [Files stopped at a lane bound](checks.md#test-lanes) are excluded.

## Durable worker-check custody

A standalone run needs no task identity. [worker-check.ts](../worker-check.ts)
and [check-custody.ts](../check-custody.ts) retain these interfaces for existing
launchers and exact recovery.

- Supply `GOAL_TASK_ID` (UUID) and `GOAL_ATTEMPT` (positive safe integer)
  together or omit both. The runner freezes that pair at launch. Remote placement
  forwards them and `GOAL_ACCEPTANCE_REQUIRES` as original launcher context without
  rewriting recorded argv. A task identity removes operator-only priority.
- An optional `GOAL_CHECK_REGISTRY` requires that pair and an available absolute
  directory without a path alias. Before execution the detached runner publishes
  a version 1 registration with task attempt, logical ID, result path, physical
  UUID, host and Linux boot, start and group identity. Registration failure
  terminates the new runner and fails start.
- The retired `--controller-proof`, `GOAL_WORKER_CHECK_*` and
  `REZICS_NATIVE_UNIT_*` launch authority is refused before allocation or output
  clearing. Preserve the active names above for checkouts already using them.

Every detached incarnation and automatic rerun has its own physical UUID,
log and immutable history under `.temp/goal/checks/`. Read the logical head
at `.temp/goal/checks/results/<check-id>.json`. Keep each original record
and the distinction between command completion and resource cleanup.

| Exported operation | Evidence |
| --- | --- |
| `readWorkerCheckRecord(id, cwd?)` | Current `CheckRecord` and custody version `CHECK_RECORD_CUSTODY_VERSION`. |
| `readWorkerCheckHistory(id, physicalRunId, cwd?)` | One immutable physical incarnation. |
| `stopWorkerCheck(id, cwd, expected)` | `CheckCleanupReceipt` bound to ownership, physical UUID, host, PID, boot ID, process start and group. |
| `readWorkerCheckCleanupReceipt`, `readWorkerCheckCleanupHistory` | Current receipt and immutable receipt events. |
| `cancelWorkerCheck(authorization, cwd?)` | Idempotent logical cancellation, independent of signals and cleanup. |

Stop refuses stale, mismatched, reused, foreign or unknown identity without
signaling it. A standalone check has no task-owned stop authority. Confirm
local termination, the original result and every owned remote run before
recording terminal cleanup. A version 1 Root cancellation authorization binds
the exact result path and digest, command argv, task attempt and bounded receipt
path and digest. It records a cancellation tombstone. Later waits and runner
starts return nonzero without retry or local fallback. Retain legacy bytes and
unknown process state.

### Resolve an interrupted run

1. Match the logical and physical identities. Publish `remoteExpected` only
   after durable initialization of the remote binding. Prove local runner
   termination before receiving remote settlement.
2. After exact cancellation, scoped cleanup can settle **one exactly bound**
   owned remote run. Keep `physicalCleanup` separate. A missing native result
   stays unknown and the logical result cannot gain an exit code, pass or retry.
3. A completed task-owned wrapper with exit 75, terminal local runner and one
   bound remote attempt without a native or settlement receipt can receive
   cleanup for that original host and run. Reuse verified cleanup on duplicate
   receives. Retain exit 75. Never replay the source.
4. A pre-command abort requires a host/run-bound abort receipt, a terminal
   resource census showing no command start, verified host cleanup and the
   admitted logical and physical identities. Record infrastructure failure
   without a native exit. Earlier records must establish the same facts or
   remain held. An exact cancellation may receive original abort and resource
   digests before scoped cleanup. Keep the cancellation authoritative.
5. For a legacy failure, `--wait` may classify it as local-only only after
   matching the finished result, proving local termination and finding both
   the failed runner receipt and final log identify
   `worker-check: invalid remote custody binding`, with no remote custody
   record. Dispatched or ambiguous ownership stays unknown.

For a separately prepared invocation, follow the
[trusted handoff](handoff.md) and [snapshot maintenance](snapshots.md) protocols.

## Compiler input receipts

When worker-check sees `scripts/typecheck.ts` without `TYPECHECK_CHANGED`,
it supplies the newline-separated tracked changes since the merge base with
`dev` plus untracked files. The log gives the file count and merge base. Missing
`dev` or merge base leaves the command unscoped with the reason recorded.
Selection precedes placement so both local and remote checks see the same argv.

The original compiler inventory and status, when available, live in
`.temp/goal/checks/typing-inputs/<physical-run-id>.json`. Missing receipts,
skipped checks and infrastructure failures provide no typing pass.

Compiler-input capture recognizes `bun run --cwd <workspace> typecheck` and fail-fast chains of those commands
under `sh -c` or `bash -c` when the workspace manifests declare the supported owning scripts. The installed compiler's
read-only config expansion supplies the program graph, including workspace dependencies, imports and owner-generator
assets. Only unconsumed documents, tracked operational `.temp` artifacts and preparation-control files are omitted.
Imported fixtures, compiler configurations, SQL, source and installed dependency identities remain covered. Custom
commands, undeclared generators and unknown content mappers retain the conservative inventory.

The worker wrapper recognizes the fail-fast chain
`bun run --cwd services/kernel typecheck --emit-client && bun run --cwd packages/client typecheck`
under `sh -c` or `bash -c` with the installed owning scripts. It declares the existing `kernel-client-v1` output-tree
transport and compiler-input receipt together. Qualification permits that producer's declaration changes only after
the authenticated atomic tree receiver publishes the exact consumer-compiled declarations. Missing transport or
mismatched evidence requires typing-only proof. Custom commands and changed source, configuration or dependencies
never gain a pass from this pipeline rule.

The official emitter adds `producerExitCode: 0` to its existing sealed tree header only after generation succeeds.
A later consumer failure does not revoke that producer result. The authenticated receiver may publish its exact
source-bound declarations while retaining the containing command's nonzero exit and all consumer failures. All
host/run/source, complete-manifest, member-hash and atomic-publication checks still apply. Legacy bundles without
this independent producer completion field retain their original rule. A failed containing command cannot qualify
them. Neither producer publication nor retained failed-wrapper artifacts establishes a successful Web check.

## Local leases

[Stack leases](../stack-lease.ts) coordinate worktrees through FIFO tickets and
`flock` locks. `bun scripts/stack-lease.ts <label> -- <command...>` holds the
slot for the command, forwards signals and returns the exit code. The default
capacity is `max(1, min(floor(logical processors / 8), floor(total GiB / 7.5)))`.
`REZICS_STACK_SLOTS` overrides it. `REZICS_STACK_LEASE_DIR` overrides the
default `/tmp/rezics-stack-lease`. `TMPDIR` does not. An inherited
`REZICS_STACK_SLOT` or `REZICS_STACK_LEASE=off` skips this acquisition only.
Waits are unbounded. Stderr shows held slots and tickets ahead every minute,
then acquisition time.

Walks use `/tmp/rezics-walk-stacks` across worktrees and host identities.
The creator uses sticky mode `01777`. Privileged provisioning repairs existing
root-created state. Persistent mutex, sequence and slot locks keep mode `0666`
and their inodes. Update the sequence in place. A mode `0777` `tickets` child
permits cleanup of dead tickets without replacing the host-wide queue.

[Local memory admission](../check-memory.ts) uses a separate FIFO under
`/tmp/rezics-check-memory` or `REZICS_CHECK_MEMORY_DIR`. Capacity comes from
`REZICS_CHECK_MEMORY_GIB`, then 75% of a finite positive user
`rezics-workers.slice` MemoryHigh, otherwise 35% of total memory, rounded down
in GiB with a minimum of one. Until three peaks exist, reserve four GiB or the
available capacity. After that, use the rounded-up p90 of the last 20 peaks,
clamped to capacity. A p90 below 256 MiB skips the lease. Store up to 200
classes. `REZICS_CHECK_MEMORY_LEASE` records inherited admission and
`REZICS_CHECK_MEMORY=off` disables this lease. Nested stacks still need
physical host or walk admission.
