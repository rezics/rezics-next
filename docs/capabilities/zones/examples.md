# Configure a themed Zone

[Zone setup](configuration.md) · [Source admission](README.md#public-exposure-boundary)
· [Sections and predicates](zone-sections.md)

## Recreating the configured examples

Open **Zones / Examples** in Web Storybook. Each site uses the application reader, the same
[fictional catalogue](../../../apps/web/src/kernel/fixtures/zone-catalogue.ts) and artwork on R2. Store links
use reserved example domains. Viewing a story never places an order.

| Story                                                                                                 | Entry point                                  | Follow through                                                                |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------- |
| [Tidepool Games](../../../apps/web/src/stories/zones/examples/platform-index.stories.tsx)                | `zones-examples-platform-index--store`       | Change sort and release year, open Kite Courier and inspect both stores.      |
| [Light novels](../../../apps/web/src/stories/zones/examples/light-novels.stories.tsx)                    | `zones-examples-light-novels--home`          | Browse across bookshops, narrow by motif, then follow the series spotlight.   |
| [Last Post at Rainfall Station](../../../apps/web/src/stories/zones/examples/series-special.stories.tsx) | `zones-examples-series-special--series-home` | Read the sample, open volume three and choose a store, or follow a character. |
| [Night Mail](../../../apps/web/src/stories/zones/examples/topic-encyclopedia.stories.tsx)                | `zones-examples-topic-encyclopedia--home`    | Follow a messenger from a novel to a glossary term to a game.                 |

To reuse an example, create a private Zone and supply IDs from the intended catalogue to its
configuration function. Save the configuration and any Collection IDs with the ordinary configure
command. Use unprefixed internal paths in authored link grids. The reader adds the active locale once.
Supply artwork and translations for the intended audience. Use saved preview to confirm each
destination under current source access. Production exposure is a separate decision.

### Index a store or imprint

Use [catalogueIndexZoneConfiguration](../../../apps/web/src/kernel/fixtures/configured-zones/catalogue-index.ts) with
`{ zoneId, source, labels, features, sinceYear }`. Leave mounts empty. These two choices of `source` use the
same layout, navigation, date refinements and sorting.

| Index      | Saved scope     | List type          | Property               | Subject ID |
| ---------- | --------------- | ------------------ | ---------------------- | ---------- |
| Game store | `game/all`      | `schema:VideoGame` | `rezics:distributedOn` | Platform   |
| Publisher  | `book/editions` | `bf:Instance`      | `schema:publisher`     | Publisher  |

For example, the store uses the following source.

```ts
const source = {
  scope: 'game/all',
  type: 'schema:VideoGame',
  property: 'rezics:distributedOn',
  subjectId: platformSubjectId,
} as const;
```

Set `sinceYear: 2025` to include the example’s two recent-release pages. Leave it out when the chosen
type has no publication year facet. A music shop can use `catalogue/music` with `schema:MusicAlbum`,
and a software store can use `catalogue/software` with `schema:SoftwareApplication`.

Each TypeList adds a statement condition on the exact Subject ID. The name and Collection-count views
each have a matching view for games released since 2025. On the full Titles page
(`zones-examples-platform-index--list-tabs`), choose **Most collected** in **All titles**.
Only the order changes. Open Kite Courier and return to the same row in that order.
Kite Courier has two listings and appears once. Drift Almanac is available only on the other store.
Follow **About the platform** to see the operator, browse the same public listings in Search or find
the desktop client. The client uses its own association and stays out of the game list.
Drift Almanac remains a member of `game/all`. Use a narrower saved scope or curated
Collection when direct Subject visits must also be constrained.

A publisher can place links to separate series or event Zones in `features` using their own `{ label, zoneId }`.
The linked Zones keep their respective owners, permissions and scopes. Curation never confers seller or
payment authority. Record a publisher credit and a distribution listing separately at their actual grains.

### Classify light novels

[lightNovelZoneConfiguration](../../../apps/web/src/kernel/fixtures/configured-zones/light-novels.ts) uses `book/all` with
a `ListTabs` group. All four lists require `wdt:P7937` pointing to the selected literary form Concept.
Narrow the new-release list by publication year, rank the whole set by public collections, or add a
`schema:keywords` motif. Reader-selected terms refine the fixed condition. The illustration handbook
shares a shop and title words with the novels but lacks the literary form. A standalone novel and
several volumes from a different shop qualify. The spotlight is a link to another Zone.

### Launch a single series

Use [seriesSpecialZoneConfiguration](../../../apps/web/src/kernel/fixtures/configured-zones/series-special.ts) with
`{ zoneId, latestVolumeSubjectId, characterSubjectIds }`. The two character IDs follow
[the cast order](../../../apps/web/src/kernel/fixtures/configured-zones/rainfall-station.ts) and open their encyclopedia pages.
Mount one readable Collection containing the three volume Subjects and companion manga. Leave saved
scopes empty to keep membership within the Collection. The featured BookEditorial card on the home
and sample pages uses the same exact volume ID as the purchase shortcut. Before a volume is selected,
the page previews the backlist. The volumes and manga pages constrain the same Collection by type.

Japanese is the primary language of this example. Open the excerpt in another available language and
follow the volume to its scoped Subject. That Subject supplies [Buy](../economy/commerce.md#subject-purchase-entry).
The Zone does not carry prices, seller credentials or purchasing permissions.

### Publish a thematic fan encyclopedia

[topicEncyclopediaConfiguration](../../../apps/web/src/kernel/fixtures/configured-zones/topic-encyclopedia.ts) combines book,
manga, game, character and concept scopes. The work and character indexes select shared
`schema:keywords` Concepts. On Home, switch from **Messengers** to **Ghost guides** to see Ren Shigure.
The mixed Works list and glossary stay visible. The glossary selects terms in one `skos:inScheme` vocabulary. A local essay
compares railway stations across works. Follow Mio Asanagi from the series feature or the character
index to the same Subject. Her Messenger tag also leads to the pilot Sora Nagi and Kite Courier.
The work, character and term keep their own labels, descriptions, citations and relationships. Only
the community's introductions, article and choice of lists live in the Zone.

## Build a history or a story timeline

Use the [timeline settings](configuration.md#add-an-event-timeline) in the Zone editor or
supply the same configuration with [eventTimelineZoneConfiguration](../../../apps/web/src/kernel/fixtures/configured-zones/event-timelines.ts).
The [two examples](../../../apps/web/src/kernel/fake/zone-candidates/events/configuration.ts)
supply a static introduction and two addressable pages per Zone.

| Example | Reader | Owner |
| --- | --- | --- |
| History of mathematics | `zones-discovery-mathematics--home` and `zones-discovery-mathematics--fermat` | `pages-community-zone-configuration--mathematics-timeline` |
| A Certain Magical Index | `zones-encyclopedia-index--home`, `zones-encyclopedia-index--episode-nineteen` and `zones-encyclopedia-index--publication` | `pages-community-zone-configuration--story-timeline` |

The [mathematics index](../../../apps/web/src/kernel/fake/zone-candidates/events/mathematics.ts)
collects Events with the Mathematics topic. Its second page restricts the same topic to a
mounted Collection and requires the local **Problem studied** predicate.
Try adding this approved relation on the automatic page in the editor, choose
Fermat’s Last Theorem, save and preview. Removing that relation leaves the broader topic intact.
The [story index](../../../apps/web/src/kernel/fake/zone-candidates/events/index-series.ts)
uses one season as the Work. Its separate calendar page selects the novel series through
the related Work. Dates in the story never supply publication dates.

To adapt an example, replace every page, Subject, Context and Collection ID. Publish dated
facts on the Event Subjects with citations. The [example creation drafts](../../../apps/web/src/kernel/fake/zone-candidates/events/identity.ts)
show how to encode precision, a span, a participant's role and story qualifiers. Keep local
terms in their Context and use the existing editorial workflow to approve them.
Mount the Collection in the private configuration operation. Its ID stays out of public blocks.
The release, selected assertions, source access and projection determine which rows a reader gets.
Storybook uses a finite bilingual fixture and retains editor changes for that visit only.

### Compare the readers

Open [Event Search](../../../apps/web/src/stories/discover/search/events.stories.tsx) from
[Browse by type](../../../apps/web/src/discovery/browse.tsx). Use the same criteria in the examples.

1. On the mathematics page, enter `-300`. Include estimates to find Euclid. Open the source.
   On a later page follow a title and return to that row.
2. Within the Collection, restrict dates to 1993 through May 1995. Select a participant and
   a role. Another participant’s role on the same Event cannot satisfy this pair.
3. Compare story and disclosure order through episode 19. Select Last Order and move back to
   episode 18. The selected name, suggestions and linked evidence for that later disclosure
   must disappear. Publication dates still belong to the novel series.
4. Change the page size, save and preview. Compare a topic scope with a Collection using that
   topic. Try the Context predicate above. An unknown predicate must leave the source unchanged.

Use the [native cases](../../../services/kernel/test/search/event-timeline-native.test.ts)
for reader changes, selected evidence and preparation across pages.
[Kernel Search](../../../services/kernel/src/search/docs/events.md) owns ordering and recovery.

## Check the result

First check the saved private site as its owner. Check a second reader with and without
source access, then remove a mount or change a filter. Reopen the same route and compare
the eligible list with a direct Subject visit. A narrower TypeList may omit a Subject
that remains in the Zone. A link to a separate site never carries permissions across.

The [source-free Reading Room](../../../apps/web/src/stories/zones/reference/zones-static-editions.stories.tsx)
is useful for comparing authored pages, section links and return navigation without source
access. It cannot establish native permissions, query coverage or list ordering.
