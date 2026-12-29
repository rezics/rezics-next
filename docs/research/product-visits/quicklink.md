# Link the right shift report while writing

[Current contract](../../capabilities/knowledge/references.md#reference-identity-and-disclosure)

Two pages in the notebook are called *Shift report*. Only the North pier
report explains who brought the key back. The existing **Link a note**
picker lets an author inspect a target, but adds the reference after
the text. Here the link belongs between “Compare” and “before dawn”.

## A choice at the caret

[Notion](https://www.notion.com/help/create-links-and-backlinks)
offers a page picker within a paragraph. [Obsidian](https://obsidian.md/help/links)
accepts the same two opening brackets even when it writes a Markdown
link. We adopted the typing gesture and kept the existing Knowledge
component and manifest. A missing title never creates a page.

[Tiptap Suggestion 3.35.3](https://github.com/ueberdosis/tiptap/blob/v3.35.3/packages/suggestion/src/plugin/state.ts#L72-L174)
([MIT](https://github.com/ueberdosis/tiptap/blob/v3.35.3/packages/suggestion/package.json))
tracks dismissal, composition and the active range. In the
[shared editor](../../../packages/editor/src/components/editor-inline-query.tsx)
only an opted-in writer opens this menu. The literal stays in the paragraph
until the writer applies a choice. Escape leaves it there.

## Follow the result

In [Workspace → Quick Link](../../../apps/web/src/stories/content/knowledge/knowledge-workspace.stories.tsx),
type `[[Shift` or choose **Link a note [[** under the editor and type
*Shift*. Search uses the start of a title in this notebook. Check the path
and short code. Tap a result or use the arrow keys and Enter. Only the
chosen page supplies a private preview. Return to the list if the excerpt
says South pier.

Choose North pier. Tab to supply your own link text or leave a numbered
marker. **Apply reference** checks the selected page again before inserting
a live **About** reference. A changed version needs another choice. The
preview and folder path stay out of the source. Use the full reference
form for a fixed citation.

In the local signed-in example, undo restored the literal, redo restored
one reference and continued typing landed after it. After **Save revision**,
tapping the marker opened the North pier report in private inspection.
**Open current note** offers a separate tab. On that page use **Live links
to this page → Find live links → View context** to read the saved source.
