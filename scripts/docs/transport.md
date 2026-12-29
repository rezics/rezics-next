# Follow a remote check

Use [the owning check](checks.md) for normal work. When diagnosing a lost
response or transfer, keep the original host, run ID, source and command.
The driver, SSH session, native process and cleanup can finish at different
times.

## Remote run lifecycle

The standalone [remote CLI](../remote-check.ts) requires an explicit
`KERNEL_CHECK_REMOTE` [hosts file](hosts.md#hosts-file). The higher-level
stack and worker wrappers can locate the shared file themselves.

```sh
KERNEL_CHECK_REMOTE=<hosts-json> bun scripts/remote-check.ts [options] <workspace> -- <command...>
```

Place flags before the existing workspace path. Pass the command as separate
arguments. The remote host receives the specified command and prepared inputs,
without an ambient copy of the caller’s environment.

| Option | Effect |
| --- | --- |
| `--cwd <directory>` | Select the command’s working directory. |
| `--slots <n>`, `--memory-gib <n>` | Positive integral slot count and per-slot memory reservation. |
| `--estimate-ms <n>` | Nonnegative safe integer used by admission and lifetime. |
| `--max-ms <n>` | Positive safe integer that can shorten the physical deadline. |
| `--gate` | Use the gate’s slot class. |
| `--allowed-hosts <names>`, `--exclude-hosts <names>` | Comma-separated configured names. Narrow the approved pool only. |
| `--returns <path>`, `--output-tree <profile>` | Declare a workspace-relative file or registered output-tree transport. Repeat for additional returns. |
| `--bind-source` | Request a candidate source fingerprint for reuse. An unavailable binding disables workspace reuse. |

`REMOTE_CHECK_PRIORITY` accepts `landing` or `critical` for the corresponding
operator runs. Gates retain first priority. Task-owned worker checks drop
inherited priority overrides. Poll, backoff and progress reporting can be
configured with positive millisecond values in `REMOTE_CHECK_POLL_MS`,
`REMOTE_CHECK_RETRY_BACKOFF_MS` and `REMOTE_CHECK_WAIT_REPEAT_MS`.

1. Select a responding eligible host and [verify SSH](#shared-ssh-connections).
2. [Transfer the checkout](#capture-and-transfer-source) without an execution
   slot. Revalidate the host during the wait.
3. [Take all requested slots](hosts.md#admission-and-queueing) together before
   starting. The SSH shell explicitly execs the provisioned Bash so multi-digit
   slot descriptors work even when `/bin/sh` is dash.
4. [Prepare and execute](#prepare-and-execute) under the independent host
   monitor. A nested command shares that run’s lifetime.
5. [Read the result](results.md) and release ordinary execution slots before
   collecting declared returns. For a forced deadline stop with declared
   outputs, hold the lease through collection.
6. [Clean the exact run](#recover-a-disconnection). An ordinary successful
   transport returns the native exit code. A genuine remote transport failure
   exits 75 without local replay.

## Shared SSH connections

All SSH and rsync paths, including admission, polling, heartbeat, transfer,
result fetch and cleanup, use [the shared SSH helper](../check-ssh.ts).
`ControlMaster=auto` and `ControlPersist=10m` share one socket per configured
host under `$XDG_RUNTIME_DIR/rezics-ssh/<host>` or
`/tmp/rezics-ssh-<uid>/<host>`. Use `REMOTE_CHECK_SSH_CONTROL_DIR` to override
the owned directory. OpenSSH’s `unix_listener` adds a `.XXXXXXXXXX` suffix.
Paths reaching 97 bytes relocate to `/tmp/rs<uid>-<digest>`.

An acquisition holds the host lease shared before probing and through execution.
Retirement takes the exclusive lease through control checks and socket cleanup.
Each SSH operation and auxiliary placement probe has its own identity-verified
process group. Preserve the SSH result and reap local descendants within the
operation bound. Any uncertainty leaves transport cleanup unverified.

- A trivial command checks the master. The control probe defaults to 90 seconds.
  TCP `ConnectTimeout` alone misses a slow master. A cold loaded host once took
  57 seconds. `REMOTE_CHECK_CONTROL_PROBE_TIMEOUT_MS` or
  `RemoteCheck.controlProbeTimeoutMs` controls this limit.
- An admission placement probe defaults to 16 seconds. The override is
  `REMOTE_CHECK_PLACEMENT_PROBE_TIMEOUT_MS`. Five minutes of consecutive
  timeouts produce one host environment event.
- Never terminate a shared master with `-O exit`. Ending it cuts other
  transfers, often with rsync exit 255. A timeout or delayed answer is uncertain,
  even with no current lease. Remove a stale socket only after `-O check`
  reports a refused or missing listener. Recover an affirmatively dead master
  at most once per minute. A stale socket can cause `already exists, disabling multiplexing`.
- Retry the control probe once. A second failure identifies the host and
  `control probe` stage as `RemoteTransportError`. Keep connection diagnostics,
  including `unix_listener` overflow, separate from admitted execution.
  ControlPersist reaps idle masters.

## Capture and transfer source

Rsync existing tracked and unignored untracked files to
`/srv/rezics-check/runs/<run-id>`. Omit Git metadata, `node_modules` and
`.temp` at every depth, including force-staged scratch files. For a scratch
probe pass its contents explicitly and create it in host scratch before
invoking it. A separate `bun` argument selects the native Git snapshot.

### Bind the Git snapshot

The normal path uses a direct [Git pack](../check-git.ts) and rsync to the host.
It creates no Origin check refs or publication journals. Stage the manifest
and pack in a unique ignored root `.temp` directory and include both in the
upload. Remove that staging directory after transfer, including on failure.

- Start at `merge-base(HEAD, dev)` or `HEAD` if no usable base exists. In the
  latter case affected-test selection runs unscoped. Keep the real HEAD, staged
  index tree and commit paths from HEAD and dev to the merge base.
- V1 packs stop at real merge bases. Cut an older shared fork at a branch's
  first commit only if all parents precede the comparison. When both merges
  still carry work, a compatible reader can retain links from a real base to
  the fork. Inspect up to 48 commits and stop unrelated parents. Preserve all
  comparison commits, all bases and Git's selected base. Use the original
  boundary if any of these would change or the reader lacks support.
- Keep the `rezics-native-git-snapshot-v1` marker across direct and publication
  modes. SHA-1 and SHA-256 object formats retain their own namespaces under
  `.temp/remote-check-git-cache`. Reuse immutable packs only when object format,
  HEAD, dev base, shallow boundaries, index tree and pack and manifest integrity
  match. Never relabel old packs. Captured runs settle with their captured code.
- Never transfer the mutable index, Git configuration, remotes, credentials,
  hooks, reflogs or object alternates.

The host verifies the manifest and pack before dependency installation. It
restores an independent repository with a private writable index and worktree
registry without checking out over staged, unstaged and untracked bytes.
Missing or corrupt artifacts fail before `command-started`. Exclude pack and
manifest from refreshed bases and remove them after restore.

### Reuse an upload base

Use zstd when both rsync endpoints advertise support. Otherwise keep default
compression. Checksum against `/srv/rezics-check/bases/current` to copy
unchanged files on the host. A missing base requires full upload. Transfers
hold the shared lock. After upload, refresh a base older than 30 minutes from
the run tree only if the exclusive lock is immediately available and switch
`current` atomically. During verified cleanup, try `bases/.lock` exclusively
without waiting. Rename expired non-current bases over two hours old aside,
pin the current symlink and target, release the lock, then delete retired bases.

The launcher rereads host configuration each admission round. Apply valid
updates immediately. A missing or malformed rewrite keeps the last valid list
for the round and logs once. Re-select and upload if a host was removed, no
longer responds or its uploaded directory went missing. Stay on a responsive
busy host. Admission probes refresh the directory’s liveness marker so a long
queue does not look abandoned.

### Diagnose a stalled transfer

Workspace upload, returns probe, returns copy and slot take each fail with
`RemoteTransportError` after 120 seconds without measured I/O progress.
Use `REMOTE_CHECK_TRANSFER_TIMEOUT_MS` or `RemoteCheck.transferTimeoutMs`
for controlled fixtures. This watchdog does not bound preparation or quiet
live commands.

Only increasing transferred-byte counts in rsync `--info=progress2` stdout records
renew progress. Repeated or decreasing counts, malformed records and stderr
diagnostics do not. Forward
stdout and stderr as they arrive while retaining bounded line state for byte
summaries and vanished files. Exit 24 is accepted for upload and returns
with the vanished count logged. After expiry, stop and reap the original
local child and report the host, step, limit and last byte count.

```text
remote-check: connection to check-small failed during workspace upload before a result; no-progress watchdog stopped and reaped the original local rsync child after 120000 ms without increasing transfer bytes (last observed byte count: 1048576)
```

An external signal keeps the child status. Cancellation stops that same
child without causing a transport retry. A same-run return retry keeps the
original compression settings and reuses completed files through rsync delta
transfer. [Return validation](results.md#bounded-returned-artifacts) still
requires exact paths, checksums and manifest bytes.

## Prepare and execute

The physical lifetime begins before base refresh and dependency preparation,
after queue and upload. It applies to ordinary, multi-slot, gate, standalone
and try-once runs. Returns use a separate transfer bound.

```text
estimate = estimateMs or 40 minutes when absent or zero
lifetime = min(2 hours, explicit maxMs if present, max(1 second, 3 × estimate))
```

Safe integer validation and saturating multiplication preserve the cap.
Neither CPU activity, output, heartbeat nor environment settings can extend
the deadline. The independent monitor runs in a detached session with Linux
subreaper adoption and identity-checked pidfds. It forwards no command output,
so an unread SSH pipe cannot block deadline enforcement.

Prepare dependencies at the copied checkout root. A Python supervisor in
the run’s scope and the independent lifetime monitor enforce an absolute
**900,000 ms** default preparation deadline. It includes base refresh,
runtime verification and download, cache lock waits, frozen install and
lifecycle children, verification, publication and restore. Use
`RemoteCheck.preparationTimeoutMs` or `REMOTE_CHECK_PREPARATION_TIMEOUT_MS`
for finite fixtures. Inspect
[stalled phase evidence](../../docs/development/compiler-check-placement.md#bounded-launch-and-preparation)
and [dependency cache state](maintenance.md) before attributing a failure.

Hash the prepared inputs including generated Web messages and routes. The
uploaded source manifest allows 50,000 leaves. Prepared inventories allow
98,304 leaves and 1 GiB across live reading, recovery, settlement and output
publication. This covers the source plus Web and Auth message modules and their
declarations. [Prepared bounds](../check-prepared-input-bounds.ts).

The command executes in the requested directory under a transient
`rezics-check-<run-id>.scope` inside the per-run slice beneath
`rezics-check.slice`. Replace run ID hyphens with underscores in the
slice name. `REZICS_CHECK_SLICE` names it. Set `MemoryMax` to the host’s
per-run GiB and `MemorySwapMax=0` on the scope and supported slice.
Write the cgroup controls as well for older systemd. Remote admission already
reserved slots, so these runs set `REZICS_STACK_LEASE=off`.

The [Docker wrapper](../check-host/docker) handles `run`, `create`,
`container run` and `container create`. It finds Docker later on PATH,
preserving earlier test shims without recursion. A run ID adds
`rezics.check.run=$REZICS_CHECK_RUN`. A task and attempt pair adds
`rezics.worker.attempt=<task>/<attempt>`. The wrapper adds
`--cgroup-parent=$REZICS_CHECK_SLICE` (default `rezics-check.slice`)
unless `REZICS_WALK_STACK_SLOT` is set. A walk keeps labels while
using the host’s ordinary slice. Other Docker commands pass through.

## Recover a disconnection

The client refreshes `.alive` every 60 seconds, with one heartbeat channel
outstanding at most. The host supervisor atomically retains a 64 KiB command
output tail before forwarding chunks. Reconnect can return the tail only
after matching the exact supervisor host and run. Keep recovered command
diagnostics primary and transport and cleanup failures separate. Missing
assertion output stays unknown.

Check the recorded terminal status on connection loss. If SSH input ends
before `exit-status`, the holder keeps the reservations while a verified
supervisor runs within the original deadline. Abort still stops owned work
before release.

If the slot SSH client exits 255 and leaves the holder waiting for input,
the first final cleanup attempt can request its release after return collection.
Match the native receipt and `exit-status` to the original result, verify the
supervisor has exited and its cgroup is empty, then signal only the original
holder through its verified process descriptor. Record the transport failure.
Verify holder exit and removal of the original reservations independently
before accepting the usual scoped cleanup. Missing proof keeps cleanup unknown.

On deadline expiry, send TERM, escalate after 200 ms, reap descendants
including forked or detached sessions, remove exactly labelled containers
and verify an empty cgroup. A timeout exits 124. Record
`run-lifetime-status.json` both inside the run and under
`/srv/rezics-check/receipts/<run-id>/`. Run-directory cleanup preserves the
latter. The schema 1 receipt identifies host, run, `phase=run-lifetime`,
effective limit, elapsed time, bounded executable and subcommand identity
and argument count. Exclude argument values and shell source.

The diagnostic begins `remote-check: infrastructure failure: remote run timed out`.
The launcher retrieves the receipt independently of command output before
returns and saves it under `.temp/remote-check/receipts/<run-id>/`. A failed
return cannot erase the cause. Worker-check records it in the physical ledger
and result. A command’s own exit 124 cannot establish an infrastructure timeout.
Do not retry the timed-out command or replay locally.

After slot release, stop only that scope and slice, reconcile its labelled
containers and volumes and remove its directory. Signals follow this path.
Report a failed cleanup connection. Before taking a new slot, the stale-run
sweep stops runs with a heartbeat older than ten minutes. Directories older
than 60 minutes with inactive scope and missing or expired heartbeat can be
removed by the same scoped cleanup. Leave unrelated runs untouched.

## Recover an explicit Git publication

This section applies to `RemoteCheck.publishGitSnapshot === true` and
retained publisher journals. Ordinary native checks use direct transfer.
A live Origin advertisement must prove the selected HEAD, dev commit and
staged tree are already reachable from public branches. Private inputs or
unavailable proof select direct transfer. Local authentication stays local.

Record intent first in an owner-private `.temp/check-git-publications`
journal, including for a lost response or failed manifest write. Retry a
failed push of the same candidate and ref once after 250 ms within the single
preparation deadline. Preserve status or signal and credential-redacted stderr.
Final failure retains full snapshot upload.

### Fetch into a shared store

Under the store lock, reject an existing checkout or active per-run lock
before changing `refs/check-runs/<run>`. Take `<store>.preparing/<run>`
without waiting, then change the ref. Release the store lock for
`checkout-index` but retain the run lock. A dead preparation can be reused
only with its free lock and no final checkout. Unlink lock paths under the
store lock to prevent split flock inodes.

Daily GC follows store-then-run lock order. The ref remains the Git GC root
until the final checkout is absent and its lock is free. Directory absence,
staging age and object mtime alone cannot establish retirement. A fetch trap
removes only its own temporary stage. A full-pack fallback may remove a final
checkout only after the fetch succeeded. Never overwrite an active identity or
one with an uncertain transport outcome.

After a successful fetch, overlay working edits, untracked inputs and frozen
regular files whose modes differ from index checkout modes (`100644` to
`0644`, `100755` to `0755`). Rsync applies a permission-only change in
place when checksums match. Changed contents transfer even if size and time
match. Verify modes, digests, execute bits and links against the frozen source.

### Settle the original journal

Use [the publisher helper](../check-git.ts) from the owning checkout. A
receiver cache identifies a fetched commit by physical run and cannot stand
in for the publisher’s ref and journal. Ordinary terminal publications
release only the exact candidate under a compare-and-delete lease after
result delivery. Explicit retention requires verified settlement through
`releaseCheckGit(workspace, manifestOrJournalPath, { settled: true })`.
Keep the original journal and worktree until that ownership is resolved.
Follow [historical check references](../../CONTRIBUTING.md#historical-check-references)
for older source refs.

Ref release defaults to a ten-second deadline. Record deadline, elapsed
time and actual Git exit or signal separately from a rejection. Stop and
reap the owned transport group. Deferred entries retain their first and
latest failures. Retry eligibility starts after 60 seconds and does not
schedule work. Explicitly releasable older records use creation time for
backoff.

The remote publisher’s finalizer calls `sweepCheckGit` for published
snapshots. A durable filename cursor rotates through at most 32 journal
reads in a shared ten-second budget. Retry uses only the remaining budget.
Malformed and symlink entries grant no authority. The exact candidate lease
and matching fetch and push Origin bindings remain required. Exact absence
can settle a lost-delete acknowledgment. A different advertised commit blocks
further deletion attempts and records replacement without claiming cleanup.
Keep active, retained, unknown, replaced and foreign refs intact. Cleanup
cannot change the delivered native result.
