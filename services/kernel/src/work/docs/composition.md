# Start, authorize and stop a worker

[Kernel Work](../README.md)

Start with [the worker host](../../worker.ts), [native authorization](../authorization.ts) and [registration](../../composition/work.ts). Keep service dependencies alive during workflow drain.

Work’s contract, core and application layers load no downstream behavior. Native SDK, SQL, clock,
receipt association and selected-admission adapters are bound by `createKernel`,
`createKernelRuntimeDefaults`, server and worker composition. [Product assembly](../../composition/work-modules.ts)
imports domain work modules through public entries, including `ratingNativeWorkModule`. Search registers
both `search_account_erasure` and `search_erasure` tombstone effects.

[Composition checks](../../../test/work/domain-composition.test.ts) cover fake-port enqueue, registration,
selected admission and retirement. Host fixtures use `workerTestEnv` so receipt keys reach ordinary
composition. Verify enqueue and read costs, selected runtime, transaction fences, retirement and
retention through their native suites.

## Registration and shutdown

[Work registration](../../composition/work.ts) binds the authorization factory to the worker's own
dependencies. SDK and queue adapters cannot choose an authority. The application creates it once,
on the first request from a registered module. [Registration types](../registry.ts) import no runtime code.
The first Accounts registration must not synchronously load the Kernel module graph from inside a lazy
`getAuthorization()` call. The installed worker lifecycle and default discovery journeys cover that startup path;
authorization still uses the worker's original pool, client, clock, environment and receipt keys.
Worker authorization and HTTP hosts share Kernel route assembly and catalogue validation. The worker resolves native
Access from that completed assembly; only HTTP hosts compile request handlers and schemas. Worker startup never
spends its registration budget compiling a transport it does not serve. The existing authorization tests retain
native Content roles, action refusals, consent freshness and no-I/O assertions; installed lifecycle tests retain
readiness, link convergence, failure cleanup and graceful drain under their original deadlines.
The completed assembly reads Elysia's composed route view once for write rates, viewer bindings, guest security,
path declarations and the native action catalogue. Those consumers share the same final declarations instead of
recomposing hooks and schemas for each validation; HTTP handler compilation keeps its own transport lifecycle.
The installed Worker reports bounded shutdown phases for relay, runtime, client, Content and pool
settlement and each native service drain. On shutdown the worker stops native SDK receivers, seals service polling
and lets already accepted workflows finish on their original execution. Service dependencies used by workflow steps
outlive that drain. The SDK has a ten-second grace period within the Auth-bound worker's twenty-second process limit.
An incomplete durable step remains recoverable on its original workflow. Registry authorization fixtures prepare the ordinary
SDK client and bind Rating, Access and Community operands before replacing queue writes and forbidding further I/O.
The original no-launch assertion and native Access checks remain.

## Worker pool size

The native Worker requires at least three shared pool connections. An SDK background job and a Search
generation publication can each hold a connection for a lock while waiting for independent queries. Leave the third
connection available to those queries. At this minimum, Subject enrollment repeats the exclusive native step
instead of reserving two concurrent publication lanes. Four or more connections allow both lanes.
Work uses the SDK's polling transport. Queue claims and workflow results already use durable reads, and Content
reads progress immediately. A permanent `LISTEN` checkout would block both borrowers until publication expired.
Revisit the session budget before introducing blocking message, event or stream consumers. Isolated walk stacks
supply three connections, and Worker environment validation rejects smaller pools.
The existing installed lifecycle runs the actual default modules at this minimum and retains its original deadline;
the fresh Auth journey still owns the same 300-second budget, browser assertions and settlement reserve.
The independent idempotent-stop fixture and direct-entrypoint host start together inside their existing 30-second
lifecycle test deadline; both must settle, and the direct host must report every completed shutdown phase.

Direct WorkContext hosts supply the real pool, queue catalogue, client, clock and effect collector before
registration, start every owned service, and drain them before closing the client. Search derives worker Access from
the complete native action catalogue instead of compiling an unused HTTP host.

## Public modules

Public entries: `work/contract/index.ts`, `work/contract/bounds.ts`, `work/contract/vocabulary.ts`,
`work/contract/cost.ts`, `work/core/index.ts`, `work/application/index.ts`, `work/adapters/index.ts`,
and the stable facades `client.ts`, `registry.ts`, `retries.ts`, `queues.ts`, `selected-runtime.ts`,
`selected-runtime-cost.ts`, `history-enqueue.ts`, `sdk-retirement-fence.ts`, `authorization.ts`, `retention.ts`.
Adapters stay in `kernel-platform` so Work does not form a new module cycle with Command, History and Events.
Contract leaves are literal-only so core and facades may read those values at load.
