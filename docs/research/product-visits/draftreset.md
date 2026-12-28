# When should Scripts interrupt a writer?

[Current contract](../../products/applications/scripts.md#keep-or-discard-a-draft)

**Ask when the next action would replace the only copy of changed text.**
Opening a reference, browsing another release or returning to the current
draft can all leave that copy intact. Choosing to edit a different file
can erase it. Put the decision at that last step.

## Two ways to leave an editor

The [VS Code editing guide](https://code.visualstudio.com/docs/editing/codebasics#_save-auto-save)
describes explicit saving by default and a dot on the tab for pending edits.
[Hot Exit](https://code.visualstudio.com/docs/editing/codebasics#_hot-exit)
covers a different event. Backups can preserve unsaved files when quitting
the application. The [close path](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/browser/parts/editor/editorGroupView.ts#L1699-L1726)
in VS Code 1.100.0 ([MIT](https://github.com/microsoft/vscode/blob/1.100.0/LICENSE.txt))
can skip the question if another group keeps the editor open. The
[decision handler](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/browser/parts/editor/editorGroupView.ts#L1784-L1855)
rechecks the file after asking. Cancellation stops the close, as can a save
that leaves the file modified. Choosing to throw the changes away reverts it.

Vim 9.1.0000 ([Vim license](https://github.com/vim/vim/blob/v9.1.0000/LICENSE))
makes the destination explicit. In the [editing manual](https://github.com/vim/vim/blob/v9.1.0000/runtime/doc/editing.txt#L176-L192),
ordinary editing can refuse to abandon a changed buffer. Keeping it hidden
or automatically writing it changes that decision. The
[file commands](https://github.com/vim/vim/blob/v9.1.0000/runtime/doc/editing.txt#L205-L243)
distinguish opening another file with `:edit! {file}` from starting empty
with `:enew!`. The [confirmation example](https://github.com/vim/vim/blob/v9.1.0000/runtime/doc/editing.txt#L1250-L1268)
asks about outstanding edits on quit. These observations come from the
manuals and published source. Neither desktop application was run.

## Two files named River walk

In the earlier Scripts manager at phone width, one click beside **Save and
review** cleared a 64-line draft. Discarding returned to Catalogue just as quickly.
On desktop, choosing **Edit** for another release blocked the switch and
offered an unrelated access refresh. Returning via **Draft** recovered the
words but put the selection and scroll at the start.

Give the two files the same name and version, with namespaces
`east.example` and `west.example`. Select “dawn” backwards in the east
draft, then inspect the west release. Only **Edit** should ask to replace
the east draft. Name both files in the question. Focus **Keep editing**
so pressing Enter is safe. If the target disappears while the question is
open, remove the discard choice. An author who approves the switch should
start at the beginning of the west file. Discarding a later edit there
should show the saved west text again.

In a local Chromium render with plain mock text, cancellation restored the
backward selection on line 31 and the editor's 500-pixel scroll offset.
A simulated save failure left the draft protected. Withdrawing the west file during
review left only the return to the east draft. This exercised the manager
with in-memory inputs, without running a script or installing an extension.

## When the answer changes

Suppose the author opens the east file, changes “dawn” to “noon”, then
undoes the change. Opening the west file now loses nothing. A rule based
on whether the author ever typed would still interrupt the switch. Compare
the current text to the opening text instead. That costs at most a
pass over the text per edit and retains one opening value in the tab.

For a writer who needs two unfinished versions tomorrow, use an editor with
separate buffers and recovery. Scripts has one draft and no such backup.
Automatically saving an unfinished version would create a catalogue release
and could fail validation. Keeping private drafts across sessions would
require its own retention and deletion choices.
