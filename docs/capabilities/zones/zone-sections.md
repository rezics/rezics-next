# Composed sections

[Zones](README.md) own the page, admission and route. [Filtered lists](../search/filtered-lists.md) own indexed
population and continuation. A section is an authored block or a projection of an admitted list;
it is not a Zone type, discovery engine or new search authority.

## Discovery sources

A reader can follow a tag, browse a genre, open a curated list or ask what is popular.
Each needs an identity, a population and a destination. Keep those independent of the
carousel, tabs or grid that presents them. [Books discovery](../catalogue/book-discovery.md) specifies the
first concrete model, its capability inventory and the checks for promotion from a preview.
[First public scope](../../products/scope.md) still determines exposure.

| Reader intent | Source of truth | What changes the result |
| --- | --- | --- |
| Browse a tag or genre | A selected statement to a Concept, under the released property and scheme | A change to the eligible works or their classification |
| Browse by format, language, platform or status | The corresponding typed fact on the correct Subject | A change to an admitted fact or relationship |
| Follow a curated selection | Ordered Collection occurrences or authored links with localized notes | A curator edits the source or a destination loses eligibility |
| Find popular entries or tags | A named, versioned aggregate for an approved population and period | A window closes, eligible activity changes or a contribution is withdrawn |
| See new releases, chapters or reviews | The publishing owner's disclosed occurrences | Publication or withdrawal of an occurrence |

