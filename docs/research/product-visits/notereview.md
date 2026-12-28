# Keep the corrected reading and the new passage in one Browser note

[Current contract](../../../browser/docs/notes.md#recover-an-edit)

A saved tab layout opens a pier log and the east index. In one tab a researcher adds
a paragraph about the west pier and attaches its index. In another tab they correct
32 cm to 36 cm, change the title and attach the north index. They save the second tab
first. Tomorrow the same layout should open the corrected log with the new paragraph.

## What a copy preserves

[Joplin's conflict guide](https://joplinapp.org/help/apps/conflict/) describes keeping
the local note in a conflict notebook, taking the remote revision as current and
copying the desired material back after comparison. A separate note is useful when the
two accounts should diverge.

In the original local Browser walkthrough, Ctrl+S on the stale draft left both versions
untouched. **Save a copy** preserved the 32 cm reading and west index under a different
note address. The saved layout still opened the 36 cm reading with the north index.
Reuniting them required finding the right note again and transferring the paragraph
and reference separately. Discarding the draft would lose both additions.

Use **Review changes** for a correction to this log. If the west team took its own
32 cm reading on a different morning, folding both readings into one corrected line
would change the meaning. In that case choose **Save a copy**, give it the second
date and leave the layout pointing to the original survey.

## What should require a decision?

[VS Code's merge editor](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts)
lets the reader compare versions and inspect the result before completing a merge.
Its [MIT-licensed implementation](https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/LICENSE.txt#L1-L5)
[groups differences against a common version](https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/src/vs/workbench/contrib/mergeEditor/browser/model/mergeEditorModel.ts#L35-L38)
and [distinguishes one-sided or equal changes from unresolved ones](https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/src/vs/workbench/contrib/mergeEditor/browser/model/mergeEditorModel.ts#L135-L156).

Browser has a common starting note in the editor and a fresh copy in the local profile.
Its plain text has no stable paragraph IDs. The [comparison](../../../apps/browser/src/workspace/note-review.ts)
uses at most one changed span per writer, with line numbers from the starting note.
The corrected line and the new paragraph can be chosen independently. Identical text
appears once in the result. The comparison keeps the actual separators and bounds
the line index to 4,096 entries per version. Overlap, repeated lines that make a
boundary ambiguous, an unsafe final newline or a larger input lead to a whole-text
choice. When both writers changed that text differently, the reader must choose
a version or write a combination. This can require more reading when either writer
edited several distant paragraphs.

Reference choices have their own identities. Retain the saved order, then offer
draft-only links in draft order. A removal on one side starts unchecked. The user
can restore that reference if the target still exists. A draft-only missing target
stays unavailable. The folder labels distinguish three files called `Index.md`
without reading them. The final [guarded write](../../../apps/browser/src/workspace/note-library.ts)
checks the saved note revision and selected link records under the existing profile lock.

## Return to the layout

Two Chromium tabs used the Browser workspace with a shared synthetic profile. After
**Review changes**, the reader kept the corrected title and line 4, the draft's line 7
and all three references. Cancel returned to the unchanged draft. A simulated storage
failure kept the result available for retry. A successful save reached the other tab
and survived reopening the same address. The original layout still pointed at that
one note. Its import receipt, indentation, blank lines, trailing spaces and final
newline survived the edit.

At 320 pixels, the reader used the keyboard to combine two different readings of
the same line, uncheck North and keep West. Going back preserved the choices.
Selecting a different workspace in another tab left the write in the original one.
A later edit or deletion prevented saving the old result. With notifications delayed,
a changed revision or renamed reference also stopped the write, and a fresh review
read the latest value. These observations cover the local UI and profile fixture.
They do not establish device sync, native window behaviour or recovery after closing
an unsaved tab.
