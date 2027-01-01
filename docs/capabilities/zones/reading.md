# Read a Zone and return to the right list

[Zone routes](README.md#routes-and-native-declarations) · [Membership](zone-membership.md)
· [Sections](zone-sections.md) · [Native composition](../../../services/kernel/src/zones/README.md)

## Page paths

A Zone owns its page paths in the saved configuration. Each page has a lowercase UUID v4 local to
that Zone. Use the pair of Zone ID and page ID to refer to the same page through a rename. New pages
get new IDs, including when a removed page's path is reused. External namespaces may name this pair.
Resolving it requires a currently readable Zone and a disclosed page, and yields the current primary route.
The ordinary page read still checks all applicable sources.

Primary routes and aliases are unique across the Zone. Match the whole decoded path once. For example,
`guide/start` can exist without `guide`. Assigning or removing `guide` has no effect on that page. Each
path has at most 255 characters, with lowercase ASCII letters, digits and single internal hyphens in
each slash-separated segment. Leading or trailing slashes, empty segments, dots, queries, fragments,
encoded slashes, backslashes and URLs are invalid. The empty primary route is required for home. Up to
16 other nonempty paths can open any one page, including home. The first segment `subjects` is reserved
for subject views. Unknown paths return 404. Withholding a page conceals every path to it. Withholding
an individual alias conceals just that path.

Use only disclosed primary paths in navigation. An alias opens the current primary and the
response reports the spelling requested. Link Home only if it is disclosed. Group nested pages
under the shallowest visible configured parent without inventing missing ancestors. Keep the
same destinations in the script-free menu. An empty document has its own empty state.
Discard the old document and navigation on a missing, denied or unavailable read.

### Reading a site

A club can share its directions page directly. A guest sees the same localized site name, artwork
and scoped search there as on Home. A leading level-one heading names the current subpage in the
browser, current menu entry and share menu. A single level-one heading in the opening static hero
can also supply this title. Ambiguous headings, conditional slots and interactive panels leave the
path as the fallback. The name and heading come from this read. Navigation contains paths only.
Use those paths to label other pages, keeping parent segments when a link stands on its own. Never
fetch sibling documents to build a menu. The [sidebar setting](configuration.md#give-a-catalogue-its-own-sidebar)
puts that same tree in the workspace sidebar and the phone drawer. Leaving the site restores
the platform sidebar. The REZICS mark stays available.

Keep a prose guide, its section index and its page links in one reading column. On a brief Home
introduction the masthead can carry the visible heading when its name and language match the authored
heading exactly. The same rule applies to a brief introduction before a Book catalogue. Keep the heading
in the document. With just one other page, place the link after
the introduction. On longer sites, the [page links](../../../apps/web/src/zones/zone-page-navigation.tsx)
follow the disclosed page order, even across menu groups. A named Home link requires a disclosed
Home. In a sidebar catalogue, the list owns pagination. Use the sidebar to change pages.
List cursors, filters and reading positions stay with their own page.

The public **Copy link** action uses the localized primary address, even when the reader opened a
retained alias. It belongs to the disclosed page and remains available if Home is withheld. A blocked
clipboard leaves a selectable link. Private and unlisted pages keep their audience in **More actions**
when the site toolbar is available. For a shared path to survive a rename, keep the old path as an
alias. For identity across path changes see [named paths](../accounts/paths.md).

A restored browser document must reread before showing the site again. If the current read is
missing, offer the full Zone directory and the usual access recovery without showing the old
site name or trying a guessed Home. For a temporary interruption, Retry reads the same page.
**All Zones** opens the public catalogue from the start. Neither action needs the old site title.

### Find a passage in a guide

From a public or unlisted prose page with another disclosed page, open **Find in guide**.
Browse in primary path order or enter up to 120 characters. Match a literal phrase
within a displayed block, a page title or a primary path, ignoring case and repeated
whitespace. With a phrase, the count covers non-overlapping occurrences.
Each result groups them under one destination. Check the full path when titles
repeat. Expand a result and use the arrows to step between mentions in that
result. They wrap at either end. Choose a matching paragraph to jump to its
first mention. Paragraph numbers count nonempty text blocks from the start
of the passage. **Read full passage** includes the surrounding paragraphs.
[Six mentions under one heading](../../research/product-visits/guidehits.md)

Open the destination in another tab or copy its localized primary address.
A Section or level-two heading carries its node as `focus`. Other text belongs
to the preceding section or the page. Keep the query, original position and
other reader state out of that address. Closing the tab leaves the chosen
occurrence in place. Closing search discards the phrase and guide text and
returns to the initiating control. [Comparison and counterexample](../../research/product-visits/guidebook.md)

The first missed answer can be on page two. The ordinary page and its menu still cost
one page read. Opening the [finder](../../../apps/web/src/zones/guide-search.ts) starts one
anonymous read per disclosed primary route, including the current page, at most 16 in
sequence. Use the existing [page costs](#static-configured-page-runtime-and-cost) for
each. Navigation cannot predict a source-dependent page, so allow its ordinary initial
read cost too. Follow no continuations. Search only documents made of Heading, Text
and childless Section blocks with no data reads. List results, private pages, aliases
and unpublished changes never supply search text. A prior owner check grants no access.

At most 16 × 65,536 bytes of authored documents and 16 × 256 nodes supply one local
pass. Keep the displayed translations only. A change of phrase scans that bounded
text without sending it or the phrase to a search service. Reveal eight matching
passages at a time. Keep one starting position per matching block. Selecting
a mention scans only its block and marks the complete graphemes in the excerpt.
Changing mentions, copying and reading the full passage cost no additional
page reads. A skipped or unavailable page leaves its path and a retry.
Stopping discards the pass. A different revision, audience or navigation invalidates
the results. Open the actual link under current authority. An owner can select a
repeated title in [guest review](configuration.md#check-a-whole-guide), revise the
title or path and save before checking again.

On a direct visit, a saved grid link can carry a Section or level-two heading
fragment even on a retained alias. Match its exact ID against the admitted
[reader index](../../../apps/web/src/zones/reading-sections.tsx) and focus the
mounted heading. An explicit focus locator or a remembered position on Back
takes precedence. The fragment never changes which page the server reads.

## Return within a mixed page

A guide can contain prose, a list of novels, a list of games and a closing section. Give the
reader one **On this page** index in document order. Keep the ordinary heading anchors. Include
the mounted list and editorial headings once, including one destination for an active tab group.
A folded preview shares its displayed heading. Skip hidden slots and unavailable list results.

The shared Zone reader owns `ListTabs`. Show the active list and one group title in the index.
Use the selected list as the origin of each row, even on Home. If a person switches from a
list of novels to a list of games, the inactive novels supply no reads, classification controls
or personal reading actions. [Book discovery](../catalogue/book-discovery.md) can contribute the rendering
of an active Work, edition or feed within that same group.

A list selection changes the named list and its dependent blocks. It leaves the guide and other
headings in place. A fresh selection starts the shared page window again. On a page with several
lists, keep the issuing node in the next link and the Subject return even when two lists share a
read. The same-Zone return retains the disclosed route, locale, selection, actual cursor and a
focus locator. The reader checks the route and reopens the page under current authority.

On a [visual novel release list](zone-membership.md#games-and-linked-releases), the next window
can contain a match even if every release in the current window belongs to another kind of Game.
When every active list is empty and the unfinished slots agree on one successor, follow up to
three more addresses through the visible route. Replace empty history entries. Preserve the
selection and use the admitted address for Subject return. Keep a populated sibling, unresolved
read, exact row return or restarted window in place. Keep **Next** for further valid windows
and for readers without scripting. A repeated cursor stops the chain.

On Back, prefer the link or heading the reader just left over an older focus in the address.
Resolve a row only in its own mounted section. Repeated editorial items also require the
[exact occurrence](../catalogue/book-discovery-queries.md#a-bounded-native-page). A missing item
in a completed window falls back to its section or the page. A failed read keeps its retry.
A focus locator alone never selects a layout, starts a read or grants a link. Leave keyboard
focus in place if the reader has already moved it.

## Shared page response and no-leak reads

Send `POST /v1/zones/{id}:readPage` with either `{"target":{"route":"guide/start"}}`
or a `target` containing `subject` and optional `view`. Home uses an empty route.
Optional `languages` supplies an ordered reader preference of one to eight unique tags.
[List tab and Work filter](../../../packages/composition/reads.md#list-tabs-and-work-filters) `selection`
requires a route and excludes `geoClusters`. Check the
[closed schema](../../../services/kernel/src/zones/contract.ts). Invalid targets, extra keys
and reserved configured routes fail with 400. An undefined valid Subject view returns 404.

A complete page returns the ordinary `profile`, `template`, `document` and `reads`, optional
`subject` and `views`, and a public `zone` shell. Configured pages select the primary route
template. Subject pages use the active type, base or generic profile after native membership
and disclosure. Retain the Zone URL and actual Zone facts even when the canonical destination
is Global. Each component retains its own response and permissions. Forward only the actual
caller's authorization and merge the returned session observations. Recheck authority at
disclosure. Session and media requests use the [current viewer](../../../apps/web/src/zones/transport.ts).

The shell contains only identity, revision, disclosed names and primary language, visibility,
appearance, optional header, sidebar and image settings, and ordered navigation. It cannot reveal an
owner, mount, saved scope, private count, source descriptor, original configuration or history.
Catalogue slots named `collections` or `sources` retain their independently admitted facts.
Metadata shows this same shell to an owner. The authorized
[configuration read](configuration.md#configuration-publication-and-access) supplies documents
and exact mount IDs.

### Appearance and media

Use the shared REZICS theme. Overlay the selected document's safe root appearance on Home
per key. Omitted tokens keep the shared defaults. The same rule applies to Subject templates.
Metadata uses Home. Density, radius, surface, cover and heading scale are presentation choices.
Subject headers keep their semantic frames. Use the common safe link validator. No custom
domains, stylesheets, arbitrary HTML, scripts, embeds, fonts or executable hooks.

`headerMode` defaults to `replace`. With `auto-hide` the header returns on upward scroll.
The owner selects or clears `avatarMediaId` and `headerArtworkMediaId` independently. Use the
admitted artwork by the title and menu and the avatar for tab and scope identity. A selected
image belongs to its Zone and slot. Each public image describes an available derivative.
[Media](../../../services/kernel/src/content/realm-contract.md#zone-presentation-media) rechecks the
selection and reader authority on download. Disclosed routes can provide
[search presets](../../../apps/web/src/search/header.md#page-presets).

## Static configured-page runtime and Cost

[Static pages](../../../services/kernel/test/zones/static-page-runtime.test.ts) have no planned
data reads. Resolve current `zone:read`, the exact head, selected document, safe shell and
Zone partition observation in one authoritative repeatable-read snapshot. Hide withheld
documents. Blank covered display text and individual translations. Omit covered appearance
tokens, optional panel preferences and section links. Withholding a component type, node ID,
source parameter or other structural value makes that page unavailable before read planning.
Exclude it from navigation and section destinations. Other pages of the Zone remain
independently readable. Release the Zone connection before looking up the active immutable
profile. Recheck current route and document after resolution. Record actual session
progress. A complete static page returns 200.

Budget the exact `(route, zone_id)` head and Access checks, one partition observation,
up to 16 pages for selection and navigation, and the selected document copy within
[configuration limits](configuration.md#select-the-content). The active profile lookup
uses the newest activation and, on cache miss, the exact digest body within 1,048,576 bytes
and 128 templates. Use zero source, Collection or Subject reads and zero list slots. Keep
point work independent of unrelated Zone history and index probes logarithmic under the
original deadline.

## Source-dependent page admission cost

After current Zone admission, perform one `zone_sources` group check under the original
clock and deadline. Use bounded keyed rows and logarithmic gate probes before any source
work. Compare [gate growth](../../../services/kernel/test/access/gates/growth-admission.test.ts)
and [exposure cases](../../../services/kernel/test/zones/public-slice-exposure.test.ts) with
the [real page runtime](../../../services/kernel/src/zones/page-runtime.ts).

Union the pinned saved catalogue predicates and readable mounted Collection sources.
Deduplicate canonical Subjects with current original and terminal disclosure. A Members
block intersects its source with that union. TypeList adds the authored list restrictions.
A direct Subject visit needs native membership in the union. An unrelated link cannot prove it.
A source-free direct Subject request is concealed. Use the caller's actual Search and Library
services. Never use creator credentials, an unrestricted Global list or a cross-home SQL join.

Use [ordered preparation](../../../services/kernel/src/search/scope-source.ts) for admitted name
and public Collection-count orders. Preserve actual tuples and unfinished native positions.
[Shared budgets](../search/filtered-list-cost.md#budgets) limit the entire page to 16 distinct
reads and 128 total slots. Include source checks for up to 16 scopes and 16 mounts. Require
a bounded direct plan, finite preparation or `422 unsupported_query` before enumeration.
Missing native evidence is unavailable. Only actual advancing work can produce preparation.

### Mounted Collection summary list cost

[Mounted Collections](../../../services/kernel/src/zones/mounted-collections.ts) follow configured
order. Omit only native `not_found` results. Return the owner's safe summaries. Read every
mount again and recheck the Zone before publishing even a single row.

- Across both passes, charge two Zone authorization checks, six keyed head observations,
  four owner Account reads and one gate admission. Each pass checks up to 16 mounts.
  These 32 possible Collection reads are serial. Release each checkout before the next.
  Include current Access, projection and any cover or other currentness work in each.
- Read no members, histories, editor predicates or owner index. The `{collections,next}`
  response carries up to 16 summaries, with no total, for a requested limit of 1–100
  (default 20). Charge their actual serialized bytes, envelope and cursor.
- The default cursor carries the last disclosed Collection ID, Zone revision and lifecycle
  revision. Keep it within 4,096 characters. Never encode a hidden mount or ordinal.

## Retained preparation and current query safety

Use the Search cursor profile for the POST page. Each completed page has one shared
continuation across unfinished slots. `202 {next}` represents retained progress. A
`503` Problem with `Retry-After` means the service cannot produce a safe page or make progress.
Neither outcome contains a partial document. Keep responses private and uncached.
The [Web reader](../../../apps/web/src/zones/zone-read.ts) follows at most four preparation
continuations on the server. A future `Retry-After` hands the wait and any unused steps
to the browser. While visible and online, check one response at a time for at most four
more steps plus those handed off. Stop and resume at the same address. A repeated
preparation cursor is an error. An unavailable page remains a deliberate retry after
its delay. If that retry reaches preparation, finish it under a fresh bounded allowance.
A changed target, revision or viewer must retire previous in-flight work.

Keep a TypeList on the same localized Zone route. Its `list` identity selects just that list.
A sibling never inherits the cursor. A change of classification, tab or other selection clears
the affected continuation. Preserve the URL’s opening cursor while following preparation
privately. A scoped Subject link retains the original route, selection and row. The Subject
shell offers return only within the same disclosed Zone and locale.

The [retained window](../../../services/kernel/src/zones/page-work.ts) stores native locators
and the successor. Reopening the cursor rereads those locators under current Zone, source, membership and Subject authority. It preserves
the successor frontier and returns the same continuation or terminal null. The preparation store has 32 keyed
slots per viewer and Zone, with a 1 MiB position limit per slot. A completed replay entry keeps the native
locators, the opening coordinates and the opaque successor in that same budget.

If the retained window no longer matches current source or membership evidence, the replay returns readiness
without a document or continuation. Older, evicted or otherwise unusable valid-shaped POST cursors start a
fresh authorized page under the configured restart policy. When the Kernel rejects an opening cursor,
drop it from subsequent return links. Preserve the configured route, locale, selection and focus.
Keep replacement preparation cursors internal, including across a manual retry. Count a list as restored
only after it returns the same admitted window.

To verify exact return, use one admitted `Members` slot with page size one and three distinct native Subjects.
Read the second page, reopen its delivered locator after visiting a member, compare the exact member ID, and
then use the successor to reach the third page. Repeat with a terminal second page and check current denial
after source or Zone disclosure changes. The configured page issues one shared continuation across its unfinished
slots.

The [Subject listing](zone-membership.md#adopted-subject-get-continuation-and-preparation)
uses the default GET profile, a limit of 1–100 and default 20. It returns complete summaries
or preparation. An expired or incompatible GET position gives `409 stale_cursor`.
A fresh visit rechecks authority. Missing required summaries stay unavailable.

Keep [whole-query privacy and freshness](../search/publication.md#whole-query-disclosure-and-accounts-discovery)
through negative membership, order, publication and continuation. A hidden tag must not
exclude a work through NOT or change a visible count. Check the
[shared matrix](../search/filtered-lists.md#shared-acceptance-matrix) with real sources and
[replay after withdrawal](../../../services/kernel/test/zones/page-window-replay.test.ts).
A gate check alone cannot qualify the page.

## Hero statistics

A configured page has a stable ID, an authored document, a primary relative route and optional aliases.
It may contain several lists. Each disclosed page appears once in navigation under its primary route.
A Subject can appear in many lists, have multiple views and belong to more than one Zone. Neither
the number of navigation links nor the number of URLs measures how much content a Zone offers.
The management interface can count disclosed configured routes. The reader has no universal page total.

Use one optional statistic beside the [Hero actions](../../../apps/web/src/shell/README.md#zone-navigation).
The reader can open the list that accounts for the number. Navigation moves into the header on scroll.
The statistic stays with the Hero. A static guide needs no statistic.

In the Zone editor, set a TypeList's localized `statisticLabel` to the unit the reader will find, such
as Books or Editions. Clearing the label removes the binding. The first labeled list in displayed order
owns it. Inactive tabs and personal slots do not compete. A label supplies neither a number nor a URL.
The same page read must carry an exact, currently authorized `zoneStatistic` on that list's search result.
Use the [native proof](../../../services/kernel/src/zones/README.md) for the selected population. A known empty
population displays zero. Omit missing, partial, stale or withheld observations, including an ordinary
page of results without aggregate evidence. Never start a scan or add counts from other lists.

The Books starter shows six works in title order on Home. The matching Section and TypeList share
one linked heading. The full Works and Editions pages wrap each native window of twelve entries,
with a continuation only when the source supplies it. Opening a title carries the exact page, selection
and row for the return. An ordinary shell focus on main yields to that row. A reader who has already
moved to a different control keeps focus there.

The starter counts distinct works on Home and Works and counts editions on Editions. The Home count
opens the paged Works route when its section, type, stored filter and order match the disclosed destination.
Preserve that list's selected filters and start at the beginning. Without a confirmed matching route, link to
the list's own heading on its first page. The destination checks current access again. The statistic does
not become public Zone metadata or open a gated catalogue.

A [preview](../../../apps/web/src/zones/previews/README.md#navigation) can own a complete local catalogue.
The sample encyclopedia links Entries to the directory's unique articles and timeline events. Its guides,
categories and separate series record stay outside the count.

## Event timelines

On a [configured timeline](configuration.md#add-an-event-timeline), select a calendar interval
or the last episode, chapter or part you completed. The story order can follow the events or
their first disclosure. Only events revealed by your selected point are eligible. Suggestions
come from the visible page. Opening a full Subject, citation or another Zone page can reveal
additional information. Returning from an Event restores the selection, page and focus.

Call `POST /v1/zones/{id}:readPage` with the configured path and optional `selection.events`.
For example, include uncertain dates overlapping the seventeenth century.

```json
{
  "target": { "route": "timeline" },
  "selection": {
    "events": { "range": { "gte": "1601", "lte": "1700" }, "includeApproximate": true, "direction": "asc" }
  }
}
```

For a story, use e.g. `{"through":4,"order":"reveal"}` as the events selection. The default
progress is one and the default order is `chronology`. Both axes accept `text`, `direction`
and `relations`. Each relation requires one of the targets in its `in` list. All relation
conditions apply together, including the owner's. See [Event search](../../../services/kernel/src/search/docs/events.md)
for date precision, roles and classification. A visitor cannot replace the source, Work,
Context or axis, exceed the progress ceiling or combine this selection with another list.

Find the timeline read by its node key, for example `reads.r0.body`. A ready `events-v1`
page includes `events`, `as_of` and `next` (null at the end). A preparing response is
`202 {next}` without partial results. To continue either, URL-encode `next` as the query
parameter `cursor` and repeat the same request as the same reader. Start again when changing
any filter or progress. A missing source or revoked permission cannot fall back to global results.

## Geographic TypeLists

A configured route can set a shared Search geographic window and order on its TypeList. After current Zone
disclosure and `zone_sources` admission, the native reader requires the viewer's `geo:read` scope and an explicit
per-account `gate:geo_read` grant. The read uses the existing principal, deadline and pinned Zone definition release.
An exact conjunction applies the list's declared type and filter, the union of its released saved scopes, and the
geographic window. Search owns ranking, including radius distance order, and settles the complete page before
returning a continuation. The continuation binds the configured route, current revisions, list and viewer.
The Zone reader checks the saved route and Geo grant again before disclosing the page. Responses use private
no-store semantics.

A geographic page has one distinct source-backed list and may include ordinary non-list components. Its scope
contains at least one saved catalogue predicate and its Zone has zero Collection mounts. Create and Configure
validate these source requirements. Withholding all scopes makes the list unavailable. TypeList narrows one
list. The full Zone membership and direct Subject target still follow the Zone's saved source union.

The [Cities configuration](../../../packages/definitions/presentation/city/zone.json) orders cities in a Tokyo-area
viewport by name. The [Music venues configuration](../../../packages/definitions/presentation/music/zone.json) orders
venues in a 12 km radius around central Tokyo by distance. Both use [released scopes](../../../packages/definitions/filters/geo.yaml)
and the common TypeList renderer. A Zone map can resolve the slot's disclosed Subject IDs with the shared Geo batch
reader and use only locations whose selected version matches the version disclosed with the list row. The page carries
the configured window, and the saved-scope identifiers stay in the native Zone reader.

Use the [shared map selection](../search/sources.md#scoped-map-clusters) for clusters.
A cluster request on the saved route carries the strong revision of the displayed page.
The 100-Subject cap applies to the complete disclosed selection before viewport clipping.
Preserve the independent list when the map cannot be admitted.
