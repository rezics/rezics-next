# Can a second passage survive the writer’s edits?

[Current contract](../../products/personal/knowledge.md#write-in-a-notebook)

A reader collects two copies of the pilot's question, adds a sentence of
their own and finds a reminder about a night train. They want three lines
in a single note. The first [memo handoff](passmemo.md) already selects the
right question. After that first insertion, the blank-note picker used to
disappear. The remaining captures could be weeks apart, outside the window
of a [weekly review](journal.md).

**Add one reviewed passage at a time to the end of the draft.** Keep the
writer's title, text, selection and destination. Each addition belongs to
the mounted editor's undo history. The original trip still takes the reader
back to the memo that started it.

## Why the end of the draft?

[Craft Quick Entry](https://support.craft.do/en/introduction/quick-entry)
can append text to a document or a daily note. Its document choice can
start with the previous destination. An open REZICS draft already has a
destination. Show that notebook and parent again before each insertion.
Appending gives the writer a predictable place to look even if they selected
a sentence before opening the memo.

[Memos Relations](https://usememos.com/docs/usage/memos) records a connection
visible at either end when access allows. Choose that model if later edits to
the original need to remain discoverable. Here a writer needs an independent
quotation which they can edit privately. A repeat of the last memo is useful
when quoting two different passages. Even identical words can belong in two
places. Mark that last source and leave the decision with the writer.

In [ProseMirror history 1.4.1](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/src/history.ts#L334-L339)
([MIT](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/package.json#L13)),
`closeHistory` separates a transaction from the previous undo event. The
[shared editor](../../../packages/editor/src/components/rich-text-editor.tsx#L853)
already applies this boundary when appending blocks. Replacing the entire
working document to insert a passage would lose that distinction. These
comparisons use public guides and source. I did not run the other products.

## A second pilot and a missing train

In [From saved memo](../../../apps/web/src/stories/content/knowledge/knowledge-memo-insert.stories.tsx),
open the pilot question tagged Research. Start a note, insert the question,
name the note and add your own observation. Open **Add a memo passage** and
choose the same question. Check the last-source message and cancel. The
other pilot entry has different timing and no such message. Add it, check
both occurrences and undo once. The title, question and observation remain.
Select a few words from the night train memo and add those instead. Save and
return to the original. The Research tag distinguishes it from the other copy.

On another visit inspect the rose, return to the list and inspect it again.
The fixture changes the source on confirmation. The railway worker disappears
on the equivalent read. In both cases the selection clears and the writer
can review another source. A shared notebook refuses the first save and
keeps the assembled draft for a change of location.

A blank start in **Lost response** also works. Begin with one saved memo.
Add a line and find the library reminder on the second page. Undo the addition
and reopen the picker. It reads page two again. A retry after the interrupted
save uses the original command. No further passage can alter this pending
write. Local Chrome visits at phone and desktop widths used synthetic
accounts and responses. They demonstrate the UI and its admission decisions,
without exercising a production server.

## Cost and limits

The [picker](../../../apps/web/src/knowledge/memo-insert.tsx) checks the
current saved head twice per accepted passage. It can reuse the applied
filters and bounded page position until the picker owner changes. It retains
no review text after closing. A current memo can still change after the
second read. Each selection creates fresh plain paragraphs. The
[combined size check](../../../apps/web/src/knowledge/memo-selection.ts)
and editor validation revisit the current draft on each addition. Repeated
appends cost the sum of the successive document sizes, each accepted body
bounded at 2 MiB.

Only a new note started with a saved memo offers this action. A previously
saved notebook page can have a different audience. Keep that page under its
ordinary editor rules. The [unshared condition](../../capabilities/knowledge/access.md#first-save-in-an-unshared-notebook)
guards the first save. Sharing the notebook later can expose the copied
words. Leave concealed material and unsupported sources in Notes.
