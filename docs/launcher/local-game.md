# Local games

Use **Overview** and **Settings** on an imported game to keep the same [library entry](library.md)
after moving its files. Both panels work offline. The bundled local-game plugin handles games imported
as `local`. Visual novels and [Minecraft Java](minecraft.md) have their own settings.

## Locate a moved game

1. Open the game in Library. **Overview** shows the saved executable, working folder, effective save
   folder and whether Launcher can find the launch files. **Open working folder** opens the directory
   used when starting the process. **Check again** repeats the checks after reconnecting a drive.
2. Close the game and choose **Fix launch settings** or open **Settings**. Choose the new executable
   with the system picker. The default working folder follows the executable. If you previously chose
   a different working folder, select its new location or clear it to follow the executable again.
3. Check the save location before playing. By default Launcher looks for `saves` inside the working
   folder. Select an existing custom folder when the game saves elsewhere. A missing save folder
   leaves play available. Games often create it on the first save.
4. Choose **Save settings**. An edit keeps the installation ID, Subject link, collection references and
   backup history. Renaming the entry changes its display name. The next launch uses the updated
   settings and the same session and Overlay controls.

A custom save folder tells Launcher which files to back up. Changing it leaves the game's own save
preferences and all existing files in place. Choose a dedicated folder away from the executable,
Launcher data and filesystem root. Clear the override to return to the default. [Backup and restore](saves.md)
match a backup's location type. To restore a default-location backup after choosing a custom folder,
clear the override first. To restore a custom-location backup, choose its intended custom folder.
Check the destination in the restore preview before continuing.

## Review a suggested save folder

For an imported local game, **Game extensions** lists active game providers and the files that
identified each [edition](extension-sdk.md#recognize-an-edition-and-suggest-saves). Close the game,
choose **Review folder** beside a suggestion and compare its full path with the current backup folder.
Select **Use save folder** only for a dedicated folder you recognize. **Cancel** leaves settings untouched.
Launcher checks the existing directory and active provider again on approval. Links, Launcher data,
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

## Safeguards and recovery

- A managed open-source game shows its package, version, release and local folders in **Overview**.
  Use **Repair game** for missing launch files. The host verifies this release when starting it.
  The editor refuses managed games even if a caller submits an update directly.
- Settings edits use native picker selections. A provider suggestion uses a separate Host review. Opening a folder takes an instance
  ID. The host checks the stored working folder again. Launch checks the executable, working folder
  and arguments again before spawning. Windows requires an `.exe` file.
- A settings read checks three locations without scanning their contents. The host serializes an
  edit with launch and save operations for the same game. A change of location also recovers any
  interrupted restore against the previous settings. If recovery fails, the previous settings remain.
- A failed selection or edit keeps the draft for correction. If another edit changed the stored
  revision, **Discard draft** loads the current values. A stale draft cannot overwrite them.
- The [compiled plugin](plugin-architecture.md) owns these controls. Downloaded extensions receive
  no additional file picker, process or settings authority.

Run the focused game, desktop and interaction checks from the repository root.

```sh
bun test ./packages/launcher-core/test/local-game.test.ts ./apps/launcher/src/main/plugins/local-game.test.ts ./apps/launcher/src/plugins/local-game.test.tsx
```
