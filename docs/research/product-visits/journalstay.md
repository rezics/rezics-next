# Can I check my saves without losing a route note?

[Current contract](../../capabilities/launcher/visual-novel-journal.md#pause-a-draft)

A reader has two installations of Night Train. In the Reading copy, they check a
second route and write three paragraphs about the next choice. They want to check
Saves before committing to that interpretation. They might even open the other
copy in the command palette.

In the original Launcher renderer, returning from Saves restored one completed
route and the old note. The editor owned the draft and disappeared with its tab.
Keeping that tab hidden would still fail when a workbench view replaces the
editor. It could also leave a revealed spoiler in the document.

## When is a change safe to leave?

The [VS Code editing guide](https://code.visualstudio.com/docs/editing/codebasics#_hot-exit)
describes remembering unsaved work across application exits. It distinguishes
closing a window from exiting the application and allows users to disable this
recovery. In the MIT-licensed [VS Code 1.100.0 editor group source](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/browser/parts/editor/editorGroupView.ts#L1739-L1855),
closing an editor can request a save, abandon changes or cancel. The code checks
whether the editor is still dirty after trying to save. The same file distinguishes
a dirty editor from an editor already saving.

These are observations from the public guide and source. I did not run VS Code or
inspect its backup files. The useful distinction here is between moving attention,
ending a visit and knowing a write succeeded.

A reader with a hundred incomplete routes and a duplicate name cannot save a valid
journal yet. A Save and leave shortcut would have to take them back to validation.
Return to journal does that directly. A delayed write has a different risk. If a
failure arrives after the person requested Library, continuing the move would throw
away the only copy. Keep them in the game until they make another choice.

## One visit, two kinds of state

The [journal](../../../apps/launcher/src/plugins/visual-novel/journal.tsx) reads on
demand. One installation owns one bounded draft, the original saved revision, any
reviewed input and the current journal operation. The [game page](../../../apps/launcher/src/renderer/main.tsx)
is keyed by installation. A new title or another copy cannot inherit those values.
Switching panels drops the editor, its revealed text and its private-note opt-ins.
An extension can change the view without receiving the draft. Overview and Library
still use only the saved index.

The [departure choice](../../../apps/launcher/src/plugins/visual-novel/journal-departure.tsx)
uses the same safe initial focus and cancellation of pending departures as
[Footprints](../../../apps/web/src/footprint/run-departure.tsx). Launcher has local
view changes, workspace preferences and an archive command. Defer the move and its
shelf changes together. Require the reader to settle the journal before the normal
archive confirmation. Closing a review, checking an ending or changing panels
never saves, imports or exports anything by itself.

A frequent writer who needs to recover after a crash would benefit more from an
explicitly approved durable draft system like hot exit. Here an extra file could
preserve spoilers the reader never chose to save. The current host also begins
shutdown before destroying the window. A late renderer veto could leave the
window disconnected. This visit adds no backup files or shutdown interception.
A real quit, renderer loss or external archive still ends the visit.

## What the renderer demonstrated

On the Reading copy, checking the second route and writing three paragraphs
survived visits to Saves and Overview. The leave choice from Library reopened
the journal with the second check and notes hidden. After an explicit save,
Library showed two of three routes only for this copy. Reopening and revealing
the note showed the same three paragraphs.

In the [interrupted journal example](../../../apps/launcher/src/plugins/visual-novel/workspace.stories.tsx),
try saving a new note, then choosing Overview and Library while the write is
pending. The first attempt failed and left the game open. The next explicit
save sent the note with its original revision.

With the same synthetic desktop API I also reviewed a file, opted into replacing
notes, left the panel and returned. The file was still available, replacement
was unchecked and applying the draft retained the local note. The command palette
opened the other Night Train only after deliberate discard. Its journal was empty.
One counterexample took two attempts. After replacing the journal with an
extension view, Return to journal originally targeted the same heading as before.
The renderer mistook this for the previous request and left the replacement on
screen. A fresh navigation now opens the default editor without erasing the
preferred view. Cancelling a switch while creating a workspace also preserves
the name typed in that dialog.

The walkthrough used the Launcher renderer with keyboard and narrow touch emulation.
It does not qualify Electron shutdown, real file dialogs or on-disk recovery.
