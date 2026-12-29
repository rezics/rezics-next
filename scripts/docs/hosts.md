# Configure a check host and diagnose waiting

[Placement](checks.md#check-hosts) selects a host pool. [Admission](../remote-check.ts)
decides whether the command can start on an approved host right now. If a run
is waiting, inspect the latest slot line before changing the host file. A free
slot cannot absorb a request that exceeds the memory or disk budget.

## Hosts file

Set `KERNEL_CHECK_REMOTE` to a readable local JSON file, or use
`<main checkout>/.temp/goal/remote-check-hosts.json`. Keep private configuration
outside Git. Use actual host limits and a private identity path accessible to
the caller. The following example illustrates an already approved host with
four effective slots.

```json
{
  "hosts": [
    {
      "name": "check-example",
      "address": "root@check.example",
      "identity": "/private/path/operator-ed25519",
      "performance": true,
      "memoryMaxGiB": 32,
      "memoryPerRunGiB": 8,
      "cpuQuotaPercent": 800,
      "slots": 4,
      "processorsPerSlot": 2,
      "dependencyArtifactBudgetBytes": 200000000000,
      "freeDiskFloorBytes": 34359738368
    }
  ]
}
```

`readHosts` requires a nonempty `hosts` array. Each entry has these settings.

| Field | Meaning |
| --- | --- |
| `name` | Use a distinct name matching `^[A-Za-z0-9][A-Za-z0-9-]{0,63}$` for logging, SSH multiplexing, targeting and the supervisor marker. |
| `address` | SSH destination in `user@host` form. |
| `identity` | Nonempty path to the caller’s SSH private key. Use only this identity with batch authentication. |
| `performance` | Optional boolean. Only an explicitly approved `true` makes a host eligible for heavy checks. |
| `memoryMaxGiB` | Positive host memory bound. Match the provisioned slice. |
| `memoryPerRunGiB` | Positive hard limit per nested run slice and scope, no greater than the host limit. Defaults to 6 GiB. `MemorySwapMax` is zero. |
| `cpuQuotaPercent` | Positive limit. 100 represents one processor. Match the provisioned slice. |
| `slots` | Positive integer ceiling on concurrent slot units, including express. |
| `processorsPerSlot` | Positive finite processor requirement per slot. Defaults to 2. |
| `dependencyArtifactBudgetBytes` | Optional positive safe integer. Defaults to 20% of filesystem capacity for the combined allocated source and native artifacts. Evict unlocked least-recently-used entries before writing. Held locks protect active entries. |
| `freeDiskFloorBytes` | Optional positive safe integer. Defaults to 32 GiB free on `/srv/rezics-check` after eviction. |
| `fallback` | Optional boolean. Non-gates prefer a startable non-fallback host. Gates ignore this field. |

An edited file cannot resize a systemd slice or grant physical recognition.
[The receiving predicate](../../docs/development/check-host-recognition.md)
checks the run itself.

## Admission and queueing

Rank hosts by resource-backed free slots, then measured memory headroom.
A single-slot request first prefers hosts without a waiting gate. Retry races
against other callers. Probe every five seconds by default or use
`REMOTE_CHECK_POLL_MS`. On pre-command transport retry, prefer viable hosts
without a failure in the current invocation. Previously failed hosts remain
candidates when untried hosts cannot accept the run.

### Compute capacity

Use the smaller of the configured processor limit and the quota divided by the
period in `cpu.max`. Fall back to the configured value when unlimited or
unreadable. The [capacity function](../remote-check.ts) gives these limits.

```text
C = min(slots, floor(processors / processorsPerSlot), floor(memoryMaxGiB / memoryPerRunGiB))
O = max(0, C - 1)      ordinary slots
G = max(0, O - 1)      gate slots
```

The example above allows four total slots, three ordinary and two for a gate.
A host with 28 GiB and 6 GiB per run can accept at most four runs even with
more processor slots. The shared 8 GiB limit addresses a measured Web plus
SQL compiler workload that exceeded 6 GiB. In one three-hour sample 20 of
131 runs were OOM-killed. Use the actual configured limit in calculations.

### Check machine pressure and disk

Skip new admission, including gates and multi-slot checks, when any of these
conditions holds.

- One-minute load exceeds 1.5 times slice processors.
- Machine `MemAvailable` falls below 4 GiB.
- Free space under `/srv/rezics-check` falls below the host floor after eviction.
- `/tmp` has less than 4 GiB free or fewer than 65,536 free inodes. The byte
  threshold protects the machine’s RAM when `/tmp` is tmpfs. Inodes can run
  out separately.

The wait line reports each answering host’s disk and memory reservation.
[Host pressure](../check-host-pressure.ts) shares a bounded state in the slot
directory between admission and the existing supervisor.

| Observation | Action |
| --- | --- |
| Memory-full PSI at 1% or I/O-full at 10% | Pause new heavy commands. |
| Memory-full below 0.2% and I/O-full below 2% for 30 continuous seconds | Resume admission. |
| Memory-full at 5% or I/O-full at 25% for 15 seconds | An ordinary run, including a multi-slot run, may stop only its own identity-verified process tree. |

Placement and slot admission both require a boot ID and clear memory and I/O
full PSI readings. An unavailable sample breaks both continuous intervals
without clearing a pause or the cooldown. A busy state lock blocks admission
with a separate diagnostic. Neither condition can stop a run. After upload, a lock
collision can defer moving the workspace to an eligible alternative by one
ordinary admission poll while no lease is held. Each poll checks all hosts again.

The supervisor samples every two seconds. A host-wide 30-second cooldown
prevents simultaneous stops. Gate, landing and critical runs stay protected.
The lifetime receipt records `phase=host-pressure`, the measured percentages
and sustained duration independently of elapsed time. The diagnostic starts
`remote-check: infrastructure failure: host pressure interrupted owned run`.
Exit 124 requires matching physical host/run evidence for infrastructure
classification. A published command result remains authoritative through
[separate cleanup](results.md#command-result-and-returned-output-custody).

### Check the reservation

Worker-check passes the measured class weight with `--memory-gib <positive integer>`.
Other callers without a request reserve 2.5 GiB **per slot**. Under `reserve.lock`,
each held slot contributes its recorded reservation. Ignore stale files for
free slots. For `n` slots at `m` GiB each, require both conditions at ranking
and physical take.

1. Held reservations plus `n × m` fit the lower of configured host memory and
   effective `memory.max`, using the configured limit when unreadable.
2. The requested bytes fit current headroom. Use
   `max(0, memory.max - memory.current + inactive_file)` or machine
   `MemAvailable` when slice memory is unreadable. Anonymous memory stays charged.

If no answering host fits, attempt `min(shortfall, inactive_file)` through
`memory.reclaim` once and re-probe. Missing or unwritable reclaim support does
not fail a run. The wait line reports reclaimable cache. Node compile caching
is disabled, Bun transpiler caching stays run-local and only the slice’s
inactive file pages are reclaimed after install. A kernel OOM kill exits
137 with `check exceeded its memory limit (<n> GiB)` and the current test
from command output or the last test path in argv.

### Gate and express capacity

Only a standard-priority, non-gate, single-slot request with an estimate at most
120,000 ms qualifies for express. It prefers ordinary capacity. A long or
unestimated request cannot take express. The estimate also informs
[physical lifetime](transport.md#remote-run-lifecycle). It promises neither
FIFO order nor a 120-second deadline.

A live landing or critical waiter gets first opportunity on its selected
host for at most one configured poll, bounded by its finite estimate.
Eligible later requests may then use spare capacity without reordering the
priority queue. Preserve actual slot, memory, gate and express limits. Remove
an abandoned marker only when its lock proves holder exit.

A waiting gate takes `gate-wait.lock` over SSH. Reserve the full `G` even
for a smaller request. Non-gates can then occupy at most `O - G` ordinary
slots. Short runs can still use express when their reservation fits. The
gate uses ordinary slots only. Reduce an oversized request to the largest
answering host’s `G`. If no positive `G` exists the gate fails. At least
three effective slots are required.

The drain bound starts when the gate obtains its marker. It covers the
remaining lifetime of original holders plus probing and acquisition overhead,
assuming they finish, the host remains reachable and memory becomes available.
It cannot bound competition for the marker or unreachable hosts.

A multi-slot request takes all slots atomically on one host or takes none.
A waiting non-gate holds no slots or reservation. Cap ordinary requests at
half the smallest eligible answering host’s capacity, rounded down with a
minimum of one and bounded again by ordinary capacity. Ignore hosts without
ordinary capacity when an ordinary-capable host answers. Excess requests fail
before waiting. Reduce both concurrency and slot request.

## Provisioning

Use [provision-check-host.sh](../provision-check-host.sh) for approved check
host changes under the host administrator’s authority. The provisioner needs
a root SSH account or equivalent privileges, prior host-key trust and a
readable identity. Memory and CPU arguments are positive integers.

```sh
scripts/provision-check-host.sh <user@host> <identity> <memoryMaxGiB> <cpuQuotaPercent> [penaltyExemptCIDRs]
```

The script detects Debian-family or Fedora/RHEL-family systems from `/etc/os-release`.
It installs missing Git, rsync, archive, download, certificate, locking, Bash and Python 3 tools with apt or dnf.
Python 3 must provide `os.pidfd_open` and `signal.pidfd_send_signal` (3.9 or newer), and Linux must support pidfds
and `PR_SET_CHILD_SUBREAPER`. Provisioning validates those primitives before admitting the host.
It installs pinned Bun and Node versions under `/usr/local` when their versions differ.
It asks the pinned Playwright CLI for the Chromium and headless shell locations in the shared browser directory.
A version marker is reusable only when both expected files are regular executables for the host architecture.
The provisioner rejects symlinked executables.
Debian uses Playwright’s `--with-deps`. Fedora skips that apt-based step. Both keep other installed versions.
If Playwright reports an install but an executable is still missing or invalid, drain browser checks on the host.
Move only the reported revision directories, if present, out of the shared browser directory. Rerun
`scripts/provision-check-host.sh` with the same arguments. The script verifies both files before writing the marker.
Docker and any remaining browser system libraries must already be available.
It removes the two old shared Bun runtime transpiler caches and creates the check directories.
It writes `MemoryMax` and `CPUQuota` into `rezics-check.slice`, reloads systemd when needed and starts the slice.
Rerunning with the same settings avoids rewriting unchanged configuration.

For loopback, use a dedicated key restricted to `127.0.0.1,::1`. Keep the
private key in approved private storage. Establish key-based login and
host-key trust using the host administrator’s procedure. Configure
`root@127.0.0.1` and leave resources for the machine’s other work. The script
recognizes `127.0.0.1`, `::1` and `localhost`. It provisions tools, caches,
browsers and the slice while leaving sshd and its authentication policy
unchanged.

For other destinations, `/etc/ssh/sshd_config.d/90-rezics-checks.conf` sets `MaxStartups 100:30:300`
and `MaxSessions 64`. These allow parallel connection starts and multiplexed sessions.
An optional fifth argument supplies comma-separated IPv4/IPv6 CIDRs for `PerSourcePenaltyExemptList`.
Use the check callers' source networks. Without that argument, existing exemption lines in this drop-in survive.
Every supplied CIDR is validated before connecting. Other old drop-in contents are replaced.
The script runs `sshd -t` before reloading `ssh.service` on Debian or `sshd.service` on Fedora.
Validation failure restores the previous drop-in and does not reload sshd.

## Adding, resizing and removing a host

1. Choose a reliable SSH route. Use a direct connection when available and
   measure sustained transfer. Never chain `proxy || direct` in a single
   `ProxyCommand`. Reconnecting inside the same stream can produce
   `Bad packet length 1397966893` (`SSH-`). See
   [shared connection recovery](transport.md#shared-ssh-connections).
2. Start with a small slice with at least two effective slots for ordinary
   checks and three for gates. Provision the matching CPU and memory limits
   before advertising capacity. Coordinate the separate host-wide
   `rezics-docker-prune.timer` with the operator. The intended 15-minute
   schedule runs `docker container prune -f --filter until=1h` for stopped
   containers. The provisioner does not install this timer. Old worktrees without `--rm` once left
   about 475 stopped containers, pushing startup beyond 120 seconds.
3. Measure representative Kernel, Auth, browser and gate runs on a quiet
   slice and then at the intended concurrency. Inspect CPU seconds, average
   cores and peak memory including containers. For similar one-slot runs
   take the smaller of `floor(slice processors / measured cores per run)`
   and the memory packing bound. Allow variation. Set `processorsPerSlot`
   to measured demand and reserve memory per class with headroom.
4. Include express when choosing `slots`. Additional configured slots cannot
   exceed slice capacity. Use multi-slot requests for heavier commands within
   the non-gate cap. Drain before reducing limits. Reprovision CPU or memory
   changes and update the JSON entry to match.
5. Remove the host entry only after its runs drain. Leave other callers’
   runs and shared SSH connections alone.
