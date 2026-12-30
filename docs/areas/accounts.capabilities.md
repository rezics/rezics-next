# Accounts capability acceptance

Start with a real person signing in, then repeat the affected operation as someone whose authority
changes before completion. Check what the person sees, which record changed and whether an earlier
credential can still be used.

- [Account outcomes and owners](accounts.md) · [Policy](../capabilities/accounts/README.md) · [Public scope](../products/scope.md)
- [Credentials and sign-in](#authentication) · [Connecting an app](#account-centre-and-developer-connections)
  · [Library devices](#library-device-authorization)
- [Permission and exposure](accounts/authority.md) · [Agent identity and profile](accounts/authority.md#agent-identity)
  · [Membership and bans](accounts/authority.md#membership-and-ban-protection)
- [Trash and staff recovery](../capabilities/accounts/deletion.md#personal-trash-and-platform-retention)
- [Preferences and erasure](accounts/lifecycle.md) · [Account journeys and API capture](accounts/walk-evidence.md)

## How to establish a result

[Native personas](../../services/kernel/test/support/personas.ts) supply accounts, including a bearer
held before suspension, suspended sign-in, revoked token, unscoped caller and delegated agent. The
participating producer provides its own resources and grants. Sign-in, ordinary consent and profile
editing need no catalogue release.

Use [verification](../development/verification.md) to select commands. Examples start at the repository
root. Run each native suite through its owning workspace. A fixture can isolate a page failure.
Record a composed result only after observing the original action and its effect through the native
boundary. Capture phone and desktop separately. Bind every result to its actual revision.

## Authentication

[Sign-in policy](../capabilities/accounts/sign-in.md) · [Session lifecycle](../capabilities/accounts/sessions.md) ·
[Account outcomes](../../specs/account-lifecycle-outcomes.test.ts)

1. Register through Better Auth. Claim the pending handle for the same immutable account. Confirm
   that only that person's credential opens the session. Test an anonymous visitor, a human, an
   automated actor, an organization and expired, revoked and fenced credentials.
2. The zero-scope `login` client establishes identity. The registered website client requests consent
   for its own scopes. Return through its registered callback to a bounded destination. After mount,
   signup requirements and viewer advice use the Auth page's same-origin POST backend.
3. Interrupt sign-in after submission. Clear the password, show the uncertain result and require a
   deliberate current-session check. Never replay an unconfirmed sign-in.
4. Recover access, step up and sign out. Access commits its epoch fence and durable receipt before
   Auth revokes sessions. Late recovery cannot reverse that decision. Repeat with a reinstated account.

| Attempt                                                                            | Required observation                                                                                                                                 |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Use a bearer held before suspension on any route                                   | HTTP 401, `invalid_credentials` and `WWW-Authenticate: Bearer error="invalid_token"`                                                                 |
| Sign in while suspended with the correct password                                  | HTTP 403 `ACCOUNT_SUSPENDED`. No session, cookie or token                                                                                            |
| Supply the wrong password while suspended                                          | Same refusal as an active account                                                                                                                    |
| Present a verified suspended bearer without a fence in the isolated defensive case | Kernel HTTP 403 `account_suspended`. Only [the defensive test](../../services/kernel/test/access/suspended-bearer.test.ts) constructs this condition |

```sh
bun run --cwd services/auth check test/workflows.test.ts
bun run --cwd services/kernel check test/access/account-lifecycle-outcome.test.ts \
  test/access/session-revocation.test.ts test/access/suspension.test.ts \
  test/access/suspended-sign-in.test.ts test/access/suspended-bearer.test.ts
```

## Passwordless access

Follow the [device and recovery policy](../capabilities/accounts/sign-in.md#passwordless-accounts-and-device-approval).
Exercise [verified signup and total device loss](../../services/auth/test/passwordless.test.ts),
cancellation, duplicate completion, upgrade and retirement of password access. Require the second proof
before issuing a session or OAuth authority. Copy a synced credential and cookie to another installation
and verify it cannot approve itself. Check refusal, revocation during approval, returning sign-in,
temporary access, spare-key enforcement, downgrade, hold cancellation and retirement of prior sessions
after recovery. Verify real browser renewal and public-client token binding independently.

## Phone authenticator and backup codes

An admitted account sets up its phone authenticator, signs in, re-verifies one session while another
stays stale, rotates its backup codes, replaces its phone and disables the factor when needed.

Auth owns the factor, HTTP aliases and Web Security lifecycle. Access owns the direct
Global grant and authentication floor. On an admitted shared check host, run
`bun run --cwd services/auth check --tests-only test/authenticator.test.ts`. The native suite uses migrated Auth and
Kernel stores, registered human accounts, the exact platform grant, a synthetic RFC 6238 phone and real Website
authorization and token issuance. It covers the exact grant from an ordinary sign-in through Security step-up,
enrollment, two distinct cookies, token revocation, single-use codes, TOTP and challenge replay, a shared account
attempt budget, factor replacement, backup rotation and platform revocation.
If the final platform check refuses a step-up, the previous session, challenge and backup code survive for a later
authorized retry. The Library device case refuses device approval before factor completion and verifies the completed
browser's AMR and freshness in the redeemed token through native Access. Record the native result independently.

The installed sign-in and Security stories are
[sign-in entry](../../apps/auth/src/stories/account/sign-in/sign-in-entry.stories.tsx) and
[Account Security](../../apps/auth/src/stories/account/security/account-security.stories.tsx). Sign-in exports
`AuthenticatorChallenge` and `BackupCodeChallenge`. Security exports `AuthenticatorSetup`,
`AuthenticatorBackupCodes`, `AuthenticatorEnabled` and `AuthenticatorStepUp`. Review the QR and manual key, one-time
backup reveal, rotation and the signed return from step-up on desktop and phone.

## Credentials, sessions and consent

Review a password change, enroll, rename and remove a passkey, revoke a session and approve or narrow
connected-app scopes. If delivery is uncertain, the next session cannot inherit the result.

- Preserve native catalogue bounds on session, client and consent inventories, fixed Security,
  enrollment and registration budgets and the website ceiling. Bind passkey rename to the reviewed
  account and change only the owned label. Retirement must retain a password or a passkey. Refuse a
  concurrent change to the reviewed grant.
- Use `createAuthHost`, issued clients, migrated isolated Auth and Kernel databases and production
  Kernel HTTP. Inspect persisted credentials, sessions and consent, then exercise the original bearer.
  Verify the fixed relying party, exact acknowledgements and uncertain submissions. Bind the supported
  receipt ring on the command pool and provide `KERNEL_RECEIPT_KEYS` in worker composition if absent.
- The Security, password change and passkey enrollment page fixtures cover individual controls.
  Independently observe the browser review, persisted result and replacement of the current
  session across Auth and Web on desktop and phone.

```sh
bun run --cwd services/kernel check test/access/credential-effect-outcome.test.ts \
  test/access/credential-effect-outcome-security.test.ts test/access/auth-session-capability.test.ts \
  test/access/auth-credential-capability.test.ts test/access/auth-consent.test.ts
```

## Account centre and developer connections

Accounts owns security and Connect behavior. [Web](web.capabilities.md#auth-pages) integrates the
pages and owns personal export acceptance. Exercise the following with a disposable issuer and
independent clients.

- Start at Account on desktop and phone. Follow each security link through the complete, unavailable and
  truncated states. Review a real session and disconnect a sign-in client. Check that the browser stays
  signed in and the client loses UserInfo access. The [inventory case](../../services/auth/test/security-inventory.test.ts)
  exercises the native owner, reviewer, visitor, consent and exchange boundaries. Confirm that viewing activity
  preserves the alert, marking the exact history clears it, and a new event defeats an older acknowledgement.
- In [Developer console](../../apps/auth/developers.md), create two clients under one application. Confirm
  that another account cannot use a test client. Publish one reviewed HTTPS client only. Approve, decline,
  switch accounts, disconnect, reconnect and retire. Exercise the [reader](../../examples/connect/README.md)
  with the real issuer and verify discovery, callback and proof with an independent library.
- Open a published organization profile from a listing and consent review. As two direct owners, submit
  from one console and verify the earlier review in the other becomes stale. Check member testing, removal
  before exchange, owner departure during publication, and exclusion from personal downloads. Exercise the
  [native organization journey](../../services/kernel/test/access/organization-management-grants.test.ts).
- In the [reader](../../examples/connect/README.md), request one known Book or edition. Sign in alone, then
  preview, change the saved state and confirm a new review is required. Approve the current snapshot and
  email, edit the book and confirm UserInfo still returns only the reviewed state, ID and type alongside
  the chosen email fields and pairwise subject. Withdraw reading access without ending email sharing or
  sign-in. Cover [point read projection](../../services/kernel/test/access/connect-reading.test.ts), absent
  Library permission and unavailable titles. Verify the preview session cannot issue an HTTP API token.
- Register with and without optional scopes. Check unavailable fields, switched accounts, changed values,
  sign-in alone and independent choices. Confirm the ID token omits optional data and UserInfo
  returns only approved fields. Narrow access in [Manage sharing](../../apps/auth/consent.md#manage-sharing),
  try an older revision and verify the five-minute limit from approval. Check the activity alert and ensure
  a grant for another client of the same app is unchanged.
- In a writable Realm, choose two reviewed apps and change their order. Verify the original head cannot
  replace a concurrent edit. On Home and About, confirm the exact listing opens without transmitting a
  Realm or viewer ID. Unlist the last client of one app, refresh, verify the other shortcut remains,
  and remove the unavailable selection. No connection or member privilege changes through this journey.
- Run the [review command](../../services/auth/review-apps.md) against a disposable Auth deployment.
  Reject a publication, resubmit the same links, refuse the earlier approval and publish only the new
  submission. Check the exact links from the public directory and authorization page. Confirm unlisting
  leaves sign-in working, a suspended owner disappears and suspension of a client retires it permanently.
- Under [Download my data](../../apps/web/src/settings/data-access.md#download-my-data), select private categories,
  confirm file contents across multiple watch parts, try a session replacement mid-read and independently
  verify the Library archive against its manifest. Follow the [Auth export](../../apps/auth/home.md#sign-in-and-app-data)
  link and download all three categories. Check paging, cursor expiry, cross-account refusal, the unchanged
  security alert and the absence of secrets and continuation state from every file.

## Library device authorization

The [Accounts contract](../capabilities/accounts/clients.md#library-device-authorization) and
[issuer endpoints](../../services/auth/device-authorization.md#device-authorization) own behavior. The entry remains gated.

- The mounted Auth page tests cover code entry, signed-in review and account switch, an explicit Allow or Deny,
  refusal of a stale review and the named renewal notice. The mounted Security page test reviews removing one
  exact permission and signing out a named device. The Library tests exercise the headless entry over its fixture HTTP issuer,
  the Library call, optional revocation, and device polling cadence.
- The native Auth test binds distinct browser sessions and accounts to two outstanding device requests. It covers
  denial, expiry, pacing, missing grant, one-time exchange, signed claims and the other account's unchanged
  floor. It also exercises cancellation after browser sign-out and ownership of Security session revocation.
  Run `bun run --cwd services/auth check test/device-authorization.test.ts`.
- [Device grant cases](../../services/auth/test/device-authorization.test.ts) cover named expiry, replay,
  racing refreshes, gate loss, narrower scopes and independent devices with identical labels on one account.
  [The composed MFA case](../../services/auth/test/authenticator.test.ts) uses the native issuer and Access
  to check authentication evidence and live token refusal after reduction or revocation. The existing CLI
  and browser remain usable on the same account.
- [Native Access cases](../../services/kernel/test/access/gates/granting.test.ts) exercise ordinary Global
  grant and revoke. [Library device authentication](../../services/kernel/test/access/authentication-work.test.ts)
  rejects bearer presentation, a mismatched DPoP method, URL, access-token hash or key, and requires a fresh
  issuer answer on cached signatures. An issuer outage fails closed.
- The [composed device walk](../../apps/web/scripts/device-authorization-walk.ts) uses the real Library host command,
  two independent browser contexts, native Auth and Kernel. It exercises cross-account refusal and reads with
  fresh proofs for the original access tokens after one account revokes its session. It reports outcomes without recording codes
  or credentials. Run the walk with shared capacity and both native and browser admission.

```sh
REZICS_WALK_DEVICE_AUTHORIZATION=1 bun services/auth/scripts/dev-stack.ts walk -- \
    bun apps/web/scripts/device-authorization-walk.ts
```
