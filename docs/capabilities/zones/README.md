# Zones

A Zone is a site with its own name, localized paths and authored pages. A book club can
publish a reading order, point to a Realm for discussion and link to a Collection of editions.
The Realm controls membership and moderation. The Collection keeps its own visibility.
Neither the site nor a link grants rights in another resource.

[Reader and owner guide](../../products/knowledge/zones.md) · [Public scope](../../products/scope.md#zone-and-realm-directories)
· [Kernel integration](../../../services/kernel/src/zones/README.md)

| I need to                                              | Start here                                              |
| ------------------------------------------------------ | ------------------------------------------------------- |
| Set up a site, name pages, reconcile edits or publish  | [Configuration and publication](configuration.md) |
| Reuse a store, series or encyclopedia layout           | [Configured examples](examples.md)                |
| Find an existing site or set a default directory       | [Public directory](#public-directory)                   |
| Resolve a page, choose a list or return from a Subject | [Pages and sources](reading.md)                   |
| Show a count with an auditable destination             | [Hero statistics](reading.md#hero-statistics)     |
| Understand a hidden page or erase a Zone               | [Deletion, moderation and cleanup](lifecycle.md)  |

A Zone may start with a reading guide, a list or an [analysis](../catalogue/entity-analysis.md).
An analysis can also live on a separate authored page under the same Zone ID. Use ordinary
navigation. Choosing a home document never activates a source or reserves a special route.

## Public exposure boundary

The [first public release](../../products/scope.md#public-systems) covers configured pages with no planned
data reads, including empty documents. A page can open on its own even when another page in
that Zone depends on an unavailable catalogue. Choose **Simple page** to start with text.

1. Resolve the exact page under current `zone:read` authority. Conceal missing, private
   unreadable, deleted and wholly withheld resources with the same `404 not_found`.
2. For a direct Subject, a configured source read or either source listing, check
   `zone_sources` with the current Actor, client action, original deadline and clock.
   Without a covering platform grant return `403 platform_closed`. Ownership gives no exemption.
3. Check actual source permissions and current membership independently. Retain eligible
   progress as `202 {next}` for readers that support preparation. Missing required evidence
   produces a retryable `503 semantic_not_ready` with `Retry-After: 1`. Never replace an
   unavailable scoped list with Global results.

The [native routes](../../../services/kernel/src/zones/http.ts) compose both static and gated reads.
[Ordered preparation](../../../services/kernel/src/zones/README.md#owner-dependencies-and-verification-boundary)
and [cleanup](lifecycle.md#bounded-cleanup-and-completion) have implementations with
remaining evidence and integration requirements. A grant, a schema or a Storybook example
alone cannot establish their release readiness.

## Routes and native declarations

Web adds its locale prefix. `/zones/{id}` opens Home, `/zones/{id}/{relativeRoute}` addresses
a configured page and `/zones/{id}/subjects/{subjectId}/{view?}` opens the scoped Subject.
Omitting the view means `overview`. Global Subject addresses stay canonical. Web keeps
the local visit and return. See [page paths](reading.md#page-paths) and
[composition](zone-sections.md) for what the reader can open.

Use the [request and response definitions](../../../services/kernel/src/zones/contract.ts) and
[cursor schemas](../../../services/kernel/src/zones/page-continuation.ts) for the exact fields.
Short paths in the table are relative to `/v1/zones`. Moderation and cleanup have
[additional commands](lifecycle.md).

| Operation                               | Required authority and result                                                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/zones`                        | Authenticated `zone:create` on Global Context. Returns 201, the owned Zone and Location.                                                          |
| `POST /{id}:duplicate`                  | Same creation authority plus current ownership and read access to the source. Creates a private layout copy.                                      |
| `GET /v1/zones`                         | Authenticated owner's Active or Trash window. `deleted=false` is the default.                                                                     |
| `GET /directory`                        | Anonymous public eligibility, even for signed-in readers.                                                                                         |
| `GET /{id}`                             | `zone:read`. Returns the public shell, including to the owner.                                                                                    |
| `GET /{id}/configuration`               | Current `zone:configure` or owner role plus `zone:read`. Withholding and deletion narrow this further.                                            |
| `PUT /{id}/configuration`               | `zone:configure`. Replaces configuration and mounts immediately.                                                                                  |
| `POST /{id}:publish`                    | `zone:publish`. Changes visibility only.                                                                                                          |
| `POST /{id}:readPage`                   | `zone:read`, then applicable gates and source checks. Returns the [page or preparation](reading.md#shared-page-response-and-no-leak-reads). |
| `GET /{id}/subjects`                    | Current canonical [Subject union](zone-membership.md). Can return preparation.                                                                    |
| `GET /{id}/collections`                 | Currently readable mounted [Collection summaries](reading.md#mounted-collection-summary-list-cost).                                         |
| `DELETE /{id}` and `POST /{id}:restore` | `zone:delete` or current owner role plus `zone:restore` before the deadline.                                                                      |

Keep all successful reads private and uncached. An ETag supplies a revision for a write.
It cannot bypass current authority. Never downgrade failed credentials to anonymous.
A known unauthorized configuration or mutation returns 403. For concealed page visits, a
signed-out reader can sign in and return to the same address without learning the hidden identity.

## Public directory

[Web site entries](../../../apps/web/src/zones/site-entry.ts) bind an application shortcut to an
existing public Zone. A [dedicated address](../../products/entries.md#roll-out-addresses-separately)
can also lead directly to an admitted public Home. The Zone keeps its own UUID, name, avatar,
navigation and access checks. A starter, translated title or Subject type cannot claim a site address.

| Shortcut | Optional Web setting | When the setting is absent | On an admitted Zone Home |
| --- | --- | --- | --- |
| `/zones` | `ZONES_DIRECTORY_ZONE_ID` | Zone directory | Public Zone directory |
| `/realms/directory` | `REALMS_DIRECTORY_ZONE_ID` | Realm directory | Public Realm directory |
| `/discover` | `CATALOGUE_ZONE_ID` | Browse by type | Browse by type |
| `/books` | `BOOKS_ZONE_ID` | [Books discovery and catalogue](../catalogue/book-discovery.md#visiting-the-books-zone) | The site's authored Home |
| `/assets` | `ASSETS_ZONE_ID` | Search creative assets, asset versions, packages and releases | The site's [authored Home](../../products/guides/creative-assets.md) |

Leave a setting absent to use the built-in destination. An empty value is invalid. Each configured
shortcut requires a distinct current public Zone UUID. A malformed value, a conflict between
shortcuts, missing Home, failed read or withdrawn identity leaves the affected shortcuts unavailable.
Retry checks the same address. Never serve a Global listing in place of a failed binding. An
[explicit ISBN lookup](../catalogue/book-discovery.md#entry-points-and-current-data) remains available separately.

To feature a games guide and a reading room, publish each site independently and add both UUIDs
to `GUEST_SIDEBAR_ZONE_IDS` in the intended order. Neither needs a new Web route. Each opens its own
`/zones/{id}`. Use [Paths](../accounts/paths.md#how-names-resolve) for a name such as `z/reading-room`.
The [guest sidebar](../../../apps/web/src/shell/README.md#global-sidebar) starts with the Zone directory,
Realm directory and Books. An admitted `ASSETS_ZONE_ID` adds its own public Home next.
Extra configured homes follow, up to twelve places in total.
A failed, conflicting or unnamed public target supplies no row. Signed-in readers see their
[followed Zones](../community/feeds.md#sidebar-source-groups) instead. **All Zones** opens their full list
in My Library. A shortcut never adds a follow or [saves a list as a feed](../community/feeds.md#save-a-zone-list).

Absent, malformed and conflicting settings need no metadata reads. Each valid binding needs one
[anonymous metadata read](../../../apps/web/src/zones/public-zone-read.ts) with a three-second deadline.
Require the exact public identity and Home in navigation. The sidebar
reads at most twelve distinct identities in parallel from at most 4096 characters of extra IDs.
It never walks a directory or refills hidden rows. Opening a shortcut replaces the history entry
with the localized UUID address. The [native page read](../../../apps/web/src/zones/zone-read.ts)
checks the current viewer and sources again. Only the same public UUID, empty requested route,
empty route template key and disclosed Home can receive the configured presentation. Subpages
and Subjects keep their ordinary readers. A public link never grants source access.

The default public directories have separate Zones and Realms homes at `/zones` and `/realms/directory`. Each shows the
first few entries from its own public window in the [featured carousel](../../../apps/web/src/discovery/featured-carousel.tsx).
The remaining cards follow in disclosure order. One entry needs no slide controls. An empty window
uses the native empty or continuation state. The homes keep their existing public visibility checks,
including for signed-in readers. The carousel neither reorders the results nor implies a ranking.

On these directory pages, **All Zones** and **All Realms** open the full public catalogue at `?view=all`. A Zone language
or cursor and a Realm ranking also open the catalogue. Discover returns to the unfiltered home.
Direct visits retain these choices when redirected to the configured Zone identity. Only native listing
criteria reach each API. [Realm browsing](../../../apps/web/src/community/realm-discovery/README.md#public-directory)

`GET /v1/zones/directory?limit=&cursor=&primaryLanguage=` supplies the public `/zones` Web index. It applies the
anonymous `zone:read` decision, requires current public visibility and a readable name, and lists
Zones whose current home document can be opened without a source read. Deleted, unlisted, private
and withheld homes are excluded. The closed response is
`{ zones: [{ id, labels, primaryLanguage, introductions?, sections }], next }`.
The directory uses the shell’s disclosed labels and reports a withheld language as `null`. Web uses
the existing Zone name selection and links directly to the native Zone home.

The optional `primaryLanguage` filter accepts an exact supported UI locale. It matches the current
disclosed primary language stored in the published configuration. A translated name, a name
fallback or a withheld language does not produce a match. The Web directory offers all languages
and individual primary languages. Choosing a language or clearing the filter starts at the first page.
The filter sits beside the results on both directory routes. The [GET field](../../../apps/web/src/search/get-choice-field.tsx)
offers the same languages before and after hydration. Without scripts, Apply submits the localized directory
address. A selection made while scripts load is applied when the field attaches. Later selections apply
immediately. Neither path reuses the previous listing cursor. A configured home can retain its independent
composition cursor. An empty language result offers all Zones. A sparse window keeps its continuation.

Owners can save optional `configuration.introductions` in the native create and configure commands.
In Web, open My Zones, select the Zone title, and use Directory introduction and its translation fields.
Saving uses the usual configuration revision. Clearing a field removes that translation.
It is a sparse map of UI locale keys to nonblank plain text, capped at 280 Unicode code points per
locale. The directory projects only disclosed values. A takedown of the map or one translation
removes the covered text.

The directory can include up to three section links in home-document order. Each comes from a
top-level `Section` with a readable title and an explicit `moreRoute`. Its destination must appear in
the public navigation and open without source reads. Only the route and the disclosed localized
title are returned. A section link adds no source access. If a [withheld structural
value](reading.md#static-configured-page-runtime-and-cost) conceals Home, skip that Zone.
If it conceals a section destination, skip that link. Both cases keep the current window
and its continuation usable. Other read failures still propagate.

The directory seeks a partial public index in ascending Zone ID order, with the primary language as
the leading key when requested. A page examines at most the
requested limit of candidates (default 12, maximum 24) plus one lookahead. It may return an empty
batch with a continuation. The sealed cursor binds the operation, limit, optional primary language
and ordering version. Delivery rechecks the current disclosed primary language on each matched candidate.
It advances past the last examined ID, including a candidate that no longer qualifies. Replays over
unchanged data are stable. Continuations read current authority, so a withdrawal applies immediately
and a newly discoverable ID behind the cursor appears on a new walk. Malformed or rebound tokens
return `400 invalid_cursor`. Incompatible ordering versions return `409 stale_cursor`.

Web groups each name with its disclosed primary language, introduction and section links. A stale or
invalid listing cursor offers the first page in the same language and directory, without stale entries.
On a configured directory, changing the language or paging the directory keeps the current composition cursor
separate from the listing cursor. An already restarted composition drops its obsolete cursor.

The site name opens Home. A section opens its own page. **Discover** starts again at the unfiltered
home. Use browser Back to recover the same language and window in a direct or configured directory.
For same-tab visits, Web keeps the history entry, Zone ID, section address when present and vertical
position in memory. On Back it reads the current window again. Restore focus to the section if that
address still appears on the same card, otherwise to its Home link. If the Zone is gone, focus the
directory heading. Never choose by translated title or row number. A reader who moves focus during
the read keeps it. [Why the section matters](../../research/product-visits/zonevisit.md)

Directory reads are read-only and non-cacheable. The seek is logarithmic in indexed Zones, with
bounded current head, owner Access and home-plan work per candidate. The directory never executes
the planned reads or grants access to a Zone or its sources.

Use the [native directory seek](../../../services/kernel/src/zones/directory.ts) for these windows.
Owner listings use a different account-bound cursor. Member lists require useful pages under
[filtered list rules](../search/filtered-lists.md). Never transfer exhaustion or a continuation between them.
