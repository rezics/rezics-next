# Run and deploy the account site

[Auth pages](README.md) · [`server`](src/server.ts) · [`router`](src/router.tsx) · [`privacy-contact`](src/privacy-contact.ts)

Use Storybook to inspect a rendered state. Use the local stack for issuer requests, route transitions and session cookies.

For the complete loopback stack, generated keys, persona and reset command, see
[Local development stack](../../docs/development/local-stack.md). Run `task dev:infra` then `task dev` from the repository root.

Auth is a TanStack Start app on Cloudflare Workers. Its page frame is served at unprefixed paths including /,
/login, /signup, /consent, /device, /recovery, /privacy-contact, /security, /developers, /apps, /activity, /admin, /data, /connect/authorize and
/step-up. Each page contains the REZICS
brand header and a localized heading.
Paraglide supplies the eight launch locales.

Local development uses the Cloudflare Vite plugin's default `.cloudflare/state`. Test launches receive an independent
temporary persistence directory per Auth Vite process. `AUTH_TEST_STATE_INSTANCE_DIR` supplies a caller-owned path for
one instance whose state must survive a sequential restart; Auth leaves that directory in place after shutdown.

Set `PRIVACY_CONTACT_URL` to the deployment's `https:` or `mailto:` privacy contact URL. The public
`/privacy-contact` page and the account deletion review use the same configuration. The Website footer opens
the public page on the configured issuer through `/auth/privacy-contact`. Missing or invalid values show
an unavailable message on the public page and disable account deletion at request time.

For an integrated native deployment, install `createAuthDeployment`'s `authPages` bindings here: the catalogue-based
Security response configuration and the Turnstile site key paired with the native verifier. Its website bindings
and registered callbacks belong to Web. The native host requires a private recovery delivery adapter; page rendering
or a generic recovery-start acknowledgement does not establish mail delivery.

## Account Web Storybook

Run `task storybook:account` at the repository root and open [Account Home](http://127.0.0.1:6010/?path=/story/account-site-home--signed-in).
The standalone preview mounts Auth routes and uses synthetic responses. It needs no Web server, issuer or Kernel.
Use fictional details only. Recovery checks the URL handed to the Website and illustrates its return destinations.
[Web's recovery tests](../web/tests/recovery-sign-in.test.ts) exercise the receiving route and login transaction.

Run `bun run --cwd apps/auth build-storybook` for a standalone build in `apps/auth/.temp/storybook-static`
or `bun run --cwd apps/auth test:stories` for the phone and desktop projects.
For screenshots of a running preview use
`task screenshots -- --origin http://127.0.0.1:6010 --story account-site-home--signed-in --width 390 --width 1280`.

The [combined catalogue](../web/.storybook/README.md) publishes Account Web at `/account/`.
Its manager prefixes account story IDs with `account_`. Use the original IDs with the standalone CLI and MCP.

## Screenshots

Run `bun run screenshots` to capture ten page states in the eight launch locales, in light and dark modes, at
1280×900 and 390×844. The sign-in, credential-refusal and signup captures use a signed-out visitor. Other states
use the fixture reader. Pass `--out <directory>` to choose a temporary output directory inside the worktree.

## Development

The development renderer scans every route before serving the browser and waits for dependency crawling to finish.
Late dependency optimization must not reload a mounted authentication document and discard its credential draft or
command observation. The installed login regression retains the document through field validation and refusal.

Shared `authPost` submissions have a five-second deadline (`AUTH_POST_TIMEOUT_MS`), matching existing Auth issuer
transport conventions and covering both connection waiting and JSON consumption. A timeout uses the existing localized
outage state; native writes remain uncertain where their protocol requires readback or exact-command recovery.
A deadline ends browser waiting only; its distinct `timeout` result prevents automatic approval or execution
retries, retaining the original account, operation key and command for explicit recovery.

From this directory, run:

    bun run dev --host 127.0.0.1 --port 4200 --strictPort

The rezics_locale cookie wins when it names a supported locale. Otherwise Auth negotiates the weighted
Accept-Language header and falls back to English.

The shell globe names the current language and opens a picker with all supported languages in their native names.
The picker keeps the active language visible while a new choice is staged. Apply changes translated presentation
and document `lang`. Cancel and Escape discard the choice and return focus to the globe.
The current language remains active until Apply. A blocked cookie shows that the choice lasts only in this
document. Hydration starts from the exact server language without depending on cookie access or writing it again.

Apply interface language in the mounted route through a locale subscription, without navigation or
router invalidation; route component types and keys stay stable, preserving each owner's drafts and attempts.
No account preference, native read, command or authorization URL participates. Paraglide writes only its existing
interface cookie, with its existing scope and lifetime. Restored documents may read a newer supported cookie
without republishing their former choice. Pending local selections are discarded on departure/restoration.
The mounted registration form keeps its challenge language so changing shell presentation does not retire a
Turnstile generation or its token. A new form uses the current interface language.

When AUTH_ORIGIN is set during development, every path outside the page routes and /auth-assets/ is sent to that
origin with its method, path, query, headers and streamed body. Redirects are returned without following them; Auth's
response headers and body pass through unchanged.

Every page is private and not stored, and the frame policy blocks embedding with both frame-ancestors 'none' and
X-Frame-Options: DENY.

## Production routes

The Worker is attached to auth.rezics.com for `/`, `/login`, `/signup`, `/consent`, `/device`, `/developers`, `/apps`, `/activity`, `/admin`, `/data`,
`/connect/authorize`, `/recovery`, `/privacy-contact`,
`/security`, `/step-up`, `/account/delete`, `/account/rename`, `/organizations/new`, `/automated/new`, `/automated/open`,
`/organizations/delete`, `/organizations/members`, `/operators/transfer` and the `/auth-assets/*` static asset
prefix. The [route configuration](cloudflare.config.ts) also sends server functions and the build
probe to this Worker. Non-root page patterns end in a wildcard so [redirects with query strings](https://developers.cloudflare.com/workers/configuration/routing/routes/)
match. Only exact page paths render. Native requests sharing a prefix or posting to a page continue to
the issuer origin. Production does not set `AUTH_ORIGIN`.

## Security headers

GET and HEAD responses for page paths use a fresh 16-byte cryptographic nonce per response. TanStack Start
passes it to its scripts through the router's `ssr.nonce`; Vite's development scripts and styles use its CSP nonce
marker. The policy trusts nonced scripts with `strict-dynamic`, allows Turnstile scripts and frames at
`https://challenges.cloudflare.com`, and limits styles to this origin and the nonce. Style attributes are allowed.
Images use this origin or data URLs. Connections and form submissions stay on this origin; development also allows
the dev server's websocket origin. Base URLs, objects and framing are forbidden, and insecure requests are upgraded.

Every page sends `Referrer-Policy: no-referrer` and `Cache-Control: private, no-store` to protect authorization and
recovery state, plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and
`Cross-Origin-Opener-Policy: same-origin`. Permissions disable camera, microphone, geolocation, payment and USB while
allowing same-origin passkey creation and authentication. HTTPS responses send HSTS for one year with subdomains,
without preload. Static assets, unknown paths and Auth forwarding retain their own responses.

The policy costs one 16-byte random nonce and one header set per response, with no reads. Run
`bun test apps/auth/tests/security-headers.test.ts` from the repository root to build and preview the production
bundle and check Chromium hydration, policy violations and the real Turnstile script URL with an offline widget.
