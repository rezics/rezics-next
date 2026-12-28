# Which ending did I save?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#concurrent-chapter-edits)

Use **Compare with latest draft** when a chapter save meets a newer draft. Read
the changes from the version you started with. If two devices edited the same
paragraph, choose a reading before applying the result. Revisit it in the editor
and save separately.

## The sentence that disappeared

On a laptop I added a paragraph to “A ticket for two” and tried to save it. The
other draft had gained a sentence about the date on a ticket. The old comparison
showed both passages and warned about replacement. **Keep my version for editing**
left the laptop text intact. After **Save draft** the new paragraph was there and
the ticket date was gone. The second chapter with the same title was a different
document. Reopening by title would have added another risk.

This was the routed Studio editor with a synthetic author and a recorded second
save. The two drafts in that example also have different block identities. It
would be unsafe to guess which sentence goes where. Studio still offers whole
version review in that case, with the replacement action behind a disclosure.

## Two editorial decisions

[Overleaf History](https://docs.overleaf.com/writing-and-editing/history-and-versioning)
lets a writer choose a version, restore a file and confirm before returning to
editing. It also distinguishes restoring a project, which takes comments and
tracked changes back with it. That scope matters. An author reconciling a single
chapter has no reason to change a Book's outline or its published text.

[VS Code's merge editor](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts)
distinguishes inputs, the result and a later operation to finish the work.
Its inline conflict commands include keeping both passages in sequence.
The [merge model at 1.96.4](https://github.com/microsoft/vscode/blob/1.96.4/src/vs/workbench/contrib/mergeEditor/browser/model/mergeEditorModel.ts)
tracks accepted choices and counts unresolved ranges separately
([MIT licence](https://github.com/microsoft/vscode/blob/1.96.4/LICENSE.txt)).
I read these public manuals and source. I did not run either product or connect
a project. Studio adopts the unresolved count and separate decision to finish.
Concatenating two versions of a sentence can make a bell ring twice in a scene
where the writer intended one correction.

## The same line twice

In the next chapter, paragraphs 2 and 9 both say “The bell rang twice.” A phone
edit adds a link and changes the count at the first crossing. The laptop edits
the title and adds a bold phrase at the second crossing. The starting revision and
paragraph IDs connect each change to the right place. Compare both occurrences,
apply and undo once. Apply again. If the phone then changes the title and final
paragraph, the next save should stop. Choose the phone title and the laptop ending.
The earlier linked correction should survive either decision.

For a rewritten scene split into several paragraphs, or a moved passage with new
identifiers, prefer the complete versions. Keep a private copy of the unsaved
writing before reopening. Copy the intended words into place and recheck links.
A line-oriented merge editor may be faster on long plain-text rearrangements.
It cannot by itself verify Studio's block identities, chapter language or saved
revision. This review does not provide live co-editing or a history of unsaved work.
