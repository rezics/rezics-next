# Provision and operate an automated account

[Auth service](README.md) · [`automated-account-transport`](src/automated-account-transport.ts) · [`automated-operator-transport`](src/automated-operator-transport.ts) · [`operator-session-transport`](src/operator-session-transport.ts) · [`key-credentials`](src/key-credentials.ts)

An operator selects an actor through a fresh human session. [Transfer](management.md#review-an-operator-transfer), session opening, key installation and [publishing authority](../../docs/capabilities/accounts/access.md#shared-publishing) are separate decisions.

## Operated actor creation transport

`/automated/new` is an additive Auth page and production fetch trigger. It does not
change route-admission contracts, add a menu link or claim deployment availability.
It uses the existing credentialless `createAccountWorkflows.createAutomated` path;
there is no new registration writer, handle allocator, account kind or actor session.

The actual Auth-host protocol is:

```ts
// POST /account-operations/approve
{
  accountId: initiatingHumanId,
  operationKey: originalKey,
  operation: {
    kind: 'automated',
    registrationId: '',
    operationKey: originalKey,
    operatorAccountId: selectedOperatorId,
    handle: normalizedHandle,
  },
}
// -> { reference, expiresAt }
// POST /account-operations/execute: same body plus reference
// -> { accountId } only, from the completed native workflow
```

Both calls require the same real fresh human and the exact existing separate
`rezics-auth-account-management` client with `['account:manage']`. They use
`withFreshHuman`, `accessTokenForProof` and native Access approval/caller resolution.
Access checks current operator authority, including organization membership, floors,
client/principal scopes and denials. Execute calls only
`createAutomated({ key: originalKey, authorization: reference, operatorAccountId,
handle })`. The native workflow creates the stage and supplies its registration ID;
the browser can supply only the initial empty registration ID. Access's existing
`creationBinding` verifies that stage against the original approved business request.
Owner impersonation, browser bearer input, credentials and extra fields are refused.
The native result projection accepts exactly `{ accountId }` with a UUID. Exact
workflow replay returns the same projection. A pending or incompatible result, or
an exception after `createAutomated` may have completed, returns HTTP 503
`{ error: 'account_operation_unresolved' }` without `effect_status`; it cannot
assert `not_applied` after a possible commit.

The browser-safe DTO ceiling is derived from these producers. Access `seal` caps an
opaque approval reference at 4,096 characters, the existing execute input admits
the same maximum, and the producer serializes expiry with `Date.toISOString()`
(24 ASCII bytes). The compact approval-success ceiling is
`UTF8(JSON({ reference: '', expiresAt: '' })) + 6 × 4,096 + 24`; the execution
acknowledgement ceiling is `UTF8(JSON({ accountId: '' })) + 36` for the native
UUID. The execute request reader also admits
`UTF8(JSON({ operation: { kind: 'automated', registrationId: '', operationKey: '', operatorAccountId: '', handle: '' }, operationKey: '', accountId: '', reference: '' })) + 6 × (4,096 + 2 × 128) + 2 × 36 + 64`; this includes the reference, both copies of the 128-character key, UUIDs and maximum normalized handle. The six-byte factor covers worst-case JSON escaping per UTF-16 unit without parsing or narrowing the opaque reference. Each response endpoint takes the maximum of its success form, exact `account_operation_denied/not_applied`, `platform_closed/not_applied` and `step_up_required/not_applied` bodies, and execution's unresolved body. Known refusal envelopes are closed status/body pairs. Once execution may have started, a transport exception or invalid native projection remains unresolved; it never becomes a new refusal guarantee.

The [management contract](../../packages/auth-contract/src/management.ts) defines no separate `automated` profile.
Both [page](../../apps/auth/src/automated-account-create.ts) and [transport](src/automated-account-transport.ts) use
`managementOperationProfile("transfer")` for its exact `account:manage` scope. Inline sign-in selects that profile,
materializes current consent and grants no approval or creation. Missing registration or native ports make
the operation unavailable.

## Select and verify the operator

The [operator projection](#selected-automated-creation-operator) permits four readiness and action
pairs. Use authentication-needed/authenticate, select-operator/select-operator, review/confirm
or refused/none. Only review can disclose the selected operator. A new handle has 3–64 lowercase
ASCII letters, digits, underscores or hyphens with an alphanumeric first and last character.

Ordinary or old sessions observe only their own active unoperated-human context
and advice to use the installed transfer management profile. Their selected target
is never read. Exact current management sessions still require both native current
`account:manage` decisions before returning a selected identity. Missing, inactive,
fenced, operated, unsupported and unmanageable selections share generic refusal;
dependency errors and changing observations remain unavailable. Null optional
labels stay null. No approval reference, creation context, reservation or command
is acquired, and no proof is consumed. Submit retains its independent authorization.
The browser loader consumes this envelope without a browser profile prerequisite,
closes its viewer/selection/action binding and rechecks the initiating session.

Whole-call static bound: Auth admits one current human session; the native adapter
signs one proof and authenticates once through the existing bounded authentication
producer. Two native-time passes each mint and release one read time. Safe advice
performs four human point snapshots total, each one partition-key read and one
account-key read (eight point queries). Selected review adds four operator snapshots
(eight further point queries), at most two installed `account:manage` preparations
and two formula checks. Each preparation/check inherits Access's finite subject,
assignment and grant bounds; no inventory, directory, extra action or runtime price
dispatch is added. Auth finally revalidates the same proof once, with all work inside
the original three-second deadline. Sources hold no connection across preparation.
The factory exposes both the existing exact operator reader and the page reader;
Auth host binds the page reader in production and rejects a missing port.

A missing operator label uses localized text, with the exact ID displayed separately.
Follow the [browser contract](../../apps/auth/automation.md#automated-account-creation) for form and return behavior.

The page explicitly confirms the exact operator ID, handle and initiating human.
It retains one immutable key and business body in session storage across lost
responses, reload and inline step-up. Reauthentication clears its transient password
and resets confirmation; only a second explicit submit may create. Each explicit
retry obtains current native approval for the unchanged binding. Navigation and
restoration have no native effect. A lost response stays uncertain; a closed native
`{ accountId }` is creation evidence, not a claim about a later public identity read.
No optional credential input is exposed, so no actor password enters page storage,
URLs, logs or a second staging path.

[Transport cases](test/automated-account-transport.test.ts) cover
approved creation, exact replay, foreign denial, source/key/operator
substitution, stale-profile and incompatible native-result cases.

## Selected automated creation operator

`POST /account-management/automated/operator` accepts exactly `{ operatorAccountId }`
and returns the closed `{ viewer, readiness, operator, handleRules, action }`
page. `operator` is null except for `review`, where it is exactly
`{ id, kind: 'actor' | 'organization', handle, displayName }`. This same-origin
JSON, private no-store command-precondition read uses `withFreshHuman` and the
exact management `account:manage` profile (the existing local transfer-profile
alias). Its local `AutomatedOperatorAccess` port is
`readAutomatedCreationPage({ human, operatorAccountId, deadline })`; the native
binding authenticates the actual Auth-signed live proof. Missing native
composition answers 503. Selection and returned labels are never approval or
creation authority. The existing credentialless native creation writer, fresh
approval/execute checks and shared opening profile remain unchanged.

The page projection uses the actual Access account shape: UUID identity (36
characters), nullable current handle (at most 64 UTF-16 code units under the
stored `^[a-z0-9][a-z0-9_-]{0,63}$` source constraint), and nullable display name
(at most 4,096 UTF-16 code units). `access.account.handle` has a finite pattern
constraint; `display_name` is database `text` without a database length check,
so the Auth projection establishes the 4,096-unit response contract and answers
503 for invalid dependency output. It does not truncate a label or publish a
partial review. Historical rows that exceed the current producer ceiling remain
stored and produce unavailable advice until their source is corrected.

`@rezics/auth-contract` exports these field ceilings and the fixed
`AUTOMATED_CREATION_PAGE_MAX_RESPONSE_BYTES` ceiling of 24,969 UTF-8 bytes. Its
budget is the maximum over all four readiness/action variants of the ASCII JSON
skeleton plus 36 ASCII viewer-ID bytes, and for review 36 ASCII selected-ID
bytes, 64 allowed ASCII handle bytes and six bytes for each of 4,096 display
name UTF-16 units. Six bytes cover JSON escaping and UTF-8, including lone
surrogates; UUID and handle rules restrict those fields to ASCII, and null
labels are shorter than their allowed non-null maxima.

The existing browser/Auth admission remains the case-insensitive generic
8-4-4-4-12 hexadecimal UUID shape. Kernel `routeOf` is narrower: it requires a
lowercase UUID-v7/v8 version nibble and RFC variant nibble. This page does not
change either policy; a selection accepted by the browser can still be refused
by the native route guard. The viewer is projected from `SessionProof.account_id`
and must match the Auth proof exactly. The browser projection cannot authorize the Kernel request.

## Operated actor session opening transport

The approval response is the closed `{ reference, expiresAt }` native shape, with UTF-8 allowance
`ACCOUNT_OPERATION_APPROVAL_MAX_RESPONSE_BYTES = JSON.stringify({ reference: '', expiresAt: '' }).length + 4096 + 27`.
The reference is the admitted ASCII base64url payload and SHA-256 MAC; expiry is canonical ISO time. Opening,
rename and deletion approvals with an incompatible projection return unavailable before command execution.

The single issuance response remains Auth's native `SessionProof` body and its original response headers. Its JSON
allowance is `securityResponseByteBudgets(min(C, openingProfile.scope.length)).session`, where C is the native
`securityScopeLimit(siteActions.keys())` used to admit the deployed Auth catalogue and `openingProfile` is the exact
`managementOperationProfile('opening')`. The formula includes JSON punctuation and the native identifier, scope,
number and closed `amr` maxima. IDs are opaque SessionProof IDs (up to 1,024 UTF-16 units), separate from the
selected UUIDs; the scope count is capped by both C and the requested profile. Auth consumes the approval receipt
once and returns only its receipt-bound scopes. Genuine `Set-Cookie` values, including cleanup values, pass through
unchanged; cookies and proof never enter workflow results or DBOS. Native issuance errors use `step_up_required`
with `401/not_applied` or `account_operation_denied` with a closed not-applied status; `503/unknown` remains
ambiguous after dispatch.

Opening metadata has its own public C-independent byte allowance in
[`operator-page-response-bounds.ts`](../../packages/auth-contract/src/operator-page-response-bounds.ts) (exported from `@rezics/auth-contract`), derived from this closed
projection and Kernel's [`operator-opening-page-source.ts`](../kernel/src/access/operator-opening-page-source.ts). It includes every stage variant and the largest current
body: fixed JSON syntax/literals plus S(1024) for the opaque native SessionProof viewer ID, three ASCII UUID36 IDs
and canonical nonnegative PostgreSQL bigint19. `OPERATOR_OPENING_PAGE_MAX_RESPONSE_BYTES` includes JSON escaping and
UTF-8; it is independent of transfer's envelope. Selected IDs reuse `isOperatorPageId`/`OPERATOR_PAGE_ID_BYTES` and
relation versions reuse `isOperatorPageVersion`; viewer IDs retain the separate native `securityId` policy.
The producer emits request-selected IDs and closed profile/action fields, and refuses invalid native viewer/relation
projection before serialization. This prevents oversized imported identifiers or versions entering advice.
The installed metadata receiver uses `readJsonBounded` through its existing five-second BFF/read lifetime, including
stalled headers/body and retirement; the native service retains its ten-second deadline. A refused metadata retry
keeps selection/key and sends no approval or issuance. Each explicit session readback costs one GET and no metadata,
approval, cookie restoration or automatic retry.

`/automated/open` is an additive Auth page and production fetch trigger. It uses
the existing `rezics-auth-account-management` registration with the exact
`opening: ['account:manage']` operation profile. The registration ceiling remains
the same three scopes. Ordinary sign-in, organization/deletion profiles, deployment
availability contracts and the shared Web AccountMenu are unchanged.

## Authorize the selected actor and issue a session

The closed protocol is:

```ts
// POST /account-operations/approve
{
  accountId: initiatingHumanId,
  operationKey: originalKey,
  operation: { kind: 'opening', operatorAccountId, subjectAccountId },
}
// -> { reference, expiresAt }
// POST /operator-sessions/open: the exact same body plus reference
// -> actual native SessionProof with genuine Set-Cookie headers
// { account_id, client_id, scope, authn_epoch, auth_time, amr: ['operator'] }
```

Both transports require current fresh human proof and the exact selected profile.
The browser reuses the shared management approval stage, including its immutable
snapshot and exact pending/session checks; only issuance and its result parser are separate.
Approval uses native Access approval; opening resolves the reference for that
current caller before invoking only `createAccountWorkflows.openOperatorSession`.
That existing workflow rechecks current operator authority, floors, consent and the
exact session-purpose opening, then Auth consumes it once. It returns Auth's HTTP
response verbatim, including native session cleanup on failed establishment. No
session, cookie or proof is a workflow result or DBOS payload. Missing host Access
composition answers 503. Generic execution explicitly rejects `opening` in both
the host and the browser helper.

The browser bounds approval receiving with the closed approval allowance above, then bounds issuance from the same
trusted native catalogue C and exact opening profile. Each POST has one five-second receiver lifetime through
headers and body. The native response body is parsed only after bounded UTF-8 receiving; native `Set-Cookie` values
are forwarded before projection and remain verbatim even when output is malformed. The browser acknowledges only
the actual closed operator proof for the original subject, exact opening client/scope profile and operator
authentication. Unsupported, malformed or over-budget output remains possibly completed and is never replayed.
Current `/session` readback is a separate observation and cannot settle this issuance.

Selection is private and explicit. An Origin-protected server function reads the
delivered `/account-management/operators/relation` native point source using the
current fresh human and exact opening profile. Missing native source disables
confirmation. Confirmation can name the actual subject and operator IDs from that
authorized tuple without inventing labels or operator kind. If the existing native
`/v1/accounts/{id}/management` projection also permits label disclosure, its exact
subject, operator, reservation and version must match before displaying its names.
The opening profile does not gain `account:read` for labels. URL roles or assumed
equality to the human supply no authority. Contradictory tuples disable confirmation. The
page explains the browser identity switch and names only the actual authorized
subject and operator. Step-up returns only to `/automated/open`; navigation and
reauthentication never issue a session. Confirmation is required again on return.

Immediately before the single issuance attempt the shared private pending record
is marked submitted. It contains only the original descriptor, human, key and
continuation phase, never the approval or private metadata. The approval reference
exists only in the ephemeral request stack. A lost or ambiguous response is UNKNOWN
and is never automatically replayed. Readback uses native `/session` alone and
displays a matching subject with operator authentication as the actual current
session, without claiming which request established it. It neither refreshes
cached metadata nor restores a cached human session. Another opening requires a
deliberate new key, fresh same-human sign-in, current metadata, new confirmation
and native authorization. Automated proof is kept separate from the human-only
management proof; displayed scopes are only the actual native receipt-bound scopes.

Focused fixtures are [`test/operator-session-transport.test.ts`](test/operator-session-transport.test.ts) and Auth page
[`tests/operator-session-opening-route.test.tsx`](../../apps/auth/tests/operator-session-opening-route.test.tsx). This transport adds no native authority,
credential writer, relation, permission evaluator or deployment proof.

## Automated publishing credentials

The host installs `rezics-publisher` as a fixed first-party key sign-in profile. Its
[scope ceiling](../../packages/auth-contract/src/publishing.ts) includes grant lookup and private claim
plus discussion reads, participation and creation. Authentication requires an automated Actor, a
dedicated registered ES256 key naming its current operator relation version, and exactly that scope set.
The normal credential stage, approval, apply and destructive-change barriers own enrollment and removal.
Auth validates the public thumbprint on enrollment and rechecks the operator version when creating a session.
Transfer revokes sessions. A publisher key cannot sign in to another client. The profile cannot issue a
`requested_by` bearer. The [publishing grant](../../docs/capabilities/accounts/access.md#shared-publishing) is evaluated
separately by Access for each selected command. See [deployment setup](../../packages/client/README.md#automated-publisher-setup).
