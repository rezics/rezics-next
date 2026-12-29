# Search engines and sharing

How public pages are found, understood and shared. This document is the authority for URLs, indexing, metadata,
structured data, sitemaps and HTTP status of public pages. Routing mechanics live in
[apps/web](../../../apps/web/README.md#routing); subject page content lives in [subject pages](../catalogue/subject-pages.md).

## Principles

- **One URL per page and language.** Every public page has exactly one canonical URL per locale. Language is part
  of the URL; a cookie or `Accept-Language` may suggest a language, never decide what a URL returns.
- **Public pages render the same for every anonymous reader.** The server renders public content without reading
  the reader's session, so the HTML can be cached at the edge and crawlers see what readers see. Personal state
  (library status, own vote, reactions, settings) loads after hydration.
- **Status codes tell the truth.** Unknown, removed and not visible are one 404, moved is 301 to the new URL,
  closed behind a platform grant is not indexed. A page never answers 200 with an error inside.
- **Only pages worth finding are indexed.** Search results, filters, personal pages and thin pages are not.
- **Nothing hidden leaks through metadata.** Titles, descriptions, images, structured data and sitemaps carry only
  what the anonymous page shows.

## URLs

| Page          | Canonical path                                           | Notes                                                                                                                                                                      |
| ------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subject       | `/{locale}/subjects/{id}/{slug}`                         | `{slug}` comes from the subject's display label in that locale; a request with a missing or outdated slug redirects 301 to the current one. The id alone decides the page. |
| Subject view  | `/{locale}/subjects/{id}/{slug}/{view}`                  | Views as in [subject pages](../catalogue/reading.md#views).                                                                                                                       |
| Agent         | `/{locale}/@{handle}`                                    | A verified catalogue agent's subject URL redirects 301 here.                                                                                                               |
| Board, thread | `/{locale}/boards/{id}`, `/{locale}/threads/{id}/{slug}` |                                                                                                                                                                            |
| Realm         | `/{locale}/realms/{id}`, `/{locale}/realms/by-address/{address}` |                                                                                                                                                                            |

`{locale}` is one of the site's locales (`en`, `zh-Hans`, `zh-Hant`, `ja`, `ko`, `de`, `fr`, `es`). `/` without a
locale picks one from the preference cookie or `Accept-Language` and redirects 302 to it; it is the `x-default`.
Paths are lowercase except ids and handles; trailing slashes redirect to the form without one.

The public origin comes from configuration, never from the request's `Host` header.

Canonical heads, reciprocal locale alternates, visible navigation and sitemap families use the same current
identity and locale mapping. A feed's id and labels alone do not establish every eligible subject view or an
agent's current handle. The canonical subject reader owns merge, alias and original-language fallback resolution;
SEO consumers must not infer missing identity fields or create another resolver.

Former-handle forwarding is mutable current resolution: it uses `private, no-store`, including missing/private
outcomes, and rechecks the active destination and forwarding expiry through the account owner. It is separate
from cacheable canonical public profile HTML. See [accounts](../accounts/README.md) for handle lifecycle and discovery.

## Indexing

Indexed (no `robots` restriction, listed in sitemaps): subject pages and their views, agent pages, public boards,
threads, Realms, and public collections.

`noindex, follow`: search and filtered listings, paginated pages beyond the first of a list, a subject that has
only a title and no other public fact, and every page of a Realm or Zone that is not public.

Not crawled (`robots.txt` disallow and `noindex`): account, settings, library, checkout and order pages, editors,
authentication pages, and API paths.
A signed-in or offer page whose path shares a prefix with indexed pages, or that is readable signed out, gets
`noindex` without a robots.txt disallow.

A Realm-routed or Zone-routed view of a subject that shows the same facts as the general page has its canonical
link on the general page.

## Agent discovery

The home page links to `/llms.txt` as help. A comment in `/robots.txt` points to the same file using
the configured public origin. The [guides](../../../apps/web/docs/public-pages.md#agent-guides) are public static
documents outside locale paths and sitemap populations. Their links use site-relative addresses.
The guides describe supported operations. The live API catalogue and current viewer permissions
determine which operations an agent can perform.

## Collection rendering and sharing

Collection HTML first reads the current native header and members anonymously, including when the request
carries a session. Authorized private navigation and curator controls load through private/no-store server
functions after hydration. Signed-in public browsing uses the anonymous membership and facet population;
private rules, totals, hidden members and session credentials never enter public HTML or its dehydrated data.
Native complete published output remains the authority for dynamic Collections, including complete A while B
is pending. Web neither evaluates private predicates for publication nor creates a source cache.

Only an explicitly disclosed public, ready first page without active or ignored filters permits public HTML
caching. Unlisted/private, filtered, later, preparing and error results are noindex and private/no-store.
Concealed public 404s retain that status and no metadata, while an authorized reader can recover private content
after hydration. Public HTML requires current disclosure before every reuse, including conditional requests.

A complete ItemList is emitted only for the first unfiltered fully completed public curated result with
`next: null`. Preview rows never stand in for a full count or export; unsafe or pending totals stay absent.
The current Collection feed's `lastModified` is its header update time and does not cover all shown member
changes. Omit Collection sitemap `lastmod` until the owner supplies meaningful public publication time.

## Metadata

Every indexed page sets, per locale:

- a unique `<title>` (subject: title, type and year, then the site name) and a `meta description` from the
  summary in that locale, at most about 160 characters, never a raw identifier;
  Decision: the title year is the same disclosed Gregorian structured date JSON-LD would publish, not a raw
  time string, Julian calendar, uncertain bound, timezone offset or unsupported precision;
- `<link rel="canonical">` to its own canonical URL;
- `<link rel="alternate" hreflang>` to the same page in every locale, plus `x-default`, reciprocal on every
  alternate;
- Open Graph and Twitter card tags: title, description, canonical URL, type, and the cover at a size suited to
  link previews, or a generated card with the cover placeholder when there is no image;
- `<html lang>` matching the URL's locale.

Subject sharing uses the current anonymous page projection. A public Book uses a composed 1200 × 630
PNG for its Open Graph and X Cards image. Other subjects keep their largest public cover variant and its actual
aspect ratio, or a generated placeholder. An integration without a current projection uses its existing public
image or the static `/cards/default.png`. The same head helper retains the page's canonical, title, description,
cover preload and structured data.

### Book sharing and generated cards

In a public Book overview, **Share** offers the canonical link and **Create poster**. The poster preview and
PNG download reuse one generated file in the browser. The native share sheet is available when the browser can
share PNG files. A failed image request is retryable, and the link remains available. The 1080 × 1350 poster
contains the complete public cover or a placeholder, the current localized title, disclosed author names when
available, cover credit when supplied, REZICS, and a QR code to the localized canonical Book overview.

**Create poster** requests the self-contained SVG layout with only `image/svg+xml` in `Accept` and omits
credentials. The browser decodes the layout as an image and uses canvas to export the PNG. If local export
fails, the dialog requests a PNG with a fresh disclosure check. Closing the dialog cancels pending requests.
An unsuccessful disclosure check ends the attempt.

`/{locale}/cards/{subjectId}.png` serves the link preview. The Book-only
`/{locale}/cards/{subjectId}.poster.png` serves the portrait, carries `X-Robots-Tag: noindex` and stays outside
sitemaps. The portrait varies on `Accept` and defaults to PNG, including for ordinary browser image requests.
Both accept GET and HEAD and read the actual anonymous `pages.read` overview once through the existing
loader, without Terms advice, session, Realm or extra relation reads. The title and canonical slug use the
published page's label fallback. A Book byline uses up to three current public author statements and their
already-disclosed related labels. Request text, slug, query, cookies and validators confer no authority.

A Book image uses at most one additional anonymous `authorize-download` decision from the media owner and one
storage read for a current published WebP variant. The complete cover is fitted to the layout, and its public
credit travels with it. A refused, withdrawn, unavailable or oversized image yields the current placeholder.
The renderer decodes at most 2 MiB of input and one million cover pixels at a variant width of up to 640, then
encodes PNG for compositing. HEAD checks page disclosure and skips media fetch and rasterization.

Missing, denied and withdrawn Subjects return the same 404. A non-Book poster also returns 404. A failed current
page projection or renderer returns 503. Responses use `private, no-store`, with current disclosure checked before
returning bytes. Independent previews and copies saved by recipients can persist. No account data, private facts,
reader state, remote URLs or undelivered author labels are included in the publicly generated images.

The Worker uses Satori standalone for layout. It initializes `@resvg/resvg-wasm` only for PNG responses.
The compiled jSquash WebP decoder and `fast-png` normalize approved cover bytes for embedding in the SVG. A local QR
encoder uses the configured `PUBLIC_ORIGIN`. The renderer selects distinct Source Serif 4 and Noto Serif SC/TC/JP/KR
faces by script and locale and reads CJK fonts through the Worker static assets binding. It bounds titles to 240
code points and limits font inputs to six and 16 MiB. An SVG layout with embedded cover and glyph outlines may
use up to 8 MiB. Both PNG export paths enforce a 4 MiB output limit and release raster allocations.
[Sharing research](../../research/discovery/sharing-previews.md)

## Structured data

The home page's `WebSite` carries a `SearchAction` with a target URL template and a `query-input` that names its placeholder.

Each indexed page embeds one JSON-LD graph from the same data it renders:

- a subject as the explicitly selected Schema.org class for its concrete catalogue
  profile, with name, alternate names, creators as `Person` or `Organization`
  linked to their agent URLs, dates, image, `sameAs` external identifiers, and
  editions or episodes where the type has them;
- `aggregateRating` only from the Global population of native votes and only above the display threshold, with
  `ratingCount`, `bestRating` and `worstRating`; imported source statistics never appear in it;
- a recipe's ingredients and steps as `recipeIngredient` and `recipeInstructions`;
  Decision: Recipe and software-release overviews publish the current anonymous cook-time, diet, ingredient,
  instruction, platform, date and language statements; JSON-LD matches that projection, `recipeIngredient` is
  Schema.org Text, and released work form is `additionalType` rather than an identifier. Book overviews keep
  the literary reader for author, form, tag and word count. Anonymous Game overviews project admitted work facts
  from the current page so first HTML matches JSON-LD; edition windows stay a later continuation.
  SoftwareApplication identity links overlay the generic template. Focused tests pin overlay HTML and JSON-LD
  and do not replace the composed native publication driver. Locale switches use document navigation through
  the production rewrite so
  canonical heads match the URL. Title years use the same disclosed Gregorian structured date JSON-LD would
  publish. CreativeWork is a released ancestry base, not a bundled type in catalogue page definitions.
  Decision: route `pages:read` uses the same current catalogue release as subject pages so home TypeList
  selectors are admitted; an empty catalogue cannot invent public types. Catalogue SubjectPageData keeps the
  statement-propose viewer from that contract; quotation `{ kind }` overlays stay off the public envelope.
  Focused overlay HTML/JSON-LD tests pin served facts; the composed native publication driver remains the
  acceptance suite. A subject read omits an empty documents map so public facts stay aligned with the native
  subject GET. Language sheets unmount the closed dropdown so Base UI cannot cancel an opening coarse-pointer
  menu. Decision: overlay HTML renders through the existing page data module so vertical
  publication models stay cycle-free leaves; they take subject facts from page shared types, not web-app or
  catalogue internals. Recorded Book pages
  keep creator return origins in HTML and edition identity in JSON-LD; HTML edition rows stay on the literary
  stream once native link assertions are present.
- an agent as `Person` or `Organization` with `sameAs` links the agent published;
- `BreadcrumbList` for type and parent pages.

Creator links, images, external identity links and edition relations require the corresponding actual public
page projection. An external identifier is not automatically a `sameAs` link. A supported Schema.org class does
not grant access to its properties or establish a rich result. Metadata and media withdrawal follow the same
current disclosure boundary as visible content.

A Collection `ItemList` may describe the complete current anonymously disclosed first page only when that page
proves the whole exportable list, with no continuation or active filter. A preview must not claim a full list or
an undisclosed total. Publish a single list as the CollectionPage's `mainEntity` in the breadcrumb graph.
Keep disclosed titles, links and public curator notes at the original occurrence positions. Omit hidden
occurrences and their notes, private reader state and occurrence IDs. Collection SSR owns its public read mode, filtered
and unlisted head policy, and post-hydration curator state under
[Collection presentation](../library/collection-presentation.md) and [library and Collections](../library/README.md).

An independent Video work and its visible gallery appearances share the released `VideoObject` class,
Subject ID and localized catalogue URL. The [gallery projection](../../../apps/web/src/features/catalogue/subject-gallery/publication.ts)
keeps each public placement in display order with its own caption and credit. Only anonymous Global
overviews with a matching release supply these facts. Use the work’s stated whole seconds for duration.
Omit playback destinations, upload grants and local file locations.

The concrete profile mappings and the explicit `schema_org_type` annotation
rule are authoritative in the [definitions README](../../../packages/definitions/docs/presentation.md#schemaorg-subject-types), with
[research evidence](../../research/index/web-types.md). The optional
`schemaOrgType` release field supplies a full Schema.org IRI. The web consumer
resolves `@type` from `schemaOrgType`, then its existing `schema:` mapping, then
`Thing`. Do not infer a class from a profile name, exact mapping, ancestor or
equivalence claim. This selection leaves native identity, exact mappings and
property semantics unchanged.

## Sitemaps

`/sitemap.xml` is one flat index of gzip sitemap files at the site root, `/sitemap-{type}-{digest}.xml.gz`;
`/robots.txt` names the index. Each file holds pages of one type: at most 3,000 pages with all their locale URLs
(24,000 URLs), and at most 40,000,000 bytes uncompressed, below the protocol's 50,000 URLs and 50 MB. A page's
locale URLs stay in one file.

Every locale URL is its own entry, with URL-level `lastmod` when known, and lists the same page in all eight
locales, itself included, with `xhtml:link`. `x-default` stays in page heads only. `changefreq` and `priority` are
omitted.

The sitemap export runs outside the request path once a day from paged keyset reads of indexable pages. The
server-to-server feed may return up to 1,000 entries per page, above the usual list limit. The export reads each
feed to its end: only `next: null` ends a feed; a short or empty page may still carry `next`. It writes changed
files to object storage under their content digest and replaces the index only after every feed and file succeeds.
The replacement uses the original index's HTTP ETag in R2's conditional `If-Match` header. A failed or stale
publication leaves the current index public. A request never starts a scan.

Each run stages one immutable copy of its flat index. The [scheduled publisher](../../../apps/web/src/server.ts)
checks the referenced files in [bounded ranges](../../../apps/web/src/sitemap/inventory.ts) of that exact version
before replacing the public index. A replay of the same run must agree with its staged bytes.
[Cleanup](../../../apps/web/src/sitemap/workflow.ts) protects the current index independently and keeps shards
referenced by runs in the last seven days. A retained publication marker pins the run's index ETag.
The seven days start no earlier than the marker upload, even if the scheduled run started much earlier.
An uncertain replacement may keep extra shards for that interval. Missing, changed or malformed inventories
stop marking before any sweep. A newer public index stops the previous sweep.

The single index admits at most 50,000 distinct shard keys. A feed or segment
keeps at most one additional key while a cursor restart can still discard its
prefix. A restart discards that key with the prefix. Once a walk completes,
the first excess distinct key stops assembly. The previous index stays public.
Duplicate keys occupy one entry with the last observed upload time. This
[assembly limit](../../development/performance/launch-costs.md#sitemap-assembly)
does not bound the number of source pages, provisional uploads or segments.

For each [growth scenario](../../architecture/scale.md#first-release-growth), convert the eligible
population to URL families before selecting the publication plan. For example, if 1% of
three billion records are indexable Subjects with four views each, there are 120 million
families. Even perfect packing needs 40,000 shards. A full 1,000-Subject source page
currently makes two shards, so 30,000 such pages would overflow the index. At ten billion
records the same mix exceeds the limit even with perfect packing. Include long escaped
URLs, the remaining feeds and the platform step allowance. A larger deployment needs an
admitted inventory that fits or a new discovery contract covering every index.

The publisher reads one completed list at a time (up to 6.4 MB per registered feed).
It rereads the staged XML at commit, up to 40,000,000 bytes. An ambiguous write may also
read the live index once per attempt. Each verification step holds an ETag, byte offset
and count. It reads at most 24,577 bytes and checks up to 100 files. Stop if a complete
entry cannot fit. Charge the private index bytes and one temporary mark per visited key
for each run kept during cleanup.

The export detects a stalled feed by item order, not by cursor tokens.

A page's `lastmod` is its separate public publication metadata for the last meaningful change to what the page
shows. A page whose feed does not know its last change is listed without `lastmod`, and the export never fills
one in. A file's `lastmod` in the index is when that file last changed. Neither is the export time.

Sitemaps are an inventory as of the last successful export. A page that becomes `noindex`, closed or removed
answers its new status at once and leaves the sitemaps at the next export, within about a day.
Decision: the publication fixture inventories 23 eligible public resources of each sitemap kind plus each kind's
excluded privacy controls from created identities. A Realm uses `/realms/by-address/{address}` when its claimed address
is current, and `/realms/{id}` otherwise. Collection and Realm lastmod stay omitted
until those owners supply meaningful public-change times; the verified profile URL is the account's current handle
after native requestVerification and approval.
This inventory is not an ACL: an old shard or a failed export never authorizes an old profile, private member,
withdrawn fact or media response. Retaining immutable historical shards is a separate artifact policy.

The public `GET /v1/subject-pages` feed accepts an optional opaque `cursor` and integer `limit` from 1 to 1,000
(default 20). The 1,000 maximum is an exception to the ordinary list maximum of 100 for server-to-server sitemap
reads. A page contains `subjectPages` entries with `id`, current public display `labels` (`language` and `value`),
optional `originalLanguage` and `lastModified` (UTC ISO 8601 date-time), plus `next` (an opaque cursor or null).
The delivered native producer also supplies `target` (`subject` with `subjectId`, or `account` with `accountId` and
current `canonicalPath`) and offered `views`. These remain optional in the compatibility wire schema; nonempty Web
projection requires valid owner targets and views. Labels alone never establish a page or view family. Omit
`lastModified` when unknown; never return it as `null` or guess the current time. Web omits XML `lastmod` when the
time is absent. The final cursor is a signed keyset token, never a raw id.

Read at most `limit` candidate subject keys and one key-only lookahead from a single source partition, then apply
the existing bounded batch owner reads to those candidates. Continue after the last examined candidate; the
lookahead is not consumed. Short or empty pages may carry `next` and make valid progress through runs of
nonqualifying candidates. Never scan until `limit` eligible pages are found or cross into another partition to fill
a response; partition coordination stays explicit.

The feed has no session personalization. Return only readable, visible, nonmerged subjects in the Global Context
with a currently shown public fact beyond the title; closed, removed, hidden and title-only subjects are excluded.
Title-only pages are `noindex`.
Every returned subject must be readable now. Final current anonymous disclosure overrides candidate and publication
metadata, including when all non-title evidence has become fenced while candidate metadata is stale. A candidate
whose listability is uncertain may be temporarily omitted. Select only the current public display-label set with
its actual language tags. Stored label languages do not set the configured site-locale URL list; the web uses its
consistent locale fallback and alternate rules. Never fabricate labels.

`lastModified` is separate public publication metadata for a meaningful change to what the anonymous page shows,
not an editorial revision, latest surviving fact timestamp, private or security activity, processing or rebuild
time, or compaction time. A shown selected-fact change or removal, restoration, public label change, or source-fence
or related-label change advances it when the rendered page changes; an unshown proposal does not. For example,
removing a shown fact at T20 records that public change even if an older fact remains, while a proposal at T30 that
is not shown does not advance the time. A legacy row with no recoverable original public time omits `lastModified`
until its next proven meaningful public change. Known times may lag while foreign-change relays catch up. Finite
relay convergence and the next completed repair pass correct temporary omissions and times; freshness never uses
processing or rebuild time.

Unknown, hidden, removed and unreadable ids remain indistinguishable 404s. A merged-source API response remains
308, followed by the Web public 301. Use the [sitemap comparisons](../../research/discovery/sitemaps.md)
to assess export constraints. Verify native publication, lifecycle, growth and whole-feed coverage
independently of the default Web canonical URL.

## Status and change

- A merged subject read returns 308 with `redirect.to`; web follows it once and answers 301 to the survivor's URL.
  An unmerged subject returns to 200.
- A subject, thread or agent removed by takedown or erasure answers 404 exactly as an unknown or unreadable id
  does, so a response never reveals that something existed; the removal reaches search engines through the 404 and
  its absence from sitemaps.
- A page closed behind a platform grant answers 403 to readers without the grant and carries `noindex`.
- Changes to indexed pages may be announced through IndexNow; this is optional and never required for
  correctness.

## Performance

Indexed pages stream server-rendered HTML and keep Core Web Vitals in the good range on phones: the cover is the LCP image with
`fetchpriority="high"` and responsive `srcset`, layout is reserved by the cover frame, and personal controls never
shift content when they hydrate.

## Public HTML cache

Immediate current disclosure takes precedence over ordinary public freshness after hide, erasure, revocation,
grant closure and private transitions. TTL is retention, never authorization. Mutable public HTML runs the existing
anonymous public renderer and its authoritative owner reads once on every request, before any stored body or 304
can be reused. There is no delivered owner-native currentness fence covering all rendered dependencies, so there
is no warm-cache path that skips those reads. A cached public status, title, copied proof or request header cannot
supply current authority.

Only genuinely anonymous, publicly disclosed HTML from an opted-in public route can receive
`Cache-Control: public, max-age=0, s-maxage=0, must-revalidate` and the public weak ETag. Independent HTTP caches
must revalidate every reuse and cannot serve stale payload on an origin failure. Route opt-in and an HTML 200 or
404 are necessary mechanics, not permission to override the current native result. Native `private`, `no-store`
or revalidation directives, `Set-Cookie`, `Vary: *` and router failures exclude promotion. A private or unknown
Collection's concealed 404 remains private/no-store. Current subject/profile failures also remain private/no-store.
A previously stored positive or negative response never overrides a current withdrawal or restoration.

Cookie or Authorization requests bypass shared lookup, storage and public conditional responses and receive
private/no-store headers. Public SSR still uses anonymous data; credentials do not permit personal data in its
HTML, query dehydration, head or ETag. Session, cookie, credential and CSRF reads are forbidden during public
rendering, including when a route catches the read error. Personal data stays in browser queries after hydration
or in private routes and server functions.
Locale middleware may emit `Vary: Cookie, Accept-Language` even for a locale URL. The anonymous cache key has no
credentials and is reused only for requests with neither Cookie nor Authorization; those Vary fields do not
alone make that anonymous representation personal.

Preparing, unavailable, error and closed fallbacks retain their native status, private/no-store and noindex;
they must not become cacheable successful HTML. A router error or pending fallback that would otherwise be 200
gets a failure status; platform closure is 403. Source owners supply truthful native preparation/unavailability
outcomes. These current results are classified before shared lookup or validator calculation. An uncaught current
read/render error propagates rather than falling back to a stored page. Cache API outages use the current render.

ETags cover the URL, build, current dehydrated data, response status and complete nonce-normalized rendered HTML.
This prevents unchanged titles or omitted loader fields from validating an earlier document or dependency. A
matching public 200 can answer 304 only after current rendering; a current 404 retains its status even with
`If-None-Match: *`. A 304 carries current cache/variant headers and no body or CSP nonce. Stored bodies are reused
only when status and the complete current representation's ETag match, and always with current response headers.
Stored HTML has a nonce placeholder; every served body gets a fresh nonce in CSP, marked attributes and the nonce
meta element.

The Workers Cache API may retain those bodies internally for 60 seconds. Its positive retention header is never
sent to HTTP clients. That retention neither establishes current disclosure nor eliminates a request's normal
render. The mechanism adds no owner reads, per-row probes, duplicate render or identity verifier; existing
composition limits of 16 reads/128 cost and subject-read bounds remain unchanged. Normalizing and hashing HTML
requires work and buffering proportional to that rendered page's bytes.

A future optimization that skips current rendering requires a real source-owner currentness provider bound to
**all** rendered dependencies, including nested documents, metadata and disclosure reductions. It must use a small
server-owned typed adapter with a safe fresh-render default; request-supplied authority, fabricated epochs and
guessed backend exports are not bindings. No such provider is currently installed. Content, Subject, Accounts
and Collection owners retain disclosure/currentness and publication authority. Web introduces no metadata or
custody engine, publication table, purge service or native erasure acknowledgement.

Mutable aliases continue to resolve afresh with private/no-store. Digest-addressed immutable assets and retained
immutable sitemap shards keep their existing separate cache policies; sitemap discovery/export cannot authorize
live HTML disclosure. This policy does not purge public responses already held by clients under an older policy.

## Producer and consumer boundaries

| Join                                      | Owner and remaining boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subject publication and eligible families | [Subject pages](../catalogue/subject-pages.md) and the [semantic publication design](../../../services/kernel/src/semantic/subject-pages-design.md) own positive public evidence, meaningful-change clocks and bounded repair. The canonical reader and family workers own view/profile families, sparse-language agreement and verified agent destinations. Registration or a proposed record is not native delivery.                                                                                                                                                                    |
| Collection source and export              | [Collection source](../library/collection-source.md), [dynamic Collections](../library/dynamic-collections.md) and [Collection presentation](../library/collection-presentation.md) own completed source generations, complete current dependency authorization and canonical export readiness. SSR consumes only delivered contracts; a public header or preview does not prove source completeness.                                                                                                                                                                                                   |
| Community families                        | Community owns each Realm's `canonicalDestination` with `kind: 'realm'`, the stable `realmId` and the current nullable `address`. One community feed enumerates Realm identities. Consumers retain native source ids, cursors and pages. Current head/newest-board clocks do not cover all shown changes; omit sitemap times until meaningful public-change coverage is supplied.                                                                                                                               |
| Metadata projections                      | Subject/profile metadata workers own typed creator, identity, image and edition joins through actual public projections. The current public Subject page adapter and generated placeholder route are source-delivered; optional Subject head integration and native/cost/visual proof remain. Other missing projections retain the static fallback. No native fields or permissions are invented to fill a missing producer. Question-management reads parse generated Client DTOs at a local web contract; Kernel SQL and command modules stay off the browser graph. |
| Withdrawal and restoration                | Web requires a current public render before mutable HTML/304 reuse; a source-owner fence that could safely skip it remains an outstanding binding. Mutable aliases resolve afresh. The daily offline exporter is discovery infrastructure, never live authorization.                                                                                                                                                                                                                                                                                                   |

Reuse the current keyset exporter, immutable shards and atomic index publication. A native feed that is preparing
or unavailable fails the export and preserves the previous inventory; it never becomes a successful empty feed.
The default Subject adapter binds delivered native targets/views to the canonical reader's label fallback and
locale/view path helpers, preserving raw ids, source order and native cursors even across empty continuation pages.
Community destination/standalone adapters are also bound. Missing or invalid required Subject targets/views refuse
replacement; ready empty pages and explicit empty view sets retain progress without inventing families.
Account overview and admitted posts/reviews/collections use the native current
Account path. Native reciprocal verification and the exact current handle claim establish that overview root;
the DTO declares no agents-feed ownership exclusion. The original native Account batch supplies current admitted
views; Semantic intersects them with offered templates, rereads Account identity/path/views and finishes its
original metadata guards afterward. Web validates those four wire names and consumes the intersection through
the same canonical helpers, without evaluating admission flags or hydrating identities or metadata per row.
Original meaningful times are reused when valid and otherwise omitted. This binding does not certify native,
whole-feed, privacy, cost, visual or promoted-main acceptance.
These boundaries adopt the research's owner-defined public set and separate export stage, consistent with its
[Open Library](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/scripts/sitemaps/sitemap.py),
[Discourse](https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/models/sitemap.rb)
and [Wagtail](https://github.com/wagtail/wagtail/blob/adafbaf7570d028543aae02cd916aae8410603a7/wagtail/contrib/sitemaps/sitemap_generator.py)
references. Their export and publication clocks do not replace REZICS's native disclosure requirements.
