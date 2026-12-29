# What still needs doing at the river?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

The North bank survey lists three calls to Robin. Two are identical
instructions under the dawn ferry and one belongs to the dusk ferry. In
yesterday’s Estuary memo the crew still owes the warden a tally and needs
to wash its boots. Both parent observations are already checked. Which
instructions remain, and can we finish the second dawn call on its own?

On the earlier Web surface, **With unfinished tasks** gave a memo and a
count. **Show match** needed words from the text. **Review week** could
show the actual lines in a draft preview, but that draft records what was
open at review time. Checking off a call requires the original.

## What to carry over

[Memos Views](https://usememos.com/docs/usage/views) describes collecting
memos with incomplete tasks. In [Memos 26.11.3, MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE),
the [Markdown walk](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/markdown/markdown.go#L344-L355)
sets a memo property on encountering an unchecked item. A view like this
makes a good starting set. Filtering for “ferry” would still miss the
boots. Keep the original memo filters and let the reader choose which
bodies to inspect.

The [Tasks layout guide for Obsidian](https://publish.obsidian.md/tasks/Queries/Layout)
shows how a tree can bring along even children outside the query. Its
backlinks offer a way back to the source. In [Tasks 8.8.1](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/2c6b0db41fd589ac810ebacf284b0ba3ad2ba899/manifest.json)
([MIT](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/2c6b0db41fd589ac810ebacf284b0ba3ad2ba899/LICENSE)),
the [click handler](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/2c6b0db41fd589ac810ebacf284b0ba3ad2ba899/src/Renderer/QueryRenderer.ts#L377-L390)
opens a file at a resolved line. The [resolver](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/2c6b0db41fd589ac810ebacf284b0ba3ad2ba899/src/Obsidian/File.ts#L249-L345)
reads the file and checks the old line and the uniqueness of an identical
line among its strategies. These are observations from documentation and
source. The following choice is specific to Notes.

Show only unchecked items. Give each its nearest parent as context even
when the parent is done. Count every box in document order so the second
dawn call stays **#3** when **#2** is completed. Numbers describe the
displayed revision and can change when someone inserts or moves an item.
Use the saved document position and text to select the actual words.
Never look for a similar line in a new revision.

## Review in place

In the Web **Memo search → Unchecked** fixture, open 26 December 2026 in
**Journal**. Choose **Review week**, select North bank and Estuary, then
**Review tasks**. The selected memos replace any previous review beside
the editor, with the oldest first. The day stays put. From search, choose
**Review tasks** on a result and **Add to review** on another. Neither
route needs a common word.

Read at most ten selected heads in sequence. Each shows the capture date
and up to five unfinished instructions. The first line is a short preview.
The arrows read another group from that memo. If a read fails, retry it
without discarding the others. A hidden or unsupported body gets no task
preview. An empty instruction never borrows a child’s text. A saved
version change rebuilds the positions and labels the update.

Choose **#3** under Dawn ferry. Check the selected line in the editor and
**Save**. Return to **#2** and **#5** on North bank and the two remaining
Estuary jobs. On desktop, moving through the controls in order took 31
Tab presses from **Save** to the dusk call. The keyboard shortcut now
appears one Tab after **Save**. Press Enter on **Back to list** to focus
North bank and reach the dusk call in three more Tabs. On a phone tap
**Back to list**. Completing the last item
leaves a completed count in the review even when the result drops out of
the unfinished filter. The review lives only in this visit and clears on a
change of search or day.

For a recurring report across hundreds of files, especially one that must
show completed children beside unfinished work, I would use a saved Tasks
query with a tree. For a dated record of what the crew saw on Saturday,
I would use **Preview draft**. This review follows selected saved memos
through edits and cannot serve as a historical record or a complete list
of everything owed.
