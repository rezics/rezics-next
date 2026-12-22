# Connect a device

Vault works offline before sign-in. Choose one pairing authority for a sync deployment. The user
enters the 12 characters displayed on their device in a browser. Codes expire ten minutes after
issue. Spaces, hyphens and letter case do not matter. Only enter a code from your own device.
The device exchanges a separate random ticket once. Neither value is a vault password.

When you return to Vault or reconnect, the client checks for approval. An approved session
stays in memory through an interrupted profile read or publication. This retry does not redeem
the ticket again. If the response carrying the session itself is lost, start again with a fresh
code. The client saves the session encrypted to your profile after unlock. Restarting before the
first unlock can require another approval. Local use stays available after sign-out.

Disconnect ends the server session when reachable. A session expires after 30 days and the next
pairing uses a fresh ticket. Revocation denies that device even with a current session. A revoked ID
returns HTTP 423. A fresh pairing requires browser approval and gets a different device ID. Losing
access to a vault returns HTTP 403 and leaves the device session active. Require a
reverse proxy to limit unauthenticated starts, submissions and polls. Do not log bodies, authorization,
cookies, sign-in queries or callback parameters. Serve the public endpoints over HTTPS.

## REZICS Account

Hosted sync is a closed beta. [Vault Web](../../apps/vault/README.md#hosted-web) handles browser
approval at `/auth/vault` on its own origin. Configure that origin as `VAULT_WEBSITE` on Sync,
and configure Sync's public origin as `VAULT_SYNC_ORIGIN` on Web. Use exact HTTPS origins without
paths, user information or trailing slashes. HTTP loopback is for local fixtures only.
Share a dedicated random 32-byte base64url `VAULT_PAIRING_SECRET` between Web and Sync.
The browser sees no service credentials. Web sends the authenticated account subject, the current
grant generation and the pairing code over this back channel. Sync must observe that same generation
before accepting the approval.

For the hosted browser's own connection, `GET /auth/session` checks the active grant and returns
the account and a session-bound CSRF token with caching disabled. After confirmation, the browser
submits its own fresh code to the same-origin approval endpoint. A changed session invalidates the
confirmation. Other servers and devices keep the manual code flow.

Configure `VAULT_ACCESS_ORIGIN` and a separate random 32-byte base64url `VAULT_ACCESS_SECRET`
on Web and Sync for the internal Access service. Use HTTPS for Access across hosts. On the
private deployment network, Sync also accepts exactly `http://platform:8080` for
`VAULT_ACCESS_ORIGIN`. Keep this traffic inside the isolated Docker network. Keep both server
credentials out of clients and logs. Do not configure an OIDC issuer on hosted Sync. A missing
or mixed hosted configuration blocks access. Use a fresh preview database for the approval
and session schema.

An unauthenticated start creates a challenge with no account authority. On approval, Sync posts
only the account subject to `/internal/vault/access`. Access checks the active account and its
direct Vault grant. Sync stores the returned generation with the approval and checks it again
before the device can consume the ticket. Every authenticated operation checks the session's
generation anew. Streams check before each later hint and every ten-second heartbeat, and close
on denial or failure. The service never caches a successful decision across requests.

Revocation, expiry or an inactive account stops hosted sync. A new grant cannot revive an
existing approval or session. HTTP 401 tells the device to pair again. A failed or unavailable
Access check, including the operator's emergency stop, returns 503. Retry the same ticket if
it is still valid. Sign-out remains available. An operator can suspend hosted access by disabling
`VAULT_ACCESS_ENABLED` at Access, independently of any Vault client or Sync rollout. This
suspension alone does not rotate grants. Resume only after verifying account and grant state.

## Self-hosted OpenID Connect

Leave all four hosted settings unset. Register a confidential authorization-code client
using PKCE S256 and client_secret_basic. Set `VAULT_ISSUER` to the HTTPS discovery issuer,
`VAULT_CLIENT_ID`, `VAULT_CLIENT_SECRET` and `VAULT_REDIRECT_URI` to the exact registered values.
Use the public Vault service origin with path `/v1/login/callback` for the redirect URI.
The service asks for openid only. Keep the issuer stable. A distinct issuer creates a distinct
account namespace. A deployment must keep the same account authority for existing data.

The browser must allow the temporary encrypted `__Host-vault-pair` cookie on the approval origin.
The cookie binds one authorization redirect to its pending ticket, PKCE verifier, nonce and state.
Returning from another browser or restarting the Vault API interrupts that handoff. Reopen the
approval page and enter the code again if it is still pending. Canceling a valid code or denying
consent ends the pending request. Choose **Start again** in Vault for a new one.

## Recovery and delegated sessions

An account password reset by email must keep the original account subject. The same mailbox on a
new subject cannot retrieve the original Vault. Only a client with local key material can proceed.
The service permits a newly paired account to start a ten-minute recovery request and cancel its
own request. The approval is bound to the exact device, profile, deadline, ephemeral key and pairing
session. A second, previously enrolled installation signs the encrypted delivery after a local
passphrase check. A password change or device revocation invalidates conflicting deliveries.

A completed takeover uses the contact's own pairing flow. The optional delegation ID selects
one live grant. Every request rechecks the contact, grant and owner device. On hosted Sync the
owner needs beta access to release the transfer or reset the key. Redemption binds the delegated
session to both the contact's and the owner's current grant generations. A change to either one
requires fresh pairing. The returned subject continues to identify the contact.
A delegation cannot grant a REZICS Account session, create profiles,
access the recovery inbox, enroll devices or assign new emergency contacts. Ending the arrangement
stops new deliveries. The owner should review ordinary shares and replace credentials already released.
