# Can Tuesday’s memo join Monday’s unfinished note?

[Current contract](../../../apps/web/src/knowledge/writing.md#add-to-a-saved-note)

Keep Monday’s document open. The writer has changed its title and added a paragraph.
Tuesday’s memo mentions the fox twice. Only the sentence about the wheat field belongs
in the note. The station, travel arrangements and saved memo must stay where they are.

## What other products do

I read the following public instructions and source on 28 December 2026. These are
documented operations and implementation choices. I did not run private competitor
workspaces or test their access checks.

- [Obsidian Note composer](https://help.obsidian.md/Plugins/Note+composer#Extract%20note)
  starts with an editor selection and a destination picker. Extraction normally leaves
  a link at the source. Merging removes the original and retargets links. Both choices
  are consequential when the source doubles as a diary. Keep selection, drop automatic
  edits to the source.
- [Obsidian Web Clipper templates](https://help.obsidian.md/web-clipper/templates)
  can put a capture at either end of an existing note.
  [Craft templates](https://support.craft.do/en/write-and-edit/templates)
  distinguish creating a document from inserting into the current one. Here the
  writer already chose the destination by opening it. Appending at the end protects
  an existing selection while leaving earlier prose undisturbed.
- The [MIT-licensed Note Refactor plugin](https://github.com/lynchjames/note-refactor-obsidian/blob/7505c0a1e8aca24a8a0390a1b93770744206ff60/LICENSE)
  [constructs a path and checks whether it exists](https://github.com/lynchjames/note-refactor-obsidian/blob/7505c0a1e8aca24a8a0390a1b93770744206ff60/src/obsidian-file.ts#L20-L75).
  The same operation can create or append. Two REZICS documents can share a title.
  A path or title collision must never decide which document to change.
- The [MIT-licensed Joplin Templates plugin](https://github.com/joplin/plugin-templates/blob/9ce8016e472c21ea6ff41ab1b46cd45f45a9884d/LICENSE)
  [separates insertion into the selected note from creating a note](https://github.com/joplin/plugin-templates/blob/9ce8016e472c21ea6ff41ab1b46cd45f45a9884d/src/actions.ts#L14-L77).
  The insertion branch can resolve the note ID and dispatches an editor command.
  That is a useful precedent for preserving unsaved writing. Here the passage is
  literal text. Substitutions and added tags would change what was reviewed.

## Decision in Notes

The original Web editor offered the memo picker only before the first save. The
saved-page editor had a separate revision command. Enabling the picker alone
would let a newly installed grant expose the memo passage when the writer saved.
Even a correct check when opening the picker would be too early.

Use the existing selective picker inside the owner’s current editor. Review the
saved and proposed titles, exact page and selected text. Append one undoable edit.
Review the destination again at save. The [revision condition](../../capabilities/knowledge/access.md#revise-in-an-unshared-notebook)
checks the live audience inside the write. A lost reply can be retried without a
second append. A new save always checks again. This protects one writer’s decision
at save time. Sharing later can expose that saved writing.

**When another route is better.** An editor receiving a shared club report should
not have to remove readers just to add a public observation. Write ordinary prose
in the shared editor. For a personal remark, start a separate unshared note from
the memo. Neither case needs a hidden link to a personal timeline or a second
version of the existing report.
