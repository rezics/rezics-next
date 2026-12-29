# Measure check time and cost

Use the [worker ledger](../check-ledger.ts) to count time across runs. Follow one slow
attempt through its [transfer](transport.md), [installation](maintenance.md#read-preparation-evidence)
and [physical receipt](results.md#authenticate-the-physical-receipt) to explain a delay.
A quick failure and a quick successful check are different observations.

## Check cost ledger

```sh
bun scripts/check-ledger.ts summary --since 2026-11-05T00:00:00Z --until 2026-11-06T00:00:00Z
```

Choose an increasing ISO time window. Omit `--until` to end at the current time.
[Worker checks](workers.md) write each physical attempt to the main checkout’s
`.temp/check-ledger/<UTC start date>/<run id>.json`. Override both recording and reading
with `REZICS_CHECK_LEDGER_DIR`. Relative paths resolve from the main checkout and tests
use temporary directories. A record starts with `terminalStatus: "running"`. The worker
replaces it atomically as observations arrive and records the final exit and status.
A failed write warns without changing the check result.

- `byCommandClass` and `byPhase.run` clip each run to the window, including a still-running
  entry up to the window end. Check-hours add overlapping runs. A missing ledger or an
  unreadable entry can leave totals incomplete. Inspect individual run IDs, logical checks,
  rerun numbers, host, revision and argv before comparing command populations.
- Individual `byPhase` durations use the full reported phase of each overlapping entry.
  `phases.wrapperTotal` includes setup, admission and the admitted `phases.command`.
  Never add them together. `slotWaitSeconds` measures local memory or remote host admission.
  Filter raw entries separately for nested `commandPhases`.
- The summary prorates available `memoryGiBSeconds` across the run window for command
  classes and `run`. Missing integrals contribute zero to the sum. Other phases carry
  no memory attribution. Check `limits.sampleCount` and `samplingIntervalSeconds` before
  interpreting a zero. A cgroup peak alone cannot establish GiB-hours. Memory outside
  the run slice, including host-shared services, is excluded.
- `infrastructureShare` counts ended runs with an infrastructure cause divided by all
  ended runs in the sample. A zero with no ended runs carries no reliability evidence.

Commands can append one line per phase edge to `REZICS_CHECK_PHASES` in the form
`<phase name>\t<start|end>\t<CLOCK_MONOTONIC nanoseconds>`. The runner pairs markers,
reports malformed or unmatched entries and ignores those entries for durations.

If `GOAL_CHECK_WAIT_FILE` is set, remote admission and local stack leases append
positive elapsed-millisecond increments of at most 60,000. The first timer fires
after about 100 ms, then every minute. Retry loops and the end of the wait also
flush elapsed time. These hints are best effort. Installation and execution are
outside the wait.

## Read one remote attempt

Stderr reports elapsed seconds. Read each label against its own boundary.

| Label | What to count |
| --- | --- |
| `upload target selection` | Probes and polling until a viable upload target is found, once per successful selection before transfer. The later slot wait is separate. |
| `Git snapshot staging` | Local Git pack preparation or reuse, or publication on the [explicit Git path](transport.md#recover-an-explicit-git-publication). |
| `GitHub fetch` | Total host snapshot preparation on that path. Nested `shared-store lock/fetch` includes lock wait, fetch and ref verification. Nested `checkout` starts after the lock releases. |
| `rsync` | Workspace transfer. Retain the mode, bytes sent, file count and time. Separate overlay runs from ordinary transfers. |
| `slot wait` | Admission after upload. |
| `runtime and dependency setup` | Wall time from runtime selection through source verification and dependency setup. |
| `dependency phases` | On success, the dependency receipt splits `phaseSeconds` into pressure waits (including recovery), preparation and cache locks, and remaining processing. Processing includes `installerSeconds`. A complete cache hit skips Bun install. |
| `command` | Admitted command time. |
| `rsync back` | Transfer of declared outputs. |

Verify the deployed driver hash, host settings, concurrent load and reclaim behavior
before attributing a timing change to a source revision. Keep each upload mode
and cache population separate.

When cgroup counters are readable, stderr also reports the run average.

```text
remote-check: run used 12.000 CPU seconds over 3.000 s (4.00 cores), peak memory 1024 MiB on check-small
```

CPU seconds come from the run slice's `cpu.stat` `usage_usec`. Average cores divide CPU seconds by wall time
from install start through command completion. Peak memory comes from `memory.peak`.
These include the run's containers and installation, but exclude upload and admission wait.

### Check sampling coverage

The terminal phase receipt records `runner` and `phases`. `queue` measures the remote host slot wait on the caller's
monotonic clock. `preparation` and `execution` use `PhysicalResourceReceipt` boundaries on the
same host boot clock. `settlement` uses the caller's monotonic clock from observed command terminality through
verified cleanup and transport-child reaping. Missing phase boundaries are `unknown`. A physical receipt that proves
the command-start marker was never recorded makes execution `unreached`. No phase is inferred from stdout.

`PhysicalResourceReceipt` schema 1 records the configured host/run, observed host boot, owning supervisor
PID/start/group and observed per-run slice cgroup path/device/inode and actual scope systemd invocation. The owner samples only that cgroup's
`cpu.stat:usage_usec` and `memory.peak`, on a fixed 5-second cadence plus preparation, command and terminal edges
(at most 1444 rows / 500000 returned bytes under the two-hour cap). Rows contain host-monotonic `monoMs`, phase,
raw counters, `intervalMs`, interval `cores`, and explicit `unavailable`. `sampledMaxCores` is the maximum delta
CPU usage divided by its measured interval. It differs from cumulative CPU and a host processor peak. Missing counters,
generation changes and counter regression are unavailable, never zero. `memoryPeakBytes` is the native cgroup
lifetime peak, distinct from RSS. `startedMonoMs`, nullable `commandStartedMonoMs` and `terminalMonoMs` expose coverage.
An early failed install has no command start. A terminal handshake samples before normal scope removal. Forced
teardown samples before stopping owned work and reports later unavailable counters honestly. The monitor owns all
sampling, so no detached sampler can survive it. Receipts persist at `/srv/rezics-check/receipts/<run>/physical-resources.json`
and return independently over the verified current host/run boundary to `.temp/remote-check/receipts/<run>/`.
Host boot and supervisor generation are verified during recovery. Observation cannot extend a deadline, certify
termination, delay slot release or start another command.

## Check cost

Measure elapsed time separately from the sum of all runner hours. Parallel browsers can finish
sooner while consuming the same check-hours. Count overlapping savings only once.

Compare cold and warm cases separately at controlled concurrency with equal diagnostics
and test results. Report check-hours and measured memory GiB-hours from the ledger,
including coverage gaps. Count fixes to infrastructure failures separately. For cache
comparisons, hold compiler and runtime revisions, configuration, generated inputs,
dependencies and schema identity constant. A base commit alone is insufficient.
Keep shared entries immutable and use a private copy per run.

### Kernel SQL analysis

On 2026-11-06 a cold same-tree comparison on host b used one migrated database, fresh
projects and 2,001 Kernel queries. The [benchmark](../../services/kernel/scripts/benchmark-reylo.ts)
used isolated 0.6.0 dependencies. Setup and admission were excluded.

| Reylo | SQL analysis | TypeScript | Kernel typecheck (sum) |
| ----- | -----------: | ---------: | ---------------------: |
| 0.6.0 |     197.24 s |    23.47 s |               220.71 s |
| 0.7.0 |     213.52 s |    22.05 s |               235.57 s |

SQL analysis took 8.3% longer and total time rose 6.7%. Both compilers exited 2
with base diagnostics. The 0.7 run also reported JSON errors subsequently addressed.
These are times to diagnostics.

On 2026-11-05 UTC a focused `bun run --cwd services/kernel check scripts/check.test.ts`
with warm analysis on host c took 71.7 s of admitted command time. Of the 58.4 s
before tests, the database image took 22.4 s, migrations 15.6 s, schema dump 2.7 s,
analysis 1.1 s (2,001 files, none analyzed or written) and compilation 16.6 s.

A comment-only cache-module edit changed the toolchain identity and was then
reverted. Cold runs analyzed all 2,001 files in 240.3 s on host c (1,995 statement
entries written, image 68.4 s, migrations 12.6 s, compiler 19.9 s) and 264.1 s
on host b (image 234.8 s under that host’s load). A changed schema dump also
starts a cold analysis.

### Retained host-a transfer comparison

Three comparable required Kernel-check receipts on host a share ordinary one-slot priority, overlay after GitHub fetch,
0 overlay files (17 bytes sent), snapshot reuse and a dependency-artifact hit. Snapshot staging took 3.9–4.8 s, shared-store lock/fetch 0.71–0.92 s, checkout 1.04–1.12 s, GitHub fetch 3.1–3.4 s, and
empty-overlay rsync 2.2–2.9 s. Slot wait took 4.5–5.6 s, dependency install 13.1–16.0 s, command 10.0–10.7 s, and
return rsync 16.5–26.6 s.

The exact source commit, working-tree dirty bytes beyond the empty overlay, deployed `remote-check` hash,
concurrent occupancy, periodic reclaim state and independent disk stopgap state remain unmeasured. Do not infer these
deployment facts from integrated source. This cohort establishes only its observed 2.2–2.9-second empty-overlay phase.
No comparable non-empty host-a required-check receipts with the source/deployment context needed for comparison are
available in the retained evidence, so the original 58-second per-run upload question remains unmeasured. These
receipts do not establish resolution after admission deployment or characterize a non-empty source transfer.
