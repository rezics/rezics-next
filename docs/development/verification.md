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
owner modules. Freeze missing cases when scheduling their evidence. See the [architecture](../architecture/scale.md) and
[area outcomes](../areas/README.md).

For each capability in `docs/areas/<area>.capabilities.md`, record the user job, personas, released fixtures, native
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
[page inventory](../../apps/web/.storybook/coverage/README.md). Compare page data with the seeded product and native API for the same
visitor. [Page data checker](../../scripts/docs/page-data.md) ·
[Web recordings](../../apps/web/README.md#storybook-and-page-recordings)

## Continuous development checks

For a blocking failure, reuse existing evidence and assign one owner to the failing operation on the affected
revision. Independent source landings continue during repair.

## Web release qualification

Maintain browser scripts, Storybook play tests, recorded fixtures and accessibility checks as development quality
checks. Keep applicable evidence for release. During development, use a focused check only to
diagnose or confirm an actual blocker. Review the running product in the browser with representative seeded data and fix
visual and interaction defects before release closeout. Follow the [first-public sequence](../products/scope.md#release-sequence)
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
- Run the full workspace check for workspace-wide changes, the full Kernel check for shared Kernel runtime contracts.
  Documentation-only changes require neither gate.
- Keep interface, scale and recovery work separate from required [release checks](../operations/release.md). Exercise those conditions
  on the candidate when behavior depends on them. Preserve actual safety and performance bounds and report failed
  setup as unavailable evidence.
- Start with source, retained results, logs and existing measurements. When missing evidence needs a host, confirm the
  runner, selector and fixture contract first. Use its recognized native command so it can stage the source closure.
- Verify backend behavior at its API or owning worker with the original authority and compatible data. Use browser runs
  for real login return, hydration and client interactions. Prefer existing checks and stop after the required
  observation. On focus or identity failures report the role, name or selector without dumping live DOM objects.

When a check is necessary, use the guide that answers the open question.

- [Which focused check can reproduce this failure?](checks/focused.md)
- [Did preparation, execution or cleanup fail?](checks/evidence.md)
- [How much work did the native operation perform?](checks/native-growth.md)
- [Which compiler, formatter and linter ran?](checks/toolchain.md)
- [Which temporary files are safe to remove?](checks/cleanup.md)

## Check placement

Use the [command and host guide](../../scripts/docs/checks.md#which-commands-can-run-here)
to determine where a check runs. The [placement classifier](../../scripts/check-placement.ts)
handles script aliases, working directories and environment prefixes. Unknown or heavy work
needs a performance host. A failed connection cannot authorize a local retry.

For a timeout, distinguish waiting for a slot, copying sources, running the command and
returning results. Use the [phase ledger](../../scripts/docs/measurements.md#read-one-remote-attempt)
and [compiler diagnostics](../../scripts/docs/checks.md#diagnose-a-compiler-failure). A syntax
error can explain a command failure even if the transport also failed. Preserve both results.

- [Recover an interrupted worker](../../scripts/docs/workers.md#resolve-an-interrupted-run)
  using the stored host and run identity.
- [Reconcile a lost check producer](../../scripts/docs/handoff.md#reconcile-a-lost-producer)
  from the saved invocation. A native exit code alone cannot prove delivery and cleanup.
- [Interpret documentation and source checks](../../scripts/docs/source-checks.md) at the
  files and owner sections they identify.

## External integrations

Prove deploys, provider configuration and integrations such as Cloudflare or Stripe through the real tool's validation
with the real configuration and account. For example, use `cf deploy dist --dry-run` with the built files
and actual static Worker configuration. Include a first real deployment in task acceptance where
safe. Verify tooling fixes against the actual operating condition before reporting them fixed.

## Review

Inspect the changed diff against the owner contract, capability manifest and evidence. Ordinary delivery uses its
required gates; it does not gain repeated model review rounds. For implementation in declared risk areas, use one
independent review with the configured reviewer profile. Consolidate duplicate findings and investigate the defect
class across the change. A blocking finding needs a failing outcome test on the reviewed head or a concrete,
reproducible contract violation; record other observations for follow-up. Distinguish setup failures from reached
outcome assertions before charging a repair round. Escalate unresolved trade-offs through the [manager](delivery.md#worker-questions).

Review interface evidence in addition to automated checks. Record the reviewed revision, scenarios, screenshots,
findings and remaining limits. Integration is not promotion: confirm recorded checks cover the promoted commit
before declaring a release verified.
