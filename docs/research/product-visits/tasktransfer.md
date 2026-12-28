# Will the recorder still be checked?

[Current contract](../../../apps/web/src/knowledge/memo-import.md#bring-a-checklist-from-memos-or-markdown)

A field worker has charged the recorder but has yet to walk the ridge. They
want to check the next task in Notes without retyping a morning's work.
Bring the Memos export or the individual Markdown file. Expand the entry,
check the count and the indentation, then select it for a private copy.
Use Notes JSON for a later transfer between Notes accounts. A reading copy
cannot carry the state of a checkbox.

## What the file means

I read the public guides and versioned sources below. I did not sign in to
Memos or run its exporter.

- The [Memos writing guide](https://usememos.com/docs/usage/writing-markdown#checklists)
  shows a checklist with two outstanding tasks and one completed task. In
  [Bullet Journal](https://usememos.com/docs/guides/bullet-journal) the
  unfinished-work filter finds a memo as a whole. A prose observation can
  sit beside a real task without becoming one.
- The [export guide](https://usememos.com/docs/usage/export-import) and
  [0.31.0 file contract](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/docs/design/memos-export-format.md)
  ([MIT](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE))
  put the original Markdown in a separate file. The paired JSON carries
  metadata. A pin says nothing about which step is complete.
- [GFM §5.3, examples 279 and 280](https://github.github.com/gfm/#task-list-items-extension-)
  defines the marker in the first paragraph of a list item and demonstrates
  mixed completion in a nested list. A space inside the brackets leaves the
  task open. Either case of x marks it complete. Whitespace separates the
  marker from the writing. The spec leaves interaction to the application.

In [prosemirror-markdown 1.14.3](https://www.npmjs.com/package/prosemirror-markdown/v/1.14.3)
(MIT), I inspected the installed `src/from_markdown.ts`. The default list
handler creates an ordinary item. Its attribute hook can also inspect the
token stream. That is the point to distinguish a real marker from an escaped
bracket. Looking only at the rendered paragraph would turn both into tasks.

## One entry, two levels

```md
- [ ] Walk the **ridge**
  - [X] Charge recorder
  - [ ] Ask about the roost
- Parking is free
- [x] Label samples
```

The [opt-in reader](../../../packages/document/src/markdown.ts) groups
consecutive task bullets, keeps the parking note between the two groups and
leaves the recorder under the ridge. Each task keeps its own completion state. The
[import preview](../../../apps/web/src/knowledge/memo-import-row.tsx) shows
two of four complete. The selection box beside the filename controls which
memo gets saved. To change a task, open the saved copy in the editor.

In a synthetic Web visit I made a nested list with **Checklist** and Tab.
Opening the same kind of work from a Memos ZIP used to show ordinary bullets
with bracket text. After conversion I could reopen the saved copy, clear
the recorder checkbox and save again. The two JSON exports retained the
same block ID for that task, with its `checked` value changing from `true` to
`false`. The pin, capture date, both tags, bold word and spoiler mark survived.
Reimporting the first Notes JSON in a fresh visit and checking its export
returned a new memo with an identical Text snapshot. The local account
used in-memory operations.

Now compare those two versions. Identical words conceal different work.
**Check full text** inspects checkbox paths and completion when the words
agree. Earlier copies with literal brackets remain comparison candidates,
including copies with an appended filename and date. Review both before
skipping a capture. A match grants no permission to change the existing memo.

Only safely admitted Markdown up to 64 KiB can receive this extra parse.
Inspecting tokens and splitting mixed lists costs a pass over each candidate.
The new boundaries count toward the document limits. The visit keeps one
preview snapshot and the earlier text for comparison. Opening one comparison
still reads at most one saved body.

## When numbering carries the meaning

A laboratory instruction refers to steps 4 and 5 on a printed sheet. Memos
[0.31.0](https://usememos.com/changelog/0-31-0) explicitly supports toggling
numbered tasks. The [Text schema](../../../packages/document/src/schema.ts)
has separate ordered and task lists. Dropping the numbers to get checkboxes
would break the reference. Notes preserves the ordered list and warns that
its markers remain text. In the saved and reopened protocol I could still
check a task bullet under step 5. The downloaded JSON kept the list start
at 4 and both nested tasks checked. Keep the original if the numbers and
interactive states must travel together. Where numbering is incidental, change those steps to bullets in
a copy and review it again.
