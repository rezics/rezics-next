# Configure identity and bootstrap governance

Start with [Auth](../../auth/README.md) for identity issuance and [Access](../src/access/README.md) for
Kernel permissions. Neither signing in nor opening an exposure group grants a resource action.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Verify bearer tokens

The HTTP host reads `AUTH_ISSUER` (Auth's canonical origin), `AUTH_AUDIENCE` (the API's
HTTPS URL) and `AUTH_JWKS_URL` (the public JWKS URL on the exact issuer origin).
It can start without these settings and serve anonymous requests,
but refuses every bearer token. Production `AUTH_AUDIENCE` is fixed to `https://api.rezics.com` (no trailing
slash), shared with Auth and RFC8707 website resource parameters; tests use `https://api.rezics.test`.

Issuers require HTTPS except for canonical HTTP origins on exactly `127.0.0.1`,
`localhost` or `[::1]`, including the configured port. Issuers have no userinfo,
path, trailing slash, query or fragment. Numeric aliases, suffix tricks, other
private/LAN addresses and `0.0.0.0` are rejected. HTTP public JWKS is permitted
only for an approved HTTP issuer on the exact same origin and port, with no
userinfo, query or fragment. A second loopback port is not an allowed JWKS identity.
Local stacks can set `REZICS_LOCAL_STACK_NATIVE_ORIGIN` to native Auth's loopback origin.
The [local transport](../src/access/membership-work-config.ts) forwards only the configured issuer's
JWKS request to that origin's `/.well-known/jwks.json`. Its device-status transport accepts only
the exact issuer device-status POST and rejects redirects. HTTPS issuers ignore the override.
Token issuer identity includes the port. Request
Host headers do not configure it. The API audience remains HTTPS, including for
local issuers: `https://api.rezics.com` in production without a trailing slash,
and `https://api.rezics.test` in tests. Verification still uses standard JOSE,
cached public keys and current account state, epoch floor and fence checks;
failures retain the `invalid_token` response.

## First governance grant

An operator with deployment database access can grant platform governance to one named active
human account. Provision `DATABASE_URL` and `KERNEL_RECEIPT_KEYS` in the secure environment,
then run the [bootstrap CLI](../scripts/bootstrap-governance.ts) from the repository root with the
account's canonical routed UUID in `ACCOUNT_ID`.

```sh
bun services/kernel/scripts/bootstrap-governance.ts --account "$ACCOUNT_ID"
```

`DATABASE_URL` must name the migrated deployment database, including its seeded Global Context at route 0,
`00000000-0000-8000-8000-000000000000`. Standing-parent installation writes ordinary receipts,
so use the same dedicated `KERNEL_RECEIPT_KEYS` ring as the HTTP and worker processes. The command registers
Reylo before dynamically importing
SQL-bearing code, then installs native History and binds that ring the same way as server and worker, so the root
invocation needs neither a preload flag nor the kernel workspace's Bun configuration.
Malformed arguments fail before database access. Missing, pending, suspended, deleted, organization, automated
and authentication-fenced accounts refuse. No HTTP route, Auth signing key or first-user inference participates.

The native Global-partition command commits a durable one-time marker, one ordinary `platform.governance`
resource role grant and one `com.rezics.access.governance.bootstrapped.v1` audit/outbox event together.
The audit records only the governance account, Global resource and role. A repeat with the same
eligible account skips that grant. A different account is refused. The marker survives revocation,
so rerunning the command cannot restore rights. Concurrent invocations choose one winner.
A failed commit in this transaction leaves none of these effects.

A second durable command installs the standing parent grant for `organization:create`.
[Bootstrap](../src/access/bootstrap-governance.ts) rechecks the operator and the ordinary delegation
authority. If this stage fails after the marker commits, the first grant remains. Resolve the cause
and repeat with the original eligible account to resume installation. A completed standing parent
is left alone. A unique-key race can re-enter each stage up to three attempts in total.

