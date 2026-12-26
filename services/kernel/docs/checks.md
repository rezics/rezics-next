# Choose and interpret Kernel checks

Use [verification](../../../docs/development/verification.md) to select evidence and the
[compiler placement contract](../../../docs/development/compiler-check-placement.md) for execution. Keep a
file selection distinct from full workspace evidence.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Select files

Run `bun run check <path>...` to check named files and run any named test files; paths are relative to this workspace.

- `bun run check` checks the entire workspace.
- `bun run check test/http/body-limit.test.ts` checks the selected file and runs it.
- `bun run check --full-quality test/http/body-limit.test.ts` applies global compiler, lint
  and formatting checks with only the selected native test file.
- `bun run check --tests-only test/http/body-limit.test.ts` prepares native dependencies and
  runs the selected test without verifying the compiler, lint or formatting.

Pass test-runner arguments after `--`. The [planner](../scripts/check.ts) requires explicit
test files for `--full-quality` and `--tests-only`. A direct `bun test` can share one database
across files and bypass the lane isolation described here.

### Affected mode

Affected mode, `bun run check --affected <rev>` or `KERNEL_CHECK_AFFECTED=<rev>` (the flag wins), considers test files
that import a path changed since `<rev>` (committed, staged, unstaged or untracked). It selects at most
`KERNEL_CHECK_AFFECTED_MAX` files, which defaults to 60 and must be a positive integer. When the reachable set is larger,
tests rank by shortest import distance from a changed file (a direct importer has distance 1), then by shorter recorded
wall time in `latest.json`, then by path. Tests reached only through an opaque computed-import walk rank after every
test with a distance. A change the selector cannot place, including a whole-suite name, forced prefix, unknown path or
stale reach entry, selects no test file, prints `Affected mode: unverified, 0 of <total> test files selected (<reason>)`
and exits 0. This leaves the selection unverified. Named files ignore affected mode.

Selection is linear in the import graph. The README at `e26bb4fbe7fde` records the sizing
estimate behind the default cap. At about 20 landings per hour and 7.5 seconds per file, 60
files would consume 7.5 slot-minutes per landing, or 150 slot-minutes per hour across 12 slots.
The narrow changes in that sample selected 37–56 files. Actual slot availability and file times
can differ.

A computed dynamic import hides what it loads from the selector. `scripts/affected-reach.ts` lists, for each such site,
the files it can load; a site listed there depends on those files, and an unlisted computed import still runs its tests
on every non-test code or data change. An entry that no longer matches the code makes the selection unverified.

## Understand the pipeline

A normal check provisions disposable PostgreSQL, applies migrations, checks the schema dumps,
prepares Reylo, runs TypeScript, lint and formatting, then runs test files in isolated database
copies. For the full suite or when static relative imports reach `OPENSEARCH_URL` the runner also
starts OpenSearch. The compiler and tests use a shared `REYLO_CONFIG`. Prepared analysis
normally reads the offline cache. If unavailable, the check can analyze SQL against a single
clone of the migrated template. Each file gets its own data without its own analysis project.
Each test file gets `KERNEL_POOL_ACQUIRE_TIMEOUT_MS=2000` so cold connections have more time to establish on a loaded check host.

