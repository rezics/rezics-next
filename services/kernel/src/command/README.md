# Native commands

[The executor](command.ts) commits domain effects, principal-scoped receipts and the outbox
in one native transaction. [Access](../access/README.md) authorizes each attempt, including replay.
[Timing snapshots](timing.ts) expose request-local diagnostics without changing retries or admission.

## Choose a transaction

- [Execute or retry a domain command](docs/execution.md) to bind a principal, receipt key, deadline,
  partition and outcome. HTTP and worker startup require a [dedicated receipt key ring](docs/execution.md#receipt-storage-keys).
- [Declare History custody](docs/history.md) before the first write. To check an exact authorized intent
  without disclosing a stored response, use [metadata-only completion](docs/completion.md).
- [Commit an operational intent](docs/operational.md) when the record and SDK enqueue must share a
  connection. [Projection commands](docs/projections.md) and [publisher coordination](docs/publisher.md)
  handle their own native evidence and recovery.

## Cost

Start with [completion lookup](docs/completion.md#metadata-only-own-completion-lookup),
[operational attempts](docs/operational.md#cost-operational-transaction-attempt) or
[activation and cleanup](docs/publisher.md). Selected consumers must reserve the full reached work
from the original grant. Use [single no-effect dispatch](docs/selected-dispatch.md) for a bounded
History command and [Source fence or association dispatch](docs/source-fences.md) for a native
Source effect.
