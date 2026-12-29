# Which count did Robin correct?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

One writer saved two copies of *Weekend survey* at the same minute. The first two
paragraphs match. One ends on the north bank, the other on the south bank.
Robin later reports that an empty nest was counted on the south bank.
The writer wants to find the correction next time they read that survey.

## Give one decision two ways back

Save the correction. Choose **Linked memos** → **Link a memo**. The same
text, date and label filters used for ordinary retrieval are available here.
Inspect the first candidate, go back and open the other. Only the last
paragraph settles the choice. **Link these memos** connects the correction to
that one survey. **From here** leads to the report. On the report, **To here**
shows the correction. The writer can leave the original wording intact.

| Reference | What the interaction tells the writer | Decision in Notes |
| --- | --- | --- |
| [Memos guide to linked notes](https://usememos.com/docs/guides/zettelkasten) and [memo properties](https://usememos.com/docs/usage/memos#linking-memos-with-relations) | A label groups a topic. A deliberate relation connects two individual notes. A pasted address stays in the text. | Keep the shared Nests label for discovery. Choose one current target and open it from either end of the reference. |
| [Notion backlinks](https://www.notion.com/help/create-links-and-backlinks#backlinks) | A page mention provides a return path subject to each reader's access. | Derive the incoming row from the source. Both endpoints must be saved by the same private account. A book, notebook or shared page gets no new access. |
| [Obsidian Backlinks](https://obsidian.md/help/plugins/backlinks) | Linked mentions and occurrences of a name answer separate questions. | A shared first line, date or tag never creates a reference. An excerpt can narrow the search. Read the whole candidate before linking. |

The [Memos service](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/memo_relation_service.go#L33-L91)
checks management of the source and prepares a set of related IDs. Its
[store](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/store/memo_relation.go#L86-L122)
distinguishes source and target queries and keeps comment relationships
outside editable references. The [MIT implementation](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE)
also [paginates a prepared list](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/memo_relation_service.go#L108-L141).
In REZICS a writer may have inspected just one window on one side. A single
change names one pair. It leaves unseen rows alone. The [reader](../../../services/kernel/src/content/memos/relation-page.sql)
bounds work in each direction before resolving summaries.

## Come back after a change

- If Robin corrects the number while the confirmation is open, read the new
  last paragraph and choose again. If the reply goes missing after the
  change is recorded, **Retry this same action** recovers the original result.
- Open a survey after a later edit to read today's wording. A reader who
  needs the earlier wording can open the survey's **Saved revisions**.
  Adding a reference does not insert a copy of the old wording into history.
- Open *Archive index*. One outgoing row reads **Unavailable reference**.
  Restore the field sketch from Trash and the link leads to its original
  memo again. Removing the retained link instead leaves both memos intact.
- Switch to **To here**. Twenty more recent drafts are in Trash. The first
  page has no visible rows. Page two still leads to *Ranger's reply*. A
  reader should never have to restore the twenty drafts to reach that reply.

The [three Web examples](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
use private synthetic notes. The [writer](../../../apps/web/src/knowledge/memo-relations.tsx)
and [agent operations](../../../packages/client/src/agent/knowledge-memos.ts)
share the [one-pair command and paging rules](../../../services/kernel/src/content/knowledge-contract.md#follow-private-memo-references).
These links stay inside the owner's saved memos. They do not travel with
plain text, a new notebook draft or a memo export.
