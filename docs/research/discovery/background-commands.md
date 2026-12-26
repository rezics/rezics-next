# How to observe the result of a background Search command

[Current contract](../../../services/kernel/src/search/README.md)

A completed task, a delivered change and a visible result are separate observations. Compare how external systems expose this distinction.

## Upstream evidence

### Real integration and isolated lifecycle

The official [Testing & Mocking guide](https://docs.dbos.dev/typescript/tutorials/testing)
separates mocked unit tests from integration tests using real DBOS and PostgreSQL.
Its integration example shuts down before resetting the test database, configures and
launches DBOS, and shuts it down after each test. Persistent queues must be established
again after a database reset. The [pinned guide][dbos-testing] and [widget-store integration
example][demo-test] support real database lifecycle ownership, not mocked source answers.
The kernel already persists queues through its real WorkClient before SDK launch; retain
that ordering rather than grafting a second queue-registration loop from a generic example.

The pinned SDK [recovery test][sdk-recovery] uses `node:child_process.spawn` with a separate
[worker entrypoint][sdk-recovery-worker], real SDK launch and stdout readiness barriers.
It gathers stdout/stderr and awaits process close. Some worker modes intentionally exit
without shutdown to test crash recovery; that is evidence for isolation, not normal fixture
cleanup. This is stronger evidence than assuming test-runner module reloads reset DBOS.

The [SDK lifecycle implementation][sdk-runtime] uses `DBOSExecutor.globalInstance`, rejects
launch during shutdown, and makes launch on an initialized SDK a no-op. Consequently,
calling launch again does not create another independent worker. `shutdown({deregister:true})`
really exists for tests/development, clears in-process registries and invalidates old wrappers.
It does not reset the kernel's `composed` variable. `clearRegistry` is private in this release.
Neither resetting imported modules nor casting to a private reset API is a sound adaptation.

### Service controls and draining

[DBOS lifecycle documentation](https://docs.dbos.dev/typescript/reference/dbos-class)
and its [pinned source][dbos-lifecycle] document configurable workflow draining on shutdown;
without the completion timeout it does not wait. Deregistration clears in-process registrations,
not persisted schedules/queues. A caller-supplied database pool remains caller-owned
([configuration source][dbos-configuration]). The kernel already supplies its drain timeout
and closes its pool afterward; call `worker.stop()` instead of replacing this sequence.

In [SDK source][sdk-runtime], shutdown deactivates event receivers/queue dispatch, waits for
running workflows according to the timeout, then destroys the executor/database connections.
The [shutdown tests][sdk-shutdown] explicitly settle pending shutdown before another launch,
surface shutdown errors, and verify draining a child workflow started during the drain.
`isInitialized() === false` is not a completion barrier: it becomes false before draining.

`DBOS.registerLifecycleCallback` is a real API, but its [callback type][sdk-callbacks] only
has initialize, destroy and endpoint logging. [Executor source][sdk-executor] invokes those
callbacks and logs destroy errors; it does not offer per-kernel-service pause, resume,
refresh, starter enumeration or handle lookup. The [official KafkaJS receiver][sdk-kafka]
registers its own callback and settles in-flight rebuilds before disconnecting consumers.
That supports ownership of replacement resources and drain-before-close, not a hidden
search test controller. Kernel `WorkService` is a separate local lifecycle, owned by composeWork.

### Process/IPC mechanics

Official [Node child-process documentation](https://nodejs.org/api/child_process.html),
also [pinned here][node-process], says forked processes have separate memory and an IPC
channel. Message send completion is not command completion. Process `exit` can precede
stdio closure; `close` follows both. Handle spawn/send errors, exit and disconnect, and
consume output. A sent termination signal, or `killed`, does not prove the child has exited.

Official [Bun spawn documentation](https://bun.sh/docs/runtime/child-process), with
[pinned source][bun-process], provides `ipc`, `Subprocess.send`, child `process.send` /
`process.on('message')`, `exited` and `disconnect`. Bun-to-Bun IPC supports its default
advanced serialization; Bun-to-Node requires JSON serialization. Use explicit plain-data
messages here, serialize errors deliberately and await `exited` plus both output-reader
tasks. Disconnect IPC after graceful fixture closure so the channel cannot keep it alive.
No HTTP transport is necessary.

The shared pattern is an owned real runtime, explicit readiness/completion acknowledgments,
isolated durable state, and awaited teardown. None of these sources establishes an upstream
hook for controlling an arbitrary application service or authorizes bypassing default starters.

[bun-process]: https://github.com/oven-sh/bun/blob/c643ea8c2a9da88cae7e3508d2dd95c8f5857926/docs/runtime/child-process.mdx
[dbos-configuration]: https://github.com/dbos-inc/dbos-docs/blob/5c118aacd4b07a8988c63041cf3e61482299403a/docs/typescript/reference/configuration.md
[dbos-lifecycle]: https://github.com/dbos-inc/dbos-docs/blob/5c118aacd4b07a8988c63041cf3e61482299403a/docs/typescript/reference/dbos-class.md
[dbos-testing]: https://github.com/dbos-inc/dbos-docs/blob/5c118aacd4b07a8988c63041cf3e61482299403a/docs/typescript/tutorials/testing.md
[demo-test]: https://github.com/dbos-inc/dbos-demo-apps/blob/5568fc9fdb61a91e6f7cb300ef6f1cd254d219a6/typescript/widget-store/tests/shop-integration.test.ts
[node-process]: https://github.com/nodejs/node/blob/8587d711a140a4119ae784c56657c82401f884b1/doc/api/child_process.md
[sdk-callbacks]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/src/decorators.ts
[sdk-executor]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/src/dbos-executor.ts
[sdk-kafka]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/packages/kafkajs-receive/index.ts
[sdk-recovery]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/tests/recovery.test.ts
[sdk-recovery-worker]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/tests/recoveryRecvWorker.ts
[sdk-runtime]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/src/dbos.ts
[sdk-shutdown]: https://github.com/dbos-inc/dbos-transact-ts/blob/980dc55095f445b189aecb59e7f3334345179f65/tests/shutdown_timeout.test.ts
