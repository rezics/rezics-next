# Operate the Website client

[Auth service](README.md) · [`website`](src/website.ts) · [`website-provider`](src/website-provider.ts) · [`website-scopes`](src/website-scopes.ts) · [`website-maintenance`](src/website-maintenance.ts)

Register only deployed endpoints and public keys. Verify the confidential client on each exchange. [Web session handling](../../apps/web/src/session/README.md#website-sign-in) owns the browser continuation.

## Website client

The website's backend-for-frontend (BFF) is the confidential, first-party OAuth
2.0 / OpenID Connect client `rezics-website`, exported as `WEBSITE_CLIENT_ID`. It
authenticates with `private_key_jwt` (ES256) and uses authorization code with
PKCE S256 and refresh-token rotation. A person's access, refresh and ID tokens
live only in the BFF's server-side session; the browser carries the website
session cookie and, briefly, an authorization code. The service mounts Better
Auth's official `@better-auth/oauth-provider` behind `service.handler`, with
native models mapped onto the existing single client registry (`auth_client`)
and consent authority (`auth_consent`). No second client store, consent store,
session system or grant engine exists.

Website registration validates deployment input and refuses direct scope reductions before opening a
durable authority transition; rejected configuration must not leave a transition that blocks later grants.
Registration reuses existing coverage without replaying its guarded insert. Revocation validates
the exact API resource before native assertion consumption or Access invalidation; the six-field refresh request
retains native family revocation and Access-first denial of previously issued API JWTs. Focused security coverage
keeps the original grant assertions, rejects a wrong resource without effects and verifies the family cannot refresh.
Code redemption serializes the native family-create/code-consume operation by code identity across service instances;
the replay still passes confidential admission and native family revocation and returns `invalid_grant`.
Lazy native initialization installs producer leases on the original pool and supplies the issuance proxy only as the
native query database. Initializing during a token request must not capture its held socket as the pool connector.

## Registration and key rotation

Register the client through the trusted deployment process. There is no HTTP registration route.

Use [websiteDeploymentScopes](src/website-scopes.ts) with the mounted action catalogue. Keep `openid`
and `offline_access` first, then the sorted, distinct action names including anonymous-capable private
branches and Auth's `organization:create`, `account:manage` and `account:delete`. Exclude
`publishing_grant:claim` and `inference:reconcile` at registration and when requesting scopes.
The [Website client policy](../../packages/auth-contract/src/index.ts) keeps these operations on
separate native clients. Local setup, host and launch share this rule. The standalone host reads the compact
[`contracts/actions.json`](../../contracts/actions.json) generated alongside Kernel OpenAPI by [`services/kernel/scripts/action-manifest.ts`](../kernel/scripts/action-manifest.ts).
A row's optional third field names a required mount. Only the [selected Account profile](production.md#optional-hosted-inference)
can include those rows. It applies the same Website scope selection to those declarations. Internal actions augment only the
Account catalogue. The default Kernel composition test compares every action and its metadata with
the shipped declaration. Auth's Access-supplied `siteActions` refuses
unmounted names.

The installed stack registers website scopes from mounted action names, including `progress_session:update`.
Local object storage uses the conditional native media origin/token bindings; deployments without those
bindings keep the R2 binding. Media configuration does not expand session or consent authority.

## Resolve the local database and start the stack

Development database admission resolves the supplied environment (or Kernel's local `.env`) before registering
Reylo and importing native Kernel modules in either `developmentWebsiteConfiguration` or `assemble`. The first SQL
load starts Reylo's worker with a process-environment snapshot: [`http/kernel.ts`](../kernel/src/http/kernel.ts) reaches
[`commerce/content-edition-buyer-fact.sql`](../kernel/src/commerce/content-edition-buyer-fact.sql), while Access's native factory reaches [`permission-time.sql`](../kernel/src/access/permission-time.sql), before
`readConfig` can run. Both entries temporarily install the original supplied local `DATABASE_URL` for those imports
and restore the previous ambient value afterward, including on failure. Runtime pools still receive that original
database explicitly; mounted scopes, native Auth/Access and workflow registration use the ordinary composition.

Local website setup and page bindings mount the complete native Kernel through
`createKernelActionCatalogue`, sharing every declaration and composition check with `createKernel` while leaving
HTTP handler/schema compilation to the serving host. Each setup reconstructs that catalogue against
the supplied database; no saved catalogue replaces current declarations or a supplied website configuration.

The stack parent resolves the real mounted website bindings before starting native runtime services.
Runtime initialization can add physical schema objects, so a frontend must not rediscover the catalogue and trigger
full SQL analysis after Worker readiness. The parent launches and supervises the actual Auth/Web Vite commands with
those captured bindings; restarts retain the same run's registration ceiling. Standalone `pages` and `web` commands
still prepare their own mounted bindings. Native schema/source/compiler cache invalidation remains unchanged.

After capturing those bindings, the complete stack starts Web alongside the native identity host.

Identity, Kernel, Worker and Auth-page readiness still complete in their original order before Web readiness is
accepted. Deferred walks retain their smaller service sets. Failure or cancellation uses the same owned child list
and drains the early Web process with every other child. Every readiness gate watches all children, so an
early Web exit ends native startup too. Search each whole incoming chunk for readiness before retaining
a marker-sized suffix, including coalesced logs after `Worker ready`.

## Complete-stack startup coordination

- Touches: the existing five service launches and their original readiness probes; one bounded stdout suffix.
- Bound: no additional process, container, compiler or probe loop. Independent Web compilation overlaps native
  startup; only readiness waiting remains ordered. Shutdown retains the existing child/process-group ownership.
- Growth check: focused startup tests hold identity readiness pending and require Web to launch, preserve every
  later gate, propagate native failure and retain deferred service sets. The browser fixture exercises
  the actual listener, hydration, account journey and resource settlement against one absolute deadline.

The fresh browser fixture retains 300 seconds total, reserving its last 30 seconds for settlement. Admission,
setup commands, readiness and browser cancellation share that absolute lifetime. Each command owns a detached process
group, drains descendants before awaiting output EOF, escalates ignored termination and awaits observed terminal
settlement before removing its exact containers, volumes and source copy or releasing its port lease. Independent
cleanup failures retain the original cause and do not prevent the other resources from being settled.

Setup and native loading report fixed operation names, UTC timestamps and elapsed milliseconds on stderr, without
configuration values or credentials. Catalogue diagnostics distinguish configuration, native mounting, website scope
composition and pool settlement. The fresh fixture streams infrastructure stderr, identifies first and repeated setup,
and reports actual process and container/volume settlement. Startup reports Auth and default-worker readiness
independently inside the existing identity phase.

## Register the confidential client

Trusted `registerWebsiteDeployment(auth, actionCatalogue(kernel), registration, websiteConfigurationFile)`
registers first, then emits Web's public `WEBSITE_CONFIGURATION_FILE` operand. Deployment supplies the actual
composition, public JWK and callbacks; Web refuses a scope override mismatch. Importer grants stay separate.

`createAuthDeployment({host,kernelOrigin,turnstileSiteKey,website})` is the complete native host entry when
installing Auth and Web together. `host` supplies the existing Auth host options and requires `siteActions`,
`turnstile` and `recoveryDelivery`. `website` supplies public JWKs and 1 to 16 distinct canonical website
origins, Main first. Both Workers receive the same public `SITE_ORIGINS` projection for
[in-place product sites](production.md#optional-clients).
The entry registers each origin's installed `/auth/callback` and `/` sign-out return, starts the host and only then
returns `{host,authPages,website}`. A registration/start failure closes the host. Deploy the returned `authPages`
bindings on Auth pages and `website` bindings on Web; install the matching website private JWK separately as Web's
`WEBSITE_CLIENT_KEY` secret. No secret, recovery proof or mail payload appears in the returned bindings.

The shared `websiteDeploymentScopes` derives protocol scopes, mounted actions and the three native account
scopes above. Auth pages receive `catalogue:<C>` from the same `siteActions` passed to native Auth, plus the paired
Turnstile site key; fixed Security/enrollment/registration budgets remain unchanged. Configuration refuses path,
query or userinfo in an origin and refuses HTTP website redirects for an HTTPS issuer. `authDeploymentConfiguration`
allows a deployment to inspect those exact operands before construction; it neither registers nor starts a host.

Delivery remains the installed private `recoveryDelivery.deliver` callback: forward the original native URL and
delivery identity through the configured delivery owner. A void return retains the native unresolved external-copy
custody; successful delivery does not certify deletion or make an uncertain command safe to resend. Local
`assemble({env,authDatabaseUrl,keys,recoveryDelivery})` forwards an explicitly supplied adapter to that same port,
taking precedence over the development fallback. Without an adapter, local assembly writes the original
`{accountId,token,url}` to `.temp/local-stack/recovery/<email>.json` for local journeys. The directory is owner-only
(`0700`) and each file is private (`0600`), including replacement of existing permissive output. This local file
delivery adds no HTTP delivery endpoint or provider receipt; production delivery and HTTP proof secrecy stay unchanged.

Update registration/configuration together, then deliberately sign out, sign in and complete renewed consent.
Old sessions/access/refresh ceilings remain unchanged. Registration supplies no resource, exposure, ownership
or lifecycle grant.

- The website generates its private P-256 JWK and keeps it as a Worker secret.
  Deployment passes only `{ keys: [public JWK] }`. Each key needs a unique `kid`,
  `alg: "ES256"` and `use: "sig"`; private members, other curves or algorithms
  are refused. One to three keys may be registered.
- Redirect and post-logout URIs match exactly. Each Website list holds 1 to 16
  canonical absolute URIs without query, fragment or userinfo. The [shared origin budget](../../packages/auth-contract/src/website-origins.ts)
  allows 4,287 ASCII bytes for the complete origin list, including optional ports and commas.
  Only the selected site's callback or logout URI travels in a browser request. A local
  deployment with an HTTP loopback issuer registers its own callback, for
  example `http://localhost:3000/auth/callback` and `http://localhost:3000/`.
  An HTTPS issuer refuses non-HTTPS redirects, so production has no loopback
  allowance.
- Scopes must include `openid`, `offline_access` and `media:complete`. When the
  composition supplies the trusted mounted action catalogue (`siteActions`),
  every other scope must be one of its actions. The deduplicated list is bounded
  by the known scope set described under client registration (1,000 entries
  without a mounted catalogue). Scope changes are additive;
  removing a scope is refused here and belongs to the client reduction workflow.
- The call is idempotent. It replaces keys and redirect lists, so rotate a key
  by registering both keys, switching the website, then registering the new key
  alone. It also writes the API resource row (the configured audience) and links
  the client to it.

`media:complete` is reserved for this client. Generic `registerClient` refuses
it and the `rezics-website` ID for every client, first party or not, and cookie,
key and operator issuance refuse both.

Website deployment includes the mounted `game_save:read` and `game_save:write` actions for
[browser game saves](../kernel/src/application-data/README.md#browser-game-saves). They are independent
of Launcher device scopes. Kernel requires the exact nondelegated Website credential and the player's
direct account grant. Registration alone does not admit a player or authorize a game connection.

## Endpoints

All paths are relative to the configured issuer. These protocol routes are the
documented exceptions to the JSON and `Origin` rules of the public HTTP contract:
server-to-server OAuth calls send `application/x-www-form-urlencoded` bodies
without a browser `Origin`, and logout also accepts `GET`. Form bodies are at
most 16 KiB, every field may appear once, and unknown fields are refused.

| Method and path | Input / result |
| --- | --- |
| `GET /.well-known/openid-configuration` | Discovery: exact `issuer`; `/authorize`, `/token`, `/revoke`, `/logout` and `/.well-known/jwks.json`; `response_types_supported: ["code"]`; grants `authorization_code` and `refresh_token`; PKCE `S256`; `private_key_jwt` with ES256; `scopes_supported` from the registered client. Also served at `oauth-authorization-server` |
| `GET /authorize` | `client_id`, exact `redirect_uri`, `response_type=code`, `state`, `code_challenge` (S256), `code_challenge_method=S256`, `resource` (the API audience), `scope` with `openid offline_access`, optional `nonce`, `prompt`, `max_age`. A signed-out browser is redirected to `/login` with the authorization query. A signed-in browser is redirected to `/step-up` with that query when the session does not satisfy `prompt=login` or when its `auth_time` is older than `max_age`. First-party standing consent is materialized under a released issuance phase; a newly acquired barrier then rechecks the current session, client and committed consent before code issuance. Resuming `/authorize` after a fresh sign-in, with that query minus `sig`, `exp` and `prompt`, issues a one-use code and `state` only to the validated URI. The ID token carries that session's `auth_time` and `amr`. Unrecognized query parameters are ignored; a repeated protocol parameter or a value longer than 8192 characters is refused |
| `POST /token` | `grant_type=authorization_code` with `code`, `redirect_uri`, `code_verifier`; or `grant_type=refresh_token` with `refresh_token` and an optional narrower `scope`. Both require `client_id`, `client_assertion_type`, `client_assertion` and `resource`. Failures return only an error code: 400 `invalid_request` for malformed requests, 401 `invalid_client` for failed client authentication, 400 `invalid_grant` for refused grants, and 400 `unsupported_grant_type`, `invalid_scope` or `invalid_target` for their respective checks. Internal or unavailable dependencies return 503 `temporarily_unavailable`. Every response is `no-store`. JSON bodies keep the existing cookie `/token` route |
| `POST /revoke` | RFC 7009 `token` and optional `token_type_hint`, with the same client authentication and `resource` |
| `GET` or `POST /logout`, `/logout/confirm` | OpenID Connect RP-Initiated Logout 1.0: `id_token_hint`, `client_id`, `post_logout_redirect_uri`, `state`. No client key is needed |
| `GET /login` | Login entry for the browser: sign in through `POST /signin` with the registered `login` client, then resume `/authorize`. A signed-in session that must authenticate again is sent to `/step-up` instead of `/login` |

Client assertions are ES256 JWTs signed with a registered `kid`, with
`iss = sub = rezics-website`, `aud` exactly the configured issuer identifier (not
the token endpoint URL), `iat` not in the future, a lifetime of at most 120
seconds and a nonempty `jti` of at most 128 characters. The native provider
records each `jti` once, so a replayed assertion fails across processes and
restarts.

A successful token response is `{ access_token, token_type: "Bearer",
expires_in: 300, refresh_token, id_token, scope }`. The access token is the
existing five-minute API JWT (`typ: at+jwt`, `aud` the API audience): `sub` is
the authenticated person, `client_id` is `rezics-website`, and `authn_epoch`,
`auth_time` and `amr` come from the authenticated session. The ID token has
`aud: rezics-website`, the same `sub`, `auth_time`, `nonce` when sent and a
session-bound `sid`; it carries no profile or email, and the API verifier refuses
it as an access token. The refresh token is opaque and stored only as a hash.

Every code redemption and refresh rechecks the current Access state, epoch and
fence, the native session, the registered client scopes and consent; missing or
unavailable evidence denies. A refresh cannot add scopes, change client, subject
or audience, or outlive its session. Token failures follow the mapping above;
other website paths return HTTP 400 `invalid_request` for refusals and HTTP 503
`temporarily_unavailable` for internal failures. Responses never echo tokens,
codes or assertions or add error details.

Revocation and logout run the Access-first invalidation port before reporting
success, so JWTs minted earlier fail kernel's next anchored account read. Logout
keeps ten minutes of non-authenticating recent-session evidence so an expired
`id_token_hint` for a recently ended session is still accepted, then ends the
real Better Auth session and clears its cookie.

The Website handler presents the exact native session only inside its live
revocation, logout or refresh-replay callback. Access rechecks that binding and
advances the current human's floor once, with a native command receipt. A newer
floor already retires that session's bearer. Website invalidation keeps the
account open to fresh authentication. Account-wide revocation uses the separate
Access fence and recovery workflow.

Limitations: only the authorization code and refresh token grants exist; there
is no implicit, client credentials, token exchange or dynamic registration.
`refreshTokenReuseInterval` is zero, so a refresh retried after a lost response
counts as reuse and revokes its family. Access tokens are JWTs, so revocation
relies on the Access floor rather than on token rows.

## Refresh families (provider patch)

`patches/@better-auth%2Foauth-provider@1.8.0-beta.13.patch`, registered in the root
`patchedDependencies`, serializes rotation with reuse detection. The provider
checks a temporary grant revocation mark after issuance, but still reads every
page of refresh history on replay. Parent revocation and child insertion are
separate writes. A rotation that loses its compare-and-swap does not revoke the
winner. Drop the patch once the provider offers atomic rotation and durable
family revocation without history scans.

With the patch, each authorization grant has one `oauthRefreshFamily` row keyed
by the code's stored identifier, which every rotated token carries as
`authorizationCodeId`. The provider records the issuing client and verified S256
challenge on the family before consuming the code. A repeat exchange must prove
the same client and verifier to revoke that family. Rotation locks the family
row and performs the parent compare-and-swap
and child insert in one transaction on the bound native adapter. Only adapter
calls run inside it, so hooks and signing never hold its connection. The
refresh grant re-reads the presented token under the same lock before issuance
work, so a replay that races a rotation waits and is classified as reuse. Reuse,
a lost compare-and-swap, code replay and revocation revoke the family
permanently by exact key (RFC 9700 section 4.14.2); token rows stay
authoritative and expire lazily. The website layer refuses a revoked family
before native work and, when its request revokes a family, also runs Access
invalidation with reason `refresh-replay`.

```sh
bun run --cwd services/auth scripts/probe-native-refresh.ts
```

The probe owns a disposable database through `testDatabase`, registers the
client through `registerWebsiteClient` and runs the native provider in two
processes with `pool.max=1` over loopback HTTP. It pauses one rotation just
before its child insert, replays the parent from the other process, resumes the
rotation, restarts the replay process and presents the child. The patched
provider must wait on the lock, retain both rows and refuse that child after
restart. With an unpatched beta.13 install, `--observe-native` instead checks
that replay deletes the parent without waiting and the grant mark rejects
the paused rotation. The probe prints only statuses and counts.

The [cost table](cost-contract.md) records complete website refresh/replay work and its native growth
series alongside the other protocol handlers. Neither native client registers
front-channel or back-channel logout delivery. Omitting those optional provider
hooks keeps session logout independent of token history. Native RP logout still deletes the actual session
and expires its cookie. Access-first deletion raises the floor, and native token
admission requires the same live session. Password reset ends sessions and
raises the Access floor too, so the provider's optional reset-time grant scan
is disabled. Expired physical rows wait for retention.

## Prune expired protocol state

`internal.pruneExpiredProtocolState(batch)` removes at most one batch (1 through
1000, default 1000) of expired DPoP replay records, social flows, device authorizations, access tokens, refresh tokens, refresh families,
client assertions and recent logout evidence per invocation. Removing a family
never revives a token, because the provider refuses tokens of a missing family.
The Cost table derives expiry-index admission and distinguishes the primitive
from the registered durable sweep, with a native growth citation for each.
Register `websiteMaintenanceModule` from `@rezics/auth/website-maintenance` with
the existing kernel worker. It registers one durable step and one minute schedule
on the existing `maintenance` queue, with no backfill and no second SDK launch:

```ts
import { websiteMaintenanceModule } from '@rezics/auth/website-maintenance';

const work = await composeWork([...KERNEL_WORK_MODULES, websiteMaintenanceModule(auth.internal)], workerOptions);
await work.launch(); // the existing single kernel worker owns launch/shutdown
```

The trusted port invokes Auth's primitive in its existing process/pool; it is
never a public endpoint. Each activation handles one batch per kind and yields
remaining history to later ticks. Only counts enter DBOS, and failures are
sanitized. [`website-maintenance.test.ts`](test/website-maintenance.test.ts) exercises actual dispatch through kernel
composition, with an isolated migrated database and real DBOS storage.

[`website-client.test.ts`](test/website-client.test.ts) covers discovery, registration, code, PKCE, refresh
rotation and replay with two people. [`website-logout.test.ts`](test/website-logout.test.ts) covers revocation
and RP-initiated logout: refused cross-person, hintless, forged and
unregistered-redirect requests, then a matching hint that ends the real session.

[`website-security.test.ts`](test/website-security.test.ts) additionally exercises hostile registration and
assertions, independent PKCE and client proof failures, restart-safe JTI replay,
missing consent and Access outages, concurrent code/refresh reuse, rotation with
revocation, code redemption with logout, native browser confirmation and expired
recent-session hints, including `pool.max=1`. RFC 7009 revocation of an API JWT
uses the same native confidential proof admission, then the existing Access floor;
the adapter reports success only after that floor commits.
