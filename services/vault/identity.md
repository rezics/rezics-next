# Connect a device

Vault works offline before sign-in. Choose one pairing authority for a sync deployment. The user
enters the code displayed on their device in a browser. An approved code expires in ten minutes.
The device exchanges its separate random ticket once. Neither value is a vault password.
Disconnect ends the server session when reachable. A session expires after 30 days and the next
pairing uses a fresh ticket. Revocation denies that device even with a current session. A revoked ID
returns HTTP 423. A fresh pairing requires browser approval and gets a different device ID. Losing
access to a vault returns HTTP 403 and leaves the device session active. Require a
reverse proxy to limit unauthenticated starts, submissions and polls. Do not log bodies, authorization,
cookies, sign-in queries or callback parameters. Serve the public endpoints over HTTPS.

## REZICS Account

Set `VAULT_ORIGIN` on Website to the exact sync service origin, and `VAULT_WEBSITE` on the sync service
to the exact Website origin. Provision `VAULT_PAIRING_SECRET` in both server environments as the same
dedicated random 32-byte value encoded in base64url. Never send this value to a client. Website
requires the existing signed-in session, allowed origin and CSRF check at `/auth/vault`. Only the
approved account subject and pairing code cross the back channel. The sync service has no Website
client key or Website session. Account lifecycle and disaster recovery must fence existing Vault
sessions at the sync database before enabling hosted account erasure or restoring traffic.

## Self-hosted OpenID Connect

Leave the Website pairing variables unset. Register a confidential authorization-code client
using PKCE S256 and client_secret_basic. Set `VAULT_ISSUER` to the HTTPS discovery issuer,
`VAULT_CLIENT_ID`, `VAULT_CLIENT_SECRET` and `VAULT_REDIRECT_URI` to the exact registered values.
Use the public Vault service origin with path `/v1/login/callback` for the redirect URI.
The service asks for openid only. Keep the issuer stable. A distinct issuer creates a distinct
account namespace. A deployment must keep the same account authority for existing data.
