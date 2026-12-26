# Authorize and apply an account effect

[Auth service](README.md) · [`credential-effects`](src/credential-effects.ts) · [`barrier-proofs`](src/barrier-proofs.ts) · [`account-operations-transport`](src/account-operations-transport.ts)

Identify the trusted source for the proposed effect and the proof it consumes. When an effect spans stores, follow the [workflow order](workflows.md) and persist the evidence needed for an exact retry.

## Trusted account effects

The `TrustedAccessPorts` effects are optional at construction. An absent port
denies its feature; unrelated password, session and verifier consumers still
construct normally. The host must bind these ports to durable Access commands,
never to request booleans or a second permission engine in Auth.

- `consumeAuthorization({ authorization, subjectAccountId, purpose, human })`
  consumes an Access receipt exactly once. `human` is the verified Better Auth
  `SessionProof` derived from the provided session headers, never a caller's
  identity claim. Access rechecks current relationship, operator management,
  human/subject epochs, verified client/scopes and expiry. Its
  `EffectAuthorization` binds receipt ID, purpose, subject, actual human,
  operator, client, scopes, human epoch and subject epoch. For a person's
  credentials the operator is null and the person manages their own account.
  For an automated actor Access decides the operator approval. Session receipts
  and the exact credential purposes (`set-password`, `remove-password`,
  `add-key`, `remove-key`) cannot be interchanged. Auth also journals receipt IDs
  durably to prevent duplicate local issuance across instances.
- `consumePasskeyAuthorization({ authorization, subjectAccountId, purpose, operationKey, effectReference, human })`
  consumes an exact `add-passkey` or `remove-passkey` approval for the human's own
  account. The host opts into these floor purposes with `passkeys: true`.
  Passkey approvals bind the same immutable stage locators and current session
  evidence; they cannot authorize an operator or automated-account credential
  operation. `consumeAuthorization` retains the four password and key purposes
  above, plus `session`.
- `invalidateAccount({ accountId, previousEpoch, reason, proofReference, operationKey })` atomically checks the
  old floor and commits an increased account floor before returning an
  `InvalidationReceipt`. Its receipt ID, account and higher minimum epoch are
  mandatory. This port must never clear a fence. Auth uses it for
  `consent-reduction` before any reducing Auth write or session deletion.
- `readRecoveryAccount(accountId)` is an authoritative recovery-only read of an
  active human, including the current floor while fenced. Ordinary
  `readAccount` continues to deny that fence. No recovery read can establish a
  session or issue a token.
- `authorizeRecovery({ accountId, proofEpoch, proofReference, operationKey })` atomically rejects a stale
  recovery epoch and commits a higher floor with a durable receipt before any
  native password reset. It must retain any existing fence.

## Open a session or change a credential

`internal.openAutomatedSession({ authorization, subjectAccountId, headers })`
requires a current human session and a current automated target. It consumes a
`session` receipt before creating any session. Better Auth's creation hook
rechecks current target, human, epochs, registered client and target consent.
The returned `Response` contains a `SessionProof` and Better Auth's signed
session cookie. Both session owner and token `sub` are the automated account.
`auth_session_opening` privately retains subject, opening human, operator and
consumed receipt ID after session revocation. Neither the approval reference nor
private opening attribution is placed in a token, public JWKS or HTTP error.
`act` remains reserved for token exchange.

`internal.setCredential({ authorization, subjectAccountId, headers, credential })`
consumes the exact purpose approved by Access. `credential` is either
`{ kind: "password", password }` (null removes the password),
`{ kind: "key", kid, publicJwk }`, or `{ kind: "key", kid, remove: true }`.
Password replacement and credential removal require an invalidation receipt
with a higher floor from the consumed Access command, before the native effect.
These effects currently require a readable active subject after that floor
increase; a fenced subject denies them. Human recovery uses its separate fenced
read. Destructive effects revoke the subject's native sessions. Failed effects
may spend the approval or leave the Access barrier raised; retry with a new
approved command rather than replaying its receipt.

## Stage, approve and apply a password

