# Admit a prepaid identity command

[Kernel History](../README.md)

Use the original Accounts grant to enter a single command. See [local declarations and required operands](identity-cost.md) before reserving the work.

## Selected original prepaid identity consumer

`withPrepaidAgentIdentityHistoryUnit` is the Accounts receiver required by the
installed `withSelectedHistoryOriginalChild`. Its exact type is
`PrepaidAgentIdentityHistoryUnit` from `access/identity-original-admission.ts`:

```ts
<T>(
  deps: HistoryOriginalDependencies & {
    env: Readonly<Record<string, string | undefined>>;
    clock: () => Date;
  },
  parent: IdentityOriginalSourceContext,
  body: (funded: IdentitySourceConsumerMaintenanceContext) => Promise<T>,
) => Promise<T>;
```

It runs **inside** the sole `withIdentityOriginalSourceTransfer` callback. It neither
consumes the local original again nor enters another transfer. The producer module is
resolved at the prepaid operation boundary to avoid an eager Library/HTTP/command
construction cycle. Its cached callable namespace is not funding or a cached receipt.
Producer operations validate the actual opaque grant, selected original, job, Pool,
WorkClient, registry, immutable position, native allocation, exact Library ledger and
absolute deadline.
The fixed runtime Source receiving operand is
`withPrepaidIdentitySourceConsumerMaintenance(deps, parent, body)` in
`semantic/identity-source-consumer-maintenance.ts`. A missing data export refuses as
`identity-source-prepaid-maintenance-not-installed`, before entering configured
maintenance or child I/O. The independent `withAgentIdentityHistoryUnit` retains its
existing configured admission and is never a substitute on this route.

The Source callback must deliver its real live maintenance context with the original
deadline and exact `identityOriginalLibraryWork` ledger. Accounts binds that object to
its private identity unit and maintenance callback machinery. Reentry poisons the
outer unit; copied explicit contexts, foreign Pools/clients, callback escape, expiration
and repeated entry refuse. Passing a genuine context from an earlier callback also
poisons the current prepaid unit, even if the caller catches the refusal and restores
the correct context. Callback success and failure invalidate the unit and saved
query closures. Released read facades carry no native command resources. They release
their checkout before another home is entered. Query wrappers validate authority
before and after each await; a separately prepaid ROLLBACK remains usable for cleanup.

`shared-history.ts` forwards this same context into its identity-only final receiving
branch. It locks and compares the selected phase, both partition cursors, locator,
account, registry generation/digest and accepted barrier. Final SDK/native currentness,
receiving and checkpoint writes stay in the same native command, with producer progress
recorded before COMMIT. This code does not treat a later head as original authority.
Native source association still uses the actual original command source, independently
of every retained account role. Existing native inventory, restore, permanent SDK
generation-2 fence, physical-copy and live-subject checks remain required.

## Selected native executor binding

`identityHistoryCommand` captures the actual private prepaid unit, its original grant,
context, Pool, WorkClient, registry and immutable deadline. It calls the installed
`withCommandDispatchLifetime(pool, deadline, owner, body)` around exactly one genuine
`runCommand`, under `withSingleCommandAttempt`, returning the native `noEffect` result.
Core retains construction and association of the native transaction. Accounts creates
no command transaction, raw-client interceptor or executor replacement.

The synchronous `owner.validate(): void` authenticates that same active unpoisoned unit
and parent through the real original producer operations on every Core checkpoint.
`owner.original` is exactly `parent.original`. `owner.reserve(allowance)` validates again,
requires the actual `COMMAND_DISPATCH_ALLOWANCE` identity and calls
`reserveIdentityOriginalSourceWork` **once** with `allowance.total.work`. This atomically
holds effect plus disjoint cleanup before checkout. It never charges `local.command`,
the old Source counter, or the already-spent original local allowance for that command.
Core alone dispatches the already-held same-client failure ROLLBACK, even after expiry
or revocation. Failed COMMIT, failed ROLLBACK and unused cleanup never refill the ledger.
Body SQL and SDK/Source/Library children remain additional independently priced work.

`IDENTITY_HISTORY_ACCOUNTS_DECLARATION.selectedCommand` is the actual frozen Core export,
including its component prices, rather than a handwritten replacement. In vector order
candidateKeys/nativeRows/identityMetadataRows/nativePoints/witnessKeys/statements/bytes/
emptySeeks, its effect is `0/2/0/1/0/7/169/1`, cleanup is `0/0/0/0/0/1/0/0`, and total is
`0/2/0/1/0/8/169/1`; every `engineRequests` is zero. Variable timeout strings, bindings
and bounded projected rows are included; fixed SQL/protocol framing is excluded as
defined by [Core](../../command/docs/selected-dispatch.md#cost-selected-native-no-effect-controls).

Each reached command pays one total, including early pending returns and failures.
The local retirement route has eight distinct command sites: initial receiver, original
source, source handoff, native retirement verification, receiver reread, readiness
recording, durable readiness reread and closure recording. Physical minimization adds
prepare, current guard and final native recording; two fence observations each repeat
their before/after receiving commands. Selected final progress or the pending scheduler
update adds one alternative command. Source-owned scheduling/repeated native inventory
may add further reached commands; these multiplicities must be composed by Source,
not inferred as a finite whole-child maximum from the local quote.

Only Core's finite `single-no-effect` profile is supported. The adapter supplies no actor,
basis, principal, receipt, authorization or custom clock. Events, callbacks, record-source
sets and agent associations remain refused before unsupported final controls. Empty
native fence results refuse before unbounded routing projections, writable waits or retry.
The ordinary independent-maintenance command branch keeps its historical control price.
