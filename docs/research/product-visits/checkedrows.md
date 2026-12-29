# Which two logs will the reader receive?

[Current contract](../../capabilities/knowledge/research-table.md#send-selected-columns)

**Choose Checked records for an agreed list of sources.** A reader asks for
the logs numbered `00017` and `00018`. The researcher checks the first in
the table, switches to the board and checks the second on page two. A diary
has the same title as both logs. The researcher searches for *pier* before
downloading, to check a quotation from the first log.

## Three plausible files

In the local [Unread Logs example](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx),
the [status review](boardbatch.md) still listed both log numbers after the
search. I opened the previous **Export CSV**, added Source and downloaded
the default results. The discrepancy was visible in the file itself.

| Rule | Local records in the file | Consequence |
| --- | --- | --- |
| Current search | #6, #9, #13 | Discloses two unrelated records and loses the second log |
| Checked among matches | #13 | Silently drops the second log |
| All checked in file order | #13, #14 | Keeps the agreed pair even with the search active |

The first row describes the previous Web download. The second is a projection
of the same inputs. The third is the chosen operation. The local numbers in
this comparison never become CSV fields.

## A view and a selection answer different questions

I read the public guides and inspected a tagged implementation. I did not
export an outside workspace or test the hosted products with customer data.

- [Notion’s export FAQ](https://www.notion.com/help/export-your-content)
  offers the current or default database view. Its Markdown & CSV operation
  separates database values from page content. The [table guide](https://www.notion.com/help/tables)
  describes checking rows for bulk edits. Those checks alone do not establish
  which rows an export will contain. Keep a view operation for a changing
  reading list and name the checked operation separately.
- [MUI X Data Grid export](https://mui.com/x/react-data-grid/export/#exported-rows)
  favors a selection when present. Its [selection guide](https://mui.com/x/react-data-grid/row-selection/#row-selection-with-filtering)
  distinguishes clearing filtered selections from retaining them. In
  [v8.15.0 defaultGetRowsToExport](https://github.com/mui/mui-x/blob/v8.15.0/packages/x-data-grid/src/hooks/features/export/utils.ts)
  ([MIT](https://github.com/mui/mui-x/blob/v8.15.0/packages/x-data-grid/LICENSE)),
  the starting list uses filtered, sorted IDs, excludes footers and adds
  pinned rows. When a selection exists, the function keeps selected IDs
  from that list. For ordinary unpinned rows, retaining a filtered check
  in memory therefore need not put it in the output. In Notes, resolve
  checks against the entire local file and use matches to mark exceptions.

## Start with the cards

The [Notion board guide](https://www.notion.com/help/boards) offers a board
on a new page as well as a view on an existing database. On the original
empty Notes page, the Board switch appeared only after starting a table.
A researcher following a board shortcut could reasonably leave before
discovering it. The three status groups already exist. Show them at zero
when the researcher chooses Board and use the same **Add record** editor.
A card checked there remains checked when comparing sources in the table.

## Review the handout

Choose **Export selected**. Compare two checks with three results. Include
Source, move it before Title and add Finding. On a phone, compare the local
numbers and source codes above the quoted preview. The line break in the
first finding stays inside that field. Check the marker on the second log
and confirm its inclusion. If the second record is a mistake, close the
export and change the checks. Neither choice edits the source file or
resolves the private note. The [CSV format](tableout.md) cannot impose a
spreadsheet’s handling of zeros or formulas.

The harder return is [undoing a revised sheet](tablereconcile.md). In
**Table Handoff**, check the last field record on page two, compare a
correction to the first log and add a ticket. Applying clears the checks.
Undo restores the checked ferry record and the original comparison. Its
finding begins with `=2+3`. Selecting a second record and filtering away
the ferry requires separate decisions about including the hidden row and
keeping the formula-like text. Neither decision should survive a new preview.

**Change the recommendation** for a weekly list of *every* unread source.
Cite both checked logs and add an unread interview. The checks still name
two cited logs and miss the interview. Use **Current results** on the
unread view and inspect its count. When two files reuse the same local
record numbers, compare a stable source code before accepting corrections.
No selection can establish identity between those files.
