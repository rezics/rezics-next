# Interactive maps in fiction and games

Reviewed 2026-12-13. Public manuals, product listings and indexed controls describe the interactions below.
No signed-in walkthrough or storage audit was performed. The [Post map contract](../../apps/web/src/threads/subject-boards/maps.md)
and [world atlas](../atlas.md) own the REZICS decisions.

## What an author needs

| Reference | Observable choice | Consequence for a Post |
| --- | --- | --- |
| [Fandom](https://community.fandom.com/wiki/Help:Interactive_Maps) | A separate map page, category icons, embeds, links to individual markers and an optional checklist | Start in the writing surface. Keep the link stable by including the exact revision. |
| [Gamerch](https://gamerch.com/syntaxhelp/1006848) | Wiki palette, base image, pin editor opened from image or list, type and destination | Both entry points edit the same occurrence. |
| [BWIKI](https://wiki.biligame.com/ys/Map%E6%95%99%E7%A8%8B) | Floor selection before placement, a detail panel and touch placement cautions | Show the active destination layer and offer exact coordinate input. |
| [LegendKeeper](https://www.legendkeeper.com/help/maps/) | Map tab with page pins, paths, regions, a reading panel and fog | A reader should be able to identify a character without leaving the map. |
| [World Anvil](https://www.worldanvil.com/learn/map-making/maps) | Groups have an initial visibility and can switch image layers | A chapter group can start hidden. A new background has different alignment needs. |
| [Kanka](https://docs.kanka.io/en/latest/entries/maps/markers.html) | Pins, text, draggable markers and editable area outlines | Use named layers and a keyboard alternative to dragging. |
| [Campfire](https://campfirewriting.com/interactive-maps) | Authors can link regions to story elements | Allow a Subject on a region or route as well as a pin. |
| [Inkarnate](https://help.inkarnate.com/articles/2020732-note-tool) | Private notes are a separate tool from visible labels | Make authored notes part of the Post and keep reader state separate. |
| [Roll20](https://help.roll20.net/hc/en-us/articles/36271267343639-Map-Pins) | The journal handout is distinct from the marker | Resolve the destination under its own access rules. |
| [ArcGIS StoryMaps](https://storymaps.arcgis.com/stories/3dac3a051c2e40929a327619315d44d1) and [Google My Maps](https://support.google.com/mymaps/answer/3433053?hl=en) | Authors draw lines and areas in addition to placing points | Select geometry by the question the reader needs answered. |

## What a reader needs

| Reference | Observable choice | Consequence for a Post |
| --- | --- | --- |
| [HoYoLAB](https://www.hoyolab.com/article/1680746) and [GamerSky](https://www.gamersky.com/news/202604/2126519.shtml) | Community routes and personal markers have different owners. A guide can locate a collectible. | Keep a searchable index beside the drawing. |
| [Kongying Tavern](https://yuanshen.site/docs/manual/client/hide-show-done) and [GHZS](https://www.ghzs666.com/bbs/thread-304984) | Completed points can remain visible with less emphasis | Dim completed points and offer an explicit hide control. |
| [MapGenie](https://apps.apple.com/us/app/mapgenie-elden-ring-map/id1618843254) and [AppSample](https://genshin-impact-map.appsample.com/?map=teyvat) | Search, details and account synchronization of found items | Describe the actual scope of saved progress. Cross-device storage would need a separate owner. |
| [GameWith](https://gamewith.net/zelda-totk/article/show/39041) and [AtlasForge](https://atlasforge.gg/monster-hunter-wilds/map) | Category toggles and text search narrow a crowded map | Apply the same filters to the drawing and index. |
| [Zelda Dungeon](https://www.zeldadungeon.net/breath-of-the-wild-interactive-map/?id=Seed180) | Hiding found items is separate from clearing progress | Resetting filters must preserve checkmarks. |
| [Silksong Map](https://silksongmap.wiki/) | Named results disambiguate overlapping points. A spoiler setting and empty-filter recovery affect what is discoverable. | Offer individual reveal decisions. A failed search should never reveal the ending. |

## Capability assessment

This compares the particular job of publishing a fictional drawing and exploring it with a reader.
Earth maps already query accepted locations. The existing Cartesian annotation API binds versioned
Post evidence, while its Web page lists descriptions. Neither is a drawing editor. Narrata's path is
derived from choices already made in a story. These separate meanings rule out converting pins to Earth
locations or inferring a reader's chapter from checked items.

| Capability | Specified | Backend implemented | Interface exposed in source | Tested in this change |
| --- | --- | --- | --- | --- |
| Upload, visual placement, editing, immutable sharing | Post map | Shared Blocks validation and Post media | Composer, thread, exact revision | No |
| Points, paths, areas, named layers, colors and symbols | Post map | Closed map payload | Workshop, canvas and list | No |
| Current Subject cards and links | Existing previews | Batched Subject read | Selected marker | No |
| Chapter or era groups, spoiler defaults | Configurable with named layers | Per-layer flag | Explicit reveal | No |
| Search, expansion and zoom | Local reading choices | No server state required | Drawing and index | No |
| Nested maps, floors, portals, timeline and branches | Atlas sheets and events | Versioned definitions | Studio and reader | No |
| Reusable maps and discovery | Personal and Realm publication | History, release audience, current sources | Directory, embeds and pinned game links | No |
| Shared checks, playthroughs and private notes | Stable targets | Private Application Data | Browser, optional account sync and Library | No |
| Story context | Optional reveal hints | Chapter positions and confirmed choices | Hosted and Narrata readers | No |
| Custom icon uploads, privileged fog, GIS transforms and live multiplayer | Outside this feature | Independent product decisions | No | No |

The workshop does not offer JSON source editing. Existing portable writing retains validated structure and strips
uploads. An Atlas adds its own publication history. Each underlying drawing still belongs to the exact
Post revision. A general link to a Post does not transfer those rights.
