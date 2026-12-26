# Zones

Decision: Zone resource create, configure, publish, current-owner reads, mutation and platform lifecycle consume a Zone-owned Access port (`zones/resource-access-port.ts`). `composeZoneResource` and `createKernel` bind Access's public producer (`access/zone-resource-adapter.ts`) through the Zone native adapter; HTTP maps admission and outcomes onto the constructed application. Parent locks, compiled page authorization, current owner fences, History enrollment and native participant cleanup stay in their owner commands. Collection remains the separate Library port. Fewest tests: construction bind, fake-port operations, native composition. Native, browser and growth stay on existing Zone walks.

Decision: Zone membership work and mounted Collection pages consume a Zone-owned collection work/read port (`zones/collection-port.ts`). `composeZoneCollection` and `zoneRoutes` bind the Library adapter (`library/zone-collection-adapter.ts`) once; `ZoneWorkLedger` wraps that host at call time and no longer extends `CollectionSourceLedger` at module load. Mounted list and configuration admission call `readCollection` through the port; HTTP uses the bound owner resource schema. Fewest tests: construction bind, overlay work, concealed omit and public projection. Native, browser and growth stay on existing Zone walks.

Decision: Ordinary `createKernel` binds the native Content cover/tuple lifecycle so Zone page reads work without identity participants; composed Semantic domain adapters from origin/dev are received in this outcome. GET `/v1/zones/:id/subjects` is mounted with the default list-cursor profile. A stale or expired GET continuation is `409 stale_cursor` and never a silent restart; the Zone reader restarts that token once under current authority. TypeList on a Zone route stays on that route and opens Zone subject destinations; related composition links may leave the Zone. A TypeList full page is selected by the `list` query identity on that same localized route; its continuation cursor never promotes a sibling list. Collection members 200/202 keep the Collection `strict()` JSON producer, return preparing separately, and copy readonly members into a mutable page so Elysia keeps JSON typing. TypeList membership, observed keys and the subject list live in the Zone page runtime; the Zone reader TypeList lives in the shared page TypeList module so Search does not import Zones and routed Zone files add no new public-entry edges. Generated OpenAPI/client publication remains a promotion output. Focused tests pin destinations, TypeList staying on the Zone, concurrent editor reapply, stale-cursor restart and the installed GET subjects client; native six-surface, growth, persona and served browser acceptance stay deferred.

