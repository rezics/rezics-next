# Zone discovery home

These are development-only examples. See [discovery sources](../../../../../docs/capabilities/zones/zone-sections.md#discovery-sources)
for the distinction between a tag, a category, a curated list and a computed ranking.
The [Books inventory](../../../../../docs/capabilities/catalogue/book-discovery.md#capability-inventory) maps each region to
its native dependencies and acceptance.

Software, Games, Zones and Realms share one discovery home. Sample data supplies the featured
carousel, daily pick, catalogue link, ranked lists, category shelves and both feature sections. The first
tab group defaults to Trending and also includes Popular, New and Updated. Each tab keeps its authored order
and links to the full sample route. Software uses a paged grid with two columns in narrow containers, three in
wide containers, and at most three rows. Its ranked and collection tabs keep their selection and page in
independent URL parameters.

Games opens the featured game, daily pick and ranked or listed games as local editorial reads.
The authored collection remains available from the game. A catalogue return restores its filters,
page and focused row only when that window includes the game. A home return restores the selected
slide or exact shelf item. These fixtures grant no access to configured Zone Subjects.

The Zone name returns to the localized preview home. A local shelf visit carries the supported home
selections and its return anchor through filtering, clearing and paging. Back to home focuses that
shelf. Catalogue keywords, sort and paging stay in the catalogue. Cross-Zone links use only the
destination's parameters. The most specific matching menu link marks the current page. Only
in-place switches use tabs. Ordinary links reach the same selections before hydration. The application
preview route stays development-only and excluded from indexing.

Books uses the shared carousel with a standalone portrait cover beside the title, author and synopsis at phone
and desktop widths. Its catalogue shortcut leads to All Books. Both discovery and completed tabs show
one two-row preview without paging controls. The document owns vertical scrolling. Titles show up to
two lines and retain their full accessible names. Covers remain up to 7 rem wide.
The “Browse by topic” carousel mixes sample tags and genres. Local arrays determine the sequence,
book counts and first available covers. The two themed lists and reading sections have authored notes.
The reusable [`BookCard`](../../books/book-card.tsx) keeps a 5:7 cover frame in both tiles and compact
reading rows. Scoped work visits return to the issuing list or home section. The preview catalogue
uses the shared filter form, numbered navigation and result window. The preview supplies the normalized selection and return fragment.

On the other four homes, category shelves and the split feature show up to six items. At wide widths
the split feature places its heading and action next to two columns of cards. The collection feature
centres its heading above its own tabs and grid of up to twelve items. Software features mobile apps and gaming tools. Games features handheld
games and play styles. Zones features reading and topic collections. Realms features maker communities and
interest groups. Their home shelves use [Discovery Card](../../discovery/discovery-card.mdx) for the title link,
summary and focus treatment. Realm previews still supply the shared Avatar as their decorative visual. [Flathub home](https://flathub.org/en)

Each sample sets light and dark palettes for the whole shell content pane, including the space outside
the centred grid. Narrow layouts put the catalogue shortcut before the daily pick. Wide layouts
place both beside the featured work. Keyboards can reach each item in reading order with visible
focus. Rules separate adjacent works without adding another background to each row.
The shell header and left rail use the existing site palette. [Reddit community](https://www.reddit.com/r/SoraNoOtoshimono/)

The [Books preview](books.tsx) pairs four sourced classics with [23 fictional works](books-fixtures.ts).
Eight identities come from the shared collection showcase, including the long family chronicle and a record
without an author or cover. The other fifteen share authors and settings with those books. Works without
art use the shared cover placeholder keyed by Subject ID. The catalogue has two full pages of twelve and a
final page of three. Each title opens its own Book overview.

The fictional works supply discovery rankings by weekly reader growth, weekly readers, listing date and
latest chapter release. Six serials are ongoing. Two recent chapters of the same ferry story open separately
in Latest Chapters and give the work one entry in Updated. A bonus chapter brings Night Trains back to
Updated while preserving its original completion date. Sixteen completed serials fill two rows at the
widest setting, ordered by completion date, rating or weekly readers. The topic carousel, reading guides,
themed lists and reader reviews refer to the same catalogue.

The other discovery homes use fictional fixtures. All run inside the Web application shell on development-only
preview routes. Each discovery site opens with a signed-in reader and offers a separate Guest visit.
[Zones](../../stories/zones/discovery/zones.stories.tsx) and [Realms](../../stories/zones/discovery/realms.stories.tsx)
lead with Home and Catalogue alongside Software. Editorial Settings changes the sample for the current visit.

Public Home and All Zones or All Realms exercise the [native discovery and catalogue routes](../../../../../docs/capabilities/zones/README.md#public-directory)
using isolated responses. These routes have no dependency on the illustrative rankings and topic collections.
Each site keeps its direct-route, continuation and recovery examples alongside its public home.

The [Visual novels preview](../../stories/zones/source-previews/zones-candidate-visual-novel.stories.tsx)
uses the same Game Subject as the [Games preview](../../stories/zones/discovery/game.stories.tsx).
The configured starter selects the visual novel genre for works and the corresponding releases for its
second page. The sparse release story keeps the next window reachable when a candidate page has no
currently visible matches.

## Creative assets

Open [Assets](../../stories/zones/discovery/assets.stories.tsx) or
`/{locale}/zones/preview/assets` on a development server. The [seeded population](asset-fixtures/README.md)
adds themed sets, tasks, recent work, creator pages and version-specific local bookmarks.
The [configured example](../../stories/zones/examples/assets.stories.tsx) exercises the saved
Zone starter separately. Both use the same category navigation, matching, results and filters.
The [Fab catalogue](https://www.fab.com/?lang=en), [tool channel](https://www.fab.com/channels/unreal-engine)
and [creator page](https://www.fab.com/sellers/ithappy) informed the separation of navigation,
current selection and version decisions. All example data stays local.

## Navigation

The [Zone sidebar](../zone-sidebar.tsx) projects grouped destinations into the workspace rail
or a dedicated drawer. Return links stay at the top. A platform choice inside a task or genre
keeps the current catalogue, term and sort. Previews supply their own catalogue links and use
the compact replacement header. Configured Zones supply admitted route links and choose
compact replacement or scroll auto-hide through their configuration.

The first toolbar link shows a localized count for the registered catalogue. Books counts distinct work
Subjects in All Books (`works`), excluding editions and chapter releases. Software counts applications in
All Applications (`tools`). Games counts games in All Games (`games`). Zones and Realms count their respective
entries in All Zones and All Realms (`directory`). A game promoted on Software belongs to the Games catalogue.

Register the complete local array with `sampleCataloguePage`. It deduplicates the rows before filtering or
pagination so the counter and result pages share one population. The link starts at the first page without
filters, sort, shelf or tab state. Omit the count when the target is missing, scoped or unverified. An empty
registered catalogue can show zero. Editorial changes to a home shelf do not affect the total.

## Software feature media

Flathub's home joins its scheduled selection to the software's AppStream metadata. The banner uses the
first screenshot and the app's declared primary colour for the active appearance. It chooses text colour
from the resulting background. [Banner source](https://github.com/flathub-infra/website/blob/65ebc3f5914fe2154bd146c1e791aff1cf56722d/frontend/src/components/application/HeroBanner.tsx)
and [AppStream branding guidance](https://docs.flathub.org/docs/for-app-authors/metainfo-guidelines#brand-color).

The primary checkout retains a reference clone in `.reference/zones/flathub-website` at
`65ebc3f5914fe2154bd146c1e791aff1cf56722d` under the upstream
[Apache-2.0 licence](https://github.com/flathub-infra/website/blob/65ebc3f5914fe2154bd146c1e791aff1cf56722d/LICENSE).

For a native REZICS implementation, the Software module owns the ordered preview gallery and optional
light, dark and shared primary colour values. For selected readable software IDs, its presentation read
should return the authorized media summary of the first gallery slot and those primary colours. Resolve
the first slot against current Content media authority, and return no preview if the slot is empty,
withheld or unavailable. Reordering the gallery changes the banner on the next read. A selected colour
comes from the current scheme, then the shared value, then the Zone theme. The renderer derives readable
text from the chosen background. One bounded read for the selected IDs can reuse Content's media variants.

The current Zone page response returns its document and admitted reads. The native subject summary offers
one cover and has no ordered preview gallery or software primary colours. The Software story exercises
these proposed inputs with its first-slot, second-slot and empty-gallery fixtures. The promotion opens the
desktop scope in Software until a verified REZICS Desktop destination is available.

## Adoption and remaining callers

| Reader task                                                      | Current entry points and implementation                                                                                                                                                                                                                                             | Adoption order and owner                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browse related pages in a Zone                                   | The real `/zones/:id` and `/zones/:id/*` routes use `ZoneShell`. Anime, Manga, Books, Games and Visual novels candidate stories exercise those routes with development fixtures. All five editorial previews and the contribution provenance story now use the same secondary navigation renderer. | Landed in this batch. The shell module owns presentation modes and the responsive menu. Module 03 supplies destinations, grouping and return context.                                                                                                                   |
| Browse and open a recommended entry                              | Editorial Games, Software, Zones and Realms use the row from `DiscoveryCard`. The native Zone directory and admitted Zone directory role use the tile. The native Realm directory and Search use the same row through `RealmDiscoverySection`.                                      | Landed in this batch. Home shelves keep their authored order and scoped sample links. The public directories keep their own filters, destinations, empty responses and continuation. The featured gallery and daily pick have separate media and description contracts. |
| Explore a themed Book selection                                  | `SampleBookCard` adapts the sample work to `BookCard` on ranked tabs, topic results, the themed home selection and compact reading notes. The public `/books` mounts `BookCataloguePage`. The Books candidate Zone uses the configured renderer and its admitted catalogue.         | The editorial tabs use `DiscoveryGrid`. The native publication shelf uses the shared `CoverRow` (module 01). Books supplies the ordered records and scoped destinations.                                                                                                |
| Refine or continue a catalogue                                   | Configured Anime and Manga homes author several scoped `TypeList` sections. Configured Games uses `TypeList` on its home; add-ons and releases are authored guides. The editorial `SampleCataloguePage` and `SampleEntries` filter bounded fixture arrays in development.           | Module 04 owns the shared filter form, result window and numbered navigation used by previews. Configured Zone and directory routes keep their authorized result windows, retry and opaque continuation. Module 03 owns the preview selection and return fragments.     |
| Move from a Realm or Space home to works, boards or publications | Both `/realms/:id` and `/spaces/:address` use `RealmPage`, with a shared Realm header, linked page views, scoped Catalogue and native shelves. A Realm with a canonical Space address may redirect to that route.                                                                   | The Home feed links to admitted discussions. Categories and Publications retain their own native cursor and focus return, and the Catalogue view opens the scoped works. Search (module 04) owns the scoped results page.                                            |

## Editorial settings stories

The Books, Games, Software and Zones directory editorial stories open with the same data as their reader
stories. Settings can change the featured carousel, daily picks, home shelves, navigation and curated pages.
The settings preview follows the ordinary sample routes and uses the same renderer in the Web shell.
Each save belongs to the current Storybook visit. Catalogue facts and artwork come from the source fixtures.
The editor can reorder sample result arrays. In Books, changing a category's preview works does not
rewrite its destination list. Use the [native configuration requirements](../../../../../docs/capabilities/catalogue/book-discovery-queries.md#a-bounded-native-page)
when connecting these controls to saved Zones.
The shared configuration editor continues to own settings for Zones built from native composition blocks.
