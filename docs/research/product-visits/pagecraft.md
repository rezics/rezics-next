# Which Crossing should move?

[Current contract](../../capabilities/creation/editor.md#arrange-sections-in-a-personal-note)

**Use Notes to rearrange sections inside one private draft.** Keep a page organizer
for work that must move to a different document or acquire its own address. A writer
can tell two sections called *Crossing* apart by the river bridge and the ferry.
The child heading *Timing* belongs with the ferry. The selection on *Sundays*
should still be ready to change to *Saturdays* after moving the ferry above the bridge.

## What the writer could do elsewhere

On 27 December 2026 I followed **Table of contents** on Notion’s public
[formatting guide](https://www.notion.com/help/columns-headings-and-dividers#table-of-contents).
The guide scrolled to that section and added a fragment to the address. That was
a public help page. The editing actions below come from the vendors’ instructions.
I did not sign in to an editor or test their private selection recovery.

| Start and action | What the instructions establish | What to borrow |
| --- | --- | --- |
| Switch the Craft sidebar from folders to the document in [Navigation](https://support.craft.do/en/introduction/navigation). | Titles, subtitles, headings and subpages contribute entries. The navigation view stays out of exports. [Documents, Pages, and Blocks](https://support.craft.do/en/introduction/documents) also describes moving blocks between windows in one Space. | Keep the note’s outline local to the writing surface. A notebook tree changes a different record. A move between windows would need authority over two drafts. |
| Follow a heading in Notion’s [table of contents](https://www.notion.com/help/columns-headings-and-dividers#table-of-contents). | The writer can enable page navigation or add a block. Indentation communicates levels. Changing a heading updates the words behind the entry. Moving the contents block moves that index as a unit. | Show parent and level. Let the writer jump to edit the original. Inserting another block would add content to the writer’s revision. |
| Click or drag a heading in the active note’s [Obsidian Outline](https://obsidian.md/help/plugins/outline). | Clicking navigates and dragging rearranges a section. The short guide leaves duplicate names, exact boundaries and selection recovery unspecified. | Make the heading the handle for a section. A phone user can compare two destinations without holding a drag through a long scroll. |

The [Windows publishing comparison](../reading-and-writing/windows-publishing.md#craft-gives-the-document-a-web-address)
found that a former Craft address opened the guide root even though a different link
still reached the page. That example concerns public navigation. In a live draft even
a block number can change between opening a list and acting. Reusing a title or a
position against a different draft risks editing another passage.

## Two ways to define the moving unit

I inspected these source versions, independently of the public help visits.

- BlockNote [core 0.58.0, MPL-2.0](https://github.com/TypeCellOS/BlockNote/blob/3675d75ce0d1de2ad709d58a40746cee26360bae/packages/core/package.json)
  [records selection information](https://github.com/TypeCellOS/BlockNote/blob/3675d75ce0d1de2ad709d58a40746cee26360bae/packages/core/src/api/blockManipulation/commands/moveBlocks/moveBlocks.ts#L47-L157)
  for node, cell and text selections. Text has separate anchor and head block IDs and
  offsets. Restoring only the smaller offset would forget which end of a backwards
  selection is active. REZICS already shifts both ends for a move of selected blocks.
  A section picked from a list also needs to handle a selection left in the bridge.
- Gutenberg [v20.0.0 block editor, GPL-2.0-or-later](https://github.com/WordPress/gutenberg/blob/v20.0.0/packages/block-editor/package.json)
  gives [list rows](https://github.com/WordPress/gutenberg/blob/v20.0.0/packages/block-editor/src/components/list-view/block.js)
  movement controls tied to a block ID. Its [moveBlocksToPosition action](https://github.com/WordPress/gutenberg/blob/v20.0.0/packages/block-editor/src/store/actions.js)
  checks move permission and checks removal and insertion when changing parents.
  Here the heading and subsequent paragraphs are siblings in storage. Moving only
  the heading block would strand the ferry schedule under the bridge. Infer the
  whole interval from levels and restrict destinations to its peers.

## Work through a private note

These examples use the local [River survey fixture](../../../apps/web/src/stories/content/knowledge/knowledge-private.stories.tsx).
The [personal editor](../../../apps/web/src/knowledge/private-page.tsx) owns the draft and
revision decision. The editor package owns the live document and undo history.

1. Open the notebook note. Select the ferry sentence backwards. Open **Outline and
   statistics**. The quick tree pairs each title with its starting block number. **Arrange sections** shows
   the bridge at blocks 2–3 and the ferry at 4–7. The last two blocks in the latter
   are *Timing* and its paragraph. On a phone the same choice opens a sheet.
2. Search for *skiff*, then correct it to *Crossing*. Choosing the title puts the
   caret in that heading. For a reorder use the adjacent move button instead.
   The ferry offers **Move before Crossing** with the bridge text and **Move after
   Departure**. Station 1 under *Survey stations* is another H2, outside this group.
3. Dismiss and resume the old selection, or move before the bridge. One Undo
   restores the order. A separate edit can now change the selected text. **Save
   revision** is still a separate choice. The fixture reads back the body for
   the current visit only. It cannot establish durability or concurrent service behavior.
4. Search for *Station 24* beyond the first twenty results. Try moving Station 1
   after it. Searching titles only in the visible rows or in the quick tree would
   omit valid destinations in longer drafts. A stale list must be reopened. A selection
   spanning the bridge and ferry must be narrowed before swapping those sections.

## When to reverse the recommendation

Suppose the ferry schedule becomes an independently maintained page. The bridge
team needs read access to that page alone and an old link must reach it after a
move. Reordering blocks preserves their identity inside the note, but creates no
new page, audience or address. Use a document and its own access review for that
job. Even inside one note, moving only the ferry paragraph across a heading boundary
is a [whole-block edit](../../capabilities/creation/editor.md#move-a-passage-within-the-draft). Moving
the entire section would take the schedule too.
