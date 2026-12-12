# Launch presets for visual novels

Open a visual novel and choose **Launch presets**. **Direct launch** uses the executable and working
folder in Settings. Play starts there by default. Choose **New preset** to keep another setup for the
same installation, such as a translation patch or a windowed mode supported by the game.

1. Give the preset a distinct name. Choose the actual game binary if the patch supplies another one.
   Leave the working folder unchanged to keep using the folder in Settings. Choose another folder only
   when the game requires it. Keep alternate binaries and custom working folders in the directory
   containing the original executable or one of its subfolders.
2. Enter each documented game argument on its own line. A line containing spaces stays one argument.
   Quotes are literal. Leave the field blank to pass no arguments.
3. Choose **Review preset**. Check the executable, working folder and argument count, then **Save and use**.
   This affects the next Play action. It does not launch the game.

Use **Select preset** to switch between saved choices or **Switch to direct** to return to Settings.
Both actions show a review before applying the change. Editing a preset preserves existing arguments
until you choose **Replace arguments**. Leave the replacement blank to clear them. Removing the active
preset restores direct launch. No preset action edits game files, archives an installation or moves saves.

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
Check the patch documentation and your backup folders before relying on an automatic backup.
[Ren’Py save configuration](https://www.renpy.org/doc/html/config.html#var-config.save_directory)
explains how a game chooses its own storage on each platform.

Direct play expects the chosen process to stay open for the entire session. For a patcher that
starts another program, choose [child tracking or manual confirmation](local-game.md#when-another-program-starts-the-game)
beside Play. Tracking applies to the current selection, including a named preset. Windows presets require
a local `.exe`. On Linux choose an executable native game binary. The preset picker rejects common
wrappers and installers, scripts, links, network paths and Launcher storage. The [local folder checks](library-import.md#host-boundaries-and-limits)
also apply to named presets. These checks cannot establish that a program is trustworthy or that it
will keep running. Presets never request elevation, inject code,
install tools, emulate locales or change system language. Choose a language through the game’s own
settings or supported launch options.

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

## Design references

[Vnite’s custom launch presets](https://github.com/ximu3/vnite/releases) and
[Playnite’s file actions](https://api.playnite.link/docs/manual/library/games/gameActions.html) informed
the separation between a library entry and a launch choice. [PotatoVN’s launch guide](https://potatovn.net/usage/quick-start/start-game.html)
documents process selection when automatic tracking fails. Its
[locale option](https://potatovn.net/usage/how-to-use/le-usage.html) depends on an external program.
The original [Locale Emulator repository](https://github.com/xupefei/Locale-Emulator) was archived in 2022. REZICS keeps launch ownership on the selected installation.
