# Workflow execution and cleanup

Work registers durable workflows and effects, binds worker authorization and enqueues work
in the original transaction. Product modules own their domain decisions and cleanup evidence.

## Run a worker

[Startup, registration and shutdown](docs/composition.md) require at least three shared pool
connections. Use [queue controls and retention](docs/retention.md) for partition keys, concurrency,
deduplication, indexed cleanup and interrupted batches. To inspect a workflow or find eligible copies
use [status, steps and scan cursors](docs/status.md).

## Change a writer or consumer

- [Prove SDK history at a seal](docs/history.md) using original custody and the local installation witness.
- [Retire SDK writers](docs/retirement.md) and compare the permanent fence under a native Source lock.
  [Maintenance costs](docs/maintenance.md) distinguish a single attempt from funded retries.
- [Selected execution](docs/selected-runtime.md) binds Library Members steps to the original invocation
  and [History association](../history/docs/members.md#private-selected-operational-association).
- [Private Kind enrollment](docs/kind-enrollment.md) binds Auth transport, credentials and verification.

[Dispatch bounds](contract/bounds.ts) and [selected execution costs](selected-runtime-cost.ts)
cover local work. SDK completion alone cannot prove Source, History or product cleanup.
