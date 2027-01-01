# Local games

Use **Overview** and **Settings** on an imported game to keep the same [library entry](library.md)
after moving its files. Both panels work offline. The bundled local-game plugin handles games imported
as `local`. Visual novels and [Minecraft Java](minecraft.md) have their own settings.

Use [Mod profiles](thunderstore.md) for an imported Windows Unity game. The selection shown beside
**Play** also applies to a terminal launch or Steam shortcut. Finish any pending recovery and switch
to the original game before moving the executable, changing save paths or using protected play.

## Recover one unreadable installation

If Library cannot read an installation record, the other games remain available offline.
**Installation records need attention** identifies the affected folder. Choose **Recover record**
to review the name and installation ID from Library's last local record copy. Confirmation checks both
files again, preserves damaged metadata separately and restores the record in place. This keeps the
installation ID, saves and collection membership. No game files are downloaded. If there is no usable
copy, restore `instances/<id>/instance.json` from a trusted local backup and choose **Recheck**.
Recheck also works after reconnecting a drive or restoring read access.

## Locate a moved game

1. Open the game in Library. **Overview** shows the saved executable, working folder, effective save
   folder and whether Launcher can find the launch files. **Open working folder** opens the directory
   used when starting the process. **Check again** repeats the checks after reconnecting a drive.
2. Close the game. Choose **Locate game** in **Overview** or the failed launch log. Use **Edit settings**
   if the old program still works. Pick the new executable. The default working folder follows it.
   If you previously chose a different working folder, select its new location or clear it to follow
   the executable again.
3. Check the save location. By default Launcher looks for `saves` inside the working folder.
   Select an existing custom folder when the game saves elsewhere. A missing default save folder
   leaves play available. Games often create it on the first save.
4. Choose **Review locations** and compare the installation ID and all three paths. If another game
   or visual novel uses the program, open that copy in Library, restore it from **Archived instances**
   or select a different program. **Back to settings → Discard draft** leaves the old paths in place.
5. Choose **Save settings**, then **Open save history** to check your progress before playing.
   Updating paths keeps the installation ID, Subject link, collection memberships and backup history.
   Renaming changes the display name. Neither action moves files or restores a backup.

A custom save folder tells Launcher which files to back up. Changing it leaves the game's own save
preferences and all existing files in place. Choose a dedicated folder away from the executable,
Library storage and filesystem root. Clear the override to return to the default. [Backup and restore](saves.md)
match a backup's location type. To restore a default-location backup after choosing a custom folder,
clear the override first. To restore a custom-location backup, choose its intended custom folder.
Check the destination in the restore preview before continuing.

## Offer a repair

To use a local agent, connect your desktop account and close the game. In **Settings**, choose a
different executable and adjust the working and save folders if needed. Save any unrelated edits
separately. Choose **Review locations** and check the installation ID and paths. **Save settings**
still works directly, including offline.

1. Expand **Repair with a local agent** and choose **Offer repair and open Agent review**.
   Local clients can propose just this repair for ten minutes. Only Launcher shows the paths.
