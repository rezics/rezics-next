# Browse entry points and shared interface stories

Inspected 2026-11-30. A reviewer wanted to open a complete book or anime index from the front of Storybook.
The original Books link opened the public Library visit and its shelf handoff. The Books Zone's browsable
catalogue was a separate story. The Anime catalogue was reachable through an interaction story.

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

## Host and source organization

The [Storybook composition guide](https://storybook.js.org/docs/11/sharing/storybook-composition) shows how
catalogues can share one manager. The [toolbar guide](https://storybook.js.org/docs/11/essentials/toolbars-and-globals)
provides shared display context for one story. REZICS Desktop loads the same Web pages in Electron. Its
[native entry points](../../apps/desktop/README.md) describe window and local file operations. Keep each shared
interface at its existing Storybook location. A host-specific interface has its own named task and fixture.

Workspace checks found authored stories and docs outside the default globs, local review commands targeting
unindexed IDs, and links that opened the Storybook iframe instead of the manager. The built-index coverage checks
source reachability and the entry paths. The [catalogue guide](../../apps/web/.storybook/README.md) owns the
story placement and naming rules.
