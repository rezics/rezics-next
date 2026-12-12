# Organizing an offline game library

A player wants to find a playable copy, put it in several collections and keep those choices after a
rename, restart or plugin change. **Give the player one local library, two ways to collect games and
one place to add them.** Use the same selection and actions in the sidebar, the cover grid and game
details. The [workbench owner](../launcher/workbench.md) decides the product contract.

## What the player sees

1. **Find a game.** Keep Library and Collections above a searchable left list. The first menu selects
   types and groups the results by collection, type or neither. Show counts and allow several types.
   A type describes what can launch. A collection describes what the player put together. Changing the
   grouping leaves the matching set alone. Show a game in each matching group, count it once in All games
   and keep unfiled games reachable.
2. **Narrow the list.** A separate Filters control shows active criteria, the matching count, Reset and
   **Save as dynamic collection**. Combine alternatives within a field and intersect fields. Preview
   the exact rule before saving, including any type constraints. Leave temporary search text and
   collapsed groups out of the rule. Reset clears temporary constraints inside the current collection.
   Editing a saved rule takes a separate action.
3. **Browse or resume.** Use portrait game covers and square collection tiles with names and counts.
   Give missing artwork a local fallback with a legible title. Keep the instance name and version visible
   when two copies share cover art. Opening a row or cover selects the same copy. Back restores the search,
   scroll position and focus. Offer collection actions through the keyboard as well as the pointer.
   Use [disclosure buttons](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) for group headings.
4. **Add a game.** Offer one Add game menu with a local executable picker, supported folder imports and
   creation flows contributed by installed providers. Show detected, existing, archived and skipped items
   before a batch import. Reuse or restore an existing ID on a confirmed match. Put Minecraft Java creation
   here. Keep extension installation in Extensions with GitHub as the primary public source.

## Who controls membership?

| Player action                                 | Recommended local effect                                                                                                                                                                                                                                 |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add a game to Weekend and Co-op               | Store two links to the local instance ID. Removing one link leaves the other, the installation and its saves intact. A second instance of the same title can have different links.                                                                       |
| Create a Minecraft Java instance              | Offer a default Minecraft Java collection through the provider. Seed a normal manual link on creation while the default is enabled. No special home button or permanent type group is needed.                                                            |
| Remove a game from that default               | Keep it visible in All games and in searches by type. Rescanning, restarting or re-enabling the plugin must never reinsert a link.                                                                                                                       |
| Rename or delete the default                  | Preserve the collection ID on rename. On deletion remember the opt-out by stable provider and default ID, including across updates. Offer an explicit way to restore the default. Never recreate it by matching its display name.                        |
| Save a rule for every Minecraft Java instance | Match existing and future copies independently of the manual default. Offer Edit rules instead of an ineffective Remove action. If a required extension field disappears, retain the rule and identify the unavailable field. Never silently broaden it. |
| Archive, restore or lose a provider           | Hide archived items from active results and restore their links with the same ID. Keep unavailable games inspectable. A missing launcher provider can block Play without removing the player's organization.                                             |

A detachable default and an always-matching rule conflict on the very first manual removal. Seeding at
creation avoids an exception list for every rule. A plugin can suggest a default while the host writes
membership. A layout extension can change presentation without gaining authority over either.

| Empty or incomplete view            | Recovery in place                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| No local games                      | Add game. Offer Archived instances when applicable. Offline use needs no catalogue or sign-in.        |
| Empty manual collection             | Keep its tile visible with a zero count. Choose games from the library or add a game.                 |
| No dynamic matches                  | Show the saved conditions and Edit rules. A missing field gets its own warning.                       |
| Temporary filters hide every result | Show the active constraints and Clear filters. Clearing text returns focus to search.                 |
| Scan found nothing or a path moved  | Show the folder and reason. Offer another folder, a manual executable or Locate on the existing game. |

## Evidence from twenty products

Inspected all linked public pages on **2026-12-12**. The two-menu layout and cover shapes come from the
maintainer's Steam reference description. The public sources below establish behavior. This desk survey
did not exercise signed-in clients, measure frame times or inspect external repositories. Release and
preview pages describe those releases. Absence from a guide leaves a capability unknown.

### Chinese games, launchers and lists

