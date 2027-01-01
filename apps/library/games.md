# Run and organize local games

[REZICS Library](README.md)

Use the [terminal host](host.md) and choose an explicit Library profile. Start with `list-installed`.
Use existing instance IDs for changes. For games installed from a REZICS release, see [packages](packages.md).

## Install a local game pack

Open an imported local game and select **Game packs** for a Factorio locale mod, Mindustry data mod
or Terraria resource pack. The [game pack guide](../../docs/capabilities/launcher/game-packs.md)
covers the desktop shop receipt picker, terminal review, installation inventory and removal.

## Multiplayer servers

The [server browser](../../docs/capabilities/launcher/game-servers.md) and the host share the same profile.
Pass a JSON file or `-` for standard input when the command takes an object.

| Command | Request |
| --- | --- |
| `read-game-servers` | No argument. Returns the local revision, saved IDs and entries, and remembered launches. |
| `game-server-sources` | No argument. Lists active extension IDs, names and server entries. |
| `search-game-servers` | `{}` for the first public page. Optional `text`, `gameId`, `region` and `version`. Repeat the same input with `cursor` set to `next` until it is null, including after a sparse page. |
| `change-game-servers` | Use the reviewed `revision`. For `action: "save"` supply `server` and optionally a saved `id` to edit. For `"remove"` supply the saved `id`. For `"clear-recent"` supply only the revision and action. |
| `join-game-server` | Supply a prepared Minecraft Java `instanceId`, `server` and a boolean `remember`. Requires the running host. Check the result for `historyError` before reporting that the launch was remembered. |

A search result's `id` identifies the public Subject. Its `server` field is present only for a
usable address. Pass that field alone as the server value. A saved row has a separate local ID.
For example, after reading an empty profile, the request below creates one local entry.

```json
{
  "revision": "empty",
  "action": "save",
  "server": { "name": "North", "address": "north.example:25565", "game": "Minecraft Java", "version": "1.21.1" }
}
```

Use the returned revision for the next edit. After a conflict read the list again and review
the specific change. A successful join command means the game started. Confirm the in-game
connection separately. Use `remember: false` unless the player wants this launch in Recent.

## Discover and link a visual novel

`discover-vn` scans a chosen folder for candidate `.exe`, `.sh` and `.py` files. It skips linked paths and
the Library data folder. It skips the known engine content and runtime folders of a recognized game
and continues into sibling folders where other installations may be stored. Results group candidates by
directory and indicate when there is one recognized entry, several, none, or an inspection error. Review
the candidates before importing. `platformMatch` checks the executable type and, for scripts, execute
permission on the current OS. `launchEvidence` describes a matched Ren'Py bootstrap or embedded KiriKiri archive.
When the Host can identify a single suggested choice, it returns `recommendedExecutable` for review.
Discovery reports matching local instances. Archived candidates include `archived: true`.

Use a JSON array with an `executable` per game for `inspect-vn` and `import-vn`. Discovery candidates have
the executable and working folder needed for this array. Paths may be absolute or relative to that file. Each row can
set `name`, `workingDirectory`, `saveDirectory`, `renpySaveName`, `subjectId` and [`installSource`](../../packages/launcher-contract/src/install-source.ts). Inspection reports engine,
title and save folders when available. Review the results before importing the selected rows. Import returns the
existing instance for a matching executable and working folder. An archived match returns `status: "archived"`
with its existing instance. Restore it to bring it back into Installed. Import leaves the matched instance's
current settings and link in place. Row failures are reported alongside successes and set exit status `2`.

Use `link-vn` for existing installations. Each row supplies `instanceId`, `expectedSubjectId` from
`list-installed` or discovery, and the confirmed `subjectId` from REZICS. Use `null` for an absent or
removed association. The host compares the expected ID before writing, reports conflicts with the current
instance, and treats an already applied association as unchanged. Conflicts and row errors set exit status
`2`. The operation updates the local link and leaves the online Library to REZICS.