A Zone is an owner-controlled routed site over saved catalogue scopes and mounted Collections. It uses the
shared catalogue, Collection model and composition renderer. Zone and Realm share routed site capabilities.
A Zone has its own routed identity and lifecycle, and its reads require current admission from each applicable
source. See the shared [identity, publication and routed presentation boundary](architecture.md#content-identity-publication-and-routed-presentation).
This document owns the first public Zone resource, lifecycle and page-read contract under [scope](scope.md)
and [deletion](deletion.md).
The `packages/definitions/presentation/*/zone.json` starters are inert input data. A person instantiates
a starter through the ordinary create command. Subsequent definition releases preserve the saved Zone.

A Zone can use its ordinary home document as a list-first or analysis-first entry. A list-first
Zone can link from its admitted page navigation to a separately configured analysis page under the
same Zone ID; do not reserve a route name or introduce another resource or creation mode. Static
navigation and layout use the existing reader. Live metrics follow [entity analysis](entity-analysis.md)
and the relevant source owners; neither a Zone link nor selecting a default document mounts a source.

[Composed sections](zone-sections.md) cover sources, titles and continuation.
[Books discovery](book-discovery.md) maps the preview to native capabilities.
[Scope](scope.md#zone-and-realm-directories) identifies the current directories and links to the
historical Explore prototype.

The product value is scoped catalogue navigation: open a Zone, browse its admitted catalogue or collection
context, open an eligible Subject, and return to the same context. An empty or unavailable scope must not
silently fall back to Global. The Zone supplies the navigation and presentation; a Realm governs a community's
publication and moderation. A Zone does not confer Realm or source access.

Use the shared Rezics theme for Zone readers. Per-Zone themes, bespoke styling and theme-authoring work are
deferred. Existing composition tokens are retained for shared layout and compatibility, not a separate
Zone theme system or a first-public theme deliverable. Different Zones differ in their routes, scope and content,
not in their design systems. Use the real scoped list → Subject → return path for product review when available
under authorized source admission; do not substitute a static editorial layout for that acceptance. The
[wiki portal benchmark](research/wiki-zone-capability-benchmark.md) records navigation, contributor and
maintainer coverage without expanding the current exposure.

The historical [Static Reading Room review](https://storybook.rezics.com/?path=/story/pages-community-zones-static-reading-room--directory)
contains eight fictional source-free editions and a routed review directory. This is not a production Zone
roster, does not open TypeList, and does not read a live catalogue. The exact published review revision
`d738b1f355e` passed 17 source-free document checks (130 assertions) and visual review of the directory
and eight landing pages at desktop and phone widths (18 initial views, no horizontal overflow).
All eight directory links opened and returned; the Book guide round trip was also exercised. The published
English directory was opened after deployment. The Storybook locale control did not change the nested
route from English in this build; no translated or production Zone journey was qualified by this review.

[Filtered lists](filtered-lists.md) owns complete indexed observations, current disclosure, direct/prepared plans,
freshness, canonical identity and cost. [Zone membership](zone-membership.md) owns source composition obligations.
The resource substrate, independent static configured-page reader, native-owner page composition and mounted
Collection summary list are implemented. Actual ordered owner execution and native page/default proof, plus
Zone-specific withholding, purge, account cleanup and scheduler work remain incomplete. Typed schemas, immutable
loaders, cursor capacity and helper setup do not establish those capabilities; the
[integration audit](research/semantic-integration-audit-zone-composition.md) remains evidence, not a completion gate.

## Recreating the configured examples

Open **Zones / Examples** in Web Storybook. Each site uses the application reader, the same
[fictional catalogue](../apps/web/src/kernel/fixtures/zone-catalogue.ts) and local artwork. Store links
use reserved example domains. Viewing a story never places an order.

| Story | Entry point | Follow through |
| --- | --- | --- |
| [Tidepool Games](../apps/web/src/stories/zones/examples/platform-index.stories.tsx) | `zones-examples-platform-index--store` | Change sort and release year, open Kite Courier and inspect both stores. |
| [Light novels](../apps/web/src/stories/zones/examples/light-novels.stories.tsx) | `zones-examples-light-novels--home` | Browse across bookshops, narrow by motif, then follow the series spotlight. |
| [Last Post at Rainfall Station](../apps/web/src/stories/zones/examples/series-special.stories.tsx) | `zones-examples-series-special--series-home` | Read the sample, open volume three and choose a store, or follow a character. |
| [Night Mail](../apps/web/src/stories/zones/examples/topic-encyclopedia.stories.tsx) | `zones-examples-topic-encyclopedia--home` | Follow a messenger from a novel to a glossary term to a game. |

To reuse an example, create a private Zone and supply IDs from the intended catalogue to its
configuration function. Save the configuration and any Collection IDs with the ordinary configure
command. Use unprefixed internal paths in authored link grids. The reader adds the active locale once.
Supply artwork and translations for the intended audience. Use saved preview to confirm each
destination under current source access. Production exposure is a separate decision.

### Index a store or imprint

Use [catalogueIndexZoneConfiguration](../apps/web/src/zones/examples/catalogue-index.ts) with
`{ zoneId, source, labels, features, sinceYear }`. Leave mounts empty. These two choices of `source` use the
same layout, navigation, date refinements and sorting.

| Index | Saved scope | List type | Property | Subject ID |
| --- | --- | --- | --- | --- |
| Game store | `game/all` | `schema:VideoGame` | `rezics:distributedOn` | Platform |
| Publisher | `book/editions` | `bf:Instance` | `schema:publisher` | Publisher |

For example, the store uses the following source.

```ts
const source = {
  scope: 'game/all', type: 'schema:VideoGame',
  property: 'rezics:distributedOn', subjectId: platformSubjectId,
} as const;
```

Set `sinceYear: 2025` to include the example’s two recent-release pages. Leave it out when the chosen
type has no publication year facet. A music shop can use `catalogue/music` with `schema:MusicAlbum`,
and a software store can use `catalogue/software` with `schema:SoftwareApplication`.

Each TypeList adds a statement condition on the exact Subject ID. The name and Collection-count views
each have a matching view for games released since 2025. Changing one choice preserves the other.
Kite Courier has two listings and appears once. Drift Almanac is available only on the other store.
Follow **About the platform** to see the operator, browse the same public listings in Search or find
the desktop client. The client uses its own association and stays out of the game list.
Drift Almanac remains a member of `game/all`. Use a narrower saved scope or curated
Collection when direct Subject visits must also be constrained.

A publisher can place links to separate series or event Zones in `features` using their own `{ label, zoneId }`.
The linked Zones keep their respective owners, permissions and scopes. Curation never confers seller or
payment authority. Record a publisher credit and a distribution listing separately at their actual grains.

### Classify light novels

[lightNovelZoneConfiguration](../apps/web/src/zones/examples/light-novels.ts) uses `book/all` with
a BookTabs group. All four lists require `wdt:P7937` pointing to the selected literary form Concept.
Narrow the new-release list by publication year, rank the whole set by public collections, or add a
`schema:keywords` motif. Reader-selected terms refine the fixed condition. The illustration handbook
shares a shop and title words with the novels but lacks the literary form. A standalone novel and
several volumes from a different shop qualify. The spotlight is a link to another Zone.

### Launch a single series

Use [seriesSpecialZoneConfiguration](../apps/web/src/zones/examples/series-special.ts) with
`{ zoneId, latestVolumeSubjectId, characterSubjectIds }`. The two character IDs follow
[the cast order](../apps/web/src/zones/examples/rainfall-station.ts) and open their encyclopedia pages.
Mount one readable Collection containing the three volume Subjects and companion manga. Leave saved
scopes empty to keep membership within the Collection. The featured BookEditorial card on the home
and sample pages uses the same exact volume ID as the purchase shortcut. Before a volume is selected,
the page previews the backlist. The volumes and manga pages constrain the same Collection by type.

Japanese is the primary language of this example. Open the excerpt in another available language and
follow the volume to its scoped Subject. That Subject supplies [Buy](commerce.md#subject-purchase-entry).
The Zone does not carry prices, seller credentials or purchasing permissions.

### Publish a thematic fan encyclopedia

[topicEncyclopediaConfiguration](../apps/web/src/zones/examples/topic-encyclopedia.ts) combines book,
manga, game, character and concept scopes. The work and character indexes select shared
`schema:keywords` Concepts. The glossary selects terms in one `skos:inScheme` vocabulary. A local essay
compares railway stations across works. Follow Mio Asanagi from the series feature or the character
index to the same Subject. Her Messenger tag also leads to the pilot Sora Nagi and Kite Courier.
The work, character and term keep their own labels, descriptions, citations and relationships. Only
the community's introductions, article and choice of lists live in the Zone.

## Public exposure boundary

The public slice is configured static routed documents with no planned source reads, through current
`zone:read` authority. The mounted `zone.read_page` operation remains public for this slice. Saved-scope
and mounted-Collection unions, direct catalogue targets, the separate Subject-source list and retained preparation
execute only behind explicit `zone_sources` platform grants and actual native owner readiness. A source-dependent request first proves current Zone
readability, preserving identical unknown/private concealment and the safe public shell, then calls native
`admitGroup` with the real Actor, mounted client action, original deadline and configured clock. Anonymous
and ungranted accounts receive the standard `403 platform_closed` Problem. Zone ownership supplies no gate.

An explicit `gate:zone_sources` (or covering platform grant) admits development exposure only. It supplies
no membership or source permission and reveals no private mount metadata. Unready source/runtime owner
ports answer the truthful typed `503 semantic_not_ready`, with `Retry-After: 1`, after admission.
That response is not supported dynamic behavior; the full native dynamic journey remains required before
opening. Existing native grant administration handles the exact gate action; this internal branch is not a
separate mounted operation in visibleOperations or OpenAPI. Static routes keep the ordinary platform
filtering and original schemas. No public request switch or Source option selects a privilege.

### Hero statistics

A configured page has a stable ID, an authored document, a primary relative route and optional aliases.
It may contain several lists. Each disclosed page appears once in navigation under its primary route.
A Subject can appear in many lists, have multiple views and belong to more than one Zone. Neither
the number of navigation links nor the number of URLs measures how much content a Zone offers.
The management interface can count disclosed configured routes. The reader has no universal page total.

Use one optional statistic beside the [Hero actions](../apps/web/src/shell/README.md#zone-navigation).
The reader can open the list that accounts for the number. Navigation moves into the header on scroll.
The statistic stays with the Hero. A static guide needs no statistic.

In the Zone editor, set a TypeList's localized `statisticLabel` to the unit the reader will find, such
as Books or Editions. Clearing the label removes the binding. The first labeled list in displayed order
owns it. Inactive tabs and personal slots do not compete. A label supplies neither a number nor a URL.
The same page read must carry an exact, currently authorized `zoneStatistic` on that list's search result.
Use the [native proof](../services/kernel/src/zones/README.md) for the selected population. A known empty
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

A [preview](../apps/web/src/zones/previews/README.md#navigation) can own a complete local catalogue.
The sample encyclopedia links Entries to the directory's unique articles and timeline events. Its guides,
categories and separate series record stay outside the count.

### Geographic TypeLists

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
list; the full Zone membership and direct Subject target still follow the Zone's saved source union.

The [Cities configuration](../packages/definitions/presentation/city/zone.json) orders cities in a Tokyo-area
viewport by name. The [Music venues configuration](../packages/definitions/presentation/music/zone.json) orders
venues in a 12 km radius around central Tokyo by distance. Both use [released scopes](../packages/definitions/filters/geo.yaml)
and the common TypeList renderer. A Zone map can resolve the slot's disclosed Subject IDs with the shared Geo batch
reader and use only locations whose selected version matches the version disclosed with the list row. The page carries
the configured window, and the saved-scope identifiers stay in the native Zone reader.

### Source-dependent page admission cost

- Touches: the current Zone-read authority and exact Zone head/partition keys, bounded configured route/document
  selection, then the native `zone_sources` exposure point and exact Global gate checks. No source is read.
- Bound: one group admission with the original deadline and clock after Zone authority; constant keyed rows
  and statements under the existing Access cap, logarithmic gate index probes, and no membership/source scan.
  Static document selection retains the existing configuration limits. After presentation resolution it rereads
  the exact authorized Zone route and rejects a changed revision or document before returning.
- Growth check: reuses `test/access/gates/growth-admission.test.ts` for the keyed gate point. Native static 200,
  ungranted 403, granted fail-closed readiness, concealment and clock evidence are in
  `test/zones/public-slice-exposure.test.ts` and `test/zones/static-page-runtime.test.ts`; neither declarations
  nor those readiness outcomes claim dynamic source execution or CPU proof.

## Routes and native declarations

Zone creation and management use the native Zone identity and action family. Routed pages and Zone follows use
that same identity. The [Realm contract](../services/kernel/src/community/README.md) owns the separate community
lifecycle.

Browser paths are `/zones/{id}` (home), `/zones/{id}/{relativeRoute}` (configured page), and
`/zones/{id}/subjects/{subjectId}/{view?}` (eligible subject, common subject renderer). Web applies its
existing locale prefixes. An absent subject view means `overview`. Global subject URLs remain canonical;
ordinary related-subject links may leave the Zone. There are no custom domains or host claims in this scope.
Decision: Zone Subject visits keep their localized Zone URL and render only after the current native `readPage`
admits the exact subject and view; Global Subject paths remain canonical metadata destinations, and visible facts
continue to come from the admitted Zone page.
Decision: Routed Zone lists project native `readPage` slots onto the common TypeList/Members renderer, continue on
the Zone URL, and keep Search TypeList on Global configured pages. Canonical Subject readers carry a bounded Zone
visit return. Session, upload and download use the existing personal BFF driver on each request.
Decision: The routed list, same-tab return and personal BFF session/media slices land with scoped tests only; the mounted served return and native page proof stay pending their own acceptance.
Decision: Zone composition reaches Search page, visit-return and slot-admission helpers through existing public entries and the already-imported Zone reader files, not new manifest public entries.
Decision: The public Zone shell type is the composition appearance, label and language vocabulary in the Zone reader; Web does not import kernel `contract.ts` for it.
Decision: Web Zone page-request, owned-resource and configuration types live beside that shell; editor and reader share them instead of kernel `contract.ts`.
Decision: Zone session/media binding prepares the current personal session on every served Zone BFF request and
reuses the existing `/media` driver for upload intent, completion and download authorization; SessionMedia keeps
those handlers, and PageStates keeps shared TypeList composition.
Decision: A served Zone read retires in-flight continuation through the existing callback identity when the Zone
revision or target changes; it does not keep another visit's cursor.
Decision: Typed Zone page receiving withholds owner, mount and configuration keys from read bodies; subject
`collections` and sourced `sources` reads stay, because those names are catalogue slots rather than Zone metadata.

### Page paths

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

Owner browser paths use the same locale prefixes: `/my/zones` is the authenticated owner workspace,
`/my/zones/new` creates a private site from an explicitly selected inert starter, and
`/my/zones/{id}/edit` is the selected saved-configuration destination. My Zones uses one native owner-list
page at a time with `limit=20`, `deleted=false` for Active and `deleted=true` for Trash. It preserves opaque
`next` cursors without decoding, walking the whole index or deriving totals. Active and Trash filter this list.
Changing the filter starts at the first page. Invalid or stale continuations offer a first-page link. An empty
continuation says only that this page has no visible Zones. This list does not enumerate delegated
grants or act as public discovery. View site links to the independently authorized current `/zones/{id}` reader.
The active title opens the editor. Each active row shows visibility and counts only the
pages in the disclosed navigation. A page in navigation can still depend on an unavailable source.
Show the first three disclosed paths in order and the saved version. When names and those paths match,
or a name is missing, include the Zone ID. Carry the version and source identity into duplication and
trash confirmation. A successful restore links directly to the recovered editor. Keyboard retry of a
failed list read returns to the first available row action on the same page.
On narrow screens row actions follow the name. Trash omits reader and editor links. Signed-in owners can
open My Zones from Account tools and Create Zone from the shell’s Create menu or the owner directory.
Only Create Zone is current on the creation route. Creation and configuration both link back to My Zones
through the existing departure guards. Staying keeps the draft and returns focus to the initiating control.
When opening the original or copied editor from a later Active page, keep its opaque cursor in `listCursor`. My Zones returns
to that page under fresh owner admission. Reader and saved preview links omit the private list position.

The starter picker is available before sign-in. Only a known starter ID can be carried through login
in the creation URL. Names stay out of URLs and can be entered after sign-in. Returning selects the
starter without submitting anything. The list and existing-site editor require sign-in before loading.
Show Simple page separately from catalogue starters and list each starter’s pages before selection.
Distinguish catalogue pages with a configured list from those that start with introductory text alone.
A saved scope does not imply that every page contains a list.
Before the name fields, the starter picker announces Home and the selected starter’s exact page paths
in order. Pair each bundled path with a localized label. Books also explains which works and versions
each page shows. These labels describe the starting outline. Opening saved pages requires a confirmed creation
and an independent reader check. Changing starters keeps authored names and translations. Duplicating an
owned layout keeps its source revision and starts with empty names, without a starter choice.

Simple page starts with an empty Home, no mounts and no saved scopes. Owners can write a plain title
and text directly on an empty or simple page. These fields edit ordinary Heading and Text blocks. Other
layouts and multilingual blocks use the composition editor.

For catalogue starters, creation copies the selected `packages/definitions/presentation/*/zone.json` into an ordinary create
command, retaining its pages and saved scopes, empty mounts and private visibility. The owner authors a primary
name in a selected supported language; translations are optional and are never filled from starter labels. No label translation, source data or grants are synthesized. Later releases never instantiate
or rewrite the saved site. A confirmed create navigates to its returned ID's configuration destination;
an owner who deliberately leaves while creation is unresolved is not redirected back if that request later succeeds.
Source-dependent starter pages remain subject to current source Access, feature admission and readiness.
The form does not promise that creating the resource makes those reads available.

The configuration editor connects route selection, the common composition editor, labels and appearance,
released saved-scope selection and currently readable common Collection mounts in one workspace. Local
unsaved edits are distinct from the saved configuration. Compare the current draft to the saved pages
by page ID at editing and save time. Under Page paths, changing the main path keeps its previous saved
value as another path. Owners can add and remove paths or make another path primary. Removing a path
leaves the page and its other paths in place. Save updates exact local section and link-grid references
to a renamed primary or a removed alias. A saved page links to the namespace manager for names outside
this Zone. Save submits the full configuration and mounts
through Configure with the current quoted revision and an idempotency key. A confirmed save advances the
editor's revision; a precondition failure preserves local edits while the editor loads the current head
for reconciliation. Compare the draft to that newer head before the owner decides whether to keep it.
Keeping a draft retains the whole configuration and mounts. Saving it can remove pages added elsewhere.
A successful refresh at the same revision updates choices in place and preserves ongoing edits.
Uncertain delivery retries the original command rather than issuing a new write.

For Heading and Text pages, the editor also renders the current local text with the saved site appearance.
This view makes no source requests. The separate saved preview opens the saved route through the ordinary Zone reader with the viewer's current credentials,
session and languages. It makes no promise to render unsaved input. The editor explains before saving
that changes to a public or unlisted Zone become visible immediately. Publish changes visibility only;
returning to private uses that same command. Editing a Zone or changing its visibility never publishes,
grants access to or changes a mounted Collection.

The editor offers Open and Copy for the exact saved path in the current disclosed navigation.
A new or renamed path has no reader link until saved. The reader’s Copy link and Share use that same
localized page address, omitting cursors, private return state and draft data. Follow targets the site.
Inline preview requires a clean draft and the same Zone, revision and route. Its list details pair each
active TypeList or Members block with its planned read key and filter, separately from Zone-wide filters.
A shared read can supply several editable blocks.
Returning selects the block by ID in the current page or restores the originating control. Draft content,
editor selection and preview responses stay out of the reader link.

Before saving a site rename, show the changed names by language, including removed translations.
For a saved multilingual site, group interface languages by the name the reader resolves from the
admitted Zone. Inspecting these names leaves the interface language and authored page text unchanged.

The linked saved page title opens the reader in a new tab. An inline preview renders the saved content,
including admitted source windows, and its appearance inside the editor. The editor keeps its own
navigation and search scope. Show saved filters by localized name and identifier alongside mounted
Collections. Keep other available filters in the expandable list until the new version is saved.
Show the saved visibility alongside the link even while a different visibility is selected. A private
link still requires access. For public and unlisted pages, a successful preview also checks that route
once without credentials. Report whether the page opened, was inaccessible or could not be confirmed.
The preview itself uses the editor’s access. Other readers can see different content. An inaccessible
guest read withholds the copy action. A different revision withholds the outdated destination across
page selections and edits until the editor can reconcile the saved version.

Keep authored headings and paragraphs in a single reading column. On a brief Home introduction, the
masthead can carry the visible heading when its name and language match the authored heading exactly.
Keep the heading in the document. When Home has just one other disclosed destination, place that link
after the introduction. A static subpage ends with a return to the named Zone only when its navigation
discloses Home.

Configured-route preview and eligible-subject navigation use the existing two page target kinds. Subject
pages inherit the active common type/base/generic profile; there is no per-Zone subject-template editor.
Code-owned list descriptors inherit the Zone's source restriction, including their default filters and
ordering. The reader distinguishes a genuinely exhausted empty result from retained preparation and
unavailable dependencies; it never fills an unavailable Zone list with a global catalogue query.

Move to trash requires confirmation and calls the ordinary delete route; Restore calls the ordinary
restore route. Both carry the row's quoted revision and a command-specific idempotency key. Uncertain
delivery retains the original command for retry; a known conflict requires refreshing current state before
another attempt. Trash displays the backend's original `restoreUntil`, removes restore availability at
that deadline, and leaves expiry, write fences and current permissions to the backend. There is no owner
hard-delete action. All owner reads and commands use the existing session/CSRF handling and private,
no-store responses. Primary-owner metadata never supplies UI permission.
Decision: The configuration editor composes delete and restore with the current resource reading, the same CAS basis configuration save consumes. One pending intent holds id, revision, key, operation and CSRF; repeated activation and uncertain retry reuse that sealed request. Acknowledged native revisions are adopted into the loaded head so Delete1 then Restore2 can complete; helper-supplied revisions do not prove the mounted route. Independent drafts survive reconciliation. A new capture admission or session signature remounts the admitted editor so its session cannot keep an ended visit. Native, browser and public-readback acceptance stay on the lifecycle capability row.
Decision: Zone purge and resource-commands take ACCOUNT_ROLE_BITS from the History public contract index; lifecycle and cleanup keep native grants, terminal ordering and current owner authority. Source-set fixture repair remains Source1c.

The implementation adds code-first TypeBox/Elysia request and response declarations in
`services/kernel/src/zones/http.ts`. These TypeScript shapes specify that ABI; emit OpenAPI from those
route declarations, never a handwritten schema. Every object below is closed; string aliases carry the
existing validators. The UUID type below represents lowercase routed IDs. Revisions are decimal strings and
instants use RFC 3339 UTC with milliseconds. `View`, `CompositionDocument`, `ZoneConfiguration` and `APPEARANCE`
are imported from `@rezics/composition`. No alternative composition format is admitted.

```ts
import type {
  CompositionDocument,
  View,
  ZoneConfiguration,
  ZoneHeaderMode,
  ZoneImage,
  ZoneLanguage,
} from '@rezics/composition';
import { APPEARANCE } from '@rezics/composition';
type UUID = string;
type Revision = string;
type Instant = string;
type Visibility = 'private' | 'unlisted' | 'public';
type Appearance = { [K in keyof typeof APPEARANCE]?: (typeof APPEARANCE)[K][number] };
type PublicLabels = ZoneConfiguration['labels'];
type Navigation = { route: string }[];
type ZonePublic = {
  id: UUID;
  revision: Revision;
  labels: PublicLabels;
  primaryLanguage?: ZoneLanguage | null;
  visibility: Visibility;
  appearance: Appearance;
  headerMode?: ZoneHeaderMode;
  avatar?: ZoneImage;
  headerArtwork?: ZoneImage;
  navigation: Navigation;
};
type ZoneOwned = ZonePublic & { ownerId: UUID; deletedAt: Instant | null; restoreUntil: Instant | null };
type CreateZone = { configuration: ZoneConfiguration; mounts: UUID[]; visibility: Visibility };
type ConfigureZone = { configuration: ZoneConfiguration; mounts: UUID[] };
type ConfigurationResponse = { zone: ZoneOwned; configuration: ZoneConfiguration; mounts: UUID[] };
type ZoneResponse = { zone: ZoneOwned };
type ZoneMetadataResponse = { zone: ZonePublic };
type PageRequest = {
  target: { route: string } | { subject: UUID; view?: View };
  languages?: string[];
};
// Exactly the existing common page response, extended by the Zone shell; no nested second page format.
type CommonPage = {
  profile: string;
  template: { scope: 'route' | 'type' | 'base' | 'generic'; key: string | null };
  document: CompositionDocument;
  reads: Record<string, { status: number; body: unknown }>;
  subject?: UUID;
  views?: View[];
};
type ZonePageResponse = CommonPage & { zone: ZonePublic; alias?: string };
type ZoneList = { zones: ZoneOwned[]; next: string | null };
type PublishZone = { visibility: Visibility };
type Takedown = { pointers: string[] };
type ReleaseTakedown = Takedown;
type Purge = { reason: string; order?: string };
```

`languages` uses the existing presentation page `validateHitOptions` language constraints and fallback order.
Saved configuration adds optional `primaryLanguage` to the existing versioned JSON representation; no
migration or bulk rewrite is needed. With an explicit supported primary language, the closed label map
requires that name and allows any of the other seven translations. Each present name is nonblank safe
plain text of at most 80 code points. Legacy configurations without primary metadata retain all eight
required names and remain readable and editable without an implicit rename. Once explicit primary metadata exists, a legacy full-configuration command
that omits the field retains that stored primary; only an explicit language selection changes it. Inert starters and generic
composition label rules keep their existing requirements.

Zone-only display uses the requested readable language, then the stored primary language, then the
explicit legacy order: `en`, `zh-Hant`, `zh-Hans`, `ja`, `ko`, `de`, `fr`, `es`. The shared `pickZoneName`
helper consumes only disclosed labels; missing or withheld names are never recovered from private
configuration. When explicit primary metadata exists but neither the requested nor primary name is
readable, the display remains unnamed instead of selecting an unrelated translation. The owner editor explains the legacy order and stores an explicit primary when the owner
edits a name or chooses its language. Switching either interface or primary language preserves entered
names; selecting a missing primary presents a blank required field without adding an empty translation. Only nonprimary translations can be
removed. Optional translations are progressively disclosed and must be authored, never synthesized. The form
explains the primary-name fallback. Name validation identifies the affected input with localized correction
text associated through `aria-describedby`; invalid translations open their optional section.
Public output remains a closed partial label map, including the empty map after withholding. In every
public shell (metadata, page and owned responses), `primaryLanguage` is the readable explicit language,
`null` when an explicit language is withheld, or omitted only for genuine legacy configuration. The null
marker discloses neither the withheld language nor its name and prevents legacy fallback; readable
requested translations still win. This marker is public output only; saved configuration and command
inputs still accept only a supported language or omission. A configured
route has no `view`; a subject has no `route`; account targets are not Zone targets. Bodies with extra keys,
invalid targets or reserved configured routes fail with 400 `invalid_request` and existing RFC 6901 field
errors. Shared validation violations map `limit` to `out_of_range`, and the remaining composition violations
to `invalid_format`, prefixed with `/configuration`. Unknown envelope fields use `unknown_field`.

| Method and native path                          | Body and success                                             | Authority                                                                |
| ----------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `POST /v1/zones`                                | `CreateZone` → 201 `ZoneResponse`, Location `/v1/zones/{id}` | `zone:create` on Global Context; authenticated                           |
| `GET /v1/zones?limit=&cursor=&deleted=`         | 200 `ZoneList`                                               | caller's own Zones only; authenticated `zone:read` per returned resource |
| `GET /v1/zones/{id}`                            | 200 `ZoneMetadataResponse`                                   | `zone:read`, public exposure                                             |
| `GET /v1/zones/{id}/configuration`              | 200 `ConfigurationResponse`                                  | `zone:configure` or current owner-role `zone:read`; authenticated        |
| `PUT /v1/zones/{id}/configuration`              | `ConfigureZone` → 200 `ZoneResponse`                         | `zone:configure`; authenticated                                          |
| `POST /v1/zones/{id}:publish`                   | `PublishZone` → 200 `ZoneResponse`                           | `zone:publish`; authenticated                                            |
| `POST /v1/zones/{id}:readPage`                  | `PageRequest` → 200 `ZonePageResponse`                       | `zone:read`, public exposure                                             |
| `GET /v1/zones/{id}/subjects?limit=&cursor=`    | 200 `{subjects,next}`, 202 `{next}`, or dependency 503       | `zone:read`, anonymous floor and current source Access                   |
| `GET /v1/zones/{id}/collections?limit=&cursor=` | 200 `{collections,next}`                                     | `zone:read`, current source Access                                       |
| `DELETE /v1/zones/{id}`                         | no body → 200 `ZoneResponse`                                 | `zone:delete`; authenticated                                             |
| `POST /v1/zones/{id}:restore`                   | `{}` → 200 `ZoneResponse`                                    | current owner role and `zone:restore`; authenticated                     |
| `POST /v1/zones/{id}:takedown`                  | `Takedown` → 200 `ZoneResponse`                              | `moderation:takedown`; authenticated                                     |
| `POST /v1/zones/{id}:releaseTakedown`           | `ReleaseTakedown` → 200 `ZoneResponse`                       | `moderation:takedown`; authenticated                                     |
| `POST /v1/platform/zones/{id}:purge`            | `Purge` → 200 `{id,state:'purge_pending'}`                   | `zone:purge` on existing Platform resource                               |
| `POST /v1/platform/zones/{id}:hold`             | `{reason:string}` → 200 `{id,held:true}`                     | `zone:purge` on Platform                                                 |
| `POST /v1/platform/zones/{id}:releaseHold`      | `{}` → 200 `{id,held:false}`                                 | `zone:purge` on Platform                                                 |

Decision: `GET /v1/zones/{id}/collections` walks the current configured mount order, omits only native
`not_found` Collection reads, and returns the Collection owner's existing safe resource projection. Its default
list cursor contains the last disclosed Collection ID and current Zone revisions; it never stores a mount ordinal
or hidden mount identity. Every page re-reads each configured mount and revalidates both source summaries and the
Zone basis before publishing the envelope or cursor.

### Mounted Collection summary list cost

- Touches: one current `zone:read` admission and Zone basis read before the `zone_sources` gate; at most sixteen
  native Collection reads in configured order; then a second pass of at most sixteen native Collection reads and
  a final Zone basis read. Each Collection read retains its owner's current Access and summary projection. No
  Collection members, histories, editor predicates or owner-list rows are read.
- Bound: two Zone read-authority checks, six keyed Zone-head observations and four Zone-owner Account reads
  across the two basis reads, plus one gate-group admission. At most 32 serial native Collection owner reads;
  each releases its own native checkout before the next owner call. Each selected Collection performs its
  existing `collection:read` check and one current resource projection per pass, with the Collection owner's
  existing additional cover/currentness reads when applicable. No cross-home transaction or shared budget change
  is introduced.
- Output: at most sixteen safe Collection summary slots regardless of `limit` (1–100); no total field. The
  default cursor profile stores three keys: the last disclosed Collection ID, Zone revision and lifecycle
  revision. Its token stays within the existing 4,096-character limit; hidden mounts contribute no cursor key or
  output slot. Encoded response bytes are the JSON encoding of those selected owner projections, the two-field
  envelope and at most one default-profile cursor; no bytes are spent on source descriptors or hidden mounts.

The last three routes are platform-exposed, never owner privilege or anonymous privilege. An early purge
requires that separate action/path even after an ordinary delete. An order reference is required to purge
an active record or payload covered by a current takedown; an early deleted-record privacy purge may
omit it only for uncovered payload. Supplying `order` explicitly selects the `legal_order` intent branch;
omitting it selects early privacy purge. `reason` is explanatory text, not authority. Neither a free-text
reason saying 'Legal order' nor generic early-purge authority permits erasing covered material. A hold blocks both automatic and requested
purge until explicitly released. Reasons/complaints are safe plain text of 1–2,000 code points, order
references 1–255; they are confidential moderation evidence, never part of public metadata or events.
Every route declares its action and `x-exposure` using the existing Exposure conventions. Only commands
initializing ordinary grants declare `x-resource-types`: `zone:create` declares `['semantic.zone']`.
Reads and non-initializing mutations omit it. Parent create authorizes Global Context; platform actions
authorize Platform; other actions authorize the Zone. This does not change Access metadata semantics.

`subjects` and `collections` reuse the current owning APIs' safe summary item schemas, with no total or
source-count field. All Zone lists, including the owned listing, use integer limits 1–100, default 20.
Success fills the requested page or proves genuine final exhaustion; otherwise return explicit preparation/
readiness. Admission covers filter + source + order with per-plan work bounds, and aggregate bounds for a common
page. The universal 256 raw-key rule and successful short/empty raw-window chains are superseded; unrelated native
batch/string/byte and cursor limits retain their own units.
Composition component preview limits and the existing appearance format are unchanged. These envelopes, canonical member ordering,
deduplication, freshness witness and continuation semantics belong to the independent Zone query contract;
this document does not choose a query algorithm. Its implementation must provide an anchored eligibility
probe for subject targets and bounded pages for these two routes before those paths can land. Do not
implement scans or an unreviewed query engine to fill this dependency. Refer also to
[dynamic Collections](dynamic-collections.md) and [library query research](research/library-query-bulk.md).

## Configuration, publication and Access

The resource base mounts create, metadata, owned listing, configuration, publish, delete and restore.
The mounted readPage runtime composes static documents and native source union/current-membership providers. `GET /v1/zones/:id/subjects` lists the canonical union with the default cursor profile, retained preparation, predecessor replay and `409 stale_cursor` for incompatible tokens. Ordered Scope readiness and destructive lifecycle delivery are described in the [runtime inventory](../services/kernel/src/zones/README.md).
The code-first `Zone*Schema` exports in `src/zones/contract.ts` define the resource envelopes.

Creation authorizes the parent before touching the new partition. Allocate a routed Zone ID and copy the
validated configuration plus at most 16 distinct Collection IDs. The creating actor initializes primary owner metadata and the ordinary owner role. Parent
creation authority is not a permanent right to edit other Zones. In the same Zone command partition,
initialize the ordinary `semantic.zone.owner` resource role using the existing resource grant initializer.
Its actions are `zone:read`, `zone:configure`, `zone:publish`, `zone:delete`, `zone:restore`, `access:grant`.
There is no implicit owner shortcut in Access. `ownerId`/`owner_id` is primary owner metadata for
private-payload attribution, owned indexing and account cleanup, not immutable creator authority. All
maintenance/disclosure uses current Access and the current ordinary owner role where ownership is required;
a matching metadata ID alone never admits a request. Current legitimate owners cannot be rejected by a
creator-ID comparison. No transfer command or transfer probe has been supplied in this scope; Accounts
must supply the role-change/primary-owner synchronization probe through the manager before that behavior
is implemented. Do not invent a transfer workflow or permission formula to fill that dependency. A delegated editor needs explicit ordinary resource grants;
configure grants do not imply publish, delete, restore or rights in mounted data. No standing role grants
private Zone read or create to anonymous users. Ordinary Global Context grants control create admission;
this scope does not change registration defaults or auto-enable create for every account.

Attaching a primary Path name such as `z/night-train` affects links to every authored page of the Zone.
It requires the current `semantic.zone.owner` role and `zone:configure` on the active Zone. The Zone must
still allow writes and have a live owner account. A delegated editor with only configuration rights cannot
claim the name. The name grants no access to the Zone or its sources.

`private` is read only with a current resource grant. `unlisted` and `public` permit anonymous direct read
under the existing public resource eligibility formula. Only `public` is eligible for discovery/sitemaps;
unlisted direct links remain readable. A suspended valid bearer is refused with 403 `account_suspended` even if the same URL is anonymously readable. Missing, invalid or revoked credentials return 401 where required; they never silently downgrade to anonymous.
Unknown, private-unreadable, deleted, wholly withheld and ineligible subject targets all return the same
404 `not_found` problem apart from `request_id`. For a signed-out visitor, a missing configured page
offers sign-in with the requested address as the return destination without identifying the Zone.
A known resource's unauthorized mutation/configuration request returns 403. No authorization failure
reads a receipt to disclose a previous result.

`GET /v1/zones` is an owner index, not public discovery. `deleted=false` is the default; `true` selects only
restorable deleted records. It uses opaque existing cursor sealing, binding account, route purpose, filters,
limit and freshness/security revision; malformed/tampered/rebound cursors give 400 `invalid_cursor`, stale
witnesses 409 `stale_cursor`. The source list routes bind viewer and Zone revision in addition to their
query contract's witnesses, and never expose raw Collection/source cursors. Cursors are not Access grants;
every resumed page checks the current Zone, actor and source authority before returning any row.

Validate with `validateZoneConfiguration(platformRegistry, configuration, {filters})` using the active definition
release's saved-filter IDs; retain that release digest with the configuration. A later release must not
silently retarget saved IDs: a missing/incompatible scope is unavailable until an owner republishes against
a compatible release. Reuse the closed sorted page/home and scope envelopes: at most 16 pages and 16
saved scopes, and every document at most 65,536 canonical UTF-8 bytes, 256 nodes, depth 8, 16 distinct reads
and cost 128. Mount IDs add no inline documents. They are references, never copied membership facts.
Configuration is a full replacement; invalid or stale updates change nothing. Check the new mounts through
the caller's current Collection read route before commit, with separately prepared source evidence and
current revision checks. Do not hold a Zone transaction while opening an unrelated home transaction.
Subsequent source revocation does not invalidate stored configuration, but removes that source from reads.

Create takes its initial visibility. Configure changes labels/pages/scopes/mounts immediately at the next
revision; there is no draft or hidden second page head in first scope. Publish is a separately authorized
visibility change, including a return to private. The term publish does not copy a page to another store.
Revision starts at `"1"`; every successful configuration, visibility, delete, restore and withholding change
advances it once. One strong ETag is the quoted revision on configuration, metadata and mutation responses;
`If-Match` is required on those Zone mutations other than create. Missing/malformed conditional headers
return 400 `invalid_request`; stale values return 412 `precondition_failed`. Never accept `*` as a revision.
Platform hold/purge commands serialize against the latest lifecycle head and recheck holds at effect time.

`POST /v1/zones/{id}:duplicate` takes new `labels` and a supported `primaryLanguage`, with the strong
`If-Match` of the current source. In Web, choose Duplicate layout for an active entry in My Zones, then
name the new Zone. The command checks Global creation authority and locks the source in the same command
partition. It requires current Zone read authority, an active source owner account and the ordinary owner
role on the source. The source must be active and readable, with neither a write fence nor a pending purge.

The copied layout keeps the Zone-local page IDs, paths and documents using Stack, Section, Columns, Heading,
Text and Slot, plus a disclosed header mode if present. A withheld part of a page or any other component
makes the layout ineligible. Copies start at revision 1 with a fresh ID, private visibility, empty scope
and mounts, and ordinary creator grants. Names come from the submitted fields. Introductions, presentation
media, source grants, history and other source state stay with the source. The new Zone uses the existing
creation receipt and event, with a request digest that includes the source ID and revision.

Every command uses the existing quoted `Idempotency-Key`, canonical request digest, receipted command,
CAS, session-token and outbox protocols. Exact replay returns the original status/body/ETag even when its
original If-Match is now old, after current actor and action admission. Reusing a key for a different
request gives 422 `idempotency_conflict`. Revoked or suspended replay is denied and writes nothing. Commit
resource/page changes, owner grants, receipt, write basis and outbox in ONE command partition; no source
owner's rows are mutated. Error paths leave no new revision, receipt or event.

## Public directory

Any number of Zones can help people discover works, people, other Zones or communities.
Readers can follow several views of the same catalogue and choose a Zone for each Browse link
in their [personal sidebar](../apps/web/src/shell/README.md#global-sidebar). An individual choice
only changes the link. It never changes the chosen site’s content or grants access.

Set `CATALOGUE_ZONE_ID` to a public Zone to host Browse by type on its home route. The deployment
must use distinct identities for each built-in directory. Conflicting bindings have no effect.
The `/discover` shortcut opens this Zone after a current public metadata read, or serves the
standalone index when no eligible binding exists. The Zone reader checks the exact admitted public
home again before displaying the catalogue. Subpages retain their own authored composition.

[Books is a Zone](book-discovery.md#visiting-the-books-zone) with a direct public entrance at
`/books`. With `BOOKS_ZONE_ID` set, the entrance resolves its current public identity and opens
its authored home. Losing that identity withholds the bound content. A direct shortcut never adds
a Zone to a reader’s follow list.

The default public directories have separate Zones and Realms homes at `/zones` and `/realms/directory`. Each shows the
first few entries from its own public window in the [featured carousel](../apps/web/src/discovery/featured-carousel.tsx).
The remaining cards follow in disclosure order. One entry needs no slide controls. An empty window
uses the native empty or continuation state. The homes keep their existing public visibility checks,
including for signed-in readers. The carousel neither reorders the results nor implies a ranking.

On those public directory pages, **All Zones** and **All Realms** open the full public catalogue
at `?view=all`. The sidebar’s **All Zones** belongs to the signed-in reader’s followed Zones.
Guests have no such sidebar item. A Zone language
or cursor and a Realm ranking also open the catalogue. Discover returns to the unfiltered home.
Direct visits retain these choices when redirected to the configured Zone identity. Only native listing
criteria reach each API. [Realm browsing](../apps/web/src/community/realm-discovery/README.md#public-directory)

`GET /v1/zones/directory?limit=&cursor=&primaryLanguage=` supplies the public `/zones` Web index. It applies the
anonymous `zone:read` decision, requires current public visibility and a readable name, and lists
Zones whose current home document can be opened without a source read. Deleted, unlisted, private
and withheld homes are excluded. The closed response is
`{ zones: [{ id, labels, primaryLanguage?, introductions?, sections }], next }`.
Label redaction and primary-language omission or withholding follow the native Zone shell. Web uses
the existing Zone name selection and links directly to the native Zone home.

The optional `primaryLanguage` filter accepts an exact supported UI locale. It matches the current
disclosed primary language stored in the published configuration. A translated name, a legacy name
fallback or a withheld language does not produce a match. The Web directory offers all languages
and individual primary languages. Choosing a language or clearing the filter starts at the first page.
The filter sits beside the results on both directory routes. The [GET field](../apps/web/src/search/get-choice-field.tsx)
offers the same languages before and after hydration. Without scripts, Apply submits the localized directory
address. A selection made while scripts load is applied when the field attaches. Later selections apply
immediately. Neither path reuses the previous listing cursor. A configured home can retain its independent
composition cursor. An empty language result offers all Zones. A sparse window keeps its continuation.

Owners can save optional `configuration.introductions` in the native create and configure commands.
In Web, open My Zones, select the Zone title, and use Directory introduction and its translation fields.
Saving uses the usual configuration revision. Clearing a field removes that translation.
It is a sparse map of UI locale keys to nonblank plain text, capped at 280 Unicode code points per
locale. The directory projects only disclosed values. A takedown of the map or one translation
removes the covered text. Older configurations remain readable without this field.

The directory can include up to three section links in home-document order. Each comes from a
top-level `Section` with a readable title and an explicit `moreRoute`. Its destination must appear in
the public navigation and open without source reads. Only the route and the disclosed localized
title are returned. A section link adds no source access.

The owner seeks a partial public index in ascending Zone ID order, with the primary language as
the leading key when requested. A page examines at most the
requested limit of candidates (default 12, maximum 24) plus one lookahead. It may return an empty
batch with a continuation. The sealed cursor binds the operation, limit, optional primary language
and ordering version. Delivery rechecks the current disclosed primary language on each matched candidate.
It advances past the last examined ID, including a candidate that no longer qualifies. Replays over
unchanged data are stable. Continuations read current authority, so a withdrawal applies immediately
and a newly discoverable ID behind the cursor appears on a new walk. Malformed or rebound tokens
return `400 invalid_cursor`; incompatible ordering versions return `409 stale_cursor`.

Web groups each name with its disclosed primary language, introduction and section links. A stale or
invalid listing cursor offers the first page in the same language and directory, without stale entries.
On a configured directory, changing the language or paging the directory keeps the current composition cursor
separate from the listing cursor. An already restarted composition drops its obsolete cursor.
Opening a Zone or one of its sections records the exact browser history entry and the Zone identity for focus
return. Back re-reads that directory window before restoring focus to its current linked title. If the row
is absent, focus goes to the directory heading when the directory remains available. Focus movement during
the read takes precedence. This applies to the direct and configured Zone directories.
Directory reads are read-only and non-cacheable. The seek is logarithmic in indexed Zones, with
bounded current head, owner Access and home-plan work per candidate. The directory never executes
the planned reads or grants access to a Zone or its sources.

## Shared page response and no-leak reads

### Web configuration interface

The signed-in configuration page is `/my/zones/{id}/edit`, with the existing Web locale prefix.
It reads the actual configuration and current resource actions independently of the My Zones list.
Available controls follow current `zone:configure` and `zone:publish` actions; owner metadata never supplies
authority. Missing, denied, session, unavailable and retry states retain the native outcome.
Unavailable action metadata disables writes and displays the API's status and problem code; a successful
configuration read alone never substitutes for current configure or publish authorization.

The kernel registers `semantic.zone` with the existing `viewerActions` protocol. Configuration reads,
configuration saves and publication declare their resource binding on the mounted routes, so the native
catalogue supplies `zone.get_configuration`, `zone.configure` and `zone.publish` from current Access grants.
The adapter reads only the requested current Zone keys and their native account fences in the request's
read snapshot. Active private heads retain a false public floor for explicit read grants; deleted, purged,
root-withheld, missing and inactive-owner heads are absent. Owner identity never grants an action, and no
source reads or source permissions are inferred from this metadata.

Show the saved name and visibility above the draft. Provide direct keyboard jumps to the page selector,
sources, save and visibility controls, and saved preview. Images and header settings open together under Pages.
Keep deletion and its consequences at the end, with Restore directly available after deletion.

The editor supports a primary name with optional translations, up to 16 pages sorted by primary route
including home, and each document through the common registry-derived Puck composition editor. Page appearance
uses the common root tokens. Navigation follows the sorted, currently disclosed configured routes. The reader
groups descendants under their shallowest admitted configured parent into a second level, without inventing
missing parents, and opens the active branch. This is not yet a separate editable navigation tree, taxonomy
or ordering store. The first route segment `subjects` remains reserved. Saved filters come from the actual
active definitions release and mounted Collection choices come from the current viewer's common Collection API,
including pagination. Existing unavailable selections remain identifiable and removable. Saving selects the
server's active compatible release. The editor does not submit a release pin.

For a book feature, search by title and choose a Work. Choose or change the optional Collection
from the public book directory, or paste its public link. Filter by the selected Work to narrow the
directory. Switching that filter starts at the first page and clears a pending choice. Cancelling leaves
the existing Collection in place. The public directory and title lookup use no private owner access.
The saved configuration keeps exact references. Expand **Identifiers** for manual correction. An
incomplete chapter pair or a repeated featured Work opens those fields for repair.

In **Edit page composition**, select a TypeList and open **List conditions**. Choose an item property
from the selected types’ released facets, then choose an exact Subject. For example, filter Games
by a distribution platform, Book works by the Light Novel form Concept, or editions by a publisher
Organization. The picker uses Search’s released target types. Only the chosen Subject ID enters the
statement. Opening the control again resolves current labels by ID. An unavailable label leaves the
selection intact for retry, replacement or removal.

Each addition requires another match alongside the existing criteria, list types and Zone sources.
Replace and Remove affect one direct, single-item condition at a time. Groups, multiple values, qualifiers
and other expressions remain in the advanced filter. A malformed expression must be corrected there
before adding a condition. Each choice is one undoable field edit. Save the configuration before
previewing it. Under **Saved lists and filters**, Edit returns to that block’s list conditions.

Edits live only in the mounted page. Save sends the full configuration and mount IDs with the opaque decimal
revision quoted in `If-Match` and a quoted idempotency key. It replaces the current head immediately, including
on public and unlisted Zones. The generic editor's publication callback has no Zone visibility semantics; the
resource form supplies Save. Visibility changes use the separate publish operation on that same saved head,
with a new CAS basis and key. Unsaved edits disable saved preview and visibility changes.

Errors preserve local edits. The editor re-reads the server before offering a mutation retry; a changed head or
412 requires an explicit reload/discard or reapply choice. Reapply keeps local edits against the newly read
revision and requires a separate Save. Exact unchanged retries retain their request key; changed bodies or
revision bases get new keys. Navigation away from dirty edits asks before discarding; closing or reloading the
document uses the browser's unsaved-changes prompt.

Saved preview posts only a route and reader languages to `zones/{id}:readPage` using the current viewer, and
passes the response to the existing Zone shell and common renderer. The guest check uses the ordinary
anonymous page reader without following continuations. Only its outcome reaches the editor.
Preview never submits the local document or uses configure authority as fallback read authority.
Missing, denied, preparing and source-runtime readiness responses remain real states with retry controls.
Open and Copy address the actual `/zones/{id}/{relativeRoute}` reader.
An unlisted link may be readable without signing in; visibility never grants mounted-source authority. Source
execution remains subject to the existing exposure boundary above.

`readPage` wraps the existing presentation result at the top level with `zone`, preserving `profile`,
`template`, `document`, `reads`, optional `subject` and `views`. It adds no page-specific data API. Configured
pages select `{scope:'route',key:primaryRoute}`. An alias request also returns its exact requested spelling
in `alias`. Metadata and navigation contain only primary paths. Page links and continuations use the primary
route. The `profile` field is the active common presentation digest captured
for that read. Subject targets first prove current Zone membership and subject readability, then resolve
the existing active type/base/generic profile and view. Membership is the deduplicated union of readable
saved scopes and readable mounted Collection members, never a promise that a related subject is eligible.
Invalid views give 400; an undefined valid view gives 404, as on the common page endpoint.

Use `planReads(platformRegistry, document, {subject,...})` and the existing
`services/kernel/src/presentation/reads.ts` `readPage`. Each descriptor dispatches to its actual owning
read with the original authorization/session credentials and languages, preserves its status/body and
merges returned session tokens using the common protocol. Search-backed lists must use the independently
specified Zone query restriction; they must not accidentally run a global TypeList query. Related attributes
retain their owning disclosure predicates; Zone membership does not authorize private relations, library
facts, reviews or Collection content. No cross-home SQL join or borrowed owner credentials is permitted.
Recheck current Zone visibility and each source's Access at disclosure, including a repeated identical
request after revocation. `Cache-Control: private, no-store` applies to all successful Zone reads; an ETag
is a write precondition, never a reason to skip current Access checks.

`ZonePublic` is also the shell in page results. Navigation is only the sorted configured `{route}` entries
that remain visible. Its labels come from the Zone's authored safe name map, not mounted Collection titles.
An owner can save `headerMode` through the ordinary configuration command. The value applies across that Zone's
pages and is disclosed with the public shell. `replace` is the default. `auto-hide` reveals the header on upward scroll.
The same command chooses or clears `avatarMediaId` and `headerArtworkMediaId` independently. A selected image
belongs to the Zone and its declared slot. The Web shell uses the artwork alongside the title and menu, and the
avatar as the browser tab icon and the shared search scope identity. Admitted route labels feed page
suggestions in the [shared search composer](../apps/web/src/search/README.md#page-presets). A catalogue
surface with an existing Search destination can also provide complete defaults for that destination.
Each public optional image describes one available derivative.
The media download rechecks the current selection and Zone reader access. [Media owner](../services/kernel/src/content/README.md#zone-presentation-media)
It has no owner ID, mounts, scope IDs, source names, private configured counts, total source counts,
configuration, deletion evidence or history. Readable Collection summaries appear only through the separate
Collection mount route, which omits unreadable entries entirely. Configuration response is authenticated
and contains the exact mounted IDs and documents for authorized maintenance. Public metadata has exactly
`ZonePublic` even for an owner; owner fields appear only in configuration, owned listing and mutation responses.

The public Zones and Realms directory experiences are ordinary public Zone homes. The Web deployment
binds each directory to its native Zone ID through `ZONES_DIRECTORY_ZONE_ID` and
`REALMS_DIRECTORY_ZONE_ID`. The bound Zone supplies the current name, avatar, URL and access
admission. Its home supplies the corresponding live public directory. A directory Zone can appear
in the configured guest sidebar and in an account's native Zone follows in the same way as other Zones.
Existing public directory URLs lead to the configured public Zone and keep their listing cursor or sort.
Catalogue Zones use ordinary authored Zone pages and their admitted sources.

Platform navigation provides Home and personal sections. The [Zone hero](../apps/web/src/shell/README.md#zone-navigation)
contains the local title, menu and admitted Zone actions. The name links home only when that route is disclosed.
Nested routes show links to disclosed parents. The same destinations remain available in the script-free menu.
An admitted document with no blocks has its own empty state. Missing, denied and unavailable reads
never borrow an earlier document, its navigation or its empty state. Published list choices and
classification refinements are ordinary links for the current native read. Changing a choice drops
the affected cursor. The [development previews](../apps/web/src/zones/previews/README.md) have
their own example data and local navigation.

Appearance is the EXISTING root `props.appearance` vocabulary: density `compact|comfortable`, radius
`sm|md|lg`, surface `flat|cards`, cover `portrait|square|landscape`, headingScale `md|lg`. The shell's effective
appearance is the home document's tokens overlaid by the selected document's tokens, per key. Omitted keys
stay omitted and use existing renderer defaults. Metadata uses home tokens. Do not invent a second set of
defaults or new colours/fonts. Subject template appearance overlays home tokens the same way. Appearance
changes mixed-list frames; subject headers retain semantic type frames and existing portrait/5:7 behavior.
Use the common safe href validator for existing LinkGrid links; there are no arbitrary URL configuration
fields, custom CSS, HTML, script, stylesheet, font, iframe or executable page hooks.

### Static configured-page runtime and Cost

`POST /v1/zones/{id}:readPage` currently completes admitted configured documents whose common `planReads`
plan contains no data reads, including empty documents. It uses the current caller's `zone:read`, never the
owner-only configuration HTTP route or `zone:configure`. Current eligibility, native Access at authoritative
T, the selected document, public shell and partition epoch/position are read in the same Zone-home
`REPEATABLE READ` snapshot. The response records that actual session observation without a synthetic
projection caught-up claim. The Zone connection is released before the common active-profile lookup.
The active immutable profile supplies the real digest; the template is `{scope:'route',key:relativeRoute}`.
The common read executor receives the empty plan and performs no subrequests. Languages retain common
validation and do not translate configured copy. Static pages require no preparation and return complete 200.

Unknown or withheld pages/documents return concealed 404. The copied document empties covered text and
omits covered appearance tokens; navigation and labels use the existing public shell withholding rules.
The selected document's safe appearance overlays the safe home appearance. Internal configuration, mounts,
scope and owner attribution do not cross this boundary. Valid-shaped unusable POST cursors fresh-start
under current authority; invalid query/body shapes remain 400 and GET cursors are unchanged.

Cost: this path prepares the existing anchored Zone eligibility/Access evidence, then reads the exact
`(route,zone_id)` head, current native Access evidence and the one Zone partition observation. Eligibility
verification uses the same exact head key. There are no source, subject, Collection, history or owner-list
reads. The in-memory route selection and navigation visit at most 16 admitted pages; each document retains
the existing 65,536 canonical UTF-8 byte, 256-node and depth-8 limits. Only the selected document is copied
and redacted. After release, the existing Global active-profile index reads its newest activation and, on
an immutable-cache miss, the exact digest body (existing 1,048,576-byte / 128-template admission). Point
rows and statements are independent of unrelated Zones/history; index buffers follow index depth. The
common plan executes zero distinct data reads and zero output slots, within the existing 16/128 bounds.
The request's native deadline also bounds the Zone snapshot's statements and is checked around profile
lookup and response construction. This adds no query budget, projection or maintenance work.

Subject targets and configured documents requiring data first require native `zone_sources` admission
after current Zone readability: ungranted callers receive `403 platform_closed`. The mounted composition now
uses the actual same Search service and native Collection/canonical providers. Original saved scopes retain their
release pin; mounted Sources require current native authorization. The union settles only completely discovered
covered ranges and retains actual unfinished owner progress. A MemberSource is intersected with this union.
Direct targets require current native membership before the common Subject/type/view reader; a source-free direct
target is concealed 404. No Source ID, Zone ownership or exposure grant supplies membership.

Name and public Collection-count TypeLists use [native ordered preparation](../services/kernel/src/search/scope-source.ts)
and `orderedPrefix`. Preserve native order and work receipts. Missing source metadata or privacy evidence
still requires a retryable 503. See [runtime dependencies](../services/kernel/src/zones/README.md#owner-dependencies-and-verification-boundary).

Real bounded advancing work retains disposable locators and returns private/no-store `202 {next}`; complete pages
return 200. Native unavailability or impossible/no-progress work returns 503 with Retry-After and no partial document
or replacement cursor. `zones.page_preparation` is bounded derived work, separate from the existing authoritative
Zone head. Configuration/lifecycle updates invalidate it in the owning transaction. Cursor encryption uses the
existing Accounts search profile and current authorization on every request. This establishes composition code,
not native six-surface, Source publication, physical/growth, GET-list or account/lifecycle completion.

### Retained preparation and current query safety

A common page combines admitted direct catalogue/owner or prepared public/owner plans and has aggregate admission
within 16 distinct reads and 128 TOTAL output slots. These prose names select no executable discriminants. Direct
execution needs a page-derived bound including engine work; otherwise use bounded retained preparation with finite
progress/quota/expiry on existing infrastructure, or reject 422 before enumeration. A LIMIT or timeout is no proof.
Sparse matches must yield useful pages after finite preparation, not repeated final-leaf replay.

POST keeps optional opaque cursor query and existing Search profile for every viewer, stable request binding,
mutable encrypted basis, exact native tuple types and fresh current authorization on unusable valid-shaped progress.
`200` is the complete common page plus shell; `202 {next}` is explicit preparation with private/no-store; `503`
Problem + Retry-After without cursor is unavailable/no progress. No partial document. Web follows at most four 202
steps then renders a private/no-store preparing page retaining continuation. A 202 is not empty successful output,
cached authority, per-leaf verdicts or a client result vector. GET keeps its default profile. No schema, status/body
or codec change is selected here.

A configured route containing one admitted list can carry its current route and cursor into a scoped Subject
link. The Subject shell offers the return while that route is disclosed in the same Zone and locale. Configured
POST pages retain the delivered window's native locators and continuation in the existing preparation slot.
Web preserves the opening cursor in the list URL while it follows preparation internally. Reopening the
retained cursor rereads those locators under current Zone, source, membership and Subject authority. It preserves
the successor frontier and returns the same continuation or terminal null. The preparation store has 32 keyed
slots per viewer and Zone, with a 1 MiB position limit per slot. A completed replay entry keeps the native
locators, the opening coordinates and the opaque successor in that same budget.

If the retained window no longer matches current source or membership evidence, the replay returns readiness
without a document or continuation. Older, evicted or otherwise unusable valid-shaped POST cursors start a
fresh authorized page under the configured restart policy. When the Kernel rejects an opening cursor,
drop it from subsequent return links. Preserve the configured route, locale, selection and focus.
Keep replacement preparation cursors internal, including across a manual retry. Count a list as restored
only after it returns the same admitted window. GET Subject-list replay has its
[own contract](zone-membership.md#adopted-subject-get-continuation-and-preparation).

To verify exact return, use one admitted `Members` slot with page size one and three distinct native Subjects.
Read the second page, reopen its delivered locator after visiting a member, compare the exact member ID, and
then use the successor to reach the third page. Repeat with a terminal second page and check current denial
after source or Zone disclosure changes. The configured page issues one shared continuation across its unfinished
slots.

Current original AND terminal Access/eligibility, source consent, foreign targets and tuple fences remain required
for everything disclosed, including exclusion/order/source metadata/cursors. Query-level privacy invalidation and
acknowledgement is additionally required: local reductions invalidate public use in their authoritative transaction;
foreign source-fence/target/consent/Collection reductions invalidate affected use immediately. Acknowledgement covers
actual refresh-visible repair INCLUDING dependent foreign repair. Observe safety before execution and revalidate
before disclosure. Missing/pending/unsafe/changed acknowledgement means preparing/readiness. A withheld harem tag
must not affect NOT harem exclusion or order; returned-ID checks and omitted counts alone are insufficient. Normal
checkpoints, local securityRevision or complete ordinary generations cannot certify query privacy. This abstract
seam selects no safety-token store, global sweep or new permission authority, and current ports remain incomplete.
Unsafe engine totals/facet counts over unchecked populations are omitted, without approximate/as_of or zero/row-length
fallback.

Ordinary catalogue edits become filterable within 60 seconds in healthy operation; over five minutes of actual
source-to-searchable lag gives readiness. Engine refresh alone is insufficient. Privacy reductions apply immediately
and owner writes appear on the owner's next read. Canonical lists use maintained canonical-ID indexes and unique
prepared rows. Lists prepare while the shared identity epoch is pending and cursors restart after epoch changes;
no request-time exhaustive alias/home sweep. Group admission is at most 4,096 originals before effects, with only
direct published redirects to active terminals. Original/terminal disclosure and stored personal occurrences remain.

The [shared acceptance matrix](filtered-lists.md#shared-acceptance-matrix) requires harem light novels, Book wordCount

> 1,000,000 and combined across public Zone/Collection and own library without/with own state, all Collection kinds,
> visibilities and mounts. Preserve exact-threshold/absent exclusions, qualifier/unit and compact/expanded conformance,
> two-release pins, real shared Search runtime, canonical cross-page ordering, current grant/source/fact revocation,
> paused-indexer NOT/order/count readiness through local AND foreign repair, native cursor restart/session/cache and
> full persona/API/default/growth requirements. Old SAME256, final-replay, alias-window and home-certificate remedies
> are superseded evidence; this prose proves no native acceptance.

## Deletion, restoration, withholding and durable cleanup

Delete is soft deletion at authoritative time T: retain the original visibility, set restore_until to T+30 days, suppress public page/metadata reads, remove discovery eligibility and leave tombstones in referring systems. Inside the window, only the current owner may read the deleted listing/configuration; read/configure grants alone do not bypass deletion. Delete never removes a mounted Collection, catalogue subject or grant in another resource. Restore requires the current owner role and zone:restore strictly before the original deadline; at the deadline it returns 409 even if cleanup has not run. It preserves configuration, prior visibility and current withholding, never releases a takedown, and unknown/purged resources return 404. Holds do not extend restoreUntil. A restore committed before first destructive CAS cancels deletion-bound work. Once destructive work wins, its CAS advances the Zone revision/lifecycle revision and enters purge_pending. Account erasure is terminal immediately and has no individual restore period.

Decision: Keep Zone acceptance in the existing native membership, routed page, lifecycle and Semantic erasure journeys; the native coverage already exercises common Collection and saved-scope unions, current viewer admission, direct targets and complete cursor paging, while the two Web lifecycle mapping tests remain the Web boundary.

The committed access.erasure barrier makes private Zone payload eligible immediately, including an individually deleted Zone inside its window; account deletion ends owner restore authority. The consumer uses primary-owner metadata, terminal account state and the committed barrier, not creator privilege or an event alone. Access confirmation does not wait for physical cleanup. Public/unlisted-ever Zones retain a nonpersonal tombstone; always-private rows are removed only after children and protection settle. No ownerless-read exception is added for an active account-retained public Zone.

Takedown withholds only the least necessary original at structurally interpreted RFC 6901 pointers. Covered originals survive ordinary expiry, early privacy and account cleanup, with version-specific array reversal locators retained. Editing rebinds protected originals to the edited configuration; it never guesses a replacement location. Named release removes only its own coverage. Holds block every destructive branch. A takedown uses 1–16 unique pointers into existing configuration fields, validated against the admitted revision and field type before commit. Covered text renders as safe empty text; a covered page/document is omitted and answers 404; a covered label is omitted. Other fields remain readable, and ordinary grants never reveal the retained original. Releasing the same pointers removes only those decisions. Takedown keeps active/deleted state and the existing deletion clock unchanged, creates no destructive work or 30-day clock, and never releases a source fence owned by another module. Events and audit keep IDs and decisions only; restricted evidence retains protected originals and exact reversal locators. Platform intent is committed separately from ordinary delete, with holds rechecked before every destructive batch.

Decision: `POST /v1/zones/{id}:takedown` and `:releaseTakedown` take `{ pointers }` (1–16 unique RFC 6901 pointers, each resolving in the current configuration or mounts at commit) under `moderation:takedown` on Global Context. They change only withholding decisions and the revision: state, visibility and the deletion clock stay. A takedown of an existing decision and a release of a missing one are 409. Each decision is stored in `zones.zone.withholding` with its identity chain (object keys, Zone-local page IDs, composition node ids, mount ids or scope values, or an exact index for an element without identity) and the revision it binds at. A configuration edit resolves every chain in the same transaction: a live decision follows its element when the element moves; when the element is removed, or its covered value changes, the superseded original is kept under the non-pointer `custody` key with its revision and pointer. Nothing is guessed: an unresolved chain leaves no live decision behind. Only live decisions drive read filters, and no read returns custody. While a live decision exists, only the Zone owner reads the configuration; other configure grants get 403. Ordinary expiry stays blocked while withholding is non-empty; early privacy and legal-order Platform `:purge` commit intent, and `:hold`/`:releaseHold` gate the bounded `purgeZonePage` worker.

Decision: Zone owner mutations and Platform moderation/cleanup name their Access resource type on a resource page (`semantic.zone` or `semantic.context`). `moderation:takedown` is also a Realm action, so a point Resource cannot infer a unique type and would treat Global Context as `community.realm`.

### Zone cleanup authority and protection

Zone cleanup requires a Zone-only admitted operand, distinct from the unchanged ordinary RecordPurgeAuthority. Its common binding includes the committed intent/barrier, original home and epoch, Zone revision and lifecycle revision, deletion generation, durable progress, and protection revision. Proposed prepareZoneCleanup and lockZoneCleanup interfaces are not delivered callable exports.

The operand has four branches: ordinary expiry uses the real committed ordinary deletion; early_privacy uses committed Platform intent on a deleted Zone; legal_order uses explicit intent plus a Content-admitted exact Zone/generation/scope/decision reference; terminal_account uses the committed access.erasure identity and barrier, terminal account state, and captured primary-owner evidence. An event, reason string, timestamp or asserted type cannot authorize cleanup. The ordinary authority remains ordinary-only; it grants none of the other branches.

All protection, intent, configuration, account and payload-copy writers lock the exact Zone parent before child rows, including insertion of an absent decision. Hold head, protection, source and copy fences stay locked through destructive COMMIT or ROLLBACK. Recheck current authorization on retry. An already accepted receiving effect pins its source until native release; protection completes after that release while preserving original command custody. This extends existing Zone branch validation and committed completion verification, without creating a protocol, scheduler, receipt family, Source, custodian or foreign-home scope.

Own CAS advances expected progress. Active legal cleanup receives its own generation. The first destructive CAS fences writers, enters purge_pending and preserves deletion identity. Restore that wins before it cancels deletion-bound work; restore never moves the original 30-day deadline. Always-private Zone rows are removed only after children and protection settle; no unbounded cascade or resurrection is allowed. Closed minimal source identity remains after always-private payload removal.

### Bounded cleanup and completion

One invocation selects K+1 raw ordered keys before eligibility or hold filtering, with K=1–100; it processes at most K and retains the lookahead without effects. Keyed durable wakeups avoid wrapping over held populations. Keep separate history, physical-copy, grant and preparation cursors. Share at most 16 payload targets, four history members and one physical copy across the whole invocation, not per selected key.

Proposed internal byte admission is 1,024 bytes per raw key descriptor, 4,096 per control/progress row and 2,097,152 canonical UTF-8 bytes for one selected current/history payload unit. These are work allowances, not accepted-input caps. Oversized historical material is paged by its custodian. Coverage adds at most 16 × (D+1) indexed existence probes for maximum admitted pointer-token depth D, reserved before effects. Derive BEGIN, settings, COMMIT/ROLLBACK, callbacks, triggers, constraints, empty seeks, authorization, replay, progress, receipt/outbox, rows, points, statements, UTF-8 bytes and engine requests separately; failed attempts remain charged. No complete path price or native pass is established by these reservations.

Completion requires closed source inventory, actual minimized copies, released receiving holds and resolved late effects. Empty traversal is not completion. Public-ever deleted Zones retain only nonpersonal ID/type, revision, deletion/tombstone state and relation/count skeleton; always-private rows disappear after child/protection settlement. Backup expiry is separate. Active account-retained public readability remains an owner policy dependency; add no ownerless-read exception.

### Storage seams and owner responsibilities

The authoritative row remains zones.zone. resource-store.ts owns its SQL: readZoneHead, lockZoneHead and compareAndSetZone bind resource and lifecycle revisions in the surrounding native command. Ordinary mutations retain independent withholding, hold and write-fence evidence. Account-erasure Zone payload and ordinary retention's final purged marker go through this writer; a live hold defers the erasure locator. The current ordinary RecordPurgeAuthority predicate and candidate/Context consumers remain unchanged.

Access owns paged resource-grant minimization; Content owns committed order scope and exact reversal evidence; History owns Zone receipt/outbox/work dispositions and physical closure; Accounts supplies the committed terminal barrier, captured owner evidence and its copy minimization. Each exact receiving interface remains pending delivery. Minimize configuration/history/mount/owner/preparation copies through their owners; keep protected originals and reversal locators until their disposition commits. Replay must not restore payload or reveal old receipt responses. No retention or account completion is inferred from an empty cursor or receipt status. Backup expiry remains separate.

Register Zone lifecycle events through the existing event composition with only ID, revision and needed decision metadata; never owner links or payload. Do not emit a second event on replay or enqueue destructive work on takedown. Owned-resource indexes and cursors remain keyed by Zone home/owner and current security evidence; attribution alone is not authority. Read and preparation bounds follow [Filtered lists](filtered-lists.md#cost): at most 16 shared reads and 128 output slots, with separate current probes for up to 16 scopes and 16 mounts.

Cleanup growth still requires native two-connection COMMIT/ROLLBACK schedules and fixed selected-work growth across 64/512/4096 unrelated Zones and independently growing histories, copies, viewers, preparation and grants. Those outcomes remain unproved by this adoption. The relevant general owner contracts are [Deletion](deletion.md), [semantic deletion](../services/kernel/src/semantic/deletion-contract.md#ordinary-owner-issued-purge-authority) and [History](../services/kernel/src/history/README.md).