The browser password path uses the existing `/credential-effects/stage`,
`/approve` and `/apply` host commands. Each host request keeps its single native
three-second deadline and the existing authorization, current credential,
approval, floor, receipt, lock, replay and session-revocation behavior. The host
admits a bounded 16,384-byte JSON request; its ordinary string fields retain the
actual 1,024 UTF-16-unit limit. The apply approval reference has its own
producer-derived allowance: the password Access seal is at most 2,768 ASCII
characters; the shared host accepts up to 2,772 for the longest supported
credential purpose (`remove-password`). These are Access's base64url payload,
dot and 43-character SHA-256 HMAC, derived from its 255-unit operation-key
locator, UUID account/effect/receipt fields, 64-character digest and embedded
workflow-approval `{ route, id, binding }` seal or operator receipt locator. The
embedded workflow seal uses the native route maximum 65,535, UUID approval ID
and 64-character binding digest. Native approval expiries use
`Date.prototype.toISOString()` (24 UTF-8 bytes), and Auth effect references and
receipts use `randomUUID()` (36 lowercase UUID characters).

The closed password success projections are stage `{ effectRef, key, subjectId,
purpose: "set-password", digest }`, approval `{ reference, expiresAt }`, and
apply `{ receiptId, replayed }`; the only error bodies are exact
`credential_effect_denied` or `step_up_required` with
`effect_status: "not_applied"`. Their largest UTF-8 bodies are respectively
12,465, 2,823 and 69 bytes, with a 66-byte error ceiling. The Auth page spends
one absolute five-second browser allowance per POST through headers and streamed
body admission; it sends stage, approval and apply once each on ordinary
completion. A lost response remains possible completion and only an explicit
retry may repeat the exact uncertain phase. These browser allowances add no
native reads or commands and do not change any native deadline or effect.
Auth checks the trusted Access approval against the stage-purpose reference
bound and canonical UTC millisecond expiry before projecting it. Apply forwards
the exact sealed reference through its typed internal call; the host's ordinary
1,024-unit string limit does not truncate or reject this longer reference.

Auth compares the supplied approval with the reference atomically saved by the committing transaction
before either saved-result replay path can disclose success; current Access/session authority and the original
approval expiry still apply. An older spent approval and a fresh approval for the same stage both receive 403.

## Keep credential ownership with the actor

A first operator opening or key installation creates a native credential owner
with `user.id = account_id` and a `credential` account row. A passwordless owner
has null password. The schema plugin makes the native email column optional;
an owner without an email has null email, with no synthetic recoverable address.
A supplied provisioning email remains private and never enables automated email
recovery. Organization subjects are denied before credential-owner creation.
Adding/removing independent credentials changes neither kind nor public ID.
Passwords are hashed/verified through Better Auth; its adapter and hooks own
credential rows, sessions, cookies and revocation.

Public keys are owned by account ID, indexed by `(account_id, kid)`, and limited
to registered ES256/P-256 public verification material. Private or symmetric key
material is rejected. JOSE validates each signin assertion with that registered
key and algorithm: exact owner `iss` and `sub`, exact scalar
`aud = <issuer>/token`, required `iat`, `exp`, `jti`, no future issue time, and a
maximum lifetime/age of 60 seconds. The durable account-wide JTI uniqueness
constraint arbitrates concurrent replay across service instances, including
key replacement. JTI rows are retained with the account. An assertion proves a
credential; it does not create another session store or a long-term bearer
credential. Key signin still passes all native session hooks, consent and epoch
checks. Credential keys never join Auth's public signing JWKS.

## Purpose-specific barrier proofs

`createBarrierProofVerifier({ database: Pool })` is an inert Auth-only factory:
it neither launches DBOS nor opens a kernel database. Bind its
`verify(reference, { accountId, purpose, previousEpoch, operationKey })` to the
later concrete Access barrier adapter. It returns a frozen `BarrierProof` with
those four bounded fields, an exact SHA-256 semantic `digest`, and ISO `expiresAt`,
or `null` for missing, expired, superseded or mismatched evidence. Access still
owns account authorization and compares the floor in its command transaction;
a reference or a caller-supplied floor alone never authorizes a write.

