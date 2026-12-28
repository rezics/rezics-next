# The note before its first save

[Current contract](../../../browser/docs/notes.md#resume-a-new-note)

A surveyor types a count from the tide gate in Coastal archive. A colleague
asks about the hill survey, and the surveyor selects Hill survey in another
tab. Back in the first tab there is no tide gate note in the list. Where
should the surveyor look?

## Two kinds of interruption

In Browser's original **New note** form, the only copy of the text lived
in the form fields. Escape, Cancel and a change of workspace all removed
those fields. Opening **New note** again showed two blanks. Even a title
alone was lost. Retrying a failed write worked while the form stayed open,
but leaving to resolve the error destroyed the writing.

An existing note already had a different recovery path. The open tab held
the edited text, original revision and ordered reference IDs. After another
tab changed the saved text, **Save a copy** could keep the local edit in
Coastal archive alongside that newer version. A first draft has no saved
record to compare or recover.

## What a version history buys

[Obsidian File recovery](https://obsidian.md/help/plugins/file-recovery)
keeps snapshots on the device, indexed by file path. The default spacing
is at least five minutes, with seven days of retention. A reader can
inspect a snapshot and choose whether to copy its contents or restore the
file. This helps after a file is damaged. A few seconds of typing in a
form have neither a file path nor a guaranteed snapshot.

[Joplin Note History](https://joplinapp.org/help/apps/note_history/)
records revisions of modified notes every ten minutes and synchronizes
them. In [Joplin v3.3.13, AGPL-3.0-or-later](https://github.com/laurent22/joplin/blob/144ed593ccfd3ed4bb92e4e22046bb486cffc5b9/packages/lib/package.json#L7),
[the revision service](https://github.com/laurent22/joplin/blob/144ed593ccfd3ed4bb92e4e22046bb486cffc5b9/packages/lib/services/RevisionService.ts#L249-L270)
looks up a note by ID and selects a revision. The
[restore operation](https://github.com/laurent22/joplin/blob/144ed593ccfd3ed4bb92e4e22046bb486cffc5b9/packages/lib/services/RevisionService.ts#L277-L289)
removes the old ID and timestamps and saves a new record in Restored Notes.
A separate copy protects the current version. Browser can already offer that
choice for a stale edit, in the workspace where its links make sense.

## Resume in place

Give the original tab one [unfinished new note per workspace](../../../apps/browser/src/workspace/NewNote.tsx).
Keep it in memory for the life of that page. A workspace switch still
closes the editor. Hill survey can start its own draft and sees no title,
excerpt or recovery prompt from Coastal archive. In Coastal archive the
usual creation button becomes **Resume draft**. This also gives keyboard
users a predictable place to return after Escape. **Discard draft** takes
a second decision. Someone starting a second note in the same workspace
and tab must first save or discard the first.

On **Create and open**, check the workspace again under the
[library lock](../../../apps/browser/src/workspace/note-library.ts).
A switch while waiting cancels creation. After a successful write, a
failure opening the new tab has a different remedy. Open the note from
the list. Retrying creation would duplicate it.

If the surveyor needs yesterday's observations after a restart, save the
note before leaving. Version history would be stronger for recovering a
previous day's overwritten count. Providing that guarantee would require
deciding where completed and discarded words may persist, for how long
and who can read them on a shared profile.

## Evidence and limits

The comparisons above use published manuals and source. The local visits
used Browser's workspace and note tabs with fictional data and simulated
extension APIs. At desktop and narrow widths I interrupted creation,
returned to independent drafts, rejected a write and retried. After an
edit elsewhere, the saved original still linked to East while the new
copy retained East and West in order. Both files were named Index.md.
When West disappeared before the copy, saving stopped. Detaching the
missing reference let the surveyor save the draft with East alone.

In Chromium a second page with the same library opened an empty form.
Dismissing the reload warning preserved the first page's writing. Accepting
it cleared the draft. Browsers can suppress that warning, and a crash can
end the page without any opportunity to save.
