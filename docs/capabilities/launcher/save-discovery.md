# Finding portable game saves

Open **Settings** on an imported [local game](local-game.md) with its default save location. Launcher
checks for a dedicated save folder on this device, even offline and without extensions. A match shows
the engine, the marker names, the relative folder and the number of files. The existing backup
location stays in effect until you approve a change.

1. Save in the game and close it. Choose **Check for saves again** if Settings was already open.
2. Choose **Review folder** and compare the current and proposed paths. Check that the proposed
   folder contains only this installation's saves. **Ignore for now** hides the suggestion until you
   check again, reopen Settings or the evidence changes. Ignoring writes nothing.
3. Choose **Use save folder** to save the custom location immediately. This leaves game files and
   game preferences in place. The next [local backup](saves.md) includes the entire selected folder.
   Approval never uploads a save. Backup history stays with the installation. Clear the override to
   restore a backup made in default mode.

[Protected play](player-services.md#installed-games) requires the `saves` folder directly beside the
executable. The suggestions below use other locations. Accepting one prevents protected play while
that choice is active. Changing or clearing this setting never moves progress or redirects the game.

A custom folder takes precedence. To change it, choose a different folder manually or clear it and
choose **Save settings**. Finish or discard pending edits before reviewing a suggestion. If the
installation changes during review, check again and review the new evidence.

## Recognized installations

The working directory must be the executable's directory. Both listed markers and at least one
nonempty slot are required. Paths are relative to that directory.

| Engine | Markers | Save folder | Example slot |
| --- | --- | --- | --- |
| RPG Maker MV | `www/js/rpg_core.js`, `www/data/System.json` | `www/save` | `file1.rpgsave` |
| RPG Maker MV | `js/rpg_core.js`, `data/System.json` | `save` | `file1.rpgsave` |
| RPG Maker MZ | `js/rmmz_core.js`, `data/System.json` | `save` | `file0.rmmzsave` |
| Ren'Py | `renpy/__init__.py`, `renpy/bootstrap.py` | `game/saves` | `1-1-LT1.save` |

The [detector](../../../packages/launcher-core/src/local-save-discovery.ts) checks fixed paths and lists
only the matching folder, stopping on the first unexpected entry or the 257th entry. It accepts
numbered RPG Maker slots with their recognized global, configuration and backup files, or numbered,
quick and automatic Ren'Py slots with persistent data. It reads file metadata without opening scripts
or saves. No search of the player's home folder, registry or other installations is involved.

Conflicting matches, subdirectories, unknown files, links, hard-linked files, device changes and
overlap with Library storage disqualify a suggestion. Use manual selection for other layouts, including
games that keep progress in a user profile. Visual novel imports keep their own engine detection
and multiple save roots. Managed releases keep their supplied settings.

## Review boundary

The [Host](../../../packages/launcher-core/src/extensions/workbench.ts) handles the built-in
`rezics.local` selection through the same preview and approval as an extension suggestion. It derives
the folder from the installed game again before using any submitted path. The evidence revision binds
the instance settings, executable, engine markers, folder identity and slot metadata. It identifies a
filesystem observation and makes no claim about the contents or authenticity of a game. The Host
checks for active games, mod roots and provider markers, recovers interrupted restores against the old
location and rechecks the evidence before saving. The desktop applies only the current window's
reviewed revision. The normal picker remains available if a check fails.

[Host fixtures](../../../packages/launcher-core/test/local-game.test.ts) cover discovery, stale evidence,
links, oversized and mixed folders, manual overrides and restore targets.
[Settings fixtures](../../../apps/library/src/plugins/local-game.test.tsx) cover ignore, retry, drafts,
approval and failure recovery.
