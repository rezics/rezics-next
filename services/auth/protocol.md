# Expose the issuer and verify access tokens

[Auth service](README.md) · [`service`](src/service.ts) · [`issuer`](src/issuer.ts) · [`signing`](src/signing.ts) · [`kernel-access`](src/kernel-access.ts)

Keep session cookies on the issuer. Kernel receives only verified credentials and checks current authority for the requested action. [Website](website.md), [Device](device-authorization.md) and [Connect](connect.md) each define their own protocol profile.

## Public HTTP contract

Expose only `service.handler`. Do not mount a raw Better Auth instance. The
wrapper does not forward arbitrary paths. Better Auth email signup is also
disabled, and its session creation hook requires a private per-request context
that the wrapper installs only after password proof, key proof, a verified
[linked sign-in](sign-in.md#linked-sign-in-providers) or a consumed Access authorization. Approved Launcher redemption installs the same kind of private context with the
verified human session's authentication evidence. The private Better Auth plugin endpoint uses
`internalAdapter.createSession` and `setSessionCookie`; mounting it directly still
cannot establish a session without this private context.

Browser JSON POST requests require the configured issuer `Origin`. The default body ceiling is 16 KiB.
Check the [installation](sign-in.md#installation-and-approval) and [account execution](automation.md#operated-actor-creation-transport)
limits for larger requests. The latter uses `max(16384, automatedAccountOperationRequestByteBudgets.execute)`.
The OAuth endpoints accept bounded form requests. Unknown fields and query parameters are rejected. Better Auth's
secure, HttpOnly, SameSite cookies remain on the issuer origin. The reverse proxy
must preserve that origin and sanitize forwarded client-IP headers used by
Better Auth. Host consent UI must show the selected client and scopes explicitly.

| Method and path | Input / result |
| --- | --- |
| `POST /signin` | `{ email, password, client_id, scope: string[] }` or `{ account_id, password, client_id, scope: string[] }`. The final response supplies `SessionProof` and the session cookie after credential, Access and consent checks. Successful sign-in replaces a presented valid session. An HTTP 202 needs [challenge completion](sign-in.md#passkeys-and-credential-freshness) |
| `POST /signin/key` | `{ account_id, assertion, client_id, scope: string[] }`; verifies an owned `private_key_jwt` and returns a native session |
| `POST /recovery/start` | `{ email, continuation?: "website" }`. Returns `200` `{ success: true }` for every well-formed request without waiting for lookup, Access or delivery. Detached delivery sends at most one link per account per 60 seconds, and only to a current active human |
| `POST /recovery/complete` | `{ account_id, token, new_password }`; consumes the epoch-bound proof and invalidates through Access before native reset |
| `GET /session` | Cookie; returns only `SessionProof`, with a database session read and current Access/consent validation |
| `GET /registration-page` | Auth workflow host only; one current-session read plus native registration requirements and available actions, `no-store`; reports registration unavailable when Siteverify is not configured and returns 503 when the read dependency is unavailable. This is page advice, not permission to submit |
| `POST /token` | Cookie and `{ requested_by?: string }`; returns `{ access_token, token_type: "Bearer", expires_in: 300 }` |
| `GET /consent/<client_id>` | Cookie and optional single `scope` query; returns a private no-store projection `{ client_id, display_name, scopes, requested, granted, pending_reduction, acting_account, decisions }` for a covered third-party client. Revalidates the admitted human and registered client while reading exact consent; 400 for malformed/extra query parameters, 401 for an invalid human session, 404 for unknown, first-party, uncovered or reducing clients |
| `GET /sessions` | Cookie; returns `{ sessions: [{ id, client_id, client_display_name, created_at, expires_at, user_agent, current, device? }] }`, only this person's unexpired sessions, newest first, at most 64; IDs are opaque native row IDs, never cookie tokens |
| `POST /sessions/revoke` | Cookie and `{ session_id }`; deletes an own session and returns `{}` without step-up; clears cookies when revoking the current session; unknown or foreign IDs return 404 without mutation |
| `POST /consent` | Cookie and `{ client_id, scope: string[] }`; explicitly replaces this actor's third-party consent. Review-bound approval may also send `{ reviewed_account_id, reviewed_scopes, reviewed_requested }`; it returns the closed `{ account_id, client_id, requested, scope }` acknowledgement. A stale account/grant/request returns 409 `stale_review` before mutation or a reduction barrier. Existing callers without `reviewed_account_id` retain the exact `{ client_id, scope }` response and replacement behavior |
| `POST /signout` | Cookie and `{}`; Better Auth deletes the session and clears its cookie |
| `POST /account-operations/approve` | Host only. Supply the session cookie and `{ operationKey, operation }` without `authorization`. Management calls bind the initiating `accountId`. Approval requires authentication within 600 seconds (401 `step_up_required`) and checks the `organizations` gate for organization creation (403 `platform_closed`). The response is `{ reference, expiresAt }` |
| `POST /account-operations/execute` | Host only. Supply the same caller, descriptor and key plus `reference`, `acceptance` for a co-approved transfer or the required deletion `confirmation`. Return the original authorized result on exact replay. Transfer acceptance is approve-only. Use [session opening](automation.md#operated-actor-session-opening-transport) for `opening` |
| `GET /.well-known/jwks.json` | Public `PublicJwks`, containing only ES256 verification material |

The [Website endpoint list](website.md#endpoints) covers the confidential OAuth and OIDC client.
Unrecognized routes, including `/api/auth/*` and raw password recovery, are
unavailable. Public signup is exposed only by the account-workflow host.
`POST /recovery/start` accepts an email and does not disclose
whether delivery occurred; automated accounts receive no mail. Failure responses
expose only `authentication_denied`, never credential or Access details.
After a human's sign-in credential verifies, suspension instead returns 403 with `error: 'account_suspended'` and native `code: 'ACCOUNT_SUSPENDED'` without its reason, a session, cookie or token; unverified credentials retain the generic refusal.

## Project reviewed consent

`internal.registerClient` accepts an optional `displayName`, trimmed to 1–100
characters (invalid values fail with status 400). It is stored as nullable
`auth_client.display_name`; re-registration replaces it, and omission stores null.
Consent reads return registered scopes, exact requested names, the admitted
acting account and effective grants intersected with any pending reduction
ceiling. Query scopes are untrusted request intent; unknown names remain visible
but never expand registered scopes. The private exact-self email appears only in
this Auth page projection. Reads never create consent. The consent route accepts only its optional single `scope` query. [Inventory routes](private-reads.md) admit their own paging inputs. Page reads use the current native session, human and Access checks,
and `private, no-store` responses. POSTs retain issuer Origin and closed JSON
body rules. Allow compares the reviewed account, request and exact reviewed union under the native consent lock before
mutation; it rereads and refuses `stale_review` if same-account grants were added after review. For reviewed browser
submissions, the native seam also refuses a current union above the fixed 1,000-scope acknowledgement ceiling before
any grant or reduction-barrier effect. The same pre-effect count admission applies to reviewed_scopes reduction requests. Unreviewed native replacement
retains its existing scope behavior; remove-all submits an empty scope array. Nonempty Security reductions likewise bind their
reviewed grant set before any reduction barrier; explicit remove-all remains unchanged.
Reviewed Allow success requires a finite exact account/client/request/submitted-union acknowledgement;
every ambiguous post-dispatch reply keeps its account/client/request marker unresolved. The fixed consent review
projection and browser intake share the pure public `@rezics/auth-contract` consent response bounds. Native
`consent-page` retains its existing exports.
The response allowance includes every key/punctuation, both 1024-unit IDs, nullable 100-unit display name,
254-unit email, all three 1000-entry arrays of 128 OAuth ASCII characters, pending state and decisions.
Six bytes per UTF-16 text unit covers JSON escapes/UTF-8 conservatively; the 8192-byte requested query
further reduces GET output. Native errors are closed `authentication_denied` with optional `stale_review`;
only that shape determines the error allowance. This is separate from Security catalogue C and kind-consent.
Browser admission adds no native query: the existing single current read, locks, decisions and issuance
remain authoritative, and unreadable/over-limit preflight cannot authorize a reduction.
The reviewed acknowledgement is `{ account_id, client_id, requested, scope }`, with `scope` the actual submitted
union. Its maximum UTF-8 body is `JSON.stringify({account_id:'',client_id:'',requested:[],scope:[]}).length +
12*1024 + 2*(1000*(128+3)-1)`: two maximally escaped 1,024-unit IDs and two independently bounded scope arrays,
including JSON punctuation. The POST error allowance is
`Math.max(JSON.stringify({error:'authentication_denied'}).length, JSON.stringify({error:'authentication_denied',code:'stale_review'}).length, JSON.stringify({error:'step_up_required',effect_status:'not_applied'}).length, JSON.stringify({error:'account_suspended',code:'ACCOUNT_SUSPENDED'}).length)`;
`Retry-After` adds no body bytes. Unreviewed native callers still
receive only `{ client_id, scope }`. [Consent tests](test/pages-consent-sessions.test.ts) cover both forms.

Connected-application reduction admits the native `{client_id,scope}` acknowledgement within
`JSON.stringify({client_id:'',scope:[]}).length + 6*1024 + (1000*(128+3)-1)` UTF-8 bytes.
The ID is already admitted by native request text; scope syntax/length is native OAuth admission and reviewed
replacement counts are admitted before effects. No response validation after commit invents noncompletion.
Errors reuse the Allow envelope allowance above. Generic 401/404/5xx can follow barrier progress and stay unknown;
closed stale-review 409, step-up 401, suspension 403 and generic pre-effect 400/403/413/415/429 are known refusals.
The attempt wrapper does not wrap `/consent`; its normalized 429/503 envelopes confer no additional certainty.
Locks, operated/human checks, pending reduction, invalidation, floors, epochs and session deletion remain native.
The Cost table derives consent/session reads and single-session revocation,
including their complete handler growth citations. `pages-consent-sessions.test.ts`
exercises the real handlers and database.

## Issue tokens for a registered client

First-party clients are preconsented for their registered scopes. Third-party
clients require persisted explicit consent. A person can consent from an existing
first-party session, then sign in for the third-party client. Signin binds the
requested subset to the new session; it cannot expand consent. Consent changes do
not expand existing sessions. A reduction first commits its immutable native
proof and `pending_scopes`/`pending_reference` ceiling on the exact consent pair,
without changing the original scopes or revision. Signin, native session creation,
session proof, `/token` and live-proof signing intersect consent with that ceiling.
Auth releases its connection and client lock before calling Access to raise the
floor, so Access's verifier can share even a one-connection Auth pool. A second
short transaction rechecks current client caps and the exact revision/reference,
commits the narrower consent, clears its matching ceiling and applies the receipt
atomically; session cleanup then visits at most 64 rows. Already signed old-floor
JWTs fail kernel's next account-floor check even with cached JWKS. Without the
invalidation port, reduction fails closed; consent growth needs no invalidation.
Lost acknowledgements, outages, proof expiry and proof collection never clear the
ceiling. Exact native retries reuse the original proof, receipt and floor. A later
current human nonreducing consent can supersede the request; first-party
materialization and caller-supplied references cannot lift it. `/token` accepts no client, scope, epoch or principal identity input. Its optional
`requested_by` field is an untrusted assignment reference. Session cookie caching is disabled, including on subsequent database reads.

## Kernel claim and verification contract

The configured issuer must be a canonical origin without userinfo, a path
(including a trailing slash), query or fragment. HTTPS is required except for
HTTP on exactly `127.0.0.1`, `localhost` or `[::1]`, with an optional configured
port, such as `http://localhost:4200`. Other loopback spellings, numeric aliases,
suffixes, private/LAN addresses and `0.0.0.0` are rejected. The configured origin
and port define the identity; request Host headers never select an issuer.
Better Auth chooses its native cookie security from this origin; HTTPS keeps
secure cookies. No environment mode or global insecure switch enables HTTP.

The API audience always uses HTTPS: production is `https://api.rezics.com`
without a trailing slash, and tests use `https://api.rezics.test`. A local HTTP
issuer does not permit an HTTP audience. Tokens retain the exact issuer and port;
own-key assertions must target exactly `${issuer}/token`, including that port.
Kernel may fetch HTTP public JWKS only on that same approved HTTP issuer origin.
A local walk stack therefore sets `AUTH_JWKS_URL` on that issuer origin and port;
native Auth's port is transport, not a second allowed JWKS identity.
Kernel's trusted `AuthenticationConfig.fetch` seam, installed from
`REZICS_LOCAL_STACK_NATIVE_ORIGIN`, retrieves only that exact public document from
native Auth while issuer pages are still deferred, forwarding jose's GET options
and rejecting every other URL. Production URL validation is
unchanged. The local issuer tests use separate migrated Auth databases; kernel tests run
password signin, token issuance and public JWKS verification over real loopback
sockets for all three approved hosts.

`SessionProof` contains only `account_id`, `client_id`, `scope: string[]`,
`authn_epoch`, `auth_time` and `amr`. Successful password verification installs
the epoch, authentication time (Unix seconds) and `amr: ["pwd"]`. Passkeys supply `amr: ["pop"]`.
After a completed second factor append `"otp", "mfa"` to that primary method. Own-key
verification installs `amr: ["private_key_jwt"]`. Operator establishment uses
`amr: ["operator"]` and the opening human's original authentication time, with
private attribution to that human and operator. Reading a newer Access floor
never upgrades a stale session; fresh verified establishment is required. Tokens preserve the authenticated actor as their subject, including
when that actor is automated.

Access tokens have `typ: "at+jwt"`, `alg: "ES256"` and an identified `kid`.
The exact claims are `iss`, `aud`, `sub = account_id`, `client_id`, space-separated
`scope`, `authn_epoch`, `iat`, `exp`, `auth_time` and `amr`. `exp - iat` is exactly
300 seconds. No profile, email, password or session bearer secret is included.
`AccessTokenClaims.requested_by` is present only after current Access assignment
proof. It is the canonical string
`urn:rezics:request:<principal-uuid>:<request-uuid>`, using lowercase routed UUIDs.
The assignment changes neither the authenticated actor's `sub` nor the session's
client, scopes, epoch, authentication time or methods. Ordinary delegation never
issues `act`; RFC 8693 token exchange remains unsupported.

`service.verifier` supplies the configured `issuer`, `audience`, `jwksUrl`
(`${issuer}/.well-known/jwks.json`), `algorithms: ["ES256"]` and
`accessTokenLifetimeSeconds: 300`. Kernel owns local verification through cached
public JWKS and the subsequent single current actor state/epoch-floor read.
Auth implements no kernel request hook. The JOSE tests verify with public JWKS
alone and reject forged, unknown-key, wrong-issuer, wrong-audience and expired
tokens; they also distinguish person and automated actor subjects.

## Principal assignment composition

The application binds `trustedAccess.readAssignment(requestedBy, assignedActorId)`
to `readAssignment(accessReader, requestedBy, assignedActorId)`, exported from
[`services/kernel/src/access/delegation-commands.ts`](../kernel/src/access/delegation-commands.ts). The reader returns the
structural `AssignmentProof`: `resolved` evidence with principal, actor, request
and validity, or `none`/`unresolved`. It checks the actual principal-created row,
assigned actor, current database time, revocation, and principal state/fence.
The principal creates that row through `createDelegationCommands(...).create`
using an actor returned by the real Access authenticator. Bootstrap rows without
creator provenance cannot support delegation tokens.

Follow the principal assignment through these entry points.

| Boundary | Composition |
| --- | --- |
| Principal assignment | `createDelegationCommands({ pool, access, action }).create({ pool, deadline, actor }, input)`, with the principal's authenticated actor and ordinary delegation grant/scope. |
| Issuance proof | `AuthServiceOptions.trustedAccess.readAssignment(reference, actorId)` bound to the exported Access `readAssignment` reader; `readAccount` bound to the authoritative Access account reader. |
| Token issuance | `service.handler` at `POST /token`, with the actor's real session cookie and `{ requested_by: reference }`. |
| Bearer verification | `createAccess({ actions, auth: service.verifier }).authenticate(token, { pool, deadline })`, using only the public JWKS endpoint. |
| Resource execution | `accessCheck` or `accessCommandAuthorization` with that verified actor; commands execute through `runCommand` with the actor, client and unchanged assignment reference in their basis. |

Auth rejects a malformed reference before calling the port, verifies every
returned identity against the reference and cookie subject, and uses
`trustedAccess.readAccount(principalId)` for a further active actor/fence check.
The account adapter maps Access `minimumAuthnEpoch` to `authnEpoch`, preserves
`fenced`, and derives `automated` from `operatorAccountId`. Missing ports,
unresolved proofs and dependency failures deny issuance. Auth owns its separate
database and signer; it imports no kernel pool or permission SQL. No assignment
proof or principal identity is persisted in the Better Auth session.

The additional proof work uses the exact principal/request key in
`principal_assignment_pkey(route, principal_id, request_id)` and the principal's
`account_pkey(route, account_id)`, touching at most two Access anchors including
the actor. These point reads examine O(1) rows with logarithmic index-buffer growth
in relevant authority rows; they enumerate no assignments, memberships or resource
ACLs. This is an access-path bound, not growth measurement evidence. The existing
resource permission formula and its organization-candidate fanout remain separate
from assignment proof.

For verification, compose `createAccess` from [`services/kernel/src/access/index.ts`](../kernel/src/access/index.ts)
with the route action catalogue and `auth: { issuer, audience, jwksUrl }` from
`service.verifier`. Its public JWKS transport may use the ordinary HTTPS endpoint;
the integration fixture binds `fetch` to `service.handler`. Each authentication
re-reads the assignment through the same Access reader before returning the
unchanged `requestedBy: string | null`. A present malformed, unsupported, missing,
revoked, mismatched or unproven claim raises `AuthenticationError` with status 401
and challenge `Bearer error="invalid_token"`. Principal and organization evidence
is prepared before resource checkout. The existing resource formula checks actor
grants, token scopes and principal grants, including denials and time validity,
on the resource transaction. Commands retain client and assignment in their
receipt basis and digest.

Native OAuth and workflow adapters must retain these claims and proof ports.
An assignment reference grants no registered-client identity, client credential
proof or extra scope. Website integration must retain its exclusive
`media:complete` scope, confidential `private_key_jwt` issuance, PKCE, refresh,
revocation and person-as-sub contracts. These requirements remain the client
adapter's responsibility; delegation uses the existing registry, consent and
signer rather than introducing another issuance path.

[`../kernel/test/access/delegated-auth.test.ts`](../kernel/test/access/delegated-auth.test.ts) in kernel exercises the composition with
separately migrated Auth storage, native Better Auth credentials/sessions,
production principal assignment commands, public JWKS verification and real
resource commands. It covers independent actor/scope/principal denial, current
assignment and principal invalidation, direct automation credentials, and receipt
binding. Auth's existing boundary suites retain their independent issuer storage
and signing rotation checks.
