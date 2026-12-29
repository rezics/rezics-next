# Verify remote results and returned files

Preserve the root command’s status. Separately establish that its processes
and resources have stopped and any declared files were received. A timeout
requests removal. Only an observation can establish absence.

## Command result and returned-output custody

Follow [the host supervisor](../remote-check.ts) through the original physical
run. A lost SSH connection by itself says nothing about the command outcome.

| Evidence | Meaning |
| --- | --- |
| `.command-result` | The root command completed. Keep its status while descendants and resources settle. |
| `.owned-cleanup-incomplete.json` | Processes remain after bounded cleanup. Keep the active cgroup visible to admission. |
| `.owned-resources-incomplete.json` | Docker listing or resource cleanup is unresolved. Retain the underlying diagnostic. |
| `CLEANING` | A disconnected probe sees a root result, lifetime receipt or unconfirmed cleanup marker. Keep waiting for the supervisor. |
| `CLEANUP_INCOMPLETE` | The run and its durable store agree on an incomplete cleanup receipt. End the reconnect wait and retain the physical run for reconciliation. |
| `exit-status` | Only this terminal file exposes the root result to the reconnect probe. |
| `physical-run-status.json` | Native verdict after exit resolution. Reconciliation still verifies cleanup independently. |

The supervisor gives detached descendants 250 ms to finish, then uses TERM
and KILL and bounds owned process cleanup at eight seconds. This also applies
if a timeout or signal prevents the root child exiting. The deadline cause
is recorded durably as cleanup starts. Preserve any root result and withhold
`exit-status` until both the process tree and resources have settled.

After original supervisor and command terminal proof, admission cleanup can
accept a verified absent scope or slice. A started run missing supervisor
evidence remains held. Preserve systemd bus and stop errors. Unit absence
alone cannot establish cleanup. Marker descriptor helpers redirect stderr
only during the descriptor operation so later admission errors stay visible.

### Compiler and database resources

[Compiler databases](../compiler-database.ts) and Kernel checks pre-create a
named data volume carrying process owner, exact creation nonce and physical run
ID. Mount by source name. Retain the container’s `--rm` handling and settle
the nonce before retry as well as on final cleanup.

- Allow 120 seconds for `docker run`, `volume create` and `rm -f`, five seconds
  for probes and 600 seconds for `docker build` or `pull`. Decode stdout
  and stderr as UTF-8 whether supplied as a string or Buffer.
- Verify in-container `pg_isready` and a protocol reply. Use `container:<id>`
  attachment and an independent TCP-to-Unix forwarder. Probe both the exact
  container and host-facing PostgreSQL endpoint before each mapper workspace.
  A failed workspace gets a final readiness probe. Keep the original compiler
  result and database identity. Skip later consumers if readiness is lost.
- Run mapper-enabled Kernel, Auth and Web workspaces serially. Include the
  installed Reylo mapper and Web and Auth manifests in compiler identity.
  Reclaim inactive file pages in the admitted slice after install and before
  each mapped compiler.
- Vite requires complete Paraglide modules. The `/en` probe needs HTML without
  a missing-module overlay. Preserve the observed probe, fetch or child-exit
  cause. Only actual `ECONNREFUSED` establishes hydration startup failure.

Ordinary compiler cleanup waits in process for both container and volume.
Only SIGTERM or SIGINT removal is detached. The lifetime supervisor uses the
same removal and probe bounds. A removal timeout is a cleanup failure.
Remove run-labelled containers and reconcile run-labelled volumes independently
in three bounded attempts. After a denied or timed-out removal, list again.
Only an empty successful listing proves absence. Keep the original diagnostic
even when a later listing verifies removal. Never replace native status with
a cleanup result. [Settlement implementation](../compiler-settlement.ts).

## Bounded returned artifacts

Use `stackRun({ returns: [...] })` or one worker-check `--returns <path>`
per workspace-relative file. [Artifact validation](../check-artifacts.ts)
allows at most **64 unique paths and 256 MiB total** per physical run.
Reject absolute paths, dot and parent components, control characters and
symlink escapes. Clear prior declared outputs before a new run so a stale
file cannot prove a later result.