For a local batch, start with `discover-vn` or `list-installed`. Query REZICS for ambiguous titles or records,
review the Subject IDs, and use `link-vn` to apply the confirmed associations to existing installations.
In `search-vn` and `search-vn-batch`, title queries return games with the public visual novel genre.
A REZICS link or ID can select any public `schema:VideoGame`. The installation keeps the same ID even
if the genre changes. Use `search-vn-batch` with a JSON array of up to 100 queries, such as
`["The Question", "018943aa-abcd-4abc-9abc-0123456789ab"]`. A result with `status: "ready"` includes
the query and the same `{ matches, next }` page as `search-vn`. To continue a title, send a batch row
`{"query":"The Question","cursor":"<next>"}` with the returned cursor. A page can be empty before
`next` becomes `null`. Exact links and IDs have one page. A row error includes a message and sets exit status
`2`. Every result includes the input index. Use the IDs from reviewed matches in `link-vn`.

## Organize installations

`import-local-game` takes a JSON object with `name`, an absolute `executable`, and optional absolute
`workingDirectory` and `saveDirectory` paths. An optional `subjectId` links the instance to REZICS.
Supply `"installSource": {"platform":"gog"}` to classify a local installation. Only Steam accepts an
optional numeric string `steamAppId`. See [installation sources](../../packages/launcher-contract/src/install-source.ts).
The command and desktop local game import reject an executable already registered in this profile,
even with a different working folder. Open the existing installation or restore it from the archive.
Use `import-vn` for visual novels.