2. Have the agent [discover the offer and propose the repair](commands.md#local-repair).
   Confirm the installation and locations in **Agent review**. Choose **Approve plan** to let
   the agent apply it once, or **Withdraw offer** to decline.
3. Check for **Plan complete** and open the game to check its save history. If the selection,
   files or settings changed, withdraw the stale offer and review the new locations in Settings.
   After a lost connection, check the current paths before offering another repair.

## Associate an installation

In **Settings**, choose **Installed from** for this installation and optionally link the game to its REZICS
catalogue entry. Search the public catalogue by title, REZICS link or exact identifier and choose the matching game.
Only an explicit lookup sends text to the catalogue. Existing links stay in place until replaced or removed with
**Remove link**. These changes preserve the installation ID, saves and
manual collection memberships. [Saved searches](library.md#installation-and-ownership) and linked
matches update from the new values. Ownership on any store is independent of these local settings.

## Review a suggested save folder

Open **Settings** for [built-in save discovery](save-discovery.md). Launcher can suggest an existing
portable save folder without an extension. You can ignore the suggestion or review it before use.

For an imported local game, **Game extensions** lists active game providers and the files that
identified each [edition](extension-sdk.md#recognize-an-edition-and-suggest-saves). Close the game,
choose **Review folder** beside a suggestion and compare its full path with the current backup folder.
Select **Use save folder** only for a dedicated folder you recognize. **Cancel** leaves settings untouched.
Launcher checks the existing directory and active provider again on approval. Links, Library storage,
overlap with the provider's markers or an active mod folder, and stale reviews block the change.

The accepted folder becomes the normal local custom setting. Disabling the provider leaves this
setting in place. After moving the installation, select its new executable in **Settings**, then review
the suggestion again against the new location. No backup destination changes silently. You can always
select a different folder or clear the override from **Settings**.

## Launch arguments

Enter one argument per line in **Settings**. For example, if a game accepts a profile name, these two
lines pass the flag and the full name as two arguments.

```text
--profile
Player One
```

Spaces stay within one argument. Quotes are literal. Leave the executable out of the list. Launcher
passes the array directly to the selected executable with shell processing disabled. Each argument
must contain visible text and have at most 1,024 characters. Use up to 64 arguments and 8,192
characters in total. Blank entries and control characters are invalid. **Clear arguments** removes
the entire list on save. Arguments are stored in the local profile and visible to the game. Keep
secrets out of this field.

For direct launches with arguments, **Logs** records the exit status and explains why output
capture was disabled. **Copy diagnostics** includes this reason without the arguments. After a
failure, choose **Review launch arguments**, edit the lines and press **Play** again. A silent
process with capture enabled has a different message. **Locate game** is for a missing executable.

## Protected play

Choose [Protected play](protected-play.md) beside **Play** to review a single sandboxed run of a
compatible portable game. Keep network access off unless the game needs it and you trust it with
access to the host network, including the LAN. This choice leaves the ordinary tracking settings intact.

## When another program starts the game

Choose **Game session tracking** beside **Play** for an imported local game or visual novel. This choice
is saved when you press **Play**. Quick play, the terminal host and Steam shortcuts use the same
installation preference. Choose **Track game process** and play to clear it. Changing the installed
executable resets tracking. Minecraft and managed releases keep direct play.

- **Track game process** is the default. Choose it when the selected executable stays open while you play.
  Closing that process ends the session. **Force stop** targets only the exact process Launcher started.
- **Track child processes** is for a starting program that opens the game as a child and exits.
  On Windows x64 the session follows the entire launch, including helpers and further descendants.
  Close any remaining helper normally. Overlay can open on a game window in this launch.
  If no child remains when the starter exits, Launcher asks you to confirm closure.
- **Confirm manually** is for a game opened through an existing desktop client or an external service.
  Its game process may be outside the launch tree even when a short-lived helper is inside.
  Close the starting program and finish playing. Choose **Game is closed** in **Active game** and
  confirm only after saving has finished. Overlay follows only the starting program in this mode.

The last two modes disable force stop and keep the installation, overlapping save locations and new
launches locked until completion. Closing the window leaves tracking active in the tray. A scheduled
quit also waits for confirmation if needed. Reopen REZICS Library from the tray to finish. Only a measured
process exit can produce a [Footprint](../library/footprint.md#local-game-capture). Time spent waiting for a
manual confirmation cannot become play time. The launch log identifies the starting program's exit
code when available. These modes omit game output and arguments from the log.

If the observer is missing or Windows refuses a job before launch, Launcher uses manual confirmation.
A lost observer leaves the session waiting for confirmation, releases Overlay and never starts a
second copy. If Launcher cannot clear its session record after a verified exit, restore write access
to the profile and choose **Retry finish**. This preserves the original measured interval.
If Launcher itself restarts unexpectedly, **Active game** keeps an interrupted session.
Check the game and its helpers, confirm closure, then make a manual backup in **Saves**. Restart
recovery has no trusted process handle or elapsed time. It clears the local guard without adopting a
process, running an automatic backup or recording a Footprint.

## Safeguards and recovery

- A managed open-source game shows its package, version, release and local folders in **Overview**.
  Use **Repair game** for missing launch files. The host verifies this release when starting it.
  The editor refuses managed games even if a caller submits an update directly.
- Manual path edits use native picker selections. Built-in and extension suggestions use a separate
  Host review. Opening a folder takes an instance ID. The host checks the stored working folder
  again. Launch checks the executable, working folder and arguments again before spawning. Windows
  requires an `.exe` file.
- A settings read checks the launch and save locations and eligible portable save evidence. The host serializes an
  edit with launch and save operations for the same game. A change of location also recovers any
  interrupted restore against the previous settings. If recovery fails, the previous settings remain.
- When you choose a different executable, Launcher checks active and archived installations in this
  profile. It repeats the check when saving. If another import claimed the program during review,
  the original settings stay in place. Changing only the working or save folder keeps the same program.
- A failed selection or edit keeps the draft for correction. If another edit changed the stored
  revision, **Discard draft** loads the current values. A stale draft cannot overwrite them.
- The [compiled plugin](plugin-architecture.md) owns these controls. Downloaded extensions receive
  no additional file picker, process or settings authority.

Run the focused game, desktop and interaction checks from the repository root.

```sh
bun test ./packages/launcher-core/test/local-game.test.ts ./apps/library/src/main/plugins/local-game.test.ts ./apps/library/src/plugins/local-game.test.tsx
```

## Shared installations across Library profiles

Two Library hosts under the same OS account can use separate data directories. They still share
the games on disk. Before starting an imported game or changing its mods, the Host reserves the
executable, installation and working directories and the selected save roots together. A backup
or restore claims its save roots. An existing parent, nested path, link alias or matching file
identity conflicts with another claim. Sibling installations can run independently in separate hosts.

For paths inside `steamapps/common`, the whole game's folder is shared. A known Steam AppID adds the
matching `compatdata/<id>/pfx`. An absolute inherited `WINEPREFIX` or `STEAM_COMPAT_DATA_PATH` is
also shared. Launcher checks an associated app manifest for an installed game in the same location
and checks it again before launch. A Steam update during a contributed mod review requires another
review. These checks cannot stop Steam or another external writer, detect every game patch or infer
a private prefix chosen inside a wrapper. Close other tools that write the installation.

A reservation stays active through child tracking, manual closure and automatic backup. After an
interrupted session, reopen **the same Library profile**, check that the game and helpers are
closed, then confirm closure. Retry interrupted changes from that profile. An unresolved restore
or mod receipt keeps the affected folders reserved. A PID, process timeout or closed window alone
cannot confirm game exit. A reused live PID can keep a reservation blocked.

The local account's `.rezics-launcher-reservations` directory under home holds private records with
opaque path and file identity digests, the installation ID, owner digest, operation and host PID.
Do not sync this directory between computers. Each claim is published before checking its peers.
Two simultaneous requests can both refuse. Retry after the other operation finishes. This mechanism
coordinates cooperating hosts sharing that directory on a local filesystem. It cannot coordinate
independent users or replace OS isolation. [Failure cases](../../areas/launcher.capabilities.md#interruption-and-recovery)
