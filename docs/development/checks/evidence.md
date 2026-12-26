# Diagnose a check failure

[Verification](../verification.md)

Separate preparation, command execution and cleanup. First identify which stage failed and what the command actually reached.

## Fast preflight for focused Kernel checks

Kernel check, typecheck and client generation validate migration versions and headers before reserving
a host. For a generic prepared shell command that bypasses those entry points, run the same guard on
the exact candidate first. It opens no database.

```sh
bun services/kernel/scripts/migration-versions.ts
```

For changes to route action or security declarations, use the no-database composition pattern in
[`community-bootstrap.test.ts`](../../../services/kernel/test/composition/community-bootstrap.test.ts).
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

## Placing independent performance checks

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

## Evidence and repair

Look up the owner's journal, run receipts and the primary checkout's `.temp/verification/README.md`.
Reconcile live attempts first. Record each observation once outside disposable worktrees. Include revision
or draft, case, inputs, action, outcome, evidence and limits, even for a failure or partial result.
Link the record from the index.

Reuse the original result and note why it applies when relevant source, dependencies, command, toolchain,
generated inputs, fixtures, schema, configuration and environment match. A new commit or handoff alone
never calls for a repeat. For missing or changed inputs, revisit only the affected observation under
[check selection](../verification.md#check-selection-and-failures). In a compatible prepared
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
check, deferral or an owner repair under [direct ownership](../ownership.md#from-brief-to-delivery); independent source
work continues. A source repair does not silently include repairing its verification infrastructure.

Judge assertions against the behavior promised by the owner contract, independently of public exposure. Correct
an assertion that expects behavior outside that contract before spending another run on it.

Decision: typecheck repairs preserve existing test assertions and update fixtures, helper signatures and response shapes to current contracts; add behaviour tests only for concrete runtime defects.

Decision: budgeted compiler fixtures require a successful admission containing `stamp` before using its stamp; existing lifecycle assertions remain unchanged.

Decision: Web message readiness follows the generated `messages/_index.js` exports and each leaf's exported catalogue key; retry signatures include only missing and stale evidence.

Minimal worker-check mode requires changed-workspace typing and changed payment, payout, settlement, points or
balance tests. Other test, native, browser and growth commands are deferred before upload. These are check-result
rules, not prerequisites for [source integration](../delivery.md#direct-source-integration). Put native and browser requirements in
acceptance briefs. Coordinate broad seeded walks so owners can reuse a current observation.
Apply [maximum efficiency mode](../delivery.md#maximum-efficiency-mode) to development work. A walk repairs what it needs to continue and routes independent failures to their owners.

## Remote evidence

The remote check runner limits custody records to 64 KiB of serialized JSON. Leave 12 KiB
available for host and terminal transitions on admission. Keep generated typing commands in
3,000-character argument chunks and preserve argument boundaries. Check the individual binding,
the serialized record and the final binding, including compressed arguments, host selection and returns.

Each physical run records its native receipt and settlement details once. Evidence references include
the logical check, generation, host, run, byte count and SHA-256. Validate identity and content before
accepting a verdict. Terminal cleanup remains separate. Version 1 inline records remain readable.

A placed Kernel boot check can send a schema-1 receipt with `runner` and `phases` over the
caller’s nonce-bound file descriptor 3. Queue time covers host slot wait. Preparation and execution
use the host’s boot clock. The caller’s monotonic clock measures settlement through verified cleanup.
Only a `command-started` marker establishes live execution. A missing marker leaves the deadline
unchanged and the execution state unknown.
