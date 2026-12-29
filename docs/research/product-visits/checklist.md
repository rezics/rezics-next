# Which survey still needs a call?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

Two weekend surveys say exactly the same thing. Both have a check beside
“Count the nests”. Only one has a check beside the instruction underneath
to send the count to Robin. Before leaving the river, the volunteer needs
to know which report is still waiting.

**Choose Tasks → With unfinished tasks in Notes.** The unit in the results
is the saved memo. The volunteer sees the date, the bank and how many checks
remain. Opening either report keeps all the field instructions together.
Checking the last item and saving takes that report out of this search.
**All tasks done** brings it back with the same pin, tag and search words.

## Which decision belongs to the reader?

- [Memos Views](https://usememos.com/docs/usage/views) explains how to
  recover unfinished work by combining the presence of a task list with
  an incomplete item. It also shows a pin intersection. In the
  [MIT source](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE)
  the [filter builder](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/hooks/useMemoFilters.ts#L51-L82)
  combines a chosen view with further conditions. Three direct choices
  cover the field worker's question without asking them to type an expression.
  Clearing a tag or the task restriction can leave the other one in place.
- [Craft's task views](https://support.craft.do/en/plan-and-do/tasks/tasks-views)
  give a specific way to see completed work again. That matters immediately
  after the last check. An empty page with advice to change a keyword made
  the successful save look like a failed search. We now offer a direct way
  back to completed checklists at the end of a first, empty result group.
- [Notion's My Tasks](https://www.notion.com/help/guides/give-your-to-dos-a-home-with-task-databases)
  lets someone act on assignments from several databases. Keep an assignment
  system for deadlines and shared ownership. This volunteer needs the original
  private report, including the observations above the checklist. Nobody
  named in a memo receives a task or gains access to the writing.

## When the words stay the same

The [Memos filter design](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/docs/design/memo-attachment-filters.md#L10-L28)
distinguishes facts derived from a body from facts owned by a separate
relation. We used that distinction for checklists. Only an actual task
item in the accepted document counts. A checked parent cannot decide
whether a child is finished. A Markdown example in a paragraph or code
sample contributes nothing. This also avoids guessing task state from the
first few words in a search result.

[Try the Checklists example](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx).
Start with both North bank reports. After saving the remaining check, look
for unfinished work tagged **Estuary**. The first 128 tagged observations
record water levels. The next is the South bank report. Select **Pinned**
and search for Robin. Removing the tag and phrase separately keeps the
status. A [limited read](../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo)
can return an empty group with more to inspect. Only the final group can
settle that part of the search.

The desktop and phone visits used synthetic writing and the regular Notes
editor. The counter comparison used the public guides and pinned source.
There was no sign-in to another service. The [reader's guide](../../products/personal/knowledge.md#finish-a-checklist)
also covers reopening an item.
