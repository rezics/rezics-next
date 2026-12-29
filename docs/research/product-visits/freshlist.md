# Which calls belong on the next North bank round?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

Yesterday's observer checked off the dawn ferry and recorded a private
result next to it. Two calls to Robin underneath are still open. One
confirms the group's departure and the other confirms its arrival. Today's
observer needs both calls, an unchecked ferry and a place to write a new
result. Duplicating yesterday's memo makes it look as though the ferry has
already run. Filtering to unfinished tasks would lose the parent altogether.

**Use Notes → Templates when the person on site decides what to repeat.**
Keep the saved memo available as evidence of yesterday’s work. Review the
exact words that will start today's checklist, including completed tasks.
Leave out the dusk round. Save after editing the new private memo.

## What counts as a template?

I read the public guides and the two implementations below. I did not sign
in to a vendor account or run the plugins.

- [Things templates](https://culturedcode.com/things/support/articles/2693493/)
  start with a deliberately prepared project or to-do. A tag helps find it
  in Someday. On iPhone a left swipe exposes duplication. Dates need another
  look on a duplicate. That works well when someone maintains a clean master.
  The most accessible original here is a completed report.
- [Obsidian Templates](https://obsidian.md/help/plugins/templates) inserts
  a chosen file from a configured folder at the cursor. Date and time
  variables fill in at insertion. For a new observation, preview one local
  heading and keep the working draft separate. This avoids splicing text into
  another day's report or interpreting someone's writing as instructions.
- [Memos](https://usememos.com/docs/usage/writing-markdown) documents
  open and checked Markdown tasks and keyboard indentation. Its
  [filter builder](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/hooks/useMemoFilters.ts#L51-L82)
  combines task-list presence with other criteria
  ([MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE)).
  A checklist filter is useful to find an earlier round. Only the actual
  items in the opened version can tell us what to offer for reuse.
- The separate [Obsidian Tasks 8.8.1 implementation](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.8.1/src/Task/Task.ts#L415-L495)
  ([MIT](https://github.com/obsidian-tasks-group/obsidian-tasks/blob/8.8.1/LICENSE))
  can create the next occurrence on a transition to done. It clears the old
  block link, task ID, dependencies and completion dates. The identity
  boundary is valuable here. Completion makes a poor trigger for a round
  with two outstanding calls.

**A different choice for a fixed timetable.** Suppose the ferry operator
must schedule the next inspection seven days after the last completed one,
including when everyone forgets to start a report. A recurring task with
a completion-relative rule fits that requirement. Templates creates nothing
until a person reviews the source, opens a new draft and saves.

## Follow the two calls

In [Daily Rounds](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
open North bank and choose **Templates → Use open memo**. On a later visit,
the Tasks filter and pages can reach older checklists. An exact memo ID
opens the current version directly. A review costs one private read and
delivery repeats it. A changed revision sends the reader back for a new
decision. Hidden content anywhere disqualifies the source.

Choose Dawn ferry, then tasks 2 and 3. Selecting a parent grants no consent
for either child. If only the arrival call is needed, choose 3 alone under
the parent. The numbers belong to the review. The draft gets fresh IDs.
This distinction matters when two labels are identical. A colon, question
or line break can separate an answer. A result written inside a short phrase
can still be visible, so review every label and leave sensitive ones off.
Tags are a separate choice.

The [writing guide](../../../apps/web/src/knowledge/writing.md#repeat-selected-tasks)
bounds the tree and label size. A checklist supplies only tasks, even if
the surrounding prose includes fields. The [blank field workflow](memoform.md)
still accepts a text file. A weekly summary keeps its historical status text.

## What happened in Notes

I used the regular Web interface with synthetic saved memos. Previously
Templates refused the checklist and **Copy to new memo** retained old checks.
With the new picker, keyboard selection on desktop and touch emulation at
375 pixels both produced three open tasks. I checked and edited only the
second call, saved, then reopened both reports. The first call was still
open. The original retained its checked ferry, private result and both
unfinished calls. The two sets of document IDs were disjoint.

Mooring changed between selection and opening the editor. The picker
required a fresh choice. Rookery's concealed task stopped review. Looking
up North bank by ID still let me start just the dusk round. On the phone
layout I also set aside a filled field draft, selected only the second
call under Dawn ferry, switched drafts twice and saved the checklist.
The heading said December 27 and the memo was captured on December 28.
The filled field draft was still available on the same page.
