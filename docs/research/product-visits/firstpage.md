# Start a notebook page before choosing where it belongs

[Current contract](../../products/personal/knowledge.md#write-in-a-notebook)

A reader has an opening sentence, two train memos and no notebook.
The earlier **New private note** required a Subject and a notebook before
the first sentence. Extracting a passage dropped emphasis and refused a
checklist. Both choices made sense for an excerpt in a known destination.

## Let the writer decide later

[Notion](https://www.notion.com/help/create-your-first-page) offers a blank
page from navigation and lets the writer type directly into blocks.
[Craft Quick Entry](https://support.craft.do/en/introduction/quick-entry)
separates composing from the decision to create or append.
[Obsidian](https://obsidian.md/help/create-note) puts naming and formatted
writing in the same note. These are public instructions. In REZICS a first
page stays in the tab and can keep its default title. Choose an existing
notebook or supply a Subject for a new one only when ready to file.

[ProseMirror history 1.4.1](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/src/history.ts#L363-L368)
([MIT](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/LICENSE))
defines a boundary between undo events. The [existing editor](../../../packages/editor/src/components/rich-text-editor.tsx#L879)
uses that boundary for one append. Apply a group of reviewed memos together
so Undo keeps the sentence the writer typed first.

## From the first sentence to the saved page

In [Write from a memo → First Page](../../../apps/web/src/stories/content/knowledge/knowledge-memo-insert.stories.tsx)
at 390 px, I wrote an introduction and picked three memos. A hidden line
beyond the third excerpt stopped the preview. Removing that memo left
both choices. Moving *The empty platform* first kept its quotation and
emphasis. I checked the second task, created **Reading group** under
**The Little Prince**, confirmed the location and saved. The saved page
kept both headings and the exact Reader chapter link. The other link
kept only its label. Undo and redo at desktop width preserved the introduction.

The [selection](../../../apps/web/src/knowledge/first-page-blocks.ts) reads
up to ten current memo heads in order and checks each again on confirmation.
The copied blocks and the combined draft must fit the 2 MiB limit. This is
an editable copy. A task checked here leaves its source alone.

In **From Saved Memo**, a shared destination refused the first save. I
changed notebooks, saved the same draft and returned to the second of two
identically worded memos. In Traditional Chinese at 320 px, choosing to
stay kept the draft. These visits used the actual editor in Chrome with
synthetic account and storage responses. No live grant or phone was used.
