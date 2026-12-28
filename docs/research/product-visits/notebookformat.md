# Can a field log keep its headings and unfinished work in Markdown?

[Current contract](../../products/personal/knowledge.md#take-selected-notebook-pages-with-you)

**Export a reading copy when a partner needs the procedure.** Two sections
called Crossing should still be findable. “Send the reading” must remain
unchecked under Day, even though the adjacent gauge reading is complete.
A line showing how to type a checkbox must never join the task list.

## What other tools preserve

- [Obsidian’s syntax guide](https://help.obsidian.md/syntax) documents
  headings, indented tasks, escaping and nesting a code fence inside a
  longer one. Preserve level and order, including repeated names. Choose
  a fence longer than any run of backticks in the sample. Leave out the
  language hint so a diagram directive stays a sample.
- [Notion’s export guide](https://www.notion.com/help/export-your-content)
  offers a ZIP with optional subpages. Some blocks such as callouts use
  HTML. Keep the explicit page checks and ZIP. For a portable field log,
  show losses before download and keep the remaining words inert. Adding
  HTML would introduce another rendering format for readers to interpret.
- [Joplin’s portability guide](https://joplinapp.org/help/apps/import_export/)
  separates Markdown files from JEX backups. Its [Markdown exporter](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/lib/services/interop/InteropService_Exporter_Md.ts#L49-L80)
  rewrites links using relative paths at this [AGPL-3.0-or-later revision](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/LICENSE).
  Keep the existing [selected-page path rules](notebookout.md). A link
  example in a code block should have no effect on the file graph.

## Read the exported file

In the [Formatted export example](../../../apps/web/src/stories/content/knowledge/knowledge-folder.stories.tsx),
choose **Export Markdown** and select Field log alone. Review shows two
body headings, one of two tasks checked and one code block. The five
reductions are the language hint, quotation structure, bold styling,
concealed passage and unselected page reference. Check the source with
**View Markdown**, then download and open `00-Notes/001-Field log.md`.

The prior ZIP kept only the page title as a heading. The same saved page
now opens with two level-two Crossing headings. Between them, Day contains
a checked gauge reading and an open delivery. The literal example stays a
paragraph. After the second heading the numbered steps begin at three.
The triple backticks, link and checkbox example inside the sample all stay
in one code block. Include the first Index under Field log and exactly one
link becomes active. The reduction count falls to four.

The [projection](../../../apps/web/src/knowledge/notebook-export-markdown.ts)
uses the same text for review, copying and ZIP delivery. Simple items have
a first paragraph and optional nested lists. Additional blocks, indentation
beyond 16 spaces or ordered markers longer than nine digits call for a
simpler rendering. Review counts omissions and simplifications per file. The folder
reader checks the resulting bytes and destinations before release. Each
delivery repeats the selected saved reads and ownership checks.

**Choose the native file for an editable return.** A quotation with an
important source, a layout-sensitive table or an exact revision citation
needs more than these files carry. The folder importer keeps Markdown
literal. Even a task-aware memo import can keep the entire sample as text
when it sees link syntax inside code.

These observations use public manuals, pinned source and synthetic Web
visits with keyboard and emulated phone input. The extracted ZIP entries
matched the copy view. The task-aware document reader and Bun’s Markdown
renderer both preserved the two states. No signed-in third-party client
or live notebook was used.
