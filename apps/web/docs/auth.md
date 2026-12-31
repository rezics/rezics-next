# Website authentication and client registration

The [managed local stack](../../../docs/development/local-stack.md) prepares its own registration and generated
bindings. Use this guide to inspect the Worker configuration or arrange a separate deployment.
[Session behavior](../src/session/README.md) and [account navigation](settings.md) describe what the browser sees.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Worker bindings

Configure these variables in the environment of `bun run dev`:

- `AUTH_ISSUER`: Auth's exact OpenID issuer identifier. HTTPS is required except for loopback development issuers
  (`127.0.0.1`, `localhost`, or `[::1]`).
- `INTERACTIVE_RENDERER_ORIGIN` enables the [isolated Post transport](../interactive-renderer/README.md)
  only with explicit `SITE_ORIGINS`. Omit it to close interactive launches.
- `GAME_SAVE_APPS` optionally registers dedicated external HTTPS games for [player-approved saves](../../../docs/capabilities/launcher/player-services.md#enroll-a-browser-game).
- `REZICS_FIC_NOTICES` optionally lists [reviewed author notices](../src/library/fic/README.md#external-source-review). Web and Kernel require the same selection. Leave it unset to close external group sharing.
  Omit it for an empty registry. Registration and live account admission are independent.
- `AUTH_MANAGEMENT_PAGE_ROUTES` optionally lists the deployed Auth management pages in a JSON string array
  of up to five unique paths and at most 1024 UTF-8 bytes. The accepted paths are `/account/rename`,
  `/organizations/members`, `/operators/transfer`, `/organizations/delete` and `/developers`. A missing or malformed
  declaration, duplicate paths or unknown paths disable all five links. A valid list enables only the declared
  destinations. List only pages with installed native transport. Existing `/security` and `/account/delete` links
  work independently.
  Server callers use `authManagementPageHref(env, path, targetId?)` from `session/auth-page-routes.ts` to build a
  nullable href on the validated issuer origin. Rename accepts no target. Members and organization deletion use
  `organizationId`, transfer uses `accountId` and the organization console requires a canonical lowercase UUID
  as `organization_id`. The server takes route availability only from trusted deployment configuration. Auth
  checks current access and any required verification before carrying out an operation.
- `API_RESOURCE`: the API's RFC 8707 resource identifier and access token audience, exactly `https://api.rezics.com`
  in production, with no trailing slash. Tests use `https://api.rezics.test`.
- `WEBSITE_SCOPES`: exact canonical scopes emitted by trusted mounted-operation registration, including
  `openid offline_access`, never a wildcard. Include private branches of anonymous-capable operations.
  Reserve `publishing_grant:claim` for the automation client. Auth account flows add `organization:create`, `account:manage`, `account:delete`.
  Creator offers/sales and Library reads and mutations require their actual action scopes too.
- `WEBSITE_CONFIGURATION_FILE`: production build input, the public JSON artifact emitted after successful
  `registerWebsiteDeployment`. Worker configuration reads its `WEBSITE_SCOPES` once; a supplied scope override
  must match exactly. Missing production configuration or a mismatch fails the build at this trusted boundary.
- `WEBSITE_CLIENT_ID`: the confidential website client id, `rezics-website`.
- `SITE_ORIGINS` lists the exact origins of the installed Website client, separated by commas without trailing
  slashes. Production requires Main first, then up to 15 explicitly registered HTTPS sites. Exclude redirect
  aliases. Development uses the dev server's own origin when this variable is unset.
- `PUBLIC_ORIGIN`: the absolute HTTP origin used for canonical URLs and cards, without a path or trailing slash.
  Keep it on Main for permanent links, including on dedicated sites. A trailing slash is
  accepted. When this variable is unset or invalid, a loopback HTTP request origin is used.
- `WEBSITE_CLIENT_KEY`: a private P-256 JWK with a `kid`, used for ES256 client assertions. In production this is a
  Worker secret; supply it through Cloudflare's secret management, never through a config file or build output.
  `AUTH_ISSUER`, `SITE_ORIGINS`, `API_RESOURCE`, `WEBSITE_SCOPES` and `WEBSITE_CLIENT_ID` are production Worker text
  variables.

Set `KERNEL_ORIGIN`, the content API's origin, in the environment of `bun run dev`, for example
`KERNEL_ORIGIN=http://127.0.0.1:4100 bun run dev`. Production supplies it as a Worker variable. When it is missing,
media routes return 503 while the rest of the site continues to work. Subject pages read through `@rezics/client`; in
development, when `KERNEL_ORIGIN` is unset, subject reads use the local route fixtures. Production requires it for
subject reads.

## Register the website client

For each admitted site, register the [exact callback](https://www.rfc-editor.org/rfc/rfc9700.html#section-2.1)
`<site origin>/auth/callback` and [post-logout return](https://openid.net/specs/openid-connect-rpinitiated-1_0.html)
`<site origin>/` on the same confidential client. Use `private_key_jwt` with the corresponding public key and `kid`.
The [Auth registration helper](../../../services/auth/src/website-origins.ts) derives both lists and the shared
public `SITE_ORIGINS` binding for Web and Account pages. Selecting a product or provisioning its hostname grants
no callback or browser access. Follow the [dedicated product host procedure](../../../tools/release/README.md#dedicated-product-hosts)
to coordinate registration, admission and withdrawal.

Pass exactly the registered scope list, including `openid offline_access`, as `WEBSITE_SCOPES`. Register and obtain renewed consent for `order:reconcile` before offering the order status-check action; an existing read/create token or first-party client does not acquire it automatically.
Auth's discovery `scopes_supported` lists every available scope. The Worker sends `resource=API_RESOURCE` on the
authorization request, authorization code exchange, every refresh and refresh-token revocation. Client assertions
keep `AUTH_ISSUER` as their audience, and ID tokens keep the client id as theirs. Discovery supplies all Auth endpoints,
and the host binding test exercises Auth's real handler, password sign-in, code exchange, rotation and logout.
If required Auth configuration is missing, `/auth/` routes return 503
`dependency_unavailable`, session cookies confer no credential and are left intact, and the rest of the site keeps working.

## Production bootstrap

For a Main-only production deployment, set `WEBSITE_CLIENT_ID=rezics-website`, `SITE_ORIGINS=https://rezics.com`,
`API_RESOURCE=https://api.rezics.com`,
and `AUTH_ISSUER` to the deployment's canonical Auth issuer origin, without a trailing slash.
Register exactly `https://rezics.com/auth/callback` and post-logout URI `https://rezics.com/`.
The trusted Auth bootstrap entry is `createAuthService(options)` followed by
`auth.internal.registerWebsiteClient(registration)`; it has no public registration endpoint.
Use the actual mounted Kernel app supplied to Auth as `siteActions` through Access's action catalogue.
[The registration helper](../../../services/auth/src/website-scopes.ts) resolves the mounted action list,
deduplicates protocol and account-operation scopes and excludes `publishing_grant:claim`.
[Delegated publishing](settings.md#publishing-for-another-account) uses the mounted read and management
actions. Never infer action names from operation IDs.
Browser modules import only `session/website-scopes.ts`; they never discover or import a service catalogue.

The following bootstrap snippet uses imports relative to `apps/web`.

```ts
import { registerWebsiteDeployment } from '../../services/auth/scripts/website-composition.ts';
import { actionCatalogue } from '../../services/kernel/src/http/request.ts';

await registerWebsiteDeployment(
  auth,
  actionCatalogue(kernel),
  {
    publicJwks: { keys: [websitePublicJwk] },
    redirectUris: ['https://rezics.com/auth/callback'],
    postLogoutRedirectUris: ['https://rezics.com/'],
  },
  websiteConfigurationFile,
);
```

The deployment owner supplies the actual composed `auth`, mounted `kernel`, public website JWK and
`websiteConfigurationFile`. Pass that output file to the Worker build as `WEBSITE_CONFIGURATION_FILE`; keep it
with the same registration release. It contains scope names only, no private key or credential. Do not hand-edit
it or reuse an artifact from a different catalogue. This in-process bootstrap is the production registration
entrypoint; there is no deployed registry or secret environment in the source tree. Production registration
and this external artifact must be supplied by the deployment owner; source changes do not deploy them.

The same `mountedWebsiteConfiguration` composition drives local setup's generated bindings, host registration,
Web launch environment and the native Web fixture. Sign-in uses `websiteRequestedScopes` on the configured list,
adding only deduplicated OpenID scopes. Auth still refuses unmounted scopes. Registration adds no resource grant,
platform exposure, ownership or lifecycle permission. Existing consent, access tokens and refresh tokens retain
their old ceilings. After registration and Web configuration are updated together, deliberately sign out of the
website, sign in again and complete the ordinary Auth authorization/renewed-consent flow. Refreshing the old
session cannot acquire new scopes; retain an old session separately when testing that negative control.

## Generate and rotate the website key

Use a fresh private directory in the primary checkout. For a separately managed key, run this from the
primary checkout's `apps/web` so the script uses the installed `jose` package.

```sh
umask 077
mkdir -p ../../.temp/.vault
KEY_DIR="$(mktemp -d ../../.temp/.vault/website.XXXXXXXX)" || exit 1
export KEY_DIR
bun -e 'import { generateKeyPair, exportJWK } from "jose";
const pair = await generateKeyPair("ES256", { extractable: true });
const metadata = { kid: crypto.randomUUID(), alg: "ES256", use: "sig" };
await Bun.write(process.env.KEY_DIR + "/website-private.jwk", JSON.stringify({ ...await exportJWK(pair.privateKey), ...metadata }));
await Bun.write(process.env.KEY_DIR + "/website-public.jwk", JSON.stringify({ ...await exportJWK(pair.publicKey), ...metadata }));'
chmod 600 "$KEY_DIR/website-private.jwk"
```

Install the private JSON as the `WEBSITE_CLIENT_KEY` Worker secret through Cloudflare's secret management.
Pass only `$KEY_DIR/website-public.jwk` to the Auth bootstrap as `websitePublicJwk`; Auth refuses private key material.
Keep Auth's issuer signing key separate. Retain the website private key in deployment secret storage and remove
the intermediate private file after installing it. Rotate by registering both old and new public keys, switching
the Worker secret, then removing the old public key from registration.

## Separate local Auth

For local Auth, migrate a separate PostgreSQL database with Auth's documented `db migrate` command, then run
the same trusted bootstrap with `issuer: 'http://127.0.0.1:4200'`, `audience: 'https://api.rezics.test'`,
Auth's own signing key/secret and the trusted Access ports. Serve `auth.handler` on that exact loopback origin.
Register the generated website public key with redirect `http://127.0.0.1:3000/auth/callback` and
post-logout URI `http://127.0.0.1:3000/` using the same mounted composition above. For the managed local stack,
use the [local stack commands](../../../docs/development/local-stack.md): setup generates `apps/web/.dev.vars`,
the host registers that composition and Web launch supplies those same bindings. For a separate local
bootstrap, use its emitted `WEBSITE_CONFIGURATION_FILE` when launching Web, with that bootstrap's own issuer,
audience, client key and Kernel origin. Use the scope list generated for this stack.

Use the same hostname throughout so Auth's session cookie reaches `/authorize` and `/logout`.
Sign in with the person's password at Auth before following the site's sign-in link. Local HTTP changes neither
the HTTPS API resource nor the issuer audience in client assertions. The automated proof needs Docker and runs
through the placed Auth database lane from the repository root with `bun apps/web/scripts/check.ts --auth-binding-host`;
it creates and removes its own migrated database, Auth listener and site process, and waits for the real five-minute
token's refresh threshold.

## Session and credential boundaries

Viewer credentials come from an explicit `Authorization` header, forwarded unchanged, or from the person's server-side
session. Access and refresh tokens stay in the Worker. The browser holds an opaque
[host-only](https://httpwg.org/http-extensions/draft-ietf-httpbis-rfc6265bis.html#name-the-__host-prefix)
`__Host-rezics_session` cookie. Each product uses its own origin in the session object name. Account can recognize
the same person at the issuer when another product opens its own sign-in. Native handoff stays on its separately
configured, verified origin.

Resolve a credential only when the request uses it. This includes [media](media.md), checkout start,
order reads and [private purchase history](commerce.md#purchase-history).

After hydration, the shell checks the private session once without refreshing credentials or contacting Auth.
The root and public home, Realm and discussion renders do not read session or preference cookies.
The [Website session reader](../src/session/state.ts) shares one result per request. An active session
must supply its account ID and CSRF token. No valid cookie or an expired session means signed out.
An incomplete response or failed store read means unavailable. Keep the cookie and let the reader retry.

Media requests, checkout start and order reads resolve before calling the kernel, so
unreachable Auth returns 502 even for downloads that otherwise conceal upstream errors. An explicit
`Authorization` header skips credential resolution; an unsafe request with a session cookie still validates its token.
Unsafe requests carrying that cookie require `Origin` to equal the serving request origin and be registered.
This includes media reservation and upload. A sibling site cannot write here even if both are registered.
Send the session's CSRF token in `X-CSRF-Token`. Only the [bounded form routes](../src/session/csrf.ts) accept
`csrf_token` as a field. The [public Subject rating form](../src/start.ts) relies on the exact origin check
and its dedicated handler. The private browser session query supplies the token to controls and transports.
Keep it out of cookies and page metadata.

Sign-in uses `GET /auth/sign-in?return_to=/ja`, followed by `GET /auth/callback`. Sign-out uses `POST /auth/sign-out`.

The header offers a sign-in document link returning to the current path and query, or an account menu with a security
settings link at `<AUTH_ISSUER origin>/security` and a sign-out form that revokes the session and ends it at Auth. The
menu and form appear after hydration. Without JavaScript, an Account link opens the server-checked settings page.
When session configuration is missing, the hydrated account slot remains empty.
Login transactions expire after 10 minutes; sessions expire 30 days after sign-in. The `SESSIONS` Durable Object binding
stores both in SQLite, with one instance per login transaction or session. Development simulates the objects locally.

A refresh that Auth refuses with `invalid_grant` ends the session. Any other refresh failure keeps it, and
credential-using routes answer 502 `dependency_unavailable` until Auth answers again.

## Token refresh

- **Touches:** Within D: read record → A token grant when access expiry is less than 60 seconds away → replace tokens;
  concurrent callers share one promise
- **Bound:** No additional D/K/R; ≤1 refresh grant per shared attempt plus cold discovery/JWKS work; O(t) bytes, no
  accumulated tokens; only `invalid_grant` deletes the record; any other failure keeps it and returns unavailable
- **Growth check:** `tests/session.test.ts`:
  `the session refreshes its tokens once under concurrent requests, and ends when refresh fails` asserts one refresh for
  five concurrent calls and none after deletion

## Sign-in (`GET /auth/sign-in`)

- **Touches:** Auth configuration/discovery → D login `create` → browser authorization redirect
- **Bound:** 1 D, no token grant; cold discovery only in Worker, then one browser authorization request; constant
  record/body size relative to s/M/t (return path length is input-dependent)
- **Growth check:** `tests/request-cost.test.ts`: `sign-in stays within its bound as s grows`

## Callback (`GET /auth/callback`)

- **Touches:** D `takeLogin` consumes transaction → A code exchange/ID-token validation → D session `create` → redirect
- **Bound:** ≤2 D; ≤1 token grant plus cold discovery/JWKS work; O(t) token/record bytes; mismatched state or declined
  authorization stops before exchange
- **Growth check:** `tests/session.test.ts`: `a callback that does not match the sign-in it answers is refused` asserts
  no token request for forged/missing state or declined authorization; `tests/request-cost.test.ts`:
  `callback stays within its bound as s grows`

## CSRF validation (unsafe requests with a session)

- **Touches:** Same-origin and `SITE_ORIGINS` checks and constant-time token comparison before dispatch. The token travels with the
  existing `signedIn`, `credential` and `end` reads
- **Bound:** No new Durable Object method or write; one existing session read for unsafe Start requests; fixed-size
  token work
- **Growth check:** Existing `tests/request-cost.test.ts` bounds remain unchanged

## Sign-out (`POST /auth/sign-out`)

- **Touches:** D `end` waits for in-flight refresh, deletes record/alarm → A refresh-token revocation → Worker builds
  browser logout redirect
- **Bound:** ≤1 D; ≤1 revocation plus cold discovery in D and Worker contexts; any already-running refresh has the bound
  above; ≤1 browser logout request; O(t) bytes, no scan of other sessions
- **Growth check:** `tests/request-cost.test.ts`: `sign-out stays within its bound as s grows`
