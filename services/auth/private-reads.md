# Read the current account and its private inventories

[Auth service](README.md) · [`security-page`](src/security-page.ts) · [`security-inventory`](src/security-inventory.ts) · [`security-response-bounds`](src/security-response-bounds.ts) · [`account-identity`](src/account-identity.ts)

Bind each read to the live account. Never trust a browser selector to supply a viewer. [Account page receivers](../../apps/auth/page-lifetime.md#private-review-reads) must reject malformed, oversized or stale results before display.

## Current private account identity

`POST /account-identity` with the closed JSON body `{}` returns exactly
`{ account_id, email }` for the current native human session. Every response,
including a refusal, is `private, no-store`. The request must carry the configured
issuer Origin, cannot be cross-site, and accepts neither a bearer Authorization
header nor account selectors, queries or extra fields. The basic read needs no additional port.

The source is the installed Better Auth `user.email`, selected by the native
session's `userId` through `user`'s primary key. Native password provisioning stores
the login/recovery email there, while key-only owners can have null email. Native
`user.name` is synthetic or empty and is never projected. `emailVerified` is
independent: this display read makes no verification claim and does not expose
that flag. An absent address stays null; malformed native values fail unavailable.
There is no installed exact-current-account handle reader in this composition.

Access account IDs are lowercase UUIDs of 36 ASCII bytes. The native projection
rejects a session ID outside that existing contract as unavailable before the
`user` lookup; historical Auth rows with invalid IDs are not normalized or
disclosed. The existing email maximum is 254 JavaScript UTF-16 code units. Its
worst compact JSON value has 252 escapable code units at six bytes each, plus the
required one-byte `@` and `.`. Together with the 36-byte ID and 28 bytes of fixed
JSON syntax, the exact response allowance is 1,578 bytes.

[Account home](../../apps/auth/home.md) sends `{activity:true}`. The [receiver](../../apps/auth/src/account-identity.ts)
allows 1,613 bytes with `unreviewed` and an optional `governor:true`. Only an interactive first-party
human outside the device authorization client gets the indexed security activity flag. Others get
`unreviewed:null`. No event details or revision leave this route.

With the flag available, the configured `trustedAccess.platformAdmin` port may run one `discover`
request for the same viewer and deadline. Only a matching success supplies the governor link hint.
Failure omits the hint. This creates no administrative session or token.

The service retains human/session, account floor, client coverage and current
consent admission, holds the existing native issuance guard, and rechecks the
same account, source session, client, scope, epoch, authentication time and methods
after the exact native read. Identity supplies display context only. `/session`
and all original approval, freshness, target-binding and mutation checks keep
their existing contracts.

The basic projection makes one indexed `user` lookup plus the native session, client and consent
checks around it. There is no history scan, per-row request or polling. Keep the native request
body bound and issuance guard. [Identity cases](test/account-identity.test.ts) cover source semantics,
invalid IDs, privacy refusals and changes during a read.

## Security and deletion preflight inventory

`GET /security-page` composes the current human viewer, bounded session/passkey inventories and observational
per-target action advice. Its closed DTO is in [security-page.ts](src/security-page.ts); page behavior, static
composition limits and reconciliation are documented in the [Security page contract](../../apps/auth/security.md#security).
[Native mutations](protocol.md#public-http-contract) remain authoritative.

The configured issuer's same Auth handler serves `GET /clients` and `GET /consents`.
Both require the current native human session cookie, exact issuer `Origin` and
no cross-site fetch. Account, session, epoch, consent and issuance fences are
revalidated; an unavailable dependency returns 503, denied authentication 401 and
an invalid origin 403. Neither route accepts a selected account, client, bearer
body, organization/operator authority or administrative fallback.

Only these two exact GET paths accept `cursor?` and `limit?` query parameters.
Limit defaults to 20 and must be an integer from 1 through 100; unknown, duplicate,
empty or malformed parameters return 400. Other routes retain their query guards.
Responses, including inventory errors, use `Cache-Control: private, no-store`.
The closed response shapes are:

```ts
type ClientsPage = {
  clients: Array<{
    client_id: string;
    display_name: string | null;
    disabled: boolean;
    scopes: string[];
  }>;
  next: string | null;
};
type ConsentsPage = {
  consents: Array<{
    client_id: string;
    display_name: string | null;
    granted: string[];
    status: 'current' | 'inactive' | 'unavailable';
    reducible: boolean;
    pending_reduction: boolean;
  }>;
  next: string | null;
};
```

`AuthService.security.listClients({headers,cursor?,limit?})` and
`listConsents({headers,cursor?,limit?})` expose these same native reads for the
existing `/security` and `/account/delete` consumers. Their inputs have no
account selector and apply the same origin/session guards. DTOs and port types
are exported from `@rezics/auth`.

## Read clients and effective grants

Clients come only from native `auth_client."userId"` ownership. The existing
`erasure_auth_client_0(userId,client_id)` index supplies the ordered page; a
configured first-party client, reference pointer, managed account or organization
membership supplies no personal ownership. Returned labels are only the native
configured `display_name`; scopes are the registered allowed ceiling, never a
grant. A disabled or fenced owned record remains visible for responsibility
remedies; fenced records suppress their label/scopes and report disabled. Listing
does not waive the existing transfer/deletion responsibility guards. No arbitrary
resource JSON or related-party metadata is exposed.

Consents page actual `auth_consent(account_id,client_id)` primary-key rows, then
read at most 100 exact native client keys in the same read-only REPEATABLE READ
snapshot. `granted` intersects stored scopes, the current registered ceiling and
`pending_scopes` when present, including an empty pending set. Disabled, fenced,
uncovered, reducing, missing or invalid client authority yields `unavailable`
with no effective grant; its consent row remains visible. A valid empty grant is
`inactive`. `pending_reduction` preserves both consent and client reduction state.
`reducible` is true only for a usable third-party binding; first-party standing
consent gets no invented revocation control. The existing consent/mutation policy
and permanent erasure rules are unchanged.

Each list uses one native keyset page with one-row lookahead and exact bounded
authority reads, without totals/history scans. `next` is an authenticated opaque
AES-GCM cursor, using purpose-separated HKDF keys from the persistent Auth secret,
bound to issuer, account, native session, client, epoch, session scopes, view and
limit. It expires after 15 minutes. Modified, foreign, expired or changed-binding
cursors fail with 400 before the page read and return no partial list. Consumers
pass the same limit on subsequent pages. Concurrent changes are read at the next
page's current snapshot; keys already passed are not repeated. No inventory cache,
new key store, index or retained private record is introduced.
Registration command durability, retries and Access activation remain the
registration workflow's responsibility.

Scope-list validation uses a bound computed once at service creation: the size
of the union of `openid`, `offline_access`, `media:complete` and every mounted
`siteActions` key, including anonymous actions. Without `siteActions`, the bound
is 1,000 entries. Generic registration, session proofs, consent and token requests
apply it before deduplication; website registration applies it after deduplication.
Each scope still has a 128-character limit and the existing OAuth scope character rules.
Validation touches only the request's scopes, costs O(scopes in the request),
at most O(mounted actions), and adds no reads. Token scope claims and stored
consent remain O(mounted actions), which is platform configuration, not user data.

## Native private response bounds and composition

Opening's Auth-page readback shares the admitted server-only configuration and issuer transport with account-session
and selected inventory receiving. It uses the session O/S/A formula below with trusted C before parsing, preserving
one native GET, original-cookie forwarding and whole-call cancellation. Its strict operated parser keeps current
state separate from unresolved issuance; overflow or unavailable configuration never produces an empty proof.

User-agent display metadata is limited to 512 UTF-16 code units at session creation;
older oversized values project as null. Client labels use 100 units and passkey names 128;
oversized historical labels project as null and names as the existing unnamed empty string.
Display limits never alter identity, authority, credential counts, freshness or command advice.
Historical records enter closed projections; no raw passkey row is serialized. IDs remain exact,
nonempty and at most 1,024 units; invalid authoritative fields refuse the read or retain the
section's unavailable state. Dates project to ISO timestamps (at most 27 units).
Security retains windows 64/32 plus sentinels, independent unavailable sections and current-session
recognition. Only named Library session rows include `device: { name, scopes }`. The fixed allowance includes
the maximum label length and the complete bounded Launcher ceiling for each session. `/passkeys` projects at most 32 entries. Selected clients/consents retain page 20
(default; native limit 1–100), exact cursors (at most 8,260 units), existing bindings and retry rules.
Invalid owned scope arrays refuse the page; invalid consent authority remains unavailable.

`@rezics/auth-contract` exports `securityResponseLimits`, `securityScopeLimit`,
`securityJsonStringBytes`, `securityFixedResponseByteBudgets` and `securityResponseByteBudgets`.
The fixed object publishes `securityPage`, `passkeys` and `registrationPage` without a scope-count
operand. For configuration count C, `securityResponseByteBudgets(C, L=20)` retains its existing
allowances for `securityPage`, `clients`, `consents`, `session`, `passkeys` and `registrationPage`;
its three fixed endpoint values are the same formulas exposed by the fixed object.
Auth's readers use those fixed allowances for `GET /security-page`, `GET /passkeys` and
`GET /registration-page`, including the registration advice and password-change limits reads.
C is `securityScopeLimit(siteActions.keys())`: union of mounted keys with openid, offline_access
and media:complete; only an absent catalogue uses 1,000. Native selected inventory uses this same
ceiling rather than the separate kind-consent 512 contract. No configured scope is clipped.
Scope text uses up to 128 OAuth characters. The session budget includes up to three authentication
methods and safe integers for epoch and time. Registration password requirements are positive safe integers;
its viewer comes from the bounded native session projection.

## Count the serialized response

The executable formulas count every emitted key, colon, comma and bracket: string S(n)=2+6n,
array A(k,b)=2+kb+max(0,k−1), object O=sum(quoted-key bytes+1+value bytes)+2+commas.
Cursor allowance is 4ceil((28+S(1024)+1+17+2)/3)=8,260 for AES-GCM/base64url.
Nullable fields use max(4,S); booleans use 5; numbers use their maximum decimal widths.
Six bytes per UTF-16 unit covers escaping, lone surrogates and UTF-8. All arithmetic must remain
nonnegative safe finite integers; invalid composition fails before serving. Totals derive from
closed fields and count limits, including worst-case escaped text, rather than row counts alone.

The Auth-page Worker receives `AUTH_SECURITY_SCOPE_CONFIGURATION` from the same trusted composition that
mounts the actual Access `siteActions` map for native Auth. `catalogue:<C>` carries
`C=securityScopeLimit(siteActions.keys())`; only an explicitly absent catalogue uses `native-no-catalogue` and the
native 1,000-scope fallback. Local `pages` launch derives this value from its mounted Kernel and Access catalogue.
Production deployment supplies it from its own native composition. Requested website scopes and issued session
scopes do not establish C. Missing or malformed configuration refuses dependent reads. The page imports only public
`@rezics/auth-contract` helpers, never service/database code, and no browser value chooses C.

The Auth-page `/clients` and `/consents` receivers use `securityResponseByteBudgets(C, 20).clients` and `.consents`
with `readJsonBounded` before parsing. Each admitted page still makes one selected native read of 20 rows; byte
admission adds no native reads or per-row probes. The account-session BFF receives exactly one native `GET /session`
per user observation and applies `securityResponseByteBudgets(C).session` to actual response bytes before UTF-8
decoding and JSON parsing. Its complete DTO budget is
`O({account_id:S(1024),client_id:S(1024),scope:A(C,S(128)),authn_epoch:17,auth_time:17,amr:A(3,S(15))})`, where
`S(n)=2+6n`, `A(k,b)=2+kb+max(0,k−1)`, and
`O(F)=2+Σ(JSON.stringify(key).length+1+F[key])+max(0,|F|−1)`. This includes emitted keys, colons, commas and the
maximum safe-integer widths. Actual bytes are checked with absent or dishonest Content-Length.

The existing five-second private read signal covers issuer headers, body consumption and BFF delivery. Both
account-session advice and the full human management proof reader use this same trusted configuration and issuer
transport; each makes one native `GET /session`, forwards the original cookie only to the configured issuer and adds
no metadata request, kernel/SQL read, retry, poll or command. Account-session validates only its consumed
account/client identifiers and scope entries. The management reader retains the closed proof fields, bounds opaque
account/client IDs, scope count and entries, safe epoch/time and the [interactive method sequence](../../packages/auth-contract/src/sign-in-response-bounds.ts). Native
approval remains authoritative. Both apply `securityResponseByteBudgets(C).session` before parsing actual bytes,
including absent or dishonest Content-Length. Overflow, malformed input, missing configuration, stalled or retired
reads remain failure; native 401 remains signed-out. Neither response Content-Length nor another response header
raises a cap. These receivers add no per-row read, polling or storage migration. Fixed `GET /security-page`, the `GET /passkeys` review
and both `GET /registration-page` reads use their C-independent `securityFixedResponseByteBudgets` through
`readJsonBounded`; inventory and session use C-derived budgets. The page/BFF imports only public pure helpers, never
service/database code. The sign-in receiver has its own
16,384-byte cap.

## Private data downloads

[Account downloads](../../apps/auth/home.md#sign-in-and-app-data) use same-origin, private, no-store
`POST /account-data`. An interactive first-party human supplies `{account_id,category}`. Only the current
viewer selects rows. The account echo rejects a changed viewer. Apply native security inventory admission
and session recheck around the read. Never accept a bearer credential, a list of accounts or a delivery URL.

Each response contains `file` and a separate nullable `next`. The local JSON file is `rezics-auth` version 1
with `account_id`, `exported_at`, `category`, `items` and `has_more`. Each category has a closed source.

- `activity` returns up to 20 event kinds and UTC timestamps. A download cannot acknowledge activity.
- `connections` returns at most 20 effective permission records with the native inventory's status and
  pending fields. Keep unavailable rows explicit. Select the largest page up to 20 that fits a 4 MiB
  transport bound under the installed scope ceiling and security response budgets. Only this category
  accepts `cursor`, copied from the previous response's `next`. Use the signed-in viewer's original
  consent cursor, bound to session, account, scopes, epoch and page size. Each part reflects a fresh read.
- `apps` returns up to 32 personal developer registrations, including retired clients, public service links and
  feedback. Omit operator submission IDs, provider metadata and credentials.

There is no server-side archive, background job, email delivery, token export or durable cursor copy.
The security activity row and its review flag cascade with the Auth user. The client and consent drains
erase the stored source data of other categories.

## Recent security activity

An exact-origin interactive first-party human session opens `POST /security-activity` with `{}`.
Use the existing inventory admission and session recheck around one owner lookup. The private response
contains `account_id`, an opaque `viewer` tag, `unreviewed`, `revision` and up to 20 entries of
`kind` and UTC `at`. A new history
starts empty with null revision and no alert. Each append assigns a random revision and sets `unreviewed`.
The home alert is in-app only. Explicit `POST /security-activity/review` takes the displayed `account_id`
and `revision` under the same checks. Only an exact current owner, live session and matching revision
can clear the flag. A concurrent append either prevents the update or sets the flag again. Replaying the
same acknowledgement preserves the history and has no effect on newer events.

For a status check after a lost response or changed revision, send `{viewer}` to the same read.
The tag binds the issuer, endpoint, account, session, authentication epoch, client and scopes. Compare it after
authentication and before fetching any activity. A mismatch returns 409 with no history.
[Sharing](connect.md#review-or-withdraw-sharing) uses a separate tag for its list and exact app check.
A tag can only narrow an authenticated read. Keep it in the current view's memory and never accept
it as authority for a command.

Database triggers append successful password and email changes, interactive session establishments,
passkey additions and removals, authenticator setup, replacement or removal, and changes to Connect
sign-in grants in the original transaction. The Connect writer adds a sharing approval or reduction in
the same transaction as the choice. These entries record consent only. A sign-in entry can include
step-up establishing a fresh session.
Device renewals and code issuance do not append events. Each change locks one activity row and prepends
a fixed projection, retaining at most 19 previous entries. No IP, user agent, credential, contact, app
name, session identifier or third-party identifier enters the history. Actor erasure fences the read
and the native user cascade drops its one row. Credential cleanup cannot recreate an erased history.
This private feed does not provide a comprehensive audit, email delivery or failed-login data.
