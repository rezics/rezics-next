# Visual novel reading journal

Open an installed visual novel in **Library** and choose **Reading journal**. The default Overview shows the saved status, route counts and rating for this installation. **Open journal** returns to its editor without revealing notes. The journal works
offline for every engine. Each installation has its own journal, even when two editions share a title
or a REZICS Subject. Renaming the game, changing its [catalog entry](visual-novel-catalog.md) and
archiving then restoring the installation preserve the journal.

## Track a story

1. Choose **Plan to read**, **Reading**, **Paused**, **Completed** or **Dropped**. New installations
   start in **Plan to read**. Use the Library’s **Reading status** filter to find your backlog.
2. Give the story a whole rating from 1 to 10 or choose **Unrated**.
3. Use **Add route** for a path or ending you want to track. Give each one a distinct name and check
   it off when finished. You can edit or remove any row. The checklist counts your choices. Finishing
   one preferred route can be enough to mark a game **Completed**, even with unchecked alternatives.
4. Use **Add notes** to record where you stopped. **Reveal notes** shows existing notes. **Hide notes**
   or switching windows hides them again. Route names remain visible in the editor.
5. Choose **Save journal** to keep these changes on this device. The saved time is shown in local time. **Discard draft**
   restores the previous values. Launches, session length and save restores never change reading status.

The editor allows 100 routes, 120 characters per route name and 16,000 characters of notes.
Hidden notes are excluded from the page until revealed. The files are plain text. Anyone with access
to the local profile or a complete copy can read them.

For a guide that uses numbered saves, [draft a route note](../../../apps/library/backups.md#review-an-installation)
from a known guide reference, actual slot and snapshot ID. Review the private copy before importing it.
Only the player can confirm the slot.

## Pause a draft

Switch to **Saves**, **Overview** or another panel of this installation while writing.
**Reading journal** marks unsaved changes. Return there or choose **Open journal** in
Overview. Your writing and route checks are still editable, including unfinished rows.
Overview and Library show saved progress until you save. Reveal notes again to read them.

When leaving the game, including for a different installation of the same title, choose
**Stay** to cancel the move. **Return to journal** takes you to the editor.
**Discard and leave** drops the draft and continues to the requested destination.
Before archiving, finish or discard the draft and choose **Archive instance** again.
If a file operation is running, wait for its result. A blocked move never resumes on its
own. After a failed save, check the error and retry or copy your writing before reloading.

Drafts live only in this visit. The ordinary window close hides Launcher in the tray.
Save before quitting. A restart, renderer interruption or archive from another client
can end the visit without a prompt. See the [return and privacy study](../../research/product-visits/journalstay.md).

## Check recorded time

When [Game Footprints](../library/footprint.md#local-game-capture) is already enabled and the installation
has a linked Subject, choose **Check recorded time**. This adds up completed local sessions for that
Subject across installations. An active session and time before recording began are outside this total.
The journal never turns on recording, uploads history or reads footprints for Library cards. A failed
time lookup leaves the draft intact.

## Move a copy between installations

**Export journal** writes a new JSON file using the desktop file picker. Save any draft first. The copy
contains the game name, status, rating, route names and checks. Notes are excluded by default. Reveal
your saved notes and check **Include private notes** for a complete copy. Keep it somewhere private.
Exports omit local paths, installation IDs, Subject IDs, recorded time and game saves. Existing files
are preserved.

**Import journal** opens a file for review. Check the source and destination titles, rating, status and
route count. If the file includes notes, choose whether to replace the current notes. The default keeps
your local notes. **Use as draft** replaces the editable status, rating and checklist. Review the names
and checks, change anything you want, then save. **Cancel import** and **Discard draft** leave the saved
journal untouched. The new copy gets its own revision and update time when saved.

Switching panels keeps the import under review. Leaving the installation offers
**Cancel import and leave**. Switching panels, losing window focus or opening the leave
choice clears the private-note checkboxes. Check them again only if you still want to
include or replace notes.

## Storage and recovery

The [plugin contract](../../../packages/launcher-contract/src/visual-novel-journal.ts) exposes a batch of
summaries keyed by stable instance ID. A routine Library read opens only the compact index at
`instances/.visual-novel-journals.json` under Library storage. It contains status, rating, counts, update
time and integrity information. Only summaries for installed visual novels belong on the active shelf.
The index retains archived rows for restoration. The public summary excludes revisions, notes, route
names and Subject IDs.

The [journal store](../../../packages/launcher-core/src/plugins/visual-novel-journal.ts) validates the
selected active visual novel under the same lock used for archive and settings edits. It checks the
saved revision, marks the expected summary in the index, writes the private `journal-<revision>.json`
in the instance profile and publishes the summary by replacing the index. The marker contains only
summary fields and a revision. A game save backup covers different data. Back up the entire Library
profile together.

If REZICS Library closes during a save, the next Library read checks only installations marked as unfinished.
Archived installations wait until restoration. A save interrupted before its record was written leaves
the previous journal in place. A complete record matching the expected revision and summary restores
the new journal, including private notes. Opening, editing or exporting a journal also checks for a
single complete unindexed first save or one newer revision left beside the committed record. Recovery
verifies the installation ID, time, draft and revision before repairing the summary. It preserves
earlier records until the next reviewed save. Reload before editing or exporting a recovered journal.

- **Changed journal.** A different edit was saved first. Keep any text you still need, then choose
  **Discard draft and reload** to review the latest version before editing.
- **Damaged or missing data.** The editor refuses to overwrite a malformed record, broken reference,
  linked file, ambiguous revisions or invalid index. Keep a copy of the profile. Restore the index and instance records
  together from a consistent backup while Launcher is closed.
- **Rejected copy.** Select an exported UTF-8 JSON file of at most 256 KiB outside Library storage.
  Unknown versions and unexpected fields are rejected. The renderer cannot supply a file path.

## Design references

[PotatoVN’s local data guide](https://potatovn.net/usage/advance/data-exchange.html) distinguishes playing
status, time, ratings and comments. [Vnite’s release notes](https://github.com/ximu3/vnite/releases)
show list-level status and detailed personal notes. [Playnite’s library settings](https://api.playnite.link/docs/manual/library/libraryManager.html)
describe configurable completion defaults. These examples informed the separate summary and editor.

[Ren’Py persistent data](https://renpy.org/doc/html/persistent.html) can hold game-specific ending flags
with custom merge rules. The journal therefore leaves engine data alone and lets players define the
routes they care about. It never interprets save files or infers progress from public metadata.

## Verification

Run the offline store, desktop boundary and editor tests from the repository root.

```sh
bun test ./packages/launcher-core/test/visual-novel-journal.test.ts ./apps/library/src/main/plugins/visual-novel-journal.test.ts ./apps/library/src/plugins/visual-novel/journal.test.tsx
```