**Topic** has no independent catalogue identity here. The [classification profile](../../../packages/definitions/catalogue/classification.yaml)
represents a tag with `schema:keywords` and a genre with `schema:genre`. Both point to
`skos:Concept`. Keep the property even if two statements point to the same Concept. A Concept
can have several schemes and languages. Select a scheme explicitly when ambiguous. Apply the
[existing Concept predicate](../search/conditions.md#concept-valued-statements), with exact matches by
default and qualifiers on that same statement. A translated label, source weight, alias or
`skos:closeMatch` cannot merge groups. A personal [Library label](../library/labels.md), a
[linked Subject](../../../apps/web/src/community/realm-community/linked-subject-transport.ts) and a
[trending query](../../../services/kernel/src/search/docs/profile-and-history.md#trending-searches) have different populations.

The [Books Zone](../catalogue/book-discovery.md#visiting-the-books-zone) and qualifying Book lists on
other Zones share the same section selector. The built-in Books Zone can offer public Search
facets. An authored Zone uses only the classifications disclosed for the selected native Book list.
Visitors can try other topics before sign-in. [Book interests](../community/feeds.md#book-interests-and-topic-feeds)
prioritize matching terms for a signed-in reader. A pinned selection takes priority on its original
route, list and tab while every selected term remains available. The first eligible pin determines
the host when several lists qualify. The browser requests only visible selections,
preserves the fixed filters and checks the list revision and destination on each read.
The Zone configuration, shared presentation and authored order stay unchanged.

Signed-in readers can [save a complete list](../../../apps/web/src/zones/list-feed.tsx) from a Zone.
The feed reopens the native TypeList by Zone, configured route, node and
[active tab](../../../packages/composition/reads.md#list-tabs-and-work-filters). The same
action works for film, mixed and Book lists. A filtered Book selection keeps its own topic action.
Editor previews, personal slots and geographic lists with separate map admission offer no list feed.
The [reader](../../../apps/web/src/feeds/topic-read.ts) checks the current page and native descriptor again
on each visit. It honors the Zone’s current filters, order, targets and continuations. A sparse page
can still offer the next native window. A withdrawn source leaves the saved name and edit controls
available without showing a replacement list. Opening the source returns to its mounted heading.

**Selection and order are separate decisions.** A curator can choose which tag links appear.
A facet can discover available values. An approved ranking can order tags by a specific measure.
Each link opens the same scoped predicate for that tag. The order of works after the click belongs
to the destination list. A popular tag can open a title-ordered list. The number of works carrying
a tag measures catalogue coverage. It cannot establish recent readership or growth.

[Public facets](../search/facets.md) stay count-free and use their native value order. Their response
provides no evidence for a ranked group, representative image or exact total. Keep optional summaries
and ranked groups in separately admitted reads under [analysis](../catalogue/entity-analysis.md) and the relevant
source owner. Require the same authorized population and observation for the summary, order and drill-down.
Omit an unsupported decoration. If the missing fact determines eligibility or order, the list itself
cannot be served as ranked.

## Other discovery homes

The [preview registry](../../../apps/web/src/zones/previews/preview-zones.ts) supplies five sample homes.
[Books](../catalogue/book-discovery.md#capability-inventory) has its own inventory. The other four reuse
[the same renderer](../../../apps/web/src/zones/previews/discovery-home.tsx) but need different data.
Share list admission, presentation, selection and return behavior. Require each owner to define
what qualifies an item for each tab. The four familiar tab labels alone supply no metric.

| Specified journey | Backend implemented | Interface exposed | Tested surface | Missing capability and check |
| --- | --- | --- | --- | --- |
| Find a game by play style and compatible release | [Game profiles](../../../packages/definitions/catalogue/game.yaml) distinguish work, release and add-on. Work facets include genre, keywords, platform and player count. | [Games preview](../../../apps/web/src/zones/previews/games.tsx) authors play styles, hardware, lists and chart order. The [starter](../../../packages/definitions/presentation/game/zone.json) lists works by name. | [Profile](../../../packages/definitions/test/game-profile.test.ts) and [story](../../../apps/web/src/stories/zones/discovery/game.stories.tsx) | Bind each play style to a reviewed classification or curated list. Prove compatibility on one actual release and keep add-ons separate. Change one release and verify its matching destinations. |
| Find software by task, workflow and platform | [Definitions](../../../packages/definitions/catalogue/software.yaml) include application, gallery, licence and upstream release identity. The application has no released task facets. | [Software preview](../../../apps/web/src/zones/previews/software.tsx) uses task links, platform filters, sample updates and a promotion. | [Release profile](../../../packages/definitions/test/software-release.test.ts) and [story](../../../apps/web/src/stories/zones/discovery/software.stories.tsx) | Supply an admitted application list, task and workflow meanings, package compatibility, exact release evidence and authorized gallery slot. Revoke the selected release or image and verify the next read. |
| Discover Zones | [Public directory](README.md#public-directory) uses primary language and ID order with eligible section links. | [Directory reader](../../../apps/web/src/zones/directory/server.ts) and a separate [editorial example](../../../apps/web/src/zones/previews/directories.tsx) | [Directory](../../../services/kernel/test/zones/directory.test.ts) and [story](../../../apps/web/src/stories/zones/discovery/zones.stories.tsx) | Category groups and four authored chart arrays need explicit selections or independent owner measures. Withdrawing a Zone must remove its directory and editorial links. |
| Discover Realms | [Community discovery](../../../services/kernel/src/community/discovery.ts) has Popular and Trending orders for public discussion activity over 30 and 1 complete UTC days. | The [public discovery home](README.md#public-directory) leads to All Realms and native ranked windows. | [Window and cursor](../../../services/kernel/test/community/discovery.test.ts) and [story](../../../apps/web/src/stories/zones/discovery/realms.stories.tsx) | Preserve those orders and sparse continuation. Define separate evidence for categories, New and Updated before offering them. Retract a discussion and recheck the affected window. |

The eleven `packages/definitions/presentation/*/zone.json` starters are a separate inventory.
Anime, Books, Character, City, Games, Manga, Recipe, Series and Visual Novel use name order
on their home TypeList. [Music](../../../packages/definitions/presentation/music/zone.json) uses
geographic distance. The [Anime](../../../packages/definitions/presentation/anime/zone.json) releases page and the
[Books](../../../packages/definitions/presentation/book/zone.json) works and editions pages also declare
name-ordered TypeLists. None of these declarations supplies ranked tags.
Keep geography, game compatibility and software release relationships as typed facts. Do not
turn them into keywords to fill a shared control. No expansion of public scope follows from this inventory.

The [Assets starter](../../../packages/definitions/presentation/asset/zone.json) combines the released
`catalogue/assets` and `catalogue/packages` scopes. Its home uses one paged list of works, initially
ordered by collections. The cover feature, category links, tool channels, creators and shelves share
the same admitted window. Name order, search, categories and version criteria travel in the list URL.
Counts appear only when the [native read](../../../packages/composition/reads.md#asset-discovery)
can establish them. A sparse window may still have a continuation.

Matching file, tool and licence criteria requires a single readable version of a readable work.
The card opens that version when these criteria apply. A work with no known version can still
appear in the unfiltered list. Separate pages cover versions, packages and releases. Version tabs
test the version's own statements. Never infer a format from artwork or a parent.
**My assets** intersects the reader's Everything collection with the four types and the readable Zone.
[Mounted examples](../../../apps/web/src/stories/zones/examples/assets.stories.tsx) exercise those
choices under the same [source boundary](README.md#public-exposure-boundary).

## What determines the title

- **Editorial sections** use a localized title map supplied by their author. Give the section and
  destination stable keys independently of text, language and display order.
- **Taxonomy or collection sections** use the authoritative label of the selected category, tag,
  Collection or type, with an optional translated title override. Select by identity, not label;
  never use a free-text heading as the filter. Generated sections use the eligibility and bounded
  buckets of the same authorized catalogue query, not a scan or totals inferred from a preview.
- **Time/ranking sections** get a translated message template, bound to the declared metric and
  window: e.g. “New this week” only when the date filter and reporting timezone match. A personal
  group is not necessarily a trending group. Do not generate titles with a model at request time.

All human-facing fields use native localization: map for authored copy and catalogue labels,
message templates for product UI, the usual language fallback when a translation is absent.
A title override cannot change membership, ordering or permission. Renaming or translating a
heading must not change the link, route, query, section ID or cursor.

## Preview and continuation

On a configured Zone page with at least two authored sections or level-two headings, **On this page**
lists their localized titles in document order. Show two or three links directly and keep longer indexes
in a disclosure. A jump focuses the heading. A same-tab visit from the
body records the enclosing section or preceding heading even when there is no index. A link inside a
TypeList or Members block records that block instead, keyed by its authored node rather than the shared
read or translated label. Back focuses the current heading only when the same localized Zone address
and cursor resolve to a newly admitted page with that block still readable and mounted. The index
leaves source continuation and return URLs unchanged.
Books keep their own reading controls.

A curated Explore section builds a short view and routes to its separate configured page with a
standard `Section` block. Its localized title and child content can be edited; the optional
`moreRoute` selector works only under a host that can resolve the exact currently disclosed
destination. The Zone host resolves it with the same ID and locale, drops it if no longer
disclosed, and supplies no data or access by doing so.

For source-backed lists, the existing `TypeList` carries its title, list ID and actual predicate.
Keep preview, “See all”, and in-list continuation on that exact list, not the generic directory or
implicit Global. Preview limits presentation, not membership. Use “See all” to open the stable full
list and “More” on a ranked list only when the owner proves continuation. Do not show ranking claims
or fake totals when evidence is unavailable. Different sibling lists do not share cursors. A Book
Zone can curate “Mystery”, resolve a category's actual label, or offer a true date-based “New this
week” section without changing the component. The list predicates must account for the chosen title
and respect the existing source gate on all paths.

For a filtered Books preview, the Zone reader compares the declared section and list with
the paged destination on the same current head. Only a matching preview can offer “More”
for those filters. Copy that list's terms into the destination and start at its first page.
The preview cursor, sibling choices and earlier row focus belong to the source page.
Without a matching destination, keep the selected preview and omit the misleading shortcut.

## Public palette and private extensions

Public users compose a released palette, not executable files: layout (Section, Stack, Columns),
localized text and links, media and list blocks already supported by the owner, then reviewed
cards, tabbed sections and optional Carousel as the primitives are qualified. Reuse shared
shadcn variants and tokens. A component being present in the UI library does not automatically make
it embeddable on an authored page. Define safe props, slots, accessibility, rendering fallback and
read dependencies for each applicable primitive. Nothing in this decision opens gated data sources.

Official internal previews can use first-party React/JSX and imports directly in code-owned stories,
routes or isolated preview builds. That is an optional path for trusted Rezics-published code, not
an input accepted by the public document API. A second internal path is a build-time registry of
named, versioned components with statically enumerated import loaders. These two paths can develop
independently: prototype freely in the official preview, then promote suitable blocks into the
released palette with stable props, localization, admission and failure behavior. Public launch
does not include a JavaScript field, arbitrary imports, remote module URLs or a plugin API.

Give dynamic components a stable server-rendered fallback; hydrate only when present, with large
optional client chunks kept out of ordinary routes and the editor kept out of public readers.
Data-bearing components declare their reads for owner admission and use the resulting slots rather
than fetching arbitrary endpoints from props.
