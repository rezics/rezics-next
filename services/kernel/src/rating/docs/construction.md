# Construct and run Rating

[Kernel Rating](../README.md)

Use [the HTTP module](../module.ts), [work host](../work-module.ts) and [Semantic application boundary](../vote-readback.md) together.

## Bind the module

`composeRatingDependencies` is the owning install. `createKernelRuntimeDefaults` binds the exact native
functions and errors before any Kernel or Rating constructor; server, worker, preload and OpenAPI keep the same
call. `createKernel` and `createRatingModule` consume the bound port. Verify repeated construction through
`testKernel` after unbinding, including the declaration inventory and native binding and error identity.

Native composition constructs Rating once from `createRatingDefinition` and a supplied
`RatingCapabilities` record. HTTP route schemas, paths, operation/permission metadata, event schemas, effects
and services are declared before mounting or starting. The HTTP and work hosts consume that definition.
The host starts services after registration and stops them in reverse order. Rating borrows the host pool.

Current reads and cursor lifetimes use the supplied clock. The native adapter supplies routed question IDs, cursor
nonces, command execution and event projection. The command executor mints time inside the original
transaction. Each transition retains the owning transaction identity and its immutable receipt authority.
Replaying a question creation does not allocate another question ID. Vote, classification, provider,
aggregate, population-total, public-figure, membership and merge work all use the supplied execution capability.
Authentication and execution budgets continue to use the platform's wall-clock deadline authority. Parsing stored
dates remains pure computation. Direct adapter callers retain their existing optional-clock APIs; their native
fallbacks do not install or replace process state.

Rating exposes its typed definition through the Kernel and WorkModule interfaces. Command execution,
event projection, effect/relay contracts, work registration and deadline authority use public platform entries.

Native receiving covers vote replay and aggregate application, exact classification assessment with the five-ballot
privacy threshold, and Question identity/replay with current management authority in one constructed module. The
Access SQL projection supplies its existing `deadline_live` operand as `deadlineLive` to the native policy adapter;
without this operand, registered classification action/type profiles deny even an explicitly granted current voter.

## Deliver committed events

The [work host](../work-module.ts) installs seven deferred native consumers for votes and segment aggregates,
population totals, public figures, membership, eligibility, segment transitions and subject merges.
[Admission](../delivery-admit.sql) requires the fresh open receipt and the exact outbox record in the relay
transaction. It checks the source epoch, position, event sequence, consumer, identifier, type, time, subject
and data. Population-total inbox admission shares that transaction. Replay leaves existing receipts alone.

[The page service](../delivery.ts) takes one due partition and consumer at a time. It seeks the first position
and event sequence, then reloads the original including its microsecond time. It returns the connection
before calling the domain. The service passes no Rating arguments, results or errors through the workflow SDK.
[Checkpoints](../delivery-save.sql) require the same lease and active original. Completion closes only that
consumer with coordinate-only evidence, retires the queue item and schedules its successor atomically.
A failed page remains open. Its lease becomes due after 60 seconds, and other lanes can proceed.

Population-total work, pending epoch checks and full figure pages yield to the scheduler before
publication continues. Each predecessor keeps its own durable cursor. A process restart resumes outstanding
delivery through the same native commands. The isolated restore scheduler calls `createRatingRecoverySteps`
with the borrowed pool and isolated counter secret. It rotates delivery, terminal dispatch and local
erasure pages on separate turns without launching a relay.
An idle poll says only that no lane was due. Previously queued SDK work and missing original evidence
still require independent resolution.

### Merge a redirected subject

[Merge processing](../merge-job.ts) follows the Global population index in voter and question order.
It handles 99 keys, leaving one indexed successor probe. A voter with many questions spans multiple pages.
Commands run at the voter home in groups of at most 63 keys. Each emitted vote change records its own
voter role from the locked source. A retried command compares the counted target before changing it.

Only a random token enters queue progress. A separate source-local marker refers to the first unprocessed
vote by foreign key. Deleting that vote advances the marker to its indexed successor in the same transaction.
An interrupted writer must recheck the marker revision. The final marker survives a lost reply until
completion removes the delivery and its marker together.
