# Main website

The website combines [REZICS products](../../docs/products/model.md) in a [shared shell](src/shell/README.md).
Start with the [product guide](../../docs/products/applications/web.md) for visitor journeys. For a route change,
check [rendering and access](#routing), the [operation's cost](#cost) and its [verification route](#testing).

Run commands from the repository root unless noted. Inside `apps/web`, omit `--cwd apps/web` from Web scripts.

- **Development** — [Local app](#local-public-app) · [Checks](#testing) · [Storybook and recordings](#storybook-and-page-recordings)
- **Website behavior** — [Routing](#routing) · [Security and accounts](#security-and-accounts) · [Cost by workflow](#cost)

## Local public app

Use the Bun version pinned by the root `packageManager`. Install dependencies with `bun install --frozen-lockfile`
on a fresh checkout. If generated client declarations under `packages/client/src/kernel/` are missing or stale,
run `bun run --cwd services/kernel client`.

For just the website, `bun run dev` in `apps/web` starts Vite with automatic localization and route generation.
From the repository root, select the installed runtime for child processes too.

```sh
export PATH="$PWD/node_modules/.bin:$PATH"
bun run --cwd apps/web dev
```

Open [the public shell](http://127.0.0.1:3000/) and follow the locale redirect. Stop the server with Ctrl-C.
Use `--port 3001` for another loopback port. An occupied port fails. `WORKER_INSPECTOR_PORT=<port>` enables the
Worker inspector for DevTools.

Set `REZICS_WEB_SUPERVISED_RESTART=1` with `bun run dev` to replace the process after Vite accepts a full
configuration restart. Ordinary file edits keep the serving process. The launcher allows three replacements per session.

The shell can start without credentials. For sign-in, authorization or checkout, follow the
[local stack guide](../../docs/development/local-stack.md) for generated keys, the test persona and reset.
Run `task dev:infra` then `task dev` for that stack. See [website client registration](docs/auth.md)
for a separately configured Auth and Kernel. Never borrow test keys for another environment.

For a slow start, use [the startup trace](docs/startup.md) to distinguish message generation, dependency
optimization, Vite listening and hydration. Test callers setting `REZICS_TEST_RUNTIME=1` and the `--web` launcher
still require [finite check placement](../../docs/development/web-check-entrypoints.md).

## Testing

`bun run --cwd apps/web typecheck` checks the product and scripts directly. Finite builds, tests and captures
use [Web check placement](../../docs/development/web-check-entrypoints.md). The launcher sends the selected
snapshot to an admitted host. An unavailable host, missing source or failed transport stops that request.
`--private-network` controls network isolation on the host. See [placement prerequisites](docs/checks.md#prepared-remote-web-checks) before submitting a check.

| Task                            | Command                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| Development suite and build     | `bun run --cwd apps/web check`                                                                 |
| One test file, with preparation | `bun run --cwd apps/web check --tests-only tests/space-page-lifetime.test.tsx`                 |
| A focused browser command       | `bun apps/web/scripts/focused.ts --private-network -- bun test tests/session-controls.test.ts` |
| Worker build                    | `bun run --cwd apps/web build`                                                                 |
| Recursive test discovery        | `bun run --cwd apps/web test`                                                                  |
| Page stories                    | `bun run --cwd apps/web test:stories`                                                          |
| Native host files               | `bun apps/web/scripts/check.ts --host 'tests/native/*.host.test.ts'`                           |
| Auth binding                    | `bun apps/web/scripts/check.ts --auth-binding-host`                                            |
| Personal browser outcomes       | `bun apps/web/scripts/check.ts --personal-host`                                                |
| Release qualification           | `bun run --cwd apps/web check:release`                                                         |

Use `bun run --cwd apps/web check --prepare-only` to request a Worker settings template.
Normal checks leave the existing `.dev.vars` alone.

The default check covers top-level `tests/*.test.ts` and the host lane. Select nested or TSX files explicitly.
`--tests-only` needs file paths or matching globs. It skips formatting, compilation and the build. A test-name
filter alone cannot select a file or avoid module initialization.

Use [workspace checks](docs/checks.md) for selection, network scope, retry and cleanup. For the real service
stack, see [native acceptance](tests/native/README.md) and the [personal and account fixtures](docs/native.md).
See [Production Web visits](../../docs/development/performance/web-visits.md) for measured visits. Publish a
qualified Web artifact with the [hosted release tool](../../tools/release/README.md).

## Storybook and page recordings

Run `bun run --cwd apps/web storybook` for the interactive Web catalogue on port 6006. Use
[the review guide](docs/storybook.md) to find the Book, Library, Studio, Anime, Game and Home entries and
[the recording workflow](docs/storybook.md#fixture-and-recording-workflow) to choose recorded data or a fake.
For [screenshots](docs/storybook.md#screenshots), select a narrow set explicitly. The default covers every story,
all eight locales and both themes.

```sh
bun run --cwd apps/web screenshots --story 'patterns-collection-editor--details' --locale en --theme light --width 390
bun run --cwd apps/web record -- offer order-paid
```

The recorder requests a host with Docker access for disposable PostgreSQL and OpenSearch containers.
It starts a Kernel HTTP listener in the recording process. Run `bun run --cwd apps/web record -- home-page`
for all eight Home locales. With no names the recorder rewrites all recordings. Inspect returned files even
after failure. Update both definitions recordings in the same change as a bundled release.

```sh
bun apps/web/scripts/record.ts definitions-active definitions-release
```

### Collection stories

Use the same IDs at `phone390` and `desktop1280` in `en` and `zh-Hans`, with light and dark toolbar themes.
Follow [the collection editing journey](docs/collections.md#collection-browse-and-editor) for interactions.

- **Row** — `patterns-collection-row--public`, `patterns-collection-row--private`, `patterns-collection-row--empty`,
  `patterns-collection-row--menu-open`.
- **Preview** — `patterns-collection-preview--members`, `patterns-collection-preview--empty`,
  `patterns-collection-preview--unavailable`.
- **Editor** — `patterns-collection-editor--details`, `patterns-collection-editor--members`,
  `patterns-collection-editor--selection`, `patterns-collection-editor--reordering`, `patterns-collection-editor--note`,
  `patterns-collection-editor--save-pending`, `patterns-collection-editor--save-error`,
  `patterns-collection-editor--dynamic-rule`, `patterns-collection-editor--owner-edit`.

## Routing

[Search engines and sharing](../../docs/capabilities/search/seo.md) is the authority for URLs, indexing, metadata, structured data, sitemaps and statuses. These mechanics apply to web routes.

**Locale URLs** — Every page path starts with a site locale. A path without one redirects 302 to the reader's locale, selected from the `rezics_locale` cookie, then `Accept-Language`, then `en`, with `Vary: Cookie, Accept-Language` and `Cache-Control: private, no-store`. A trailing slash redirects 301 to the path without it. The `x-default` alternate is the page path without the locale.

**Thread URLs** — A thread's canonical path is `/threads/{id}/{slug}`. `{slug}` is `slug(title)` from `@rezics/definitions/slug`, or `thread` when the title is null. `/threads/{id}` and any other slug redirect 301 to that path and keep `cursor`. Links use `threadHref`.

Renamed handles redirect 302 to the current handle for 30 days; afterwards, like a deleted account's handle, they answer the same 404 as an unknown handle. Mutable resolution uses `private, no-store`; canonical public profile HTML has its own cache classification under [SEO](../../docs/capabilities/search/seo.md#public-html-cache).

**Public and signed-in routes** — Public routes render on the server without reading the session or any cookie. The session, CSRF token and personal state (library status, own vote, reactions, membership and edit controls) load in the browser after hydration through queries. Signed-in routes check the session in `beforeLoad` and redirect to sign-in with a return path; components never check it themselves.

Subject pages and views follow the same boundary: the server ensures locale and view keyed public page, type-frame, relation-label, reaction-count and rating-figure queries. Library slot, reading preferences, own reaction and own rating queries are browser-only and enabled after the session query reports signed in. Keep their control space reserved from the first render, and update or invalidate the corresponding query after a write. Subject server renders use anonymous defaults for spoiler and suitability preferences. Count the public and personal phases separately in the [Subject budgets](docs/subjects.md).

**Data reads** — Each kernel read has one `queryOptions` factory beside its loader code. Loaders call `context.queryClient.ensureQueryData`; components use `useSuspenseQuery` for public reads and `useQuery` for personal reads in the browser only. Public reads keep `staleTime` 60 s, personal reads 0. The router preloads on intent.

`tests/public-cache-routes.test.ts` guards which routes use `staticData.publicCache` and verifies their server HTML is reader-independent.

The home route uses the public `homePageQuery` for anonymous mixed discovery. Its server render reads no session. After hydration and actual session readiness, a signed-in visitor reads one private mixed feed. Continue is an item in that stream, with its original owner session and resume destination.

Realm pages start with an anonymous read and use an admitted session for personal reads. The named route resolves its address and reads the Realm home. The UUID route resolves a current claimed address before redirecting. Protected reads use the Realm’s native authorization.

See [Realm app selection](docs/realm-management.md#realm-app-selection) for bounded Home and About requests.

**Search params** — Every route that reads search params declares a Valibot schema in `validateSearch`, with defaults for missing or invalid values. A loader that depends on them declares `loaderDeps`.

The search route keeps its schema in `search/search-params.ts`; its query key includes the locale and every validated read param, and its results page is `noindex, follow` without JSON-LD.

**Head** — Every route's `head()` builds tags with `pageHead()` from `apps/web/src/shell/head.ts`: title, description, card, robots and JSON-LD. Canonical and `hreflang` alternates are emitted once for the page by the root, from the leaf route's locale paths.

### Path addresses

The account menu, Settings and organization management open [Paths](src/routes/my/paths.tsx) at
`/my/paths`. Resource menus carry a family and ID through owner and namespace selection. A Zone page
also carries its Zone ID. A namespace can be used immediately through
`/p?namespaceId=<id>&path=<local-name>`, even before the owner chooses a public address.

[Path entry](src/routes/$.tsx) handles `/u/name`, `/r/name`, `/z/name/guide/intro` and custom names such as
`/npm/aurora/ui`. Fixed readers, including `/@handle`, take priority. Keep new application roots in
[the link builder](src/paths/address.ts) so a conflicting name is shared as `/p/<full-address>`.
The resolver uses the current reader and private, uncached responses. Resource links redirect to the
owning page. Namespace, Launcher package and plugin addresses have [local listings or identity views](src/paths/landing.tsx).

### Top rated search

- **Touches:** One `POST /v1/subjects:search` with `sort: rating` for each page. An outdated cursor causes one additional first-page search request; the result envelope and facet reads stay the same.
- **Bound:** One search read per page view, two at most after a stale cursor. The public Global score is displayed only when the result contains a score; a missing figure stays blank.
- **Presentation:** Relevance remains the default and is omitted from the URL; Top rated preserves the query and filters. The page follows returned facet order and displays no search total, facet value count or count-relation metadata under either sort.
- **Growth check:** `tests/search-rating-sort.test.ts` covers the rating request and a single stale-cursor restart. See `tests/search-recovery.test.ts` for retry and `tests/search-results.test.ts` for result navigation.

### Collection and Subject responses

**Collections** — `/collections/{id}` renders anonymously with the collection title, its locale description, the first member's cover (or the default card), and a `CollectionPage`/`ItemList` plus site-curator-collection breadcrumbs. Cursor pages are `noindex, follow`. The route validates `cursor` and declares it in `loaderDeps`. Curator state and controls come from a `personalRead` after hydration; a private collection stays 404 to anonymous readers and is retried with the browser session after a signed-in not-found.

**Statuses** — Loaders end with real statuses: `notFound()` for 404, with unknown, unreadable and removed ids answering alike; `redirect({ statusCode: 301 })` for moved pages and outdated slugs; and the closed page for 403. A page never answers 200 with an error inside.

**Subject URLs** — A subject's canonical path is `/{locale}/subjects/{id}/{slug}`, where `slug` comes from the display label in that locale. Views append their view name; an id without a slug and an outdated slug redirect 301 while retaining the view and search params. Use `apps/web/src/subject/subject-href.ts` for every subject link. The id selects the page, and the loader supplies every locale's slug for canonical and alternate tags.

### Caching and errors

**Caching** — [SEO](../../docs/capabilities/search/seo.md#public-html-cache) owns disclosure and withdrawal policy. Eligible anonymous public routes receive `Cache-Control: public, max-age=0, s-maxage=0, must-revalidate` with a weak URL/build/data/status/normalized-HTML `ETag`. Every request first runs the ordinary anonymous renderer and its current owner reads once, including warm entries and conditional GETs. Only a current eligible public 200 can answer 304; stored bodies also require the same current status and complete representation validator, with current headers. Native private/no-store directives and failures survive classification; the Worker never promotes `Set-Cookie`. Cookie/Authorization requests bypass shared reuse and remain private/no-store. Server functions that read a session remain `private, no-store`. Internal 60-second body retention does not grant independent proxies public freshness. No complete owner-native currentness provider is installed, so rendering cannot be skipped. Immutable assets and sitemap shards retain their separate policies.

See [immutable static assets](docs/public-pages.md#static-assets) for generated files and their separate headers.

**Origin** — Absolute URLs use the configured `PUBLIC_ORIGIN`, never the request's `Host` header.

A route module reads Worker bindings only inside server functions; `head()` and components take those values from loader data.

**Pending and errors** — Routes declare `pendingComponent`, `errorComponent` and `notFoundComponent` where they differ from the router defaults.

## Security and accounts

[Configure the website client](docs/auth.md) before using its sign-in, callback and sign-out routes.
See [security headers and rate limits](docs/public-pages.md#security-headers) for response policies,
[media access](docs/media.md) for uploads and downloads,
[Drive](src/drive/README.md) for versioned files, ownership and storage, and [account actions](docs/settings.md) for
rename, organization access and delegated publishing. See [deletion and restoration](docs/discussions.md#deletion)
for withdrawn content. The [engineering reference](../../docs/engineering/README.md)
connects these boundaries to the service owners.

## Cost

Web budgets count outbound operations from the Worker. **K** counts Kernel API requests, **D** counts
`SESSIONS` Durable Object method calls, **R** counts R2 operations and **A** counts Auth HTTP requests.
Omitted categories cost zero. Arrows indicate sequential work and early returns can cost less. Count Kernel
query work at its own service. Keep each operation bounded by the selected page, object or change. Never
scan the full catalogue, session population or a person's history to serve a page.

| Workflow                                              | Where to look                                          |
| ----------------------------------------------------- | ------------------------------------------------------ |
| Requests, headers, caches, gates and sitemaps         | [Public pages](docs/public-pages.md)                   |
| Session creation, refresh, sign-out and CSRF          | [Authentication](docs/auth.md)                         |
| Reservations, credential checks and streaming         | [Media](docs/media.md)                                 |
| Search, navigation, hydration and Home                | [Shell and discovery](docs/navigation.md)              |
| Settings, delegated accounts, privacy and following   | [Settings](docs/settings.md)                           |
| Loans, tracking, progress and published logs          | [Personal Library](docs/library.md)                    |
| Dynamic, saved and public Collections                 | [Collection browsing and editing](docs/collections.md) |
| Subjects, ratings, people, Recipe and related lists   | [Catalogue pages](docs/subjects.md)                    |
| Thread reading, replies, revisions and erasure        | [Discussions](docs/discussions.md)                     |
| Reports, Inbox, decisions and appeals                 | [Moderation](docs/moderation.md)                       |
| Realm discovery, claims and membership                | [Realm access](docs/realm-access.md)                   |
| Realm setup, appearance, rules and publishing         | [Realm management](docs/realm-management.md)           |
| Curation, profiles and Zones                          | [Presentation](docs/presentation.md)                   |
| Edition creation, creator inventory and buyer reading | [Content editions](docs/editions.md)                   |
| Offers, checkout, orders, statements and sales        | [Commerce](docs/commerce.md)                           |
| Reviews, fixture requests and captures                | [Storybook](docs/storybook.md)                         |

### Size and measurement

- **s** counts all entries in a Subject response, including labels, aliases, statements, qualifiers,
  references, related Subjects and anything filtered before display. For discussion pages, use the
  number of threads or posts in the requested page. A Subject can have up to 512 facts. Board and thread
  windows have a ceiling of 100 entries. Individual operations can set smaller limits.
- **M** is the encoded byte length of one media object.
- **t** counts tokens or entries in a session object. Each SQLite object has one `record` and an expiry
  alarm. A login holds state, nonce, PKCE verifier and return path for 10 minutes. A session holds the
  subject, three OAuth tokens, a 128-bit CSRF token and expiries for up to 30 days from sign-in.
  Refresh replaces the tokens in that record.

O(s) and O(t) byte estimates assume fixed-size entries. When text, metadata or tokens have no explicit
byte cap, use their actual encoded sizes. Constant buffers exclude these inputs.

Auth discovery is cached per configuration and execution context. Evict failed discovery. Count cold
discovery and SDK key fetching for signed-token validation separately from endpoint calls. Exercise cold
caches independently of page size. Browser redirects to authorization and logout have their own Auth requests.

Every Kernel read carries up to four `Accept-Language` tags. Kernel chooses embedded labels in that same
request. Development fixtures scan local arrays, so they cannot establish production Kernel complexity.

A cited check covers its named assertions only. Proposed growth checks using fake Kernel and session calls at
`s = 1, 8, 64` in `tests/request-cost.test.ts` describe an experiment. They supply no measurements on their own.
See [historical evidence](docs/evidence.md) for earlier observations and their limits.