1. For a nested stack runner, worker-check prepares staging keyed by the outer
   physical UUID. The inner runner writes only declared files and the manifest.
   The outer transport retrieves that directory before deleting its run.
2. Ordinary return collection occurs after execution-slot release and before
   run-directory cleanup. A forced deadline stop with declared outputs holds
   the lease through return settlement. Collect only from the same physical
   host, run directory and paths.
3. Retry one interrupted return-copy attempt once. Do not retry cancellation,
   probe failure or another phase here. If both attempts fail, keep both
   transfer statuses and bounded diagnostics in the manifest. Do not rerun
   the original command to repair a missing artifact.
4. Verify manifest size and SHA-256 before replacing each local destination.
   Returned files remain in the caller’s workspace after remote cleanup.
   A failed command can return bytes written before it failed.
5. Remove staging only after complete restoration. Rejected, missing, unsafe,
   oversized or unreadable files retain the staging directory and manifest
   for inspection or replay. Log the physical identity and missing publication
   receipt. Keep the command status and any lifetime cause intact.

Set `GROWTH_PROFILE` to a file inside the workspace to pass a relative path
to the host. Validate the returned prefix and append exactly once per physical
run while preserving the caller’s previous lines. See
[compiler output receipts](workers.md#compiler-input-receipts) for atomic
declaration trees and independent producer exit evidence.

## Authenticate the physical receipt

`RemoteCheck.completed(receipt)` receives a schema 1
`RemotePhysicalRunReceipt` with `host`, immutable `run`, `exitCode`,
`lifetimeFailure` and `resources`. It runs after terminal custody and
before return collection. Missing resource observations give null without
changing a verdict. `parseRemotePhysicalRunReceipt` checks structure only.

The CLI uses an inherited FD 3 only when the launcher sets
`REMOTE_CHECK_RECEIPT_FD=3` and `REMOTE_CHECK_RECEIPT_NONCE`. Each line
contains the nonce and `receipt`, or a genuine transport exception in
`transportFailure: {schema:1,message}`. Neither SSH nor the native test
inherits the descriptor or nonce. Worker-check validates the channel and
saves `physicalRun` on the original result. Printed markers, malformed
or nested receipts and a test’s own 124 cannot set `infrastructureFailure`
or authorize fallback.

`RemoteCheck.phaseEvent` and `StackRun.phaseEvent` request phase evidence.
The Kernel wrapper and remote CLI use the same nonce-bound FD 3 for
`phaseEvent`. Only observation of the exact run’s `command-started` marker
over SSH emits `execution-started`. Slot grant and SSH spawn occur earlier.
The watcher runs only with this channel, stops after observing start and
preserves the original deadline. If no live marker is seen, report unavailable
and keep the caller’s existing deadline.

Use [trusted invocation settlement](handoff.md) for the separate external
producer’s final and [measurements](measurements.md) for phase accounting.

## Cancel an execution

Cancellation uses `ExecutionCancellation = {file,id}`. An execution owner calls
`requestExecutionCancellation(token, signal=15)` **before** its supported owned-process stop. Atomic first-intent
publication is durable and immutable (`{schema:1,id,signal}`, signal 1/2/15). `RemoteCheck.cancellation` and
`StackRun.cancellation` accept this token. CLI launchers use `REMOTE_CHECK_CANCELLATION_FILE` and
`REMOTE_CHECK_CANCELLATION_ID`. Admission, upload completion and the immediate command boundary check it. A bounded
observer also aborts active operations. Cancellation cannot become transport unavailability, retry, re-placement or
local fallback. `workerCheckCancellation(id,cwd)` supplies the supported logical check token and
`requestWorkerCheckCancellation(id,cwd,signal)` publishes intent without killing processes or changing task state.
Detached waiters honor this intent without rerunning or overwriting original terminal custody. Linux local commands
reuse the identity-safe subreaper/pidfd teardown, including detached TERM-resistant descendants, before returning
capacity. Uncancelled remote transport failure remains non-green and does not start a local replay.
