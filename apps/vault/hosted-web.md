# Hosted Web

[Vault clients](README.md)

[Build the Web client](development.md#run-a-client) before configuring the
[session host](host/server.ts). For an independent sync deployment use the [service guide](../../services/vault/README.md).

## Origin and service configuration

Run `bun apps/vault/host/server.ts` behind an HTTPS proxy on a dedicated
origin. Forward only this host to port 8080. Exclude query strings, request bodies, authorization and
cookies from logs. Limit login, callback and pairing traffic. Use one instance so in-memory browser sessions return to their issuing host.
A restart loses short browser sessions and pending browser sign-ins. It preserves paired devices.

Set the bare HTTPS origins `VAULT_ORIGIN` (this app), `AUTH_ISSUER` and `VAULT_SYNC_ORIGIN`.
Register `rezics-vault-web` with Account using the public key corresponding to `VAULT_CLIENT_KEY`
(a private P-256 JWK with kid). Use the exact callback `/auth/callback`. Configure
`VAULT_ACCESS_ORIGIN` and `VAULT_SESSION_ORIGIN` on the private network. Set three different random
32-byte base64url values. Share `VAULT_ACCESS_SECRET` with Platform and Sync, `VAULT_SESSION_SECRET`
with Account and Sync and `VAULT_PAIRING_SECRET` only with Sync. Use this app's origin as Sync's
`VAULT_WEBSITE` and include it in `VAULT_ORIGINS`. See [hosted pairing](../../services/vault/identity.md#rezics-account)
for the private addresses, deployment order and revocation behavior.

## Account changes and offline behavior

Choose **Manage or switch REZICS account** from the lock screen, pairing page or sync settings.
Switching or signing out of Vault ends hosted sync for devices connected through that Account
login. Signing out leaves other products signed in. For 30 days this browser waits for an explicit
sign-in before starting SSO again. Use **Manage sessions and devices** to revoke a different login
or sign out everywhere. Switching accounts does not unlock an existing local profile.

Every online shell and approval checks the current grant and native Account session. The approval form posts
the device code to the same origin. The service worker only falls back to a previously installed shell
on a network failure. Revocation cannot withdraw an offline copy. Keep local export available.
