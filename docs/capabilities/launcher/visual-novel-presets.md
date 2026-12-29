# Launch presets for visual novels

Open a visual novel. The setup below the title identifies what Play will start, even after a restart.
The active preset name appears beside **Change setup**, with language and patch details below.
If the setup is unavailable, choose **Review**. Play stays disabled until the setup is usable.
Choose **Change setup** or **Launch presets**. **Direct launch** uses the executable and working
folder in Settings. Play starts there by default. Choose **New preset** to keep another setup for the
same installation, such as a translation patch or a windowed mode supported by the game.

1. Give the preset a distinct name. Optionally record the language and patch name or version, up to
   60 characters each. These labels describe an existing setup. They have no effect on game files,
   locale or arguments. Choose the actual game binary if the patch supplies another one.
   Leave the working folder unchanged to keep using the folder in Settings. Choose another folder only
   when the game requires it. Keep alternate binaries and custom working folders in the directory
   containing the original executable or one of its subfolders.
2. Enter each documented game argument on its own line. A line containing spaces stays one argument.
   Quotes are literal. Leave the field blank to pass no arguments.
3. Choose **Review preset**. Check the executable, working folder and argument count, then **Save and use**.
   This affects the next Play action. It does not launch the game.

Use **Select preset** to switch between saved choices or **Switch to direct** to return to Settings.
Both actions show a review before applying the change. While editing or reviewing a setup, Play waits
for you to finish or cancel. A broken active preset shows **Review** under the title and blocks Play.
Choose **Edit active preset** beside the warning to repair the named setup. To keep it for later,
choose **Switch to direct** and review the change. While the setup is loading or unavailable,
the rest of the workspace stays open. Retry a failed read from **Launch presets**. The desktop sends
the displayed setup revision with Play. A different revision in the host stops the launch and reloads
the choices so a changed setup cannot start silently. Editing a preset preserves existing arguments
until you choose **Replace arguments**. Leave the replacement blank to clear them. Removing the active
preset restores direct launch. No preset action edits game files, archives an installation or moves saves.

## Recover a moved installation

Open the existing edition in the library to keep its journal, play time, Subject and backup history.
If the drive is disconnected, reconnect it and choose **Check again**. Launcher checks access to
the direct executable and working folder, plus the explicit save folder if you chose one. A missing
backup folder warns separately. It does not establish where the game itself writes saves.

1. For a permanent move, choose **Locate game** or open **Settings**. Select the original executable
   for this edition. A working folder that followed the executable follows the new path. Review any
   custom working folder. Launcher refuses a new executable and working folder pair already registered
   to another active or archived game.
2. If you picked a save folder, choose its new location or clear it to use game detection. **Save
   settings** updates this installation without moving game files or saves. Check the detected version
   in Overview and the target in the restore preview before restoring anything.
3. Open **Launch presets** to review any translated or patched setup. A change of installation can
   invalidate the saved file checks. Edit affected presets, choose their new paths and review before
   **Save and use**. Launcher does not guess which translated files to trust.

