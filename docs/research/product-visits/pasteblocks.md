# Insert a field report at the caret

[Current contract](../../capabilities/creation/editor.md#complete-authoring)

A writer has already described the crossing and written tomorrow’s plan. Between
them belongs a Markdown excerpt from a local log. It contains a heading, two
tasks with different completion states and a JavaScript example. The rest of the
chapter already has its own block identities and may contain references that a
Markdown file cannot express.

## What the writer needs to choose

In the mounted Knowledge private note and Studio manuscript, ordinary paste
put the hash marks, brackets and backticks into the draft as text. **Edit block
Markdown** refused the excerpt because a single paragraph cannot become three
blocks in that operation. Both outcomes are useful when the writer intends to
quote syntax or revise one block. The missing choice was to convert just the
excerpt, check it and keep writing at the same place.

| Evidence | Decision |
| --- | --- |
| Craft’s [keyboard guide](https://support.craft.do/en/introduction/shortcuts) distinguishes normal paste and paste without formatting. | Keep existing clipboard choices intact. Make conversion a named action in More tools and Commands, with an ordinary source field that also works on a phone. |
| Obsidian’s [formatting guide](https://obsidian.md/help/syntax) describes task states, code fences and language tags. In its [source examples](https://github.com/obsidianmd/obsidian-help/blob/master/en/Editing%20and%20formatting/Basic%20formatting%20syntax.md) the fence length can protect nested examples. | Show the actual checkbox states and code body before insertion. Keep example syntax inside a fence literal. The preview cannot toggle a task or follow a link. |
| Notion’s [import guide](https://www.notion.com/help/import-data-into-notion) covers whole files, headings, lists and code, and cautions that anchors and nonstandard extensions can import poorly. | Use the local selection only. A file or folder importer is better for transferring many documents. This action cannot transfer attachment paths, references or a vault. |
| Tiptap’s [Markdown editor API](https://tiptap.dev/docs/editor/markdown/api/editor) and [v3.20.0 implementation](https://github.com/ueberdosis/tiptap/blob/v3.20.0/packages/markdown/src/Extension.ts#L122-L153) under [MIT](https://github.com/ueberdosis/tiptap/blob/v3.20.0/LICENSE.md) explicitly request Markdown, parse the input and delegate insertion to editor commands. | Reuse the separation of parsing and insertion. Here the shared document parser supplies fresh identities, then the existing editor insertion command receives the very snapshot shown for approval. No new Markdown dialect or editor dependency. |

These comparisons use public manuals and open source. They do not establish
equivalence with the other products’ paste or undo behavior.

## Return to an unfinished draft

In a private Knowledge journal, the author added two lines below the first
Crossing heading and left a blank paragraph between them. In Commands,
**Insert Markdown** identified paragraph 5 as the destination. After review,
the heading, checklist and example appeared before that paragraph. Its caret
was ready for the next observation. The second Crossing heading and an older
nested checklist remained intact. Undo restored the working draft, including
the two lines added before opening Commands.

In Studio, **More tools** opened the same review in a sheet. Returning to the
source kept the original spacing and punctuation. When the destination changed
during review, the editor preserved the newer text and selected the source
for copying. The author could close the sheet and choose a new destination.

A private note can also use the Text profile. It cannot hold this checklist,
so the action stays out of its tools and Commands. A writer quoting Markdown
syntax can still paste it as plain text.

## A successful parse can still lose content

A standalone reference definition such as `[pier]: https://example.invalid`
can vanish from the visible text when Markdown consumes it. An unfinished
fence can absorb the rest of the excerpt. A wiki link such as `[[**West**]]`
can lose literal asterisks. Checking only that parsing returned a document
would admit all three risks.

The [review](../../../packages/editor/src/components/editor-markdown-insertion.ts)
accounts for each nonblank line against its resulting block or list item,
including the original task marker and the entire code fence. It uses the
same source checks as the single-block editor. This deliberately refuses
some valid Markdown, including wrapped paragraphs and nested lists. Plain
`[[West]]`, math notation such as `$x$` and literal HTML can remain text.
A writer can revise a refused excerpt without retrieving it from the clipboard.

Try the [survey example](../../../packages/editor/README.md#insert-several-markdown-blocks)
and change the destination before confirming. A review of the old draft cannot
insert into a different paragraph. The unchanged empty paragraph gives the
writer a place to resume after the code, and undo returns the original blocks.
The review is local and temporary. No change to collaboration permissions,
saving or publication follows from opening it.
