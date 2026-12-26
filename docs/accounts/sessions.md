# Sessions, suspension and deletion

[Account rules](../accounts.md) · [Security and sessions](../../apps/auth/README.md#security) ·
[Get your data before leaving](../products/platform/accounts.md#get-your-data-before-leaving)

A session names one actor. To diagnose a refusal, check the session, the account’s authentication
floor and any current fence. For a valid bearer, [Access](access.md#effective-permission)
still checks the requested resource. For a third-party sign-in, see [client consent](clients.md).

## Session and token identity

After an operator opening, continuing to Web starts ordinary sign-in renewal at the configured website
origin. The website receives the newly selected actor through its usual Auth exchange. Navigation carries
no management command or approval.

Delegation never impersonates another account. `requested_by` identifies a verified assignment.
The `act` claim is reserved for RFC 8693 exchange. [Auth][auth-service] and the [Kernel verifier][authenticate]
reject it. CIBA and token exchange remain unsupported. Signing in with an account-owned key yields a
short-lived token. The first-party [Launcher](clients.md#launcher-device-authorization) uses
cross-device approval. See the [public HTTP contract][auth-http].

Access tokens are ES256 JWTs with `typ: at+jwt` and a `kid`, issued for exactly five minutes. Claims are `iss`,
`aud`, `sub = account_id`, `client_id`, space-separated `scope`, `authn_epoch`, `iat`, `exp`, `auth_time`, `amr`
and optional `requested_by`. The production resource identifier and audience are exactly
`https://api.rezics.com`, without a trailing slash. The website sends that resource on authorization, code
exchange and refresh. Tests use `https://api.rezics.test`. No profile, email, birth date or bearer session secret
belongs in a token. See [signing.ts][signing], [website.ts][website] and [Kernel claim and verification contract][auth-claims].

Kernel checks the issuer, audience, signature, methods and lifetime locally against Auth’s cached public
JWKS. It then reads the actor’s anchored account row once for authentication and rejects inactive, fenced
or below-floor identities. A request never introspects Auth or looks up consent there. Principal and command
freshness checks supply additional authorization evidence.

On a [local walk stack](../development/local-stack.md#walk-stacks), keep the JWKS URL on the issuer
origin. The native Auth port only transports that document. A second loopback port cannot serve as
the JWKS identity. See
[authentication][authenticate] and [command admission][command-admission].

## Website sign-in and renewal

The confidential first-party client `rezics-website` uses authorization code, PKCE S256 and
`private_key_jwt`. Its Worker holds the private key and all access, refresh and ID tokens in a
server-side session. The browser holds the session cookie. Use the scope-empty `login` client and
the confidential code exchange for a website bearer. Native `/signin` never authenticates
`rezics-website`.

Media reservation and completion use the uploader’s token and that website client. Only the website
can receive `media:complete`. Completion must match the reservation’s uploader and container.
[Website client][auth-website] · [Web routes][web-session-routes] · [Session storage][web-session-store] ·
[Media routes][media-routes]

Refresh rotation is serialized per family across processes. Reuse permanently revokes that family,
including a child racing with replay, and triggers Access invalidation. The approved provider patch
uses an exact family key. Bounded cleanup never revives a revoked or missing family. See
[website.ts][website], the [provider patch][refresh-patch] and [refresh families][auth-refresh] for
the defect, two-process probe and removal condition.

## Issuer and host boundaries

Auth is the OIDC issuer at `auth.rezics.com`. Its signing keys and database credentials stay out of
Kernel and clients. Login, consent and security pages belong to Auth. Main-site settings use the
website BFF. Cookie caching stays disabled so that a cached cookie cannot bypass revocation.
[Issuer][issuer] · [Better Auth][better-auth] · [Native host][auth-host]

Deployment binds the installed `/auth/callback` and sign-out return to canonical website origins through
`createAuthDeployment`. It requires the native challenge and private recovery-delivery adapters, registers the
catalogue-derived website ceiling and starts the native host before publishing Auth/Web configuration. Security
uses the same catalogue for its response bounds. Configured website scopes do not enlarge existing sessions.
Startup client matching observes the current registration under its existing native lock. A concurrent insertion
receives the same exact-match decision, and refused matches leave no pending consent transition.

Serve the wrapped `handler` from `createAuthHost` for approved same-host account operations. Supply
the native approval and admission ports and the owned Auth pool lifetime. Serving only
`service.handler` omits that transport. Missing bindings stay unavailable.

The fixed `rezics-auth-account-operations` client has two profiles, `organization:create` and
`account:delete`, with their deduplicated union as its ceiling. Login stays scope-empty. Website scopes
cannot expand it. The initiating account, operation key and body and normal confirmation survive
step-up and bind to fresh approval. The [client inventory](../../services/auth/README.md#security-and-deletion-preflight-inventory)
and [developer console](../../apps/auth/developers.md) have dedicated transports. Other operations need
their own adopted page transport. A native method or descriptor alone cannot establish a browser flow.
The [Accounts and Auth study](../research/accounts-design-accounts-auth-deletion.md) records the gaps at
the time of review.

Auth runs bounded session, verification, key and consent-erasure maintenance in its own process and DBOS
system schema. Kernel modules share the Kernel worker without receiving Auth database credentials or
a separate maintenance RPC. [Host][auth-host-source] and [maintenance][auth-maintenance] implement the
Auth boundary. The [website maintenance adapter][website-maintenance] still targets Kernel worker
composition for protocol expiry.

## Suspension, takeover and deletion

Suspension and session revocation use Access first. Advance the epoch floor and commit the fence and
receipt before Auth revokes sessions and refresh authority. Revocation requires a fresh action by the
subject or a governance action on the Global Context. If Auth fails, return `revocation-failed` and keep
the committed fence. Takeover or recovery installs credentials against the exact receipt. Only trusted
new-establishment proof clears that fence. Reinstatement never lowers the floor or restores old sessions.
[Session revocation][access-revocation] · [Revocation command][session-revocation] · [Suspension][suspension] ·
[Auth barriers][auth-barriers] · [Recovery completion][recovery-completion]

### Which response applies?

| Observation | Response |
| --- | --- |
| Missing bearer on a protected request | HTTP 401 `authentication_required` |
| Invalid or below-floor token, fenced, deleted or unknown account | HTTP 401 `invalid_credentials` with `WWW-Authenticate: Bearer error="invalid_token"` |
| Bearer issued before suspension | The same HTTP 401 on every route, even after reinstatement |
| Correct password while suspended | HTTP 403 `ACCOUNT_SUSPENDED` without a session |
| Command preparation finds the actor suspended after authentication | The same HTTP 401 invalid-token challenge before any effect or receipt |
| Otherwise valid bearer at or above the floor for an unfenced suspended account | HTTP 403 `account_suspended`, “Account Suspended”, `retryable: false`, no `WWW-Authenticate` |

Auth issues tokens only for active accounts. A fresh sign-in after reinstatement works. The last
row is a defensive case that native suspension and issuance cannot create. Its effect status is
`not_applicable` for `GET`, `HEAD`, `OPTIONS` and read actions ending in `:read`, and `not_applied`
otherwise. It has no per-operation OpenAPI response or native persona. Other account changes
retain their current denial, check order and single anchored authentication read.

### Close an account

[Account erasure](../deletion.md#account-erasure) is final at fresh confirmation. Type the current handle
after NFC and case folding. Handleless accounts skip that field. Resolve operated-account responsibilities
and organization ownership constraints before the barrier. Statutory erasure requests remain independent.
See [Realm transitions](memberships.md#realms-and-spaces-boundary) and
[operator transfers](management.md#transfer-control).

Bounded durable work purges private data. The [public identity](identity.md#public-identity)
tombstone keeps only `{ id, state, kind }`. Retained contributions use a deletion label without an
account ID. Expired cleanup cannot restore identity or release a hold. [Auth consent erasure][consent-erasure]
removes consent after the access-token lifetime. See [lifecycle][lifecycle], [account workflows][account-workflows]
and [Access deletion policy][access-deletion].

Immediate refusal, native Auth proof, minimization of shared copies, closure across the eleven owners
and external or backup disposition are separate claims. Native consumer proof may retire after durable
copy handoff before shared history’s global acknowledgement. Global completion still requires that
acknowledgement and every applicable owner. Receipt-key, preference-copy and shared-history producers
retain that dependency order. [Evidence and unresolved custody](../research/accounts-design-accounts-auth-deletion.md)

Preserve the original source obligation, version, instant T, captured epoch floor, applicability and
310-second consent due time across retry and restore. A new local receipt or restored timestamp cannot
renew the delay or authority. [External custody](../../services/auth/src/external-custody-contract.md)
owns disposition. Its restore-source tuple, feed and receiving-copy APIs remain missing. Isolate
restored generations until current native and external replay admits them. Local absence, enqueue,
TTL, callback success and coordinator completion cannot independently prove external or backup erasure.

## Native Auth metadata privacy

[Auth's native metadata contract](../../services/auth/src/metadata-privacy-contract.md) owns client contacts,
client/resource free fields and private creation-record custody. A client owner is one party, never evidence
that no other person occurs. Personal writes require the actual source-approved subject and current native
actor, acting human, operator, delegated principal and issuer-client context before any copy is created.
JSON, email, handle and ciphertext inspection cannot establish those roles. These attribution fields grant
no permission, scope or credential authority.

Auth adopts whole-field purge of unclassifiable historical free metadata, after any actual consumer retires.
Unknown creation/release witnesses remain safely pending. Encryption and expired credentials do not prove
consumer retirement. Native discovery uses role-first indexes and existing Auth erasure progress. Shared
copy handoff and the original delayed-consent lifecycle remain required. The contract labels its concrete
schema/caller proposal and missing owning interfaces explicitly. It adds no runtime personal metadata API,
retention exception or completion flag. Existing client registration and the dedicated two-scope Auth page
operation client retain their exact party/scope-set contract.

[Credentials and recovery](sign-in.md) · [Account deletion acceptance](../areas/accounts.capabilities.md#terminal-erasure)

[lifecycle]: ../../services/kernel/src/access/lifecycle.ts
[authenticate]: ../../services/kernel/src/access/authenticate.ts
[account-workflows]: ../../services/auth/src/account-workflows.ts
[suspension]: ../../services/kernel/src/access/suspension.ts
[auth-service]: ../../services/auth/src/service.ts
[better-auth]: ../../services/auth/src/better-auth.ts
[website]: ../../services/auth/src/website.ts
[auth-barriers]: ../../services/kernel/src/access/auth-barriers.ts
[signing]: ../../services/auth/src/signing.ts
[command-admission]: ../../services/kernel/src/access/command-admission.ts
[refresh-patch]: ../../patches/@better-auth%252Foauth-provider@1.8.0-beta.13.patch
[web-session-routes]: ../../apps/web/src/session/routes.ts
[web-session-store]: ../../apps/web/src/session/store.ts
[media-routes]: ../../services/kernel/src/content/media-routes.ts
[issuer]: ../../services/auth/src/issuer.ts
[auth-host-source]: ../../services/auth/src/host.ts
[auth-maintenance]: ../../services/auth/src/maintenance.ts
[website-maintenance]: ../../services/auth/src/website-maintenance.ts
[session-revocation]: ../../services/kernel/src/access/session-revocation.ts
[recovery-completion]: ../../services/kernel/src/access/recovery-completion.ts
[consent-erasure]: ../../services/auth/src/consent-erasure.ts
[access-revocation]: ../../services/kernel/src/access/README.md#session-revocation
[access-deletion]: ../../services/kernel/src/access/README.md#account-deletion-policy
[auth-claims]: ../../services/auth/README.md#kernel-claim-and-verification-contract
[auth-http]: ../../services/auth/README.md#public-http-contract
[auth-refresh]: ../../services/auth/README.md#refresh-families-provider-patch
[auth-website]: ../../services/auth/README.md#website-client
[auth-host]: ../../services/auth/README.md#ordinary-native-host-assembly
