# Registration, sign-in and recovery

[Account rules](README.md) · [Create an account](../../products/platform/accounts.md#create-an-account) ·
[Security](../../../apps/auth/security.md#security)

The first decision is which account is signing in. The current protection level determines the
proofs it must provide. An approved device, a passkey and a Vault key serve different purposes.

## Auth ownership and registration

Auth owns credentials, login and recovery email, native sessions, refresh families, authentication evidence,
signing keys and JWKS, client registration, consent and token issuance. Access owns handles, profiles, state,
operators, memberships, grants, birth dates, content preferences and private account data. Better Auth’s
`user.id = account_id` names a credential owner. Its mandatory profile placeholders are inert. Services needing
mail use a trusted Auth port. The address stays in Auth. See [Auth][auth-service], [Auth schema][auth-schema],
[account schema][schema] and [application configuration][auth-boundary].

Credentials belong to actors. Organizations have no login. An actor starts a session with its own credential or
through an [approved operator opening](management.md#operators-and-automated-accounts). Even then,
the operated actor owns the session and is the token subject. A human must keep an interactive credential.
Adding or removing independent credentials leaves an automated actor’s identity and kind unchanged.
See [Better Auth][better-auth], [credential effects][credential-effects] and [session hooks][auth-service].

The credential catalogue includes passwords, passkeys, TOTP with backup codes, and account-owned signing
keys used through `private_key_jwt`. Either kind of actor can use a signing key. [Passkeys][auth-passkeys]
currently require a human’s own account. [Native checks](../../../services/auth/src/passkeys.ts)

People with Standard protection can [link a sign-in provider](../../../services/auth/sign-in.md#linked-sign-in-providers)
in Security after a fresh password or passkey sign-in. A provider subject belongs to one account.
Matching email addresses never create a link. A linked provider can start an ordinary browser login
with the account's existing second factor. It cannot authorize credential changes or replace the
last password or passkey. Disconnecting a provider ends the account's social sessions and pending
social second-factor challenges. Password recovery and an upgrade to Enhanced remove all links.
require user presence and user verification for `rp.id = rezics.com`.

Auth reads signup requirements and the current viewer through its same-origin POST after the page mounts.
The issuer receives the browser Origin and cookie under the private-read boundary. Registration proceeds
through a [durable workflow][auth-workflows].

1. Reserve the pending account and [handle](identity.md#handles) in Access.
2. Install credentials in Auth for that same ID. Credentialless automation skips this step.
3. Activate the account and handle claim in Access. Expired reservations release the handle.
   Orphan credentials cannot authenticate without an active Access account.

See [registration proof][registration-proof], [lifecycle commands][lifecycle] and [workflows][workflows].

## Passwordless accounts and device approval

Offer a discoverable passkey first. Bind the verified mailbox, pending registration, handle, account ID,
first installation and WebAuthn ceremony to each other and to the signup admission deadline. The first
registration uses a ten-minute email code. At the Account issuer verify user presence and verification,
exercise the new passkey, enroll the first approval device and confirm the independent Account recovery key.
Activation issues neither a password nor a session. Exact completion retries return the original account ID.
Cancellation invalidates an unused ceremony. [Native signup and recovery][auth-workflows]

An existing owner can switch after fresh authentication, successful passkey sign-in, approval enrollment
and verification of the independent recovery plan. Retire the password, obsolete challenges, prior sessions
and refresh authority through Access. Keep a working interactive credential and recovery path on every
change. The only bootstrap credential must be usable outside the account’s [Vault](../vault.md#device-unlock).

| Protection | Returning sign-in | New installation | Security changes |
| --- | --- | --- | --- |
| Standard | Password, verified passkey or linked provider, plus any configured phone factor | Same, with optional approval | Fresh password or passkey with any configured phone factor |
| Enhanced (default for new passwordless accounts) | Verified passkey and the enrolled installation's signature | Verified passkey and explicit confirmation from an existing approver | Fresh, action-specific approver confirmation |
| Advanced | Verified primary passkey and a separate external security key | Both proofs and existing device approval | Fresh hardware and approver confirmation |

### Approve a new installation

An installation can use Account, hold a Vault key or approve other devices. Show each permission
separately. Only initial protected registration or upgrade can bootstrap the first approver. Each later
enrollment requires an existing approver to authorize that exact key and scope. Losing the last device
does not reopen bootstrap.

Keep installation signing, interactive approval and Vault decryption keys separate. Never synchronize
the approval signing key. A synchronized primary passkey or user-verification credential still needs the
enrolled installation’s independent signature over each decision. Hardware assurance requires verified
provenance, non-exportability and user verification. A credential ID, backup flag or client claim alone
cannot establish it. Advanced requires a spare hardware key. [Native key enrollment](../../../services/auth/sign-in.md#installation-and-approval)

Hold the attempt after primary verification. No session, OAuth code or refresh grant may issue yet.
A returning installation proves possession silently where supported. For a new device show a QR code
for a trusted phone. Before biometric or device-lock confirmation show the target, time and requested
powers. Allow cancellation and denial. Bind the one-use challenge to the pending sign-in, issuer, subject,
client, installation public key, current authorization generation and exact action.

The policy ceiling is ten minutes. The [current browser flow](../../../apps/auth/security.md#account-protection)
uses a five-minute attempt. A shared computer can request temporary Account-only access for at most
ten minutes without renewal or enrollment. A combined [Vault transfer](../vault.md#device-unlock)
requires independent proof even when presented in one review. Account approval cannot release a Vault key.

Require the current policy for adding or retiring credentials, changing recovery details, promoting
devices and relaxing protection. No OTP, backup code or email reset can replace enhanced or advanced
approval. Revoke a lost device's authority, sessions, pending deliveries and future sync together.
Show remaining approvers and warn that previously decrypted copies cannot be recalled.

Public clients bind both access and refresh tokens to proof of possession under
[DPoP](https://www.rfc-editor.org/rfc/rfc9449). Use short-lived browser cookies with
[device-bound renewal](https://developer.chrome.com/docs/web-platform/device-bound-session-credentials)
where available. Always require independent installation evidence for protected enrollment, pairing
and sensitive actions. A copied cookie must not enroll its own replacement key.

### Recover after losing all approval devices

Use a surviving approver if possible. For total device loss, start with the saved Account recovery key
and previously verified mailbox. Enhanced requires a fresh mailbox code. Advanced requires the registered
spare hardware key in addition to the independent recovery proof. Email cannot replace that key.

Notify old channels, wait at least 72 hours and let the owner cancel in Security. An unverified request
cannot lock out the owner. After the hold the person repeats the proofs within seven days. Auth issues
a ten-minute replacement ticket. Check the original key, current generation, pending authorization and
fresh bootstrap credentials. [Native recovery][auth-workflows]

Apply the Access fence before replacing credentials. Enroll a fresh passkey and approver, retire previous
sessions and approvals and rotate recovery material. Preserve the subject and protection level. Access reads
the committed replacement before clearing its fence. Never set a password implicitly or supply a Vault
key. Explain permanent loss if no recovery route remains. Keep secrets out of logs, analytics, URLs and
public profile data.

## Phone authenticator and backup codes

Auth keeps one verified authenticator and at most one pending setup per account. The service requires an exact direct
`gate:account_authenticator` Global grant for setup, management and interactive factor verification. The account must
also hold its ordinary `account:manage` authority through a consented client to manage the factor. An admitted
ordinary sign-in shows the Security step-up action without exposing factor status. Security shows the management
controls to the signed-in owner once the security profile and native management permission are current. The Auth API
accepts the interactive session of either actor kind. Operator openings and account-owned signing keys retain their
independent credential paths.

Setup shows a QR code and a manual key for a phone authenticator. The new six-digit code confirms the exact staged key
for the reviewed account, session and factor generation. Replacement requires a code from the current authenticator
before staging the new one. Confirmation displays ten backup codes once. Rotation accepts a current authenticator code
and replaces the whole backup set. Disabling accepts a current authenticator code and removes the factor and backup set.
Enable, replacement and removal advance the native Access authentication floor before the Auth transaction commits
and retire all existing sessions. If the floor advances but Auth cannot commit, the previous factor state survives and
the owner signs in against that state to make a new attempt.

Auth verifies the primary password, passkey or linked provider before returning a five-minute opaque challenge. It keeps
the original actor, client, scopes, factor generation, Access floor and presented session binding. A challenge cannot
establish any session, refresh freshness or carry token authority by itself. The same completion boundary serves
sign-in and step-up. Backup verification removes one keyed code digest in the same Auth transaction that consumes the
challenge and establishes the session. TOTP verification accepts a one-step clock skew on either side and consumes the
counter across the account, including setup confirmation and management. A previously accepted time step cannot be used
again. Verification also shares the actor's five-attempt, five-minute budget across methods, sessions and peers. Native
peer limiting uses the trusted transport address. Setup keys and backup codes go only in private no-store replies.
Completed MFA records the verified primary followed by `otp` and `mfa` with the completion time in the native session.
[Native authenticator evidence](../../areas/accounts.capabilities.md#phone-authenticator-and-backup-codes)

## Credential freshness and recovery

A passkey rename binds the reviewed human account and exact credential ID. Only the label changes.
Sessions and the authentication floor remain. The bounded acknowledgement confirms the submitted label.
After an uncertain response, a later read of the label cannot settle the earlier operation. Retiring a
human credential must leave a password or passkey. A signing key cannot replace interactive access.

Sensitive operations require fresh authentication from verified session evidence. The caller cannot supply
the time. The step-up contract pairs `x-step-up` with `x-action` and specifies maximum authentication age
and acceptable methods. Failure requires HTTP 401, a Bearer `insufficient_user_authentication` challenge and
`max_age`. Claims `auth_time` and `amr` convey freshness and methods (`pwd`, `hwk` for passkeys,
`federated` for linked providers, and `otp` and `mfa` after a second factor).

[Credential effects][credential-effects] enforce 600 seconds for an own-human action. [Website authorization][website]
honors OIDC `max_age`. The [generic request contract][request-access] still lacks the universal step-up metadata
and challenge. [Auth][auth-service] currently records passkeys as `pop`. See the
[Kernel claim and verification contract][auth-claims].

For password recovery, Better Auth verifies the token. A bound single-use proof and an Access-first
barrier protect replacement. Unknown, inactive and automated addresses receive the same start response
without recovery mail. An automated account’s operator resets credentials or revokes its sessions.
Recovery cannot upgrade a stale session. Only trusted evidence of a newly established credential can
clear its recovery fence. See [service][auth-service], [proofs][barrier-proofs], [Access barriers][auth-barriers]
and [guarded human recovery][auth-recovery].

## Change a private email address

Auth verifies the mailbox and applies a change for the exact reviewed address generation. The fresh
own-human Security profile and mailbox proof admit Auth’s immutable claim. Initial native execution
additionally requires the full `account:manage` decision for that human, including the consented client
scopes. A principal snapshot cannot confer new authority. A committed continuation covers only the same
operation.

Access raises the authentication epoch and commits an `email-change` fence before the address
compare-and-swap. Only the exact committed Auth change can clear that fence. Old sessions and API
credentials remain below the new floor. The person signs in with the new address.

Recovery or consent cannot replace a pending email fence. An earlier committed credential or recovery
transition defeats a stale email review. Deletion and later protective fences still apply. A lost-response
continuation reuses the exact native receipt after admission expiry, without renewing proof or granting a
new operation. Auth blocks delayed old-address sign-in and recovery at its own locked admission boundaries.
Addresses, mailbox tokens and delivery stay in Auth. [Native Auth barriers][auth-barriers-owner] ·
[Verified email change](../../../services/auth/sign-in.md#verified-login-and-recovery-email-change)

[Sessions and revocation](sessions.md) · [Protection acceptance](../../areas/accounts.capabilities.md#passwordless-access)

[schema]: ../../../services/kernel/db/access/schema.sql
[lifecycle]: ../../../services/kernel/src/access/lifecycle.ts
[auth-service]: ../../../services/auth/src/service.ts
[better-auth]: ../../../services/auth/src/better-auth.ts
[credential-effects]: ../../../services/auth/src/credential-effects.ts
[website]: ../../../services/auth/src/website.ts
[request-access]: ../../../services/kernel/src/request/access.ts
[barrier-proofs]: ../../../services/auth/src/barrier-proofs.ts
[auth-barriers]: ../../../services/kernel/src/access/auth-barriers.ts
[auth-schema]: ../../../services/auth/db/schema.sql
[registration-proof]: ../../../services/kernel/src/access/registration-proof.ts
[workflows]: ../../../services/auth/src/workflows.ts
[auth-passkeys]: ../../../services/auth/sign-in.md#passkeys-and-credential-freshness
[auth-claims]: ../../../services/auth/protocol.md#kernel-claim-and-verification-contract
[auth-recovery]: ../../../services/auth/recovery.md#guarded-human-recovery
[auth-boundary]: ../../../services/auth/configuration.md#application-boundary-and-configuration
[auth-workflows]: ../../../services/auth/workflows.md#durable-account-workflow-host
[auth-barriers-owner]: ../../../services/kernel/src/access/authentication-contract.md#native-auth-barriers
