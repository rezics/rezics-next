# Scripts

## Architecture module maps

Path-scoped module maps include every selected owned and allowed-dependency row in deterministic module-ID order.
They group shared public-entry directories as `directory:{...}`. The character limit and truncation marker apply to
unscoped maps; a path-scoped map remains complete and can exceed that limit when its selected rows require it.

Decision: path-scoped module maps keep every selected row in sorted ID order, compact shared entry directories, and may exceed the map limit when completeness requires it; unscoped truncation stays bounded.

## Workspace imports

`bun scripts/workspace-imports.ts` checks each workspace's source and declaration files against its own manifest,
and root `specs/` against the root manifest. Diagnostics retain the workspace, source path and undeclared package;
an unrelated package's declaration failure remains attributed to that package.

Decision: extract module specifiers from TypeScript/TSX syntax with the root's pinned `oxc-parser`, including static
imports, re-exports, literal dynamic imports, import types, import-equals and literal CommonJS `require` calls.
Titles, comments, strings, regular expressions and JSX text are not imports; executable expressions inside JSX and
template substitutions are visited. A parse failure names its source file and throws rather than certifying an
incomplete scan. Existing builtin, relative path, alias and manifest dependency rules remain unchanged.

The fixture suite is `scripts/workspace-imports.test.ts`. Its repository-wide assertion has a 60-second deadline
because it parses every workspace and generated declaration; the small syntax and dependency fixtures retain the
default test deadline.

## UI control lint

