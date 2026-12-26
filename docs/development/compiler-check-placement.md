# Compiler entrypoint placement

Root `bun scripts/typecheck.ts`, Kernel `bun run --cwd services/kernel typecheck` and Auth
`bun run --cwd services/auth typecheck` share one physical admission boundary. SQL-mapped compiler work, including
database preparation and Kernel construction, uses [performance-approved hosts](../../scripts/docs/hosts.md#hosts-file). Missing hosts, native nonzero exit,
transport status 75 and cancellation are terminal results; none authorizes local replay. Local/off environment
markers do not change this rule.

For an interrupted or nonzero command, [classify the failure and inspect its receipt](checks/compiler-failures.md).

`recognizeCheckHostRun` checks the entrypoint's own source directory using the existing
[physical receiving predicate](check-host-recognition.md). Root overrides, database URLs and environment markers
cannot select its evidence. Admitted execution continues inside the same run without another host admission. The
optional recognition/placement/database dependencies are inert test seams, never environment configuration. A null
placement response without physical recognition is refused with status 75.

[Worker-check](../../scripts/docs/workers.md) validates migrations for exact-checkout Kernel `check`, `test` and `typecheck`
entrypoints, including schema-emission options, before the worker budget stamp or remote upload. It uses the shared
side-effect-free validator, while the Kernel receiver retains validation for different frozen input or clock.

The root entrypoint computes affected workspaces and their transitive dependent closure before admission. An empty
selection returns zero; selected pure workspaces execute locally without host or database work. A selection containing
SQL work relocates in its entirety before any database or workspace process starts. The remote command carries a
versioned JSON `--selection=` argv element with the exact changed-file list, or null for all workspaces. This preserves
both `TYPECHECK_CHANGED` and the programmatic changedFiles option. Decoding accepts only the two declared fields,
version 1, at most 4096 relative paths of at most 4096 characters and at most 65536 encoded bytes. Control characters,
absolute paths and traversal segments are rejected. Empty lists and an absent list remain distinct. Arguments are
data, never shell commands or evaluated code. Arbitrary source-root overrides are unavailable for production SQL
runs; the source checkout and its pinned Bun continue to own execution.

An explicit developer `DATABASE_URL` is used unchanged only within already admitted custody. Outside that custody,
status 75 explicitly refuses relocation: the current producer has no declared safe representation for these precise
credentials and SQL semantics. It neither copies credentials nor substitutes a fresh database. A normal admitted
root run prepares one database with both schemas, shares it with the selected workspaces and removes it after all
consumers finish. Direct Kernel and Auth retain their existing migration, SQL analysis, construct, diagnostic,
failure-status and cleanup behavior. SQL content mappers and the selected tsconfig are unchanged. A workspace whose tsconfig names a content mapper declares that mapper's package itself, so the mapper resolves from that workspace (Web declares `reylo` 0.13.0 in `devDependencies` only, beside its `contentMappers` entry).

Web's typecheck and check gate share [the Bun commands](../../apps/web/scripts/typecheck.ts).
Run the application with `--threads=1` and the scripts project with default concurrency, even if the
application reports errors. On host B at `78743f9bb27bd`, default concurrency exceeded 250 seconds on
the application. One thread reported the same 68 diagnostic headers as tsc in 94.2 seconds.
Both projects use `--runExternalCode` and report all diagnostics.

Decision: Web prepares SQL-derived types once per migrated schema with Kernel's immutable Reylo analysis cache, which
covers the Kernel SQL imported by Web's compiler programs. Both programs share that prepared view; unchanged schema
and SQL reuse it across runs, while timings report SQL type analysis and each TypeScript program separately.
Warm-cache measurement on check host a: SQL analysis took 4.06 s, `tsconfig.json` took 20.28 s, and
`tsconfig.scripts.json` took 11.91 s; the remote command completed in 108.56 s with all 2,028 Kernel SQL files reused.

Repository-relative `REYLO_CONFIG` is a bounded explicit `--reylo-config=` argv input, revalidated by the receiving
entrypoint. Paths resolve from each selected SQL workspace and must remain inside the checkout. External/absolute
projects are explicitly unsupported. Kernel's core or existing module `--emit-schema=` modes (a comma-separated selection such as `library,search`) declare their bounded
schema.sql returns. Disposable compiler analyses are consumed within the same run, not returned recursively.
`--emit-client` declares the closed [Kernel client output profile](../../services/kernel/docs/client.md#client-declaration-output-placement).
Its bounded versioned bundle uses the existing physical return pipeline. Source, attempt and complete byte custody
must validate before whole-tree publication, including deletions. Already admitted direct execution and nested placement
use that same profile; external projects remain unsupported.

## Scope decisions and source reading

An explicit database URL cannot travel with a relocated compiler. Use it only inside an admitted
physical check. The selection descriptor carries changed files so the entry point can compute the
dependency closure. A full descriptor overrides destination-side selection. Pass configuration in
argv because the producer leaves the caller’s environment behind. See
[compiler checks](../../scripts/docs/checks.md#compiler-checks) for the workspace commands and
[host placement](../../scripts/docs/checks.md#check-hosts) for admission.

## Bounded launch and preparation

Official remote launches carry the generated command/source envelope on SSH stdin. Only a fixed Python receiver,
byte length and SHA-256 digest occupy the SSH command argument. The receiver accepts at most 1 MiB, requires the
complete exact-length digest before execution, and executes an anonymous script file with command stdin closed.
The lifetime monitor and systemd scope execute run-owned script files, so moving bytes off SSH argv does not merely
move E2BIG to another process boundary. The original command arguments, source checks, run identity, physical terminal
receipt, cancellation, output-tree receiving (including deletion) and verified run-directory cleanup still apply.
The 1 MiB bound is a launch-input bound; existing command/source and output limits remain unchanged.

[Remote preparation](../../scripts/docs/transport.md#prepare-and-execute) defaults to a 900,000 ms
absolute deadline, also bounded by the physical run lifetime. Failure diagnostics add `stalledPhase`,
`phaseElapsedMs` and up to 16 owned process PID/state/kernel-wait records to the existing infrastructure failure.
The last phase is atomically recorded under run scratch before base refresh, runtime verification/download,
Git restoration, source validation, source/native cache locking/verification, frozen installation, publication and
restore. Both the stream supervisor and independent lifetime monitor capture evidence before reaping descendants;
no command arguments or environment values enter these diagnostics. Empty package observations remain unknown.
Historical SSH/disk/memory observations do not identify the cause of a preparation stall; flock/rsync contention
requires actual phase/wait evidence. A preparation failure remains compiler-not-started, never a typing result.

### Recover a prepared Web check

[The Web adapter](../../apps/web/scripts/check-placement.ts) selects a separate clean, committed
driver in the same Git repository. Use `WEB_CHECK_DRIVER_ROOT` for an explicit absolute checkout.
Its HEAD must be an ancestor of canonical `refs/heads/dev`. Keep unrelated working changes intact.

For a lost producer, [inspect the registered invocation](../../scripts/docs/handoff.md#reconcile-a-lost-producer).
Retain the original source, command and physical run identities. A claimed descriptor cannot be
used again. Reconcile only the recorded run and keep missing native evidence unknown. A later
[prepared invocation](../../scripts/docs/handoff.md#out-of-process-prepared-handoff) has its own
identity and cannot qualify an earlier command. Unit results do not authorize replay and cannot
establish consumer, native or browser acceptance.
