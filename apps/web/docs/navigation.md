# Shell, search and Home

Use the [shell guide](../src/shell/README.md), [search guide](../src/search/README.md) and
[feed guide](../src/features/feed/README.md) for UI decisions. Keep server rendering and personal browser
queries on the [routing boundary](../README.md#routing).

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Site shell (navigation column and header)

- The header mounts one responsive HeaderSearch owner, with one actual query input in a token-styled pill. Focus
  expands the same region into a panel; its footer has Filters and submit. Escape/outside dismissal preserves the
  query. On a phone the trigger opens the same structure as a full-screen sheet with contained focus and return.
- Routes register their existing named filters through `search/header-search/filter-region.tsx`; unavailable
  controls leave Filters disabled. Search retains its supported Type/facet/sort URL fields and drops the old cursor
  when the query changes. Pages never add a second query box.
- A removable scope chip needs an existing localized scoped search action before it can submit. Unsupported scope
  labels stay unavailable, including suggestions; empty-input Backspace and the remove button explicitly return
  to global search. The global suggestion operation never receives scoped text. The named `slots.ask` slot is empty.
- [Header Search states](../src/stories/discover/search/header-search/README.md) lists the canonical stories and review matrix for
  phone390/desktop1280, en/zh-Hans and light/dark. The stack-free presenter/request regressions live in
  `tests/header-search-panel.test.ts`.
- **Touches:** A nonce-bearing inline script applies display and navigation preferences before first paint.
  Reserve space for the account menu while the browser checks the session. The
  [global sidebar](../src/shell/README.md#global-sidebar) owns desktop and phone destinations.
- **Bound:** The public shell itself adds 0 server K/D/R/A. Locale choice has eight entries. Signed-in
  navigation can load one private FULL window of up to 12 rows per enabled subscription kind. Additional
  selected shortcuts cost at most 24 distinct point reads, four at a time. Recently updated, My Zones and
  Your Realms each have one independent window when enabled. Recent retains at most twelve references
  in memory for the viewer and locale.
- **Growth check:** `tests/public-render.test.ts` covers pre-paint preferences, the account slot and
  script-free account access. Account changes and read failures cannot revive a previously disclosed
  subscription or shortcut.

## Route loading and recovery

Route replacement stays inside AppShell's existing `main-content` skip target. `RouteState` composes the shared
Empty header, icon, description and content slots with one page heading and localized Home/Search links. Missing
and platform-closed routes stay distinct and never become planned-route announcements. No loader payload, error
message, cause, request URL or diagnostic body becomes page content. Existing root error head handling keeps
noindex, private/no-store, sanitized sharing metadata and native numeric response status.

`PendingPage` reads only a fixed presentation map keyed by explicit route IDs (`page`, `feed`, `detail`,
`form`). Unregistered routes use generic page loading; no pathname guessing or candidate-specific label is used.
Skeletons contain at most eight blocks, have no interactive controls or data reads, adapt at phone/desktop widths
and animate only with `prefers-reduced-motion: no-preference`. Data size never determines their shape.

Honor native Retry-After with one local wake-up for delays up to five minutes; longer delays offer safe
navigation and ask the reader to return later, without a timer or automatic retry.

Recovery reads only sanitized outcome metadata and an explicit native `retryable: false`, never status text.
One explicit retry invalidates the original router loader synchronously, suppresses duplicate clicks before React
renders, and resets the boundary only after success for the same visit and current session owner. Failed retries
announce failure without exposing diagnostics. Leaving the route or replacing the account retires reset intent;
loader/session owners retain authority over current private data. Same-address retries preserve focus; navigation
continues to focus the existing skip target. Controls wrap long strings and retain 44px phone targets.

The [prepared route stories](../src/stories/site-shell/recovery/prepared-route-states.stories.tsx) open in their
loading state. The [route error stories](../src/stories/site-shell/recovery/route-errors.stories.tsx) exercise the
ordinary offer route with simulated responses for missing, closed and retryable errors. The
[route recovery test](../tests/15-route-state-recovery.test.tsx) also covers leaving a pending visit and account replacement.

## Session state

- **Touches:** One browser GET server function reads session state and CSRF with `Cache-Control: private, no-store`;
  a valid configured session cookie causes one D `signedIn` read, with no credential resolution or Auth request
- **Bound:** Once per document load; client navigations reuse `sessionQuery`. The existing sign-in and sign-out
  document redirects create a fresh query client and read the new session state. Server renders remain unknown
- **Growth check:** `tests/public-render.test.ts` counts one session-state read across hydration and three navigations

## Search in the header and on the results page

The header offers suggestions, advanced filters and an explicit preview of up to three matches.
Submit opens `/<locale>/search` with the complete query. Direct links, reload and browser history use
the same page. Back from a result restores the selected row when the fresh window still contains it.
[Search](../src/search/README.md) owns the draft, request bounds, reader admission and return behavior.

A public mixed search makes one anonymous `POST /v1/subjects:search` for a `discovery-v1` window. It asks
for up to 10 hits, a kind window of 8, descriptions and the selected language chain. It needs no per-hit
reads. A stale result or kind cursor permits one restart without either cursor. Top rated sends
`sort: rating` with the same query and filters. A missing score stays absent.

`tests/search.test.ts` covers direct visits and input recovery. `tests/request-cost.test.ts`, `tests/request-languages.test.ts`
and `tests/search-rating-sort.test.ts` cover request bounds, language selection and cursor recovery.
`tests/header-search-composition.test.tsx` and `tests/search-results.test.ts` cover the header, result
destinations and keyboard return.

## Suggestions (shell typeahead)

- **Touches:** One site GET route calls `subjects:suggest` with a constant cap and the reader's language chain, and
  names the suggested types from the cached definitions release; browser waits 200 ms after typing pauses and cancels
  stale requests
- Suggestions use the same locale and related-script list as search and carry the chosen title's language on the row.
- **Bound:** 1 K per request with a constant result cap, plus the definitions reads that the digest and release caches
  absorb, 0 D, 0 R and 0 A; each suggestion carries one cover summary and no media call. The browser sends at most one
  request per pause
- **Growth check:** `tests/request-cost.test.ts`: `suggestions stay within their bound as s grows`

## Home page (`/<locale>`)

`home-queries.ts` and `HomeFeedConsumer` use Content's mounted `GET /v1/feedItems` with
`stream=home|following` and `limit=20`. `home-feed-read.ts` infers the actual generated client response type;
no server runtime enters the browser. The public loader requests only anonymous discovery, never session,
Continue or follows. Personal reads prepare the existing session, verify its current subject and use
`private, no-store`. A viewer/session change remounts the private window before rendering prior rows;
sign-out immediately returns to the public page. Private rows and cursors never enter the shared query cache
or hydration payload. No Home per-row reads or vocabulary enumeration occur. Thread/post rows render only supplied author display
name, handle, avatar and plain-text excerpt. The handle links independently to the localized profile beside
the primary destination; absent identity fields have no identifier fallback. Excerpts are capped by Content
at 160 Unicode code points on a grapheme boundary. No row ratings are shown. Until dev regenerates the client,
`home-feed-read.ts` adds only these optional summary fields to the generated response type.

When Discovery is ready, skip fallback rendering. Otherwise the Worker renders native lists and links
and the browser loads interactions on demand. Language tags, spoilers and votes work without the editor.
Request at most eight admitted kinds per window. Send only their descriptions so locale changes keep
language selection without a definitions release. Home and Library share the primary amount and unit
presentation supplied by FULL Continue. Keep historical labels and their own plural forms together.
A missing unit meaning leaves the amount marked as unknown. Never fill it from current definitions.
Editing still requires current admission.

Signed readers can switch to Following during the initial unfiltered Home load. Cancel Home and ignore
late results. Keep stream controls disabled during filtered or paginated loads. Discard cursors on switches.
Keep producer IDs, deduplication, order and signed frontier in one list. Next replaces the page without
retaining earlier DOM or pages. Keep partial rows. Among ready, preparing, unavailable and unrequested
sources, only a ready source with no rows is empty. Distinguish request, authentication, denial, closed
platform, cursor restart and deadline recovery.

Following explains its last-30-days/newest-2,000-reference window and links to followed sources and Continue.
Owner pages hold full histories. Discovery makes no personalized recommendation or recency claim.
Continue links to the session or owner progress entry and formats only supplied native progress.

- **Touches:** one native feed GET per page after the existing session preparation for personal reads.
- **Bound:** at most 20 rendered items in one page; one supplied source reason per item; zero per-row requests.
  Backend candidate, source admission, ordering and cursor budgets remain Content's authority.
- **Regression:** `tests/home-feed-composition.test.tsx` crosses the default public route query and renderer,
  then the same window/native consumer for mixed order, partial source state, unchanged continuation,
  Following and viewer reset. It supplies selected HTTP responses; it does not establish native acceptance.
- **Stories:** canonical SignedIn/SignedOut plus partial, preparing, unavailable, empty and Following use the
  actual root route and consumer. Their feed envelopes are explicitly illustrative compositions of recorded
  owner summaries, not native feed recordings. Locale/theme and 390/1280 viewports remain globals.
  `PageStory.homeFeedFixture` is the single explicit Home fixture hook; the PageStory provider owner must
  retain this hook when changing its recording setup. No global provider behavior changes.

## Render current member presentation

Search `ResultList` and subject/related `CoverList` use the shared member row/card renderers. Their optional
`listPresentationFor` callback consumes the already available release, using `releasedListPresentation` from
`src/media/type-presentation.ts` as a narrow adapter for effective compiled annotations. This does not claim that
current generated definitions publish `listPresentation`. Older releases use exact current member-Type fallbacks;
no label matching or Collection-kind mutation selects a member's Type. The joint field contract remains owned by
[Collection presentation](../../../docs/capabilities/library/collection-presentation.md).

`CoverList.memberFacts` optionally accepts already supplied current-page facts keyed by member ID, using the
existing Search Fact union. It makes no reads. The member-fact batch producer remains pending. Missing input stays
absent; no year, creator, runtime or episode count is fabricated. Explicit empty key-fact hints clear the fact line.
Existing relation notes remain visible. Search keeps its separately supplied publication-year metadata.

- **Touches:** Only the current page's supplied Types, effective release annotations, covers and facts.
- **Bound:** O(current bounded page), at most four selected properties, three supplied values per property and four
  visible values per member, zero added network or detail reads. Effective release lookup uses the supplied Type
  sequence with no client ancestor expansion. Source/protocol page limits and continuation remain unchanged.
- **Growth check:** `tests/type-presentation.test.ts` renders the actual Search and cover-list callers at catalogue
  sizes 1, 100 and 10,000 through one bounded page request, retaining the 100-member cap and zero enrichment reads.
- **Visual handoff:** `patterns-type-presentation--mixed` reuses the actual callers. The ten
  `components-list-presentation` behavior IDs are documented in UI's README. Every ID needs phone390/desktop1280,
  en/zh-Hans and light/dark review through globals. Story inputs describe the review matrix only.
