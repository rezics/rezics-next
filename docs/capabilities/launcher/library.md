# The local game library

Every installation has one stable identity. A collection holds references to that identity. Creating,
renaming, filtering or removing a collection never changes an installation, a save or a running game.
This rule applies to the default collection a game provider supplies as well as to a player's collections.

Connected players can also [choose online Library sources](library-sources.md) and open linked installations.

## Installation and ownership

Open the filter button beside the workspace search. In **All**, choose **Library filters → Games → Installed**.
In a games-only workspace, choose **Game filters → Installed**. A standalone game, a game with an unknown
source, a managed release and a prepared Minecraft instance all qualify. An
unprepared Minecraft instance needs installation. Archived instances stay out until restored. A local
record can still need a moved executable or a license before it will launch.

Choose **Installed from → Steam** to narrow the list to Steam installations. Multiple choices include any
selected source. Save the filter as a dynamic collection to follow imports and edits. Source belongs to
each installation. Two installations of one Subject can appear in different source collections.

[Steam scans](library-import.md) retain the source and numeric AppID. Single-file imports and the settings
of imported games and visual novels let you choose a source offline. Existing records without one appear
under **Unknown**. A generic folder scan leaves the source unknown. The host keeps these labels and IDs
on this device, separate from public distribution facts and private Library copies. A Steam installation
never adds an owned copy. To browse games you own without requiring an installation, use
[Games I own](library-sources.md#games-i-own).

While online, use **Find game** to link a local installation to a public game by title, REZICS link or ID.
To name another source, choose **Installed from → Other platform**. Enter a platform name, link or ID,
choose **Find platform**, then select the matching public REZICS Platform and save. The lookup needs no
sign-in. Each search returns up to eight entries. Use **Next page** or Page Down to continue and
**Previous page** or Page Up to compare entries. Enter restarts the search. Namesakes on different
pages have exact references. Search sends the query or ID with the locale, type filter and any cursor.
Launcher stores the selected Platform ID and display name locally. You can leave **Other platform**
unnamed, or use **Clear platform** to remove a selection.

Named sources appear individually in local filters and linked shelf filters. Their labels remain available
offline. A saved rule matches the stable ID even if a display name changes, and can be removed when there
are no matching installations. Preset sources remain separate from catalogue selections with similar names.
Each filter can include up to 64 distinct sources.

## Navigation

Choose the **Games** [workspace](workspaces.md) to focus Library on games.
Use a game's options menu to pin it in the current
workspace or choose **Workspaces** to change where that installation appears. **Add to library → Add existing** brings
an installed game or tool into this workspace. Adding a tool keeps the game list and its controls.
The workspace search finds games, tools and saved items. Installation filters apply to installations.

Choose **Play** or **Continue** on a card to start that exact copy with its current setup.
**Continue** uses the current reading preset. It never changes the journal or picks a save slot.
**Install** opens Minecraft preparation. **Set up** opens the decision the provider needs.
Click the cover for detail, including protected play, tracking options and save recovery.

Each workspace remembers its search, selected game collection, shelf order and shelf grouping while Library is open.
The sidebar can group by collection or game type, or show a single alphabetical list. Sidebar grouping, grid or list
view and extension layouts are saved per workspace. **All** and other mixed libraries share the workspace
search and layout across item types. Open a collection there to use its game controls.

Select a collection name to open its games on the shelf. Use its arrow to show or hide games
under the name. Keep several groups open to compare them or close them all. Each arrow leaves
the other groups and the shelf unchanged. Clearing a search restores the open groups for that
view. When the same game appears twice, only the row you chose is highlighted.

In a narrow window, **Library sidebar** opens the same list. Opening a destination closes the
sidebar. Use **Ctrl+F** to focus search even when the sidebar is closed.

Collection counts, cover mosaics and reading shortcuts show games in the current workspace.
Editing a collection, its filters or its cover changes it across workspaces. **Add existing instances**
in a collection can select games from the entire library. Adding a game to a collection leaves its
workspace choices intact. A saved search updates as games are added, reconfigured or archived.

**All games** shows a portrait grid or a list. Open the current order above the games to choose **Title**,
**Last played** or **Game type**, then choose a direction in the same menu. Unplayed games follow games with play dates in
either direction. With several game types, **Group by → Game type** adds headings and orders games within
each type. **No grouping** removes the headings and applies the order across the whole shelf. Changing
the shelf leaves the sidebar groups alone. An extension layout supplies its own order and grouping.
When installations share a title, compare their local IDs in the sidebar, game grid or list and game details.
Generated artwork follows the installation across renames. Several games can use the same illustration.
Games appear in batches of 60. Switching between **Cover grid** and **List view** keeps the loaded
games, current order and filters. Returning from a game restores focus to it in the current sort order. Use **Show previous games** or **Show more games** to expand around that position.
Restoring from the device-wide archive opens the game in the current workspace if it belongs there,
or in the full library otherwise. Collection membership survives restoration. If a game stops matching
the current search or collection while open, going back clears that selection to reveal the game.
**Collections** shows square covers. Create a collection there, from a game's menu or by saving a
search. The **Games** section of the filter panel controls sidebar grouping, game types, installation status
and source, history, reading status, Minecraft loader, favorites, Subject links and release source.
The badge counts selected filters. Changing sidebar grouping leaves the count alone. **Clear game filters**
keeps your search and the [item filters](workspaces.md#find-an-item). **Save dynamic collection** saves the
game rules and search. In a collection, only the game controls appear.
Select several values within a group to include any of them. Search matches normalized names, types,
versions and loaders. Press Ctrl+F to focus it. Right-click a game or use its options menu to manage
membership and cover art. Choose [Add to Steam](steam-shortcuts.md) for a non-Steam shortcut to
that installation. The Settings page stores the theme, cover size and motion choice locally.

For repeated titles, compare the installation source and available details such as the loader,
mod profile, version or reading status. Copies still sharing those labels get a short reference.
The library calculates these labels before filtering. An exact installation ID also works in search.

The two built-in provider collections are visible before the first installation.

- **Minecraft** offers **Accounts** and **Browse mods**. The **Add** menu in its header adds a registered
  instance, creates a new one, [imports an instance folder](minecraft-folder.md) or imports a pack.
- **Visual novels** offers single and folder import through **Add**. It also accepts registered novels.
  [Reading progress](visual-novel-journal.md) counts statuses across the collection. Up to two **Reading**
  installations that match the current search and filters have shortcuts. The later of the last launch
  and journal edit determines order. Each entry labels that activity, its time, available platform and
  route counts. Copies with the same title include their installation IDs. **Continue** opens that
  installation to review its launch setup. It never starts a process or selects a save slot. **Journal**
  and **Saves** open the built-in editor or backup history for that copy without changing its chosen layout.
  The shortcuts use the library and summary index without opening individual journals, presets or backups.

Removing a game from either collection records an exclusion across restart, play, archive and recovery.
Choose **Add existing instances** to clear it. The game's actions and data remain available in **All games**.
Imported games can belong to several collections at once. The home action offers [local game import](local-game.md)
and [Steam and folder discovery](library-import.md) alongside the game providers' local fields.

A saved filter for **Plan to read** includes an installation without a journal. If the summary index is
unreadable, show an error and retry control. Never classify a failed read as an untouched title.
Only status, route counts, rating and timestamp enter the local list. Private notes and route names stay
out of library preferences. The [command reference](commands.md#organize-local-installations) covers agent edits.

## Controls and appearance

The shelf and [installed tools](creative-tools.md) use the same grid and list controls.
The [workspace accent](workspaces.md#customize-a-workspace) identifies the current workspace and
navigation. Entry, Library and dialogs follow the shared [Neutral theme](../../../packages/ui/docs/controls.md#theme).
A workspace theme can override the device default. Cover artwork, running status and Play retain
their own colours.

[Playnite Desktop](https://api.playnite.link/docs/manual/gettingStarted/playniteDesktopMode.html)
places view choices above the library and exposes details on hover over a cover.
Its [theme guide](https://api.playnite.link/docs/tutorials/themes/introduction.html) distinguishes
standard controls from game-specific ones. Its [desktop button style](https://github.com/JosefNemec/Playnite/blob/4bd8314f74b8cf9a4fb2001263e7629b93cd6169/source/Playnite.DesktopApp/Themes/Desktop/Default/DefaultControls/Button.xaml)
gives keyboard focus a visible border.

Launcher keeps view choices above the results and uses the shared [control sizes](../../../packages/ui/README.md#control-sizes).
Selecting the cover opens the installation directly. Requiring hover to inspect a game would exclude
touch and keyboard users. Tab reveals Favorite and Game options over the artwork. On touch screens without hover
both stay visible, with 44 px targets around smaller icons so the cover stays recognizable.

## Local storage and cost

The profile stores preferences separately from the installation folders. Membership is keyed by collection
and instance ID. Favorites use the same manual membership rules. Provider collections derive eligibility
from active game contributions and retain exclusions when a provider disappears. A stale edit must reload.
Corrupt preferences leave play available and cannot be silently overwritten.

Local profile budgets are 128 custom collections, 32,768 explicit membership or exclusion edges and a
4 MiB document. One library load scans the existing local instance records once. A basename index narrows the candidates for
active game providers. The Host checks any [edition markers](extension-sdk.md#recognize-an-edition-and-suggest-saves)
for these candidates without sending executable paths to the renderer. A manual membership lookup uses
an instance ID set. A dynamic collection scans the local games when its inputs change. The sidebar orders
by title and stable ID. Bounded rendering keeps artwork and controls proportional to the visible page.
The shelf starts at 60 games. Each open sidebar collection starts with up to eight installations.
A game-type group or the alphabetical list starts with up to 60. Previous and next controls extend
the sidebar independently of the shelf. A game opened from an overlapping collection retains its
source, and each row uses the installation ID. Overlapping views share pending
cover reads. The browser profile stores selected, resized cover images in IndexedDB. Steam cache imports
leave an existing custom image in place. Editing rewrites one checked document. Archiving hides matching references. Restore reveals the same
membership. Removing a custom collection takes its rules and membership out of that document.
