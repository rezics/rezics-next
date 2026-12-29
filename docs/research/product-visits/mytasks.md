# Which call did I finish?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

The North bank crew needs to call Robin twice at dawn and once at dusk.
The Estuary crew still owes a tally. Finding every memo with an unfinished
checklist used to leave the reader opening each one to mark a single line.

## Work through the list

Choose **My tasks** in the Notes sidebar or the workspace menu on a phone.
**Open** groups unfinished work by memo and capture date. Search matches
the memo, so a search for “Estuary” can also turn up “Wash boots”.
Use the arrows for more tasks in one memo and **Show more checklists**
for more sources.

Check the second dawn call. The box saves to the original memo and stays
in place for undo. Choose its words to see that passage in the editor.
**Back to list** returns to the same line. After refreshing, use **All**
to find and reopen completed work.

To start a checklist, type one task per line and choose **Add** or press
Ctrl or Command with Enter. The lines become one searchable private memo.
The view requires private memo search and read access. Creating a checklist
and revising an existing one each require their own permission.

## Why the source matters

[Craft’s task views](https://support.craft.do/en/plan-and-do/tasks/tasks-views)
allow document order and a separate Inbox. We kept the document grouping
and gave quick entries a memo from the start. Craft also offers
[cancellation](https://support.craft.do/en/plan-and-do/tasks/completing-and-editing-tasks).
A Notes checkbox has two states.

[Obsidian Tasks 8.8.1](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/2c6b0db41fd589ac810ebacf284b0ba3ad2ba899/src/Obsidian/File.ts#L282-L345)
([MIT](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/2c6b0db41fd589ac810ebacf284b0ba3ad2ba899/LICENSE))
checks a line’s location and can look for a unique match. Three identical
calls make the words alone ambiguous. [Notes](../../../apps/web/src/knowledge/memo-tasks-save.ts)
checks the saved revision and the task’s own ID. A changed memo needs a
fresh decision. Concealed or unsupported content gets no task preview.

In the local Web **Memo search → Unchecked** example, checking **#3**
left **#2** and **#5** open. The editor selected the right call with
“Robin” still bold. Undo restored three open tasks. Adding two more lines
made one memo, and checking its first line left the second open in the
editor. This visit used a simulated signed-in account.