Run `bun run lint:ui` at the repository root. The same review runs in `bun run lint`. It reports the file, line,
control and reason and exits with status 1 for a new finding. Use `bun run guide select` to compare
[fixed choices, commands and lookups](../packages/ui/README.md#fixed-choices). For a style override, follow
the [shared control sizes](../packages/ui/README.md#control-sizes).

- By default, compare the working tree, including untracked sources, with the merge base of HEAD and local
  `dev`. If local `dev` is missing, use `origin/dev` or, if neither exists, HEAD.
- Use `bun run lint:ui --base <ref>` for an exact Git revision, such as a PR base commit. The comparison counts
  each control and token per file, including Git-detected renames. Moving a line keeps its allowance. An extra
  occurrence of the same override is a finding.
- Use `bun run lint:ui --all` to include existing findings. This mode takes no base.

The review covers TypeScript in app and package source trees and the Overlay UI, excluding tests and
declarations. It detects HTML `<select>` elements outside the named browser form owners and imports of
the removed native control, including in stories. The caller's intended effect determines the replacement.

Style checks skip generated shadcn primitives and stories. They follow named shadcn imports and aliases for Button,
buttonVariants, Input, SelectTrigger, ToggleGroup, ToggleGroupItem and Toggle. They look for local height, radius
and pressed-state utilities in class strings, including common class merges, conditional branches, template
fragments and module constants. They also check literal inline heights and corner radii on JSX controls.

Layout, interaction feedback, wrapping at standard sizes, icon and overlay sizing, and explicit 44 px targets
remain available. Review dynamic values, imported styles, prop spreads and CSS selectors manually.

## Page data check

Run `bun scripts/page-data-check.ts --base-url <web> --kernel <kernel> [--auth-origin <auth>] [--database-url <seed-db>]`.
The checker opens the complete manifest in `scripts/page-data-sections.json`; each browser section is paired with the
native response made as the same anonymous or signed-in persona. It prints `page persona section CLASS`. DATA means
the settled reader renders native data; EMPTY means the native list and settled reader are empty without SQL proof
that an expected seed is missing; UNAUTHORIZED and UNAVAILABLE preserve the explicit native or reader state. API means a request,
serialization, authenticated 403 or other native error. WEB requires a successful native response with relevant data
and a settled reader that omits it. SEED requires a manifest-declared expected relation, a zero count from its matching
read-only SQL relation, and a settled empty reader. A candidate count alone is not API evidence.

Decision: keep routed judgment for native/page/seed contracts; pair every page section with the same persona's native
response, and classify SEED only for a declared expected SQL relation whose count is zero after the reader settles.
Unauthenticated 401/403 is UNAUTHORIZED; authenticated 403 is API. Native `index_not_ready`, preparing and unavailable
states are UNAVAILABLE. HTTP requests, page navigation, reader readiness and SQL queries are bounded. A timeout or
missing SQL evidence is reported, does not produce WEB or SEED, and makes an otherwise clean run exit 2; defects exit
1 and a complete non-defect run exits 0. Credentials and tokens never appear in output.

Decision: a committed redirect response is not a settled reader document. After navigation returns, one shared
reader deadline bounds redirect settlement, transient execution-context recovery and every section on that page.
Each observation is tied to the current committed main document's query-free URL and `performance.timeOrigin`.
Unsettled navigation, a missing section, a busy reader, context replacement and target loss retain their exact
reason in diagnostics; only that browser probe is unavailable, while its native and SQL probes still complete.
Readiness remains scoped to the requested reader, so unrelated preparation text and delayed resources do not block a
ready section. A settled empty reader records `browserProbe=run` and `reader=empty`. An unrun reader retains
`browserProbe=unrun`; its result classification is missing, while diagnostics report its reader DOM as unobserved.

Decision: A reader timeout reports the independent native response, same-origin browser ServerFn request stages,
section action stage, Home client-mount notification and selected reader DOM separately. `independentNative=unsettled`
means that the native probe produced no HTTP response; a settled native response says nothing about the browser
request. `browserServerFn` counts request starts, HTTP responses, completed or failed transports and requests still
pending, without retaining request URLs or payloads. Home's `data-home-feed-mounted` marker is false until its
client effect notifies the mounted state; false means that notification was not observed, while an absent marker
leaves Home mount unobserved. A missing selected section is a selector mismatch only after the Home mount marker is
true. The action stage distinguishes not started, started, settled and failed, so a native 200 cannot imply that a
browser action ran. The manifest selectors and shared readiness deadline stay unchanged.

The bounded Chromium fixture suite is `bun test scripts/page-data-check.test.ts`. It covers redirect recovery,
delayed unrelated resources, context replacement, independently unready sections, redirect deadline expiry, target
loss and the distinction between genuine empty content and an unrun reader. The fixture uses local Web and Kernel
HTTP endpoints and read-only SQL-count stubs; original native integration acceptance remains a separate controller
cycle. The readiness regression pins a settled native 200 alongside a pending browser ServerFn request, a present
busy reader, a missing selected section after Home mount, an unobserved Home mount notification, and a browser action
that never started.

Decision: member browser sign-in uses that same committed-document navigation, then the visible email, password and
Sign in controls under a form reader deadline. Submission waits explicitly for the Web callback redirect and requires
both the Web session cookie and the visible signed-in account control. Each main-document response records its
status, origin and path; failures name response/redirect, issuer-document, interactive-form, callback or session.
Redirect queries and underlying browser errors are omitted because they can contain authorization operands.
The retained member run establishes a document-lifecycle timeout only: it recorded no response or issuer evidence,
so it cannot establish a server-hop failure or an asset cause. Native Website authority remains independent.
The focused regression in `scripts/page-data-check.test.ts` holds an issuer's deferred script pending while exercising
the visible form and returned session; the fresh-stack fixture reuses the same helper and keeps its existing assertions.
Run only the focused selection with `bun test scripts/page-data-check.test.ts --test-name-pattern 'member browser'`;
this selection creates no seed, database or native authorization grant. Full live-stack acceptance remains separate.

Decision: seeded subject pages bind only by their declared provider source key and expected native type from the
owned `page-data-stack` worktree's `.temp/cross-media-seed/result.json`. One resolved subject ID drives the browser
route, native path/body and SQL parameters. Missing, malformed, ambiguous or wrong-type identities leave the affected
Web, native and SQL probes unrun with the provider, source key, expected type, artifact and reason recorded; these are
UNAVAILABLE observations, not product 404s. The checker reads source records from `readings` and VNDB tags from
`publicTags.currentBindings.concepts`.

Decision: Collection discovery matches the installed directory request (collection kind, limit 24,
`collectionDirectory: { order: "recent" }`, and no `kindPage`); non-success HTTP output retains only a bounded problem
code and/or constrained validation pointer, while missing and unrun probes remain separate.

`--database-url`, `DATABASE_URL` or `services/kernel/.env` supplies SQL access. `--member-token` or
`PAGE_DATA_CHECK_MEMBER_TOKEN` supplies the member Kernel bearer. For the member home feed, following feed,
follows and Library shelf, the checker preflights the required scope claims; Kernel still verifies the bearer.
Otherwise these reads use the existing local Website key in `.temp/local-stack/keys.json`, the persona's identity
sign-in, and the installed `rezics-website` authorization-code/PKCE S256/ES256 client exchange. The API resource
comes from `AUTH_AUDIENCE` or Kernel's local environment (local default `https://api.rezics.test`).

Decision: the first shared cause of the four retained forbidden reads is the identity-only `login` client's empty
scope, before any resource decision. Use only `feed_item:list`, `follow:list`, `library_entry:list` and
`progress_session:list` as required by the selected reads, through the existing approved Website registration;
never register or enlarge a client, consent or grant. Missing key, registration, current consent or required token
scope leaves those native probes unrun as UNAVAILABLE with `member-authority-unavailable` provenance and an
incomplete run. Do not retry anonymously or turn missing probe authority into an application defect. A scoped
bearer's actual 403 remains API. Other native cases retain their existing identity token path, and browser sign-in
remains independent. The scope rule is owned by [Access](../services/kernel/src/access/README.md#grant-rule),
[Accounts](../docs/accounts.md#4-clients-consent-requests-and-permission) and
[Auth's Website client](../services/auth/README.md#website-client). The seeded complete manifest is expected to finish in under
five minutes.

## Check hosts

The Kernel migration filename preflight runs during worker-check admission before its budget stamp or upload, using
the exact checkout's Kernel `check`, `test` and `typecheck` entrypoints. Its policy and receiver-side validation are
owned by [Compiler entrypoint placement](../docs/development/compiler-check-placement.md).

`bun scripts/check-startup.ts` owns the combined compiler-database, SSH/remote transport, command-phase/lifetime,
stack/walk, worker memory, root/direct placement, Kernel startup, Auth composition and Web dual-program/ratings
regression selection. It runs inside the existing placement boundary, in sequence, preserving each command's argv,
phase and raw status. Auth composition consumes a real migrated Kernel/Auth compiler database through test exit and
owned cleanup. Go Task is a pinned, trusted project dependency, installed before the immutable dependency tree is
published; it needs no global host installation. Preparation verifies the public `bin/task` identity once (30s bound)
and ignores Bun store copies of the same package. Result-wait test clients and run heartbeat SSH children are reaped
before their owned fixtures or remote directories are removed. Only one heartbeat channel may be outstanding.

After integration, append `--acceptance` to retain the original live root relation, Home and VN Realm walks and Auth native/browser suites.
Each native suite prepares its own development database, without an inherited compiler URL overriding its generated
environment. Ratings' existing native-walk opt-in remains explicit; a skipped walk establishes no native acceptance.
Ordinary landing verification typechecks each changed workspace. The combined unit selection and `--acceptance`
native/browser/root suites run after landing:

```sh
bun scripts/worker-check.ts -- sh -c 'bun run --cwd services/kernel typecheck; s=$?; bun run --cwd services/auth typecheck || s=1; bun run --cwd apps/web typecheck || s=1; exit $s'
```

`bun scripts/check-startup.ts` remains the owning combined wrapper for compiler-database, remote-check, lifetime,
walk, placement and Auth composition. Worker attempts that mix those tests into the landing typecheck wrapper are
refused before upload, except urgent briefs whose host-run budget is off. Infrastructure 75, absent results, skips
and budget refusal never establish a typing pass.

### Check cost ledger

Physical worker check runs are recorded as JSON under the main checkout's
`.temp/check-ledger/<UTC date>/<run id>.json`. Entries contain the logical check and rerun number, host, argv,
revision, start/end timestamps, exit and terminal status, and available slot wait, phase, memory, swap, pressure and
CPU measurements. Entries are first written with `terminalStatus: "running"` and atomically replaced at completion;
ledger write failures are warnings and do not change a check result.
Set `REZICS_CHECK_LEDGER_DIR` to override the directory for both recording and `summary`; relative paths resolve
from the main checkout, and test suites use temporary directories.
`slotWaitSeconds` is monotonic time spent waiting for local memory or remote host admission. It is independent of
`phases.command` and `phases.wrapperTotal`: the first measures the admitted command, while the second includes the
whole physical wrapper attempt, including admission and remote setup. A remote transport failure is never replayed locally.

Commands may append phase markers to the file named by `REZICS_CHECK_PHASES`, one per line:
`<phase name>\t<start|end>\t<CLOCK_MONOTONIC nanoseconds>`. Paired markers are returned as phase durations; malformed
or unmatched markers are ignored and reported.

Use `bun scripts/check-ledger.ts summary --since <ISO> [--until <ISO>]` to report check-hours, GiB-hours by command
class and phase, and the infrastructure share of terminal runs. Window totals clip runs at both edges and count a
running entry through the window end. Memory outside the run slice, including host-shared services, is not counted;
memory integral sampling error is bounded by the recorded interval and sample count.

A check host is a Linux machine reached over SSH. It runs a disposable copy of a checkout.
It needs systemd, cgroup v2 accounting, Docker and an SSH account with permission to manage them.
Checks share the capped `rezics-check.slice`. A loopback host uses this same protocol on the caller's machine.
Runs share the host's package cache through hardlinks. A run that writes into an installed package in place fails and
its cache entry is removed. Patch a dependency through `patchedDependencies` in `package.json`, never at run time.

This section owns the operational rules. The implementation is in [remote-check.ts](remote-check.ts),
[check-ssh.ts](check-ssh.ts), [stack-run.ts](stack-run.ts), [stack-lease.ts](stack-lease.ts),
[provision-check-host.sh](provision-check-host.sh) and the [Docker wrapper](check-host/docker).
Their adjacent tests exercise placement, admission, accounting and cleanup.

### Command result and returned-output custody

Decision: a root result remains nonterminal until the host observes cleanup; a timeout is a removal request, not proof of absence.

The host lifetime supervisor records the completed command in `.command-result`. That root result stays authoritative
while it gives detached descendants 250 ms to finish, then sends TERM and KILL and bounds owned-process cleanup at
eight seconds. The bound also applies when a timeout or signal prevents the root child from exiting. It publishes
`exit-status` only after the owned process tree is reaped. If owned processes remain after the bound, it retains any
root result, writes `.owned-cleanup-incomplete.json`, leaves `exit-status` absent and keeps the active cgroup visible
to admission. A disconnected caller sees `CLEANING` while `.command-result`, a lifetime receipt or incomplete-cleanup
evidence exists without `exit-status`; only the terminal file exposes the root result to the reconnect status probe.
The supervisor durably records the deadline cause as cleanup begins and writes the native verdict to
`physical-run-status.json` after resolving the exit code. Reconciliation verifies physical cleanup separately.

Compiler and Kernel check databases create a named data volume labeled with its process owner, exact create nonce and
physical check-run ID, then mount that volume by source name. Host lifetime cleanup removes run-labeled containers and
then independently reconciles run-labeled volumes in three bounded attempts. A timed-out or rejected removal is
followed by a fresh listing; only an empty listing establishes absence. Failed Docker listings and remaining resources
keep cleanup unsettled with their actual diagnostics, while native command status remains intact. An unsettled result
retains the root code and `.owned-resources-incomplete.json`, leaves `exit-status` absent and keeps reconnect at
`CLEANING`. A removal request error is still reported when a later listing proves that resource settled.
Decision: pre-create volumes with owner, nonce and check-run labels, mount by source name, and settle containers and
volumes independently before publishing terminal cleanup.

Owned compiler databases are checked both inside the exact container and through their host-facing PostgreSQL endpoint
before each mapper workspace. A failed workspace gets one final readiness probe; its first compiler result and the
container identity stay visible, and later mapper consumers are skipped if that database is no longer ready. Compiler
and cleanup results remain separate, so cleanup evidence never replaces the command's original exit.

Declared returns are copied from the same physical host run after execution-slot release and before run-directory
cleanup. One interrupted return-copy attempt gets one retry using the same host, run directory and declared paths.
Cancellation, probe failures and other transport phases are not retried there. If both copies fail, the return manifest
keeps both transfer codes and bounded diagnostics while the native command result and any recorded lifetime cause
remain intact; the command is never replayed to repair a missing returned artifact.

Every remote-check SSH and rsync path, including admission probes, polling, heartbeat, transfer, result fetch and
cleanup, uses OpenSSH `ControlMaster=auto` with `ControlPersist=10m` and one socket per configured host under the short
owned directory `$XDG_RUNTIME_DIR/rezics-ssh/<host>` (or `/tmp/rezics-ssh-<uid>/<host>`). `REMOTE_CHECK_SSH_CONTROL_DIR`
overrides that directory. OpenSSH's `unix_listener` adds a `.XXXXXXXXXX` suffix, so a path at or over 97 bytes is
relocated to a hashed `/tmp/rs<uid>-<digest>` that still names one socket per host. Concurrent callers reuse that
master. Completing a run releases its channels and never `-O exit`s a master other runs still use; ControlPersist reaps
idle sockets. A failed probe never stops a master: a busy master times out too, and `-O exit` would cut every run
multiplexed through it (their rsync sessions end with exit 255). A socket file left by a killed master is removed when
`-O check` reports a refused or missing listener; while it remains, OpenSSH prints `already exists, disabling
multiplexing` and every connection pays a full handshake.

Decision: each per-run SSH transport has an identity-fenced process group, and its remaining local descendants are
reaped within a short bound after preserving the SSH result; uncertainty keeps transport cleanup unverified, while
the existing host lease continues to own shared ControlMaster recovery.

Decision: auxiliary placement probes use that same identity-fenced operation group and return only after its local
descendants are terminal; the shared host ControlMaster remains owned by the host lease.

Once original supervisor and command terminal custody is established, admission cleanup accepts a verified absent
owned scope or slice. A started run without its supervisor evidence remains retained. Systemd bus and stop failures
keep their diagnostics; unit absence alone does not prove whole-run cleanup. Marker descriptor helpers scope stderr
redirection to the descriptor operation so later admission diagnostics remain visible. Remote-check fixtures cover
absence, real failures and descriptor handling; a real admission probe qualifies transport before product checks resume.
Decision: retirement holds the host's exclusive lease lock through the control check and socket cleanup; acquisition
holds that same lock shared before probing and through execution. A delayed control answer remains uncertain, even
without a current lease. Affirmatively dead masters may be recovered at most once per minute. Five minutes of
placement-probe timeouts emits one host environment event; it does not authorize retiring a live master.
Verified run cleanup tries the exclusive `bases/.lock` without waiting for readers. It renames expired immutable
bases aside and releases the lock before deleting them. The current symlink and its target stay pinned.
Stderr reports connection work and probe failures (including `unix_listener` overflow) separately from admitted
execution. `--exclude-hosts` and the wait line's `reservation N GiB` expose host exclusions and the memory reservation,
including the 11 GiB wait that still places on host b.

Decision: leftover History callers use the contract and application public entries; placement-path units inject a
refusing recognizer so check-host execution still relocates; Kernel/Auth map host 75/124/130/143 and placement
exceptions to infrastructure 75. Pin with the existing typecheck-placement and root-typecheck-placement files.
Decision: pin user-visible transport, empty-directory return, 11 GiB/b-placement and host-exclusion behaviour with
the existing remote-check/check-ssh unit files rather than a second suite. Admitted stack databases use `--rm`,
labelled owner-pid and create-nonce cleanup, 120s `docker run`/`volume create`/`rm -f` and 5s probes, 600s `docker build`/`pull`, a
separately created nonce-labelled volume rather than 1 GiB tmpfs, bounded reconciliation before retry and final settlement of every
create nonce, `container:<id>` attachment and an independent TCP-to-Unix forwarder after in-container `pg_isready`
plus a protocol reply; Docker stdout/stderr is UTF-8 text whether the runtime
returns a string or a Buffer; cleanup retains the original failure and the exact cleanup diagnostic. Host-lifetime
Python cleanup uses those same 120s/5s bounds and does not classify a `docker rm` timeout as install/preparation;
ordinary compiler-database cleanup waits in-process for container and volume settlement and keeps native status; only SIGTERM/SIGINT removal is detached. Compiler identity includes the installed Reylo mapper and Web/Auth manifests so local and
remote typing share one workspace. Mapper-enabled workspace typechecks run one at a time so Kernel, Auth and Web
compilers do not share an admitted 6GiB slice. Admitted runs reclaim inactive file pages in that slice after install
and before each mapper compiler. Vite starts only after complete Paraglide modules exist, and `/en` is
ready only as HTML without a missing-module overlay. Readiness reports the observed probe, fetch or child-exit
cause; only an actual ECONNREFUSED is hydration startup. Original
remote context stays on those same tests. Management walk idle-in-transaction
is that lifetime, not a second launcher. Original walks remain open.
`GROWTH_PROFILE`, when set to a file inside the workspace, is forwarded to stack runs on check hosts as a
workspace-relative path and returned with the run result. Existing local profile lines are preserved when the
returned file is merged.

| Check        | Placement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker       | The shared classifier keeps only proven typecheck, formatter and bounded small-unit commands local. Heavy and unknown commands use the performance hosts; `--local`, off markers and learned memory weight cannot force local execution. Missing hosts and remote transport failure return nonzero without local replay.                                                                                                                                                                            |
| Kernel       | Kernel checks and ordinary SQL-mapped typechecks use hosts a/b. The dev train's serial prelanding root typecheck runs on the train host and reuses compiler state from the prior dev commit; state is keyed by candidate commit and compiler/schema inputs and is published only after typecheck and database cleanup succeed.                                                                                                                                                                      |
| Auth service | `bun run --cwd services/auth check [files...]` places schema checks, compiler, quality tools and tests through `stackRun`. Its explicit `--tests-only <test-files...>` form requires selected existing test files and keeps the same placement, database setup, test lanes and cleanup while skipping compiler, lint and format. `bun run --cwd services/auth typecheck` follows the kernel typecheck placement rule above, using a throwaway migrated Auth database when `DATABASE_URL` is absent. |
| Browser      | The isolated runners in `apps/auth` and `apps/web` use the shared placement layer. The web check returns its browser report. UI browser tests in `packages/ui` also run on hosts as part of the remote gate.                                                                                                                                                                                                                                                                                        |
| Release gate | Root `bun run check` splits all workspace checks into two duration-balanced remote groups when `KERNEL_CHECK_REMOTE` names a readable file. The lighter group also runs the control-plane gate.                                                                                                                                                                                                                                                                                                     |

Remote worker checks preserve any existing local `GROWTH_PROFILE` lines and append the returned profile when that variable names a file inside the worktree. The returned prefix is validated and merged once per physical run.

### Trusted check-run settlement

`bun scripts/check-run.ts` writes private invocation records under `${XDG_STATE_HOME:-~/.local/state}/rezics/check-runs` (or the absolute `REZICS_CHECK_RUN_STATE_DIR`). The state directory is owner-only, outside the candidate workspace, and each JSON record is replaced atomically and fsynced while holding the existing check-custody lock. A caller can register its invocation before launch with `registerCheckRunInvocation(binding)` or `bun scripts/check-run-settlement.ts register --binding <absolute-private-json>`. The returned `invocationId` and 256-bit `nonce` identify the run. To bind a launched producer to that registration, set `REMOTE_CHECK_INVOCATION_ID=<uuid>`, `REMOTE_CHECK_RECEIPT_FD=3`, and `REMOTE_CHECK_RECEIPT_NONCE=<nonce>`; the launcher must provide fd 3 only to the trusted producer.

The version 1 `CheckRunInvocationBinding` has exactly these fields: `sourceRevision`, `indexTree`, `sourceSha256`, `argvSha256`, workspace-relative `cwd`, `semanticEnvironmentSha256`, `relocatedEnvironmentSha256`, `producerClosureSha256`, `hostsSha256`, `preparationCommandsSha256`, and `returnsSha256`. Hashes are SHA-256 over canonical JSON or the trusted source closure. Environment values never appear in invocation status records, descriptors, FD 3 messages, stdout or stderr. The separate owner-only prepared-execution file stores the exact original and relocated environment privately so a later process can run the same preparation. The source manifest verifies each frozen file or symlink, mode, deletion, candidate commit and index before preparation. A separate host receipt hashes the actual prepared source and generated file bytes after preparation; an unavailable receipt stays unavailable.

Parallel checks read a clean candidate's committed tree without locking its index. Staged inputs are hashed through a private index copy; check preparation never waits on or removes another Git operation's index lock.

### Out-of-process prepared handoff

The additive producer API is:

```ts
prepareCheckRunInvocation(
  args: CheckRunArguments,
  descriptorFile: string,
  dependencies?: CheckRunDependencies,
  processEnvironment?: NodeJS.ProcessEnv,
): Promise<CheckRunPreparedDescriptor>

runPreparedCheckRunInvocation(
  descriptorFile: string,
  dependencies?: CheckRunDependencies,
  signal?: AbortSignal,
  processEnvironment?: NodeJS.ProcessEnv,
): Promise<number>
```

The normal CLI callers stay supported. An out-of-process caller prepares with the same options and command argv:

```text
bun scripts/check-run.ts prepare --descriptor <absolute-private-json> --hosts <absolute-hosts-json> --workspace <absolute-candidate-root> --cwd <workspace-relative-directory> --source-revision <full-candidate-commit> --env-file <absolute-environment-json> [--returns <workspace-relative-path>]... -- <original-argv...>
```

The version 1 descriptor is a closed JSON object with exactly this schema; `binding` is the complete eleven-field
`CheckRunInvocationBinding` above and `cancellation` is the durable file/id returned for the invocation:

```json
{
  "schema": 1,
  "type": "check-run-preparation",
  "invocationId": "<uuid>",
  "nonce": "<64 lowercase hex characters>",
  "binding": {
    "sourceRevision": "<full commit>",
    "indexTree": "<full tree object>",
    "sourceSha256": "<sha256>",
    "argvSha256": "<sha256>",
    "cwd": "<workspace-relative path>",
    "semanticEnvironmentSha256": "<sha256>",
    "relocatedEnvironmentSha256": "<sha256>",
    "producerClosureSha256": "<sha256>",
    "hostsSha256": "<sha256>",
    "preparationCommandsSha256": "<sha256>",
    "returnsSha256": "<sha256>"
  },
  "cancellation": { "file": "<absolute private file>", "id": "<same uuid>" }
}
```

The descriptor is at most 64 KiB, owner-only, a regular non-symlink file inside an owner-private directory, and outside
candidate source. Its exact path and byte digest are recorded before the descriptor is exposed. The private execution
file is at most 16 MiB, owner-only and outside candidate source. It holds the one relocated snapshot, source manifest,
host and environment selections, preparation commands and original argv; the invocation record stores only its path
and digest. `run-prepared` accepts only `--descriptor <absolute-private-json>`, requires the matching caller-established
`REMOTE_CHECK_INVOCATION_ID`, `REMOTE_CHECK_RECEIPT_NONCE` and `REMOTE_CHECK_RECEIPT_FD=3`, and atomically claims the
matching `prepared` record once. It reuses the saved snapshot and identities without creating another worktree or
reconstructing the binding. Before cancellation can bind the workspace or allocation can begin, execution establishes
that same claimed registration as the sole authority. Queueing rejects an unclaimed `prepared` record and preserves the
claimed snapshot, returns and cancellation fence. Changed candidate/frozen inputs, environment file, priority, host file
or trusted producer closure fail before remote admission. Preparation itself imports no candidate code, starts no check
and emits no FD 3 receipt.

For process loss or abandonment, callers use the durable invocation id from the descriptor:

```text
bun scripts/check-run-settlement.ts status <invocation-id> [--state-dir <absolute-dir>]
bun scripts/check-run-settlement.ts cancel <invocation-id> [--signal 1|2|15] [--state-dir <absolute-dir>]
bun scripts/check-run-settlement.ts reconcile <invocation-id> [--cleanup-only] [--hosts <absolute-hosts-json>] [--state-dir <absolute-dir>]
```

Reconciliation without `--hosts` handles a prepared/queued invocation with no physical run: it durably cancels the
start, then removes only the recorded snapshot and records that custody. If a physical host/run was already recorded,
reconciliation requires the host file and observes only that run; unavailable proof keeps the exact snapshot.
A pre-command failure can have verified remote cleanup without a native terminal receipt. Reconciliation retains that
bound observation as `physicalCleanup`, independently of `native` and `final`: no exit code, test success or final
settlement is invented. It records remote supervisor/group, container and run-directory terminality separately from
reaping the reconciliation transport and positively identifying the original local transport as absent. A missing
original PID remains unknown. Original infrastructure failure and frozen inputs stay retained; repeated reconciliation
replays the observation without another remote operation or cleanup downgrade. Result receiving and return restoration still require current producer, candidate and source checks. Explicit
`reconcile <invocation-id> --cleanup-only --hosts <absolute-original-hosts-json>` instead observes/stops only the retained
physical host/run and receives cleanup through `acceptCheckRunPhysicalCleanup`. The owner-private record supplies its
original nonce and full binding; the host file must still match the retained hash and approve that same host. Cleanup
uses controller-owned scratch and an empty return declaration, so it neither needs a mutable candidate/current producer
closure nor probes or restores artifacts. Native results and immutable finals remain untouched. Incomplete or mismatched
cleanup stays unknown; already verified physical cleanup is replayed without another remote operation. A missing
original transport identity stays unknown. The caller can explicitly discard a failed snapshot after abandoning
return recovery when the original failure and both remote cleanup and original transport terminality are proven.
Discard revalidates the frozen worktree against its original binding, including when the original final recorded an
advance of the mutable candidate. This also covers a native exit zero when the final rejected the changed source,
verified the prepared inputs, and had no return artifacts. Discard preserves the original final and its returns.
If the original native exit was zero and the final rejected changed source with every declared workdir output
missing, use `discard-failed-snapshot <invocation-id> --nonce <original-nonce> --abandon-returns --published-source
<full-commit-id>`. The original final must verify physical cleanup and prepared inputs, declare no returned entries,
and name every output as missing. The frozen inputs must still match their registered fingerprint. The discard checks
the original caller return state for transient outputs and refuses any retained output or publication journal. The
covering commit must be in `origin/dev` history and contain the original commit or replay its exact single-commit
change, including every path, mode and blob transition. This closeout removes the frozen copy and preserves the
original result and missing output record.
`reconcileRegisteredCheckRun` exposes the same explicit mode through `{ cleanupOnly: true }`; ordinary reconciliation
retains its existing result/restoration fences. A final record is replayed by `status`; `run-prepared` rejects its descriptor
after the one claim and never starts a replacement.
For a preparation process lost before a registration record exists, use
`bun scripts/check-run-settlement.ts reconcile --descriptor <absolute-private-json> [--state-dir <absolute-dir>]`.
The private version 1 `.intent.json` sidecar names one invocation, descriptor, candidate and preallocated snapshot
paths. Recovery removes only that exact, owner-private snapshot. If the descriptor was exposed, the same command
routes to its registered invocation and never prepares a replacement. The sidecar contains paths and input names,
never environment values or command secrets.

After a final is recorded, `final` is immutable. The additive `finalCustody` status object has schema 1 and bounded
fields: `aggregate` (`pending`, `settled` or `unknown`), `delivery` (`pending`, `delivered`, `unknown`, `not-required`,
`received` or `reconciled`),
`deliverySha256` (SHA-256 of canonical compact final JSON without the wire newline), `privateFiles`
(`pending`, `settled` or `unknown`), `reconciliation` (`unknown` or `settled`), `originalFinalSha256`, `identity`, and
up to 16 exact `observations` plus an optional bounded `continuation` (`count`, rolling `sha256`, `first` and `latest`)
for later observations. The first 16 remain exact; the continuation commits each later observation without growing
the invocation record and retains its first and most recent exact entries. Delivery is `pending` after the final is
durably pinned but before the writer result,
`delivered` when the writer returns, `unknown` when it throws, `not-required` when no writer is configured, `received`
when FD 3 ingress accepts the original, and `reconciled` when recovery creates the first final for a missing original.
`privateFiles` covers the execution payload and preparation-intent sidecar; it is `pending` while either reference is
outstanding, `settled` after their verified disposal, and `unknown` if removal is not verified. The descriptor remains
as the caller's private replay-resistant handle.

`aggregate` is the authoritative producer-side custody result. It is `unknown` if any custody dimension is unknown;
otherwise it is `pending` while delivery or private files are pending, and `settled` only when delivery has a completed
outcome, private files are settled and reconciliation is settled. Pending or unknown FD 3 delivery remains non-green
after physical cleanup. `delivered` records that the writer callback returned; it does not prove downstream
persistence. A receiver records `received` only after accepting the original final. The invocation phase cannot be
`settled` while aggregate custody is pending or unknown.
Remote cleanup is `verified` only with complete failure-free proof, `failed` when a receipt claims verification while
retaining failure entries, and `unknown` when verification evidence is missing or incomplete. Each outcome other than
`verified` keeps overall cleanup non-green.

`identity` is `{sha256,bindingSha256,physical,sourceSha256,snapshotSha256,candidateWorkspaceSha256,returnsSha256,preparedExecutionReferenceSha256,descriptorReferenceSha256,preparationIntentReferenceSha256}`. Hashes are SHA-256; `physical` is `{host,run}`; source, snapshot, candidate path and private-file reference digests can be null when no such identity exists. The identity digest covers every identity field except its own `sha256`. An `observations[]` entry is `{observedAt,disposition,transportIdentity,final,reason}` where disposition is `unknown`, `settled` or `rejected`, `transportIdentity` is `live-same`, `gone-or-replaced`, `unknown` or null, and `final` is an exact candidate final settlement or null. A later exact accepted observation may settle custody while the original unknown `final` remains unchanged. Unknown and rejected observations cannot change snapshot custody or prior cleanup authority. Failed removal keeps its exact reference for later cleanup. Secret environment values do not appear in status or settlement messages.
`finalCustody` is additive versioned status metadata only. The prepared descriptor schema 1 and normal FD 3
`native-terminal` and `final-settlement` messages keep their installed closed shapes. Consumers should handle this
metadata at their ordinary result/status boundary; this producer change does not install a Web or control-plane bridge
or inject authority into the active invocation.

Ordering is durable: registration precedes remote admission; `queued` is the cancellation fence; an fsynced transition out of
`queued` precedes host probing and upload; the exact `{host,run}` is persisted before the native transport spawn; `running`
and its local SSH PID/boot/start identity are stored under the spawn fence; and `native-terminal` records the original exit
and lifetime outcome before final settlement. FD 3 uses one bounded newline-delimited version 1 JSON message per event.
The optional intermediate `native-terminal` message has `invocationId`, `nonce`, the exact binding, physical identity and
original `receipt`. It is not final authority. The final message is `{schema:1,type:"final-settlement",invocationId,nonce,binding,physical,native,preparedInputs,returns,cleanup,failures}`. `native` carries the original exit code, lifetime-timeout flag and receipt digest. `preparedInputs` carries `status`, `sourceSha256`, `manifestSha256`, `fileCount` and `totalBytes`. `returns` carries `status`, declaration digest, restored artifact `{path,size,sha256}` entries, missing paths and failures. `cleanup` carries overall disposition, remote cleanup, transport-child, source and frozen-worktree dispositions plus cleanup failures. `failures` keeps primary and cleanup causes separate.

The final `cleanup.disposition:"settled"` message is emitted only after the SSH child is positively gone or replaced, the host command group and run containers are verified stopped, declared returns are copied and checked against the current candidate, frozen source is verified, and the exact frozen worktree removal is verified. A run with no declared returns can settle against verified prepared inputs and its unchanged frozen source after the borrowed candidate checkout has been archived. The archived candidate remains unavailable as current source. Cleanup uses the frozen worktree’s Git registration. Local process identity is `live-same`, `gone-or-replaced`, or `unknown`: only boot replacement, affirmative PID absence or `ESRCH`, or a well-formed changed start identity proves absence. Permission, I/O, parse and unsupported-platform uncertainty never grants signal authority; every signal revalidates the same identity and cancellation is bounded. An `unknown` final reports which part could not be verified; a missing or malformed message, FD 3 write failure, output mismatch, or unavailable identity/evidence is non-green and leaves the invocation occupied for its caller. Native nonzero, 75, 124 and signal exits remain in `native`; settlement never turns one into exit 0. The decoder rejects oversized messages and collections, duplicate JSON keys, foreign IDs, nonce/binding/physical mismatches, early or repeated native events, partial lines and final replay. Only the trusted producer callback plus the registered ID and nonce establishes wire provenance; child stdout and candidate JSON do not.

The producer fsyncs and pins the exact final before writing FD 3, then records `delivered`, `unknown` or `not-required`.
A write error leaves the original final and its digest pinned with delivery `unknown`; the producer cannot admit a
different final or replay the message. A crash between pinning and recording delivery leaves `pending`, which is also
non-green. These are sender-side observations of the write callback, not proof that a downstream consumer installed
or persisted the final.

`getCheckRunStatus`, `cancelCheckRunInvocation` and `reconcileCheckRunInvocation` expose status, durable cancellation and reconciliation. The CLI provides `bun scripts/check-run-settlement.ts status <id> [--state-dir <absolute-dir>]`, `cancel <id> [--signal 1|2|15] [--state-dir <absolute-dir>]` and `reconcile <id> [--hosts <absolute-hosts-json>] [--state-dir <absolute-dir>]`. Cancellation is stored before its signal intent is published and the start fence refuses a later queued spawn. Reconciliation uses only the persisted host, run and exact local transport-child identity. It stops or observes that same run, verifies returns and cleanup, and never allocates a second command. Missing host state, stale process ownership, changed producer/host bindings or failed transport leaves custody unknown and frozen inputs retained. A final message alone does not install or claim an external `RemoteGateCustody` or `NativeReceiptBridge`.

### Bounded snapshot maintenance

Decision: maintenance pages invocation records by UUID and reports without mutation by default. Each apply pass removes at most two exact Git worktrees and pauses removal above 20% I/O PSI. A snapshot can be released after pre-allocation cancellation or successful artifact-free final delivery with verified remote cleanup, transport reaping and source identity. An allocated cancellation can also release an artifact-free snapshot when the original controller returned before entering the command runner, exact remote cleanup was verified separately, and the snapshot is clean and matches its bound fingerprint at a revision in `origin/dev` history. The invocation retains its original failure and unknown result. A legacy missing PID or native result supplies no observation of the original controller. Legacy immutable remote preparation-abort receipts remain owned by `worker-check`.

Use `bun scripts/check-run-settlement.ts maintain [--cursor <invocation-id>] [--limit 1-64] [--apply] [--max-removals 0-2] [--state-dir <absolute-dir>]`. The default page size is 32 and the default removal bound is two. A report-only pass is safe to run for inventory. It performs one shallow listing of the owner-private invocation directory, checks at most the requested record page, and returns the record count, cursor, exact ready IDs and paths, retained reasons, and the smallest next observation. To apply a report-only page, rerun with the same `cursor.input`; when an apply pass reaches its removal bound or pressure rises, `cursor.output` remains before the first pending candidate. Otherwise pass `cursor.output` as the next `--cursor`; a pressure pause before inspection leaves the cursor unchanged. A full sweep restarts without a cursor.

Before Git worktree removal, `--apply` verifies the real repository `.temp/check-run-*` scratch directory, exact `workspace` child, shared Git repository identity, frozen revision and absence of pending Git publication journals. The recorded candidate must match when present or when the run had declared returns. The pass uses existing records and local Git state. A successful command with returned files stays held even after delivery, preserving its possible repair source. Every record, source digest, final result and existing failure detail remains durable after removal.

For a retired caller whose checkout is gone, review one retained run with
`bun scripts/check-run-settlement.ts retire-reviewed-snapshot <invocation-id>`. Supply the original
`--state-dir <absolute-dir>` when applicable. This manual path requires verified remote cleanup. It accepts
a cancelled run or preparation abort with both transports reaped, an interrupted upload with the original
private `--upload-log <absolute-path>` proving rsync exited before command launch, or a verified final with
changed source and all outputs missing. A legacy cancellation may lack a custody marker. Existing output
fingerprints in the retired caller's receipt describe prior files. Any returned entry, staged output, source
output, publication journal or surviving caller blocks removal.

The detached revision must be in `origin/dev` history and its index unchanged. Supply up to 16
`--published-at <full-commit-id>` arguments to cover up to 128 working paths with exact published modes
and bytes at the same paths. Review the reported workspace and retain any needed run evidence outside the
scratch directory. Repeat the command with `--apply <digest> --abandon-returns` to recheck the inputs under
the invocation lock, remove that scratch checkout and mark its custody removed. The digest binds the record,
coverage commits and upload transcript. The original result and remote cleanup observations remain unchanged.

For one verified `cancelled-before-command` snapshot, select its page with `--limit 1` and supply
`--published-replay-base <full-commit-id>`. This must be the last published replay of the frozen commit sequence,
before publication of any overlay. Maintenance matches at most 16 single-parent commits by their complete raw path,
mode and object records. For the eight Web message catalogues, modified regular files may carry independent JSON keys
when every added, removed or changed key has the same old and new value. The original common base must be an ancestor
of the replay base. Up to 128 literal overlay paths must match the current `origin/dev` tree. Staged paths use exact
Git tree entries. Working paths support deletions and regular files with exact Git modes and unfiltered bytes. With no
overlay, uncached index stat entries must match their original Git objects and modes. The index and whole-source
fingerprint must match the registered snapshot, and the proof refuses untracked source or hidden index entries.

For an older allocated cancellation with verified remote cleanup and no recorded local PID, the maintainer can retire the local source after independently reviewing the original executor's terminal command item and transcript. The transcript must tie the frozen path and digest to cancellation before command launch. The executor exit must match the original cancellation signal. Run `bun scripts/check-run-settlement.ts retire-cancelled-snapshot --decision <absolute-private-json>` under the existing invocation state directory or supply `--state-dir` explicitly. This operation accepts no native result or FD 3 message.

The owner-private decision has `schema: 1`, `invocationId`, `nonce`, `physical`, `bindingSha256`, `sourceSha256`, `executor` with `threadId`, `turnId`, `itemId` and `exitCode`, and `sourceCoverage` with `kind`, full `commit` and a nonempty `evidence` description. Use `exact-history` for a clean committed snapshot. Use `reviewed-staged` only after accounting for the full staged change against the pinned covering commit in `origin/dev` history. The operator verifies the cited executor evidence and source disposition. The command checks the original fence, physical cleanup, empty returns, exact local Git registration, bound bytes and absence of publication journals. It pins the disposition in `historicalSnapshotRetirement` and records removal independently of the original failure, native and final fields.

For a historical workspace-upload failure, base lookup failure or pre-command slot-take timeout, review the original
executor item with exit 75 and its transcript. Run `bun scripts/check-run-settlement.ts retire-upload-failed-snapshot --decision
<absolute-private-json> --transcript <absolute-private-file>`. Add `uploadTranscriptSha256` to the
decision. The transcript must match the frozen path and digest in the invocation record and its exact
producer-recorded failure. The watchdog must confirm that rsync was reaped. For base lookup and slot take, the frozen
source notice and failure must be the final two lines, and the transcript must show no command launch. Slot take
requires the 120-second watchdog diagnostic with a terminal SSH exit of 255, a null physical run field and matching
invocation, host and run. A completed workspace-upload transport failure requires the rsync error and the launcher's
post-exit duration for the same host immediately before the frozen source notice and failure, with no command launch.
The same verified remote cleanup and exact local source checks apply. Upload recovery requires a clean committed snapshot and no publication journal.
Use `exact-history` when the original revision is published. Use `exact-cherry-pick` for a published
single-parent replay with byte-identical raw Git changes. The replay and the original parent must both be ancestors
of the pinned `origin/dev` commit.
Snapshot retirement preserves the original unknown result and local SSH identity.

For an artifact-free upload stopped by the rsync watchdog, the owner may retain the exact private source on
their existing checked-out branch. Use `sourceCoverage.kind: "retained-owner-history"`, the full local branch
`ref`, its expected tip as `commit`, and the owner's review evidence. Use the original exit-75 command evidence
and upload transcript. The command checks the branch's ancestry, frozen fingerprint, original empty caller
receipt, reaped rsync, and verified remote cleanup. For an oversized transcript, preserve the full log digest
and omit only rsync progress frames from the supplied copy. Retirement releases the duplicate worktree.
The owner branch, original native outcome and original local SSH identity retain their recorded state.

The same command can release a cancelled Git packing timeout with reviewed working-source coverage. An executor exit
of 124 must come with the exact frozen-source notice, recorded packing error and wrapper exit 143, in order, before
command launch. The controller must already confirm cancellation before command launch and verify remote cleanup.
Use `reviewed-working` with the published source revision and a published change for every frozen overlay path,
including captured untracked inputs. Retirement records the executor outcome and preserves the unknown native result.

An artifact-free legacy slot take can use the same command with `sourceCoverage.kind: "reviewed-equivalent"`.
The original null invocation field must accompany the exact slot watchdog diagnostic and verified physical cleanup.
The prior caller receipt must match the exact frozen identity with empty declarations and outputs. The worktree must
match its registered index, and every authored path must have reviewed published coverage. If rsync progress exceeds
the transcript bound, retain the full original log digest in the evidence and supply a bounded excerpt that removes
only progress frames and keeps every control line in order.

The same upload retirement operation can verify unproduced Kernel contract returns. Use `sourceCoverage.kind`
`reviewed-return-source` with the published authored revision and describe the review in `evidence`. Add
`unproducedReturns` containing the exact `caller-return-state.json` text as `callerState`, its `callerStateSha256`,
and the published `generatedCommit` covering the Client and OpenAPI outputs. Any declared Kernel schema must also
exist at that generated revision. Use `sourceSuccessor` only when an exact replay of the original authored commit
has a one-commit follow-up confined to its existing non-locale paths. The published authored tree must match those
final bytes, and Web locale changes must match their published blobs or complete keyed transitions.

The frozen worktree must contain only the original inputs, with declared outputs absent and the prior Client inputs
matching the caller receipt. A legacy slot diagnostic without an invocation ID needs the exact executor transcript
and frozen source binding. The pinned retirement retains the original declarations, outcome and caller receipt.

For a declared Kernel schema, the caller receipt must match the original Git blob and the generated revision must
retain the published schema bytes. An inherited base difference is accepted only when the full contextual patch
matches at both ends of the stack and every authored schema transition matches its published counterpart. An original
controller cancellation can use this operation when its durable `cancelledBeforeCommand` observation and exit-75
executor transcript agree. The transcript must end at the exact frozen-source notice with no command start.

For a cancelled check whose command started but returned no native result, use
`bun scripts/check-run-settlement.ts retire-interrupted-run-snapshot --decision <absolute-private-json> --transcript <absolute-private-file>`.
The original executor must have exit 75 or exit 130 with a recorded SIGINT and a verified absent original
transport identity. The transcript must show command start on the recorded host before the exact frozen
source notice. Provide its digest as `cancelledRunTranscriptSha256`.
Both the original transport and the reconciliation transport must be verified reaped. The exact frozen
commit must be in published history, with empty returns and no pending publication journal.
The operation removes only frozen source and preserves the unknown original result.

An exit 143 after command start can also retire declared Kernel outputs that were never returned. Use
`sourceCoverage.kind: "reviewed-return-source"`, with `commit` equal to the original published revision,
and the same `unproducedReturns` proof described above. The original SIGTERM must match the exit. Both
transports must be reaped and the caller receipt must show no output publication. The original native outcome
and declarations stay in the record.

For an original executor that exited 143 after command start with a durable SIGTERM and both transports verified reaped,
the same operation can accept an independently reviewed working overlay. Use `sourceCoverage.kind: "reviewed-working"`.
Set `commit` to the published counterpart of the one authored commit and supply `working` groups of `{ commit, paths }`
for the published stages covering the tracked and untracked working paths. Supply an empty array if there is no overlay.
The original parent must be an ancestor of the published counterpart's parent, and the authored patch ID and paths must
match. Every covering stage must be in `origin/dev` history and touch each assigned path. Every working path must appear
exactly once, including untracked files captured by the original snapshot. The index must equal the registered authored
tree and the full frozen fingerprint
must verify. The reviewer records the semantic coverage in `evidence` before applying the decision.

If the original executor also proves the publisher exited after rejected pushes, the decision can identify its one retained local journal as `unpublishedGit` with the full `ref` and `commit`. Under the existing publication lease, the command checks the exact frozen source and journal, matching push and fetch Origin bindings, and a fresh exact Origin observation of absence. It then disposes of the journal locally. An advertised ref, changed journal or unavailable observation leaves the worktree held.

### Bounded returned artifacts

`stackRun({ returns: [...] })` and worker-check's `--returns <path>` declare workspace-relative output files. Each physical run accepts at most 64 unique paths and 256 MiB total. Absolute paths, dot or parent components, control characters, and symlink escapes are rejected. For a nested stack runner on an outer remote check host, worker-check prepares a staging directory keyed by the outer physical run ID; `stack-run` writes only the declared files and manifest there, and the outer remote transport returns that one directory before deleting its run directory.

Returned bytes are checked against the manifest size and SHA-256 before they replace the declared local destination. A new physical run removes prior declared output so a stale image cannot prove a later result. Missing, oversized, unsafe, or failed staging is logged with the physical run identity; it does not rewrite the command's exit status or turn a missing output into a pass. A failed command may still return declared bytes that were written before failure. Returned files remain in the caller's workspace after remote cleanup; the per-run staging directory is removed only after complete restoration. Rejected, missing or unreadable returns
retain that same physical staging directory and manifest for the existing owner to inspect or replay; a missing
publication receipt is logged without deleting the only producer bytes.

### Durable worker-check custody

Decision: after exact cancellation and positive local runner termination, cleanup may settle one exactly bound owned remote run independently of compiler output; persist it as physical cleanup, keep missing native result unknown, and never rerun or pass the check.

Decision: when a completed managed remote wrapper has exit 75, positive local runner terminality and one exactly bound remote attempt with no native or settlement receipt, cleanup-only reconciliation may settle that original host/run. Persist the verified cleanup separately, retain wrapper exit 75 and the missing compiler result, and never replay the source. Duplicate receives reuse the recorded cleanup; mismatched or incomplete cleanup stays unknown.

Decision: a remote pre-command abort settles only from an exact host/run-bound abort receipt and terminal physical resource census that records no command start, published under the admitted logical check and physical-run identity after verified host cleanup. The existing receiver also requires positive local runner termination; it records a final infrastructure failure with no native exit code and never replays the command. A legacy run is eligible only when its retained evidence supplies the same facts and scoped cleanup confirms terminality; missing evidence remains held with the missing fact reported. A native result, explicit cancellation, source admission and prior grant receipts keep their existing authority.

Decision: an uncertain legacy run with an exact cancellation may receive the original host/run-bound abort and resource digests before scoped cleanup. Publish that settlement under its admitted logical and physical identities, keep the cancellation authoritative, and leave the native compiler result absent.

Decision: publish `remoteExpected` only after durable remote binding initialization. After matching the finished result and proving local runner termination, `--wait` may receive a legacy run as local-only only when its failed runner receipt and final log both identify `worker-check: invalid remote custody binding` and no remote custody record exists; dispatched or ambiguous custody stays unknown.

`worker-check` freezes `GOAL_TASK_ID` and `GOAL_ATTEMPT` when a task-owned check starts. Both variables must be valid together. Remote placement forwards those values and `GOAL_ACCEPTANCE_REQUIRES` into the host command as original launcher context, without rewriting recorded argv. When `GOAL_CHECK_REGISTRY` names an available absolute directory, the detached runner publishes a version 1 registration containing the task attempt, logical check ID, result path, physical run UUID, host, and Linux boot/start/group identity before the command may begin. Registration failure terminates the new runner and makes start fail. Standalone checks without task identity keep working but cannot be stopped as task-owned checks.

Each detached incarnation and automatic rerun has a fresh physical UUID and an immutable history record under `.temp/goal/checks/`. The logical result file remains at `.temp/goal/checks/results/<check-id>.json`. The public script API exports `CheckRecord`, `CHECK_RECORD_CUSTODY_VERSION`, `readWorkerCheckRecord(id, cwd?)`, `readWorkerCheckHistory(id, physicalRunId, cwd?)`, and `stopWorkerCheck(id, cwd, expected)`. The stop expectation binds ownership, physical UUID, host, PID, boot ID, process start time, and group ID. Stop returns a `CheckCleanupReceipt`; `readWorkerCheckCleanupReceipt` and `readWorkerCheckCleanupHistory` expose the current receipt and immutable receipt events. A stop refuses unknown, stale, mismatched, reused, or foreign-host identity without signaling it. Local terminality, the original result, and every owned remote run must be confirmed before the receipt reports terminal cleanup. After exact cancellation and positive local termination, the existing bounded remote cleanup protocol may settle one exactly bound owned run. That `physicalCleanup` evidence is stored separately from compiler/native result evidence; the logical result stays nonterminal with no fabricated exit code, and cleanup cannot qualify as a passing receipt or authorize rerun. Missing or mismatched custody remains unknown.

The supported launch is `bun scripts/worker-check.ts -- <command...>`. The documented compatibility launch is only `bun scripts/worker-check.ts --run -- <command...>`. `--run <check-id> [--physical-run <physical-run-id>]` is the detached runner entry, not a command-launch fallback. Malformed IDs and an empty compatibility alias are refused. `--wait <check-id>` resumes observation of the existing logical check; it never starts a fresh command for an unknown or cancelled check.

`cancelWorkerCheck(authorization, cwd?)` accepts a version 1 Root authorization bound to an exact result path and digest, command argv, task attempt, and bounded receipt path and digest. It persists an idempotent logical cancellation tombstone without sending a signal or inventing physical cleanup. A legacy record with unknown process custody keeps its original bytes and remains physically unknown; later waits and detached runner starts return a nonzero cancellation result, and no retry or local fallback is allowed. Exact stop and cancellation receipts are separate facts.

### Test lanes

Kernel, Auth and web test lanes run each test file in a separate `bun test` process and print its output when it
finishes. The runner uses Bun's dot reporter so stdout and stderr arrive on their original streams as tests complete.
The Auth check command starts two native lanes by default. Set `AUTH_CHECK_CONCURRENCY` to override it.
Files with recorded times run longest first, followed by files without a record. Timings use the shared main-checkout directory; set
`<SERVICE>_CHECK_TIMINGS` to choose another directory. Remote check commands explicitly set the kernel and Auth
timing directories under their disposable rsynced checkout because it has no `.git`; other callers without git
metadata must set their service's variable if they need timings. It prints a heartbeat every 60
seconds with the file name, elapsed time, silence and wall bounds, and time since output. The silence bound is the
larger of 10 minutes and three times the longest recorded test or hook time; files without a timing record get 30
minutes. The wall bound is the larger of 30 minutes and three times the recorded wall time; files without a record
get 2 hours. Reaching either bound stops the process group, drops its database, and fails that file as its own task
failure with the bound, recorded times and last 40 output lines. Such a stopped file is not retried as a load or
growth failure, and its prior timing record is retained.
Capture observes child exit and stream completion once each, allowing either to finish first. It keeps one active
wait timer while work remains. After a bound sends SIGTERM, the process group receives SIGKILL after 10 seconds
even if its leader has exited; output draining is limited to one further second before the readers are cancelled.

`bun scripts/worker-check.ts -- <command...>` prints `check: id <id>` after the detached runner has published its
physical identity and, when task registry is configured, its registration. The only command-launch compatibility
alias is `bun scripts/worker-check.ts --run -- <command...>`. `--run <id> [--physical-run <uuid>]` is reserved for
the detached runner and validates both identifiers; a malformed ID never falls through to launch a command.

Use `bun scripts/worker-check.ts --wait <id>` to wait for up to 10 minutes. Exit status 75 with
`check: still running` means resume with the same `--wait <id>`; never start the check again. The log path and its
latest non-empty line are printed when the wait yields, including while admission is queued. A runner is live only
when its recorded host, boot ID, process start time, group, and command line match its immutable physical record.
Unknown or legacy custody is quarantined rather than inferred from cwd or log timestamps. A dead or silent runner
is eligible for its one infrastructure rerun only after its exact local process group, remote run, and result have
terminal proof. A second infrastructure failure ends with exit status 1. The rerun receives a fresh physical UUID,
log, and history entry; prior physical evidence is retained. Treat the infrastructure line as a `tool` blocker,
even if the rerun passed. A completed command that exits 75 prints `check: exit status 75`, while a wait that yields
prints `check: still running`.

Memory admission and remote slot waits write capacity state to stderr and the check log immediately and at least
every 60 seconds. `slotWaitSeconds` records monotonic time spent in actual local memory or remote slot admission;
the wait-hint integer file remains separate. Command execution phases and `phases.wrapperTotal` keep queue time
separate from admitted command time. The silence monitor measures log growth across waits. Quiet commands stay
alive through CPU progress lines. A local command that is idle (no output and no CPU) for 10 minutes follows the
same verified stop and drain path as an explicit task stop. Unknown remote teardown keeps the physical check
quarantined and prevents replacement.

When the command runs `scripts/typecheck.ts` without an existing `TYPECHECK_CHANGED`, worker-check prefixes it with the
same `env TYPECHECK_CHANGED=<newline-joined changed files>` form as landing, using tracked changes since the merge base
with `dev` plus untracked files. It reports the file count and merge base in the check log; without a `dev` ref or merge
base it runs unscoped and records that reason. This scope is computed before placement, so local and remote checks use
the same command arguments.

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

The groups still go through admission, install and toolchain checks. Web's native release check and the
control-plane Gate run on the current candidate, as do unrecognized check recipes and live commands.
Gate adds repository-local peer sources and fixtures used by each audited recipe to its declared package
closure. Update those bindings when a recipe starts reading outside its workspace and declared dependencies.
Auth Pages binds Auth service source, Kernel's handle policy and access contract, and its shared Web fixtures.
The stable Auth Pages recipe can reuse a pass from a clean start. The post-check key permits the locale,
route and build outputs that this recipe creates, and existing outputs or workspace dotenv overrides
require a fresh check. Browser workspace checks also bind the installed Chromium files. Legacy aggregate
reports, streamed progress and generic check-results rows lack the workspace source and completion binding
needed by this path. An eligible workspace needs a physical pass to establish that binding.

For a full Kernel check across bounded physical runs, run `node_modules/.bin/bun scripts/kernel-check-groups.ts a`
from the candidate checkout. The coordinator reserves 8 GiB on the named performance host for each serial group
of up to 32 files and runs one file at a time. The first group also runs global Kernel typecheck, lint and format.
The plan and each physical settlement are retained under the printed `.temp/kernel-groups-*` directory. Only the
coordinator's successful exit covers the entire Kernel workspace. Gate's other workspaces require their own outcomes.

`stack-run.ts` and worker-check use a nonempty `KERNEL_CHECK_REMOTE` first. Otherwise they look for the readable shared file
`<main checkout>/.temp/goal/remote-check-hosts.json`. An unreadable explicit path does not use that fallback.
Once a host answers, a busy run queues. Later probe silence does not send it back locally.
Slot locks own the host's reserved descriptor range, and admission also bounds the sum of recorded slots for live runs by the host's slot count.
With no approved host, heavy and unknown runs fail closed; they never start locally.
A run already inside `/srv/rezics-check/runs/<id>` is considered remote only when its physical directories and unified cgroup v2 slice/scope match and its live supervisor marker passes the exact producer schema: version 1, exactly `schema`, `host`, `run`, `pid`, `started`, `group` and `uid`, host `a` or `b`, matching run/current uid, safe pid/start bounds and `group == pid`. The producer, producer control reader and receiver share that schema representation. A lexical run candidate that fails recognition reports its bounded predicate and stops before nested host discovery or local/native execution. Caller-set environment flags do not establish remote placement; see [check-host recognition](../docs/development/check-host-recognition.md) for proof limits.
The caller's environment is not copied to the host; callers must pass required values in the command. A client renews each run’s `.alive` file every 60 seconds; the next host run stops a run whose file is older than 10 minutes before taking a slot. The slot holder also stops its run's systemd scope and slice and removes that run's labelled containers if its SSH input ends before the run writes `exit-status`. The slot and its processes therefore end together; the stale-file sweep remains a backstop. Every physical run has the estimate-derived host deadline described below, capped at two hours; `--max-ms <n>` can shorten it. A host lifetime timeout exits 124 with a durable infrastructure receipt; transport failure exits 75.

Decision: each run's host supervisor atomically keeps a 64 KiB command-output tail in its run directory before forwarding chunks; terminal reconnect returns it only after the exact host/run supervisor marker matches. Worker summaries label recovered command diagnostics as primary and transport/cleanup as secondary, and leave absent assertion output unknown.

Kept outputs require declared workspace-relative return paths; stack-heavy runs remain on a or b.
A walk worker whose brief lists native or browser acceptance may run one bounded local stack through `dev-stack.ts walk`;
its admission, names and teardown are in [local stack walk stacks](../docs/development/local-stack.md#walk-stacks). The
walk command stays on the worker host; other checks keep the placement above.
Local/off markers such as `REZICS_STACK_REMOTE=off`, `REZICS_STACK_SLOT`, `KERNEL_CHECK_ON_REMOTE` and `REZICS_STACK_LEASE` do not change heavy-check placement.

`KERNEL_CHECK_ON_REMOTE` and `REZICS_STACK_LEASE` do not decide shared stack placement.
The root gate has its own placement rule: it uses the explicit hosts file and suppresses remote recursion with
`KERNEL_CHECK_ON_REMOTE`.

Auth's standalone typecheck reuses its check's compiler database preparation: one throwaway container receives
both the kernel and Auth migrations, since Auth's imports also reach kernel SQL. It removes that database after
Bun exits or fails to start. An explicit `DATABASE_URL` does not bypass placement: it is accepted only inside an
already admitted physical check-host run because credentials cannot be relocated. Outside that run, typecheck exits
75 before placement. Inside an admitted run, the supplied URL is used and the throwaway database is not started. Auth
prepares one schema/toolchain/content-keyed Reylo view for Auth SQL and the shared Kernel SQL source set it imports,
seeding from a compatible Kernel snapshot. The private view and database stay owned until Bun exits, and SQL
preparation has its own command phase. Explicit owner `REYLO_CONFIG` and workspace `.reylo.yaml` settings bypass this
shared-cache path and keep their existing semantics.

Root typecheck preserves every compiler diagnostic with its file and line. Database setup or cleanup failure, check-host
loss, timeout and compiler launch failure without diagnostics are reported as infrastructure or execution results,
never as type errors without diagnostics. A `.sql` file diagnostic with its line (Reylo SQL analysis) is a type error;
a `tsconfig.json` diagnostic such as TS18075 is infrastructure. Root, Kernel and Auth report a placed check-host signal or
infrastructure exit (75, 124, 130, 143) as infrastructure status 75 with its raw status and placement phase.
Placement, database setup/cleanup and compiler launch exceptions retain their original message and phase; ordinary
compiler statuses remain native. See [compiler placement](../docs/development/compiler-check-placement.md#execution-failure-classification). Landing checks reuse Reylo SQL analysis independently of Bun type checking.

Native stack setup and launch also consume that Kernel SQL analysis cache through
`services/auth/scripts/dev-stack-native.ts`. It prepares before native imports, shares the private view with ordinary
Auth/Kernel/Worker children, and reuses the real-mounted website projection across repeated setup and frontend binding.
[Native preparation](../docs/development/local-stack.md#native-preparation-before-useful-web) owns input anchors,
nested phases, diagnostics, cancellation and the unchanged native fixture lifetime. This preparation does not run
Auth SQL against the Kernel database; Auth reads those files as text.

Kernel SQL analysis uses the immutable host-local Reylo cache described in the [Kernel scripts owner document](../services/kernel/scripts/README.md).
Phase receipts separate database image, migrations, SQL analysis and TypeScript checking so the measured cache effect
can be compared without timing assertions.

Observation: On 2026-11-06, host b, a cold same-tree comparison used one migrated database, fresh projects and
2,001 Kernel queries. Reproduce: `bun services/kernel/scripts/benchmark-reylo.ts` (isolated 0.6.0 dependencies).

| Reylo | SQL analysis | TypeScript | Kernel typecheck (sum) |
| ----- | -----------: | ---------: | ---------------------: |
| 0.6.0 |     197.24 s |    23.47 s |               220.71 s |
| 0.7.0 |     213.52 s |    22.05 s |               235.57 s |

Analysis was 8.3% slower; total 6.7% slower. This sample shows no speedup. Setup/admission are excluded. Both
compilers exited 2: base diagnostics plus 0.7 JSON errors later adapted. These measure time to diagnostics.

Observation: On 2026-11-05 (UTC), a focused `bun run --cwd services/kernel check scripts/check.test.ts` on check host c, with the analysis for this toolchain and schema already warm, took 71.7s of admitted-command time. Before its tests started it spent 22.4s in the database image, 15.6s in migrations, 2.7s in the schema dump, 1.1s in SQL analysis (2,001 files, none analysed, no entries written) and 16.6s in the compiler: 58.4s in total. Cold runs of the same code, reached by a comment-only edit to the cache module that changes the toolchain identity and was then reverted, analysed all 2,001 files in 240.3s on host c (1,995 statement entries written; database image 68.4s, migrations 12.6s, compiler 19.9s) and in 264.1s on host b, where the database image took 234.8s under that host's load. A changed schema dump starts a cold analysis for the new schema.

Decision: Web's public typecheck delegates workspace selection, placement and the shared migrated compiler database to
root; root runs its `typecheck:root` entrypoint so Web compiles with its own Reylo mapper configuration. The official
typecheck and the check gate share the Bun commands in `apps/web/scripts/typecheck.ts`.
The scripts project runs even when the application reports errors.

Mapper preparation: the Reylo content mapper (`contentMappers` in `apps/web`, `services/kernel`, `services/auth`
tsconfig files) is resolved by TypeScript 7 from the tsconfig's own directory upward, through the `reylo` link that
`bun install --frozen-lockfile` creates in each declaring workspace's `node_modules`. Its native engine is loaded only
for SQL analysis, so the engine package is not what TS18075 reports. Observed on 2026-11-06: in this checkout a direct
`tsc --noEmit --runExternalCode -p tsconfig.json` in `apps/web` loads the mapper and reports only the expected missing
`DATABASE_URL` per `.sql` file; a tsconfig with no `reylo` link in any ancestor `node_modules` reports
`TS18075: The content mapper package 'reylo' could not be resolved` at the `contentMappers` value. A run that reports
TS18075 therefore has a dependency root or workspace link that differs from the lockfile install. The workspace block classifies
such a run as `infrastructure` unless the same output also carries `file(line,col): error` diagnostics, which makes it
`type-errors`; the TS18075 line is a `tsconfig.json` diagnostic, so it alone matches neither. The failing remote identity
was not recorded in any local log, so the remote preparation that produced it remains unverified.

### Controller-reserved proof binding

`startControllerWorkerCheck(binding)` in `worker-check.ts` and
`bun scripts/worker-check.ts --controller-proof <token> -- <exact original argv...>` consume the same
`ControllerProofBindingV1` declared in `check-custody.ts`. The controller publishes the closed
`ControllerProofReservationV1` at `controllerProofReservationPath(GOAL_CHECK_REGISTRY, token)` after its own durable
reservation, and serializes publication/revocation with `withCheckFence(cwd, checkId, ...)`. The wrapper never allocates
a controller token or logical UUID. It verifies the reservation, exact task attempt environment, canonical initiating
Git root, full HEAD commit/tree and clean captured tracked blobs. Argument boundaries, empty arguments and literal
characters are retained; arguments are limited to 1,024 entries, 4,096 characters each and 16 KiB of encoded JSON.
Untracked logs and generated returns are outside the captured tracked source; tracked gitlinks are unsupported.

`controllerProofExecutionArgv(binding): string[]` is the pure, shape-validating execution derivation. Plain originals
retain every argument. The sole admitted saved wrapper prefix is
`bun scripts/worker-check.ts --local -- bun test`, followed by safe explicit test/spec paths. It derives
`--local -- bun test <files...>` for the existing option parser; the shared classifier still requires the bounded small-unit rules for local placement. Execution also
requires the canonical tracked repository wrapper and tracked test files under the exact captured source validation.
Foreign or aliased wrapper paths, recursive wrappers, extra flags, shell text and other wrapper shapes are refused
before physical intent. The original wrapper argv stays in binding, registration and the logical record; the producer
derives execution internally on start and rerun, without invoking another wrapper or allocating another logical UUID.

A bound runner registers before probing the pinned runtime and acknowledges startup after that owned setup succeeds,
before memory admission or command execution. A failed pin probe retains its exact raw diagnostic and nonzero result,
closes its log descriptor and wait recorder, and reports failed startup. The launcher drains that same owned runner
through the existing startup/stop lifecycle. Only validated registration, a terminal original result and positive local
and any required remote cleanup permit terminal proof/history and a bound `started` result for the failed check.
Missing or uncertain custody returns `unavailable`; a setup exception cannot turn execution intent into a capacity-free
refusal. Absent PIDs and failed procfs observations cannot establish local cleanup. Historical records are untouched.

Exclusive registry token/check claims and monotonic custody under the existing logical check fence prevent duplicate
execution and revival. Exact replay returns the existing result path. `refused-never-started` requires a durable
pre-intent refusal that prevents every physical incarnation; loss of registry, claims, intent, registration or result
returns `unavailable` with unknown custody and retains controller capacity. Intent is retained before detached launch,
including native preparation. Binding metadata accompanies the existing logical record, physical histories and
registration; `validControllerProofRegistration` checks it against actual custody records. It is additional metadata,
not admission, cancellation authorization, a terminal proof or controller settlement. Existing bounded physical reruns
keep the token, logical UUID and original source/argv, while recording their own IDs and physical argv; an overload
subset is derived only from the actual failure log and captured tracked test files. Ordinary unbound API/CLI behavior
is unchanged and cannot satisfy the bound registration predicate. The CLI prints `ControllerProofStartV1` JSON and
exits 0 for started/replayed, 1 for durable refusal and 2 for unknown custody.

### Hosts file

`KERNEL_CHECK_REMOTE` names local JSON configuration. It must contain a nonempty `hosts` array:

```json
{
  "hosts": [
    {
      "name": "check-small",
      "address": "root@check.example",
      "identity": ".secrets/server/check-small/operator-ed25519",
      "memoryMaxGiB": 10,
      "memoryPerRunGiB": 6,
      "cpuQuotaPercent": 800,
      "slots": 4,
      "processorsPerSlot": 2,
      "dependencyArtifactBudgetBytes": 200000000000,
      "freeDiskFloorBytes": 34359738368
    }
  ]
}
```

| Field                           | Meaning                                                                                                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                          | Nonempty host name used in logs and gate targeting. Use distinct names.                                                                                                                                                                                                              |
| `address`                       | SSH destination in `user@host` form. It identifies the machine, not a resource limit.                                                                                                                                                                                                |
| `identity`                      | Nonempty path to the caller's SSH private key. SSH uses only the specified identity and batch authentication.                                                                                                                                                                        |
| `memoryMaxGiB`                  | Positive memory limit in GiB. Admission uses this for capacity when slice memory cannot be read. Provision the slice with the matching value.                                                                                                                                        |
| `memoryPerRunGiB`               | Positive per-run MemoryMax in GiB, at most `memoryMaxGiB`. Omitted: **6**. Each run's nested slice and scope receive this cap and `MemorySwapMax` 0. Concurrent runs are also capped at `floor(memoryMaxGiB / memoryPerRunGiB)`, so a 28 GiB host at 6 GiB per run takes at most 4.  |
| `cpuQuotaPercent`               | Positive CPU quota; 100 means one processor. This is the admission fallback when slice `cpu.max` is unreadable or unlimited. Provision the matching quota.                                                                                                                           |
| `slots`                         | Positive integer ceiling on concurrent slot units, including the express slot. Slot counts in the hosts file are a processor bound and do not change systemd limits.                                                                                                                 |
| `processorsPerSlot`             | Positive finite processor count required per slot. Defaults to 2.                                                                                                                                                                                                                    |
| `dependencyArtifactBudgetBytes` | Optional positive integer. Source and native artifacts together stay within this many allocated bytes. Omitted: 20% of the filesystem. Before writing a new artifact, unlocked least-recently-used entries are evicted until it fits. A running check's held lock prevents eviction. |
| `freeDiskFloorBytes`            | Optional positive integer. After that eviction, a host whose `/srv/rezics-check` free bytes are below this takes no new run. The slot-wait status reports the free space. Omitted: 32 GiB.                                                                                           |
| `fallback`                      | Optional boolean. Non-gate checks prefer hosts without this field or with `false` whenever one can start now. A `true` host is selected when no other host can start the run; gate placement ignores this field.                                                                     |

Editing JSON alone does not resize the slice. Provisioning takes memory and CPU values as arguments.

### Admission and queueing

Each slot requires the host's configured `processorsPerSlot` (default **2**). Slot counts in the hosts file are a
processor bound. Concurrent runs are also bounded by per-run memory: `floor(memoryMaxGiB / memoryPerRunGiB)` (default
**6** GiB per run). A host with `memoryMaxGiB` 28 and 6 GiB per run therefore takes at most 4 runs, even when it still
has a free slot. The production hosts set 8 GiB: a combined check that typechecks Web against its SQL database
exceeded 6 GiB, and 20 of 131 measured runs were OOM-killed in three hours. Runs reserve their command class's measured memory: `worker-check` passes its class weight with
`--memory-gib <positive integer>`, while other callers without a request retain the **2.5 GiB** default per slot.
Multi-slot requests retain one reservation per requested slot. For each answering host, compute:

```text
C = min(configured slots, floor(slice processors / processorsPerSlot), floor(memoryMaxGiB / memoryPerRunGiB))
O = max(0, C - 1)        ordinary capacity
G = max(0, O - 1)        gate capacity
```

Slice processors are the quota divided by the period in `cpu.max`.
Slice memory is `memory.max`; configured values supply the fallbacks above.
Admission also needs the requested reservation of current memory headroom for each requested slot. A host is skipped when its 1-minute
load exceeds 1.5 times its slice processors, its machine `MemAvailable` is below 4 GiB, `/srv/rezics-check` has less
free disk than the host's free-disk floor after artifact eviction, `/tmp` has less than 4 GiB
free, or `/tmp` has fewer than 65,536 free inodes. These thresholds apply to gates and multi-slot runs too; skipped
hosts are logged and the check waits for capacity. The slot-wait line reports each answering host's free disk.
Because check-host `/tmp` is tmpfs, the byte floor protects the
same RAM needed by checks, while the inode floor catches exhaustion before the byte limit is reached.

Each pre-command transport retry probes the approved pool and prefers viable hosts with no transport failure in
the current invocation. Previously failed hosts remain candidates when every untried host is ineligible.

Under the host reservation lock, each held slot contributes its recorded per-slot reservation. A new request for
`n` slots at `m` GiB per slot is admitted only when held memory plus `n * m` fits the same host memory maximum used
by physical take (`memory.max`, or configured `memoryMaxGiB` when that counter is unavailable). A priority head is
ranked with this total reservation too. A free slot's stale reservation file does not count.
Headroom is `max(0, memory.max - memory.current + inactive_file)` in the shared slice, so reclaimable file cache
counts as available. Anon memory is never treated as free. Held reservations and `memory.max` stay the hard limits.
When a reservation still does not fit on any answering host, admission writes `min(shortfall, inactive_file)` to
the slice's `memory.reclaim` once and re-probes before waiting or reporting no slot. A missing or unwritable
`memory.reclaim` is ignored and does not fail the run. The slot-wait line reports the reclaimable file-cache amount.
When slice memory cannot be read, it uses the machine's `MemAvailable` instead. Every run disables Node's compile
cache and keeps Bun's transpiler cache inside its run directory so those pages cannot fill the 6 GiB slice; cleanup
removes the run directory. After `bun install`, the run reclaims only that slice's `inactive_file` pages.
Slots and per-run MemoryMax together reserve admission capacity. Reservations use the lower of the configured
host budget and the effective check-slice `memory.max`, both in client ranking and under the existing slot lock. Each run's nested slice and scope have `MemoryMax`
(`memoryPerRunGiB`, default 6 GiB) and `MemorySwapMax` 0, covering the command and its containers. A kernel OOM kill
exits 137 and reports `check exceeded its memory limit (<n> GiB)` with the test file that was running (from command
output, else the last test path in argv). It does not wait for the run-lifetime timeout.

The existing slot admission and owned supervisor share a bounded pressure state in the host slot directory.
Memory-full PSI at 1% or I/O-full at 10% pauses new heavy commands; recovery requires 30 continuously healthy
seconds below 0.2% and 2%. The supervisor samples every two seconds. After 15 seconds at memory-full 5% or
I/O-full 25%, one ordinary run may stop only its own process tree through the existing identity-checked cleanup.
A host-wide 30-second cooldown prevents simultaneous shedding; gate, landing and critical runs are protected.
Ordinary multi-slot work is eligible through the same exact-run marker and resource cleanup path. The supervisor records `phase=host-pressure` in the existing durable lifecycle receipt, emits
`remote-check: infrastructure failure: host pressure interrupted owned run `, and exits 124. The pressure receipt includes measured memory/I/O stall percentages and sustained-pressure duration, separately
from run elapsed time. A published command result remains authoritative while its cleanup completes. Matching physical
host/run evidence is required for the controller's infrastructure classification; it is not a compiler failure,
a command pass, or proof of cleanup. The usual process/container settlement and retained-unknown rules still apply.
These decisions use existing admission and lifetime loops, with no extra watcher, model turn or scheduler.

One slot is express capacity. Only a non-gate, one-slot run with an explicit estimate of at most
120,000 ms qualifies. It takes an ordinary slot first, then express if needed.
Long and unestimated runs cannot take express. Estimates classify runs; they do not stop overruns.
When its memory reservation fits, express lets short work proceed while ordinary work is full.
There is no enforced 120-second command deadline; `--estimate-ms` classifies slot eligibility and sets the independent physical lifetime described below. A live landing/critical waiter gets one configured admission poll of first opportunity on its chosen host. If it has not taken capacity by then, native slot admission and client ranking backfill capacity that fits later eligible requests while preserving actual slot, memory, gate and express limits. Abandoned marker files are removed only after the marker lock proves the holder has exited.

A waiting gate holds a host's `gate-wait.lock` over SSH. While that marker is held, non-gates may occupy
at most `O - G` ordinary slots (one when `O` is positive). Short runs may still take express.
This reservation uses the host's full gate capacity, even if the gate requests fewer slots.
The gate itself uses ordinary slots only. Its request is reduced to the largest answering host's `G` if needed.
No host with positive `G` is an error, so gates need capacity of at least three.

The gate's drain wait is bounded by the remaining lifetime of the original slot holders on its reserved host,
plus probing and acquisition overhead. Later non-gate arrivals cannot fill the reserved capacity.
This assumes the holders finish, the host stays reachable and enough reserved memory becomes available.
It is not a fixed wall-clock timeout. The bound starts when the gate obtains its marker;
competing gates may first wait for that marker.

Multi-slot requests take all slots together on one host or take none.
The host-wide `reserve.lock` protects only the atomic take. A waiting non-gate holds no slots or reservation.
Ordinary requests are capped at half the smallest eligible answering host's capacity, rounded down,
with a minimum cap of one and a further ceiling at its ordinary capacity.
Hosts with no ordinary capacity are excluded if any ordinary-capable host answers.
An excessive request fails before waiting; lower the run's concurrency and slot request.

Hosts rank by resource-backed free slots, then by measured memory headroom.
Single-slot acquisition first prefers hosts without a waiting gate.
Free slots account for held locks, express eligibility, gate reservations and whether the requested memory reservation fits.
Admission retries races against other callers. The default probe interval is five seconds;
`REMOTE_CHECK_POLL_MS` overrides it.

### A run's life and measurements

#### Retained host-a transfer comparison

Three comparable required Kernel-check receipts on host a share ordinary one-slot priority, overlay after GitHub fetch,
0 overlay files (17 bytes sent), snapshot reuse and a dependency-artifact hit. Git preparation phases are present:
snapshot staging 3.9–4.8 s, shared-store lock/fetch 0.71–0.92 s, checkout 1.04–1.12 s, GitHub fetch 3.1–3.4 s, and
empty-overlay rsync 2.2–2.9 s. Slot wait is 4.5–5.6 s; dependency install 13.1–16.0 s; command 10.0–10.7 s; and
return rsync 16.5–26.6 s. The exact receipt references remain in the existing temporary evidence.

The exact source commit, working-tree dirty bytes beyond the empty overlay, deployed `remote-check` hash, cp-sync point,
concurrent occupancy, periodic reclaim state and independent disk stopgap state remain unmeasured. Do not infer these
deployment facts from integrated source. This cohort establishes only its observed 2.2–2.9-second empty-overlay phase.
No comparable non-empty host-a required-check receipts with the source/deployment context needed for comparison are
available in the retained evidence, so the original 58-second per-run upload question remains unmeasured. These
receipts do not establish resolution after admission deployment or characterize a non-empty source transfer.

No cause-supported runner repair follows from this cohort. Dependency-cache and Git-preparation work retain their
existing owners. Keep reclaim and disk stopgap evidence separate; runner deployment and cp-sync, and retirement of
either stopgap, remain with the supermanager. Post-admission throughput and host-b successful typecheck duration
remain separate questions for the existing compiler/health chain; this cohort supplies neither.

1. Select a responding eligible host and verify its shared SSH control master with a trivial command before using it.
   The probe is bounded to ninety seconds. A failed probe never stops the master, because a busy master times out too;
   only a socket whose listener `-O check` reports refused is removed. The probe then runs once more; the second
   failure is `RemoteTransportError` for the host and `control probe` stage. No run ever `-O exit`s a master.
2. Rsync existing tracked and unignored untracked files into `/srv/rezics-check/runs/<run-id>` without an execution
   slot.
   Omit Git metadata, `node_modules` and `.temp` at every depth, including force-staged scratch files. For Bun-backed
   commands, stage a native Git snapshot in an ignored, unique directory under root `.temp` and include its manifest
   and pack in the same upload. Pass `bun` as a separate argument to select the snapshot. For a scratch probe, pass
   its contents explicitly and create the file under `.temp` on the check host before invoking that executable.
   The snapshot boundary is `merge-base(HEAD, dev)`, or `HEAD`
   without a usable `dev` merge base (affected-test selection then runs
   unscoped). The snapshot retains the checkout's real `HEAD`, staged index tree and commit paths from
   `HEAD` and `dev` to their merge base. A full pack marks additional boundary commits shallow when
   an older side branch would otherwise reopen ancestors behind that merge base. It uses the original
   boundary if the additional cuts change the merge-base result or the candidate's restore script lacks
   support. The version-1 pack manifest can carry the additional boundaries for strict verification and
   restoration. It does not transfer `.git`, the mutable index, configuration, remotes,
   credentials, hooks, reflogs or object alternates. A
   reusable immutable pack is accepted only when its object format, `HEAD`, `dev` base, shallow boundary, index tree
   and manifest/pack integrity match. The owned manifest marker is `rezics-native-git-snapshot-v1` for both
   publication and full-pack delivery; Git SHA-1/SHA-256 object formats remain unchanged. Reusable packs live in a
   format-specific namespace beneath `.temp/remote-check-git-cache`, so a new envelope never relabels or rewrites an
   older immutable cache. Captured runs settle using their captured code; the runtime owner coordinates deployment
   after those runs settle, preserving manifests, refs and cleanup custody. Snapshot staging reports local duration;
   GitHub fetch is a separate host line;
   rsync reports duration, bytes sent, file count and mode (`overlay after GitHub fetch`, `checksum copy-dest`, or
   `full tree`). The per-run local staging directory is removed after transfer, including on failure.
   Ref changes and per-run lock-file lifecycle use the shared store lock. Before changing
   `refs/check-runs/<run>`, a fetch rejects an existing checkout or active per-run lock. It takes
   `<store>.preparing/<run>` without waiting while holding the store lock, then changes the ref; a dead preparation
   can be reused after its lock is free and its final checkout is absent. The per-run lock stays held through
   `checkout-index`, while the store lock is released so distinct runs
   prepare concurrently. A lock pathname is unlinked only under the store lock, which serializes all openers and
   prevents split flock inodes. Daily gc uses the same store-then-run lock order and removes a ref only when the final
   checkout is absent and its per-run lock is free; `refs/check-runs/<run>` remains the Git GC root. Directory
   absence alone, staging-name age, and object mtime do not establish retirement. The fetch trap removes only its own
   temporary stage. Full-pack fallback removes a final checkout only after that fetch returned success; rejected
   identities and uncertain transport results cannot clean or overwrite another run's directory.
   Decision: active or published same-run identities are rejected; an abandoned ref is reusable only after acquiring
   its free per-run lock under the store lock and confirming the final checkout is absent.
   After a successful Git fetch, the overlay includes working edits and untracked inputs plus frozen regular files whose
   permission mode differs from the frozen index tree's checkout mode (`100644` restores as `0644`, `100755` as
   `0755`). The bounded candidate selection keeps Git-clean permission-only changes in the same rsync transfer, which
   applies their mode in place when the file checksum matches. Changed contents transfer even when length and
   timestamps match. Exact remote source verification still checks file modes, content digests, execute bits and
   links; the overlay does not broaden to every tracked file.
   Decision: fetched Git overlays include only frozen regular candidates whose permissions differ from the frozen index
   tree's checkout mode; exact source verification remains authoritative.
   Native checks default to a Git pack and rsync transfer directly to the check host. The standard command and
   disposable worktrees create no Origin check refs or publication journals. An explicit compatibility publisher
   still requires a durable journal and a live Origin branch advertisement proving that the selected HEAD,
   dev commit and staged tree are already reachable from public branches. Private inputs or unavailable proof
   select direct transfer.
   GitHub publication retries the same candidate/ref once after 250 ms within one absolute preparation deadline
   (the configured 900-second default). Each failed push reports its exit/signal status and credential-redacted stderr;
   final failure retains full snapshot upload. Local authentication never enters a manifest or host checkout.
   An owner-only journal under `.temp/check-git-publications` records intent before pushing, including a lost response
   or failed manifest write. Ordinary terminal runs release only their exact candidate with a compare-and-delete lease;
   cleanup runs after result delivery and cannot change the result. Worktree removal preserves any existing
   publication journal until its exact owner releases it. Explicitly retained refs require controller settlement through
   `releaseCheckGit(workspace, manifestOrJournalPath, { settled: true })`.
   Recover any existing publisher journal from its owning checkout and use the same release path. A receiver
   cache identifies a fetched commit by physical run. It does not supply the publisher's original ref or journal.
   Use [CONTRIBUTING](../CONTRIBUTING.md#historical-check-references) for historical Git source retirement.
   Ref release keeps its two-second foreground bound. Explicit deadline cancellation records the absolute deadline,
   elapsed time and actual Git exit/signal separately from genuine Git rejection; the owned transport group is stopped
   and reaped. Deferred custody retains its first and latest failure and becomes eligible after 60 seconds; eligibility
   is not a scheduled retry. The existing minute maintenance reap visits indexed completed owners before worktree
   removal, including cancelled owners, so another check is unnecessary. Remaining custody keeps that owner queued
   and its workspace intact. Each sweep rotates a durable filename cursor across at most 32 journal reads in one
   shared ten-second budget; malformed and symlink entries grant no authority and do not starve later entries.
   A retry can use that remaining sweep budget;
   it does not receive another unbounded timeout. Legacy explicitly releasable records use their creation time for
   backoff. Origin and exact candidate leases remain required. A retry observes absence or replacement only when the
   fetch origin matches the recorded push origin. An exact absence observation can reclaim a lost-delete
   acknowledgement. A proven different remote commit records blocked/replaced custody and stops delete
   RPCs without claiming cleanup. Active, retained, unknown, replaced and foreign refs stay intact. Cleanup remains
   independent of the delivered native check result.
   Uploads use zstd compression when both rsync endpoints support it, and checksum against the host's
   `/srv/rezics-check/bases/current` tree so unchanged files are copied on the host. A missing base means a full upload.
   After upload, a base older than 30 minutes is refreshed from the run tree when the exclusive lock is immediately
   available, and `current` switches atomically. Uploads keep their shared lock for the transfer. Run cleanup retires
   non-current bases older than two hours when it can acquire that lock. The configured hosts file is re-read on every admission wait round. A valid update takes
   effect immediately; a removed or unresponsive upload host is discarded and the workspace is selected and uploaded
   again on an eligible current host. While the uploaded host still answers, the wait stays on that host even if it is
   busy. Its admission probe refreshes the uploaded directory's liveness marker, preventing stale-run cleanup during
   long queues. A missing directory forces re-upload before execution. A missing or malformed rewrite keeps the last valid list for that round and logs once. An answering but busy
   host never triggers local fallback.
3. Acquire the requested slot locks on the uploaded host immediately before starting the remote run. Its generated
   entry point runs through the host's SSH shell and explicitly execs the provisioned Bash interpreter, so multi-digit
   slot descriptors work when `/bin/sh` is dash. Provisioning installs Bash on both supported package families. The
   slot holder remains live until the command is terminal. If the command connection is lost, its recorded exit status is checked;
   an unverified live run is stopped through the run-specific systemd slice or the slot holder's orphan cleanup before
   capacity is released. Abort follows that same stop-before-release path.
4. Every admitted physical run starts an independent host monitor before base refresh or dependency work. Its absolute
   monotonic lifetime is `min(2 hours, explicit maxMs, max(1 second, 3 * estimateMs))`; missing/zero estimates use a
   40 minute estimate. An explicit positive maximum can shorten this limit and cannot raise the two-hour cap. Safe
   integer validation and saturating multiplication apply to ordinary, multi-slot, gate, standalone and try-once runs.
   Nested commands inherit the enclosing physical run rather than acquiring another lifetime. Queue and upload time
   precede this deadline; returns retain their separate transfer bound. No environment setting raises the cap.
   The host monitor uses a detached session, Linux subreaper adoption and identity-checked pidfds. It forwards no
   command output, so an unread/backpressured SSH pipe cannot block its deadline. Neither output, CPU progress nor
   heartbeats renew it. On expiration it sends TERM, escalates after 200 ms, reaps all owned descendants (including
   fork/setsid children), removes only exactly labelled run containers, and verifies the run cgroup is empty before
   publishing terminal admission state. Abort/orphan stop also waits for the recorded monitor to stop its tree.
   A timeout exits 124 and durably writes `run-lifetime-status.json` in the run and
   `/srv/rezics-check/receipts/<run-id>/`, which run-directory cleanup never removes. Its versioned infrastructure
   receipt names the host, run, `phase=run-lifetime`, effective limit, elapsed time and a bounded executable/subcommand
   identity with argument count; argument values and shell source are omitted. The marker is
   `remote-check: infrastructure failure: remote run timed out ` followed by that JSON receipt (`schema=1`).
   The controller retrieves it independently of command output before returns, saves it under
   `.temp/remote-check/receipts/<run-id>/`, and retains the timeout cause if returns fail. Worker-check records the same
   reason in its physical ledger and terminal result, without local fallback or a timeout retry. A command's own exit
   124 or test timeout is not this infrastructure classification. The later controller timer is only a recovery guard.
   For Bun-backed commands, before dependency installation the bootstrap verifies the transferred manifest and pack,
   then restores a genuine independent repository with a private writable index and worktree registry. It does not
   check out over the synced files, so tracked, staged, unstaged and untracked bytes remain intact. Missing or corrupt
   artifacts fail preparation before `command-started`; the manifest and pack are removed after restore and excluded
   from refreshed bases. Prepare dependencies at the copied checkout root, then run the command in its requested directory. A Python 3
   supervisor inside the run's systemd scope and the independent host monitor apply an absolute **900,000 ms** preparation deadline, starting before base refresh and
   pinned-runtime verification/download and including cache lock waits, installation, lifecycle children, artifact
   verification, publication and restore. Output and CPU activity never extend it. Override it with
   `RemoteCheck.preparationTimeoutMs` or `REMOTE_CHECK_PREPARATION_TIMEOUT_MS` for finite fixtures.
   After preparation, the runner hashes the effective inputs, including generated Web message and route modules.
   The prepared inventory allows 65,536 leaves and 1 GiB. The live reader, recovery, settlement and generated-output
   publication use the same bounds. The uploaded candidate source inventory remains capped at 50,000 leaves.
   A cold artifact miss runs `bun install --frozen-lockfile`, preserving every lifecycle script. The shared
   `BUN_INSTALL_CACHE_DIR=/srv/rezics-check/bun-cache` remains a download cache; it does not substitute for lifecycle outputs.
   Seeded VNDB/Bangumi walks restore the pinned archives onto `/srv/rezics-check/datasets/dumps/downloads` and extract
   on the host before the run slice, then set `REZICS_DATASETS_DUMP_CACHE` there, so a rotated public dump cannot
   replace the development pin.
   Verified installation artifacts live in `/srv/rezics-check/dependency-artifacts`. The key covers only the inputs that
   change `node_modules`: every `package.json`, `bun.lock`, `bun.lockb`, `bunfig.toml` and `patches/`, plus Linux
   platform/architecture/libc, runtime build and exact pinned Bun revision. Two runs with those same inputs on one host
   reuse one artifact. Successful installation's changed/generated files, symlinks and deletions
   are recorded, including native binaries and workspace lifecycle outputs. Disposable compile caches are excluded.
   Cold publication also verifies each installed workerd binary's exact dated version and each Bun package binary's
   pinned revision, since workerd's own installer can swallow binary execution errors. These subprocesses remain under
   the same absolute bound. Every cache use verifies file hashes, modes and symlink targets. Each run gets private copies, never shared mutable
   `node_modules` inodes. A per-key kernel lock serializes publishers; its wait is part of the deadline. Publication is
   a verified atomic directory rename. Failed/aborted publishers leave no consumable partial entry, and a timed-out waiter
   cannot delete another publisher's cache. Changed inputs/platform/revision or a damaged entry rebuilds it.
   A second immutable native-artifact layer uses that same key and contains only installed workerd/Bun and their platform packages, verified binaries and links. When the complete source artifact is absent, these entries seed a private install while frozen installation still runs all lifecycle scripts. Native identities compare by package name and version, so a verified older publication with a different traversal order remains reusable. Both layers use bounded per-key locking and verified atomic publication; a tarball cache alone is insufficient.
   Source and native artifacts share a per-host byte budget from the hosts file (20% of the filesystem when omitted).
   Before writing a new artifact, unlocked least-recently-used entries are evicted until it fits; an artifact whose
   lock a running check holds is never evicted. Foreground eviction reads `.cache-bytes` and per-key locks and does
   not walk payloads or wait on a held lock. Unmeasured legacy entries stay for background maintenance. ENOSPC and
   other optional publication I/O failures skip caching without a retry; native validation and the command result
   still apply. Partial staging remains private inside the owned run for normal cleanup. Corrupt source/native
   replacements skip publication and mark the existing entry invalid for background retirement, even when capacity is
   below target.
   Decision: omitted budget is 20% of the filesystem and omitted free-disk floor is 32 GiB; the source key matches the
   native-layer inputs so unrelated source edits reuse the complete artifact.
   After result classification and reaping the run tree, a bounded one-second `systemd-run --no-block` registration
   starts `rezics-check-cache-registration.service`. The independent reconciler stops the legacy timer, checks the
   captured program's digest, replaces stale maintenance services and starts stopped current services. A stable
   registration lock serializes simultaneous registrations; registration failure is logged without changing results.
   The captured program survives run-directory cleanup and command modification. Reconciliation retries on failure.
   `rezics-check-cache-maintenance.service` runs one sweep for a registration, with no restart on exit. It defers
   before scanning if the existing host pressure guard pauses admission, retaining the cleanup cursor and markers.
   It uses 256 MiB memory, 20% CPU quota, nice 19, idle I/O class and IOWeight 1. Its stable
   `.maintenance.lock` admits one owner, including manual sweeps; shutdown cooperates between filesystem operations,
   with a 15-second systemd stop timeout and whole-control-group teardown. Interrupted deletion restarts from the
   remaining namespace, without a recursive call stack or one descriptor per tree depth. Symlinks are unlinked.
   Each run spends at most 8,192 tree or namespace work units. Namespace discovery pages through 128 records using
   validated entry names; tree measurements checkpoint relative path components, entry names and inode metadata in
   `.sweep-state.json`. A restart locates the saved name in a newly opened stream instead of reusing a directory
   cookie. Tree work opens one no-follow directory stream at a time, and deletion resumes from entries already
   removed. A partial measurement remains invalid and cannot authorize detachment. Physical entry measurement streams
   in the background; neither measurement nor deletion holds a global cache or preparation lock.
   Stable per-key locks, inode and last-use revalidation protect active or newly reused/replaced entries. Cache copies
   remain private to each run. Unknown/malformed legacy sizes receive the same physical measurement as other entries.

   Decision: the accounting window is one singleton maintenance process lifetime, starting with zero credit; only
   durable unlink/rmdir reclamation earns allocated-byte credit, capped at 64 MiB, and an empty cache bootstraps by
   tombstoning and deleting one eligible attached entry in place outside preparation locks; replacement publishers skip.

   Credit uses Linux `st_blocks * 512`, never file length, manifest estimates, rename, elapsed time or free-space
   changes. Each deletion fsyncs its parent before credit is usable; files with other hardlinks earn no credit.
   Detachment debits the freshly measured complete entry before rename. Aggregate admitted bytes cannot exceed
   reclaimed bytes in that window; every detachment drains before the next candidate. A restart discards remaining
   credit. With no detached backlog, insufficient credit (including oversized legacy entries) selects in-place
   reclamation instead of a rename. A durable `<key>.retiring` tombstone makes this single entry unavailable to readers
   and publishers before locks are released; restart resumes it after validating its inode. No second entry is retired
   until deletion completes. Pending tombstones count as garbage. Existing detached garbage always drains first.
   Allocated-byte observations conservatively count shared legacy hardlinks at each name; all new artifacts are private
   copies. The stable empty `.garbage` directory itself is metadata overhead, excluded from garbage-byte totals.

   Garbage above **5% of the containing filesystem's total capacity** logs `ALARM garbage exceeds 5%` with host,
   cache path, measured bytes, total bytes and threshold. `.maintenance-status.json` and the systemd journal expose
   physical garbage, fraction, attached samples, total measured cache storage, bytes/nodes deleted, admitted bytes,
   credit, current phase, memory high-water and timestamps. Status, sweep state and retirement markers are read with
   byte limits and fixed-shape validation; diagnostic strings are capped. The limits are 64 KiB for status, 512 KiB
   for sweep state and 512 bytes for each retirement marker. Progress emits at most every five seconds between
   operations; measurement, transitions and errors also emit. Attached samples span a paged pass and are timestamped
   separately. Traversal uses bounded memory and runs only in the idle-priority service, never in checks. An
   incomplete/failed observation has `measurementValid=false`; it retains the previous alarm. Only a valid
   observation strictly below threshold clears it. An absent status or `updatedAt` older than 120 seconds is
   unhealthy, including a blocked deletion syscall;
   `observedAt` records the last complete garbage measurement. A live deletion can retain an old observation while
   reporting progress. Use the commands below to distinguish a draining backlog from a stale or failed service.
   Preparation failure returns infrastructure status 70, writes `preparation-status.json` and `exit-status`, and streams a
   bounded diagnostic receipt with host, run, phase, elapsed time and actual active package names/versions from owned
   process working directories and package metadata. Unknown package identity stays unknown; previously observed packages
   are separately identified. No command or successful-install marker is produced on failure, and installation failure
   cannot trigger local fallback. Signal/transport teardown retains systemd custody and stops/reaps the owned installer
   descendants (including detached grandchildren) before releasing capacity. Successful cache reuse writes
   `preparation-install.json` with its key, hit/miss, `nativeCache` hit/miss (null on a complete-install hit), package versions and verified native identities. These files can be declared as return paths.
   After preparation succeeds, teardown of residual command descendants preserves the command's native exit status;
   it does not relabel a native failure as an installer failure. Local command custody also reacts to runner death
   and reaps detached descendants before their inherited capacity locks become free.

   The existing transfer timeout does not apply to preparation or a quiet command.
   Pinned Bun runtimes are cached by version and build under `/srv/rezics-check/pinned-bun/<version>-<build>/package/bin/bun`.
   The host verifies the cached binary's revision on every run and downloads a replacement when it is missing or stale.
   Remove `/srv/rezics-check/pinned-bun` only when no run is active on the host and the host can download the pinned
   runtime from the npm registry; the next run needs that download to recreate the cache.
   `BUN_RUNTIME_TRANSPILER_CACHE_PATH=<run-directory>/bun-runtime-transpiler-cache` isolates runtime transpilation.
   Chromium uses the shared `/srv/rezics-check/browsers` installation.

5. Execute inside a transient `rezics-check-<run-id>.scope` in a nested per-run slice under `rezics-check.slice`.
   The slice name replaces run-ID hyphens with underscores. `REZICS_CHECK_SLICE` names that slice.
   systemd-run sets `MemoryMax=<memoryPerRunGiB>G` (default 6) and `MemorySwapMax=0` on the scope and, when supported,
   on the slice; the command also writes those cgroup files so older systemd still contains the run. Remote runs set
   `REZICS_STACK_LEASE=off`; remote admission has already reserved their slots.
6. Once the remote run is terminal, release its execution slots before checking or copying declared return paths and
   before removing the run directory. Return paths are copied after success or command failure; missing paths are logged
   and skipped. Output streams to the caller. The command's exit code becomes the caller's exit code.

Workspace upload, the returns probe, returns copy and slot take each stop with a `RemoteTransportError` after 120 seconds
without measured I/O progress. Rsync progress comes from bytes actually transferred. Tests can inject shorter bounds
through `RemoteCheck.transferTimeoutMs` and `RemoteCheck.controlProbeTimeoutMs`, or through
`REMOTE_CHECK_TRANSFER_TIMEOUT_MS` and `REMOTE_CHECK_CONTROL_PROBE_TIMEOUT_MS`. These transfer limits do not apply to a
quiet live remote command; command deadline and liveness rules remain in force.

`RemoteCheck.completed(receipt)` receives the outer physical result (`RemotePhysicalRunReceipt`, schema 1):
`host`, immutable `run`, `exitCode`, `lifetimeFailure` and `resources`. The callback runs after terminal custody and
before return collection. Ordinary runs release the slot before the callback. When the controller forces a deadline
stop with declared outputs, the lease remains held until return collection settles. Resource observation failure
supplies null and cannot change a command verdict.
`parseRemotePhysicalRunReceipt` validates structure; parsing arbitrary output does not establish provenance.
The CLI sends this result over an optional inherited **fd 3** only when `REMOTE_CHECK_RECEIPT_FD=3` and
`REMOTE_CHECK_RECEIPT_NONCE` are both set by its launcher. Each newline-delimited envelope contains that nonce and
`receipt`; genuine transport exceptions send `transportFailure: {schema:1,message}` on the same channel. The SSH child
and native test command do not inherit that descriptor or nonce. Worker-check validates this channel and saves
`physicalRun` in its original result record. Printed markers, malformed/nested receipts and a test's own 124 cannot
set `infrastructureFailure` or authorize transport fallback. A failed returns copy retains an already recovered lifetime cause.

`RemoteCheck.phaseEvent` and `StackRun.phaseEvent` provide the opt-in producer seam for a caller that needs verifier
phase evidence. The Kernel check wrapper and the remote-check CLI enable it only when their launcher supplies both
`REMOTE_CHECK_RECEIPT_FD=3` and `REMOTE_CHECK_RECEIPT_NONCE`; each newline-delimited envelope carries that nonce and a
`phaseEvent`. The live `execution-started` event is sent only after an SSH status read observes this run's
`command-started` marker. Slot grant and SSH spawn are not execution start. The start watcher runs only with this
channel, stops after an observed start, and does not change the existing command deadline. Without a live marker
event, the receipt says the live start is unavailable and the caller keeps its existing deadline.

The terminal phase receipt has the `runner` and `phases` shape accepted by the Goal verifier after it adds its own
`executionId` and command hash. `queue` is the remote host slot wait measured on the caller's monotonic clock; the
Goal runner still owns its outer queue. `preparation` and `execution` use `PhysicalResourceReceipt` boundaries on the
same host boot clock. `settlement` uses the caller's monotonic clock from observed command terminality through
verified cleanup and transport-child reaping. Missing phase boundaries are `unknown`; a physical receipt that proves
the command-start marker was never recorded makes execution `unreached`. No phase is inferred from stdout.

`PhysicalResourceReceipt` schema 1 records the configured host/run, observed host boot, owning supervisor
PID/start/group and observed per-run slice cgroup path/device/inode and actual scope systemd invocation. The owner samples only that cgroup's
`cpu.stat:usage_usec` and `memory.peak`, on a fixed 5-second cadence plus preparation, command and terminal edges
(at most 1444 rows / 500000 returned bytes under the two-hour cap). Rows contain host-monotonic `monoMs`, phase,
raw counters, `intervalMs`, interval `cores`, and explicit `unavailable`. `sampledMaxCores` is the maximum delta
CPU usage divided by its measured interval, not cumulative CPU or a host processor peak. Missing counters,
generation changes and counter regression are unavailable, never zero. `memoryPeakBytes` is the native cgroup
lifetime peak; it is not RSS. `startedMonoMs`, nullable `commandStartedMonoMs` and `terminalMonoMs` expose coverage;
an early failed install has no command start. A terminal handshake samples before normal scope removal; forced
teardown samples before stopping owned work and reports later unavailable counters honestly. The monitor owns all
sampling, so no detached sampler can survive it. Receipts persist at `/srv/rezics-check/receipts/<run>/physical-resources.json`
and return independently over the verified current host/run boundary to `.temp/remote-check/receipts/<run>/`.
Host boot and supervisor generation are verified during recovery. Observation cannot extend a deadline, certify
termination, delay slot release or start another command.

Cancellation uses `ExecutionCancellation = {file,id}`. An execution owner calls
`requestExecutionCancellation(token, signal=15)` **before** its supported owned-process stop. Atomic first-intent
publication is durable and immutable (`{schema:1,id,signal}`, signal 1/2/15). `RemoteCheck.cancellation` and
`StackRun.cancellation` accept this token; CLI launchers use `REMOTE_CHECK_CANCELLATION_FILE` and
`REMOTE_CHECK_CANCELLATION_ID`. Admission, upload completion and the immediate command boundary check it; a bounded
observer also aborts active operations. Cancellation cannot become transport unavailability, retry, re-placement or
local fallback. `workerCheckCancellation(id,cwd)` supplies the supported logical check token and
`requestWorkerCheckCancellation(id,cwd,signal)` publishes intent without killing processes or changing task state.
Detached waiters honor this intent without rerunning or overwriting original terminal custody. Linux local commands
reuse the identity-safe subreaper/pidfd teardown, including detached TERM-resistant descendants, before returning
capacity. Uncancelled remote transport failure remains non-green and does not start a local replay.

The run puts its Docker wrapper first on `PATH`. It adds `--cgroup-parent=$REZICS_CHECK_SLICE` to
`docker run`, `docker create`, `docker container run` and `docker container create`.
It also adds `rezics.check.run=$REZICS_CHECK_RUN` labels. Other Docker commands pass through.
The wrapper finds the real Docker later on `PATH`, so a preceding test shim can call it without recursion.
The run and its containers therefore share accounting and the parent slice's resource limits.

Worker processes also put the worktree's `scripts/check-host` wrapper first on `PATH` when it exists. It places worker
containers in `rezics-check.slice` and labels them `rezics.worker.attempt=<task>/<attempt>`; settlement removes only
containers with that attempt label. A walk stack sets `REZICS_WALK_STACK_SLOT`, so the wrapper keeps those labels and
omits `--cgroup-parent`; those containers run on the host's ordinary slice. Remote runs do not receive worker identity
and retain their run label and cleanup.

A worker check reruns once under the same admission when every reported test failure is HTTP 503 `deadline_exceeded` or
`overloaded`, retrying only attributed failing files or the whole command when attribution is unavailable.

Stderr reports `remote-check: slot wait`, `Git snapshot staging`, `GitHub fetch`, `shared-store lock/fetch`, `checkout`,
`rsync`, `bun install` and `command`, each with seconds and host name. The `GitHub fetch` duration remains the total
host snapshot preparation time; its nested lock/fetch and checkout durations separate the shared-store critical section
from each run's checkout.
Set `REMOTE_CHECK_PRIORITY=landing` for a landing check to wait ahead of multi-slot and ordinary runs, while gates keep first priority.
`.temp/goal/task-priority` is the control plane's per-worktree priority file (`critical` or `normal`), read at every worker check; the per-run record makes any other use visible.
The `rsync` line also includes the bytes sent from rsync statistics, the uploaded file count and the transfer mode.
Both workspace upload and returned outputs use zstd only when both rsync endpoints advertise support, otherwise
rsync's default compression. Return capability detection shares the existing manifest probe; compression changes
only wire encoding, with the same declared paths, exact-byte manifests, checksums and output-tree validation.
Returned outputs add `rsync back`. An active transfer keeps its original options; same-run retries reuse completed
files through rsync's existing delta behavior and never repeat the command.
Slot wait measures admission after upload; Git snapshot staging is local publication; GitHub fetch is host snapshot
preparation; `shared-store lock/fetch` includes lock wait and fetch/ref verification; `checkout` measures the per-run
checkout after the store lock is released; the `rsync` line measures the file transfer. Overlay rsync after a successful
fetch is the expected path. Report its observed bytes, file count, mode and duration; do not assume a speedup. Remaining
check time includes `bun install` and the admitted command (typecheck owner). Keep pre-change and post-change upload
populations separate. Source integration does not establish remote deployment. The source has no periodic host reclaim
timer; admission reclaim stays one-shot per wait. The supermanager confirms the deployed `remote-check` hash, cp-sync
point and retirement state of any periodic reclaim stopgap.
Rsync exit code 24 is accepted for uploads and returned outputs, with the number of vanished files logged.

Uploads and returned-output copies have a 120-second no-progress limit by default, configured with
`REMOTE_CHECK_TRANSFER_TIMEOUT_MS`. The watchdog reads `--info=progress2` records from rsync stdout; only a valid record whose transferred
byte count exceeds the previous high-water mark restarts the limit. Repeated or decreasing counts, malformed records,
and stderr diagnostics do not count as progress. Stdout progress and stderr diagnostics are forwarded as they arrive;
only bounded line state is retained while the producer extracts rsync's sent-byte summary and vanished-file messages.
On expiry, remote-check stops and reaps the original local rsync child and reports the host, transfer step, limit and
last observed byte count, for example:

```text
remote-check: connection to check-small failed during workspace upload before a result; no-progress watchdog stopped and reaped the original local rsync child after 120000 ms without increasing transfer bytes (last observed byte count: 1048576)
```

An external rsync signal keeps its child exit status and is not described as a watchdog timeout. Caller cancellation
stops and reaps that same local child without converting the cancellation into a transport retry.
When cgroup counters are readable, the run also prints:

```text
remote-check: run used 12.000 CPU seconds over 3.000 s (4.00 cores), peak memory 1024 MiB on check-small
```

CPU seconds come from the run slice's `cpu.stat` `usage_usec`. Average cores divide CPU seconds by wall time
from install start through command completion. Peak memory comes from `memory.peak`.
These include the run's containers and installation, but exclude upload and admission wait.

Finally, after slot release, cleanup stops that run's scope, removes only its labelled containers with their associated
volumes, stops its slice and deletes its directory.
Signals also take this cleanup path. A failed cleanup connection leaves a warning.
Before taking a slot, the stale-run sweep also removes directories older than 60 minutes
whose corresponding scope is inactive and whose `.alive` file is absent or older than 10 minutes; a run without
that file keeps this directory rule for compatibility with older clients. It uses the same run-specific cleanup.
Never prune Docker or remove another active run's resources.

Both remote admission and the local stack lease append waits to `GOAL_CHECK_WAIT_FILE` when set.
They append positive elapsed-millisecond increments, each at most 60,000, while waiting and on exit from the wait.
The first timer fires after about 100 ms, then every minute; retry loops also flush elapsed time.
The silence monitor can account for queued time before the check starts. Recording is best effort.
Without the variable, neither records wait hints. Installation and execution time are not queue waits.

Local stack admission is separate: FIFO tickets and `flock` locks under `/tmp/rezics-stack-lease` span worktrees.
Its capacity is `max(1, min(floor(logical processors / 8), floor(total GiB / 7.5)))`.
`REZICS_STACK_SLOTS` overrides capacity; `REZICS_STACK_LEASE_DIR` overrides the directory, but `TMPDIR` does not.
Inherited `REZICS_STACK_SLOT` or `REZICS_STACK_LEASE=off` skips acquisition.
Waits have no timeout. Stderr reports held slots and tickets ahead every minute, then acquisition time.
Walk admission uses the shared `/tmp/rezics-walk-stacks` FIFO across worktrees and host identities. Its creator sets
the directory to sticky mode `01777`; privileged provisioning repairs existing root-created state. Persistent mutex,
sequence and slot lock files are mode `0666` and retain their inodes, with the sequence updated in place. Removable
tickets live in the mode `0777` `tickets` child so any admitted identity can clean up a dead ticket without replacing
the host-wide queue.
Worker memory admission uses a separate FIFO lease under `/tmp/rezics-check-memory`. The worker acquires it only
before local execution or after remote transport failure. A nested `stack-run` recognizes the worker's memory lease
and remains local for that admitted command; explicit `--local` is propagated to nested stack runs even when no
memory lease is needed.

### Dependency garbage maintenance operations

Decision: maintenance keeps an atomic schema-4 work record in the cache owner area, resumes namespace and tree scans
with validated entry names rather than directory cookies, and spends a fixed node budget per service run. Traversal
opens one no-follow directory stream at a time. Partial tree measurements remain invalid and cannot authorize
detachment; deletion resumes from the remaining tree. Status, sweep state and retirement markers are read with byte
limits and fixed-shape validation, and diagnostic strings are capped.

The supermanager deploys this repair after coordinating the maintainer's manual cleanup. These commands do not
remove garbage or touch check scopes. Run from the reviewed checkout; `a` and `b` below are the configured SSH
endpoints, and include `c` in the loop only when configured. The explicit stop replaces the old transient timer and
its captured three-second program; source changes alone cannot update that running program. The new reconciler
subsequently checks program digests automatically. Installing/restarting maintenance interrupts only its own cleanup.

```sh
mkdir -p .temp
bun -e 'import { dependencyPreparationProgram } from "./scripts/remote-check.ts"; await Bun.write(".temp/check-cache-maintenance.py", dependencyPreparationProgram)'
for host in a b; do
  scp .temp/check-cache-maintenance.py "$host:/srv/rezics-check/cache-maintenance.py.next"
  ssh "$host" 'sudo systemctl stop rezics-check-cache-registration.service rezics-check-cache-maintenance.timer rezics-check-cache-maintenance.service; sudo systemctl reset-failed rezics-check-cache-registration.service rezics-check-cache-maintenance.service; sudo mv /srv/rezics-check/cache-maintenance.py.next /srv/rezics-check/cache-maintenance.py && sudo systemd-run --unit=rezics-check-cache-registration --collect --no-block -p Restart=on-failure -p RestartSec=5s -p MemoryMax=256M -p CPUQuota=20% -p IOSchedulingClass=idle python3 /srv/rezics-check/cache-maintenance.py register /srv/rezics-check/dependency-artifacts'
done
```

For a deployed current program, restart only the owned service with
`ssh a 'sudo systemctl restart rezics-check-cache-maintenance.service'` (repeat for `b`, and `c` when configured).
Restart resets credit to zero and resumes tombstones and remaining garbage. Inspect each host exactly as follows:

```sh
ssh a 'sudo systemctl status rezics-check-cache-registration.service rezics-check-cache-maintenance.service --no-pager; sudo journalctl -u rezics-check-cache-registration.service -u rezics-check-cache-maintenance.service --since "10 minutes ago" --no-pager; python3 -' <<'PYTHON'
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

A missing/invalid status raises an error rather than displaying zero. Compare `deletedBytes`/`deletedNodes` and timestamps
across observations; journal errors or stale progress require operator attention even when the last alarm was clear.
Do not run a second recursive measurement from a check or clear status files to dismiss an alarm.

### Provisioning

Run from the checkout, with a root SSH account or equivalent privileges:

```sh
scripts/provision-check-host.sh root@check.example .secrets/server/check-small/operator-ed25519 10 800
```

The script detects Debian-family or Fedora/RHEL-family systems from `/etc/os-release`.
It installs missing Git, rsync, archive, download, certificate, locking, Bash and Python 3 tools with apt or dnf.
Goal checks use a C compiler and the C library and SQLite headers to build a SQLite extension. They also use
the `sqlite3` CLI and tmux for the resident transport fixture. The provisioner installs missing packages for
these tools and headers with apt or dnf.
Python 3 must provide `os.pidfd_open` and `signal.pidfd_send_signal` (3.9 or newer), and Linux must support pidfds
and `PR_SET_CHILD_SUBREAPER`. Provisioning validates those primitives before admitting the host.
It installs pinned Bun and Node versions under `/usr/local` when their versions differ.
It installs the pinned Playwright Chromium once per version in the shared browser directory.
Debian uses Playwright's `--with-deps`; Fedora installs Chromium without that apt-based dependency step.
Docker and any remaining browser system libraries must already be available.
It removes the two old shared Bun runtime transpiler caches and creates the check directories.
It writes `MemoryMax` and `CPUQuota` into `rezics-check.slice`, reloads systemd when needed and starts the slice.
Rerunning with the same settings avoids rewriting unchanged configuration.

For this machine as a loopback host, choose a name and use its key only over loopback:

```sh
mkdir -p .secrets/server/loopback
ssh-keygen -t ed25519 -f .secrets/server/loopback/operator-ed25519
sudo install -d -m 0700 /root/.ssh
{ printf 'from="127.0.0.1,::1" '; cat .secrets/server/loopback/operator-ed25519.pub; } |
  sudo tee -a /root/.ssh/authorized_keys >/dev/null
scripts/provision-check-host.sh root@127.0.0.1 .secrets/server/loopback/operator-ed25519 10 800
```

Ensure key-based loopback SSH already works, including host-key trust. Add `root@127.0.0.1` to the hosts file.
The resource numbers above are examples; choose limits that leave room for the machine's other work.
The script recognizes `127.0.0.1`, `::1` and `localhost` as loopback destinations.
It still provisions tools, caches, browsers and the slice. It leaves sshd configuration unchanged,
and does not validate or reload sshd on loopback. Existing root-login and authentication policy stays in force.

For other destinations, `/etc/ssh/sshd_config.d/90-rezics-checks.conf` sets `MaxStartups 100:30:300`
and `MaxSessions 64`. These allow parallel connection starts and multiplexed sessions.
An optional fifth argument supplies comma-separated IPv4/IPv6 CIDRs for `PerSourcePenaltyExemptList`.
Use the check callers' source networks. Without that argument, existing exemption lines in this drop-in survive.
Every supplied CIDR is validated before connecting. Other old drop-in contents are replaced.
The script runs `sshd -t` before reloading `ssh.service` on Debian or `sshd.service` on Fedora.
Validation failure restores the previous drop-in and does not reload sshd.

### Adding, resizing and removing a host

Start with a small slice and slot count. Allow at least two effective slots for ordinary runs and three for gates.
The controller machine reaches the check hosts directly, with no `ProxyCommand` in `~/.ssh/config`. Pick the route by
measurement: a direct route lost 20-40% of packets on 2026-11-06, while on 2026-11-07 the local proxy cut every
long session after a few minutes. Never chain routes inside one `ProxyCommand` (`proxy || direct`): when the first
route drops mid-session the second connects into the same stream and ssh fails with "Bad packet length 1397966893"
(`SSH-`). Control probes wait 90 s by default: ConnectTimeout covers TCP only, and a cold master on a loaded host has taken 57 s.
Install the `rezics-docker-prune.timer` system unit on every host. Every 15 minutes it runs
`docker container prune -f --filter until=1h`. Check code from older worktrees starts throwaway databases without
`--rm`, and on 2026-11-06 about 475 stopped containers on host b slowed `docker run` past its 120 s startup limit.
Provision it, add its entry and run representative kernel, auth, browser and gate checks.
Read the per-run CPU seconds, average cores and peak memory lines, including container usage.
Measure complete runs on a quiet slice and repeat with the intended mix of concurrent checks.

Choose concurrent runs so their measured core demand fits the slice's processors and their memory peaks fit its memory.
Admission already takes the smaller of slot capacity and `floor(memoryMaxGiB / memoryPerRunGiB)`. For similar one-slot
runs, start with the smaller of `floor(slice processors / measured cores per run)` and that memory packing, leaving
headroom for variation. Set `processorsPerSlot` to the measured processor demand per run (default two). Set
`memoryPerRunGiB` to the hard per-run cap (default 6). Set each caller's memory request to its measured class peak with
reasonable headroom; callers without a request use 2.5 GiB.
Include express capacity when setting `slots`; ordinary concurrency is one lower.
Use multiple slots for heavier runs and keep their requests within the non-gate cap.
Increasing `slots` beyond slice capacity adds no usable capacity.

Drain runs before reducing limits. Reprovision changed memory or CPU limits and update the matching JSON fields.
To remove a host, delete its entry once its runs have drained. Do not stop other workers' checks.

Compiler-input capture recognizes `bun run --cwd <workspace> typecheck` and fail-fast chains of those commands
under `sh -c` or `bash -c` when the workspace manifests declare the supported owning scripts. The installed compiler's
read-only config expansion supplies the program graph, including workspace dependencies, imports and owner-generator
assets. Only unconsumed documents, tracked operational `.temp` artifacts and preparation-control files are omitted;
imported fixtures, compiler configurations, SQL, source and installed dependency identities remain covered. Custom
commands, undeclared generators and unknown content mappers retain the conservative inventory.

The worker wrapper recognizes the fail-fast chain
`bun run --cwd services/kernel typecheck --emit-client && bun run --cwd packages/client typecheck`
under `sh -c` or `bash -c` with the installed owning scripts. It declares the existing `kernel-client-v1` output-tree
transport and compiler-input receipt together. Qualification permits that producer's declaration changes only after
the authenticated atomic tree receiver publishes the exact consumer-compiled declarations. Missing transport or
mismatched evidence requires typing-only proof; custom commands and changed source, configuration or dependencies
never gain a pass from this pipeline rule.

The official emitter adds `producerExitCode: 0` to its existing sealed tree header only after generation succeeds.
A later consumer failure does not revoke that producer result: the authenticated receiver may publish its exact
source-bound declarations while retaining the containing command's nonzero exit and all consumer failures. All
host/run/source, complete-manifest, member-hash and atomic-publication checks still apply. Legacy bundles without
this independent producer completion field retain their original rule: a failed containing command cannot qualify
them. Neither producer publication nor retained failed-wrapper artifacts establishes a successful Web check.

## Check cost

The [check cost report](../docs/research/check-cost.md) observed 141 check-hours in one 24-hour window, led by
kernel checks and root typechecks. These totals show exposure, not savings; overlapping ceilings must never be added.

Run experiments in this order: first reuse compilation and typecheck work within each landing dependency closure;
second publish an assembled dependency tree per host; then reduce outbound sync and plan documentation-only
typechecks before placement. Two-lane browser scheduling is a separate latency experiment: it can shorten the
critical path, not host-hours. Defer one long-lived Postgres per host until phase timings establish its return.

Count a change as a saving only after matched cold and warm comparisons at controlled concurrency, with equal
diagnostics and test results. Report check-hours and memory GiB-hours from the run ledger. Cache keys must include
compiler and runtime revisions, configuration, generated inputs, dependency state and schema identity; a base commit
alone is not a cache key. Keep shared entries immutable and give each run a private copy.

Fix proven infrastructure failures as reliability work; do not claim saved hours for those fixes. The run ledger is
required for measurement, and memory outside a run slice is not counted.

### Comment disagreements

- `RemoteCheck.gate` says a gate can use all but one host slot. `rankHost` and `acquire` cap its request at `C - 2`:
  one slot remains ordinary capacity and one is express. The oversized-gate log also says only one slot is left free.
- The remote module header promises a short run waits at most one short run per host.
  The code reserves express capacity, but has no FIFO ordering, duration enforcement or unconditional time bound.
  The 120,000 ms value is an estimate threshold.
- The remote module header describes gate progress without qualifications.
  The implemented reservation bounds draining after marker acquisition; it does not bound competing-marker waits,
  unreachable hosts, nonterminating holders or insufficient memory headroom.

## Controller-bound held-child lifecycle

`check-lifecycle.ts` adds one fixed operation to the existing producer. It consumes the existing
`ControllerProofBindingV1` reservation, registration, check fence, owner attempt and physical history. It allocates
no controller identity and has no separate authorization registry. Ordinary classification places this operation on
a/b; `--local`, environment markers and arbitrary Bun eval do not gain local execution. If the initiating source is
already inside a natively recognized admitted check-host run, the existing worker placement executes the child in
that scope. That case controls its own physical filesystem directly; it does not turn an initiating workstation's
file into a remote release.

The exported interface is:

```ts
lifecycleProbeArgv(request: LifecycleProbeCommandRequest): string[];
startLifecycleProbe(request: StartLifecycleProbeRequest): Promise<StartLifecycleProbeResult>;
readLifecycleProbe(request: ReadLifecycleProbeRequest): Promise<LifecycleProbeResult>;
releaseLifecycleProbe(request: ReleaseLifecycleProbeRequest): Promise<ReleaseLifecycleProbeResult>;
waitLifecycleProbe(request: WaitLifecycleProbeRequest): Promise<LifecycleProbeResult>;
```

First call `lifecycleProbeArgv` with `{cwd, checkId, taskId, attempt, sourceCommit, sourceTree, nonce, exitCode,
lifetimeMs}`. `nonce` is 32 random bytes encoded as 64 lowercase hex characters; the UUIDs, attempt and full source
commit/tree are the controller's existing identities. `exitCode` is exactly `0 | 7`; `lifetimeMs` is an integer from
100 through 120000. The helper reads the installed pinned Bun's version/revision, packageManager and the tracked
child's SHA-256, then returns exactly `['bun', 'scripts/check-lifecycle-child.ts', '--probe', base64urlSpec]`.
Reserve that exact original argv in the existing controller reservation before starting. The child source must be a
canonical tracked regular file in the captured clean commit/tree. The fixed spec is a closed version-1 object with
`checkId, taskId, attempt, sourceCommit, sourceTree, nonce, exitCode, lifetimeMs, runtime, childSha256`;
`runtime` has `packageManager, version, revision`. No caller-supplied program or gate path is accepted.

Request schemas:

| Operation | Request                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| start     | `{binding: ControllerProofBindingV1, observeMs?: number}`; default 5000, range 0..5000                      |
| read      | `{binding: ControllerProofBindingV1, physicalRunId: UUID}`                                                  |
| release   | `{binding: ControllerProofBindingV1, gate: LifecycleGate, action?: 'release' \| 'cancel'}`; default release |
| wait      | read request plus `timeoutMs?: number`; default 30000, range 0..60000                                       |

Start returns `{version:1, admission:ControllerProofStartV1, observation:LifecycleProbeResult}`. Runner-ready or
admission alone is not a running-child observation. Start may return an unavailable observation while ordinary
admission/preparation is pending; read the same physical identity again. An exact repeated start replays existing
custody. A lifecycle reservation admits at most one worker physical incarnation and one remote transport incarnation;
ordinary wait/watchdog and overload paths cannot relaunch it.

`LifecycleProbeResult` contains `version, status, binding, physicalRunId, custody, physicalTerminal`, with optional
`child, childExitCode, wrapperExitCode, record, physical, reason, failure`. `failure` is
`{kind:'child-infrastructure'|'wrapper'|'transport'|'custody', reason:string}`. Status is `running | released | terminal |
unavailable`; custody is `running | terminal | unknown`. Running requires a live authenticated response from the
actual child, not a saved ready file or the wrapper. `child` is a version-1 receipt with `state` (`running`, `released`,
`child-result`, `infrastructure-failure`), `evidence`, and optional `action, exitCode, reason`. Infrastructure never
carries the requested child exit. Read and wait preserve unavailable evidence and do not restart, cancel or settle a
lost run.

`LifecycleGate` is `{spec, physicalRunId, host, remoteRunId, child}`. `child` is the actual child's
`{pid,start,boot,group}`; `host` is its hostname, and `remoteRunId` is its enclosing remote run or null for execution
inside the caller's already admitted native host scope. `spec` binds logical UUID, task attempt, source and nonce.
Copy the entire gate from an observed running child's evidence into the release request. Release verifies the current
owner attempt and still-reserved original controller binding. Wrong generations, PID reuse, foreign source/runtime,
symlink receipts, reused physical gates and contradictory releases refuse. Same-action retries recover the original
immutable acknowledgement/result. A release acknowledgement always reports `custody:'unknown'`; it cannot release
native or controller capacity.

Child evidence includes `runtime:{packageManager,version,revision,execPath,executableSha256,pinnedExecutableSha256}`,
`source:{commit,tree,childSha256}`, `gate`, loopback `port`, `startedAt` and `expiresAt`. The actual child measures these
fields itself, checks its full runtime revision and binary hash against the installed pinned executable, checks its
source, and only then publishes running. Runtime/source mismatch exits 78 as infrastructure, cancellation exits 125,
and unreleased expiry exits 124. None is application success0 or failure7. There is no timer-based application release.

Gate transport uses the selected configured host and its immutable remote run from existing remote custody. The
existing bounded SSH transport invokes only that run's installed Bun and tracked child `--control` operation; the
child authenticates the complete gate over a bounded loopback RPC. No release path is uploaded from the caller.
The `.temp/goal/checks/lifecycle/<physicalRunId>/` directory on the execution host holds exclusive `claim`,
`ready.json`, `release.json` and `terminal.json` receipts. These are anti-reuse/evidence files, not authorization.
All ancestors and receipt files reject symlinks; receipts are exclusive, fsynced and at most 16 KiB. Ordinary declared
returns retrieve the three JSON receipts after both exit0 and exit7. Live observation never trusts a caller-local
copy. Each child permits four simultaneous connections and at most 1024 authenticated observations; an RPC is bounded
to two seconds, SSH control to five seconds. Wait uses bounded observations of this one identity, with no history scan.

A terminal application result requires the exact child receipt, its structured foreground-log line, the wrapper's
actual OS exit and (for a forwarded command) its matching native remote receipt. `physicalTerminal` separately requires
positive whole-tree local and any required remote custody, recorded through the existing physical history. Merely
reading child-result, missing PIDs, a transport failure, expiry or caller death cannot establish application completion
or free capacity. The local admitted-host case also observes the child's detached group, since the subreaper starts
that child in its own session. The existing identity-checked stop protocol owns bounded cleanup; read/wait only observe.

The CLI uses the same request schemas in a bounded, canonical absolute JSON file:

```sh
bun scripts/check-lifecycle.ts argv /absolute/worktree/.temp/lifecycle-command.json
bun scripts/check-lifecycle.ts start /absolute/worktree/.temp/lifecycle-start.json
bun scripts/check-lifecycle.ts read /absolute/worktree/.temp/lifecycle-read.json
bun scripts/check-lifecycle.ts release /absolute/worktree/.temp/lifecycle-release.json
bun scripts/check-lifecycle.ts wait /absolute/worktree/.temp/lifecycle-wait.json
```

Each prints its typed JSON result. Foreground wait additionally prints the logical UUID, physical UUID, exit status and
original log path, and exits the independently verified child0/7 only with terminal whole-tree proof; otherwise it exits75.
Read/release return75 for unavailable observations/acknowledgements. Start returns its typed admission even when the
child has not reached running; inspect both fields. Start exits0 for started/replayed admission, 1 for a positive
never-started refusal and 75 for unavailable custody. The CLI never creates or revokes controller reservations.

Lifecycle acceptance is `bun test scripts/check-lifecycle.test.ts scripts/worker-check.test.ts scripts/remote-check.test.ts
scripts/check-custody.test.ts scripts/check-placement.test.ts`. It includes real bounded held children, actual pin
measurement, hostile gate/refusal cases, lost callers/acknowledgements, descendant cleanup, fake-transport unit cases,
and ordinary real a/b producer admissions for both exact exits. Missing native admission or proof fails those real
admissions; it is not a skipped success. Minimal source delivery defers this acceptance, native validation and runtime
release to normal control-plane validation before consumer use. `scripts/` has no workspace manifest or supported
scripts TypeScript compiler route; the root `scripts/typecheck.ts` orchestrates application/package workspaces and
does not typecheck these producer scripts. No scripts compiler command is implied by source delivery.

## Documentation checks

Run `bun scripts/docs-check.ts` to check byte budgets, their ratchet baseline, research registration, owner-document rules, Markdown links and tracked temporary files. Run `bun scripts/docs-check.ts --changed <base>` to check changed Markdown and inbound links to deleted or renamed files. Run `bun scripts/docs-check.ts --update-baseline` after a shrink to lower existing baseline entries; this mode never raises them. Briefs can be checked at dispatch with `bun scripts/docs-check.ts --brief <file>`.

Temporary notes under `.temp/` are excluded from Markdown link parsing in both full and changed modes; newly tracked
temporary files still violate the tracked-file rule. Missing optional Markdown (`ENOENT` or `ENOTDIR`) has no parsed
links. Stat failures on live documents, including `EACCES` and `EIO`, retain the document path and original cause and
fail the check. A typing receipt does not replace these documentation checks.
