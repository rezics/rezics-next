# Search interface

Web owns the draft, the submitted address and what the current reader can see in a visit.
[Search](../../../../docs/capabilities/search/README.md) defines matching and execution. A result page,
a header preview and a saved Feed can describe the same criteria. Only an admitted result
page supplies evidence for [page analysis](results.md#page-analysis).

For [guest Collection search](../../../../docs/capabilities/search/sources.md#search-within-one-collection)
trace [retry and return](scoped-search-session.md#check-a-collection-in-progress) through
[the full POST](../../../../docs/areas/search.capabilities.md#guest-collection-search).

## Route, query recovery and navigation

Trace a search from the submitted URL before changing its results.

1. [General Search](../routes/search.tsx) serves `/{locale}/search` in the browser. It disables
   shared page caching, SSR and indexing. Search and the Books catalogue keep the shell mounted
   through sort, filter and cursor changes. [SearchVisit](search-visit.tsx) checks the address on
   navigation, reload, Back and Forward. Its [reading scope](scoped-search-lifetime.ts) keeps
   the controls mounted for refinements of one query, type and resource. A different type, query,
   language, location, ranking population or private scope starts its own view.
2. [Intake](search-input/intake.ts) caps the address at 131,072 characters and structured filter
   and condition values at 16,384 UTF-8 bytes each. An oversized visit offers a fresh start.
   For invalid input, let the reader repair or remove the exact occurrence before any result read.
   [Text repair](../../../../services/kernel/src/search/text-query-repair.md) keeps the submitted
   text and shows the shared grammar’s diagnosis. Focus belongs to the current failure only.
3. [The query adapter](search-query-options.ts) validates the [server input](search-query-input.ts)
   and selects the [current reader](scoped-search-session.md). [The application](search-application.ts)
   uses one locale-specific Kernel client per execution for the search and its facets. Keep the
   [request and page contract](search-query-contract.ts) independent of React and TanStack Query.
   Secondary reads use the same request projection.
4. [The mounted query](use-search-query.ts) owns cancellation and the loading and unavailable
   states. Each request keeps its exact criteria and cursor. For the same reader and scope,
   [the results region](search-regions/results.tsx) keeps the last successful rows visible and inert
   during a change. The latest submitted address owns the controls. Only its accepted response
   can supply counts, row actions and continuation. Appending a batch keeps the filter editor.
   Restart clears a restored cursor and requests a fresh first batch even when the address
   already points there. Remove affected rows and labels on loss of authority. Never turn a
   refusal into Global results. See [results and return](results.md).

A localized GET uses empty `sort` for Relevance, `rating` for Top rated and `distance` only with a
Geo radius. [Realm population](rating-population.md) changes the ranking basis independently
of resource membership. Changing either basis or order starts at the first window.

## Browse events

Open **Event timeline** from Search or Browse by type. [The route](../routes/search_.events.tsx)
requires Search and advanced Search. It uses the same [reader](events/timeline.tsx) as
[configured Zones](../../../../docs/capabilities/zones/configuration.md#add-an-event-timeline).
Only the standalone view can change its source. The authority and sort contract are in
[Kernel Search](../../../../services/kernel/src/search/docs/events.md).

| Visit | Visible result |
| --- | --- |
| `/en/search/events?year=-300&estimates=1` | Events overlapping 300 BCE, including approximate dates. |
| `/en/search/events?century=17` | Recorded dates overlapping 1601 through 1700. |
| `/en/search/events?from=1993&to=1995-05` | Dates and spans touching any part of that interval. Leave either bound open. |
| `/en/search/events?work=<id>&through=19&order=reveal` | One Work through episode 19 in first-disclosure order. Use a real Subject ID. |

The [address](events/address.ts) uses historical years. There is no displayed year zero.
[Date controls](events/bounds.ts) translate 1 BCE to the Search year `0000` and 300 BCE to
`-0299`. Plain text is literal. Mixed axes, conflicting periods, duplicate choices and invalid IDs
stop the read. Resetting the filters preserves the selected source, progress and order.
Opening a different Work starts at the first unit. Lowering progress clears names and text from
the previous cut. Full Subject pages and external sources may contain spoilers.

Use **Timeline settings** to select a Collection, Work or editorial Context. **Related subjects**
offers predicates from the active release and approved Context terms. Choose a participant and
optionally a role together. In a Zone or story, suggestions come only from the page's visible
relations. A linked name narrows the timeline and the title opens the Subject.

A preparation receipt can advance up to four times in one Web request. Continue a pending
visit from its receipt. Restart an expired cursor with the same criteria. Reopen the exact
result on return only after the current reader has received a fresh page.

## Choose the owner

| Change | Start here |
| --- | --- |
| Accept typing before hydration, register a list or pick a Subject | [Header and page presets](header.md) |
| Edit a condition, inspect a released filter or request a facet | [Filters and criteria](criteria.md) |
| Recover a misspelling or explain a proposed interpretation | [Correct and save a search](reuse.md#correct-and-save-a-search) |
| Repeat, share or follow a search | [Recent, Feed, Library rule and Search link](reuse.md) |
| Compare rows, recover a continuation or return to a result | [Results and windows](results.md) |
| Search released editions | [Release criteria](criteria.md#release-criteria-authoring), [group visit](release-window.md) and [child windows](results.md#release-child-windows) |
| Look up characters and people | [Work and role selection](character-person-selection/selection.md) and [result windows](character-person-window.md) |

## Distinguish failures

[Search recovery](search-recovery.ts) keeps invalid input, session change, refusal, unsupported
conditions, preparation, availability and restart distinct. For 503 `index_not_ready` or
`semantic_not_ready`, say results are not ready yet and the criteria are unchanged. Other
outages give no evidence of preparation. An admitted empty page can still have a continuation.
Preserve any index catch-up warning even with Search options closed. A failed refresh can leave
still-admitted rows with one recovery action. Show empty results only after an admitted read.

Search, typeahead and Trending have a [15-second deadline](search-read-timeout.ts) including
body decoding. Preserve the submitted criteria and locale. Use the [Retry-After parser](../kernel/retry-after.ts)
and [wait hook](../../../../packages/ui/src/hooks/use-retry-wait.tsx) to disable early retries. For Search results, saved Feeds,
suggestions and Trending, a named index or source preparation with a valid retry delay permits up
to 12 visible checks of that exact request. Back off from one to eight seconds and
honor any longer delay. A Collection always requires its own [progress signal](scoped-search-session.md#check-a-collection-in-progress).
Other failures allow deliberate retry after the deadline. Use the supplied region locale for controls and recovery, with English
fallback for unsupported tags. Authored labels keep their own language.

Check the [Search acceptance cases](../../../../docs/areas/search.capabilities.md) before changing
these boundaries. A recorded response can demonstrate presentation. It cannot prove the live
reader, native rollout or complete result population.
