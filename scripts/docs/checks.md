# Run a check

Pick the narrowest command that can establish the required result. Follow the
[verification policy](../../docs/development/verification.md#check-selection-and-failures)
for scope and the [placement rules](../../docs/development/verification.md#check-placement)
for the execution environment.

| Need | Entry point from the repository root |
| --- | --- |
| Focused Kernel or Auth files | `bun run --cwd services/kernel check <files...>` or `bun run --cwd services/auth check <files...>` |
| One workspace’s compiler result | `bun run --cwd <workspace> typecheck` |
| Root compiler selection | `bun run typecheck` |
| Workspace checks in the gate | `bun scripts/gate.ts --workspaces <directory> [<directory> ...]` |
| Full workspace gate | `bun run check` |
| Full Kernel coverage split into serial groups | `node_modules/.bin/bun scripts/kernel-check-groups.ts <host>` |
| Startup and placement regression | `bun scripts/check-startup.ts` or its `--acceptance` selection |

For a long-running command use [worker-check](workers.md) and retain the printed
ID. If an external verifier needs an exact invocation record and a dedicated final
channel, use [check-run](handoff.md).

## Check hosts

[Stack routing](../stack-run.ts) and [worker-check](../worker-check.ts) use a
nonempty `KERNEL_CHECK_REMOTE` first. Otherwise they look for a readable
`<main checkout>/.temp/goal/remote-check-hosts.json`. An unreadable explicit
path stops placement. The main checkout is the parent of Git’s common directory.
Configure [host entries](hosts.md#hosts-file) separately from systemd limits.

Heavy and unrecognized checks require a performance-approved host. A busy host
queues a run. Subsequent probe silence or a failed transport cannot authorize a
local attempt. The gate uses the same explicit or shared hosts file. An admitted
physical checkout runs in place. Do not infer placement from a path or environment
variable alone.

A physical check under `/srv/rezics-check/runs/<id>` must match the actual
directories, unified cgroup v2 slice and scope and the live supervisor marker.
Its closed version 1 shape contains exactly `schema`, `host`, `run`, `pid`,
`started`, `group` and `uid`. The producer and receiver share the host name pattern,
run ID syntax, current UID, safe PID and start bounds and `group == pid`. A candidate
path that fails verification reports the failed predicate and stops before
nested discovery or execution. See [physical recognition](../../docs/development/check-host-recognition.md).

### Which commands can run here?

- The [classifier](../check-placement.ts) permits only recognized typecheck,
  formatter and bounded small-unit commands locally. Memory history cannot
  turn a heavy command into a local one.
- Kernel checks and ordinary SQL-mapped typechecks use performance hosts.
  Explicit local landing typechecks require `TYPECHECK_LOCAL=1` plus full
  `TYPECHECK_DEV_COMMIT` and `TYPECHECK_CANDIDATE_COMMIT` bindings.
- Auth service checks use `stackRun` for schema checks, compilation, quality
  tools and tests. `bun run --cwd services/auth check --tests-only <test-files...>`
  requires selected existing files. It skips compiler, lint and format while
  preserving placement, database setup, test lanes and cleanup.
- The isolated Auth Pages and Web browser runners share placement. Web returns
  its browser report. UI browser tests in `packages/ui` run on hosts in the gate.
- The root gate partitions workspaces into two duration-balanced groups. Each
  selected group runs only its assigned workspaces.

### Route a stack or walk

```sh
bun scripts/stack-run.ts [--keeps-files] [--returns <path>]... [--slots <n>] [--estimate-ms <n>] <label> <root> <cwd> -- <command...>
```

Declare workspace-relative paths for [returned files](results.md#bounded-returned-artifacts).
Required values must travel with the command. The host does not inherit the
caller’s environment. `REZICS_STACK_REMOTE=off`, `REZICS_STACK_SLOT`,
`KERNEL_CHECK_ON_REMOTE`, `REZICS_STACK_LEASE` and worker-check’s `--local`
cannot override heavy-check placement.

A scoped [native or browser walk](../../docs/development/stack/walks.md#walk-stacks)
can run one bounded local stack through `bun services/auth/scripts/dev-stack.ts walk -- <command...>`.
Set `GOAL_TASK_ID` and list `native`, `browser` or both comma-separated in
`GOAL_ACCEPTANCE_REQUIRES`. With worker-check use a UUID task ID and a positive
integer `GOAL_ATTEMPT`. The walk stays on its worker. A stale unit context cannot
authorize one. Other commands still follow normal placement.

## Compiler checks

Run the [Kernel migration preflight](../../docs/development/checks/evidence.md#fast-preflight-for-focused-kernel-checks)
before a generic prepared command that bypasses the recognized entry points.
The normal worker path checks the exact checkout’s Kernel `check`, `test` and
`typecheck` commands before launch or upload.

[Compiler placement](../../docs/development/compiler-check-placement.md) owns the
selection descriptor and credential rules. A direct Auth typecheck normally
creates one throwaway database with both Kernel and Auth migrations because
Auth imports Kernel SQL. Its private Reylo view and database survive through
Bun exit or launch failure and owned cleanup. Outside an admitted check-host
run an explicit `DATABASE_URL` exits 75 before relocation. Inside an admitted
run the supplied URL replaces the throwaway database.

Auth prepares a schema, toolchain and content keyed Reylo view for Auth SQL
and imported Kernel SQL. It seeds this view from a compatible Kernel snapshot.
Explicit `REYLO_CONFIG` or workspace `.reylo.yaml` settings bypass this shared
cache. [Kernel SQL analysis](../../services/kernel/scripts/README.md) explains
the immutable host-local cache. Image preparation, migrations, SQL analysis
and TypeScript checks have separate phases.

[Native setup](../../docs/development/stack/walks.md#native-preparation-before-useful-web)
uses [the Auth stack helper](../../services/auth/scripts/dev-stack-native.ts)
to prepare the Kernel view before imports and share it with ordinary Auth,
Kernel and Worker children. It reuses the mounted website projection during
setup and frontend binding. Auth reads its own SQL files as text on this route.

Web delegates public typecheck selection, placement and the migrated compiler
database to root. Root invokes `typecheck:root` with Web’s mapper configuration.
[Web’s typecheck script](../../apps/web/scripts/typecheck.ts) runs the scripts
project even after application errors. The gate uses those same Bun commands.

### Diagnose a compiler failure

Preserve the exact workspace argv, phase, status, diagnostic file and line.
A located SQL diagnostic is a type error. TS18075 at `contentMappers` in
`tsconfig.json` signals a missing mapper link. TypeScript resolves `reylo`
from the declaring tsconfig directory upward. Check the workspace
`node_modules` link from `bun install --frozen-lockfile`. The native engine
loads later for SQL analysis. Root classifies TS18075 alone as infrastructure.
A located TypeScript, JavaScript or SQL error in the same output can make
the workspace result `type-errors` unless an infrastructure status takes
precedence.

In a 2026-11-06 diagnostic from `apps/web`,
`tsc --noEmit --runExternalCode -p tsconfig.json` loaded the mapper and
reported missing `DATABASE_URL` on SQL files. With no ancestor `reylo`
link the same setup reported TS18075 at the config value. The failing
remote identity was never captured, so this comparison cannot identify
a particular remote install.

Root, Kernel and Auth classify check-host loss, signals, timeout and placed
infrastructure exits 75, 124, 130 or 143 as infrastructure status 75 and retain
the raw status and placement phase. Preserve database setup, cleanup and launch
exceptions. An ordinary compiler failure keeps its own status. See
[failure classification](../../docs/development/compiler-check-placement.md#execution-failure-classification)
and [typing evidence](workers.md#compiler-input-receipts).

## Gate selection and reuse

The gate requests four slots per group by default (`GATE_REMOTE_SLOTS` overrides this).
It partitions eligible hosts between groups when at least two qualify by configured slot count.
Otherwise both groups use the original hosts file. Admission still checks actual slice capacity.
`GATE_CONCURRENCY` controls workspace concurrency inside each group. Group results return to `.temp/gate/`.
Within an admitted group, Gate reuses a clean, unexpired workspace pass from the same check host when its
command, installed toolchain, environment, workspace dependency closure and shared inputs match. The index
and actual prepared source bytes are checked, including tracked or untracked overlays. Gate records each
workspace pass after its command completes and its input key is rechecked. The record names the original
run and requires that run's retained prepared-input receipt, so a later group failure or interruption can
leave a usable workspace pass. A reused outcome names that run and revision in the group report.

The groups still go through admission, install and toolchain checks. Web's native release check,
unrecognized check recipes and live commands always run on the current candidate.
Unknown directories, missing
assigned workspaces and unexpected report fields fail the gate. An empty group launches no command.
A release requires at least one workspace outcome.
Gate adds repository-local peer sources and fixtures used by each audited recipe to its declared package
closure. Update those bindings when a recipe starts reading outside its workspace and declared dependencies.
Auth Pages binds Auth service source, Kernel's handle policy and access contract, and its shared Web fixtures.
The stable Auth Pages recipe can reuse a pass from a clean start. The post-check key permits the locale,
route and build outputs that this recipe creates, and existing outputs or workspace dotenv overrides
require a fresh check. Browser workspace checks also bind the installed Chromium files. Legacy aggregate
reports, streamed progress and generic check-results rows lack the workspace source and completion binding
needed by this path. An eligible workspace needs a physical pass to establish that binding.

[The gate](../gate.ts) reads exact workspace directories. When the selection
includes inputs outside a package’s ordinary dependency closure, update
[the reuse rules](../gate-workspace-results.ts) alongside the recipe.

### Full Kernel checks

[The Kernel coordinator](../kernel-check-groups.ts) requires one named approved
performance host with an 8 GiB per-run limit. It checks the file plan against
the exact source inventory, then reserves 8 GiB for each serial group of up to
32 files and runs one file at a time. The first group also runs global Kernel
typecheck, lint and format. Later groups use the tests-only selection.

The printed `.temp/kernel-groups-*` directory contains the plan and each
physical settlement. For each group require a distinct run, matching host,
source and native exit 0 without lifetime failure, verified cleanup and a reaped
transport. Only the coordinator’s successful exit covers the full Kernel
workspace. Gate’s other workspaces require their own outcomes.

## Test lanes

[The lane runner](../test-lanes.ts) starts a separate `bun test` process for
each Kernel, Auth or Web file. Bun’s dot reporter preserves stdout and stderr.
The runner prints each file’s output when it finishes. Auth starts two native
lanes by default. Use `AUTH_CHECK_CONCURRENCY` to override that count.

Files with recorded times run longest first, then files without records.
Timings normally live under the main checkout. `<SERVICE>_CHECK_TIMINGS`
selects another directory. Remote commands set the Kernel and Auth directories
explicitly because disposable checkouts lack Git metadata. Do the same for
other callers without Git metadata when they need timings.

| Per-file limit | With a record | Without a record |
| --- | --- | --- |
| Silence | Greater of 10 minutes or 3× longest test or hook | 30 minutes |
| Wall time | Greater of 30 minutes or 3× recorded wall time | 2 hours |

A heartbeat every 60 seconds reports the file, elapsed and quiet time and both
limits. Hitting either stops the process group, drops its database and fails
the file with the recorded times and last 40 output lines. Retain its prior
timing record. A stopped file is ineligible for load or growth retry.

Capture observes exit and stream completion once each in either order, with
one active timer. Ten seconds after SIGTERM the group receives SIGKILL even
if its leader exited. Output draining has one further second before reader
cancellation.

## Test isolation

[Root Bun configuration](../../bunfig.toml) preloads
[test-environment.ts](../test-environment.ts) before
[stack admission](../stack-lease-preload.ts). Each invocation gets a private
`.temp/tests/run-*` directory, including failed runs. Set up any fixture repository
or registry there. The preload clears the task and thread identity, registry,
routing and inherited Git variables, sets a Git discovery ceiling and passes the
host selection and wait recorder directly to the router. A fixture cannot use
the live checkout’s registry as its own.

## Startup regression

[check-startup.ts](../check-startup.ts) runs compiler database, SSH, remote
transport, command lifetime, stack, walk, worker memory, placement, Kernel
startup, Auth composition and Web dual-program and ratings cases sequentially.
It preserves argv, phase and raw status. Auth composition uses a migrated
Kernel/Auth compiler database through test exit and cleanup. Reap result-wait
clients and heartbeat children before removing their fixtures. Keep at most
one outstanding heartbeat channel.

`--acceptance` adds the live root relation selection, Home and VN Realm walks
and Auth native/browser cases. Each native suite prepares its own development
database without an inherited compiler URL. The native ratings walk requires
explicit opt-in. A skipped or absent observation cannot establish acceptance.