| Product and primary source                                                                                                                           | Observed behavior                                                                                                                                                         | Implication for Launcher                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [TapTap PC](https://www.taptap.cn/moment/837363570520883660)                                                                                         | Players can add and launch local games obtained from Steam or a publisher. The announcement also describes library list filtering.                                        | Start with the installed copy regardless of store.                                                        |
| [HoYoPlay](https://support.hoyoverse.com/hc/en-us/articles/52089402451609-What-should-I-do-if-the-HoYoPlay-launcher-cannot-locate-my-installed-game) | Find Game accepts an installation folder from the game page and changes the action to launch or update after recognition.                                                 | Repair a broken location without a second library entry.                                                  |
| [LDPlayer multi-instance manager](https://help.ldmnq.com/docs/btJtNt/n)                                                                              | Players can create an empty group, move selected instances in or out, sort by name or version and filter by version or status.                                            | Keep empty groups useful and expose version where copies look alike. Reserve Move for an actual transfer. |
| [Huawei Game Space](https://consumer.huawei.com/cn/support/content/zh-cn15931396/)                                                                   | An end card opens app switches. [Removal varies by EMUI version](https://consumer.huawei.com/cn/support/content/zh-cn00774944/). Earlier automatic additions were locked. | Make default membership reversible from the first release. Keep Add reachable beyond a long row.          |
| [Xiaomi Game Turbo](https://www.mi.com/uk/support/faq/details/KA-703379/)                                                                            | Assignment to the video optimization list can block adding an app to Game Turbo.                                                                                          | Keep exclusive runtime policies separate from overlapping personal lists.                                 |
| [Bangumi game shelf](https://bgm.tv/game/list/bogoo/on_hold)                                                                                         | A public game shelf shows counted play states, tags and ordering by rating, collection date, release date or name.                                                        | Separate play state from media type and sort order. This page shows reading only.                         |
| [Douban movie lists](https://help.douban.com/doulist?app=5)                                                                                          | Add from a poster prompts first-time list creation. Help documents 256 entries per list and unlimited lists.                                                              | Support creating a collection from a game. Many short lists still need a searchable picker.               |

### International game libraries and related tools

| Product and primary source                                                                                                                      | Observed behavior                                                                                                                                                                             | Implication for Launcher                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [Steam](https://store.steampowered.com/libraryupdate)                                                                                           | Drag into manual collections, save automatic tag and filter matches and feature collections on shelves. Historical notes hide empty collections from the game list.                           | Distinguish membership from shelf visibility. Preserve empty tiles in Collections even if the sidebar omits empty groups. |
| [GOG GALAXY](https://www.gog.com/en/news/6_cool_things_you_can_do_in_gog_galaxy_20_that_you_might_have_missed)                                  | A filtered and sorted view becomes a named, reorderable sidebar bookmark. Later matching games join automatically.                                                                            | Save the current criteria where the player builds them. Show how new games will qualify.                                  |
| [Playnite](https://api.playnite.link/docs/manual/features/filtersAndFiltersPresets.html)                                                        | Explorer applies a field to the filter panel. Players save presets there and choose which become fullscreen shortcuts.                                                                        | Use one filter state and make pinning a separate choice.                                                                  |
| [Epic Games Launcher preview](https://store.epicgames.com/news/epic-games-launcher-preview)                                                     | Grid and list views coexist with collections and top-bar favorites. [Missing-game help](https://www.epicgames.com/help/c-32735058/c-36403860/a15708841) recommends resetting library filters. | Keep constraints visible across layouts and provide a local reset.                                                        |
| [Xbox mode on Windows](https://news.xbox.com/en-us/2026/04/30/xbox-mode-pc-windows-11/)                                                         | One library includes the Game Pass catalogue and installed games from other PC stores.                                                                                                        | Show origin and local availability separately. A catalogue match cannot establish offline readiness.                      |
| [Nintendo Switch](https://en-americas-support.nintendo.com/app/answers/detail/a_id/58092/~/how-to-create-groups-of-software-on-nintendo-switch) | Groups appear beyond 12 saved titles. Up to 100 groups hold 200 titles each, with titles reusable across groups.                                                                              | Support many-to-many membership from the first game. Use console limits as scale examples only.                           |
| [PlayStation 5](https://www.playstation.com/en-us/support/games/create-gamelist/)                                                               | Create a gamelist from Your Collection, add via a game's options or the list, remove one game or delete the list.                                                                             | Make both entry points update the same links. Name the affected object in each action.                                    |
| [Battle.net](https://news.blizzard.com/en-us/article/23583668/welcome-to-the-new-battle-net)                                                    | Players arrange favorites for quick navigation alongside an All Games menu.                                                                                                                   | Let players choose shortcuts while keeping the complete list reachable.                                                   |
| [EA app](https://help.ea.com/en/articles/orders-and-rewards/ea-app-find-missing-games/)                                                         | The library shows full titles. Add-ons are managed from the base game.                                                                                                                        | Keep dependent mods and loaders under their game.                                                                         |
| [itch app](https://itch.io/docs/itch/using/collections.html)                                                                                    | Its guide describes searchable collections, offline browsing and a browser path for editing.                                                                                                  | Verify offline writes and restart as well as reads. Current native editing remains unverified.                            |
| [NVIDIA app](https://www.nvidia.com/en-us/geforce/news/nvidia-app-download-and-features/)                                                       | The Graphics view filters by program type, exposes hidden programs and accepts individual programs or scan directories.                                                                       | Separate filtering, hiding and importing. Give hidden items a recovery path.                                              |
| [RetroArch](https://docs.libretro.com/guides/import-content/)                                                                                   | A recursive scan builds console playlists. Strict database matching can be relaxed and artwork is optional.                                                                                   | Explain misses and allow manual import without online art.                                                                |
| [Samsung Gaming Hub](https://www.samsung.com/ph/support/apps-services/how-to-delete-and-add-apps-in-the-game-launcher-app/)                     | My Games accepts manual additions alongside automatic ones. Remove and Uninstall have distinct effects.                                                                                       | State explicitly that removing membership leaves files alone.                                                             |

## What the baseline can support

Source inspection at `b086ed0a34`. Tested means a matching test was located, with no execution in this
survey. The [SDK](../launcher/extension-sdk.md) describes layout configuration. The [host](../../packages/launcher-core/src/instances.ts),
[desktop](../../apps/launcher/src/renderer/main.tsx) and [installed list](../../apps/launcher/src/renderer/installed-games.tsx)
show the separate implementation layers. Gaps below concern this local journey only.

| Pattern                                      | Classification             | Specified                       | Backend implemented                | Interface exposed                  | Tested                                                                              |
| -------------------------------------------- | -------------------------- | ------------------------------- | ---------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------- |
| Local import and archive                     | Available in host          | [Local library](../launcher.md) | Local records, archive and restore | Import game, Archived instances    | [Identity on restore](../../packages/launcher-core/test/instance-lifecycle.test.ts) |
| List, grid, kind grouping                    | Configurable               | SDK libraries                   | Layout contributions               | Layout picker and local search     | [Switch, filter and fallback](../../apps/launcher/src/renderer/workbench.test.tsx)  |
| Shared Add game menu                         | Missing generic capability | Proposed                        | Separate import and creator flows  | Separate home buttons              | No combined flow found                                                              |
| Manual memberships and detachable defaults   | Missing generic capability | Proposed                        | No membership store found          | No collection picker found         | No lifecycle coverage found                                                         |
| Saved filters and dynamic membership         | Missing generic capability | Proposed                        | No saved query store found         | Text search only in the stock list | No saved rule coverage found                                                        |
| Cross-store rights and cloud collection sync | Out of scope               | Separate service decision       | Unassessed                         | Unassessed                         | Unassessed                                                                          |

## Capacity and checks for the owner

At baseline the host lists and sorts all instances. The renderer scans them per search, can sort again
for a layout and renders every match. Test **10,000 games, 500 collections and 50,000 manual links**
as a desktop workload, with an additional stress case of one million links. These proposed probes
leave shipping limits and performance unverified. A game in five groups can produce five rows. Avoid mounting
all groups and covers on startup.

- Try a 50-item page with one page of overscan on each side, at most 150 rendered rows per list.
  Page the collection picker too. Keep a stable order by normalized name then ID, including duplicate names.
  Windowing alone leaves the full host read and search cost.
- For indexed storage, compare unique `(collectionId, instanceId)` and reverse `(instanceId, collectionId)`
  keys plus `(collectionId, nameKey, instanceId)` for ordered pages. Building ordered indexes costs up to
  O(M log M) for M links. A page costs O(log M + 50) with no additional filter. A rename touches every
  membership of that game. Removing a collection cleans up its links only. Account for reverse index
  maintenance and archive visibility when measuring writes.
- A rare text or plugin condition can still scan every candidate. Measure scanned rows, startup bytes,
  rerendered rows and time to the first match as unrelated groups grow. Evaluate saved rules on demand
  before paying to maintain every count. Keep pending counts distinct from zero.
- Exercise offline add from both the game and the collection, remove one of two links, archive, restore
  and restart. Disable and re-enable the provider, then import a new matching game. The detached copy should
  still match its dynamic rule and stay out of the manual default. Verify that deleting the default
  survives another creation and clearing temporary filters leaves the dynamic rule unchanged.
