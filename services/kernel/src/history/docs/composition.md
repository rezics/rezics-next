# Install the History capability

[Kernel History](../README.md)

Start with [History ports](../contract/ports.ts) and [application exports](../application/index.ts). Keep adapter imports behind [the composition root](../../composition/history.ts).

## Layers, ports and native composition

History is split into four architecture modules. `kernel-history-contract` owns locators, scopes, record and identity
vocabulary, receiving and operational types, error classes, and the typed `HistoryComposition` capability in
`contract/ports.ts`. `kernel-history-core` owns pure operational cost declarations. `kernel-history-application`
exports the receiving, record, operational, shared-work and identity facades; they invoke only the installed contract
capability. `kernel-history-adapters` implements that capability with native Postgres operations, command execution,
and Access, Semantic, Search, Zones and Work owner bindings. [Main composition](../../composition/history.ts)
binds the [Semantic record source set](../../semantic/record-source-set.ts) and provides the Commerce,
Community, Content, Openings, Rating and Semantic consumers. The [shared bindings](../../composition/native-history.ts)
install the native Access lifecycle consumers and the writer checks for Access and the SDK.
Standalone Platform uses only the shared bindings. Isolated recovery uses the same registrations
for each installed store without starting a worker.
An isolated adapter resolves that same public entry and refuses when the owner is missing.

`beginSemanticRecordSourceSet` declares the set once and registers a seal guard. A History consumer
must emit a domain event and associate the outbox copy with that set. It cannot repeat the declaration
or return `noEffect` after registering work. Sealed copies retain `command-receipt/v1`, `durable-work/v1`
and `outbox-event/v1`. A well-formed, different 64-hex digest tests same-home mismatch. A malformed
digest raises Semantic’s `TypeError`.

Foreign Kernel modules import the declared History application and contract entries. Zones purge/resource commands and
Semantic account-agents consume the records facade and contract vocabulary; kernel-zones declares those application and
contract dependencies. Those consumers take `ACCOUNT_ROLE_BITS` and `declareCommandHistory` from the declared
entries. Access keeps compatibility re-exports at `access/shared-history.ts` and
`access/shared-history-work.ts` that resolve to those facades.

Native adapters import owner facade leaves (`application/composition.ts`, `identity.ts`, `records.ts`, `receiving.ts`,
`shared.ts`, `operational.ts`) rather than the application barrel, so sibling cycles stay on those public entries. The composition root in
`composition/native-history.ts` binds every capability method to its native adapter. Server and worker startup, and the shared
runtime defaults in `composition/runtime-defaults.ts`, install that composition before use; `composition/preload.ts`
exposes the same binding through an explicit preload hook used by
`test/support/native-history-composition.ts`. Calling a facade before installation throws; there is no fallback
implementation. Fake `HistoryComposition` capabilities exercise the application facades independently, while
`native-composition.test.ts` exercises the installed native binding. Opaque handles
represent foreign nominal values (`HistoryTransaction`, `HistoryPool`, `HistoryWorkClient`, `HistoryWorkContext` and
`HistoryHandle`); adapters narrow them in `adapters/handles.ts` or at the owner-specific read boundary.

## Dependency direction

Contract, core and application import only contract modules, bounds and memoization helpers.
Adapters own all implementation bindings. The governance bootstrap uses the same preload hook as
the test host. [The record adapter](../adapters/record-source-set-native.ts) resolves its runtime and
type imports against the same Semantic entry.
