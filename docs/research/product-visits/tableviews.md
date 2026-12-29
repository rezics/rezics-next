# Can a private file replace a research database?

[Current contract](../../capabilities/knowledge/research-table.md)

**Use it for one researcher comparing a bounded set of sources.** A reader studying
a disputed crossing needs the number of witnesses and whether the account is direct.
A reader studying translations might ask for the translator and whether a passage was
abridged. A fixed year, source and reading status cannot express either comparison.
Putting “10 witnesses” into a finding permits a text search but loses the numeric order.

## Follow the comparison

I read public help pages and inspected the open source files below. I did not enter
a private workspace or run either competitor. The choices for REZICS are my assessment.

| Operation | Evidence | Decision for Notes |
| --- | --- | --- |
| Ask a project question | [Notion properties](https://www.notion.com/help/database-properties) describes adding a named property, choosing its type and editing a value according to that type. | Attach the question to this file. Keep a stable key through a rename. A count of zero remains distinct from an unrecorded count. Restrict counts to whole numbers and avoid conversions of populated fields. |
| Return to a comparison | [Notion views](https://www.notion.com/help/views-filters-and-sorts) distinguishes layouts and per-view settings. The guide explains ordering numbers by magnitude and selections by option order, combining filters and saving a sort for others. | Name a view of the same records. Save a conjunction of filters, one ordering, a layout and a board field. Keep exploratory changes temporary until explicitly saved. Shared defaults and nested Boolean expressions would solve larger problems. |
| Reclassify evidence | [Baserow Kanban](https://baserow.io/user-docs/guide-to-kanban-view) describes selecting the field behind the columns, showing unassigned records in their own column and changing a value by moving a card. | Let the researcher change Evidence without changing reading status. A keyboard or touch selector can move a card into or out of the empty group. The result should still be visible in the table. A move that excludes the record needs a way back. |
| Order the right population | In [Baserow 1.33.3, ViewHandler.get_queryset](https://github.com/bram2w/baserow/blob/1.33.3/backend/src/baserow/contrib/database/views/handler.py#L2768-L2817) the handler applies enabled filters and sorting to the query. [apply_sorting](https://github.com/bram2w/baserow/blob/1.33.3/backend/src/baserow/contrib/database/views/handler.py#L1971-L2019) orders the result. The [license](https://github.com/bram2w/baserow/blob/1.33.3/LICENSE) identifies the open source edition as MIT Expat and separates premium code. | Follow the population rule locally. At 200 records a scan and stable sort suffice. The Kanban observations above come from documentation, independently of this backend code. |

## A record beyond the first page

Use the local [Reopened Board fixture](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx).
Open **Source register**. Two sources have the same title. The pilot’s log, record 13,
is on page two. Return to **Witness accounts**. The log belongs above record 1 in
Direct because 10 is greater than 2. A page-local sort omits it. A descending text
sort puts 2 first. Record 7 has a witness count and no classification. Hiding the
empty group would silently drop that lead.

Try narrowing Evidence to Direct and reclassifying the pilot’s log as Indirect.
The card leaves the results. Undo should return to the same log. Keep a copy with
the narrow view saved, then reopen it and switch back to the register. The log,
other classifications and unanswered questions must all survive. The
[Web caller](../../../apps/web/src/knowledge/table/workspace.tsx) owns the visit,
the [reader](../../../apps/web/src/knowledge/table/records.ts) admits the entire
file, and a download is the only handoff.

**Reverse the recommendation** when two researchers receive separate copies and
both correct record 13. Opening the second file replaces the first. A matching ID
does not establish common ancestry or reconcile the changes. Even perfect board
navigation cannot supply a shared revision history, permissions or a safe merge.
Keep a shared database for that project. A 201st source also breaks this comparison
if the answer must be computed across the whole collection. Splitting it across
two files would make the same ranking mistake as sorting one page.
