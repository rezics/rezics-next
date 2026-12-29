# Finish the tart and keep the soup

[Current contract](../../capabilities/catalogue/recipes.md#recover-a-saved-dish)

Keep the guide open when a save fails. A cook who is still looking at the last
instruction can retry **Finish** or pause to deal with the soup. Closing the guide
suggests the tart is done, even if the tab will later offer to resume it.

## Where the second meal went

Start with [two dishes](cookreturn.md) from the
[recipe examples](../../../apps/web/src/stories/catalogue/recipes/recipe-supper.stories.tsx).
Save step four of the soup with five servings, B and checked lentils. Open the tart,
choose six servings and check just the carrot topping. Save step two.

If reading the list failed when the tart opened, its checklist used to start with
an empty set of saved dishes. A successful write after that interruption replaced
the soup with the tart. The same loss was possible after a good read. Leave the
tart open, advance the soup in another view sharing this tab's storage and then
finish the tart. Writing the old list back would undo the soup's progress. Neither
cook asked to change the soup while working on the tart.

## When to retry and when to review

[Club reading notes](../../../apps/web/src/library/collections/reader/collection-public-reading/session-notes.ts#L24-L63)
distinguish a missing notebook from one that cannot be read. Each submission reads
the notebook again and checks the selected session against the previous note before
keeping the other sessions. This is a useful rule for recipes with one difference.
A cooking save contains an ordered list of ingredient occurrences. Equal counts
can hide a change from checked filling to checked topping. Compare each occurrence
and its quantity as well as the instruction, source and servings.

In the [MIT-licensed Code OSS source](https://github.com/microsoft/vscode/blob/1.100.0/LICENSE.txt)
at 1.100.0, the [save error handler](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/contrib/files/browser/editors/textFileSaveErrorHandler.ts#L112-L159)
separates a newer file from ordinary write failures. A changed file offers comparison
or overwrite. [Compare](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/contrib/files/browser/editors/textFileSaveErrorHandler.ts#L247-L260)
opens the stored text beside the editor's text. [Retry](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/contrib/files/browser/editors/textFileSaveErrorHandler.ts#L295-L308)
repeats the save on the open model. These are source observations. A cook has a
short progress summary and a live checklist, so keep them together and avoid a
second editor or an unconditional overwrite.

- If the tab cannot read the list, offer **Reload saved dishes**. Loading a readable
  list again leaves the cook's step, servings and checks alone. The cook can then
  choose whether to save.
- If the soup alone advanced, keep its latest state and allow the tart action. A rule
  that rejected every change to the whole list would interrupt a perfectly valid finish.
- If the tart itself changed from six to seven servings, stop before removing it.
  Reload shows the saved seven beside the open six. The cook can pause, return to
  the newer save on a fresh reading or deliberately finish after review.
- If removal fails, stay on the final instruction. A second **Finish** checks again.
  An absent save can also become a new save while the guide is open. Check for that
  change before closing.

The [reader](../../../apps/web/src/features/catalogue/recipe-guide.ts) uses the same
bounded per-reader tab storage as before. A new browser tab or another device is
outside this operation. Rereading immediately before the change protects stale
views. It provides no transaction across independently running writers. A shared
kitchen with simultaneous remote edits would need an authority that can compare
and apply a change in one operation.
