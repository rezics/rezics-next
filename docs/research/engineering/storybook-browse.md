# Browse entry points and shared interface stories

[Current contract](../../../apps/web/.storybook/README.md#product-areas)

A reviewer starts with a page of results, narrows the list, opens an item and comes back. Compare which part needs a separate example and which can be a control on one story.

## Browse and refine

- [KadoKado's search update](https://www.kadokado.com.tw/announce/232) describes discovery by title keyword and
  tags. The [search update for the app](https://www.kadokado.com.tw/announce/269) also describes categories and
  popular searches as ways to start.
- [Novel Updates Series Finder](https://www.novelupdates.com/series-finder/?cp=yes&order=asc&sf=1&sort=abc)
  groups genre, tags, status and sort around the series search. The controls correspond to explicit criteria.
- [Webnovel Browse](https://www.webnovel.com/stories) shows populated results with genre, content status and
  sort choices. Entries show the work title and relevant reading metadata.
- [AniList](https://anilist.co/search/anime) shows populated seasonal and popular browse sections on both
  inspected BrowserOS widths, with title search available.

BrowserOS directly inspected the requested pages in the connected browser. KadoKado shows advanced filters and
recommendations around a no-results state. Novel Updates exposes typed include/exclude controls for a series
window. Webnovel combines genres, publication status and sorting with cover-led results. The isolated BrowserOS
AppImage profiles at 390 and 1280 px initially encountered verification screens for those three sites.

The adopted rule leads with a populated index. Readers can narrow results using the controls that the selected
site already supports. Complete stories exercise the result destination and return within the site. Show the same
story at desktop and phone widths. Record fixture provenance in the story guidance or catalogue overview.