[Game storage](packages.md#copy-move-unlink-or-uninstall) distinguishes uninstall, unlink and move. An entry marked
`removed: "uninstalled"` needs a confirmed install of the same published release to return to play.

Use `list-installed` to select instances, `archive-local-games` to move them to Archived instances, and
`list-archived-local-games` to find them there. Use `restore-archived-local-games` to bring them back.
Both change commands take a JSON array of objects with an `instanceId`. Each result includes its input
index and reports `archived`, `restored`, `unchanged`, or `error`. A row error sets exit status `2`
and allows the other rows to finish. Close a running game before archiving it.
Restoring keeps the same instance ID, REZICS link, and save history. The executable and actual saves
stay in their current folders. These commands apply to imported games.

## Desktop recovery and installation identity

Follow [Recover a moved local game](../../docs/products/applications/launcher.md#recover-a-moved-local-game)
for the player steps. The local instance ID owns the launch and backup history. A Subject
can group several translations. Even a Steam AppID can describe both a current installation
and a separate test copy. Compute distinguishing labels across the library before filtering.
Keep the ID through the edit and use the existing [backup review](backups.md) to restore files.

- [Playnite’s manual](https://api.playnite.link/docs/manual/library/games/addingGames.html)
  describes Play actions with their own working directory. Its [library plugin guide](https://github.com/Playnite/Docs/blob/main/docs/tutorials/extensions/libraryPlugins.md)
  and [official SDK model](https://github.com/JosefNemec/Playnite/blob/4bd8314f74b8cf9a4fb2001263e7629b93cd6169/source/PlayniteSDK/Models/Game.cs#L359-L433)
  distinguish plugin and game IDs from the installation directory. The generic controller
  [checks both action paths](https://github.com/JosefNemec/Playnite/blob/4bd8314f74b8cf9a4fb2001263e7629b93cd6169/source/Playnite/Controllers/GenericGameController.cs#L497-L498)
  and [can try another drive](https://github.com/JosefNemec/Playnite/blob/4bd8314f74b8cf9a4fb2001263e7629b93cd6169/source/Playnite/Controllers/GenericGameController.cs#L791-L820).
  Here, two drives can have the same relative program path and different saves. Ask the player
  to pick a program and review the resulting working and save folders together.
- [Heroic’s FAQ](https://www.heroicgameslauncher.com/faq) covers adding custom games.
  Its [desktop handlers](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher/blob/d26d71887bd3425605fd7ff4b5ea6c315b3c806d/src/backend/main.ts#L1145-L1322)
  separate moving files, importing by platform and changing a path by runner and app name.
  The [GOG manager](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher/blob/d26d71887bd3425605fd7ff4b5ea6c315b3c806d/src/backend/storeManagers/gog/library.ts#L907-L935)
  updates the selected app’s installation records. Its [sideload counterpart](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher/blob/d26d71887bd3425605fd7ff4b5ea6c315b3c806d/src/backend/storeManagers/sideload/library.ts#L139-L144)
  explicitly leaves that operation unimplemented. Launcher edits imported games in place.
  Managed releases and visual novels retain their own repair operations.

These are source observations about the two open clients. Neither establishes how proprietary
store clients match installations, validate licences or sync saves.

The [desktop host](src/main/plugins/local-game.ts) checks the picked program against active
and archived installations, including visual novels. It checks file identity, size and timestamps
again at save. These checks can reveal a replacement but cannot establish the edition or detect
every content change.

The [core](../../packages/launcher-core/src/instances.ts) uses the folder import executable key.
A new local game import or a move to another program checks installation metadata once under
the profile's installation lock and holds it through the write. This includes programs skipped
by discovery. The check reads one record per installation without scanning game folders.
For a move, the host first checks the settings revision and recovers interrupted restores under
the old settings. If an import wins the race, the edit fails and the existing game keeps its paths.
If the move wins, the import fails. Edits that keep the program leave existing shared registrations
alone. Trusted SDK callers can still use `importInstance` to register separate instances deliberately.

## Game Footprints

Use `footprint-status` to read whether local capture is enabled and whether capture failed. To opt in or
out, pass a JSON file with an explicit `enabled` boolean to `set-footprint-recording`. The setting applies
to games started after the change. Capture is off by default and records completed runs of games linked
to a REZICS Subject.

Pass a JSON file with `file` set to a new absolute `.jsonl` path to `export-footprints`. The host exports
the same local format as the desktop, keeps existing destination files and returns `file`, `records`,
`volumes` and the sibling `manifest` filename. Each JSONL file holds up to 50,000 sessions or 16 MiB,
including its header. Keep the files together. The manifest lists filenames, record counts, byte counts
and SHA-256 digests in order. Review each JSONL file in Footprints on the REZICS website.

## Visual novel settings

Pass a JSON array of rows such as `[{"instanceId":"game-…"}]` to `read-vn-settings`. Each valid row returns
local settings, detected engine metadata when available and a settings `revision`. The ID comes from
`list-installed`, discovery or import.

Pass a JSON array to `edit-vn`. Each row contains `instanceId`, the reviewed `revision` and a `patch`.
The patch accepts `name`, `executable`, `workingDirectory`, `saveDirectory` and `renpySaveName`. Paths can
be absolute or relative to the request file. Use `null` for the working folder, save folder or Ren’Py save
name to return to its default. Use `link-vn` to update the REZICS association.

Close a running game before editing its settings. Each row returns `changed`, `unchanged`, `conflict` or
`error`. Conflicts and errors set exit status `2` while other rows keep their results. For a conflict, read
the current settings and review your changes again. An already applied edit returns `unchanged`. The same
instance ID and backup history remain available when repairing paths after moving a game.

## Select an installed mod profile

Use [Mod profiles](../../docs/capabilities/launcher/thunderstore.md#use-the-host) or the same local host commands.
`list-thunderstore-profiles` and `read-thunderstore-profile` inspect the local store. Review the
selected pins or original game with `preview-thunderstore-play`, then supply the review revision
to `select-thunderstore-profile`. After interrupted play, close the game and its children before
`recover-thunderstore`. The approved selection applies to both `start-game` and `steam-play`.

## Start and stop a game

In [Same title](http://127.0.0.1:6008/?path=/story/library-installed-games--same-title), open
**Harbor Pilot · Steam · 54321**. Check that edition, its read-only folder and its writable saves
in **Protected play**. Cancel, choose **Confirm manually**, then play. **Show active game**
returns to the session even from a narrow Library shelf. Close the game and its starting program
before choosing **Game is closed**. With direct play, **Force stop** instead closes the named
game immediately after confirmation and may discard unsaved progress.

For a [Steam shortcut](../../docs/capabilities/launcher/steam-shortcuts.md), `steam-play <instance-id>` uses the
running host when available. With a free profile it owns one session through shutdown and
after-exit work. Keep a signed-in host open for Minecraft.

For `start-game`, open REZICS Library or start `serve` for the profile. In terminal mode, wait for the `{"status":"ready"}` line,
then send commands to that same profile from another terminal. The running host owns the game process,
the Overlay and work after game exit. Terminal launches use the installation’s saved tracking choice.

A [launch with child tracking](../../docs/capabilities/launcher/local-game.md#when-another-program-starts-the-game)
has a `session.lifetime` in `game-status`. These sessions reject `stop-game`. A `job` PID belongs to the
observer. A `manual` PID belongs to the starting program. Zero means no verified attachment remains.
When the desktop owns the profile, confirm closure in Active game. For a terminal-owned
session, first verify the game and all helpers are closed and saving has finished. Only then use
`confirm-game-closed` with the exact waiting ID. Never infer closure from the starter exiting. An interrupted session can coexist with idle
host work after a restart. Close the terminal host and open that profile in desktop to clear it.

| Command                   | Argument and result                                                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start-game`              | Instance ID from `list-installed`. Returns the new session after the game process starts. A Minecraft instance needs the usual installation and account preparation. |
| `quit-host`               | No argument. Schedules a terminal host started by `serve` to exit after its game, after-exit work and preparation. Returns `{"status":"quitting"}`.                  |
| `game-status`             | No argument. Returns the current `session` or `null`, host `work` state and `overlay` status.                                                                        |
| `launch-report`           | Instance ID. Returns the last launch state, exit code, signal and optional issue kind and recovery action, or `null` before the first launch.                        |
| `launch-log`              | Instance ID. Returns the same filtered text as **Copy diagnostics**, or `null` before the first launch.                                                              |
| `confirm-game-closed`     | Exact waiting session ID from `game-status` after checking closure. Available for terminal launches, including during scheduled shutdown. |
| `stop-game`               | The exact live direct session ID. Force-stops its process. Wait for `game-status` to report `idle` before assuming that after-exit work has finished.                |
| `restart-overlay`         | The exact live session ID. Requests a restart and returns the current Overlay status.                                                                                |
| `overlay-preferences`     | No argument. Returns whether Overlay starts with games and the saved shortcut. Works while the profile is idle.                                                      |
| `set-overlay-preferences` | JSON file with boolean `enabled`, `shortcut` or local `controller` with `primary` (`south` or `east`), boolean `large` and boolean `overlay`. Returns the saved preferences and applies them to the current game.                                           |
| `set-overlay-shortcut`    | JSON file with the live `sessionId` and `shortcut`. Use `ctrl-shift-space`, `ctrl-shift-f9` or `ctrl-shift-f10`.                                                     |

An unavailable Overlay reports its startup or attachment failure in `game-status` while the game continues.
Use `quit-host` from another terminal to request shutdown of the Host process across platforms. While it
waits, `game-status` includes `quitPending: true`, and `stop-game` still accepts the current session ID.
The installed list, save history and launch diagnostics remain readable until the host closes the profile.
Use the Minecraft preparation commands to inspect or cancel an accepted preparation by attempt ID.
When Minecraft writes a new crash report, `launch-report` includes a `crashReport.truncated` flag.
Use `launch-log` for the filtered crash excerpt and process output.
Use the current session ID when correcting a hotkey conflict or restarting its Overlay.
Open **Extensions** and **Overlay settings** to choose the same preferences in the desktop. A game
running with Overlay turned off reports `overlay.state: "disabled"`. Re-enabling starts it for that
same game. The shortcut can be set while Overlay is off or while no game is open.
