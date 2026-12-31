# Permissions, gates and limits

[Account rules](README.md) · [Native Access][access] · [Permission outcomes](../../areas/accounts/authority.md#permission-formula)

An actor may hold a direct grant, act under an assignment or operate a separate automated account.
Determine which account authenticated, what the client can request and who granted authority on
the exact resource. A page link, role label or review cannot answer those questions by itself.

## Effective permission

The verified token selects the authenticated actor, client and any general delegating principal.
A publishing command can select a different public author only through a scoped assignment.
A principal creates an assignment binding actor and validity. Its canonical reference is
`urn:rezics:request:<principal-uuid>:<request-uuid>`. Attribution identifies actor, third-party client, delegator
when present and the native operator marking for automation. Delegation does not impersonate the principal.

`effective permission = actor grants ∩ current client-consented scopes ∩ principal grants (if delegated)`.

Each operand can deny independently. Unknown actions and missing evidence deny. Native resource,
time, suspension, revocation and fence floors still apply. An anonymous public read remains subject to
the resource, catalogue and applicable denials. A narrower token cannot remove public visibility.
Do not add a baseline allowance or combine old and new decisions with an OR.

Use supported Access preparations. Kernel Content and worker `createWorkerAuthorization` use the same
Realm-aware wrapper. Native policy uses [authorization time](#time) and the declared deadline fact.
The separate `live` check protects read freshness. Grant acceptance uses Auth-issued assignment tokens
and checks both grant and revocation with the same bearer. Own-account authority must remain explicit
in advice. Native grant clients register scopes from the installed action catalogue, including internal
actions a delegated role needs. Mounted HTTP actions alone cannot define that scope ceiling.

[Native Access][access] owns evidence preparation, authoritative time, replay, deadlines, currentness,
resource denials and bounded permission operands. [Kernel commands][command] own receipts and execution.
[History and Work](../../../services/kernel/src/history/README.md) own durable execution. Restore the original
initiating identity and check its current authority for new person-attributed effects. Mechanical completion
of an already committed platform decision stays limited to that work. A receipt or approval never grants
lasting access to a private result.

Authorize before receipt lookup. Keep request deadlines fixed, bind exact client and delegation digests
and retain the replay restrictions after an actor removes its own authority. Keep cleanup continuations
bounded. Revoked callers cannot read a stored result or repeat an effect. Exhausted deadlines, pool waits,
connections and transaction retries retain retryable HTTP 503 responses. Unavailability permits no action.

## Grants and creation

Authorize creation on the existing parent at command time T. Ordinary active-account creation uses
a standing parent grant to `active_accounts`. Each declared new insertion initializes its type-defined
roles exactly once. A manifest admits up to 16 resources in one partition. Missing initialization rolls
back the operation. Replay initializes none. Creator ownership uses role IDs. Communal templates can be
empty.

The platform root is Global, route `0`, ID `00000000-0000-8000-8000-000000000000`. Deployment bootstrap
installs an explicitly named active human as its first governance holder with a one-time marker and audit.
Later grants use the permission formula. The `globalReach` array in
[platform-governance.json](../../../services/kernel/src/access/platform-governance.json) determines
which actions may use the same action held on Global when the target check denies. Each command
audits that use. [Access](../../../services/kernel/src/access/authorization-contract.md#platform-governance-reach)
owns evaluation and the additional [Realm restoration checks](../../../services/kernel/src/community/docs/erasure.md#realm-removal-and-binding-fences)
belong to Community.

The original Accounts design limited this exception to `moderation:takedown`,
`moderation:read_reports`, `post:delete`, `media:delete` and `access:grant`. The installed list
also permits `realm:restore`. Never infer reach from a role name, another action or the historical list.

Grantors need `access:grant` and cannot grant actions they lack. Renouncing one’s own direct grant can
omit `access:grant` only when client scopes cover every revoked action. Group and other-account grants
have no exception.

### Recover an uncertain grant

The [resource access route](../../../apps/web/src/accounts/resource-access/README.md#review-and-return)
uses only Accounts’ public resource data and recovery visits and Content’s post-command session
source. The route owns recovery navigation. The session source owns the retained command. Use that
one session observer.

Retain the original caller and transport through departure and return. Only explicit retry may resend
the command. Replacing the session retires callbacks and private observations. Never use the replacement
session for an earlier command.

Only the exact original response can settle an uncertain write. A later refusal or a grant or profile
readback cannot settle it. A 2xx grant response acknowledges the write only if the body matches the
submitted resource, subject, actions or role, and validity. After acknowledgement, recover a failed read
without repeating the write. Scope registration, current consent, resource grants and recovery of a
previous command remain separate checks.

Only a problem code or type of `preparing` means preparation. The other problem form,
`dependency_unavailable`, remains unavailable.

## Shared publishing

An account can have several contributors. An owner grants publishing access to an individual Actor,
a specific organization role or an automated Actor. The contributor always signs in with its own
credentials. The author account owns the published content. Public attribution includes a delegate
marker. Private command evidence retains the actual executor, client and assignment reference.

Each grant names one publication place and permits starting discussions, replying or both. A grant
limited to one Thread only permits replies. Grants expire within 366 days. Revocation affects new
actions, including queued work at its next attempt. It leaves earlier Posts intact. An organization
recipient is the exact current role, so an owner and a member can have different permissions.
Each assignment stands on its own. Ending one grant leaves others in force.

A publishing reference selects an assignment for one Content command. It cannot open a session,
issue an assignment bearer, transfer account management or authorize another grant. The executor
needs the relevant client scope. Both the public author and the executor must pass the live posting
policy. A direct automated recipient requires review of its operator. A change to the operator
relationship of either Actor invalidates the assignment. Telegram adds a private one-time pairing
step before enabling the selected automated Actor.

Keep software identity in the semantic graph. An automated Actor's `schema:SoftwareApplication`
Subject can describe the software. A `rezics:clientOf` statement relates a software Subject to
a [platform](../catalogue/media.md#browse-a-distribution-platform). A public entry, verified identity,
OAuth client registration or Telegram membership alone grants no publishing authority.

[Give and use access](../../products/community/posts.md#publish-for-another-account) ·
[Access contracts](../../../services/kernel/src/access/publishing-contract.md#publishing-grants) ·
[Automated publisher setup](../../../packages/client/README.md#automated-publisher-setup)

## Platform gates

Every mounted route declares `x-exposure: public` or `gate:<group>`. Composition refuses missing or invalid
declarations. Groups use feature names matching `^[a-z][a-z_]{0,62}$`, excluding `any`, `open` and `close`.
An ordinary closed group needs `gate:<group>` or `gate:any` on the Global Context for both actor and optional principal,
within the route action's client scope. Anonymous and ungranted callers receive the same `403 platform_closed`
before domain reads. See [declaration.ts][gate-declaration], [admission.ts][gate-admission] and
[Platform gates][gates].

Ordinary grants administer gate access. On Global, `gate:any` covers delegation of individual gates.
Grant-only groups require an explicit account grant for entry and cannot open to the public. Opening or
closing a group changes temporal catalogue data through idempotent
`POST /v1/platform/exposure/{group}:open` or `:close`, authorized by `exposure:open` or `exposure:close`.
Gate state is read at each request's T without caching. Organization creation also uses the `organizations`
group through the internal admission port. Deletion is never gated. See [gate routes][gate-routes],
[gate catalogue][gate-catalogue] and [account operation transport][account-transport].

The hosted [Vault](../vault.md) beta requires an active, unfenced actor with a current direct `gate:vault`
grant on Global. A staff role, `gate:any`, group membership and a platform opening give no Vault access.
Revoking the grant stops future hosted use. Regranting or raising the authentication floor requires fresh
pairing. The gate has no effect on local unlock or offline use. See
[hosted Vault administration](../../../services/kernel/src/access/gates/README.md#hosted-vault).

The [Platform administration page](../../../apps/auth/home.md#platform-administration) on the Account origin
lets a human who currently holds the direct Global `platform.governance` role verify with a passkey, review
one account, change product admission and inspect recorded operator activity. The role allows management.
The [Realm pilot](../community/realm-classification.md#change-a-classification) uses this dedicated profile to
grant discussion classification and book label access separately. The default Website session lacks
these grant actions. [Platform Agent](../../../services/kernel/src/access/gates/README.md#platform-agent)
and Economy are separate grants. Withdrawing Platform Agent leaves Wallet access unchanged.
A governor still needs a direct grant to use each grant-only product. The page cannot install or transfer
the governance role. [Native authority and data limits](../../../services/kernel/src/access/management-contract.md#platform-administration)

After a recorded open or close the reviewer can explicitly select another operation during the same
visit. Until then, show the previous operation and receipt. A failed current-state readback requires a
reload before another review. Keep an unknown command bound to its original group, action, key, body
and retry continuation.

A local `WEBSITE_CONFIGURATION_FILE` sets the registered and requested scope ceiling. Mounted composition
supplies a default only when no artifact is selected. Reconfiguration never expands an existing session or
refresh grant. The operator signs in again for new consent.

OpenAPI and `visibleOperations(viewer)` omit inaccessible operations. Any MCP tool list must use the same
port. `GET /v1/platform/exposure` returns only sorted admitted mounted groups with `no-store`. Absence
means closed without revealing inaccessible group names. See [visibility][gate-visibility],
[admitted groups][gate-groups] and [platform gates][gates].

Accounts owns local persona, `seed.env` and exposure composition. Within `task seed:dev`/`task dev:persona`, showcase
setup opens required closed groups through existing platform commands, including POST Search `search` and
`search_advanced`. Failure stops setup with the native error and retry task. Production defaults, native checks and
deferred public scope remain unchanged. Local opening does not admit production operations.

## Time

One trusted [Kernel clock][clock] supplies authoritative T for command attempts and non-command Access
checks. Production uses the system clock without request overrides. Grants, role assignments, memberships
and denials use native `tstzrange` validity at T with `WITHOUT OVERLAPS`. Expiry holds even before cleanup.
[Validity SQL][permission-time] · [Schema][schema] · [Evaluator time][access-time]

[Permission SQL][permission-sql] returns one `deadlineLive` column for the deadline operand alongside
statement-level `live`. Native policy and scalar, explicit and batch deadline decisions use only
`deadlineLive`. Transport checks `live` independently for statement freshness. The compiled SQL projection
supplies the Access deadline fact and the native projection byte bound includes both fields.

Bearer credentials originate outside Kernel. Use wall time for `iat`, `exp` and every bearer-expiry
comparison. Kernel-issued approvals, operator openings, registration proofs, capabilities and cursors
use T. Each identity’s expiry keeps its issuing clock. At a clock boundary, transfer the remaining
duration and reconstruct the deadline on the receiving clock. Never compare foreign instants. An
approval capped by a bearer stores the remaining bearer lifetime in Kernel time.

This separation is incomplete. [Authentication][authenticate] and [Access composition][access-index] still
use the injected Kernel clock for bearer verification. [Approved identity][approved-identity] and
[workflow approvals][approvals] retain absolute JWT expiry. [Operator credential opening][operator]
also caps Kernel expiry with an absolute bearer instant.

Request and evidence deadlines are real-time budgets. Database guards use the database clock and
remaining duration separately from T. Retries retain the fixed request deadline.
[Request deadlines][deadline] · [Permission checks][permission] · [Unavailability][unavailable]

## Write rate limits

Write admission is a shared pipeline stage, using account class × operation family. Ordinary writes spend one
unit and bounded request batches reserve their units once. Durable chunks restore their initiating identity and
spend once per immutable chunk index, without charging an exact retry twice. Authentication, gates and
authorization remain required even with rate budget. See [write-rate-stage.ts][rate-stage],
[write-rate.ts][rate], [write-rate-budgets.ts][rate-budgets] and [Write rate][access-rate].

Store counters and chunk ledgers as partitioned `UNLOGGED` data. Route authenticated traffic by
account and anonymous traffic by identity digest. Counters are local to their partitions. A crash or
partition movement may reset budgets. A standalone spend holds the authenticated account’s deletion
barrier through commit and may defer the WAL flush for that tuple lock. A spend on a caller-owned
transaction inherits its durability setting. Bounded expiry retains the 48-hour cleanup grace. A spent budget returns 429
with `Retry-After`. Unavailable limiting fails closed as retryable 503. See [write-rate-counter.sql][rate-sql],
[write-rate-expiry.ts][rate-expiry], [write-rate-stage.ts][rate-stage] and [Durable bulk][access-bulk].

Auth separately limits login, recovery and step-up attempts with native Better Auth rate limiting backed by
atomic `UNLOGGED` counters, and guards signup/recovery with Turnstile. Those controls do not replace kernel write
budgets. See [rate-limit.ts][auth-rate], [turnstile.ts][turnstile] and [Auth host][auth-host-source].

[Gate acceptance](../../areas/accounts/authority.md#platform-gates) · [Client consent](clients.md#importer-and-account-wide-consent)

[access]: ../../../services/kernel/src/access/README.md
[schema]: ../../../services/kernel/db/access/schema.sql
[authenticate]: ../../../services/kernel/src/access/authenticate.ts
[operator]: ../../../services/kernel/src/access/operator.ts
[permission]: ../../../services/kernel/src/access/permission.ts
[approvals]: ../../../services/kernel/src/access/workflow-approvals.ts
[command]: ../../../services/kernel/src/command/command.ts
[permission-sql]: ../../../services/kernel/src/access/permission-check.sql
[access-index]: ../../../services/kernel/src/access/index.ts
[unavailable]: ../../../services/kernel/src/access/unavailable.ts
[auth-host-source]: ../../../services/auth/src/host.ts
[gate-declaration]: ../../../services/kernel/src/access/gates/declaration.ts
[gate-admission]: ../../../services/kernel/src/access/gates/admission.ts
[gates]: ../../../services/kernel/src/access/gates/README.md
[gate-routes]: ../../../services/kernel/src/access/gates/routes.ts
[gate-catalogue]: ../../../services/kernel/src/access/gates/catalogue.ts
[account-transport]: ../../../services/auth/src/account-operations-transport.ts
[gate-visibility]: ../../../services/kernel/src/access/gates/visibility.ts
[gate-groups]: ../../../services/kernel/src/access/gates/admitted-groups-route.ts
[clock]: ../../../services/kernel/src/clock.ts
[permission-time]: ../../../services/kernel/src/access/permission-time.sql
[approved-identity]: ../../../services/kernel/src/access/approved-identity.ts
[deadline]: ../../../services/kernel/src/request/deadline.ts
[rate-stage]: ../../../services/kernel/src/access/write-rate-stage.ts
[rate]: ../../../services/kernel/src/access/write-rate.ts
[rate-budgets]: ../../../services/kernel/src/access/write-rate-budgets.ts
[rate-sql]: ../../../services/kernel/src/access/write-rate-counter.sql
[rate-expiry]: ../../../services/kernel/src/access/write-rate-expiry.ts
[auth-rate]: ../../../services/auth/src/rate-limit.ts
[turnstile]: ../../../services/auth/src/turnstile.ts
[access-time]: ../../../services/kernel/src/access/authorization-contract.md#evaluator-time
[access-rate]: ../../../services/kernel/src/access/authentication-contract.md#write-rate
[access-bulk]: ../../../services/kernel/src/access/authentication-contract.md#durable-bulk
