# Verification

Apply [maximum efficiency mode](delivery.md#maximum-efficiency-mode) before selecting any development check.
The procedures below describe how to diagnose an actual blocker or qualify a release. A merge alone triggers
neither. Record specified, implemented, exposed, tested and promoted status separately.
[Phase ownership](delivery.md#implementation-and-acceptance)

## Test value

Review coverage as part of changing a behavior, including when the initial diff touches only product code.
Start at the owner and the nearest relevant callers. Use the current contract to decide what matters.

**Before adding a case**, identify a concrete production defect that would pass the nearest existing checks
and fail the proposed one. If you cannot identify one, skip the addition. Extend the smallest reliable
existing case first. Add a separate case only when the missing outcome needs its own conditions or setup.
Add a page, language or viewport case only when it exposes a different failure.

Exercise shared behavior once at its owner. Test a caller only when it can fail even if the shared
component works correctly. For example, exercise spoiler activation, keyboard handling and the hover label in
the shared component. A credit list can still reveal the wrong entry after reordering. Cover that risk at
the list and assert which entry is readable. Leave [ordinary Storybook examples](storybook.md) at rest.

**Clean up as you work.** Apply the same reasoning to existing tests, assertions and Storybook `play`
steps you encounter. Make the cleanup in the same change without waiting for a separate request.

| Finding | Action |
| --- | --- |
| Another case catches the same failure under equivalent conditions | Keep the clearest reliable case at the owner. Merge any distinct assertions and remove the duplicate. |
| The contract retired the behavior | Delete the obsolete checks and any setup, helpers, fixtures or snapshots that lose their last use. |
| A check would pass with the behavior broken, exercises only its own mock, or repeats the implementation | Repair it against the observable result if it protects a unique requirement. Otherwise remove it. |
| A check breaks on harmless changes to CSS, source spelling, prose or fixture order | Assert the contractual outcome. Keep exact checks where the value itself matters, such as required notices. |
| A case covers a distinct failure path, boundary or user outcome | Preserve that coverage, even when the steps look similar. Trim only the redundant parts. |

Trace the production decision to the assertion. Would a missing retry fail it? Can an empty collection pass
every assertion? Check identities and counts where they matter. Tie writes to the actor and command. Include
a positive control for a denial. Use semantic UI queries and dependency rules for architecture. Protect
privacy, money, permissions, integrity, retry, accessibility and resource bounds.

A failure, slow run or similar wording alone never justifies deletion. If the requirement still holds,
fix the product defect or the unreliable check. Preserve uncertain coverage until its purpose is clear.
Keep unrelated tests intact and respect existing ownership and frozen acceptance files.

Compare parallel changes during integration. Share setup through a fixture with isolated mutable state.
Importing another test file can register its cases again. Check what the runner already prepares before
adding a browser, database or subprocess. Use the existing source review and handoff. This requires no
repository sweep, extra test run, report or merge gate.

[Change detectors](https://testing.googleblog.com/2015/01/testing-on-toilet-change-detector-tests.html) ·
[UI checks](https://playwright.dev/docs/best-practices) · [Duplication](https://martinfowler.com/articles/practical-test-pyramid.html)

## Literary fixtures

Use sourced public-domain works for ordinary Book catalogue, Storybook and Zone fixtures. Start with the shared
[classics dataset](../../fixtures/literature/README.md). Reuse its stable fixture identities and sources in
backend checks. Record the edition supporting the facts, preserve directed relationship types and spoiler
levels, and cite the source at each statement. Use independently identified generated fixtures for scale,
permission, recovery and malformed input.

Under Book → Works, name folders for the reader task or behavior. Start with the signed-in Complete Book
Overview and keep guest cases for distinct access outcomes. A new work warrants a separate example when it
exposes a different use, such as comparing translations, navigating a thousand chapters or matching serialized
manga to volumes. Keep work names and bylines in the example. Zone catalogues retain their own names.

## Capability evidence

Prove backend capabilities through the API before accepting their interfaces. Exercise changed permissions and invalid
external input through native Access and production contracts. Cover promised lifecycle, replay and dependency failures.
For scheduled acceptance, run each persona's user jobs on real-shaped released fixtures without a frontend or mocked
owner modules. Freeze missing cases when scheduling their evidence. See the [architecture](../architecture.md) and
[API acceptance gap inventory](../research/api-acceptance-gaps.md).

For each capability in `docs/goals/<goal>.capabilities.md`, record the user job, personas, released fixtures, native
acceptance command and every surface cell with frozen scenarios or an explicit reason it does not apply. Completion
and promotion require complete manifests and passing native bindings.

### Executable user journeys

Keep an executable native scenario for every routine capability beside the owning tests, even without a REZICS client.
Name the user intent in the test title. Use short comments above consequential steps for the actor, starting state,
operation and observable effect or refusal. Record the exact selector, fixture source and revision in the capability
inventory. Mark missing scenarios and use the [native journey map](native-journey-map.md) to locate runnable boundaries.

For Realm management, prove that membership alone grants no settings authority, delegation allows updates only to its
Realm, and revocation denies new edits and exact-key replay while preserving the committed edit.
[`creation-membership-persona-http.test.ts`](../../services/kernel/test/community/creation-membership-persona-http.test.ts)

Match the API path, personas, state and business success criteria in performance tests. Time execution separately from
setup and correctness assertions. Compare runs with validated fixture identities, equivalent starting states and
independent resources or serial restoration. Report planned arrivals, correctly completed operations, error classes,
p50/p95/p99 when supported, and promised durable effects or visibility deadlines. Verify the result or mutation behind
HTTP status. Require approval and preparation before sending load to any real account or production service.

Use real APIs, workers and migrated storage with deterministic adapters for external dependencies.
Cover browser behavior in the browser. Follow the [Storybook catalogue](storybook.md#catalogue-and-ownership)
for representative states. List new stories and API evidence in the brief and map exact outcomes in the
[page inventory](page-stories.md). Compare page data with the seeded product and native API for the same
visitor. [Page data checker](../../scripts/README.md#page-data-check) ·
[Web recordings](../../apps/web/README.md#storybook-and-page-recordings)

## Continuous development checks

For a blocking failure, reuse existing evidence and assign one owner to the failing operation on the affected
revision. If using the [dev verifier](../../tools/goal/README.md#development-verification), keep scheduled checks
serial with `policy.verifier.concurrency` set to `1`. Independent source landings continue during repair.

## Web release qualification

Maintain browser scripts, Storybook play tests, recorded fixtures and accessibility checks as development quality
checks. Run the affected checks when changing a page, shared interaction or browser integration. Retain applicable
passing evidence for release. Review the running product in the browser with representative seeded data and fix
visual and interaction defects before release closeout. Follow the [first-public sequence](../scope.md#release-sequence)
for its data preparation and review.

Full Web release acceptance excludes browser scripts and Storybook suites, including when the root release gate
selects Web. Select the production build and startup, relevant static and unit checks, and only the critical
integration paths through real HTTP and native APIs. Existing browser evidence and seeded visual review satisfy
the interface checks through their own phase. Use the development Web check for its full test suite.

Prepare generated inputs once for each matching set of source, configuration and toolchain inputs. Reuse backend
contract artifacts and Web message and route output across compatible checks. Build the release artifact before
starting the native services that will serve the seeded review. Start the review with that artifact and retain the
seeded store for subsequent Web fixes.

## Check selection and failures

### Choosing checks

- Use the smallest real boundary for each changed behavior. Compare with the last qualified release and trace changed
  source, public contracts, generated output, migrations, configuration and fixtures to their consumers using
  repository dependency and capability records. Cover both ends of changed APIs and events, relevant composed safety
  cases for shared runtime, authorization, data integrity and money, and wider coverage for unknown inputs.
- Run the full workspace check for workspace-wide changes, the full Kernel check for shared Kernel runtime contracts
  and the control-plane gate for executable changes there. Documentation-only changes require neither gate.
- Keep interface, scale and recovery work separate from required [release checks](release.md). Exercise those conditions
  on the candidate when behavior depends on them. Preserve actual safety and performance bounds and report failed
  setup as unavailable evidence.
- Start with source, retained results, logs and existing measurements. When missing evidence needs a host, confirm the
  runner, selector and fixture contract first. Use its recognized native command so it can stage the source closure.
- Verify backend behavior at its API or owning worker with the original authority and compatible data. Use browser runs
  for real login return, hydration and client interactions. Prefer existing checks and stop after the required
  observation. On focus or identity failures report the role, name or selector without dumping live DOM objects.

### Fast preflight for focused Kernel checks

Check prerequisites on the exact candidate before reserving a performance host. Run the Kernel migration guard
from the candidate root when changing migrations, especially before a generic prepared check with a shell command.
It opens no database and shares the validator used by Kernel check and recognized worker-check commands.

```sh
bun services/kernel/scripts/migration-versions.ts
```

For changes to route action or security declarations, use the no-database composition pattern in
[`community-bootstrap.test.ts`](../../services/kernel/test/composition/community-bootstrap.test.ts).
Use `createKernelActionCatalogue` to catch declaration conflicts without compiling HTTP; only a mounted request
and native fixtures prove response behavior or authorization.

On the same frozen candidate, pass multiple compatible test files to the owning command inside the admitted run,
for example `bun scripts/check.ts --tests-only test/community/publication.test.ts test/community/ban-protected-http.test.ts`
from `services/kernel`. The files share migration and SQL analysis setup, not mutable test databases. Group only
cases that fit the existing admission budget and do not wait to fill a group. Keep independent source work running.
An already-warm eligible host can reuse immutable SQL analysis for the exact schema and toolchain; a cold host may
be the better choice when the warm host is busy. Do not bypass admission or reuse analyses across incompatible inputs.

Separate pressure wait and installer time from in-command SQL analysis and test execution. A dependency cache hit
can still wait under host pressure. Below the admission trigger, preparation separately records pressure at or
above a release threshold (`host-pressure-wait-recovery-band`) and samples below both release thresholds while
completing the healthy dwell (`host-pressure-wait-healthy-dwell`). Sum the two to compare with historical
`host-pressure-wait-recovery-hold` receipts. Compare matching source and command classes before calling a
scheduling or cache change a speedup.

### Placing independent performance checks

Assign the next uncovered assertion before reserving a host. Batch cases that share an exact candidate and
compatible setup, and carry forward settled receipts for unchanged cases. Place independent batches at the
same time when host capacity allows. Keep each live check on its own frozen candidate, with documentation
and further implementation in the working checkout.

Use A for matched single-host capacity and C for focused Kernel, database and recovery batches. Use B for
compatible Web or browser batches. These are placement preferences based on the available check hosts.
When A has no scheduled capacity run, it can take an independent native batch. Check live host pressure,
recent time to command start and exact cache availability before placement. Pin the best eligible host with
`--allowed-hosts` when those observations favor it. A list of equally eligible hosts lets the runner rank
them by available slots and memory, without weighting recent preparation time.
For a pre-dispatch comparison, use the runner's placement probe across the configured hosts.
It refreshes the pressure recovery state without starting a check or transferring source.

```sh
bun -e 'import { answeringHosts, readHosts } from "./scripts/remote-check.ts"; console.log((await answeringHosts(readHosts(process.env.KERNEL_CHECK_REMOTE!))).map(({ name }) => name).join(","))'
```

The probe reports eligible hosts in placement order. The check still acquires its own slot.
For browser batches, also verify the pinned Playwright executable on the selected host.
Native private-browser fixtures can require the full Chromium executable even when the
headless shell serves ordinary browser checks.
When reusing a receipt, compare the candidate's affected executable inputs before scheduling
another cold preparation. Use the interval between placement and command start for independent
source or evidence work.

Follow the existing physical attempt through transport interruptions. The runner can rehome a staged check
before slot acquisition. After acquisition, if preparation stalls, compare its reported phase and elapsed
time with the transfer and preparation cost on an eligible alternative. Move a batch only after the
original is confirmed to have stopped before command start with verified cleanup. For a direct remote check,
reconcile the original host and run identity if signalling the caller leaves cleanup uncertain. A native
command that already reached useful assertions should finish on its host.

### Evidence and repair

Reuse a result if the relevant source and dependencies, check command, toolchain, generated inputs, fixtures,
schema, relevant configuration and environment still match. Preserve the original revision with the result and
record why it applies. If matching inputs cannot be established, run the affected check. In a compatible prepared
environment, keep unchanged services and data. Restore or isolate mutable case state. Restart only what the test
depends on. Cold startup, restore and growth need their own matching evidence.

For repeated data-heavy checks, retain the isolated database, search generation, media and command journal together.
Use a compatible checkpoint or copy when a retry mutates another check's inputs. Use the development watcher for
API repairs. Restart affected services on the pinned revision for final evidence. Time data preparation, startup
and the check separately. When publication is a fixture prerequisite, wait on its authoritative ready state before
starting the public request's serving deadline.

Retain completed verdicts as checks finish, even when another part fails or the host is lost. Capture the first
failing boundary with its elapsed time, check/run identity and the minimum state needed to replay it. Route product
assertions to the behavior owner, fixture failures to the fixture owner, and host or runner failures to their operational
owner. Mark dependent checks unreached and let independent checks finish. Reproduce the failure at its earliest
real boundary on the preserved inputs; compare with the preceding applicable pass when attribution is unclear.
After the fix, rerun the affected assertion and checks whose inputs changed. Repeat the whole journey only when
the change or the missing evidence requires it.

After the same setup or infrastructure failure recurs, stop resubmitting the affected check unchanged. Send its
first error, reached stage and needed repair to the infrastructure owner. The responsible owner chooses a narrower useful
check, deferral or an owner repair under [direct ownership](ownership.md#from-brief-to-delivery); independent source
work continues. A source repair does not silently include repairing its verification infrastructure.

Judge assertions against the behavior promised by the owner contract, independently of public exposure. Correct
an assertion that expects behavior outside that contract before spending another run on it.

Decision: typecheck repairs preserve existing test assertions and update fixtures, helper signatures and response shapes to current contracts; add behaviour tests only for concrete runtime defects.

Decision: budgeted compiler fixtures require a successful admission containing `stamp` before using its stamp; existing lifecycle assertions remain unchanged.

Decision: Web message readiness follows the generated `messages/_index.js` exports and each leaf's exported catalogue key; retry signatures include only missing and stale evidence.

Minimal worker-check mode requires changed-workspace typing and changed payment, payout, settlement, points or
balance tests. Other test, native, browser and growth commands are deferred before upload. These are check-result
rules, not prerequisites for [source integration](delivery.md#direct-source-integration). In the dev verifier, type
and money-path failures retain revert handling; boot failures dispatch urgent repair, and other test failures create
or update an owner repair without reverting.

Use at most one active broad seeded dev walk per Goal. Dispatch and retry refuse a second while one is ready,
running, held or landing. Put native and browser requirements in acceptance briefs.
Apply [maximum efficiency mode](delivery.md#maximum-efficiency-mode) to development work. A walk repairs what it needs to continue and routes independent failures to their owners.

Decision: remote run custody admission and updates use the reader's 64 KiB serialized JSON character limit; initial admission reserves 12 KiB for host and terminal transitions. Generated typing commands retain their existing 3,000-character argv chunks and exact argument boundaries. Tests separately pin per-argument binding rejection, aggregate serialized-record rejection, and terminal retention of the canonical binding, including compressed argv, hosts file and returns.

Decision: per-physical remote checks publish native receipts and settlement details once as immutable evidence artifacts keyed by logical check, physical generation, host/run and SHA-256; bounded custody and result records retain byte-counted references and verify identity and content before accepting a verdict. Settlement references omit the native receipt and terminal cleanup remains separately recorded. Version-1 inline records remain readable.

Decision: placed Kernel boot checks may emit an opt-in schema-1 `runner`/`phases` receipt over the caller's nonce-bound fd 3 channel. Remote queue is host slot wait; preparation and execution use one host boot-monotonic clock, and settlement uses the caller's monotonic clock through verified cleanup. Goal binds the receipt to its execution ID and command hash and owns its outer queue. Only an observed `command-started` marker can report live execution; absent live authority keeps the existing deadline and is reported as unavailable.

Decision: the worker owns and completes the private-follow host fixture, Auth-persona served journey, and 64/512/4096
fixed-neighborhood growth measurement case in the feature worktree. Capability promotion still waits for the installed
controller-owned native/browser run after integration; the worker's minimal check covers changed-workspace typing
and selected outcome tests. Typed transport, FULL withhold, frozen command frame and list-frontier return remain
ordinary clean-workspace checks. Private follow native/browser/growth capability stays open until that installed
controller-owned driver and Auth-persona walk pass after integration.

Decision: Web's focused runner (`apps/web/scripts/focused.ts`) canonicalizes explicit test-file selectors to the child
`apps/web` working directory before isolated per-file execution. Repository-relative (`apps/web/tests/foo.test.ts`),
application-relative (`tests/foo.test.ts`) and absolute paths that resolve inside that directory all run the same
child file. Each child has a fresh runtime. Explicit unit files reuse the scheduler's classification and skip
the default Vite server. A private issuer journey such as `shell-navigation.test.ts` owns its server. Files
that borrow Web, broad selections and unclassified selectors retain preparation. Mixed selections keep each
file's network and process-group isolation. Option operands stay unchanged. A zero-match log is not execution
evidence. Pin current-reader recovery in the existing Subject community, CollectionList, Copies
session and Person Location tests; Auth metadata uses the existing protocol cases plus a consumed-body fallback.

Decision: the focused CLI treats Bun's consumed `--` as the command boundary and also accepts a retained delimiter.
`--private-network` and routed selection keep their existing bindings, and command arguments pass through unchanged
to selection normalization.

Decision: test dependency admission uses the consuming workspace's declared packages and the syntax parser owned by
root tooling, including type-only imports. Web fixtures import their DOM tools directly, preserve the full public
exports of mocked modules, and explicitly restore module replacements; `mock.restore()` alone does not retire those
replacements. Locale transitions in mounted fixtures change the browser's locale-bearing URL as well as locale state.
Keep credential preparation and reached-work assertions on the real producers. Run retained multi-file selections
through the focused runner's fresh runtime for each file, in the original selection order.

Typecheck Kernel, Auth and Web one at a time inside each admitted slice to fit mapper memory. Run independent
checks in separately admitted slices and leaf packages within their assigned resources. Use the affected producer
and consumer ordering and money-path checks above.

Use [check selection](#choosing-checks) for wider coverage and run each selected check after the last relevant
edit. A discretionary check names at most twelve nearby files and a reachable failure that changes the next action.

For every operation, document one Cost entry with Operation, Touches, Bound and Growth check. Use one operation
subsection with the bullets `Touches:`, `Bound:` and `Growth check:`; its heading supplies Operation. Existing Cost
tables remain readable evidence; migrate them when touched rather than introducing a competing new format. Derive the bound before
implementation. Measure native examined rows, buffers, statements and other relevant work at three seeded scales.
Grow unrelated data and history independently while holding the selected neighbourhood fixed.

Include authorization, denied and empty paths, deep pages, projections and cleanup. Charge rereads, lookahead and
discarded work to the shared budget. A bounded returned array or request count does not prove bounded engine work.
The control plane follows the same rule.

Do not weaken a growth bound to fit a failure. Distinguish an algorithm defect, a fixture defect and a classifier
question; route each to its owner. A counted `limits` ceiling applies to every repetition at every scale and reports
the unit, scale, 1-based repetition, value and limit; counted `bounds` continue to compare medians.

Review interfaces in the running product. Compare phone and desktop, both themes, representative content and important
empty, loading and failure states. Compare shared components across surfaces. Fix the defect class. Automated tests
support this review; they do not establish visual quality.

Review screenshots after interface landings. During active interface work, publish reviewed evidence after each round
and at least every three hours through the configured channel. Check within an hour that a requested visible fix is
actually running.

Admit heavy checks through shared resource controls. Slice admission counts inactive file pages as headroom and may
reclaim them once through `memory.reclaim` before treating a host as full; a missing or unwritable reclaim file keeps
the previous probe and does not fail the run. After dependency-artifact eviction, a host below its configured free-disk
floor takes no new run; the slot-wait status reports that free space and the run is placed on another host. A check waiting for a slot is queued; let it run. Park workers until completion or meaningful output instead of
waking the model for “still running”. Worker admission and heavy-check admission are separate controls.
Remote-check stderr splits connection work, Git snapshot staging, GitHub fetch and rsync; overlay rsync after a
successful fetch is the expected upload. Remaining command-time cost is `bun install` and the admitted command.
Connection count is bounded by configured hosts, not by polls or concurrent runs: one ControlMaster socket per host
under `$XDG_RUNTIME_DIR/rezics-ssh` (relocated under `/tmp` when OpenSSH's unix_listener suffix would overflow). A
placement-probe timeout recovers only an affirmatively dead ControlMaster, at most once per host per minute, under the
same exclusive lease lock that acquisition holds shared; a delayed control check remains uncertainty. Five minutes of
probe-timeout skips report one environment event and do not retire a live master.
Slot and marker SSH admission drains stderr concurrently with stdout and retains a scrubbed 4 KiB byte tail.
Transport failures identify the host alias, allocated run, connection, local SSH PID, actual exit or signal and any
progress timeout separately. Configured addresses and identity paths are redacted. A zero-exit SSH EOF without the
required admission marker is an incomplete protocol response, not capacity-busy; the explicit busy status keeps
ordinary slot waiting. Before this boundary retained stderr, a missing marker could silently wait or report only a
generic transport failure. Retry diagnostics now survive the existing bounded backoff and failed-host preference,
which can continue on a healthy configured host. Neither these diagnostics nor termination of the local SSH child
establish a native command result or remote physical cleanup. EOF alone does not identify a network or shell cause;
that diagnosis requires the retained boundary evidence from the next already-required admitted check.

A stopped stale run can outlive its transient systemd scope. `systemctl stop` returns exit 5 for an unloaded unit;
that remote command exit must not be diagnosed as an SSH network failure. Existing exact-birth supervisor
terminality remains required: a started run with missing supervisor custody is retained, without deletion or a
cleanup claim. Unit absence is only a component observation. After that ownership check, owned-unit cleanup observes
`LoadState` and `ActiveState`: `not-found` plus `inactive` is already absent. Loaded owned units are stopped and
re-observed; query failures, unsuccessful stops with an active unit, or unknown states retain cleanup uncertainty
and their diagnostics. Only the `rezics-check-*.scope`/`.slice` namespace is eligible. Marker descriptor probes scope
their stderr redirection so a failed later command cannot become silent. These changes establish admission health,
not a native product result or cleanup proof for a different original invocation.

Throwaway Kernel/compiler PostgreSQL uses `--rm` plus exact owner and create-nonce labels. A timed-out removal is a
request, not observed absence: ordinary cleanup retries a bounded number of times and verifies the container and its
nonce-labelled volume are absent. A failed Docker listing or inspect stays an unsettled cleanup result with its actual
error; it never certifies absence. Native command status and diagnostics remain separate from cleanup failures, and
terminal result publication follows observed cleanup. `docker run`, `volume create` and `rm -f` use Auth's 120-second spawn timeout,
including host-lifetime Python cleanup; inspect/exec/ps/port probes use 5 seconds. Signal-path removal is detached so
a 200ms SIGKILL cannot abort it. Failed creates reconcile each nonce before retrying with a new one. Data stays on a
labelled volume, not a 1 GiB tmpfs. Compiler/Kernel create named volumes with the physical check-run label so host
lifetime cleanup can recover a volume after its container disappears. It reconciles containers and volumes independently
in three attempts; a successful fresh listing is the only absence proof, while Docker command failures retain stderr and
keep settlement unknown. Unsettled host cleanup records `.owned-resources-incomplete.json`, retains the root exit and
does not publish terminal `exit-status`. A later listing that proves removal still retains the earlier request error as
cleanup evidence. Isolated-stack databases attach with `container:<id>`, never `ns:/proc/...`, and publish
PostgreSQL through an independent TCP-to-Unix child rather than a same-process proxy, and wait for in-container
`pg_isready` plus a protocol reply before migrations. Empty-directory source and result manifests share the
`directory\0` digest.
Owned compiler databases are rechecked inside their exact container and at the host-facing endpoint before each mapper
workspace. The first post-failure readiness error includes the container identity, later mapper consumers stop when it
fails, and the compiler result remains primary.
Keep diagnostic reruns visible. Mixed suites with load signals may be rerun in isolation. A one-file run with an
anchored name filter already runs in isolation and keeps its initial verdict. Exclude cleanup failures. Preserve security TTLs, explicit deadlines and work budgets. A deadline multiplier cannot prove
deployment. Distinguish product and infrastructure failures. Verify baselines before counting passes.

Infrastructure failures, including check transport, rsync exit 24, SSH drops and killed Git processes, are retried
by the tools without consuming a worker attempt. Preserve their exact errors; do not classify them as flaky product
assertions or weaken a check. Follow the bounded escalation in [maintenance](maintenance.md). A fresh worktree's
check must pass without manual preparation of generated output, Vite pre-bundles or test-only Worker variables;
check runners own that preparation. Once a remote command starts, its recorded exit status remains the result.

When a required whole `tools/goal` suite fails under host load, rerun each failing file alone. A file that passes
alone is load evidence, as in the landing check; a reproducible assertion remains a defect. Report completion once
acceptance, root typecheck and the applicable individual reruns pass. This exception does not excuse transport,
setup or cleanup failures and does not authorize a discretionary whole-suite run.

Check-host dependency garbage is reclaimed by a continuous systemd service, independent of routed runs. Inspect
physical bytes, alarm, deletion progress and observation validity using the exact commands in
[dependency garbage maintenance operations](../../scripts/README.md#dependency-garbage-maintenance-operations).
Missing/stale measurements and cleanup errors remain unhealthy; command success does not prove cache health.
Deployment must replace the legacy captured timer/program on each configured host before claiming live recovery.

Check fixtures invoke the current erasure producer-list function and define each Search service method once. Fixture
repairs of this kind align trusted producers with the current contracts; they add no authorization rule and change no
account custody.

## Temporary files

Workers use `.temp/worker-tmp` in their task worktree; deleting the worktree deletes their scratch files. Each gate,
local check and test invocation gets a separate directory in its checkout's `.temp`. Remote checks use
`.temp/tmp` inside their disposable run. Child processes inherit `TMPDIR`, `TMP` and `TEMP`. Node's compile cache is
disabled in these environments, including tools such as Vite that enable it programmatically.
`tools/goal` fixture helpers register teardown after every test, including failed tests, and make read-only
directories writable before removing them. Fixture process teardown precedes directory deletion.
These use Bun's [temp environment](https://bun.sh/docs/runtime/environment-variables) and
[global test teardown](https://bun.sh/docs/test/lifecycle) interfaces.

Decision: keep the pinned runtime, confine markers, expire inactive `.hm` entries after one hour and other recognized
entries after 24 hours, and run maintenance with permission to inspect every process's `/proc` references.

The control plane's maintenance timer should invoke `bun scripts/tmp-janitor.ts` hourly once available; use
`--dry-run` to preview. The service needs permission to inspect `/proc`, including nondumpable user daemons; a
privileged service selects the owner's numeric UID with `--owner-uid=<uid>`. An unprivileged invocation cannot select
another UID. It examines only entries belonging to the selected UID with the patterns in
`scripts/tmp-janitor.ts`. It checks both modification and metadata age, including descendants. It preserves
unrecognized entries, top-level symlinks, foreign-owned descendants, and entries referenced by a live cwd, descriptor,
memory mapping or inherited temp/cache environment. Failure to inspect a live process refuses the
pass. Shared stack and memory lease directories are never janitor candidates. A stale globally shared compile cache
with active users remains protected; new check and worker processes do not refill it.

### Cost: temporary cleanup

- Touches: one `/tmp` directory listing, one process reference snapshot, and each eligible stale tree once.
- Bound: linear in process references plus recognized entries and their descendants; active processes reserve
  ancestor paths in a set, so each marker needs a constant-time lookup. Normal teardown removes run scratch and
  an hourly pass bounds inactive recognized host leftovers to their retention period plus one hour.
- Growth check: `scripts/tmp-janitor.test.ts` covers retention, ownership boundaries, live references, failed tests
  and read-only teardown. A full day of workstation load and timer integration remain integration checks.

## Check placement

`scripts/check-placement.ts` is the shared conservative classifier used by worker checks. Root and Web typecheck
scripts, pure compiler and formatter commands, and explicit small unit selections are local. A small unit selection
has at most 12 explicit test files; each file and its statically imported relative source is at most 256 KiB, within
64 files total, and has no browser, server, database or native-stack dependency. Discovery, globs, preloads, shell
commands, full Kernel checks, browser work, database/container work and commands the classifier cannot prove local
go to a performance-approved check host. Package-script, `--cwd` and ordinary `env` prefixes use the same classification.

The dev train's serial prelanding root typecheck is a bounded placement exception: the train runs it on its local
landing host, after selecting the changed workspace dependency closure. The landing host binds both
commit IDs and reports the batch duration and workspace count. It reuses the Reylo SQL analysis cache and
does not require a TypeScript build-info file.

Root typecheck outcomes distinguish compiler diagnostics from infrastructure. Database setup or cleanup failures,
host loss, timeout and compiler startup without file/line diagnostics produce an infrastructure result; a type failure
includes the compiler's complete file/line diagnostics.
Kernel check runs selected tests after owned TypeScript, Reylo, lint, format and module CREATE EXTENSION product
failures, then fails once with those diagnostics and the exact failed files; named `*.test.ts` arguments run,
including `scripts/check.test.ts`. Compiler startup without file/line diagnostics, future or duplicate migration
versions, schema dump mismatch and other infrastructure failures still return that stage and run cleanup.

Kernel typecheck and kernel check command phases are `database-image`, `migrations`, `sql-schema`, `compiler` and
`cleanup`, written to `REZICS_CHECK_PHASES`. Kernel typecheck nests `client-emit`, `typecheck`, `construct` and `openapi`
inside `compiler` so one receipt can split those commands. Slot wait and rsync remain transport-owned and must not be
folded into those durations. Compare like command/source classes using command phases plus admission `inactive_file` /
IO pressure; do not treat wrapper wall time as compiler work. Cache-aware admission counts reclaimable file cache as
headroom (`3afee00d49` / `b1841e43808feae3d6f1c1f8617bc8ffdde2512f`) on current dev; that commit is not an ancestor of
`main`, and a dev commit is not deployed behavior. A single host-a Kernel typecheck can inform command diagnosis but
cannot establish a representative per-run transfer distribution or a postdeployment result. It does not identify the
10–25 minute host-b symptom, and a failed compiler cannot establish a successful full typecheck. Ledger Kernel
typechecks on 2026-11-04 used revision
`7a651ea717c21e8c659dc7f447d371e556a973d4`, ledger host `remote`, compiler exit 2, command 269–591s and wrapper
330–1375s. A passing 2026-11-02 Kernel typecheck had command 223s and wrapper 1591s at slot wait 4.6s. File-cache
pressure remains a correlation until a like-class b-host receipt records nested compiler phases, live producer hash,
host, concurrency, slice memory/IO and compiler outcome. Available receipts do not establish the deployed
remote-check transport hash or whether the supermanager's reclaim stopgap remains active. The handoff needs those two
facts and a comparable b-host receipt with command/source identity, concurrency, readable slice anon/file/inactive_file
and IO pressure, nested phase durations and compiler outcome. The one-run Kernel compiler database uses a labelled
volume in the run slice, matching kernel check storage.

Auth SQL preparation and Auth type checking have separate command phases. The prepared cache covers Auth SQL and the shared
Kernel SQL source set imported by Auth, keyed by the migrated schema, compiler/mapper toolchain, SQL contents and
database configuration. A compatible Kernel snapshot seeds Auth's private cache; schema or source changes regenerate
the affected analysis. The database remains owned until Bun exits, and explicit owner Reylo configurations retain
their existing behavior.

For the host-a transfer question, use genuine required-check receipts from the deployed class, bound to the deployed
`remote-check` hash, cp-sync point and periodic check-reclaim stopgap state. Compare the same command class, host, source
and dirty-tree state, snapshot/base reuse and concurrency. Keep snapshot staging, shared-store lock/fetch, per-run
checkout, delta rsync (actual bytes, file count and mode), dependencies, slot wait, command and return transfer
separate. Report the observed sample and its selection limits; keep detailed run artifacts under `.temp`. The retained
comparison is recorded under Wall-time measurements. Source integration, fixtures and one-off timings are not deployed
throughput evidence. A native compiler error may still yield transport measurements, but it is not successful
full-check acceptance.

`worker-check`, `stack-run`, `check-run` and `remote-check` derive the performance pool from hosts explicitly marked
`"performance": true` in the private hosts file. Missing or false flags exclude a host, including a or b; there is no
name-based placement allowlist. Host names use letters, digits and hyphens, with a letter or digit first
and at most 64 characters. Local flags, off markers, learned memory weights, local leases, an absent host pool and
a transport error cannot replay heavy or unknown work outside a physical check run. A failed or unavailable remote run remains non-green. A command is already on a check
host only when its working directory is inside that run's directory, its cgroup names the matching run scope, and
the run has a valid supervisor marker; environment flags alone do not establish remote custody. This applies equally
to a, b and the loopback workstation c; ordinary workstation workers and managers are outside check runs. The marker
validates physical identity, while the configured performance flag authorizes admission.

For managed remote `worker-check`, the wrapper writes a per-physical custody binding for the exact logical check,
task/attempt owner, original argv and handed-off remote argv before it starts `remote-check`. `remote-check` persists
each allocated host/run identity before probing, upload, admission or command execution. It retains the native
command receipt, final settlement, returned results and cleanup evidence in separate fields. If the detached wrapper
worker disappears, recovery observes and settles only the exact stored host/run and the same original logical check;
an exact terminal result with verified settlement can finish that check once. A pending reservation remains pending.
Missing or mismatched binding, no reservation identity, ambiguous attempts or incomplete terminal evidence stay
unknown with custody retained. Do not reconstruct a host/run from log text, host names or timestamps, and do not
signal another run or launch a replacement check during recovery.

A completed remote wrapper exit 75 may receive physical cleanup without a compiler receipt only when the exact local
runner is terminal and one original host/run remains bound with no native or settlement receipt. The receiver invokes
cleanup-only reconciliation for that identity, records its positive cleanup independently, preserves exit 75 and the
unknown compiler result, and does not replay the source. A newer terminal check does not establish the older run's
custody; repeated receives reuse the older run's recorded cleanup.

Decision: Cancelled cleanup validates stored remote attempt IDs with the same 1–96 ASCII letter, digit and hyphen
contract as `reconcileRemoteRun`; local physical run IDs remain UUIDs, and cleanup still requires explicit cancellation
and matching ownership and custody.

Provision c with `performance: true`, 10 slots, `memoryMaxGiB: 20`, `cpuQuotaPercent: 3200` and
`processorsPerSlot: 1`. These admission limits apply in addition to its `rezics-check.slice` limit of 24 GiB and
4800% CPU; preserve at least 12 GiB of workstation memory for worker admission. Keep addresses and identity paths
in the private hosts file outside Git. A worker-local private file may be selected explicitly with
`KERNEL_CHECK_REMOTE`; updating the shared file is an integration operation when the main checkout is read-only.

`scripts/check-run.ts` is the trusted generic driver for caller-owned checks. Its `--hosts`, `--workspace`, `--cwd`,
`--source-revision` and private `--env-file` arguments are explicit, and the original command is passed after `--`
as separate argv tokens. The driver requires a full candidate commit match, freezes and hashes the candidate's Git
index and admitted tracked, modified, deleted and untracked source, then transports that snapshot through
`remote-check`. It does not borrow the trusted driver's checkout or candidate `node_modules`, caches or `.temp`.
Web and Auth generated inputs are prepared from the frozen candidate after the remote frozen install. Declared return
paths are cleared before transfer, bounded and checked on return, and restored only from the terminal physical run.
When source work continues during a check, give the check its own detached candidate worktree and keep that worktree
at the submitted revision through artifact settlement.
Native Web host preparation includes the [Kernel SQL analysis action](../../services/kernel/README.md#development-database).
Its compiler work belongs to preparation. Runtime migrations, schema compatibility checks, actor registration and
Auth, Kernel and Worker startup belong to the native fixture's existing setup budget.
The private environment overlay cannot replace host runtime, placement or task-custody authority; `NODE_OPTIONS`,
`NODE_PATH`, Bun runtime controls, dynamic loader injection, and unsupported host-absolute file settings fail closed.
Web routing omits every inherited `KERNEL_CHECK_` variable, including `KERNEL_CHECK_AFFECTED`. An explicit driver
`--env-file` may still supply `KERNEL_CHECK_AFFECTED`; direct kernel `--affected` selection is unchanged.
Each producer invocation is durably registered outside the candidate before remote admission. Its final binding covers
the exact commit, index and source fingerprint, original argv and cwd, hashes of the semantic and relocated
environment, trusted producer closure, selected host configuration, declared preparation and returns. Secret values
never appear in invocation status records, descriptors, FD 3 messages, stdout or stderr. Prepared mode keeps the
original and relocated values only in a separate owner-only execution file outside candidate source.

The native receipt is an intermediate event. A bounded version 1 FD 3 channel can send a `native-terminal` message,
then a distinct `final-settlement` message bound to the caller's UUID invocation and nonce. The final message reports
the native outcome, actual prepared file manifest, returned artifact digests, source verification, SSH child state,
remote cleanup, local frozen-worktree cleanup, and separate primary and cleanup failures. Only `cleanup.disposition`
`settled` certifies a fully verified lifecycle; missing evidence or any unknown cleanup remains non-green and keeps
consumer custody. The decoder rejects foreign, replayed, duplicate, partial, oversized and out-of-order messages.
The additive status-only `finalCustody` schema 1 keeps the authenticated final immutable while tracking its canonical
digest, delivery state, private-file cleanup state, exact invocation identity, aggregate custody, and bounded
observations. It retains up to 16 exact observations, then uses a fixed-size continuation with a rolling digest and
exact first/latest overflow entries. The continuation preserves the old observation chain without unbounded
invocation-record growth. An unknown original final can settle only from a later exact observation for the same
invocation, eleven-field binding, physical host/run, source and prepared inputs, returns and private-file references;
that accepted observation is appended or committed in the continuation and never replaces or re-emits the original
final. Rejected evidence cannot change snapshot custody or prior cleanup authority.

Aggregate custody is the authoritative producer-side result: it is `unknown` if any custody dimension is unknown;
otherwise it is `pending` while delivery or private files are pending, and `settled` only after delivery has a completed
outcome, private files are settled and reconciliation is settled. Pending/unknown FD 3 delivery remains non-green even
after successful physical cleanup. A returned FD 3 writer callback records `delivered`, not receiver persistence;
durable receiver admission is recorded separately as `received`. The invocation phase is never `settled` while aggregate
custody is pending or unknown.
This metadata is status-only: the prepared descriptor and normal `native-terminal`/`final-settlement` FD 3 schemas
remain unchanged. Consumer handling belongs at the ordinary result/status boundary; this producer work does not claim a
Web or control-plane bridge.

`registerCheckRunInvocation`, `getCheckRunStatus`, `cancelCheckRunInvocation`, and
`reconcileCheckRunInvocation` are the supported API. The `check-run-settlement.ts` CLI provides `status <id>`,
`cancel <id> [--signal 1|2|15]`, and `reconcile <id> [--hosts <absolute-hosts-json>]`, with an optional
`--state-dir <absolute-dir>` for every command. Use the durable invocation ID in a prepared descriptor for process-loss
status, cancellation, and reconciliation. Cancellation is durable before signal delivery and fences queued starts.
An fsynced queued-to-admission transition is the linearization point: cancellation that wins while queued prevents host
probing and later physical allocation. Reconciliation observes or cleans up only the stored host/run and local
transport-child identity; it never repeats the command or chooses another host/run. Local transport identity is
`live-same`, `gone-or-replaced` or `unknown`. Only boot replacement, PID absence/`ESRCH`, or a well-formed changed
process start identity proves the old child is gone; unreadable, malformed or unsupported identity evidence remains
unknown and never authorizes a signal. Signals revalidate identity and use bounded cancellation. A failed unlink retains
the exact private execution/intent file reference until absence or removal is verified. If source, producer, host,
process or transport identity is missing or stale, the state stays unknown and the frozen inputs remain available.
Preparation writes a private version 1 intent sidecar before creating the frozen worktree. A lost process can recover
before registration with `reconcile --descriptor <absolute-private-json>`; after descriptor exposure, the same route
reconciles only the registered invocation. The descriptor remains the private replay-resistant caller handle; the
sidecar contains paths and input names, not environment values. The producer pins the exact final durably before FD 3
emission and records delivery afterward, so a failed or interrupted write leaves a pending/unknown non-green record
that rejects any contradictory final. This producer protocol does not claim that a consumer's
`RemoteGateCustody` or verifier `NativeReceiptBridge` is installed.

Check-run snapshot inventories allow 50,000 paths. Invocation records remain bounded to 8 MiB; their JSON parser
allows arrays up to that inventory size and 400,000 values, rejects depth beyond 64 and duplicate object keys, and
validates every path before custody transitions.

For a separate prepare and execution process, `scripts/check-run.ts` exports
`prepareCheckRunInvocation(args, descriptorFile, dependencies?, processEnvironment?)` and
`runPreparedCheckRunInvocation(descriptorFile, dependencies?, signal?, processEnvironment?)`. CLI usage is
`bun scripts/check-run.ts prepare --descriptor <absolute-private-json> <existing check arguments>` followed by
`bun scripts/check-run.ts run-prepared --descriptor <same absolute path>`. The descriptor has schema 1, type
`check-run-preparation`, invocation ID, nonce, the complete eleven-field binding and durable cancellation file/id.
Its exact closed JSON shape is documented in [Scripts](../../scripts/README.md#out-of-process-prepared-handoff).
Preparation stores the original frozen snapshot and execution inputs once, then persists the descriptor path and digest
before exposing it. `run-prepared` requires a matching caller-established FD 3 invocation ID and nonce, checks the
current candidate, environment, priority, host configuration and trusted producer closure, and atomically claims the
same saved preparation at most once. Cancellation before claim or while queued fences later start. Reconciliation
without a physical identity cancels the start and removes that exact snapshot after verified cleanup; a recorded
physical run still needs the host file and retains unknown custody when evidence is unavailable. Status returns a
final record for replay; the descriptor cannot start a second physical run.

## External integrations

Prove deploys, provider configuration and integrations such as Cloudflare or Stripe through the real tool's validation
with the real configuration and account. For example, use `wrangler deploy --dry-run` against the actual deployment
configuration; a mock or weaker substitute cannot prove it. Include a first real deployment in task acceptance where
safe. Verify tooling fixes against the actual operating condition before reporting them fixed.

## Review

Inspect the changed diff against the owner contract, capability manifest and evidence. Ordinary delivery uses its
required gates; it does not gain repeated model review rounds. For implementation in declared risk areas, use one
independent review with the configured reviewer profile. Consolidate duplicate findings and investigate the defect
class across the change. A blocking finding needs a failing outcome test on the reviewed head or a concrete,
reproducible contract violation; record other observations for follow-up. Distinguish setup failures from reached
outcome assertions before charging a repair round. The controller's [retry and consultation
procedure](../../tools/goal/README.md#integration-promotion-culprit-isolation-and-attempt-fencing) owns escalation.

Review interface evidence in addition to automated checks. Record the reviewed revision, scenarios, screenshots,
findings and remaining limits. Integration is not promotion: confirm recorded checks cover the promoted commit
before declaring the Goal complete.

# Verification toolchain

Use the exact `bun@1.5.0` npm distribution pinned in the root
`packageManager`, development dependencies and lockfile. Its Linux x64 binary reports
`1.5.0+9749a871a` with `bun --revision` (full revision
`9749a871ac9f4fec0bc51eea60116890314e5e37`).
Bun 1.5 supplies the built-in linter and type checker. Use `bun run typecheck` from the root for
workspace checks. For direct Bun commands use `node_modules/.bin/bun` from the root. An older global
Bun can dispatch a package's `check` script even when passed `--no-script`.

`bun install --frozen-lockfile` installs this runtime into `node_modules/.bin`.
The remote runner puts that directory first on `PATH` after installation. The root gate and root typecheck
invoke the installed executable by path, because `Bun.spawn("bun")` selects its caller
even when `PATH` points to a newer Bun;
an older host Bun can bootstrap the install without selecting the runtime used for checks.
The check-host provisioner pins the same distribution and checks its full build revision.
Provision hosts with `scripts/provision-check-host.sh` as described in
[the check-host operations guide](../../scripts/README.md). No shared host runtime needs
to be changed while evaluating a candidate checkout.
Remote placement reads that pin from the candidate workspace `package.json` and the matching
installed `node_modules/bun` from that workspace, or from the original candidate when
`check-run` has frozen a snapshot without dependencies. The trusted driver's checkout is not
the pin or artifact source. Missing or mismatched candidate artifacts fail before a host slot
is acquired.

Run `bun scripts/gate.ts` for the [root release gate](release.md#qualifying-and-publishing) and `bun run typecheck` for
the root typecheck. The [dev verifier](#continuous-development-checks) selects checks after source integration. The
root gate also runs `scripts/toolchain.test.ts` and `scripts/toolchain-workspaces.test.ts`, which check formatter
compatibility, all six configured lint rules and their options, TypeScript diagnostics,
every workspace's checker selection and the declaration compiler.
Declaration generation continues to use tsc.

## Switch decisions

### Formatting

Use the repository's oxfmt pin for `bun run format`, `bun run format:check` and workspace gates.
On a temporary copy of the base tree, oxfmt 0.74.0 formatted all 3,170 eligible files in the completed comparison. Then
`bun fmt --check` used the same `.oxfmtrc.json` and reported exactly two differences:

| File                                         | Difference from oxfmt output                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `docs/research/throughput-audit-high.md:546` | Bun escapes the leading `=` before a code span as `\=`.                                   |
| `specs/imported-field-driver.ts:139`         | Bun puts `coverReference(key: string): Promise<{` on one line; oxfmt wraps the parameter. |

The Markdown difference remains with the current pin and has a fixed regression
fixture. Representative TS, TSX, JSON, CSS and Markdown fixtures match.

### Type checks

Workspaces without SQL content mappers use `bun check --no-script -p` with their
declared project. `--no-script` selects the checker when the workspace defines a
`check` script. Keep generation before checking the Auth website. Both checkers
reported zero errors in the historical paired run below.
The regression fixture also compares diagnostic locations, error codes and messages
for incompatible imported types, exact optional properties and indexed access, and
checks that the corrected source passes both tools.

| Workspace                | tsc seconds | Bun seconds | Diagnostics            |
| ------------------------ | ----------: | ----------: | ---------------------- |
| `apps/auth`              |       2.429 |       6.346 | Identical: zero errors |
| `apps/web`               |      13.259 |       6.975 | Identical: zero errors |
| `packages/auth-contract` |       0.374 |       0.263 | Identical: zero errors |
| `packages/client`        |      19.357 |       4.879 | Identical: zero errors |
| `packages/composition`   |       0.966 |       0.684 | Identical: zero errors |
| `packages/conversion`    |       3.784 |       8.238 | Identical: zero errors |
| `packages/definitions`   |       3.307 |       1.725 | Identical: zero errors |
| `packages/document`      |       0.611 |       0.350 | Identical: zero errors |
| `packages/filter`        |       0.458 |       0.467 | Identical: zero errors |
| `packages/ui`            |       5.786 |       2.663 | Identical: zero errors |
| `services/importer`      |       3.240 |       1.539 | Identical: zero errors |

For repeated local checks in a workspace without a mapper, append `--incremental --timing` to its
typecheck script, for example `bun run --cwd packages/client typecheck --incremental --timing`.
This preserves project selection and any generation steps. Keep the ignored `*.bun-check.tsbuildinfo`
local to this checkout. Append `--force` to rebuild it. Keep root and release checks full because
incremental diagnostics can differ for recursive types.

Kernel, Auth and both Web projects use the repository Bun checker with `--runExternalCode` for Reylo.
The shared arguments in [bun-check.ts](../../scripts/bun-check.ts) preserve all file diagnostics for the gate
and request `--timing` for mapped programs. Use the workspace typecheck entrypoint to see load time,
check time and slow files on the check host.
[Bun disables incremental checking](https://bun.com/docs/runtime/check) for content mappers. SQL analysis
has its own schema and query cache. Use Bun for the root fallback and Goal tooling too. Keep tsc for
declaration emit, configuration inspection and the diagnostic comparison fixture.

### Lint

On a task branch, `bun run lint:changed` runs the UI control review and limits Bun lint to changes
against local `dev`. Use `bun run lint:promises` for optional type-aware checks of floating and misused
promises in that diff. For just the staged files, use
`node_modules/.bin/bun lint --no-script --config .oxlintrc.json --staged`.
Keep `bun run lint` as the full review.

Use `bun lint --no-script --config .oxlintrc.json` in the root lint script and the
kernel/auth check runners. Keep the pinned oxlint package as the differential reference.
`bun lint --doctor` reports six native rules and zero JavaScript fallback rules. Against
the whole tree, Bun and oxlint reported exactly the same 80 JSON diagnostic objects,
including rule, severity, source position and message, after sorting. These existing errors were
not hidden or fixed as part of a toolchain switch. The regression fixtures require
each configured rule to reject a witness, compare diagnostic spans and severity, and
check the configured null comparison, unused argument, rest sibling and underscore
exceptions. No permissive unsupported-rule flag is used.

## Native growth evidence

Performance measurement establishes bounded work, not machine speed. Keep one folded capture for the operation and all
tracked nested native work. Apply the existing [shared, notice and entry ceilings](../../services/kernel/performance-contract.md#native-growth-capture-memory),
and await read-only post-drain verification before another preparation. Retain growing `progress_session` scan guards
and exact doomed/retained assertions. State administrative work outside the capture.

A failed raw or folded capture preserves the initiating thrown value. Call `growthFailureEvidence(thrown)` from
`services/kernel/test/support/growth.ts` to retrieve its explicit incomplete diagnostic; this also works when the thrown
value is not an `Error`. The record retains observed foreground/background statements, plan occurrence ownership,
available costs, SQLSTATEs, database/backend attribution, write targets, transaction tokens, and bounded primary and
secondary causes. Object throws are weakly keyed; because primitive values cannot own metadata, the helper retains the
most recently recorded primitive failure. `checkGrowth` adds check name, source revision when available, failure phase,
scale and repetition.
Cause summaries use one bounded-safe descriptor throughout capture accounting and profile export. If a thrown error has
hostile `name`, `message` or SQLSTATE accessors, its exact value remains primary and the unavailable fields are listed
under `omittedDescriptionFields`.

When `GROWTH_PROFILE` is configured, `checkGrowth` appends the diagnostic as a separate JSONL record. `GROWTH_PROFILE_REQUIRED=1`
continues to require normal profile export. If diagnostic export itself fails while preserving a native failure, the
export error is retained as a secondary cause and the original native failure remains thrown. The profile serializer
applies its byte, depth and value limits before writing a whole line. `readGrowthProfiles` exposes diagnostic records
in its `diagnostics` result field; these records have no measurement identity or three-scale repetitions and do not
enter calibration series. `GrowthProfileExportError` remains distinct for export-only failures.

The evidence names its derivation: SQL text and SQLSTATE come from the instrumented pg wire occurrence; backend and
database names come from that connection and native notice; each plan owner is the statement occurrence active when
the notice arrived; raw mode retains the native document and folded mode retains native occurrence cost summaries.
Relation write targets come from native `ModifyTable` plan nodes, transaction state from `ReadyForQuery` tokens, and
pending failures from draining every registered task before attribution is restored. Missing plans and folded cost
omissions are marked from the observations that were actually retained. Forced plans, tolerance changes, larger capture
caps and fixture-only passes do not close a failure. Root SQL admission requires actual supported Reylo types through
affected Web/root checks; fast copy-on-write preparation does not establish SQL closure.

Existing cache and Git preparation retain their owner-defined locks, identity and cleanup. Deployment, process
reconciliation, mechanical retries and check execution remain with their controller or host owner.