The role expands from `src/access/platform-governance.json`, intersected once at app composition with its trusted
mounted action catalogue. Missing modules contribute no callable actions. All other role validation stays strict.
Later delegation and revocation use ordinary grant commands: the grantor needs management and every delegated
action on Global, with actual client scopes as a separate ceiling. Governance grants imply no rights on other
resources, including resources owned by that person or routed to the same partition.

Complete account activation and Auth credential setup before bootstrap. Provisioning must
carry the pending receipt metadata from registration through lifecycle activation. The generic
`createAuthBindings` identity approval alone cannot provide it. The operator command consumes
an active human account and never runs public registration.

### Growth evidence

With `R = N + U*t + M`, the first command reads the exact named account on its anchor at the native
attempt's authoritative time, releases that connection, then seeks the existing Global row and marker key.
First installation changes one marker, one role row and one audit event, plus the normal partition fence.
A no-op or refusal at the marker writes no receipt, grant, fence or event in this stage. Rows and
statements are constant. Native index buffers are `O(log R)`. Role expansion is bounded by the explicit action data at composition and
creates no per-action governance rows. There is no account scan or cross-partition transaction.

The [growth fixture](../test/access/growth-bootstrap-governance.test.ts) grows accounts, contexts,
unrelated Global grants, receipts, same-account receipt history and outbox history at 1×, 8× and
64× with fixed actions. It checks the native command and a fresh CLI process separately. Both
expect 12 operation statements for first installation, 10 for the same account and 3 for refusal.
Account reads are four for first installation or repeat and one for refusal. Catalogue validation
is counted separately. The checks use native `auto_explain` for constant examined rows and
statements and logarithmic shared buffers, without timing bounds or planner forcing.

The earlier figures recorded in the README at `e26bb4fbe7fde` were 5 and 3 statements in process
and 9 and 5 from the CLI for first installation and a no-op or refusal, respectively. They grouped
the last two cases and predate the current two-command accounting.

## Current consent

[Access](../src/access/auth-consent.ts) reads the optional consent group with
`readAuthConsentConfig(env)`. Supply `KERNEL_AUTH_CONSENT_URL` as the exact private HTTPS
`/internal/v1/consents:read` endpoint with `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`.
The shared `KERNEL_ROUTE_KEY` binds imported source tuples separately.

The module exports `CurrentConsentReader` and
`createAuthConsentReader({ url, serviceTokenId, serviceTokenSecret, fetch? })`. The reader takes
its configuration directly, sends the `CF-Access-Client-Id` and `CF-Access-Client-Secret` headers
and disables redirects. Only the injected reader also allows literal loopback HTTP for tests.

Call the reader with `{ actorAccountId, clientId, deadline }` only for durable
person-attributed steps. Inject this port into the restorer when composing that
workflow. Each invocation reads Auth's current fact at Auth's native instant;
the existing Access clock and evaluator T retain their meaning. Ordinary
`requestJSON` does not call this port. Kernel receives no Auth database
credentials, provider keys, cookies or session/introspection capability.

A successful response contains only the requested identities and bounded scopes. Missing,
malformed or foreign-identity responses grant no authority. The reader can return `null` or
propagate an Access availability error, including deadline expiry. Fetch and bounded body
consumption share the caller's deadline. Never expose service tokens or raw transport errors.
Responses are not retained as durable authority. Each invocation adds one bounded request and
response plus Auth's exact consent/client/coverage/reduction SQL statement, fixed rows and `O(log R)`
blocks. The Auth native growth probe retains its SQL and plans in
`.temp/current-consent-growth.json`; later durable Access growth checks must
include this Auth probe as well.

The standalone [worker Auth transport](../src/composition/work-auth-transport.ts) also uses
this private origin for `/internal/v1/session-revocations:resume`. It forwards only the committed
account and operation key, requires HTTP 204 with a matching delivery ID and allows 15 seconds.
Without that channel or an injected trusted workflow, the worker cannot acknowledge delivery.
