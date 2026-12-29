# Which crossings did I just cite?

[Current contract](../../capabilities/knowledge/research-table.md#change-several-statuses)

**Use the local research table when one reader can identify the records to change.**
A footnote cites two ships’ logs. Three sources have the title
*The crossing from the islands to the mainland*.
One is a diary that the author has yet to read. Marking every search result as
cited would misrepresent the diary. Moving one card at a time also has a cost.
If page two contains just the second log and the board shows unread sources,
changing that log removes the entire page before the reader checks the pair.

## What determines the targets?

I read the public product guides and inspected the two tagged implementations
below. These sources describe different operations. I did not use private bases
or run the competitors. The decisions for Notes are my interpretation.

- **Notion.** In [Table view](https://www.notion.com/help/tables), hovering
  exposes row checkboxes. A menu edits properties across the selection. The
  Name header also offers a whole-database action. [Board view](https://www.notion.com/help/boards)
  groups by a property and allows dragging cards between columns. Keep the
  selection independent of layout. On a phone, expose each checkbox without
  hover. On an Evidence board a reader can mark both logs Cited while keeping
  their different classifications. Leave the group selector for individual moves.
- **Airtable.** The [batch update extension](https://support.airtable.com/articles/6559274760-batch-update-extension)
  targets a view, lets an editor configure field actions and supports undo and
  repeat runs. Reuse one reversal for a whole correction. A saved view of unread
  logs changes membership with every citation. Repeating the same command there
  tomorrow could affect completely different sources. Keep the exact selection
  local to this visit and require a new choice of status on each review.
- **Baserow.** The [Grid guide](https://baserow.io/user-docs/guide-to-grid-view)
  describes nonadjacent selection and a toolbar that appears after checking a
  row. In the [1.33.3 row handler](https://github.com/bram2w/baserow/blob/1.33.3/backend/src/baserow/contrib/database/rows/handler.py#L1934-L1977)
  ([OSE, MIT Expat](https://github.com/bram2w/baserow/blob/1.33.3/LICENSE)),
  prepared changes are keyed by ID. Duplicate IDs and missing rows are checked
  before collecting previous values. In Notes the file reader already requires
  unique numbers. Keep a set of those numbers, drop removed records and clear
  the set when another file opens. A matching number in another file has no
  authority over this one.
- **Grist Core v1.6.0.** The [grid selection](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/client/components/GridView.js#L675-L716)
  resolves view positions to row IDs. A separate [paste operation](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/client/components/GridView.js#L646-L670)
  separates additions from updates to numbered rows
  ([Apache 2.0](https://github.com/gristlabs/grist-core/blob/v1.6.0/LICENSE.txt)).
  Use the identity distinction. A rectangular paste or CSV reimport would be
  a poor way to target two nonadjacent records after a sort.

## Compare a pair in Notes

Open [Unread Logs](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx)
in the Web catalogue. **Research table** at `/knowledge?view=table` has 14 records,
13 unread. Select #13, source `00017`, switch to **Board** and select #14,
`00018`, on page two. The page count alone says nothing about the first log.
Review both numbers and choose **Cited**. The projection shows 11 remaining
matches and both logs leaving the filter. If #1 was included by mistake,
uncheck the diary in the review. On a narrow screen the locator stays beside
its own title and above its change.

Apply once. Keep a JSON copy with private IDs and check **All sources**.
Both logs are still on page two there. Undo returns to the original unread
board with #14 on page two. Keep a second copy. Reopening the first file
starts with 11 unread records, the second with 13. Neither restores a selection.
The [CSV handoff](tableout.md) still exports current results across pages,
all records or a template. Sending the unread results after the edit would
omit both cited logs.

**Reverse the recommendation** for a weekly approval queue. A supervisor
wants every record matching a live rule at execution time, including a new
fourteenth arrival. A checked page misses late arrivals by design. Use a
view-based batch operation with appropriate access and review instead.
Likewise, two people editing separate downloads cannot reconstruct one
shared approval history from the two files.
