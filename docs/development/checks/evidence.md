# Diagnose a check failure

[Verification](../verification.md)

Identify the failed stage and what the command reached.

## Fast preflight for focused Kernel checks

Kernel check, typecheck and client generation validate migrations before placement.
For generic prepared commands run the offline preflight.

```sh
bun services/kernel/scripts/migration-versions.ts
```

Record each store's SQL input digest with the installation revision. Shared SQL affects Main and Platform.
After a publication notice, compare the affected inputs before reusing data. A matching version can hide
an edited baseline. Digests alone cannot verify a running schema.

For route action or security changes follow
[`community-bootstrap.test.ts`](../../../services/kernel/test/composition/community-bootstrap.test.ts).
`createKernelActionCatalogue` catches declaration conflicts offline. Responses and authorization need a
mounted request and native fixtures.

Group compatible cases on one frozen candidate within the admission budget. From `services/kernel`,
`bun scripts/check.ts --tests-only test/community/publication.test.ts test/community/ban-protected-http.test.ts`
shares migrations and SQL analysis with separate test databases. Keep independent work running.
Never delay work to fill a group or bypass admission. Reuse immutable SQL analysis only for the exact
schema and toolchain. A cold host can win when a warm host is busy.

Separate pressure wait and installer time from in-command SQL analysis and test execution. A dependency cache hit
can still wait under host pressure. Below the admission trigger, preparation separately records pressure at or
above a release threshold (`host-pressure-wait-recovery-band`) and samples below both release thresholds while
completing the healthy dwell (`host-pressure-wait-healthy-dwell`). Sum the two to compare with historical
`host-pressure-wait-recovery-hold` receipts. Compare matching source and command classes before calling a
scheduling or cache change a speedup.

## Placing independent performance checks

Assign an uncovered assertion before reserving a host. Batch compatible cases on a frozen candidate,
reuse settled results for unchanged inputs and place independent batches concurrently when capacity
permits. Keep edits and documentation in the working checkout.

Prefer A for matched capacity, C for Kernel, database and recovery, B for Web or browser.
A can take native work when no capacity run is scheduled. Compare pressure, time to command start
and exact cache availability. Use `--allowed-hosts` to pin a clear winner. Among eligible hosts
placement ranks slots and memory without weighting recent preparation time.
Probe eligibility and refresh pressure recovery without transferring source or starting work.

```sh
bun -e 'import { answeringHosts, readHosts } from "./scripts/remote-check.ts"; console.log((await answeringHosts(readHosts(process.env.KERNEL_CHECK_REMOTE!))).map(({ name }) => name).join(","))'
```

The probe lists eligible hosts in placement order. Checks still acquire a slot. Verify the pinned
Playwright executable for browser work. Private fixtures can need full Chromium even when ordinary
checks use the headless shell. Compare executable inputs before another cold preparation. Continue
independent source and evidence work while waiting for command start.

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
