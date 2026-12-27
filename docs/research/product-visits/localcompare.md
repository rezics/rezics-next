# Which bell did each writer change?

[Current contract](../../products/applications/local-editor.md#when-another-program-changed-the-file)

Use Local Editor to recover one open Markdown draft when a second editor
saves over the same file. The last successful Open or Save gives the writer
a third reading to check. Keep the reviewed draft in a new file. Use a merge
tool with a known ancestor when the job involves branches or moved passages.

## What the references establish

These are observations from the linked source and public help. They do not
establish how installed applications behave on a particular filesystem.

- The MIT-licensed [Code OSS stale-save handler](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/contrib/files/browser/editors/textFileSaveErrorHandler.ts#L114-L137)
  offers comparison and an action that ignores the modification check.
  A repeat save from the conflict editor has its own help. Keep the entry
  from a failed Save. An overwrite override would defeat the local file grant’s
  revision check.
- [Obsidian Sync conflict resolution](https://obsidian.md/help/sync/troubleshoot#Conflict%20resolution)
  documents automatic Markdown merging, possible duplicates and a separate
  conflict file option since 1.9.7. The setting belongs to each device.
  A copy gives the writer a way back. Here the writer supplies a new name
  explicitly. This app cannot discover competing copies on a second device.
- [Meld’s file comparison](https://meldmerge.org/help/file-mode.html) supports two
  or three live editors and saves the focused one. Its [change controls](https://meldmerge.org/help/file-changes.html#change-actions)
  let the reader replace, delete or insert a block. In Meld 3.22.2,
  [the comparison engine](https://gitlab.gnome.org/GNOME/meld/-/blob/3.22.2/meld/matchers/diffutil.py#L429-503)
  distinguishes matching results from conflicts and walks two sets of changes.
  Its [merge engine](https://gitlab.gnome.org/GNOME/meld/-/blob/3.22.2/meld/matchers/merge.py#L31-68)
  considers further automatic resolutions. Both inspected files specify GPL
  version 2 or later. Take the distinction between overlap and adjacency.
  Keep only Source editable. Arrows move between passages, so their meaning
  survives when narrow panes stack. No modifier key decides what to delete.

## One draft, three differences

A synthetic manuscript repeats `The bells rang.` on lines 4 and 5. A writer adds
`二度目 🔔` to the second line. An external editor changes the first to
`At dawn, bells rang.` and revises a letter on line 11.

A direct comparison can line up the surviving identical sentences and offer
an insertion and a deletion. Taking the insertion and keeping the writer’s
addition would leave **three** bells. Even distinct opening lines can collapse
into one replacement, where keeping both repeats the entire pair.

1. **Save → Compare** shows line 4 changed on disk. **Right** shows line 5
   changed in the draft. Check the later letter too. The window compares
   each side with the same saved lines. When equally short alignments exist
   for equal line counts, keeping line numbers can avoid a spurious move.
2. Choose a particular reading first if necessary. **Keep 3 separate edits**
   with no prior choices takes the changed side of all three. **Review draft**
   shows two bells and the revised letter. Nothing has been written.
3. Change the letter again before applying. The read-only check rejects the
   proposal. Close, compare again and review the new wording. Apply to Source,
   undo once to recover the writer’s lines and redo to restore the combination.
   **Save a Copy** under an unused name, then reopen it.
4. If the file disappears instead, the failed check leaves the draft intact.
   Compare it with **Last saved** from this visit. That text cannot tell
   the writer what vanished. Save a new copy without recreating the original.

In the local visit Chromium ran the desktop renderer against the Rust
[file operations](../../../apps/local-editor/src-tauri/src/files.rs) through
a temporary adapter. The picker was simulated. The original and copy were
real temporary files. The reopened copy preserved the byte order mark, mixed
line endings and the final line without a terminator. The same paths through
an installed WebView and a sync service remain unverified.

## When the decision changes

Now let the external editor replace both lines 4 and 5 together. The writer
still changes line 5. The disk passage overlaps the draft edit. **Both changed**
leaves that passage undecided even when the later letter can be taken in
one step. Expand **Last saved** and check the exact words. Keeping both
concatenates the readings and can repeat line 4. Edit the result in Source
before saving if neither reading is sufficient.

If a collaborator moved the whole quotation to another chapter, a deletion
and a distant insertion can represent one editorial decision. Disjoint lines
alone cannot establish intent or ancestry. Review the two locations together
or use Meld with the actual base, especially when the selected path may have
been replaced by an unrelated file. The [worker limits](../../products/applications/local-editor.md#design-and-limits)
also rule out promising automatic alignment for a wholesale rewrite.
