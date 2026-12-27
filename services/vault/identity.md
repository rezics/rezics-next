# Connect a device

Local and independent profiles can work offline before sign-in. Choose one pairing authority for a sync deployment.
For manual pairing the user enters the 12 characters displayed on their device in a browser. Codes expire ten minutes after
issue. Spaces, hyphens and letter case do not matter. Only enter a code from your own device.
The device exchanges a separate random ticket once. Start, redemption and all session calls require
proof from the same installation key. Each client stores a non-extractable Web Crypto key in IndexedDB
per server and installation, outside portable data. A client without persistent key storage can keep
its key only for this run. A lost key requires a fresh device identity and pairing. Neither value is a vault password.

When you return to Vault or reconnect, the client checks for approval. An approved session
stays in memory through an interrupted profile read or publication. This retry does not redeem
the ticket again. If the response carrying the session itself is lost, start again with a fresh
code. The client saves the session encrypted to your profile after unlock. Restarting before the
first unlock can require another approval. Account vaults need fresh approval for each server key
release. After sign-out an offline unlock method can still open local data.

Disconnect ends the server session when reachable. A session expires after 30 days and the next
pairing uses a fresh ticket. Revocation denies that device even with a current session. A revoked ID
returns HTTP 423. A fresh pairing requires browser approval and gets a different device ID. Losing
access to a vault returns HTTP 403 and leaves the device session active. Require a
reverse proxy to limit unauthenticated starts, submissions and polls. Do not log bodies, authorization,
cookies, sign-in queries or callback parameters. Serve the public endpoints over HTTPS.

## Manual pairing page

Use the single column from [Vault setup](../../apps/vault/src/onboarding.tsx) on the
[browser page](src/pairing-page.ts). A card adds a second set of margins that can push the
notice out of view on narrow phones. Keep the notice in normal flow so it can wrap
and scroll. On short screens, tighten the gaps while keeping controls at least 44 CSS pixels tall.

Use the [shared neutral palette and font stacks](../../packages/ui/src/styles.css) with local
font fallbacks. The page stands alone without the app bundle or font downloads. Keep the
keyboard outline outside the field so the error border stays visible when focus returns.

## REZICS Account

Hosted sync is a closed beta. [Vault Web](../../apps/vault/hosted-web.md) handles browser
approval at `/auth/vault` on its own origin. Configure that origin as `VAULT_WEBSITE` on Sync,
and configure Sync's public origin as `VAULT_SYNC_ORIGIN` on Web. Use exact HTTPS origins without
paths, user information or trailing slashes. HTTP loopback is for local fixtures only.
Share a dedicated random 32-byte base64url `VAULT_PAIRING_SECRET` between Web and Sync.
The browser sees no service credentials. Web sends the authenticated account subject, the native
Account session ID from the signed ID token, the current grant generation and the pairing code over
this back channel. Sync requires both the same grant and the same live Account session.

For the hosted browser's own connection, `GET /auth/session` checks both authorities and returns
the account and a session-bound CSRF token with caching disabled. The visible signed-in client
submits its own fresh challenge on the same origin. The bundled Vault extension may submit on
its fixed extension origin with the matching browser subject, Web subject and CSRF token. It checks
the issuer subject before and after approval. After a Web session expires, only the fixed bundled
extension can initiate a form POST to `/auth/session` with the active issuer subject. Web
attempts an OIDC authorization with `prompt=none`, a fresh state and PKCE. Check the same
subject on return. An explicit Web sign-out blocks this shortcut. The callback only restores
the Web session. Approval still requires the separate CSRF-bound POST to `/auth/vault`.
Offer manual approval if the silent request cannot complete.
Enhanced or Advanced Account protection still requires the issuer's separate review.

Configure `VAULT_ACCESS_ORIGIN` and a separate random 32-byte base64url `VAULT_ACCESS_SECRET`
on Web and Sync for the internal Access service. Use HTTPS for Access across hosts. On the
private deployment network, Sync also accepts exactly `http://platform:8080` for
`VAULT_ACCESS_ORIGIN`. Set `VAULT_SESSION_ORIGIN` to Account's private HTTPS endpoint or exactly
`http://account-api:8083` on that network. Use a separate random 32-byte base64url
`VAULT_SESSION_SECRET` shared only by Account, Web and Sync. Keep private HTTP inside the
isolated Docker network. Keep credentials, request bodies and session IDs out of logs.
Do not configure an OIDC issuer on hosted Sync. Missing or mixed configuration blocks access.

Initialize a fresh database for this pre-release contract. Install Account first, Web second
and Sync last. Keep hosted access paused while provisioning both custody keys and verifying
the service credentials and origins. Each approval binds the grant, session ID and domain.

An unauthenticated start creates a challenge with no account authority. On approval, Sync posts
only the account subject to `/internal/vault/access`. Access checks the active account and its
direct Vault grant. In parallel Sync posts the subject and approving session ID to Account at
`/internal/vault/session`. It checks both again at redemption and on every data request.
Streams check both at open and every ten-second heartbeat. Data-free change hints between
heartbeats also check the current grant and local device session. Denial or failure closes the stream.