See [check diagnostics](../scripts/README.md#check-quality-and-tests) for product errors
that permit selected test execution and infrastructure failures that stop the run. A successful
test file cannot replace a failed compiler result.

A failed test file is rerun alone once under a stack slot when any failed test or unhandled error carries a recognized load
signal; growth checks remain eligible when every failure is a `GrowthBoundError`. A one-file run with an anchored
name filter keeps its first result. The alone run
decides the outcome; failures without their own signal in a load-eligible file are marked `(cascade)`, and a passing file is
reported under load-sensitive tests or growth checks. After reruns, the check prints
`Load reruns: <files> files, <seconds> s alone (<passed> passed alone)`.

### Read the timing record

Each check run writes every test file's wall, database create and drop, and per-test times to
`.temp/kernel-check/timings/<UTC timestamp>.json` in the main checkout (`KERNEL_CHECK_TIMINGS` overrides the directory)
and replaces `latest.json` there. Files run longest first by `latest.json`, files without a recorded time first;
`KERNEL_CHECK_ORDER=name` restores name order.

The timing record keeps per-file clone and drop time, test-process wall time, JUnit case totals, outside-test time and
module import time measured from the timing preload through the first `beforeAll` hook. Fixtures that emit explicit
database, Auth or worker boundaries retain those phases separately; an unreported fixture phase is unmeasured. Its
run record separates the compiler, lint/format, test lane and remaining check-pipeline time from database startup
through test completion; remote placement and final container teardown are outside that interval. A missing import
marker is unmeasured.

### Budget containers, copies and connections

The [lane runner](../../../scripts/test-lanes.ts) accepts a positive `KERNEL_CHECK_CONCURRENCY`
(default 6). It runs one lane when inheriting a leased stack slot and cannot start more lanes
than selected files.

| Resource        | Ownership and bound                                                                                                                                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL      | One labelled container and disposable on-disk volume per run. `KERNEL_CHECK_DURABLE_DATABASE=1` enables and verifies fsync, synchronous commit and full page writes.                                                                         |
| OpenSearch      | At most one container for the run. A 1 GiB data tmpfs and 512 MiB JVM heap are separate from PostgreSQL.                                                                                                                                     |
| Database copies | The migrated `rezics` template, at most one `kernel_test_*` copy per active lane and the optional analysis clone. The [resource fixture](../test/check-resources.test.ts) caps the template at 256 MiB. Each file drops its copy in cleanup. |
| Connections     | No file pool carries into the next file. `GrowthDatabase.close()` closes the instrumented pool (max 10), admin pool (max 2) and every additional `openPool()`. Account for all active lanes.                                                 |
| Growth data     | Use the declared ordinals, rows per ordinal and largest scale per population. Seed batches at up to 1,000 ordinals or four concurrent production writes. Reset populations between independent checks.                                       |
| Wire accounting | Recording request and response bytes adds two numbers per captured statement and one pass over each returned field. Work is linear in statements and fields. Stored totals grow with captured statements.                                    |

The sorted test-file list and total execution work grow with the number of files. Stale-cleanup listing
memory and work grow with labelled containers, including concurrent checks and interrupted runs; live checks keep
their containers. Growth checks do not automatically reset populations between checks, so distinct populations and
operation writes can accumulate within a file unless it resets them. Capture memory grows with statements, byte totals
and plans in one operation. `openPool()` creates an instrumented pool that `GrowthDatabase.close()` also closes.
Shutdown waits for every registered pool and reports all cleanup failures; setup errors remain primary with cleanup
failures attached. Close is terminal and repeatable, and pool acquisition is rejected as soon as shutdown starts.

## Compose native fixtures

New kernel tests compose their app, Access and kernel through `test/support/test-kernel.ts`. `testKernel` mirrors the
production route catalogue, Realm role reader and write-rate stage, substituting its supplied test pool, local Auth/JWKS
and fixed route key. `testApp` mounts the same app stage and builds Access from its mounted actions; `testAccess` uses the
production Access constructor, Realm role reader, resource roles and resource-type binding. Pass a named override such
as `clock`, `actions` or `writeRate` only when a test needs to vary that contract. Use `registerTestClient` to register a
client from the mounted production scope set, with a named `scopes` override for tests that exercise narrower consent.
Use `writeTestReceipt` for production-shaped receipt and optional write-basis fixture rows.

Native test composition loads SQL-backed adapters only after a database environment exists. The test preload
installs the ordinary native hook eagerly for configured processes; an unconfigured boot imports only the deferred
test entry and invokes it inside `withThrowawayDatabase`, after migrations and Reylo analysis are ready. Both paths
call [`preload.ts`](../src/composition/preload.ts) with the same module identity and preserve its
Semantic-before-Search binding order.
Library's pure ordinary page plan and database provisioning tooling load no native adapters. Library continues to
consume Access's typed Account reader through composition, with the caller's transaction, authority and deadline.
Keep the pure Collection budget and seeded API, Auth, worker, effect and replay assertions.
Check the binding identity after deferred installation. Compiler output alone cannot establish
either boot path.

Native Content and Library fixture composition binds the dedicated receipt ring to each command pool before
setup, supplies History actor evidence through real Access authorization on the original client and finite deadline,
and derives mounted action subsets from the native catalogue plus lifecycle declarations.

The native boot journey uses `test/support/receipt-keys.ts` for one dedicated receipt ring throughout the
throwaway database's lifetime. Persona composition, API and worker entries receive its serialized environment
configuration; the direct account-agent/lifecycle command pool binds the same ring with
`configureTestReceiptKeys` before its first command. Session keys remain independent. Keep the native outbox
anchor, non-transaction receipt, forged-event rejection and queue partition persistence assertions on their real
pools; restarting an entry must not replace keys for receipts already stored by another entry.

Every test that starts the shared kernel worker takes its environment from `workerTestEnv(overrides)` in
`test/support/worker-env.ts`. Use `overrides` for optional all-or-nothing groups such as commerce's Stripe settings.
Add a fixture there whenever a module adds a required worker variable; `test/support/worker-env.test.ts` fails when a
module's required variable has no fixture.

## Growth measurement

Use the [performance contract](../performance-contract.md#growth-checks) for the shared harness.
[Cost by operation](../README.md#cost) pairs the individual bounds and citations.

### Growth seed target identifiers

Bulk growth-seed targets keep the lowercase `schema.table` grammar. The supported PostgreSQL server uses UTF-8 and a
63-byte identifier limit; schema, table and quoted column identifiers are checked against it before the affected
batch is submitted. Validation is bounded by that limit, rejects NUL and malformed UTF-16 column keys, and keeps the
existing snapshot-based row and byte batch admission without a separate target-name charge.

### Classify SQL and aggregate repetitions

Growth SQL control classification skips leading whitespace and nested comments, rejects empty or comment-only entries
and unterminated comments in the command prefix, and keeps `ROLLBACK TO [WORK|TRANSACTION]` inside the current attempt.
A control prefix cannot classify a wire message that still has further executable commands after that first statement.
Semicolons inside quoted identifiers, ordinary or escape strings, dollar-quoted bodies and nested comments remain in
that command, as do ordinary trailing terminators and comments. Control-prefixed batches are refused at classification,
so statement costs and the attempt ledger cannot treat them as one control; native capture still records one wire
occurrence. Application-only batches stay one statement. Production query APIs are unchanged.

Growth repetition aggregation requires matching optional telemetry across repetitions that executed SQL; a
repetition with no SQL contributes zero, while mixed coverage among executed repetitions fails with the
field and repetition indexes. `medianCost` returns an owned copy of the representative repetition's relation
map and each nested relation value, copying only the public `RelationCost` fields, so later mutation of
retained raw repetitions cannot change the aggregate.
