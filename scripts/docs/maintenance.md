# Maintain the check-host dependency cache

Start with the run’s preparation receipt. If a dependency failed to install,
diagnose the failed preparation before considering host-wide cleanup. A cache
miss, invalid entry and host capacity alarm have different remedies.

## Read preparation evidence

[Host preparation](../remote-check.ts) runs under the
[physical deadline](transport.md#prepare-and-execute). A failure returns
infrastructure status 70 and writes `preparation-status.json` and
`exit-status` when terminal. The diagnostic identifies host, run, phase,
elapsed time and observed active package names and versions from owned
working directories and package metadata. Separate previously observed
packages from active ones. A missing observation stays unknown.

For an `install/preparation` deadline, the lifetime monitor reports the preparation
budget in `limitMs`. The `preparation-io-lock` marker precedes opening the lock file.
Only a refused acquisition sets `preparation-io-wait`. Its `phaseElapsedMs` measures
time since the first observed refusal. It cannot identify the holder or prove
continuous contention. Successful timing keeps both intervals in `preparation-io-lock`.

No command or successful install marker is produced after failed preparation.
A signal or transport failure leaves systemd in charge of stopping and reaping
owned installers, including detached grandchildren, before releasing capacity.
After preparation succeeds, clearing residual command descendants preserves
native status. Local command supervision also reaps detached descendants on
runner death before inherited capacity locks become free.

A successful preparation writes `preparation-install.json` with the key,
hit or miss, package versions and verified native identities. `nativeCache`
records a separate hit or miss, or null on a complete-install hit. Declare the
needed [return paths](results.md#bounded-returned-artifacts) at launch.

## Locate the relevant cache

| Host path | What belongs there |
| --- | --- |
| `/srv/rezics-check/pinned-bun/<version>-<build>/package/bin/bun` | Exact Bun revision verified before every run. A missing or stale binary triggers a download. |
| `/srv/rezics-check/browsers` | Shared pinned Chromium installation. |
| `/srv/rezics-check/bun-cache` | `BUN_INSTALL_CACHE_DIR` for downloads. A package download cannot supply lifecycle outputs. |
| `/srv/rezics-check/dependency-artifacts` | Verified complete installations and the separate native artifact layer. |
| `/srv/rezics-check/datasets/dumps/downloads` | Pinned VNDB and Bangumi walk archives, restored and extracted on the host before the run slice. The walk uses `REZICS_DATASETS_DUMP_CACHE` so public dump rotation cannot change the pin. |
| `<run-directory>/bun-runtime-transpiler-cache` | Per-run `BUN_RUNTIME_TRANSPILER_CACHE_PATH` removed with the run. |

Only consider removing the pinned Bun cache when no runs are active and the
host can download the exact runtime again from the npm registry. The next
run will require that download.

### Complete and native artifacts

The shared key covers every `package.json`, `bun.lock`, `bun.lockb`,
`bunfig.toml`, `patches/`, Linux platform, architecture and libc, runtime
build and pinned Bun revision. Unrelated source changes can reuse the same
key on the same host.

1. On a complete miss, run `bun install --frozen-lockfile` with all lifecycle
   scripts. Record changed or generated files, symlinks and deletions including
   native binaries and workspace lifecycle outputs. Exclude disposable
   compiler caches. Express dependency patches through `patchedDependencies`.
2. The immutable native layer contains only installed workerd and Bun and
   their platform packages, verified binaries and links. Use it to seed
   a private install after a complete miss. Always run the frozen lifecycle.
   Compare package name and version regardless of traversal order.
3. Cold publication verifies each installed workerd binary’s exact dated
   version and every Bun package binary’s pinned revision. A package installer
   can swallow a binary execution error. Verify the project’s public
   `bin/task` once within 30 seconds, excluding Bun store copies. Go Task is
   a pinned project dependency and requires no global installation.
4. Verify hashes, modes and symlink targets on every use. A per-key kernel
   lock serializes publishers. Lock wait and verification consume the same
   deadline. Publish by verified atomic directory rename. An aborted publisher
   cannot expose a partial entry. A timed-out waiter cannot delete another
   publisher’s cache. Each run gets private copies of installed files.
   Changed inputs or damaged entries require rebuilding.

### Foreground admission

Both artifact layers share the [host byte budget](hosts.md#hosts-file),
defaulting to 20% of the filesystem with a separate 32 GiB free-space floor.
Before writing, evict unlocked least-recently-used entries until the artifact
fits. Foreground eviction reads `.cache-bytes` and per-key locks. It cannot
walk payloads or wait on held locks. Background maintenance measures unknown
older entries.

On ENOSPC or another optional publication I/O failure, skip caching without
retry. Keep native validation and the command result. Partial staging stays
private in the owned run for cleanup. Reject a corrupt replacement and mark
the existing entry invalid for background retirement, even below budget.

## Dependency garbage maintenance operations

After result classification and reaping, a one-second
`systemd-run --no-block` request registers
`rezics-check-cache-registration.service`. Registration logs failures
without altering the check. The captured program survives command changes
and run-directory cleanup. The reconciler serializes on
`.maintenance-registration.lock`, stops the older timer, verifies the
captured program’s digest, replaces a stale service or starts the current
one. Registration retries failures after five seconds.

`rezics-check-cache-maintenance.service` runs one sweep per registration,
with no restart on exit. When [host pressure](hosts.md#check-machine-pressure-and-disk)
pauses admission, defer scanning and keep cursor and markers. The service has
256 MiB memory, 20% CPU, nice 19, idle I/O class and IOWeight 1. A stable
`.maintenance.lock` permits one owner, including manual sweeps. Shutdown
cooperates between filesystem operations. systemd allows 15 seconds to stop
the whole control group.

### Inspect a host

Use the configured SSH endpoint and identity for one approved host at a time.
Set `host` and `identity` privately. Inspect both units and recent logs before
changing a service.

```sh
ssh -i "$identity" "$host" 'sudo systemctl status rezics-check-cache-registration.service rezics-check-cache-maintenance.service --no-pager'
ssh -i "$identity" "$host" 'sudo journalctl -u rezics-check-cache-registration.service -u rezics-check-cache-maintenance.service --since "10 minutes ago" --no-pager'
ssh -i "$identity" "$host" 'python3 -' <<'PYTHON'
import json, time
from pathlib import Path
status_path = Path("/srv/rezics-check/dependency-artifacts/.maintenance-status.json")
with status_path.open("rb") as source:
    raw = source.read(65537)
if len(raw) > 65536:
    raise ValueError("maintenance status exceeds 65536 bytes")
status = json.loads(raw)
print(json.dumps(status, indent=2))
unhealthy = (time.time() - status["updatedAt"] > 120 or bool(status.get("error"))
             or not status.get("measurementValid") or bool(status.get("alarm")))
print("UNHEALTHY" if unhealthy else "HEALTHY")
raise SystemExit(int(unhealthy))
PYTHON
```

A missing or invalid status must fail this inspection. A stale update, invalid
measurement, alarm or journal error needs attention. Compare `deletedBytes`,
`deletedNodes` and timestamps across observations. A live deletion can have
an old `observedAt` while `updatedAt` advances. Do not start another recursive
measurement from a check or clear status to hide an alarm.

### Restart or install the reviewed program

For a deployed current service, restart only the owned maintenance unit.
A restart discards unused reclamation credit and resumes tombstones and
remaining garbage.

```sh
ssh -i "$identity" "$host" 'sudo systemctl restart rezics-check-cache-maintenance.service'
```

Use the following replacement procedure only during approved check-host
maintenance from a reviewed checkout. It interrupts cache cleanup. The
registration program validates the current program digest and reconciles
the maintenance unit, including the former timer.

```sh
set -e
mkdir -p .temp
bun -e 'import { dependencyPreparationProgram } from "./scripts/remote-check.ts"; await Bun.write(".temp/check-cache-maintenance.py", dependencyPreparationProgram)'
scp -i "$identity" .temp/check-cache-maintenance.py "$host:/srv/rezics-check/cache-maintenance.py.next"
ssh -i "$identity" "$host" 'sudo mv /srv/rezics-check/cache-maintenance.py.next /srv/rezics-check/cache-maintenance.py && sudo systemd-run --unit=rezics-check-cache-registration --collect --no-block -p Restart=on-failure -p RestartSec=5s -p TimeoutStopSec=15s -p MemoryMax=256M -p CPUQuota=20% -p IOSchedulingClass=idle python3 /srv/rezics-check/cache-maintenance.py register /srv/rezics-check/dependency-artifacts'
```

Wait for the existing registration to finish before requesting another one.
Inspect the service and status again. Installation of a source revision alone
cannot establish which program is running on the host.

## Sweep bounds and recovery

An atomic schema 4 work record checkpoints namespace and tree traversal.
Each sweep spends at most 8,192 work units and pages 128 namespace records
at a time. Record validated relative path components, entry names and inode
metadata in `.sweep-state.json`. Locate a saved name in a newly opened
stream after restart. Directory cookies cannot survive that restart reliably.

Open one no-follow directory stream at a time. Unlink symlinks. Resume deletion
from the remaining namespace without a recursive stack or one descriptor per
level. Partial measurements stay invalid and cannot authorize detachment.
Neither measurement nor deletion holds a global cache or preparation lock.
Use stable per-key locks and revalidate inode and last use to protect active,
newly reused or replaced entries. Physically measure older entries with unknown
or malformed sizes.

### Account for actual reclamation

- Each singleton maintenance process starts with zero credit, capped at
  64 MiB. Only successful unlink or rmdir with the parent fsynced earns
  credit. Measure allocated bytes as Linux `st_blocks × 512`. Exclude
  files with remaining hardlinks. A rename, file length, elapsed time or
  free-space change supplies no credit.
- Drain detached garbage first. Only after fresh complete measurement can
  detachment debit the entry’s full allocation before rename. Drain each
  detached entry before considering another. Aggregate admitted bytes cannot
  exceed reclaimed bytes in the same process lifetime.
- With insufficient credit and no detached backlog, retire one eligible
  attached entry in place. A durable `<key>.retiring` tombstone excludes
  readers and publishers before locks are released. Revalidate the inode
  on restart. Finish deletion before a second retirement. Tombstones count
  as garbage. Count each shared legacy hardlink conservatively by name.
  Exclude the stable empty `.garbage` directory itself as metadata overhead.

### Read alarms

Garbage above 5% of the containing filesystem’s total capacity logs
`ALARM garbage exceeds 5%` with host, path, measured bytes, total bytes
and threshold. The journal and `.maintenance-status.json` expose physical
garbage and fraction, timestamped attached samples, total measured storage,
bytes and nodes deleted, admitted bytes, credit, phase, memory high-water
and timestamps.

Check fixed shapes and cap diagnostic strings. Status reads allow 64 KiB,
sweep state 512 KiB and each retirement marker 512 bytes. Progress emits at
most every five seconds between operations, plus measurements, transitions
and errors. An incomplete observation reports `measurementValid=false` and
retains the previous alarm. Only a valid observation strictly below threshold
clears it. A missing status or `updatedAt` older than 120 seconds requires
investigation. `observedAt` identifies the last complete garbage measurement.
