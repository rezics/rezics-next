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

## Main operation coverage

Run `bun --no-env-file services/kernel/scripts/main-coverage.ts` at the repository root.
Add `--all` for every operation in the [contract](../../../../contracts/openapi.json).
The [same map as the router](main-operations.ts) decides protocol membership.
An absent listed operation, duplicate ID or change of method, exposure or action fails the report.
A covered row means the protocol recognizes it. Installation, user admission and release are separate decisions.
[Platform](../../../platform/README.md#future-main-admission) supplies the native votes.

| Journey | Authoritative state and independent read | Interruption or withdrawal |
| --- | --- | --- |
| Reader | Search order, current Semantic edition, released Content occurrence, then Library membership and saved position | Withdraw the selected occurrence and retry the old page and destination. Check the private record separately. |
| Author | Read the released outline and selected body independently of the publish response | Resume comparison, replay a publish command and observe the original release. |
| Editor | Inspect the current candidate, submit the selection and read the resulting revision | Withdraw the candidate before adoption. No superseded selection can commit. |
| Withdrawal | Read the publication and repeat discovery after a withdrawal | Check the current owner even during index catch-up. |
| Identity | Platform supplies lifecycle and name changes. Read Main attribution and Platform erasure status separately | A delayed update cannot recreate withdrawn identity. Local cleanup and delivery both need proof. |
| Progress | Read the exact checkpoint and session through the owner after commit | Resolve a lost reply from its original decision before resuming writes. |

The report shows representative paths, including operations outside this protocol.
Use the [release sequence](../../../../tools/release/README.md#adding-main) for any future installation.
