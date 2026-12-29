# When the next draft uses different words

[Current contract](../../capabilities/knowledge/conversations.md#compare-passages-from-saved-drafts)

**Keep one exact passage while looking for its counterpart.** A writer remembers
“moon arch” from an older harbour map conversation and “survey pier” from a crew
interview. The interview never mentions the arch. Searching
for “survey pier” in both would locate the older message but lose the writer’s
selection of the second arch. The writer wants to check the two prompts before
treating the interview as a correction.

## From selecting files to selecting occurrences

[Visual Studio Code’s comparison guide](https://code.visualstudio.com/docs/editing/codebasics#_compare-files)
allows a writer to select a file in Explorer, then compare a second file with the
selection. In the [1.99.3 command handlers](https://github.com/microsoft/vscode/blob/1.99.3/src/vs/workbench/contrib/files/browser/fileCommands.ts#L186-L231),
one command keeps a resource URI and sets a context flag. A later command resolves
another resource and opens the two sides in the order chosen. A separate handler
can compare two resources already selected together. Both routes are useful.
Dialogue’s [same-search comparison](twodrafts.md) already handled the second case.

[IntelliJ IDEA’s comparison guide](https://www.jetbrains.com/help/idea/comparing-files-and-folders.html)
describes comparing a file with the current editor, a file outside the project or
clipboard contents. It also allows swapping sides. Keeping the first source while
finding another is the important part for this writer. Copying a paragraph to
the clipboard would lose the branch, question and revision needed to check it.
Selection order by itself says nothing about which source is more recent.

Those are public instructions and inspection of the
[MIT-licensed VS Code source](https://github.com/microsoft/vscode/blob/1.99.3/LICENSE.txt).
The following decisions come from the local Dialogue exercise. No external account
or private working document was used.

## An interview and the second arch

In the synthetic [private directory](../../../apps/web/src/stories/content/dialogue.stories.tsx),
narrow titles to “harbour map”. On the second page, search just copy 2 for
“moon arch”. Message 41 describes an old chart. Message 44 mentions two arches.
The first marks the ferry stop. The second marks the survey pier.

Previously the single-draft result offered only the branch. Choosing another
draft for the same search made comparison possible, but going back for a new
phrase lost the first choice. A title filter could also put an unrelated draft
at the same numbered position.

1. Choose the second mention in 44. Keep the occurrence and the words that found
   it in the open directory. Expose removal beside the search, including on an
   empty title result. A change of page clears the drafts checked for reading.
2. In the local exercise the *night crew* interview has a later answer about
   the survey pier closing before the last crossing. Find “survey pier” in that
   draft alone. Use A and B for the separate searches. Check both phrases and
   the revision identifiers in the comparison.
3. The map question asks which pier is in use. The interview asks where the
   crew landed. Closure before a crossing does not establish that the arch
   was moved. Return to A for the exact excerpt and open the branch for context.
   Returning to B can reuse its current search result.

## When to stop

A URI alone cannot distinguish two occurrences in one private draft. If a prefix
moves the second occurrence while the revision label stays the same, refuse the
comparison. Likewise, a changed revision or a denied read must retire the affected
choice. The other passage can still be used in a fresh comparison. The finder never
needs to keep a fourth full draft behind its three checked results.

If the task is to reconcile entire files or compare unsaved edits, the editor
workflows above are a better fit. Dialogue checks two saved passages. It cannot
establish that one draft superseded another or restore an earlier revision.
