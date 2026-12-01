# Zone discovery home

Software, Games, Zones and Realms share one discovery home. The Zone definition supplies the featured
carousel, daily pick, catalogue link, ranked lists, topic shelves and both feature sections. The first
tab group defaults to Trending and also includes Popular, New and Updated. Each tab shows twelve
items in its own authored fixture order and opens that list's full sample route. The tab selection and
the collection selection are independent URL parameters.

Books shares the lead and tab structure. Its catalogue shortcut leads to All Books, and the four tabs show portrait
carousels. Below the tabs, compact topic links open scoped catalogues, a themed selection pairs three covers with its
editorial rationale, and the reading sections distinguish chapter entry notes from the classics guide. The reusable
[`BookCard`](../../books/book-card.tsx) keeps a 5:7 cover frame in both tiles and compact reading rows. Scoped work visits
return to the issuing list or home section.

Topic shelves and the split feature show six items. At wide widths the split feature places its heading
and action next to two columns of cards. The collection feature centres its heading above its own tabs
and grid of up to twelve items. Software features mobile apps and gaming tools. Games features handheld
games and play styles. Zones features reading and topic collections. Realms features maker communities and
interest groups, using the shared Avatar for its card identities. [Flathub home](https://flathub.org/en)

Each sample sets light and dark palettes for the whole shell content pane, including the space outside
the centred grid. Cards have their own surface fill and use focus outlines for keyboard navigation.
The shell header and left rail use the existing site palette. [Reddit community](https://www.reddit.com/r/SoraNoOtoshimono/)

The Books preview uses sourced classic works. The other discovery homes use fictional fixtures. All run inside the Web
application shell on development-only preview routes. The Zone Directory and Realm Directory stories also exercise
the installed directory reads in their Public Home and Catalogue cases.

## Navigation

Discovery Zones use `ZoneDiscoveryNavigation` for a persistent row of browse groups below the measured
application toolbar. Configured Zones with a masthead use the shell's compact replacement or scroll auto-hide mode,
as selected in their configuration. Use the discovery row for catalogue browsing across related scopes.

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