The actual `/consent` caller publishes only after a current human `SessionProof`
and a reduction of that same owner's stored consent. Its digest binds the native
session identity and claims, client and registered scopes, consent revision, and
old/new scopes. A committed pending transition can resume with its original
native session after a lost Access acknowledgement; this exception cannot mint
another transition from a stale session. Expansion and noop produce no proof.
`POST /recovery/complete` publishes in the
[consumption transaction](recovery.md#consume-the-token-and-reset-the-password). Its digest binds the consumed native verification
identity, account/epoch, credential fingerprint and a server-keyed digest of the
intended reset. Receipts contain no tokens, passwords or bearer copies.

Both callers always supply `proofReference` and deterministic `operationKey`.
A production Access adapter must deny either missing field and resolve the purpose-specific proof. Immutable receipt uniqueness and native CAS preserve exact retry identity.
Evidence expires within five minutes and within the remaining
native source lifetime; committed Auth rows and persistent server configuration
suffice after process restart.

Auth maintenance can separately schedule
`createBarrierProofVerifier({ database }).sweep({ limit })`, where `limit` is an
integer from 1 through 1000. One invocation returns `{ removed, hasMore }`, deleting
at most that many expired receipts with indexed admission and bounded lock probes.
Each invocation stops at its bound. Proof
expiry denies immediately even while receipts await scheduled cleanup.

## Account operation ports and ordering

The optional operation ports deny their feature when absent. They use the native
Access command inputs/results: `setMembership`,
`releaseMembershipCoordination`, `reserveResponsibility`,
`recordOperatorRelation`, `retireResponsibility`, `releaseResponsibility`,
`responsibilityPage`, `provisionManagementDefaults`, `tombstone`,
`redirectHandle` and `authorizeOpening`. `readAccount` supplies a current narrow
account observation before deletion. The coordinator projects that observation
before journaling it; private profile data stays outside workflow history.

`authorizeOperation` must bind each complete request to fresh authenticated
actor/client/principal context and its current Access approval. In particular,
transfer/deletion responsibility inputs come from the actual durable relation
receipt; they are never public account authority. An application must preserve
that approval binding across executor restarts and resolve it again on replay.
Fencing or deleting an account requires an administrator or another authorization
that remains valid for recovery. An approval reference can be refreshed without
changing the stored operation request.

Automated creation stages optional credentials using the same Auth-only encryption
as registration. It reserves operator responsibility before installing the
subject-local relation, then creates exactly one credentialless or password owner,
claims its handle and activates it. Human registration and organization bootstrap
can install the native management defaults as a separate command. Transfer
reserves the new operator, changes the subject relation (invalidating old relation
approvals), revokes Auth sessions, terminalizes and releases the old hold. It
never copies resource grants. Deletion commits the authorized Access tombstone
and fence before Auth erasure, then retires/releases responsibility and calls the
deletion handle step to permanently retire the account's current handle without
forwarding or reassignment. Pending-registration `startAccountErasure` proceeds
from an incomplete registration stage on that deleted fenced account; it does not
wait for Auth expiry markers the native consumer never writes. Native Access
pages consume the `NATIVE_ERASURE_GROUPS()` store/role list value for phase
identity, not the producer function. Native Access commands
continue to enforce holds, operator eligibility and last-owner rules.

`fenceOperator` first commits the operator fence, then enumerates native pages of
at most 64 responsibility reservations. Each subject fence and Auth revocation
is a separate DBOS step. It returns only after all pages finish. Failures preserve
committed fences and successful step history. The host exposes no fence-clearing
compensation. Fresh recovery remains bound to the resulting floor and receipt.

`authorizeOperatorOpening` obtains `authorizeOpening` using the authenticated
context and returns its opening receipt without consuming it. A current caller
replaying the same key, with the same or a fresh approval, gets the stored receipt
without repeating effects. `openOperatorSession` composes that workflow with the
existing `internal.openAutomatedSession`. Auth's trusted
`consumeAuthorization` binding must call actual `consumeOpening`; an adapter
cannot manufacture a consumed receipt. Cookies, headers and Auth's response are
never workflow arguments or results. The one-use native opening deliberately
fails closed at issuance if its acknowledgement is lost. Replaying the opening
workflow still returns its original receipt; a second issuance is denied.

Consent reduction commits the native account fence before Auth's
`internal.reduceConsent` transaction records its barrier and shrinks consent.
Client reduction installs an issuance gate with `internal.beginClientReduction`.
The DBOS workflow reads the affected client's consent rows in ordinal order,
eight owners at a time. Each owner needs an Access fence or confirmation of
deletion, even if the owner's sessions are already gone. Auth records each
acknowledgement before advancing. `internal.finishClientReduction` updates the
client's scopes and first-party status and removes the gate only after the
last page is complete. An Auth outage preserves the gate and Access barriers.
`resumeClientReduction` resumes the persisted workflow.
