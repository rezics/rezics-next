# Bind Community to HTTP and worker hosts

[Kernel Community](../README.md)

[Work declarations](../declaration.ts) and [HTTP declarations](../http-declaration.ts) share [ambient capabilities](../ambient.ts). Keep domain time and request deadlines explicit.

## Declaration and ambient operands

`createCommunityDeclaration(ambient)` exposes work, events, membership/participation and effects;
`createCommunityHttpDeclaration(ambient)` adds routes, viewer permissions and native container actions. Workers use
the first only. Both take `CommunityAmbient.deadlineNow`; domain time remains an explicit `KernelClock`.
Mounted route schemas and header names (`problemSchema`, `SitemapQuerySchema`, Realm Home board query/page,
`IDEMPOTENCY_HEADER`, and `SESSION_HEADER`) come directly from their public owning modules, so HTTP and fresh worker
authorization mount the same Community route inventory without waiting for mutable runtime domain ports.
Contracts own vocabulary/literals, core owns deadline rules, application owns use cases and adapters own clocks,
effects and Access factories. Composition binds `ensureCommunityApplication` with `systemCommunityAmbient`;
tests may supply a fixed ambient. Membership, participation, publication, container/Realm/Board/settings reads,
claim review, discovery projection/expiry and own-Realm reads retain supplied clocks. `deadlineFor` inherits request
work's deadline and accepts its clock operand.

Ordinary Kernel defaults and native preloads enter Community through `composeCommunityApplication` before
route construction. `createKernel` remains the low-level mount: catalogue and HTTP callers first install owner
composition, which binds Content's existing Realm image schema before Community response factories run. Repeated
default composition reuses the bound ambient; each Kernel mount still supplies its own deadline clock.
Isolated identity work children use `installNativeHistoryPreload()` before `composeWorkApplication()` so
cold worker authorization keeps the same Content-owned schema binding.

Realm board fixtures pass one dedicated `testReceiptKeys()` ring to both `createKernel` and the native
worker's `WorkerConfig.receiptKeys`, keeping genuine receipt verification in force through membership publication
and cleanup.

`adapters/index.ts` also exports `createRealmScopeEvidence`. Its producer contract in `contract/index.ts` borrows
the caller's released snapshot and accounted exact-point executor. The original Realm binding, native read
eligibility and current ban plans retain their keys, Source bounds and native time. Publication confers no authority;
Realm and Zone identity are distinct. Content's installed Realm application consumes these observations.

Domain clocks are required wherever a native reader has an authoritative time operand. `systemCommunityClock`
is the ambient clock. Realm eligibility checks the active identity, exact revision, lifecycle witness and ban
precedence at Access's decision time. Claim approval and Realm read eligibility use the public Community Access
entry. The default worker shares the same ambient, and Kernel construction reuses receipt keys already installed
on its command pool. Realm creation uses `preparePage` for platform authority. A supplied catalogue choice
adds `context:read` on the same trusted attempt.

## Background work

The [Community worker](../discovery-register.ts) reserves new deliveries in the committing relay transaction.
Each [reservation](../effect-admit.sql) matches the exact original event and consumer receipt. It stores the
consumer, home, numeric log position and event sequence. The open History receipt retains the payload.
The first pending slot for each consumer and home runs in log order. Its handler reads the original again,
releases the checkout and runs the native command with its existing authorization and source checks.
For Community party locators, the relay opens the Access erasure barrier with the reservation. The worker
[closes the barrier and receipt together](../effect-source.ts) after the native work commits. A pending
membership or retained record releases the worker for five seconds or ten minutes respectively.

The [page service](../worker-pages.ts) claims one due key from the ordered index. The one-minute lease
allows recovery after a crash. Only the current lease can release its key. A wake during the final empty
read requests another turn. Native command failures use the shared bounded retry policy. Event deliveries
retain ten attempts with exponential backoff. After exhaustion the durable key remains due for recovery.
Neither the event payload nor an exception is serialized to an SDK workflow.

Dependency installation starts at registration. Dependency upkeep and expiry resume every UTC minute
and [member counts](members.md#current-native-realm-member-count) every ten minutes. Each turn reads one
bounded page. A restart preserves the current position and does not generate jobs for skipped ticks.
A drain worker serves outstanding deliveries, Realm projections and frontiers without opening recurring work
or changing schedules. Normal registration retires the three exact obsolete schedules after checking ownership.

Earlier receipts and SDK copies retain their own evidence requirements. Explicit Realm join and leave
commands still use the authorized Accounts membership workflow and its result. Their inputs and results
cannot be classified as technical scheduling data.
