# What would bring a Roblox player back to Launcher?

[Current contract](../../capabilities/launcher/player-services.md)

Consider a Friday group choosing between [DOORS](https://www.roblox.com/games/6516141723/DOORS),
[Pressure](https://www.roblox.com/games/12411473842/Pressure) and a local Minecraft installation.
One Roblox Player handles the first two. The player wants to put DOORS in both Friday and
Finish later, keep a note for each game and find the agreed game again next week.

[Workspaces](../../capabilities/launcher/workspaces.md) and collections already organize games across providers.
Once the group agrees on a game, it still needs a destination. The [server browser](../../capabilities/launcher/game-servers.md)
lets players compare published addresses for games such as Minecraft Java. A REZICS server
Subject can outlive a change of address. A saved local copy preserves the endpoint a player reviewed.
Roblox manages access to its own sessions. This browser has no Roblox session feed or join adapter.

## What players can already do

[Roblox Favorites](https://en.help.roblox.com/hc/en-us/articles/203313670-How-to-Favorite-a-Place)
provides a quick return. A [staff explanation](https://devforum.roblox.com/t/continue-playing-displaying-games-in-the-incorrect-order/3770090)
distinguishes the partly reordered Continue list from chronological Recently Visited.
[Party](https://en.help.roblox.com/hc/en-us/articles/32461054421012-Party-FAQ) keeps a group together
across games. Roblox already handles the difficult part of getting people into the same server.

Players have [asked to separate regular, future and group choices](https://www.reddit.com/r/roblox/comments/1yheogm/roblox_really_needs_a_playlistfolder_feature/).
One respondent had sixteen pages of favorites. That establishes a retrieval problem for some players.
It tells us little about how many would switch products. The
[My Roblox Games listing](https://chromewebstore.google.com/detail/my-roblox-games/lnljpghancmmpekngajelaakkgnkndpc?hl=en)
already offers overlapping lists in the browser. [Playnite](https://api.playnite.link/docs/manual/library/games/gameActions.html)
already supports URL actions alongside ordinary games. A shortcut or folder alone is a weak reason to switch.

## What the other tools offer

Public pages and the indicated releases were inspected on 2026-12-29. These are publisher descriptions.
No client was installed, no account was connected and no performance or compatibility claim was tested.
The licence links identify each tagged repository's primary licence. This comparison uses no upstream code.

| Reference | Player or creator task | Implication for REZICS |
| --- | --- | --- |
| [Corestrap, formerly Bloxstrap](https://corestrap.app/newsletter/2026-11-28-bloxstrap-is-now-corestrap/) | [Discord presence and customization](https://corestrap.app/) plus [server history](https://corestrap.app/wiki/features/game-history/) for the current Roblox session. Some servers cannot be rejoined. | Keep a durable game choice separate from a temporary server. |
| [Fishstrap 3.3.0](https://github.com/fishstrap/fishstrap/releases/tag/v3.3.0) · [MIT](https://github.com/fishstrap/fishstrap/blob/v3.3.0/LICENSE) | Paste a link to create a desktop shortcut or invite friends through Discord. [Integrations](https://wiki.fishstrap.app/manual/integrations/) can also start a companion program with a delay. | A recording setup saved with the game could help across publishers. |
| [Froststrap 2.0.9](https://github.com/Froststrap/Froststrap/releases/tag/v2.0.9) · [MPL 2.0](https://github.com/Froststrap/Froststrap/blob/v2.0.9/LICENSE) | Filter by region and server size, sort by age. The [project guide](https://github.com/Froststrap/Froststrap/tree/v2.0.9) also describes settings profiles, playtime and account switching. | Find out whether the group needs a specific server. A link to a game cannot satisfy that request. |
| [Voidstrap 2.0](https://github.com/KloBraticc/Voidstrap/releases/tag/v2.0.0.0) · [GPLv3](https://github.com/KloBraticc/Voidstrap/blob/v2.0.0.0/LICENSE) | Collections, reviews, account statistics, clips and extensions that change the launcher itself. The [project](https://github.com/KloBraticc/Voidstrap/tree/v2.0.0.0) reports removing simultaneous client launches in 1.1.2.3. | Extend the workbench with player-reviewed actions. Existing feature lists can outlive the behavior. |
| [AppleBlox](https://appleblox.com/) and [VinegarHQ](https://vinegarhq.org/) | AppleBlox advertises recent games, region choice and rejoining on macOS. On Linux, Sober provides an experimental Player runtime and Vinegar starts Studio. | Player access and creator tooling have different dependencies. |
| [RoPro](https://ropro.io/) and [RoValra](https://www.rovalra.com/features/) | Browser extensions offer per-game time and recent servers in RoPro, regional preferences and server filters in RoValra. | Compare the effort of returning from an existing browser before adding another desktop screen. |
| [Lunar for Roblox](https://www.lunar.gg/roblox) | Advertises multiple instances, a catalogue, trading, macros and a second-screen display. The page still offers a waitlist. | Count this as a proposal. A second screen could hold a player's own checklist without controlling play. |

## Where the current journey stops

| Task | Contract | Implementation | Exposed today | Evidence and gap |
| --- | --- | --- | --- | --- |
| Open a publisher's game | [External play](../../../apps/web/src/features/catalogue/game-reader/README.md#playing-and-getting-a-game) | [Link selection](../../../apps/web/src/features/catalogue/game-reader/external.ts) | [Web game reader](../../../apps/web/src/features/catalogue/game-reader/reading/external.tsx) shows eligible destinations and their hosts. | [Selection cases](../../../apps/web/tests/game-reader.test.ts) cover disclosure. Opening the link establishes no play session. |
| Choose a server | [Server records](../../capabilities/catalogue/games.md#index-a-multiplayer-server) | [Public search](../../../packages/launcher-core/src/plugins/server-catalogue.ts) and [extension lists](../../capabilities/launcher/extension-sdk.md#contribute-a-server-list) | [Servers](../../../apps/launcher/src/plugins/game-servers/index.tsx) supports address review, local saves and Minecraft Java Quick Play. | [Acceptance cases](../../areas/launcher.capabilities.md#desktop-jobs) distinguish a game launch from a confirmed join. |
| Pin games and tools | [Workspaces](../../capabilities/launcher/workspaces.md) | [Game and tool references](../../../packages/launcher-contract/src/library.ts) | [Desktop workspace](../../../apps/launcher/src/renderer/workspaces.tsx) and [palette](../../capabilities/launcher/command-palette.md) | [Restart cases](../../../apps/launcher/src/renderer/workspace-model.test.ts) cover both kinds. The [reader](../../../apps/launcher/src/renderer/workspace-model.ts) drops other keys on reload. |
| Open an installed tool | [Installed tools](../../capabilities/launcher/creative-tools.md) | [Reviewed executable](../../../packages/launcher-core/src/creative-tools.ts) | Add tool saves a shortcut. Open starts it without project arguments. | [File replacement fixture](../../../packages/launcher-core/test/creative-tools.test.ts) uses Linux executables. Studio on Windows remains unverified. |
| Review time | [Activity](../../capabilities/launcher/activity.md) | [Completed sessions](../../../packages/launcher-core/src/plugins/game-footprints.ts) | Optional local capture for linked games, separate private upload. | [Host evidence](../../capabilities/launcher/host-evidence.md) covers export. One running Player can span both games. |

The connected [Library source reader](../../capabilities/launcher/library-sources.md#choose-and-read-sources)
can already show a REZICS Collection and open linked installations. A player who has only a public
game link has no installation to select. The [extension contract](../../capabilities/launcher/plugin-architecture.md)
leaves new launch actions with the host. A layout change alone would lose the link on restart.

## Further experiments for Roblox

1. **Return to the agreed game.** Save a player-supplied public Roblox game page locally with a
   name, optional note and stable shortcut ID. Search and pin it in multiple workspaces. Show
   the host and open the page in the default browser. Leave sign-in, access and joining to Roblox.
   For private invitations or ambiguous links, ask for the public page address without storing
   the original input. Removing a pin preserves the note and other memberships. Allow repair of
   a moved destination after review.
2. **Prepare for the session.** Offer the selected game's guide and an already reviewed tool
   such as OBS together. Show what will open and keep the tool independent if the game fails.
   An [agent](../../capabilities/launcher/commands.md#player-reviewed-agent-commands) could propose a batch of
   public shortcuts and flag duplicates for review. Applying the same approved batch twice should
   leave one copy of each shortcut. These actions would require new host support.
3. **Return to a creator project.** For a different audience, try a Work entry for a local place
   or a published place and revision. [Studio's CLI](https://create.roblox.com/docs/studio/cli)
   can open either and focus a script. Leave in-project operations to
   [Studio's MCP server](https://create.roblox.com/docs/studio/mcp). Compare reopening Studio,
   the project and the creator's other tools against Studio's own recent list. Keep edits out of playtime.

### Counterexamples

- Open DOORS, cancel at sign-in and then play Pressure from an already running Player. The only
  known event is opening the first link. Record neither game as played. A player can separately
  report time. [Roblox games](https://create.roblox.com/docs/onboarding/developers) can span multiple
  places, so a teleport need not change the game. Reconsider automatic attribution only with an
  authorized source of per-game intervals that can distinguish those cases.
- Remove DOORS from Friday, restart offline and find it in Finish later. Keep the local note available.
  An unavailable page should leave the shortcut repairable.

For two Friday sessions compare the group's usual bookmarks with the proposed workspace. Record
how often players reopen the right game and guide without searching or asking for the link again.
Check whether they choose the workspace unprompted the following week. If they keep using the
browser or need a live server picker to make their choice, stop expanding the desktop integration.

## Platform constraints

[Roblox's December 11 clarification](https://devforum.roblox.com/t/a-reminder-about-third-party-apps-launchers-and-extensions/5027773)
and [support guidance](https://en.help.roblox.com/hc/en-us/articles/56300668614548-Third-Party-Programs-and-Your-Roblox-Account)
allow shortcuts, standard window management, permitted settings and official authorization.
Exclude replacement discovery clients, asset changes, multiple Player clients, automated play and
blocked updates. Skip log collection and account custody. Roblox prohibits access that circumvents
privacy controls. [Corestrap's response](https://corestrap.app/newsletter/2026-12-14-what-robloxs-new-policies-mean-for-us/)
acknowledges uncertainty about how the guidance applies to its features.

The [Fast Flag allowlist](https://devforum.roblox.com/t/allowlist-for-local-client-configuration-via-fast-flags/3966569)
can change and Player ignores unlisted flags. Roblox deprecates
[constructing public deep links](https://create.roblox.com/docs/production/promotion/deeplinks).
Creating an [experience share link](https://create.roblox.com/docs/production/promotion/share-links)
requires ownership or group permission. A player can keep the ordinary public game page without
issuing a new invite or promising access to a particular server.
