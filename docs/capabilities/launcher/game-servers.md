# Browse multiplayer servers

Open **Games → Servers**, or search for **Servers** in the command palette. You can browse or
copy an address before installing a game.

| Source | How to use it |
| --- | --- |
| Saved | Choose **Add server** to enter a name and an address. Game, region and version are optional. Use **Edit** to update or remove a saved copy. |
| Recent | When joining with Minecraft, select **Remember this launch** to keep it on this device. Open an entry to use that installation again. **Clear recent** leaves Saved alone. |
| REZICS | Choose **Search REZICS** to browse online. Enter a server name or leave it blank. An external link opens the server Subject on the configured REZICS site. |
| Extensions | Search lists from enabled [server list extensions](extension-sdk.md#contribute-a-server-list). Each row names its source. Disabling the extension removes its list. |

Filter local lists by words from the server name, game, address, version, region or extension.
Switching sources keeps these searches local. **Save** makes a separate local copy. Review the
address again when the operator changes a listing. A copy keeps the address you chose.

## Find a public server

REZICS indexes [server Subjects](../catalogue/games.md#index-a-multiplayer-server) separately from games.
Under **Game, region and version**, look up the game online, choose the exact title and apply filters.
Region and version match the operator's published values. A catalogue that restricts advanced
search may still allow a name search. Use **Clear filters** and choose **Search REZICS** again.
A page can have fewer than 20 visible entries and still offer **Next page**.

The browser requests the game, address, region and version with the same public search.
Unavailable or conflicting addresses leave the original listing accessible. Nothing in a
listing runs automatically. Browsing does not contact game servers or send local lists to REZICS.

## Check or join

1. Select **View** and check the host and port. **Copy address** works for any supported
   address. Enter it in the game's multiplayer screen. Keep private invitations out of server lists.
2. For Java servers choose **Use Minecraft Java** if needed. **Check status** requests one
   [Java Server List Ping](https://minecraft.wiki/w/Java_Edition_protocol/Server_List_Ping)
   for the selected public destination. The result shows the time of the check, response time
   and any reported version and player counts. Compare up to 20 checked addresses in the list
   until you leave this source. Choose **Check status** again to refresh a reading. A missing
   reply can mean the server has disabled status. You can still copy the address.
3. Select a prepared installation, check its version and choose **Join with Minecraft**.
   See [Java Quick Play](minecraft.md#join-a-multiplayer-server) for account and version requirements.
   The selected address applies to this launch. A player or server may still decline the connection.

Checking or joining shares your IP address with the destination. Status excludes private networks
and uses a six-second request deadline. Launcher keeps no list of online players. The game has
its own logging and network behavior.

## Local storage and limits

`game-servers.json` in the Launcher profile holds up to 256 saved servers and 32 remembered
launches. Addresses accept a hostname, IPv4 or bracketed IPv6 with an optional port from 1 to
65535. Saving the same game and address twice is rejected. Repeated launches with history enabled
move the same address and installation to the top of Recent. A failed start leaves history unchanged.
A history write error after startup is reported separately so the player can keep playing.

Refresh local servers after editing from a different client. [Host commands](../../../apps/launcher/games.md#multiplayer-servers)
use the same profile and revision checks. [Capability evidence](../../areas/launcher.capabilities.md#desktop-jobs)
