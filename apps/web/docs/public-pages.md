# Public responses, admission and sitemaps

Use [Routing](../README.md#routing) to place reads and [Search engines and sharing](../../../docs/capabilities/search/seo.md)
to decide whether a response can be indexed or reused. These limits apply even on a warm cache hit.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Locale resolution (`/`)

- **Touches:** URL, locale cookie, then weighted `Accept-Language`, then English; redirect before page loaders
- **Bound:** K/D/R/A = 0; no body buffered; header parsing/sorting depends on header length, not database size
- **Growth check:** [Locale redirect and Search shell](../tests/request-cost.test.ts) counts page and Auth reads.

## Product addresses

Every product has an ordinary route on Main. Open `/knowledge`, `/studio/conversations` or a
[published Zone](../../../docs/capabilities/zones/README.md#routes-and-native-declarations) directly with an optional locale.
A [Path](../../../docs/capabilities/accounts/paths.md) can supply a public name for a Zone.

For a dedicated first-party address the optional Web Worker text binding `PRODUCT_ENTRIES` contains a JSON
array. This example runs Notes in place and gives an authored Zone a redirect-only entrance.

```json
[
  { "origin": "https://notes.example.test", "mode": "site", "product": "notes" },
  { "origin": "https://club.example.test", "mode": "redirect", "zoneId": "0193ca00-0000-7000-8000-000000000029" }
]
```

Use an exact lowercase HTTPS DNS origin on the standard port without a trailing slash, wildcard, credentials,
path, query or fragment. Give it either a lowercase native Zone UUID or one of the
[configured keys](../src/product-entry-config.ts). A Zone uses the same `zoneId` configuration in either
mode, regardless of its name, theme or directory shortcuts.

| Key                                | Entry path                                 |
| ---------------------------------- | ------------------------------------------ |
| `notes`                            | `/knowledge`                               |
| `research`                         | `/knowledge/research`                      |
| `studio`                           | `/studio`                                  |
| `dialogue`                         | `/studio/conversations`                    |
| `worlds`                           | `/atlases`                                 |
| `lists`                            | `/collections`                             |
| `compare`                          | `/catalogue/compare`                       |
| `cite`                             | `/cite`                                    |
| `rank`                             | `/rank`                                    |
| `library`, `discussions`, `search` | `/library`, `/discussions`, `/search`      |
| `catalogue`, `realms`, `zones`     | `/discover`, `/realms/directory`, `/zones` |

The parser accepts up to 32 entries and 8,192 characters. Hosted preparation also limits this binding
to 5,000 UTF-8 bytes. A duplicate, malformed record or
collision with Main, Auth, native sign-in or Kernel disables the list. Omit the binding to remove all entries.
Neither the request host nor this binding registers a login origin. Each `site` needs separate approval and
exact membership in the Website's `SITE_ORIGINS` and Account registration, at most 16 origins including
Main. Keep redirect-only addresses out of both lists. See [sign-in and return](auth.md#session-and-credential-boundaries)
and [hosted preparation](../../../tools/release/README.md#dedicated-product-hosts).

### On a visit

GET and HEAD at `/` or an exact locale root such as `/ja` or `/ja/` issue a private, uncached 302 to the
configured path. A bare address uses the destination site's ordinary language negotiation. An explicit
locale stays in the path. Both modes discard the root's query and fragment so a bare address always opens
the start, even for a workspace with a strict query schema. Mode `site` stays on that origin. Use its ordinary
deep link to keep workspace parameters. Mode `redirect` (also the default) goes to the pinned HTTPS `PUBLIC_ORIGIN`.
All other requests on redirect-only addresses end before application, cache or asset dispatch.

A site serves its own ordinary deep links, the shared application bundle, [browser installation](installation.md),
session and media endpoints, search suggestions and server functions under their existing checks. Dialogue
includes public conversation reads. Research includes public document reads. Private notebooks stay in Notes.
A Zone site admits only that ID's pages under `/zones/<id>`. The destination still checks route visibility and
operation gates. Browser links to Home or another product open Main. The Worker and router use the same
[public address checks](../src/product-entry-navigation.ts) to rebuild exits. Keep links under 32,768
characters. Search text, comparison sides, view and requirements, a selected Cite source,
publication and passage IDs, List occurrences, Zone visits, Atlas views and catalogue facts retain
their native bounds. An [ISBN lookup](../src/books/catalogue/README.md#discovery-and-reading) keeps one normalized ISBN-13.
An invalid or repeated ISBN stops the exit before Books can open its ordinary landing page.
The [Create menu](../src/shell/README.md#session-and-navigation-continuity) can open either blank
[Studio form](../src/studio/README.md#creator-center) with `books=new` or `section=create` alone.
Extra fields invalidate a blank start. Main checks its own session and author permissions.

A Reader link keeps its release, chapter occurrence and exact body. A pinned
chapter can request a fresh start with `start=chapter`. A new note can receive the Reader’s canonical
chapter address without that preference. Notes can open the notebook directory, chooser or empty
research table without naming a private notebook or file. A public notebook keeps the reviewed
publication links in order. A thread can name an exact reply. The browser accepts a matching
Post fragment or query. The Worker reconstructs the fragment from the query since fragments
never reach it. Duplicate query selectors and conflicting Post IDs fail the address check.
History tokens, visit returns and cursors stay with the original discussion.
A [Wiki correction](../../../docs/products/knowledge/wiki.md#follow-up-on-a-helpful-reply)
from Discussions can carry one `reply` on the Subject edit address. Preserve the exact
Post and revision IDs together. Main checks the public reply and its link to that Subject
before offering the citation. The exit carries no reply text or draft.
A return to a configured Zone must match its ID and language. The destination checks
current access again.
An [Atlas gallery](../src/atlas/address.ts) can retain a Subject only under explicit public scope.
A conflicting Realm selection invalidates that exit. [Reader-bound Search criteria](../src/search/scoped-search-session.md),
My contributions and Realm gallery selectors stay out of public redirects.
Private drafts, comments, revealed spoilers, session data and unrecognized parameters stay behind.
An invalid publication pin ends the redirect instead of opening the latest revision.

Browsers omit fragments from HTTP requests. Use a router link or resolve a local native anchor with
`productAnchor` before leaving the page to preserve a recognized Wiki section, message or quotation.
Keep the absolute exit as a native link so modified clicks and the browser's unsaved work prompt still
apply. A Worker redirect supplies an explicit empty fragment unless the address itself identifies the
target, such as a specific List member. This prevents the browser carrying over an unrelated fragment.

The router hydrates only the approved site for the current document. Canonical URLs, language alternates and share
metadata continue to use Main. Page cache keys and validators include the complete request URL, including
origin. A workspace on one origin cannot supply a cached document for a sibling.

A named start costs zero K/D/R/A before the destination. Each direct Zone entrance and document visit
uses two IP rate-limit calls and at most one [anonymous Home metadata read](../src/zones/public-zone-read.ts)
with a three-second deadline before any page cache lookup. The same IP admission covers that request's
ordinary document read. An unavailable or undisclosed Home returns an uncached 404 without a location.
Missing Kernel configuration returns 503. Shared asset and service requests never probe Zone metadata.

### Hosted boundary

On a prepared release, `RELEASE_DIGEST` identifies hosted execution independently of the entry list.
Run Web before static assets for every path. Only the exact pinned Main origin receives general routing.
Unknown or withdrawn addresses receive an empty private 404, including after the last binding is removed.
Keep this dispatch order on withdrawal and fallback. The configured asset binding serves generated files
and brand images with their original validators and cache headers. Each static hit costs one Worker invocation
and one binding fetch. Main retains its SDK and normal handling of missing files. Only Studio and Main serve
the Studio offline shell. Unconfigured development and local preview retain their existing handling.

[Boundary fixtures](../tests/product-entry.test.ts) cover neighboring sites, withdrawal, query handling,
Zone visibility, credentials, assets and service paths. Activation also needs separately approved, dedicated
HTTPS routing for every path of each exact host, including requests with queries, and a compatible fallback.
Verify that a retired address remains closed until its upstream route is safely retired. Web can only decide
requests that reach it.

[Worker configuration](../cloudflare.config.ts) also passes through the optional [Zone home settings](../../../docs/capabilities/zones/README.md#public-directory)
and `GUEST_SIDEBAR_ZONE_IDS`. The [hosted Zone settings](../../../tools/release/README.md#optional-zone-homes)
are independent of address activation. Omit unused Zone IDs entirely. A blank value counts as an explicit selection.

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

A configured [interactive Post renderer](../interactive-renderer/README.md) adds its exact
`/launch` URL to `frame-src` and `form-action` on registered routed sites, including navigation
from another page. Standalone documents receive no exception. Script, style and connection policies
for the site stay unchanged.

The rich-text editor disables Tiptap's runtime CSS injection. Web loads the Editor package's
[ProseMirror base rules](../../../packages/editor/src/prose.css) through `@rezics/editor/styles.css`
so editors and their menus work under the same policy.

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

Pages also send `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`
and `Cross-Origin-Opener-Policy: same-origin`. Routed pages send
`Permissions-Policy: camera=(self), microphone=(), geolocation=(self), payment=(), usb=()`.
Client navigation preserves the first document's policy. [Check ISBN](../../../docs/capabilities/library/copies.md#check-a-book-by-isbn)
and Geography request device access only on demand. Standalone documents keep `camera=()`. HTTPS pages send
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

[Interactive launch](media.md#deliver-an-interactive-post) POSTs reuse the two bindings below under
a separate `interactive-launch:<sub>` key. This bounds ticket creation across sessions for each reader.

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
