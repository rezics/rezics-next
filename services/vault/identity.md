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

Set `VAULT_ORIGIN` to the exact sync service origin when loading the Website Worker configuration.
This opts the Worker into the Vault bindings. Set `VAULT_WEBSITE` on the sync service to the exact
Website origin. Provision `VAULT_PAIRING_SECRET` in both server environments as the same
dedicated random 32-byte value encoded in base64url. Never send this value to a client. Website
requires the existing signed-in session, allowed origin and CSRF check at `/auth/vault`. The page
shows the account ID and sync server before submission. Switching accounts returns to an empty
form. The device code stays out of the URL. Only the approved account subject and pairing code cross the
back channel. The sync service has no Website client key or Website session.
Account lifecycle and disaster recovery must fence existing Vault
sessions at the sync database before enabling hosted account erasure or restoring traffic.

## Self-hosted OpenID Connect

Leave the Website pairing variables unset. Register a confidential authorization-code client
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
one live grant. Every request rechecks the contact, grant and owner device. The returned subject
continues to identify the contact. A delegation cannot grant a Website session, create profiles,
access the recovery inbox, enroll devices or assign new emergency contacts. Ending the arrangement
stops new deliveries. The owner should review ordinary shares and replace credentials already released.