To [restore a checkpoint after a move](saves.md#restore-after-moving-a-visual-novel), open **Saves**
and choose the destination for each folder that changed.

## Which files belong to a preset

For example, a game registered as `Story/Original.exe` can use `Story/Translated.exe` or
`Story/English/Story.exe` with a working folder of `Story/English`. A working folder set in Settings
can still be inherited. It does not expand the area where you can pick another executable.
Keep the original executable in place. Register a separate installation as its own game.

When either path changes, Launcher checks both the executable and the working folder against the
executable folders and working folders of other installed and archived games. A shared installation
folder or a nested registration can make a preset ambiguous. Choose separate folders or switch to
direct launch. Changing only the arguments keeps the original paths.

## What changes when you play

Launcher passes the selected executable an argument array with no command shell. The original installation
ID continues to own the session, play time, reading journal, overlays and backups. Presets share the
installation’s save configuration. A patched game can choose another save location internally.
Review shows the configured backup folder when you chose one. Check the patch documentation and
your backup folders before relying on an automatic backup. Play starts the chosen program. Load a
saved game inside the game.
[Ren’Py save configuration](https://www.renpy.org/doc/html/config.html#var-config.save_directory)
explains how a game chooses its own storage on each platform.

After exit, [Save history](saves.md#recognize-visual-novel-backups) keeps the setup labels from that
session with its automatic backup, even if you later edit or remove the preset. Restoring files leaves
the current choice for Play in place.

**Track game process** expects the chosen process to stay open for the entire session. For a patcher that
starts another program, choose [child tracking or manual confirmation](local-game.md#when-another-program-starts-the-game)
beside Play. Tracking applies to the current selection, including a named preset. Windows presets require
a local `.exe`. On Linux choose an executable native game binary. The preset picker rejects common
wrappers and installers, scripts, links, network paths and Launcher storage. The [local folder checks](library-import.md#host-boundaries-and-limits)
also apply to named presets. These checks cannot establish that a program is trustworthy or that it
will keep running. Presets never request elevation, inject code,
install tools, emulate locales or change system language. Choose a language through the game’s own
settings or supported launch options.

## After a failed launch

If a file disappears between selecting a setup and pressing **Play**, Launcher checks it again
before starting. It never falls back to another executable. After reconnecting a drive, choose
**Check again**. For a moved original, choose **Locate game** or **Review settings** from Logs.
For a missing or changed alternate, choose **Review presets** from Logs. Edit the preset or
review switching to direct launch. If the selection changed before Play, review it again.
No setup is attributed to an attempt rejected for a stale selection.

When the operating system cannot start the game, Logs shows no game exit code. A previous exit
code under **Previous launch** belongs to the earlier process. Save a correction and press
**Play** to try it. The failed attempt stays in Logs while you work.

With **Track game process**, a failed attempt appears under Play when you return to this installation.
Check the time and exit code. The setup above Play describes your next launch. The failure below
identifies the earlier attempt even if you changed the selection or restarted Launcher.

Choose **View launch log** for details. An exit code alone cannot tell you why the program stopped.
For a preset, choose **Review presets**. Check the executable, working folder and argument count.
To compare with the original program, choose **Switch to direct** and review **Use direct launch**.
For a failed direct launch, choose **Review settings**. Start another attempt explicitly with **Play**.
A normal exit clears the reminder. Logs compares the last two completed outcomes. Dismissing a reminder
leaves the report available.

The latest local report stores the preset ID or a direct-launch marker and whether output was skipped.
It does not snapshot setup fields. A renamed preset appears under its current name. A deleted one is
identified as no longer saved. Launcher does not add that ID or name to the diagnostic copy.
Other tracking modes may report only the starting program’s exit.

## Privacy and recovery

Each installation supports 12 named presets. Up to 64 arguments are allowed, with 1,024 characters per
argument and 8,192 total. They are stored in plain text in the local instance’s
`visual-novel-presets.json`. Keep credentials out of arguments. The operating system and game can read
them. Saved argument values stay out of library listings, preset reads and diagnostics. When arguments
are supplied, Launcher discards game output because it may echo them. Presets have no cloud or extension API.

Close the game before editing. Launcher checks for conflicting edits and rechecks named launch targets
when saving, selecting and playing. A new registration can block an existing preset even when its files
are unchanged. If a file changes or moves, review and save the preset again or
return to direct launch. If a regular preset file becomes unreadable as configuration, **Review reset**
offers to discard all presets for that installation. A linked file must be removed outside Launcher.

## Offline observation

A Linux [headless host](../../../apps/launcher/host.md) opened one isolated
profile in five separate processes. With two local fixture executables, a named translation preset,
a selected save folder and an existing snapshot, an old setup revision was refused. The second process read the saved language and patch
and launched the alternate program in its own folder. Removing that program blocked launch. Switching
back to direct launch and reopening started the original in its original folder. The synthetic save
and backup history remained available. This covers local process selection and file custody. Actual
language support, patch compatibility and in-game save loading depend on the game.

## Design references

[Vnite’s custom launch presets](https://github.com/ximu3/vnite/releases) and
[Playnite’s file actions](https://api.playnite.link/docs/manual/library/games/gameActions.html) informed
the separation between a library entry and a launch choice. [PotatoVN’s launch guide](https://potatovn.net/usage/quick-start/start-game.html)
documents process selection when automatic tracking fails. Its
[locale option](https://potatovn.net/usage/how-to-use/le-usage.html) depends on an external program.
The original [Locale Emulator repository](https://github.com/xupefei/Locale-Emulator) was archived in 2022. REZICS keeps launch ownership on the selected installation.
