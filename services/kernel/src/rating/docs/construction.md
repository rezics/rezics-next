# Construct and run Rating

[Kernel Rating](../README.md)

Use [the HTTP module](../module.ts), [work host](../work-module.ts) and [Semantic application boundary](../vote-readback.md) together.

## Bind the module

`composeRatingDependencies` is the owning install. `createKernelRuntimeDefaults` binds the exact native
functions and errors before any Kernel or Rating constructor; server, worker, preload and OpenAPI keep the same
call. `createKernel` and `createRatingModule` consume the bound port. Verify repeated construction through
`testKernel` after unbinding, including the declaration inventory and native binding and error identity.

Native composition constructs Rating once from `createRatingDefinition` and a supplied
`RatingCapabilities` record. HTTP route schemas, paths, operation/permission metadata, event schemas, effects,
workflows and services are declared before mounting or starting. The HTTP and work hosts consume that definition;
the work host starts its services after registration and stops them in reverse order before releasing its resources.
Rating borrows its pool and work client and never shuts either down.

Current reads and cursor lifetimes use the supplied clock. The native adapter supplies routed question IDs, cursor
nonces, command execution, event projection and workflow registration. Commands retain their original transaction
and immutable receipt authority: time is minted by the command executor and transitions use the owning transaction
identity. Replaying a question creation does not allocate another question ID. Vote, classification, provider,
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
