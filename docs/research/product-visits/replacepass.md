# Can a writer rename Mira without renaming the star?

[Current contract](../../products/applications/local-editor.md#replace-a-name-across-chapters)

**Choose Local Editor when the writer can identify the right occurrences in
one Markdown draft.** Keep a workspace editor for changes spanning several
files. Before choosing a tool, count the exceptions. A new spelling can
contain the old one, and an unrelated name can survive every case filter.

## Follow two identical sentences

In a manuscript called *Northbound*, the narrator repeats a line from a
letter. The quotation must retain the name Mira. The narrator should now
say 澪. Later chapters name a boat MIRA and describe the star Mira.

| Source location | What a match tells us | Decision |
| --- | --- | --- |
| Lines 4 and 5 | Each starts with the same ferry sentence. | Keep the quotation on 4. Change the narration on 5. |
| Line 6, columns 8 and 22 | The person addressed and the person speaking have the same name. | Decide separately. If both change, read the sentence after both edits. |
| Line 7 | The capitalized name occurs in a note on astronomy. | Leave the star alone, even with Match case on. |
| Line 71 | The name follows Japanese text and a bell emoji. It is result 21 with case matching off. | Take this occurrence with line 5, across the page boundary. |

Two convenient shortcuts fail. Replacing the first copy of the sentence
changes the quotation. Changing every capitalized Mira catches the star.
The writer needs an occurrence in a specific revision, plus enough of that
revision to judge it. A repeated title, a saved phrase or a page of results
cannot identify the set.

## What the other editors offer

I opened the public documentation for VS Code, Zettlr and CodeMirror and
read the source linked below. The product interactions here are documented
behavior. I did not run installed copies of the other editors.

**VS Code separates the starting text from the search boundary.** In the
[editor Find control](https://code.visualstudio.com/docs/editing/codebasics#_find-and-replace),
a selection can seed the query while the whole file remains in scope. A
separate option restricts the search to selected text. In
[workspace search](https://code.visualstudio.com/docs/editing/codebasics#_search-across-files),
the writer can inspect proposed differences and act at the occurrence,
file or workspace level. For *Northbound*, a continuous span from line 5
to line 71 still contains the astronomy note. Borrow the preview and
individual decisions. The scope here ends at one open draft.

In [Code OSS at cf7f2fc](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/editor/contrib/find/browser/findModel.ts#L445-L488)
([MIT](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/LICENSE.txt)),
the one-match command checks whether the editor selection coincides with
the match. The [bulk paths](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/editor/contrib/find/browser/findModel.ts#L491-L538)
distinguish gathering ranges beyond the highlight limit from constructing
a replacement for the entire model on a large unrestricted operation.
[Undo stops](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/editor/contrib/find/browser/findModel.ts#L561-L569)
isolate a command. A full-model rewrite here would discard the mapping
between unchanged breaks and their original separators. Keep the individual
ranges together through review, dispatch and undo.

**Zettlr makes selecting a match consequential.** Its
[Search guide](https://docs.zettlr.com/en/editor/search.html) describes
Enter in the replacement field first finding a match when necessary, then
changing a selected one. An empty replacement can remove text. Replace All
acts immediately. For a writer who has only entered a search term, a blank
second field in Local Editor means the decision is unfinished. A checked
set deserves a review step. **Replace next** remains immediate for one
visible choice.

**CodeMirror supplies the transaction boundary.** Its
[search commands at 4db1811](https://github.com/codemirror/search/blob/4db1811530f9e77239e5de8bd7bb155ffc0377e0/src/search.ts#L456-L502)
([MIT](https://github.com/codemirror/search/blob/4db1811530f9e77239e5de8bd7bb155ffc0377e0/LICENSE))
check read-only state, map the next selection through a change set for one
replacement and collect matches for the bulk command. The latter would
materialize a range for every match of a common letter. Local Editor keeps
its existing paged literal search. It uses
[EditorState.update](https://codemirror.net/docs/ref/#state.EditorState.update)
to prepare changes in original coordinates and
[isolateHistory](https://codemirror.net/docs/ref/#commands.isolateHistory)
to keep the group apart from surrounding typing. The
[composition flag](https://codemirror.net/docs/ref/#view.EditorView.compositionStarted)
also covers input before the first composition edit.

## Where the writer returns

The [Find dialog](../../../apps/local-editor/src/find-dialog.tsx) owns the
query, case choice and checked offsets. Checking line 71 leaves the editor
selection alone. The [proposal](../../../apps/local-editor/src/replace-pass.ts)
uses the same immutable draft as the search. Review compares each original
snippet with the resulting text, including neighbouring changes. An intervening
draft edit invalidates approval. A disk edit is different. Only an explicit
Save asks the existing file owner to update the file, where a conflict can
lead to [comparison](markupmove.md). A proof can include the unsaved edits.

An individual change resumes after the inserted name. If Mira becomes
Mirabel, the old name is still present at the beginning. At the end of the
draft, **From start** lets the writer inspect it again before any further
edit. A reviewed group returns to the first changed occurrence. Back restores
the starting place. Undo restores the wording.

## Local observations and limits

In the Vite renderer with a simulated file port, the example had 54 literal
matches and 42 with Match case. In a wide light window and a narrow dark
window, checking results 2 and 21 preserved result 1. Back returned to the
same preview scroll position. Forward selected the new text. One Undo restored
the saved state. After Redo the explicit Save passed the expected string,
including its initial byte order mark and mixed CR, LF and CRLF separators.
A simulated disk conflict remained available for comparison.

In a second draft with 1,001 identical lines the last result remained
selectable. With 1,000 lines, one review covered the whole group and one
Undo reversed it. With a 500,000-letter paragraph, a jump beyond the paragraph
selected the right letter outside the visible window. Horizontal scrolling in
Source brought both the last letter and the following line into view on
separate visits. The [cost and limits](../../products/applications/local-editor.md#design-and-limits)
explain the trade. These are renderer observations with synthetic text.
Native picker behavior, operating-system input methods and filesystem writes
were outside this visit.

## When the recommendation changes

Split *Northbound* into forty chapter files and a glossary. Suppose 1,200
links need a new destination while quoted labels stay unchanged. A single
draft now hides most of the work. Two checked groups in one file cannot
demonstrate coverage of the other forty files. Use VS Code workspace search
with explicit file filters and inspect the difference for each destination.
If those links depend on aliases or generated slugs, check them with the
publishing system as well. Granting a Markdown editor one file supplies
neither a folder inventory nor a link resolver.
