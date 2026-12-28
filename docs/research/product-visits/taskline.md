# Add a cable without reopening the recorder

[Current contract](../../products/applications/local-editor.md#write-lists-and-tasks)

**Use Source to add a check beside the last one.** After charging the
recorder, the field worker remembers the cable. In the
[four-task field note](tasktransfer.md#one-entry-two-levels), press
**Enter** at the end of the recorder line and type `Pack the cable`.
Read the two lines together in Live Preview.

```md
- [ ] Walk the **ridge**
  - [X] Charge recorder
  - [ ] Pack the cable
  - [ ] Ask about the roost
- Parking is free
- [x] Label samples
```

There should now be **five tasks, two complete**. The parking note
is still prose. Repeating the last marker verbatim would claim the
cable was already packed. Keeping only the two spaces would attach
the cable to the completed recorder as a continuation of its text.

## Where should a check happen?

I compared the public guides and versioned source below. The hands-on
visit was in Local Editor.

- [Obsidian's task lists](https://help.obsidian.md/syntax#Task%20lists)
  allow nested items and checking a box in Reading view. That is a shorter
  path when the reader is walking down an existing checklist. Here a writer
  needs to carry on typing at the same position in a Markdown file.
- [Typora's Markdown reference](https://support.typora.io/Markdown-Reference/#task-list)
  describes clicking the box before a task and using Shift+Return for a
  line break. Local Editor keeps a visible indicator in the reading pane
  and gives the writer a choice of **Task** or **Ctrl+Shift+Enter** in
  Source. A cursor anywhere on the first line identifies the task.
- [CodeMirror's Markdown commands, 6.5.0](https://github.com/codemirror/lang-markdown/blob/6.5.0/src/commands.ts#L34-L67)
  ([MIT](https://github.com/codemirror/lang-markdown/blob/6.5.0/LICENSE))
  use list context to build a new marker and clear a completed checkbox.
  The [Enter command](https://github.com/codemirror/lang-markdown/blob/6.5.0/src/commands.ts#L107-L171)
  also handles moving an empty item up a level and renumbering following
  items. That helps with a continuously numbered outline. Consider a field
  protocol that refers to step 10 by number. In Local Editor, adding a line
  after `09)` proposes `10)` on the new line and leaves the existing step
  10 untouched. The writer can resolve the duplicate with the protocol in
  view. Enter on the empty item clears its prefix in one edit.

## When identical brackets mean different things

A line beginning `- [x] Last check` might be an example inside a code
fence opened thousands of lines earlier. A local pattern alone cannot
settle that question. The [source commands](../../../apps/local-editor/src/source-lists.ts)
read a list marker and its paragraph from the incremental syntax tree.
[Lezer Markdown 1.6.3](https://github.com/lezer-parser/markdown/blob/1.6.3/src/markdown.ts#L406-L474)
([MIT](https://github.com/lezer-parser/markdown/blob/1.6.3/LICENSE))
tracks block context. The editor keeps a leading byte order mark in
the file and lets the parser see the opening fence immediately after it.
Only the parser was added to the dependency graph. CodeMirror's existing
language adapter handles updates without loading a new editor or language
bundle.

A possible `[x]:` link definition anywhere in the file disables task
commands conservatively, even if the definition itself is an example.
The opening scan counts matching lines. Edits recount affected lines.
A command reads one line up to 32,768 UTF-16 units and never waits for a
full parse. A large block can still cost time to parse. Ordinary Enter
works while list context is unavailable.

[Live Preview](../../../apps/local-editor/src/manuscript-preview.tsx) uses
the [shared task reader](../../../packages/document/src/markdown.ts)
and the reader's disabled checkboxes. This preserves the distinction
between a real task and an escaped bracket or a numbered instruction.
An excerpt starting inside code or missing reliable context keeps plain
brackets. A zero-based ordered list can require the plain reader too.

## Back at the file

In a 1120 × 780 light window I reproduced the joined recorder and cable.
After the change I inserted the fifth task, reversed typing and continuation
separately, restored both, checked the cable and reopened it. In a 560 × 400
dark window I reached **Toggle task** with Shift+Tab and used Space to
return to the cursor. Save and Open preserved the five states, bold text,
original mixed line endings and missing final newline. The full checklist
fit in the compact preview.

The last task of a 4,302-line draft could also be continued and saved.
Prepending an unclosed fence to that draft left the same line literal in
Source and in the last one-line excerpt. These visits used Chromium and
a synthetic file bridge backed by temporary files. They exercise the
renderer and draft history. Native pickers and platform file replacement
were outside the visit.
