# Public responses, admission and sitemaps

Use [Routing](../README.md#routing) to place reads and [Search engines and sharing](../../../docs/seo.md)
to decide whether a response can be indexed or reused. These limits apply even on a warm cache hit.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Locale resolution (`/`)

- **Touches:** URL, locale cookie, then weighted `Accept-Language`, then English; redirect before page loaders
- **Bound:** K/D/R/A = 0; no body buffered; header parsing/sorting depends on header length, not database size
- **Growth check:** [Locale redirect and Search shell](../tests/request-cost.test.ts) counts page and Auth reads.

## Product addresses

Link straight to `/knowledge`, `/studio/conversations` or [any published Zone](../../../docs/zones.md#routes-and-native-declarations)
on the main site. The usual locale redirect skips Home. A [Path](../../../docs/paths.md) can give a Zone a public name.

For a dedicated first-party address, set the optional Web Worker text binding `PRODUCT_ENTRIES` to a JSON array.
For example, these two addresses open Notes and an authored Zone home.

```json
[
  { "origin": "https://notes.example.test", "product": "notes" },
  { "origin": "https://club.example.test", "zoneId": "0193ca00-0000-7000-8000-000000000029" }
]
```

Use one exact HTTPS origin per entry, with a lowercase DNS name and no trailing slash, wildcard, credentials,
path or query. Give it either a native lowercase Zone UUID or a key from the [product routes](../src/product-entry.server.ts).
The keys are `notes`, `studio`, `conversations`, `library`, `discussions`, `search`, `catalogue`, `realms` and `zones`.
The list accepts up to 32 entries and 8,192 characters. A duplicate, invalid entry or collision with the
Website, Auth, native sign-in or Kernel origins disables the list. Omit the binding to disable all aliases.

Only GET and HEAD at `/` or an exact locale root such as `/ja` or `/ja/` select an entry. A private, uncached 302
opens the fixed route on the configured HTTPS `PUBLIC_ORIGIN`. The request query and fragment stay behind.
A bare address lets the main site apply its own language cookie. An explicit locale goes straight to that
language. For example, `conversations` at `/ja` opens `/ja/studio/conversations`. The destination checks
[sign-in and return](auth.md#session-and-credential-boundaries), disclosure and platform gates as usual.
Canonical links, deep links, other origins and other requests keep their existing routing.

A named entry costs zero K/D/R/A before the destination. An explicit Zone ID costs two IP rate-limit calls
and at most one [anonymous metadata read](../src/zones/public-zone-read.ts) with a three-second deadline.
Only the exact public Zone with Home in navigation can supply a redirect. A missing confirmation returns
an uncached 404 with no location. A missing Kernel binding returns 503. [Entry coverage](../tests/product-entry.test.ts)
checks withdrawal between requests and refusal before the read.

[Worker configuration](../cloudflare.config.ts) also passes through the optional [Zone home settings](../../../docs/zones.md#public-directory)
and `GUEST_SIDEBAR_ZONE_IDS`. Omit unused Zone IDs entirely. A blank value counts as an explicit selection.

The [hosted release](../../../tools/release/README.md#optional-zone-homes) accepts the five optional Zone
settings on the main site and rejects `PRODUCT_ENTRIES`. Dedicated addresses still need verified ownership
and HTTPS ingress that sends only GET and HEAD at the exact roots above to Web, including requests with
queries. Verify that other methods and paths cannot reach the site and that withdrawing a route stops
access through that address. Never route an entire second host to Web or add it to `SITE_ORIGINS` or
Account registration.

## Signed-in routes

Signed-in routes use `beforeLoad: requireSignedIn`; an unavailable session store shows the existing error page.
The guard shares `sessionQuery` with the browser. Hydration reuses its session and CSRF token, so the first personal
action needs no additional session read.

- **Touches:** One session read in `beforeLoad` per server render of a signed-in route; none on client navigation
  within the session's cached state. A signed-out reader's request ends at the redirect, with no page read.
- **Bound:** Constant per request; no loader runs for a signed-out reader.
- **Growth check:** `tests/signed-in-routes.test.ts` counts kernel and session reads for a signed-out GET of each
  signed-in route: one session read and no kernel read.

## Page cache

- **Touches:** The page's usual anonymous reads/render once on every opted-in request, including a warm cache or conditional GET. After current public classification, at most one Cache API lookup and one put for a new representation. Credentialed requests do neither cache operation.
- **Bound:** No extra source/detail read, duplicate renderer or per-row probe. Existing composition limits remain 16 reads/128 cost and subject-read bounds are unchanged. Nonce normalization, HTML buffering and ETag hashing are linear in rendered page bytes. Internal retention is 60 seconds; HTTP clients must revalidate every reuse. A native fence covering all rendered dependencies remains unbound.
- **Growth check:** The focused cache tests require one current render per GET and retain nonce, credential, native-policy and error guards. Warm positive/negative entries cannot mask current withdrawal, closure or preparation; complete-HTML/status validators distinguish changed dependencies and restoration.

## Page head

- **Touches:** No kernel read; the head uses the loaded page and matched route.
- **Bound:** Constant per page: eight alternates, one canonical and at most one JSON-LD script.
- **Growth check:** Page head rendering does not add a kernel request.

## Anonymous reads

- **Touches:** A server render of these pages makes their usual reads without a credential and no session read. A
  signed-in reader of a marked route, or of a page they could not read anonymously, makes the page's reads once more
  from the browser with the session.
- **Bound:** At most one extra set of the page's reads per page load, only signed in; once the edge cache serves the
  server render, a signed-in view costs one set of reads as on base.
- **Growth check:** The acceptance test counts kernel and session requests for anonymous, signed-in member and
  signed-in non-member views of a protected Realm page: one set, two sets and two sets of reads.

## Data reads

Each server render and browser session has its own query cache. Public reads stay fresh for 60 seconds, so preloaded client navigations reuse them without another kernel read. Server renders make the same reads as before, once per page, and dehydrate only the queries they used.

## Static assets

The [static asset rule](../public/_headers) gives generated files in `/assets/` a year of immutable browser
freshness. Vite embeds a content hash in generated names and the share-card fonts use their own SHA-256
prefix. The client build rejects fixed names, unknown formats and files copied into this directory from
`public/assets`. Keep unversioned assets such as the favicon outside it. These
[Cloudflare static response headers](https://developers.cloudflare.com/workers/static-assets/headers/)
leave HTML, server functions, media, the Studio offline shell and missing Worker routes under their own
response policies.

## Security headers

Page HTML receives a fresh base64 nonce from one 16-byte cryptographic random draw. Request middleware keeps
it with the request and passes it to TanStack Router's `ssr.nonce`, including its streamed scripts. Client
navigation reuses the document's nonce. Eligible public HTML uses the cache's nonce placeholder rewrite on storage
and a fresh nonce on delivery; private pages remain uncacheable. Media downloads retain their
separate `default-src 'none'; sandbox` policy.

The rich-text editor disables Tiptap's runtime CSS injection. Its ProseMirror base rules ship in the UI
package's static `prose.css`, imported by `styles.css`, so editors and their menus work under the same policy.

The sole route-scoped exception is the `inlineStyleExceptionPaths` list in `src/security/headers.ts`, for
`/<locale>/curate/presentation` and its descendants. Puck 0.23 injects styles for its drag overlay and preview
iframe interaction, and dnd-kit injects a root style; these style producers do not accept a nonce. The preview is a
same-origin `srcdoc` iframe that fetches nothing, so it requires no `frame-src` change.

The production Content Security Policy is defined in `src/security/headers.ts`:

| Directive                                                                 | Purpose                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default-src 'self'`                                                      | Restrict unspecified resource types, including fonts, to the site. Vite emits font files instead of data URLs.                                                                                                                                                                         |
| `script-src 'nonce-…' 'strict-dynamic' https://challenges.cloudflare.com` | Trust scripts carrying this response's nonce and scripts they load. The Cloudflare host supports Turnstile in browsers without strict-dynamic support. Selecting a YouTube trailer loads the official IFrame API script from `www.youtube.com` to control the privacy-enhanced player. |
| `style-src 'self' 'nonce-…'`                                              | Permit site stylesheets and explicitly nonced style elements; the curator editor route uses the documented exception above.                                                                                                                                                            |
| `style-src-attr 'unsafe-inline'`                                          | Permit React's server-rendered style attributes.                                                                                                                                                                                                                                       |
| `img-src 'self' blob: data:`                                              | Permit site media, local upload previews and embedded image data.                                                                                                                                                                                                                      |
| `connect-src 'self'`                                                      | Browser requests go through the site; the Worker calls Auth and the kernel.                                                                                                                                                                                                            |
| `frame-src https://challenges.cloudflare.com`                             | Permit Turnstile's challenge frame. Routed pages also allow `https://www.youtube-nocookie.com/embed/` for selected Gallery videos.                                                                                                                                                     |
| `form-action 'self' <AUTH_ISSUER origin>`                                 | Permit local forms and sign-out's redirect to Auth; issuer paths are excluded. There is currently no checkout form redirecting to Stripe.                                                                                                                                              |
| `base-uri 'none'`                                                         | Prevent an injected base element from changing relative URLs.                                                                                                                                                                                                                          |
| `object-src 'none'`                                                       | Disable plugin content.                                                                                                                                                                                                                                                                |
| `frame-ancestors 'none'`                                                  | Refuse embedding the site in any frame.                                                                                                                                                                                                                                                |
| `upgrade-insecure-requests`                                               | Upgrade insecure resource URLs on secure pages.                                                                                                                                                                                                                                        |

Client-side navigation to a Subject gallery retains the initial document's policy. The app therefore allows
the privacy-enhanced embed path on routed pages. Standalone approval, sign-in and recovery documents omit it.

Development adds only the dev server's exact WebSocket origin to `connect-src` for Vite's module reloading.
`html.cspNonce` marks Vite's injected assets; development middleware replaces that marker with the request
nonce while streaming HTML. It never adds a nonce to unmarked content. Production has no WebSocket allowance
asset-marker rewriting. Public-cache nonce replacement applies in both environments. Neither environment permits script `unsafe-inline`, `unsafe-eval` or wildcard hosts.

Pages also send `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
`Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` and
`Cross-Origin-Opener-Policy: same-origin`. HTTPS pages send
`Strict-Transport-Security: max-age=31536000; includeSubDomains`; HTTP pages do not. HSTS deliberately excludes
`preload`, since preloading is hard to undo.

To add an outside origin, identify the browser request and its directive, add only its exact scheme/host/port
in `src/security/headers.ts`, document why it is needed, and update the exact policy expectation and production
browser coverage in `tests/security-headers.test.ts`. Keep server-only upstreams out of browser directives.
Configure `AUTH_ISSUER` rather than hardcoding an Auth host. Give new inline script or style producers the
document nonce explicitly; do not relax the policy to accommodate them.

## Page security headers

- **Touches:** Request-local nonce → SSR and response headers
- **Bound:** 0 added K/D/R/A; one 16-byte random draw and a fixed-size header string per response; no production body
  buffering
- **Growth check:** No growth check applies

## Curator editor style policy

- **Touches:** URL pathname → constant `inlineStyleExceptionPaths` list
- **Bound:** 0 reads and 0 added K/D/R/A; one path match against eight constant paths per response
- **Growth check:** No growth check applies

## Read rate limits (GET/HEAD)

Reads use two Worker rate-limit bindings: `READS_10S` has namespace `1001`, limit `100`, and period `10` seconds;
`READS_60S` has namespace `1002`, limit `300`, and period `60` seconds. Admitted GET and HEAD site reads consume both. Public documents use `ip:<CF-Connecting-IP>` without reading session cookies. Credential reads, server functions and suggestions use `account:<sub>` for a signed-in reader, shared across active sessions. Other non-document reads with a well-formed session or login cookie use `session:<id>`, and other requests use the IP key.

- **Touches:** Two Cloudflare rate-limit bindings for admitted reads before route handling. Public documents use the client IP without
  reading cookies. Credential reads use the account resolved by their existing session read; server functions and
  suggestions read session identity before admission so signed-in sessions share an account key. Other reads use a
  valid session or login cookie, then the client IP.
- **Keys:** public page documents are keyed by client IP alone, since they never read the session; signed-in pages, server functions and suggestions by active account, then session, then login cookie, then IP.
- **Bound:** 2 `limit()` calls; at most one `SESSIONS.signedIn()` read for a server function or suggestion with a
  session cookie, reused by its session query; 0 K/R/A; refusals stop before K
- **Growth check:** `tests/checkout-cost.test.ts`: `read rate limits stay within their bound as s grows`

## Platform gates

- **Touches:** Shared kernel-client recognition checks the problem body from an existing gated read; the root error
  component renders the localized closed page. Media reservation and checkout start keep the kernel's 403 problem.
- **Bound:** One single-read page request uses exactly 1 existing K and at most 1 existing D for signed-in root session
  state; 0 R/A. Board and thread pages use at most 2 existing K. Recognition adds 0 K/D/R/A and inspects one bounded
  problem body, with no work per catalog entry.
- **Growth check:** `tests/platform-closed-cost.test.ts`: `closed page reads keep K/D/R/A fixed as existing page data grows`

## Admitted controls

`src/kernel/exposure.ts` maps the site's gated operation IDs to the groups declared in OpenAPI. Controls use
`useOperation` or `Exposure` with an operation ID. Missing groups, pending reads and failed reads hide the controls;
the kernel still enforces admission and the existing `platform_closed` responses handle a stale admitted set.

Public renders share one anonymous exposure promise per isolate for 60 seconds, including failures and concurrent
requests. This read uses no session or credential, so a session cookie cannot change the public admitted set. After
hydration, a signed-in viewer uses one GET server function through TanStack Query, with a 60-second `staleTime` next
to the session query. No personal admitted set enters the server-rendered query cache. Anonymous browser reads
reuse the isolate's anonymous entry. The fake defaults to no admitted groups: set `Fixtures.admitted`, or call
`setFakeAdmitted` for recorded stories. Storybook's `admitted` parameter selects the review set.

Public composition previews keep their readable content when a group is closed. Links to individual collections
require `collection.get`; an account collection list's continuation requires `account.collections`, since later
pages use that standalone operation rather than the public composition read.

### Admitted control costs

- **Touches:** One kernel `GET /v1/platform/exposure`, using the kernel's existing open-groups and held-gates reads.
- **Bound:** At most one anonymous kernel read per isolate per 60 seconds; one viewer read per active query client
  per 60 seconds, shared across controls and navigations. Neither bound grows with pages or stored data.
- **Growth check:** `tests/closed-controls.test.ts` counts reads over ten anonymous server renders and a signed-in
  load followed by three client navigations, and checks that public renders read no session RPCs.
- **Visual check:** `Pages/Exposure` stories show the subject, personal library, progress and offer with all groups
  admitted and with none, in either locale and at either viewport width.

## Agent guides

The [entry file](../public/llms.txt) points to the [connection guide](../public/agents/README.md) and
[skill index](../public/agents/index.json). The local agent host and Web share these public files.
When adding a task, give its guide a stable `/agents/skills/rezics-{topic}/SKILL.md` path, register
the topic in the index and link it from both Markdown documents. Keep account data, deployment
origins and credentials out of these assets.

Vite copies these files from `public/`. A navigation that reaches the Worker first uses one static
asset read before locale selection, without forwarding visitor headers or query parameters. Normal
sessions, Kernel requests, sitemap exports and platform controls are independent of these instructions.
[Serving coverage](../tests/sitemap-serve.test.ts) follows the advertised guides with the Kernel unavailable.

## Sitemaps and robots.txt (serving)

- **Touches:** One R2 `get` on the `SITEMAPS` binding (bucket `rezics-sitemaps`, simulated locally) per sitemap request;
  `robots.txt` touches nothing. `/sitemap.xml` reads `index.xml`; `/sitemap-{type}-{digest}.xml.gz` reads
  `shards/{type}-{digest}.xml.gz`; other keys are the export's private state and are never served.
- **Bound:** Constant per request: no kernel request, no session read, no cookie, no list operation; the body streams
- **Growth check:** `tests/sitemap-serve.test.ts`: `sitemap requests make exactly one R2 get whatever the number of stored files`

## Sitemap files

- **Touches:** Memory and processor time only: no kernel, storage or network operation.
- **Bound:** Linear in the families passed; memory holds one shard's families and its compressed bytes, at most
  3,000 families and about 4 MB of gzip for 40,000,000 bytes of XML.
- **Growth check:** The acceptance test packs 300, 3,000 and 30,000 synthetic families and checks that shard count
  and uncompressed bytes grow linearly and that no shard exceeds 3,000 families or 40,000,000 bytes.

## Sitemap export

- **Touches:** One daily Workflow normally walks each feed once in cursor order, with one full restart if a cursor is
  rejected. A feed step reads at most 20 pages, targets 2,000 families, and flushes at most 3,000 families at a time
  while finishing its final native source page; each shard gets one R2 `head` and a
  `put` only when it is absent. Each feed keeps its file list in `runs/`; publication stages a run record and
  conditionally puts `index.xml` after every feed finishes, then lists `shards/` and `runs/` for retention cleanup.
- **Bound:** Feed requests are about N / 1,000 plus empty pages, a possible full restart, and retries. Each instance
  runs at most 4,990 feed steps before continuing in a new instance with its cursor. At 50 million families a run
  reads about 50,000 pages and writes up to about 17,000 shards when everything changed. Workers Free's 10 ms CPU
  limit cannot run these steps; the export requires Paid Workers.
- **Growth check:** `tests/sitemap-export.test.ts` runs 3,000, 30,000 and 300,000 synthetic families and checks linear
  feed reads, R2 operations and steps, plus the maximum families held by one step.
- **Feeds:** Discussions, Realms and threads use their typed Kernel sitemap feeds; stalled pages are detected by
  item order rather than cursor tokens. The default Subject adapter consumes the delivered native `target`, `views`,
  labels, optional original language and meaningful change time in one anonymous, no-store request of at most 1,000
  source items. It reuses the reader's label fallback and canonical view paths, retains source order/ids and sparse
  continuation, and flushes expanded view families within the existing 3,000-family packing bound. Account overview
  and admitted posts/reviews/collections use the current native `canonicalPath` unchanged. The native target proves
  a current canonical overview root and declares no agents-feed ownership exclusion; Web does not suppress that family.
  Semantic intersects template views with the original native Account batch's admitted names and rereads that batch
  before its final metadata guards. Web validates the closed four-name Account contract without evaluating flags.
  Explicit empty views retain raw source progress with no URL family; missing/invalid targets or views fail
  replacement. No per-row discovery, permission evaluator or fallback subject identity is added. This source
  binding and the focused fixtures cover the Web adapter. Measure the native feed and disclosure checks separately.
