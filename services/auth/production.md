# Production Account host

The Account release runs the Auth Pages Worker and one native Bun origin at the same HTTPS issuer.
The origin owns Auth sessions, credentials, recovery, OIDC, the Auth DBOS executor and maintenance.
It runs native Access, account workflows and the command executor against the Platform database.
The process installs the same receipt protection and History command guards as Main. It accepts only
Account event declarations and compiles those validators on first use. No Knowledge HTTP server,
content handlers, product workers, Website or Vault are required.

## Provision and start

Use the repository Bun version and the locked workspace install, including development and platform
dependencies for Reylo and dbmate. Retain both services' SQL files, migrations, configuration and
workspace dependencies. Ship `contracts/actions.json` alongside the matching server revision and use the pinned offline Reylo analysis. Run from the repository root with
`NODE_ENV=production`. Inject secrets at runtime and keep them out of image layers and command logs.

1. Provision empty, separate PostgreSQL 19 databases for [Auth](configuration.md#database-and-checks)
   and [Platform](../platform/README.md#persistence). Supply canonical PostgreSQL
   URLs with explicit database names and appropriate TLS settings. Allow schema setup and use separate
   owner roles, with direct connections for DBOS and session advisory locks. Back up both stores and
   protect the Auth signing material. Keep the Main application database separate from both.
2. For hosted releases use the [release plan](../../tools/release/README.md#daily-use) and its
   [interruption procedure](../../tools/release/README.md#interrupted-migration). The tool invokes
   `migrate platform` then `migrate auth` with a separate read-only `ledger` query for each. The standalone
   `migrate` command below runs both in order. It reads only the database URLs and production mode. Both `serve` and
   `provision` require the singleton installation marker in `platform_control.installation` before any
   client registration or workflow starts. Keep the prior revision in service on failure.
3. Produce public bindings from this revision's compact action declarations. This step requires only
   `NODE_ENV=production`. It uses no database, deployment keys or HTTP host. The output provides
   `AUTH_SECURITY_SCOPE_CONFIGURATION` for Auth Pages and `WEBSITE_SCOPES` for Main. Regenerate both
   on catalogue changes and publish them after native registration succeeds.
4. Start the origin with the remaining settings. It registers the installed clients and starts Auth
   workflows and maintenance before listening. SIGTERM or SIGINT drains listeners, workflows and pools.

```sh
bun services/auth/scripts/production.ts migrate
bun services/auth/scripts/production.ts bindings
bun services/auth/scripts/production.ts serve
```

| Setting | Production value |
| --- | --- |
| `DATABASE_URL` | Platform database hosting native Access. Never point this at the Main application database. |
| `AUTH_DATABASE_URL` | Separate Auth database. Keep it private to Auth. |
| `KERNEL_ROUTE_KEY` | 32 random bytes in unpadded base64url. |
| `KERNEL_SESSION_KEYS`, `KERNEL_RECEIPT_KEYS` | Independent comma-separated rings of `version:base64url` entries. Use 1–4 versions numbered 0–255, current first, with at least 32 random bytes each. Retain receipt key versions until their receipts are re-keyed. Keep these settings consistent across consumers of the same Platform store. |
| `AUTH_ISSUER` | Canonical HTTPS origin, for example `https://auth.rezics.com`. Omit the trailing slash on every origin. |
| `AUTH_AUDIENCE` | Canonical HTTPS API origin. This is the stable audience even if the API is offline. |
| `AUTH_EXECUTOR_ID` | Optional name of this replica. The single origin defaults to `account-origin`. Use 1–128 ASCII letters, digits, colons, underscores or hyphens. |
| `AUTH_SECRET` | Dedicated, persistent, high-entropy secret of at least 32 characters. |
| `AUTH_STAGING_KEY` | Separate persistent 32-byte random key in unpadded base64url. |
| `AUTH_SIGNING_JWK` | One private P-256 JWK as JSON with `kty=EC`, `crv=P-256`, `alg=ES256`, unique `kid`, `x`, `y` and `d`. Native signing generations are durable. Never replace key material under an existing ID. |
| `TURNSTILE_SECRET_KEY` | Real site verification secret for the Auth hostname and the signup action. Install the matching public `TURNSTILE_SITE_KEY` on Auth Pages. |
| `AUTH_MAIL_FROM` | Verified sender. Configure either `CLOUDFLARE_ACCOUNT_ID` with a dedicated `CLOUDFLARE_EMAIL_API_TOKEN` or `RESEND_API_KEY`. |

Expose `0.0.0.0:8080` only to the trusted TLS proxy. Preserve the public Host, Origin, path, query,
cookies and method. Have the trusted edge replace `CF-Connecting-IP` with the real peer. Prevent direct
client access and bypass caching. The existing [Auth Pages routes](../../apps/auth/cloudflare.config.ts)
serve the pages, assets and server functions. Keep same-origin native requests, including signup POST,
discovery, JWKS and token exchange, on the origin behind those routes. Never route private Worker
requests through this issuer. A private `GET /health` returns 200 only when both databases answer.
It does not test external providers. Keep request bodies, cookies and authorization headers out of logs.

Allow outbound HTTPS to Turnstile and the selected [Cloudflare Email Sending](https://developers.cloudflare.com/email-service/api/send-emails/rest-api/) or [Resend](https://resend.com/docs/api-reference/emails/send-email) API.
The recovery adapter sends one plain-text message to the exact verified destination with the original
five-minute Auth recovery link. Disable link rewriting and tracking so the fragment reaches the browser
intact. A 4.5-second request timeout fits inside the Auth delivery deadline. Resend uses the delivery identity as the idempotency key. Cloudflare must confirm the intended recipient as queued or delivered. A successful send leaves external copy custody unresolved under the
[delivery contract](src/external-custody-contract.md). This adapter covers password recovery only.

### Restart a replica

Stop the old process before starting its replacement. Keep its executor ID, database and persistent
keys across provisioning, serving, upgrades and rollback. [Workflow recovery](workflows.md) uses this
ID to resume pending work. Assign a distinct, persistent ID to each concurrent replica. If replacing a
host that generated its own ID, retain that ID in `AUTH_EXECUTOR_ID` to recover its pending work.

## Private provisioning

An operator can create an ordinary human account with the deployed native workflows before opening
traffic. Run `bun services/auth/scripts/production.ts provision` in a one-off Account API container
with the migrated databases, the exact deployment settings and a private JSON document over standard
input. Supply `key` (a fresh UUID), `handle`, `email` and `password`. Keep this document in private storage,
never in an image, arguments or logs. The success receipt contains only `accountId`. Use the same input
for a retry. Preserve the receipt and stop the provisioning container before starting the listener.
This creates no grants. Use the explicitly named human for [first governance](../kernel/docs/access.md#first-governance-grant)
and grant Vault separately.

The default public registration mode requires Turnstile and recovery delivery. A private installation
can set `AUTH_REGISTRATION_MODE=operator` to leave public sign-up closed. In that mode an installation
with no mail settings also leaves email recovery unavailable.

## Optional clients

Omit both values in either row to leave that client disabled. Partial configuration fails startup.

| Client | Settings |
| --- | --- |
| Main `rezics-website` | `SITE_ORIGINS` is a comma-separated list of up to 16 distinct HTTPS origins. Each registers exactly `/auth/callback` and the root post-logout URL. `WEBSITE_PUBLIC_JWKS` authenticates the [Website BFF](website.md#website-client). Scopes come from the installed action declarations, including any [explicit inference choice](#optional-hosted-inference). |
| Vault `rezics-vault-web` | `VAULT_ORIGIN` is one distinct HTTPS origin, for example `https://vault.rezics.com`. Its sole redirect is `https://vault.rezics.com/auth/callback` in that example. `VAULT_PUBLIC_JWKS` authenticates the Vault backend. |

List Main first in `SITE_ORIGINS`, followed only by approved in-place Website origins. Exclude redirect aliases.
[Website endpoints](src/website-origins.ts) supplies the registration and the public list for Web and Account
pages. An empty projection disables Website navigation on hosted Account pages. Adding a site changes neither
the scope ceiling nor consent. Coordinate changes with [dedicated product hosts](../../tools/release/README.md#dedicated-product-hosts).

Use a separate public JWKS JSON object per client, with one to three distinct key IDs in `keys`.
Each key contains only the public P-256 coordinates, `kid`, `kty=EC`, `crv=P-256`, `alg=ES256`
and `use=sig`. Keep private client keys solely in the corresponding backend. To rotate, register both
public keys before switching the backend signer and remove the old key when outstanding requests expire.

Vault discovers `/.well-known/openid-configuration` and `/.well-known/jwks.json` at the issuer.
Use `/authorize` with response type `code`, PKCE S256, state, nonce and exactly `openid`. Omit
`resource` at both endpoints. To ask the user to select an account, start at `/login` with the same
parameters and `prompt=select_account`. Auth checks the live interactive session, active actor and
current epoch and materializes first-party consent for this client alone. Exchange once at `/token`
using `private_key_jwt` with ES256, a registered `kid`, `iss=sub=rezics-vault-web`, the exact issuer
as `aud`, unique `jti`, `iat` and `exp` at most 120 seconds apart. Verify the five-minute ID token,
including issuer, audience, nonce and signature. Its `sub` is the stable Access account ID.
The opaque access token grants no Kernel API access. There is no Vault refresh or issuer logout grant.
The Vault backend must enforce the current gate independently.

Vault installation also registers the ordinary first-party `rezics-vault-grantor` client for the
[Access command](../kernel/scripts/vault-grant.ts). Its exact scopes permit requesting the named
actions. Access still requires the governor's authority. No administrator or grant is seeded.

Each startup reconciles the supplied public keys and exact redirects. Coordinate all replicas on one
configuration. A removed client cannot obtain a new grant or token after all replicas restart without
its settings, even if its registration and consent rows remain. Removing Vault also disables new native
grantor issuance. Drain old replicas and close the affected backend sessions when withdrawing a client.
Already issued tokens keep their ordinary lifetime and Access checks. Use native revocation for an
immediate authority change. Re-enabling a client requires explicitly supplying both settings again.
Use the existing client reduction workflow before applying a smaller Website scope set.

## Optional catalogue review

Leave `AUTH_CATALOGUE_REVIEW` unset by default. For the [private catalogue review host](../kernel/scripts/catalogue-agent/README.md),
set it to `<installation>/<generation>` from the [Platform primary](../kernel/src/access/catalogue-review-installation.sql).
Only the production issuer and audience pair can register this first-party client. The client ID
includes a digest of the verified store and restore generation. Create-or-match requires exactly
`subject:read`. No Website scopes, editor roles or product grants are created. Removing the setting
stops registration. Retire old clients and sessions separately when withdrawing a deployment.

## Drive permissions

Website consent includes the installed Drive actions. The [Drive grant pairs](../kernel/src/access/gates/README.md#drive)
control the audience independently. Keep publisher, reviewer, quota administration and guest distribution
separate when provisioning production accounts.

## Hosted music permissions

The Website receives the installed `music:upload`, `music:review` and `music:view` actions.
Refresh an existing consent through sign-in after updating the deployed action catalogue.
The [music grants](../kernel/src/access/gates/README.md#hosted-music) remain closed until each
account has its individual Global gate and action. A client that uses shared reads also needs
`account:read`. Include `subject:read` and `context:read` for the [exact version checks](../kernel/src/content/music/operations.md).

## Hosted video permissions

[Website registration](src/website-scopes.ts) takes its video scopes from the installed Kernel
actions. Generate the Account and Website bindings from the same release. An existing session
keeps its consent ceiling. Sign in again to request newly installed scopes. Register automation
clients with only the operations they need. Shared authenticated reads also use `account:read`.

The [video permission table](../kernel/src/access/gates/README.md#hosted-video) pairs each
scope with a separate Global action and an individual gate. Installing the Website or consenting
to an application leaves all six gates closed. A client asking to review a submission needs
`video:review`. Viewing a publication and restoring a private original each require distinct
authority. A public catalogue destination can remain available without any hosted permission.

## Reviewing sponsored model usage

The default action catalogue includes the [sponsored benchmark review](../kernel/docs/benchmark-providers.md#inspect-and-resolve-uncertain-usage).
Account registers `rezics-benchmark-reviewer` with only `benchmark:reconcile` when that
action is mounted. Website sign-in and hosted Wallet review both exclude that scope.
An operator needs a direct account and Global permission. Registering the client does
not enable a provider, grant an operator permission or authorize payment.

## Optional hosted inference

Leave `AUTH_ECONOMY_INFERENCE` unset on first-public installations. A private deployment
can match the [Kernel inference installation](../kernel/src/ai/README.md) using one value
in the Account environment. Use the same setting for `bindings`, `provision` and `serve`.
Account does not need the provider key or price configuration.

| Account setting | Installed actions beyond the default | Website change |
| --- | --- | --- |
| Unset | None | None |
| `recovery` | `inference:reconcile` | None. Receipt history uses the existing `wallet:read` |
| `hosted` | Recovery plus `inference:quote` and `inference:run` | Adds quote and run |

Generate the Account Pages and Website bindings from the same release. Reloading a session
cannot increase its consent. Sign in again after granting new scopes. Every charge still
requires a [separate approval](../../docs/capabilities/economy/inference.md#authorize-one-request).
An unsupported setting or a release missing the requested mount fails startup.

The hosted profile admits no reader automatically. Only a direct Website session can
use the [Platform Agent](../kernel/src/access/gates/README.md#platform-agent).
Review the two independent grants for one account in
[Platform administration](../../apps/auth/home.md#platform-administration). Withdraw
Platform Agent alone to retain Wallet history. No change to personal agent registrations
or device scopes is required.

Both enabled profiles register the separate first-party native client
`rezics-inference-reviewer` with only `inference:reconcile`. The operator must sign in
through that client and hold the direct Economy grant and the Global authority.
Enabling this profile creates no operator and issues no credentials.

Stop dispatch in Kernel first when closing a hosted service. Keep the original book and
receipt keys. Preserve the existing Website ceiling until the [client reduction](configuration.md)
has committed, then reduce Account to `recovery` and refresh the matching bindings.
Keep operator access until outstanding receipts are resolved. Retire grants and the
review client explicitly when closing the service. Removing a setting alone does not
revoke issued credentials or delete a native client.

## Optional Connect Library preview

Set `AUTH_LIBRARY_ORIGIN` only for an installed Website with a working Main Library API. It must equal
the canonical HTTPS `AUTH_AUDIENCE` exactly. The dedicated preview client then uses its current
interactive proof to request only `GET /v1/libraryEntries/<book-id>?view=FULL` from that origin.
Main evaluates its normal bearer and Library access rules. Account sends no browser cookies or
application-selected headers, refuses redirects and projects only the matching admitted book.
Omit this setting to disable preview, including issuance for any retained preview registration.
Configuring the Website alone never enables Library access.

## Private Vault session listener

Set `VAULT_SESSION_SECRET` on Account and the installed Vault Web and Sync services to the same
dedicated 32 random bytes in unpadded base64url. Keep it separate from `VAULT_ACCESS_SECRET`.
Account requires the Vault OIDC client when this secret is supplied. Set `VAULT_SESSION_ORIGIN` on
Web and Sync to the private Account address, for example `http://account-api:8083` on the isolated
service network. Permit only those callers. Never publish this port, including through the issuer proxy.

Port 8083 accepts only `POST /internal/vault/session` with the bearer secret and a JSON object containing
`account` and `session`. Only 204 confirms the current session. A failure cannot authorize a Vault
request. The separate Access gate remains mandatory. Omitting the secret on Account closes the listener.

## Private worker listener

Standalone Account can omit all three `AUTH_ACCESS_*` settings. For Main, configure a separate private
hostname behind Cloudflare Tunnel and an Access Service Auth policy limited to the Kernel worker service
token. Route it solely to `0.0.0.0:8081` inside the private network. Block every other path to this
socket. Never publish it as the Auth origin.

- On Auth, set `AUTH_ACCESS_ISSUER` to the team's canonical HTTPS Access issuer,
  `AUTH_ACCESS_AUDIENCE` to the sole application AUD and `AUTH_ACCESS_CLIENT_ID` to the service token
  Client ID ending in `.access`. Allow JWKS reads from the issuer's `/cdn-cgi/access/certs`.
- On the Kernel worker, set `KERNEL_AUTH_CONSENT_URL` to
  `https://<private-host>/internal/v1/consents:read`, `CF_ACCESS_CLIENT_ID` to the same Client ID and
  `CF_ACCESS_CLIENT_SECRET` to the corresponding secret. Set the public `AUTH_ISSUER`, `AUTH_AUDIENCE`
  and `AUTH_JWKS_URL` to match the Account issuer, API audience and issuer JWKS.

The listener verifies the [Access service assertion](consent.md#native-current-consent-usage-security-and-cost) before using an
installed capability. It serves the existing consent read and Kind enrollment and accepts only the
original `accountId` and `operationKey` at `POST /internal/v1/session-revocations:resume`. Work checks
the committed suspension receipt before sending. Auth resumes the native continuation, then replies
with 204 and the request's `X-Rezics-Delivery` ID. Failure, timeout or a lost acknowledgement leaves
the existing durable event eligible for retry against the same operation.
