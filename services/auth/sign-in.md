# Sign in and protect a session

[Auth service](README.md) · [`signin-page`](src/signin-page.ts) · [`installation`](src/installation.ts) · [`passkeys`](src/passkeys.ts) · [`browser-accounts`](src/browser-accounts.ts) · [`email-change`](src/email-change.ts)

The [sign-in page](../../apps/auth/sign-in.md) selects the client and profile. An authenticated session can establish a human or permit review. A protected change still requires its own [approval and effect](effects.md).

## Installation and approval

[Account protection](../../docs/capabilities/accounts/sign-in.md#passwordless-accounts-and-device-approval) runs in the same native
issuance transaction as passkey authentication. The session hook stops protected primary authentication
before insertion and returns HTTP 202 with an opaque challenge and optional hardware options. The issuer
stores a digest, the account, client and scopes, presented session, Access floor and policy generation.
An attempt lasts five minutes. The owner lock serializes approval, consumption and revocation. Each account
can have 16 pending attempts and 32 installations. The authenticator sweep also retires expired attempts.

`POST /signin/installation` takes a JSON `op` and at most 64 KiB. `prove` checks a P-256 installation signature
and any required hardware assertion. A known installation can finish immediately. A new one selects Account,
Account with approval or temporary access in `request`. The QR carries a separate review identifier. A
trusted browser signs that identifier to read details, then verifies a decision with a separate WebAuthn
credential. `finish` requires the original challenge and target key signature. `cancel` and denial consume the
attempt. Temporary sessions last at most ten minutes and cannot become approvers. Ordinary enrollment retains
only public material. An approver has an independent installation-local signing key. Enrollment binds its
public key and a separate WebAuthn credential to the installation. Each approval needs a signature
from this key and a user-verified WebAuthn assertion for the same action. Restoring a synced
authenticator on a different device does not restore the approval key. Only attested, single-device
credentials can serve as Advanced external hardware keys.

For hosted Vault, a signed decision may continue the phone review. The original Account attempt's
deadline and a new correlation ID follow the approved installation session into one issuer-confirmed
pairing. Only the private Vault Web channel receives this association. An ordinary approval omits it.
Vault verifies the recipient and obtains an independent user-confirmed transfer signature.

An interactive HTTPS sign-in offers browser-managed DBSC at `/sessions/bind`. The registration
challenge lives for 90 seconds and is never reissued on cookie reads or account selection. After
registration, the issuer requires both the native session and the corresponding five-minute grant.
`/sessions/refresh` rotates that grant with a fresh one-use ES256 proof. Each saved account has
its own cookie and key. Supported clients can renew while the original native session remains live.
On browsers without DBSC the Account approval and installation checks still apply.

Security uses `status` to read the policy and this installation's powers. `confirm-options` and `confirm`
bind approval to a session, action and payload. The exact mutation consumes the resulting
`x-device-confirmation` within 60 seconds. Policy changes and device removal advance the native Access
floor and retire sessions. Passwordless upgrade installs the recovery digest and approver only after a
verified email, fresh passkey sign-in and another passkey assertion bound to the new installation and kit.

Advanced enrollment accepts two distinct hardware models with full packed attestation. Deployment administrators
populate `auth_security_key_trust` only with independently verified AAGUID and lowercase SHA-256 pairs for
the exact DER batch attestation certificate of external, non-exportable, user-verifying security keys.
An empty trust list disables enrollment. Every subsequent hardware proof checks current trust. Either key can
sign in and approve a sensitive action alongside the approver proof. Recovery requires the registered spare.

## Linked sign-in providers

Only a Standard human account can link Google, GitHub, Microsoft, Discord or X. The issuer stores the
provider and its stable subject in the native `account` table under the same owner and erasure fence
as the password row. Each subject can belong to one owner, with one link per provider per owner.
Auth stores no provider tokens or email on these rows. A verified email can help the person enter
their usual login. Equality with an existing address gives no authority to sign in or link.

Ordinary sign-in advertises [configured providers](configuration.md#sign-in-providers) in
`X-Rezics-Social-Providers` on the sign-in page response. Device approval and private account
operations require native authentication. Private `GET /signin/social/links` returns
`{ account_id, providers, linked }` for the current first-party human browser session. The linked
list includes providers the owner can still remove after the host disables them.

Use same-origin `POST /signin/social/start` with `{ provider, action, flow }` and include
`reviewed_account_id` for `action: "link"`. The browser generates a 32-byte base64url flow value and
retains it for this tab. After the provider returns to `GET /api/auth/callback/<provider>`, the same
tab calls `POST /signin/social/finish` with `{ flow }`. The initiating session must still match.
Auth encrypts the attempt in an HttpOnly issuer cookie for ten minutes. The callback checks state,
consumes its digest before exchanging the code with PKCE and replaces the cookie with a two-minute
completion. The matching tab consumes that digest once. Losing the unlogged rows requires a fresh start.
Linking requires a password or passkey verified within 600 seconds at both ends, with any enrolled
second factor. The issuer locks and rechecks the session and account before returning `{ linked }`.

For `action: "signin"` an unknown subject receives 404 `{ error: "not_linked", provider, email? }`.
A matching subject enters the native login policy with `client_id: "login"`, empty scope and primary
`federated`. The same suspension, account epoch and phone factor checks apply. A 202 challenge
continues through `POST /signin/authenticator`. Only success replaces the previous session and allows
the Website code exchange. Neither `federated` nor `federated otp mfa` confers native step-up authority.

Use `POST /signin/social/unlink` with `{ provider, reviewed_account_id }` from a fresh native sign-in.
The transaction removes the link and retires every pending social second-factor challenge and social
session for that owner. The authentication method records no individual provider. The current native
session stays active. As with signing out other sessions, issued access tokens can last up to five
minutes and the retired sessions cannot refresh. The response is `{ unlinked }`. Password recovery
and an upgrade to Enhanced remove every linked provider. Account deletion erases the native rows.

## Passkeys and credential freshness

Admit discoverable authentication options at the plugin HTTP boundary using the pinned producer's
closed output, and use the shared fixed-profile acknowledgement receiver in every installed browser sign-in caller.
Authentication options are exactly `{rpId:"rezics.com", challenge, timeout:60000, userVerification:"required"}`.
The plugin generates 32 challenge bytes (43 base64url characters) and requires user verification.
With no session cookies it emits neither allowCredentials nor extensions. The plugin and browser use the
same compact JSON byte ceiling. Count actual bytes before fatal UTF-8 and JSON decoding. Malformed or
excess plugin output publishes no challenge cookie. Registration retains its separate receiving owner.

Installed ordinary login, account-operation step-up, management and rename review, automated-account creation,
operator transfer and organization membership reauthentication submit their selected fixed profile through the
shared receiver. Its acknowledgement contract uses native SessionProof's exact six fields: account_id, client_id, scope,
authn_epoch, auth_time and amr. Opaque IDs retain the Security 1024-code-unit bound and worst-case six-byte
escaping; numbers are nonnegative safe integers (17-byte allowance). Scope strings retain Security's 128-unit
bound. The proof formula is `securityResponseByteBudgets(N).session`, where N is the submitted fixed profile's
deduplicated scope count, not a catalogue or current-session count. Native normalization sorts/deduplicates the
submitted scopes. Acknowledgement requires that exact ordered scope, fixed client and the method matching
the submitted path. Only the empty-scope `login` profile accepts `federated`. Each call has one five-second lifetime through bounded body completion, preserving
same-origin cookies, no-store, redirect rejection and the installed one-POST password / options-plus-assertion cost.
The four-minute browser options cache retains only admitted options and is shared by conditional mediation and an
explicit prompt. This receiving contract adds no native authorization or currentness policy and does not restrict
other native clients. The receiver admits `authentication_denied`, 403 `account_suspended` with
`ACCOUNT_SUSPENDED`, and 403 `platform_closed`. Only factor completion admits 401 `invalid_authenticator_code`.
The attempt handler projects both the plugin limit and the per-account factor budget as 429
`authentication_denied`, with the wait in `Retry-After`. The largest refusal body sets the byte limit.

For multi-factor authentication the matching primary method is the first entry of the final proof.
An HTTP 202 carries an intermediate challenge. For `second_factor_required` the browser
submits `{ challenge_id, method, code }` to `POST /signin/authenticator`. Each explicit
submission adds one request and requires the original primary method followed by `otp` and
`mfa` in the [final proof](../../packages/auth-contract/src/sign-in-response-bounds.ts).
A protected passkey may instead require [installation approval](#installation-and-approval).
An intermediate challenge never acknowledges a completed session.

Better Auth's `@better-auth/passkey` plugin is pinned to `1.8.0-beta.13`, matching
`better-auth`. It uses RP ID `rezics.com`, RP name `REZICS`, the configured issuer
as its expected origin, and requires a resident credential and user verification.
The native `/api/auth/passkey/*` routes remain private. Auth aliases require the
issuer `Origin`, reject queries and unknown JSON fields, return `no-store`, and
share the native `/signin` attempt budget. Errors use fixed codes.

| Route | Contract |
| --- | --- |
| `POST /signin/passkey/options` | `{}`; returns discoverable `PublicKeyCredentialRequestOptionsJSON`, including `userVerification: "required"` and no credential allow list, plus a ceremony cookie. |
| `POST /signin/passkey` | `{ response, client_id, scope }` and ceremony cookie; verifies an assertion. Protected accounts continue with [installation proof](#installation-and-approval). Only completed sign-in returns the session proof and cookie. |
| `POST /passkeys/register/options` | Session cookie and `{}`; returns `PublicKeyCredentialCreationOptionsJSON` plus a ceremony cookie. |
| `POST /passkeys/register` | Session and ceremony cookies and `{ response, name? }`; verifies, stages, approves and applies `add-passkey`, returning 201 `{ id, name, created_at }`. Names contain 1–128 characters after trimming; absent names are null. |
| `GET /passkeys` | Session cookie; returns `{ passkeys: [{ id, name, created_at, last_used_at }], truncated }` for this person only. Return up to 32 rows. A 33rd row sets `truncated` to true. `last_used_at` is null before the first sign-in. |
| `POST /passkeys/remove` | Session cookie and `{ id }`; stages, approves and applies `remove-passkey`, with a committed credential floor receipt and bounded session revocation, returning `{ success: true }`. |

## Rename or register a passkey

Passkey label rename is an own-human, fresh-session `POST /passkeys/rename` with
`{id,name,reviewed_account_id}` and exact `{id,name}` acknowledgement. Names are trimmed, nonempty and at most
128 UTF-16 units. It changes only the label, without advancing the credential floor or revoking sessions.
A changed account or unowned credential refuses the write. A lost response requires deliberate current-label
review; that observation does not establish the earlier command's outcome. Human credential retirement requires
a password or passkey to remain; account keys cannot substitute for an interactive credential. Consent Allow and
reduction refuse a changed reviewed grant set at the final native writer, including changes after initial preparation.
An absent consent row is an empty grant with a null pending reference. Requested-scope queries reach the consent
read boundary parser; unrelated query parameters remain refused.
Session/client/consent inventory retains catalogue-derived bounds; Security, passkey and registration projections
retain their fixed budgets. Enrollment requires the pinned `rezics.com` / `REZICS` RP. Current-session review after
a lost password replacement acknowledgement does not renew the original opening epoch or confirm that command;
its exact retry remains unknown when native revalidation refuses it. Successful human password-retirement fixtures
enroll an actual native passkey; independent account keys alone do not qualify that fixture.

Enrollment responses use [`packages/auth-contract/src/passkey-enrollment-response-bounds.ts`](../../packages/auth-contract/src/passkey-enrollment-response-bounds.ts).
Bound the pinned complete creation DTO and exact credential-effect acknowledgement; stop malformed
preparation before the browser prompt and retain unknown custody after ambiguous dispatch, without retries or new calls.
Sources are the installed Better Auth passkey 1.8.0-beta.13 registration producer, SimpleWebAuthn server 14.2.1
`generateRegistrationOptions`/`generateChallenge`/`parseAuthenticatorData`, native `registrationInput`, credential effects,
and the passkey/user SQL schema. RP ID/name are the literals `rezics.com`/`REZICS`; issuer origin is verification
configuration. The plugin generates 32 random ASCII characters for the user handle (base64url ≤43),
independently of the account ID, and a 32-byte challenge (base64url ≤43). Both user labels come from
the authenticated user's email or, if absent, the account ID. Both must fit the Security limit of 1024
UTF-16 units. Oversized labels fail enrollment before the browser prompt.

Enrollment and bootstrap explicitly offer and verify EdDSA, ES256 and RS256 (`[-8,-7,-257]`) in that order.
This keeps the browser contract independent of the runtime's default algorithms. The configured DTO uses timeout
60000, attestation `none`, required resident key and UV with `requireResidentKey: true`,
`extensions: { credProps: true }`, and empty hints. No custom extensions or authenticator attachment are configured. Exclusion retains ≤32 credentials and the
seven pinned transport spellings; absent transports and the native empty-string storage default mean no hint.
Credential IDs are base64url. The authenticator length field is uint16; the tighter existing 16384-byte native
registration request ceiling also bounds each admitted ID's encoded length by 16384. SQL text alone gives no such
bound: larger imported IDs, unknown/repeated transport lists beyond seven, excess historical owner rows and
unconfigured options remain unqualified and make preparation unavailable, never a partial ceremony.

Budgets use `S(n)=2+6n` for a JSON string (including escaping), `A(k,b)=2+kb+max(0,k−1)` for arrays, and the sum
of quoted field names, colons, commas and values for closed objects. Base64url uses `2+n` rather than `S(n)`.
The exported options formula includes every supported field and 32 maximum exclusion descriptors. Actual plugin
success bytes are counted before fatal UTF-8/JSON decoding, then completely projected before JSON publication;
invalid output publishes no challenge cookie. Valid output forwards the existing Set-Cookie unchanged. No query,
challenge count, service deadline, freshness proof, effect digest/replay, approval, cap or epoch fence changes.
The closed 201 has the exact effect ID, name and created_at: new IDs are UUIDs; retained receipt IDs use the existing
1024-unit Security ID allowance, names are trimmed 1–128 units or null when absent, and dates use the 27-unit ISO
allowance. Its formula is the closed three-field object; fixed native errors have a separate closed envelope.

## Bind a credential effect to a verified ceremony

The closed `CredentialPurpose` and `CredentialEffect` contracts retain the four
operator-manageable purposes: `set-password`, `remove-password`, `add-key` and
`remove-key`. The separate own-human `PasskeyPurpose` is `add-passkey` or
`remove-passkey`; `PasskeyEffect` describes their public credential material.
`CredentialFloorPurpose` records both sets in shared stages, approvals and floor
receipts. Passkeys belong only to their human owner; operator openings and
automated-account credential management exclude passkeys. The public passkey aliases operate only on the current person's
credentials. Installation can only stage a public credential produced by successful WebAuthn verification;
public credential-effect commands cannot install arbitrary passkey material.
The host dispatches passkey removal to the own-human `stagePasskeyEffect` port;
`stageCredentialEffect` keeps its password/public-key input and four-purpose result.
Passkey consumption uses the separate `consumePasskeyAuthorization` port.
The kernel binding opts into all floor purposes with `passkeys: true`; existing
password/public-key-only trusted hosts keep their original approval types and
refuse passkey effects when that capability is absent.
The plugin's verification hooks enforce the authenticator's verified UV flag and
hand registration to credential effects before native persistence.

The registration operation key derives from the ceremony challenge. Its encrypted
stage binds the verified public credential, exact ceremony response and name,
person, client and scopes. A retry after a lost response resolves that stage and
revalidates the committing approval before returning the same saved public result;
it never installs a second passkey. Removal advances the Access floor by exactly one before the
Auth transaction deletes the selected credential, revokes all of the owner's at most
64 sessions and commits its immutable effect receipt. The consumed approval and
floor receipt bind the exact route, account, opening, operation, effect reference
and digest. Current-time validity is rechecked through commit; a revoked source
session cannot replay the removal or advance the floor again. Removing
the last interactive credential (password or passkey) is refused with 409 and
`effect_status: "not_applied"`. A person can have at most 32 passkeys; another installation is 409.

## Revoke a session

Security consumers require the exact command envelope with its status; the generic passkey 409 response
does not disclose whether the refusal was last-credential protection or a stale selected effect.

`POST /sessions/revoke` returns exactly `{}` on 200, clears the current session's cookies when that exact current
session is selected, and returns `{ error: "authentication_denied" }` for unknown/foreign targets (404). A 409
stale review adds `code: "stale_review"`. `POST /passkeys/remove` returns exactly `{ success: true }` on 200;
step-up returns 401 `{ error: "step_up_required", effect_status: "not_applied" }`, and other passkey refusals return
`{ error: "credential_effect_denied", effect_status: "not_applied" }` with the native status. The attempt wrapper
returns 429 `{ error: "authentication_denied" }` before the removal handler. The closed response DTOs and exact
UTF-8 maxima are `securityActionResponseByteBudgets.session = max(utf8('{}'), utf8('{"error":"authentication_denied"}'),
utf8('{"error":"authentication_denied","code":"stale_review"}'))` and
`.passkey = max(utf8('{"success":true}'), utf8('{"error":"step_up_required","effect_status":"not_applied"}'),
utf8('{"error":"credential_effect_denied","effect_status":"not_applied"}'),
utf8('{"error":"authentication_denied"}'))`. These command envelopes do not depend on catalogue size.

`POST /sessions/revoke-others` takes `{ current_session_id }` from the Security review. The issuer verifies the
presented cookie, matching reviewed session, current own-human `account:manage` scope, and password or passkey
authentication within 600 seconds. It serializes against session establishment on the bounded owner's row,
rechecks and locks the exact current session, then deletes up to 63 other stored sessions in one transaction.
The issuer refuses revocation until any unbounded session history has been trimmed.

The closed 200 response is `{ revoked_count }`, counting the other live sessions removed in that transaction.
Zero is a successful no-op for live sessions. Expired rows may be removed without contributing to the count.
The response sends no cookie. A changed review is 409 `stale_review`; fresh Security authentication is requested
with the existing 401 `step_up_required` response. The Security page exposes this advice only for a complete,
bounded session inventory. After step-up the member reviews the replacement native session before submitting.

Deleting a session denies later confidential code exchanges and refreshes bound to that exact session.
The account epoch stays intact, so the kept session and its refresh family can still issue.
Already issued API access tokens retain their existing lifetime of at most five minutes. Refresh issuance
overlapping the deletion can only produce a child bound to the now-ended session, which cannot refresh again.
Fresh authentication itself replaces the previous issuer session when one is presented. A Website family from
before that replacement still belongs to its original issuer session. After an interrupted response the Security
page can read current sessions again, without claiming a count for the interrupted operation or reissuing it.

## Account chooser and global sign-out

The private sign-in projection signals `X-Rezics-Account-Chooser: 1` when this browser has a login
or a saved choice. Same-origin `POST /signin/accounts` lists the current session ID and up to four
other available native logins. The issuer encrypts retained signed cookies in a seven-day HttpOnly
host-only cookie. The browser receives display labels and session IDs, never the bearer values.
Only interactive first-party logins can be retained. Every selection rechecks the original native
session, client, account and consent. Selection issues no new session or authentication time.

Only the list can add an optional `profile` beside the active account and each saved login. After
session admission, Auth requests one batch of up to five distinct account IDs through the internal
chooser binding. Kernel projects only public display name and handle for active unfenced human actors.
Auth uses the bounded `name` and `preferred_username` fields and omits invalid or unavailable labels.
The list waits up to 400 ms for this display advice. A late projection cannot change its result.
The browser caps the list at 48 KiB, allowing five escaped 1,024-unit names and handles in addition
to the original 16 KiB. No profile enters saved cookies, commands or session authority.

Use `action: list` for the read. Supply the reviewed `current` session ID (or null when signed out)
for all changes. `add` moves the active login into the chooser and clears the active cookie.
`select` swaps in a retained `target`. `forget` revokes that saved login. Revoked entries cannot
be selected, even from an older encrypted cookie. An ordinary credential replacement without
an explicit add keeps its existing session retirement behavior.

`POST /sessions/revoke-all` requires the same fresh Security review and exact
`current_session_id` as signing out other sessions. It advances the reviewed account's
authentication floor, deletes native sessions from retired epochs and clears the active browser
cookie. Logins at a newer epoch and other accounts survive. An interrupted command must be
reviewed again before any further action.

The installed Vault Web client's signed ID token includes its native `sid`. Its private
`POST /internal/vault/session` accepts a JSON account and session ID with a dedicated bearer
`VAULT_SESSION_SECRET` and no cookies. Only a live account, session, client and consent return
204. Refusal returns 403. The listener belongs on Account's private port, never the issuer's public
routes. [Vault pairing](../vault/identity.md#rezics-account) owns consumer configuration.

## Verified login and recovery email change

Security opens a private change review for the cookie-authenticated interactive account after password or
passkey step-up. An unverified existing address requires a current mailbox code. The new address always
requires its own code. Entering a code only confirms its address. The account owner reviews the two addresses
and explicitly applies the change within the same operation.

Auth reserves the normalized destination before asking Access to advance the account's credential epoch.
The exact Auth apply transaction changes the verified login and recovery address, revokes sessions from the
previous epoch, and records the previous-address notice. The member signs in with the new address. A competing
credential or recovery action that commits first makes the old review stale. Exact previously admitted work
can finish after the original mailbox expiry, and Auth maintenance reconciles an interrupted apply or notice.

Deployment supplies `emailChangeDelivery` and installs `createEmailChangeProofVerifier` in the native Access
binding. The receiver supports current/new verification codes and the previous-address notice under separate
stable IDs. The notice carries no credential or new address. An accepted receipt proves receiver custody.
Without these capabilities, Security reports the feature unavailable. Local Auth assembly installs the
owner-only sink in `.temp/local-stack/email-change`. The owner can copy the development code from the private
message record into Security. File names hash the delivery IDs and contain neither address nor code.

Every own-human credential stage, approval and application requires `auth_time`
within the last 600 seconds, read from the native session row with cookie caching
and refresh disabled. This includes `/credential-effects/approve`, password
changes and the passkey aliases. An older session receives 401
`{ error: "step_up_required", effect_status: "not_applied" }` before any credential
or approval change. Client input cannot supply authentication time. Operator and
automated paths retain their existing rules; passkey listing and sign-in do not
require fresh authentication.

The [cost table](cost-contract.md) separates sign-in and list work from registration and
removal. [`passkeys.test.ts`](test/passkeys.test.ts) and [`credential-freshness.test.ts`](test/credential-freshness.test.ts) exercise software
P-256 authenticators through real handlers, PostgreSQL and kernel capabilities.
The six ordinary growth cases retain their original 1/8/64 scales and bounds.
Consumable registration/removal fixtures prepare a fresh native ceremony and
selected credential for the scale's warmup and every physical measured invocation,
including runs discarded by the shared harness. Setup restores the capped native
session neighborhood outside capture and retains committed effects, consumed
approvals and expired challenge history. Keep the complete samples of any failed growth check.
