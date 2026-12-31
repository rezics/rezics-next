# `@rezics/operations`

This framework-free package describes the operations installed by a deployment.
The [descriptor types and validators](src/catalogue.ts) own the data contract.
The [route metadata binding](../../services/kernel/src/http/route-metadata.ts) checks named schemas.
The [Kernel adapter](../../services/kernel/src/http/operation-adapter.ts) projects native route metadata
into the same catalogue at composition time.
Keep each operation with its owner. Add a [pure declaration](src/declarations.ts) when
a route needs an independent binding, and mount it with `bindOperation`.
The adapter reads the remaining operations from the native mounts directly.

## Entries

| Entry                         | Use                                                                      |
| ----------------------------- | ------------------------------------------------------------------------ |
| `@rezics/operations`          | Immutable descriptors, catalogue, rate declarations and protocol headers |
| `@rezics/operations/agent-handoff` | [Validate selected context and a proposed edit](../../docs/products/platform/agent-handoff.md) for one Web review |
| `@rezics/operations/subject-choice` | [Plan, classify and rank Subject searches](subject-choice.md) |
| `@rezics/operations/music` | Audio submission, release and verified transfer contracts |
| `@rezics/operations/protocol` | Session and idempotency header names and exact Library exposure markers  |
| `@rezics/operations/problem`  | Problem codes, wire documents and possible command effects               |
| `@rezics/operations/entries`  | Web product paths and stable Desktop workspace keys for navigation       |
| `@rezics/operations/fic-file` | Reading diary file sizes and part names for Web and Desktop               |
| `@rezics/operations/paths`    | Shared path helpers                                                      |
| `@rezics/operations/resource` | Resource keys, Collection targets, summaries and membership              |

## Composition

`defineOperationDescriptors` freezes a snapshot in input order. `createOperationCatalogue`
validates the whole set, orders it by operation ID and exposes `all()` and `get(operationId)`.
Each method and template pair and each operation ID must be unique. Parameter names agree
at shared path prefixes. Operations sharing an action must agree on anonymous access.
A public operation may accept optional bearer authentication.

`requiredActions` and `requiredExposures` include the primary requirement when specified.
Declare only unconditional requirements and reuse the owner's scope and gate declarations at execution.
The [discovery views](../../services/kernel/src/access/gates/README.md#discover-operations) project these lists as
`x-required-actions` and `x-required-exposures`. A mount selects availability. The native owner checks client
scopes, gate authority, object access and replay at execution. Native actions can exist without a public route.
The Kernel records response privacy, raw input, custom reads and rate cost independently.
`defineRateLimit` snapshots a family and a cost of one unit or the validated command count.

The product owners define [progress recording](../../docs/capabilities/library/progress-measures.md#record-and-correct),
[Continue](../../docs/capabilities/library/continue.md) and [Home and Following](../../docs/capabilities/community/feeds.md).
