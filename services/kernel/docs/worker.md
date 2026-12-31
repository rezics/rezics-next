# Operate the Kernel worker

The HTTP process can enqueue work without running a worker. Launch this separate process for durable
commands, projections, scheduled maintenance and paid Benchmark execution. [Work](../src/work/README.md)
owns queue policies and recovery.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Launch and stop

Run `bun run worker` from this workspace with the [shared runtime settings](../README.md#environment).
The [default registrations](../src/composition/work-modules.ts) need more than `DATABASE_URL`.
Configure the same `KERNEL_ROUTE_KEY`, `KERNEL_RECEIPT_KEYS` and `KERNEL_SESSION_KEYS` as the
API, the three Auth values under [membership](#membership-workflows), and
`KERNEL_RATING_COUNTER_SECRET`, a canonical base64url value containing at least 32 bytes. Share it across worker
instances so controller counts remain stable.

The CLI prints `Worker ready` after startup. If `REZICS_WORKER_READY_FILE` is set it also writes
its PID there. A running worker may still lack a configured external integration.

Set `KERNEL_EXECUTOR_ID` or use `NOMAD_JOB_NAME` and `NOMAD_ALLOC_INDEX` together.
With neither, the SDK picks a local identity. `KERNEL_WORKER_POOL_SIZE` defaults to 10 and
accepts 3–100. The SDK retains one connection for notifications and another for its background-job
lock. Jobs need a third checkout to run. The module pool, enqueue client and SDK
share this bounded pool. SIGINT and SIGTERM stop dispatch and drain in-flight workflows before closing it.
Migrations create and upgrade the `dbos` schema.

## Relay health

Main deployment sets `REZICS_WORKER_STATUS_FILE` on private container tmpfs. Inside that worker,
run `bun src/composition/worker-health.ts --details` to inspect the latest report. The same command
without arguments is the container health check. Exit zero requires the active effects, review, ballot,
links and Subject page relays and all currently registered projection generations to be idle or working.
Drain-only mode cannot satisfy active worker readiness. Keep the PID marker for startup observations only.

Each executor replaces its report every five seconds. An absent, unreadable or older-than-15-second
report fails the check. The optional relation thread must report the same worker run. Each relay keeps
one record covering the latest discovery, oldest pending envelope, number of pending homes, last progress,
latest dependency scan and most recent failure class. A dependency scan records its own checked and blocked
counts. A null blocked count means the scan failed. Timestamps are Unix milliseconds. No event bodies or
raw errors are stored.
The probe does no database work and exposes no network listener.

Library, Commerce and Imports erasure workers report the last successful page poll, activity and failures.
When the Main protocol is configured, decision recovery, delivery, lifecycle, Auth closure and
erasure dispatch each report independently. A draining worker runs only recovery and delivery.
They share one scheduler implementation. Each worker still owns its durable retry date, evidence and
acknowledgement. `idle` means no work was due at that poll. A future retry or outstanding obligation
can still exist. A worker with no successful poll in 60 seconds cannot establish readiness.

- `unknown` requires a usable first poll. A paused generation stays `paused` until resumed and reread.
- `unavailable` means no new poll or confirmed progress for 60 seconds or three poll intervals, whichever
  is longer. Check executor health, connectivity and the failure class.
- `stalled` means polling continues with a backlog and no observed progress over that interval. Check
  dependency repair, stopped checkpoints and failed applications. If the same oldest home stays blocked
  across fresh polls, progress in other homes cannot mask it. `headSince` dates the latest change or
  confirmed advance at that head. Busy grants do not establish progress.

For [split Main](../../platform/README.md#storage-and-recovery-prerequisites), inspect
`main_recovery.oldestPreparedAt` and `oldestDeliveryAt` independently. The first dates an in-doubt
transaction. The second dates a committed marker awaiting confirmed delivery. `publishedAt`
dates this worker's last published database sample. A missing sample leaves lag unknown. The API checks
database evidence at fresh staging. Local process health cannot grant a write.

`main_lifecycle.polledAt` dates a settled page poll. The separate `main_lifecycle_lag` sampler
refreshes the following aggregate fields on `main_lifecycle` every five seconds. Check the
sampler's freshness before interpreting these values.

- `lastSweepAt` dates the last full rotation, including failed and deferred visits. It stays null
  until the first rotation finishes. `maxSweepMs` includes interruptions within a rotation.
- `pendingHomes` counts homes with an observed failure or remaining page. `oldestPendingAt`
  dates the first observation of a still-open backlog, which can predate its current head.
- Alert on `stalledHomes` above zero even when the process is live. It counts pending homes with
  no successful advance for two minutes. A successful final or empty page clears that home's lag.
  The report lists affected consumers in `lagging`. Use `--fail-on-lag` for an alert check that
  also exits nonzero on lag. The default container probe still measures scheduler health.

The [scanner](../src/access/main-lifecycle-sweep.ts) persists four page slots per home. Each step
adds one cursor and retry read and one conditional cursor update with at most one lag mutation.
A failed home waits at least one minute before another attempt. Its neighbors keep polling.
A lost cursor update can repeat a visit. Epoch and revision checks still control installation.
One aggregate sample reads at most 4096 lag rows. At 10 ms between idle homes the timer alone
takes about 41 seconds per sweep. Measure full rotations under load before setting a service target.

Inspect the same consumer after recovery. Confirm progress and read back the expected effect independently.
This local diagnostic cannot establish end-to-end delivery, Search coverage or workflow completion.

## Place relation and Subject consumers

By default, inverse links, Page dependencies and provider review share a scheduler.
`KERNEL_WORKER_RELATION_SESSIONS` may reserve part of the total worker pool for a
separate thread running the first two consumers together. Set it to zero for shared
execution or to an integer from 2 through `KERNEL_WORKER_POOL_SIZE - 3`. For example,
18 total and 7 reserved give the parent 11 sessions and the relation thread 7.
Both run under the same process supervisor. The parent starts DBOS once and retains
review, effects and bootstrap. Unexpected exit fails the parent. Closing waits for admitted work
and connection release. A drain-only process starts no projection thread. Custom
clocks, pool factories and module lists require shared execution.

`KERNEL_WORKER_SUBJECT_PLACEMENT` defaults to `main`. To run Subject indexing on the
existing relation thread, set it to `relations` with `KERNEL_WORKER_POOL_SIZE=18`,
`KERNEL_WORKER_RELATION_SESSIONS=10` and configured Search. Active workers require
the native process environment. A different active budget or missing Search fails
startup. The placement has no effect on `drain-originals`.

The main pool retains eight sessions and shares seven active relay grants across
Discovery and its other consumers. The relation pool shares nine active grants
across Subject, inverse links and Page dependencies. Once a relay releases its
checkout, a transport or visibility wait can still occupy a home. Subject admits
14 ordinary homes plus 22 extra visibility waits. Discovery admits 15 plus 11.
This keeps 16 active grants and 62 waiting or active Search homes across both pools.

The parent still selects generations, runs public preparation and controls the
catalogue. The child prepares each replacement before the previous owner drains.
Activation carries pause intent and the original deadline. The native Subject guard,
recovery enrollment, visibility verification and checkpoint stay together. Only
lifecycle commands, catalogue wakes by generation and their acknowledgements pass
between executors after startup. The parent acknowledges each wake even while an
admitted batch is draining. Shutdown requires a drained child and a clean exit.

## Register a module

The worker registers the queues in `src/work/core/queues.ts` once, calls every module registration in order, then
launches DBOS once. Governance and publication classification have separate concurrency. Import work supplies its
source as `queuePartitionKey`. A module exports
one `WorkModule` registration for its workflows, effects and schedules and adds one entry to `createKernelWorkModules`
in `src/composition/work-modules.ts`, just as its HTTP routes register in `createKernel`. Registrations receive the pool, queue
options and work client. Duplicate module names and registration after launch are refused. Modules never launch
DBOS or create their own worker.

[Content](content.md) registers media, moderation and the Benchmark schedule in that same
process. Use the [queue budget](costs.md#worker-concurrency) to account for in-flight workflows.

## Roll out a release

For a rolling deployment, start the current worker first. Run the previous release with its original
executor identity and `KERNEL_WORKER_MODE=drain-originals`. The drain process requires a previously
registered, superseded SDK application version. Its queues run work already assigned to that version,
including descendants and partitioned effects. The current deployment owns schedules, unversioned work,
effects admission and periodic repair. Keep the old process available while any of its original workflows
are pending, queued, delayed or suspended, including queues waiting for a partition held by another version.
After they settle, release the old process through its normal SIGTERM shutdown. The dedicated Auth
channel stays available to its in-flight Kernel work until that shutdown completes. The default mode is `active`.

## Enqueue and retain work

API processes use `createWorkClient(databaseUrl, pool)` from `src/work/client.ts` to enqueue by workflow and queue name,
pass that client to modules, and call `close()` on shutdown. Enqueueing needs no running worker; the next worker
runs the persisted work. A workflow ID provides idempotency only while its workflow row is retained; never reuse an ID
for idempotency after retention may have deleted that row, because DBOS will treat it as a new workflow.

The retention module collects only `SUCCESS`, `ERROR`, `CANCELLED` and `MAX_RECOVERY_ATTEMPTS_EXCEEDED` workflows
whose `completed_at` is older than the configured period. Scheduled selection uses the repository partial index
`workflow_retention_selector` on `(application_name, completed_at, workflow_uuid)` with that terminal predicate, exact
application, exclusive cutoff, `ORDER BY completed_at, workflow_uuid` and `LIMIT 1000`. Examined keys are the returned
batch plus logarithmic index descent. Unrelated applications, nonterminal rows, recent completions and later long-lived
terminals stay outside that range. SDK `deleteWorkflows(ids, false)` charges owned payload and FK cascades. See
[Work cleanup and replay](../src/work/docs/retention.md#installed-queue-controls-and-cleanup-replay).
`KERNEL_WORKFLOW_RETENTION_DAYS` defaults to 30 and accepts whole numbers from 7 through 365. A UTC schedule runs every
10 minutes; each run deletes at most 60 batches of 1,000 workflows, oldest first, with each batch committed by the DBOS
SDK in its own transaction and checkpointed as a durable step. Recovery preserves the invocation's original time, days and
application and skips checkpointed batches. Children are retained independently. Rows kept are about workflow rate × (retention period
plus 10 minutes), provided the rate stays below the sweep capacity of 8.64 million workflows per day.

## Membership workflows

The default `accounts` WorkModule resolves persisted native workflow approvals through installed Access. Registration
reads `WorkContext.env`, validates the configuration before registering steps, and reports `ConfigError` with the
invalid variable's name. It requires `KERNEL_ROUTE_KEY` (canonical base64url, exactly 32 bytes), `AUTH_ISSUER`,
`AUTH_AUDIENCE`, `AUTH_JWKS_URL` with the [public-verifier URL rules](access.md#verify-bearer-tokens), and a reference key ring.
The three Auth values are passed explicitly to installed Access; supplied contexts never fall back to `process.env`.
Only Auth's public JWKS is used. The module does not construct an Auth host, pool, provider or maintenance runtime.

When `KERNEL_SESSION_KEYS` is supplied, the module reuses that existing deployment ring: comma-separated
`kid:canonical-base64url` entries, with the first key current, at most four distinct canonical decimal IDs in 0–255,
and each key at least 32 bytes. The value is bounded to 8192 UTF-8 bytes. This takes precedence over the workflow-only
setting; the caller must use the same deployed ring. Seal purposes separate approvals from session tokens.

Otherwise `KERNEL_WORKFLOW_REFERENCE_KEYS` is required, as JSON of at most 8192 UTF-8 bytes:
`{"current":7,"keys":{"7":"<canonical base64url key containing at least 32 bytes>"}}`.
Use exactly the same key ring in the caller's `createWorkflowApprovals`. There must be one to four keys, with canonical
decimal key IDs from 0 through 255, an integer `current` naming an existing key, and no duplicate properties, unknown
properties, padding or noncanonical base64url. Configuration parses once per module registration. Keep old keys while
outstanding approvals need them. The [expiry registration](../src/access/write-rate-expiry.ts) reads the optional
`KERNEL_WRITE_RATE_EXPIRY_PARTITION` (0–4095) and `KERNEL_WRITE_RATE_EXPIRY_NODE` admission; without a partition it
installs no schedule.

Organization membership input maps to native `AccountOperation` membership with exactly `organizationId` from
`principal.id`, `memberAccountId`, `role`, optional `reservationId` and `authorization`. Native immutable operation-key
and digest binding, original scopes, delegator and epoch floor remain authoritative. Every protected registered
reserve and publication step resolves the exact sealed approval afresh; publication also performs the native
final command-time authorization.
References are opaque nonempty locators bounded to 4096 characters, including native dotted seals. Enqueue rejects
JWTs, bearer strings, raw contexts and unknown fields. It never decodes a locator for authority, and persists no bearer
or resolved actor. Native expiry denies even if approval cleanup has not run.

Reserve precedes publication; leave commits authoritative removal before inverse release. Failed joins terminalize the
exact authoritative reservation before inverse cleanup. Cleanup uses that native terminal proof and remains possible
after approval revocation or self-removal, without restoring membership authority. The existing 1000-membership cap,
historical intervals and native receipt semantics remain in force. Command keys derive from the stable workflow
identity and fixed phase; no module contention retry or additional DBOS launch is installed. Explicit
trusted component-test injection remains available.
The [membership adapter](../src/access/membership-work.ts) sends Realm approvals and publication
to the installed [Community port](../src/composition/work-modules.ts). Without that port, Realm
membership is unavailable. The native organization membership resolver cannot authorize an
organization creation input. A component fixture with injected approval establishes only the
behavior it exercises.

With `R = N + U*t + M`, resolution seeks one sealed exact approval row on the actor anchor in `O(log R)`. Installed
actor-side authorization costs `O((1+K) log G + matches)`, with `K <= 1000`. Fixed reserve, publication and release
commands each use one anchored partition and `O(log R)` point mutations. No ACL, history or table scan or held
cross-anchor connection is introduced. `growth-native-membership-work.test.ts` measures actual native resolution and
workflow commands at three scales of prior approvals, membership intervals and unrelated accounts, with constant
statements and rows at fixed K and logarithmic buffer bounds, without timing assertions or planner forcing. Existing
process-death ordering, compensation and cap tests continue independently.

## Shared-history erasure

The `shared-history` participant registers command receipts, outbox events and durable work as typed artifacts.
Receipt skeletons preserve receipt identity, principal and command identity, request digest, transaction and observed
log position, plus the versioned keyed-hash token used for idempotency replay. The raw caller key is never stored;
the key ring must remain available for as long as receipts can be looked up. Outbox skeletons preserve partition,
position, event sequence, event type and schema version. Locators are producer-declared typed account references,
written in the artifact's physical partition in the same transaction as the artifact. Erasure seeks the account's
prefix in each of the fixed 4,096 partitions, one per step, and never scans account-wide JSON or names. This is fixed
discovery work at erasure, with no cross-partition locator write on the hot command path.

The default native `shared_history` module extends the existing recorder, seals and minimizers. Erasure progress
stays outside DBOS. Receipt and outbox producers keep same-home atomic custody; the scoped work adapter commits its
origin intent before releasing that checkout, then guards and enqueues in the fixed kernel DBOS destination on the
same SDK client. Auth remains a separate service/database. No second executor is launched.

Scoped history retirement checks the adopted limits: 64 function/operation outputs, 8 current event keys, 64 event
history rows, 64 KiB per payload, 4 KiB metadata and at most 139 rows / less than 10 MiB per execution. Exact native
probes count serialized bytes and include orphan-prone SDK input/output/operation tables; unsupported messages and
streams prevent a bounded certificate. These cleanup checks do not certify unconverted producers' future outputs.
The [ordinary job limits](../README.md#bounded-job-steps) continue to govern their existing surfaces.

Current owner registrations permit preference and mechanical Library entry-purge receipt minimization, plus exact
Library purge outbox minimization after real consumers settle. Missing owner conversions, Search projection inventory,
native execution budget/scope admission, historical coverage and aggregate routing invalidation keep complete
coverage pending. Exact receiving receipt capabilities are available; owner aggregate coverage and final ACK remain
unavailable. See
[Access readiness](../src/access/history-contract.md#preference-history-coverage). No native acceptance result or full
participant readiness is implied by registration or typing.

## Library bulk operations

Explicit native bulk status uses `POST /v1/libraryOperations` to preview up to 1,000 canonical subjects within a
64 KiB command. `POST /v1/libraryOperations/:id:confirm` executes the stored manifest; GET operation/outcomes
recovers authorized progress and results, and `POST /v1/libraryOperations/:id:cancel` stops remaining targets.
Changed or missing entries skip individually. A query can select one explicit source Collection
under the same 1,000-effect limit, scanning at most 100 pages and 10,000 raw rows. Confirmation
uses the sealed preview without rerunning the filter. See the
[bulk contract](../src/library/bulk-contract.md) for execution, result retention and worker bounds.
