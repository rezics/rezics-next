# Who still needs to call Robin?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

The river crew has checked off “Call Robin” but still needs to wash its
boots. The ferry crew mentions the call in a paragraph, checked off a call
before leaving and owes a second call after docking. Someone has already
checked the parent item, “Return the keys”.

**Search Notes for “call Robin” with Tasks → With unfinished tasks.** Both
memos qualify. One contains an unfinished call. Neither a check count nor a
search highlight alone can distinguish them. Choose **Show match** on each.
In the river memo the call is complete. In the ferry memo the first mention
is outside the checklist. Jump to match 3 to see the unfinished instruction
under “Return the keys”. Open the excerpt to work at that line.

## Where the two conditions meet

[Memos Views](https://usememos.com/docs/usage/views) describes a reusable
view for memos that contain an incomplete task. In [Memos 26.11.3, MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE),
the [Markdown walk](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/markdown/markdown.go#L344-L355)
sets a property when it encounters an unchecked box. The
[filter schema](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/filter/schema.go#L289-L297)
reads that flag on the memo. The [Web filter builder](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/hooks/useMemoFilters.ts#L56-L66)
adds a content condition separately from the view. That separation is
useful when all the unfinished duties in reports mentioning Robin matter,
including the wet boots.

[Obsidian Search](https://help.obsidian.md/plugins/search) offers different
precision. Its guide documents task operators at block scope, including
`task-todo:` and `task-done:`, and an option to expand context. If a
dispatcher wants a queue made up exclusively of unchecked calls, use a
task-scoped search. In Notes a phrase in a completed item and an unfinished
item elsewhere in the memo satisfy the [two conditions](../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo). Changing that rule
silently would lose the river report.

I compared the public manuals and pinned Memos source. The example uses
synthetic files in the [Notes story](../../../apps/web/src/stories/content/knowledge/knowledge-memo-find.stories.tsx).
It does not depend on a vendor account or on importing someone else's data.

## What the excerpt can establish

Use the nearest enclosing checklist item in the saved editor document. A
parent supplies context, never its child's status. Plain text that looks
like Markdown is still prose. An [imported checklist](tasktransfer.md) and
one typed in the editor use the same task nodes. Flattening either into
text for copying would drop the checks, so transfer rules stay separate.

The [occurrence controls](nextmatch.md) keep all exact hits in reading
order. A numbered shortcut goes to an unfinished hit in the current batch
of up to twelve. If the first thirteen calls are checked off, the first
screen says **1 / 12+**. Choose **Check next matches for unfinished
tasks** to reach an unfinished fourteenth call in one step. Each request
reads the current memo again and checks only one further batch. If that
batch also has no unfinished match, it starts at its first occurrence.
The arrows still reach the intervening calls. A missing shortcut says
nothing about unread batches.

A phrase that joins two paragraphs can explain the result without
identifying one editable task. Concealed content stays out of these
previews.

Checking the item in the editor and saving removes the ferry memo from
the unfinished results. On a phone use **Back to list**. Switch to **All
tasks done** with the same words to check the saved line again. If the
saved version changes during inspection, refresh the results. A later
change on opening can show the latest memo without a selection. In either
case, check the current instruction before changing a box.