A browser sign-out or account switch calls `POST /v1/login/disconnect` with the pairing secret
and exact subject, generation and native session ID. Sync removes pending approvals and issued
sessions for that login, including devices enrolled before a Web restart. Other Account logins and
other products keep their own authority. Revoking the native login through Account Security also
ends those devices' hosted access. Neither operation erases encrypted copies or unlocks a profile.

Revocation, expiry or an inactive account stops hosted sync. A new grant cannot revive an
existing approval or session. HTTP 401 tells the device to pair again. A failed or unavailable
Account or Access check, including the operator's emergency stop, returns 503. Retry the same ticket if
it is still valid. Sign-out remains available. An operator can suspend hosted access by disabling
`VAULT_ACCESS_ENABLED` at Access, independently of any Vault client or Sync rollout. This
suspension alone does not rotate grants. Resume only after verifying account and grant state.

## Profile authority

A hosted subject can have one account-recoverable profile and one independent profile. Both can
own multiple vaults. The signed start request selects a domain. Pairing, redemption, device lookup,
reads, writes and recovery stay in that domain. Compare the exact recipient profile ID and both
public keys out of band. The ID commits to the domain and both keys. Clients recompute it before
sharing or accepting a directory. Emergency read access stays in the same domain. Takeover,
trusted-device recovery and master-password publication require independent profiles.

Set two independent random canonical unpadded base64url values of 32 bytes each only on hosted Sync.
`VAULT_RECOVERY_KEY` protects random X25519 content secrets. `VAULT_AUTHORITY_KEY` protects
separately generated Ed25519 signing seeds. Keep both distinct from all service credentials.
Each AES-GCM record authenticates the subject, profile, protection ID and purpose. Operators with
the database and both keys can read and sign for managed profiles. Possession of the content key
alone cannot authorize writes. Neither key opens independent vaults or signs destruction receipts.

After the live grant and issuer session checks, the installation signs its ephemeral RSA-OAEP
recipient in `POST /v1/login/managed`. A fresh managed session can request this release once
within ten minutes. Sync binds each encrypted reply to the subject, installation, profile and
purpose. The transaction records the release, creates Personal once under the immutable
protection ID and commits its public destruction key. The client keeps the destruction code
encrypted on the creating installation outside Sync and portable exports. If the reply is lost,
start a new pairing. The original local installation can retrieve the code after reconnecting.
Returning installations supply their expected profile ID instead of a new destruction key.
On an already connected copy, desktop passkey verification uses a separate in-memory approval.
The picker ends it when it closes. Sync caps it at three minutes even if the popup disappears
before sign-out and leaves the manager's encrypted ticket unchanged.

Keep the custody keys in separate protected storage outside database backups. A restored service
needs the original values. Replacing either without rewrapping strands managed profiles. Keep
the hosted gates closed if credentials are missing or a release cannot be authenticated.

## Self-hosted OpenID Connect

Leave all hosted settings unset. Self-hosting serves independent profiles only. Register a confidential authorization-code client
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

Account recovery must keep the original account subject. The same mailbox on a
new subject cannot retrieve the original Vault. A fresh hosted approval can release the account
profile. An independent profile still requires the owner's local unlock method, recovery code,
authorized device or previously arranged takeover.
The service permits a newly paired account to start a ten-minute recovery request and cancel its
own request. The approval is bound to the exact device, profile, deadline, ephemeral key and pairing
session. A second, previously enrolled installation signs the encrypted delivery after device
verification or a separate approval passphrase. A protection change or device revocation invalidates
conflicting deliveries. The status read returns only readiness. The signed installation request to
`POST /v1/recovery/request/:id/claim` returns the envelope once. Claim and completion check the
approver's live session and trust alongside the recipient's grant. A lost claim response requires a new
review. A temporary decryption session cannot acquire approval rights through that transfer.

For Enhanced and Advanced accounts the private issuer session check opens a five-minute review tied
to this account, login, grant and exact code. The Account page shows the last four characters and
requires a signature from the enrolled installation. Vault Web consumes the review with its original
session before sending the approval to Sync. A shared-computer Account session cannot start this flow.

When a new sign-in also requested Vault, the approver can continue into Vault on the same phone.
Only the signed combined decision creates a correlation ID. The ID carries no authority. It follows
one verified pairing and one request and expires by the original login deadline. The phone shows
the comparison code derived from the exact ephemeral recipient. Sharing requires a matching code
and fresh local verification. The Account-only decision leaves this link absent.

A completed takeover uses the contact's own pairing flow. The optional delegation ID selects
one live grant. Every request rechecks the contact, grant and owner device. On hosted Sync the
owner needs beta access to release the transfer or reset the key. Redemption binds the delegated
session to both the contact's and the owner's current grant generations. A change to either one
requires fresh pairing. The returned subject continues to identify the contact.
A delegation cannot grant a REZICS Account session, create profiles,
access the recovery inbox, enroll devices or assign new emergency contacts. Ending the arrangement
stops new deliveries. The owner should review ordinary shares and replace credentials already released.
