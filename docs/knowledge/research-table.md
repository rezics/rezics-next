# A private research table in Notes

Choose **Research table** from [Notes](../products/personal/knowledge.md) at
`/knowledge?view=table`. Start with **Add record** or choose **Open table file**.
The table lives on this page. Anyone who can read a downloaded file can read its contents.
Keep it somewhere private. Visitors and signed-in writers have the same file controls.
There is no account save, publication, team access or transfer to a notebook.

## Follow a source

Give each source a title. Add a page, call number or other locator, the publication year
and what you found. Use separate records for two passages from the same edition. The number
beside each title stays with that record across edits and downloads. Select the title to read
a long finding or edit the record. **Apply** changes the current table. **Discard edits**
returns you to the same view.

Search across titles, sources and findings. Add an exact year or status to narrow the results.
**Board** groups the current page by **To read**, **Reading** and **Cited**. Change a card's
status with its selector. Switch to **Table** to see the same edit. Changing status can put
a record outside the current filters. Clear the filters to see it again or choose **Undo**
to reverse the last edit. Deletion removes the record from both views.

## Keep the whole table

1. Finish editing the current record. Choose **Keep a copy** and **Download JSON**.
   The file includes every record, even those outside the filter or on other pages.
   If the download fails, select all the JSON and save it as a UTF-8 text file with a
   `.json` extension.
2. Check that the file arrived before choosing **I have my copy**. Keep a new copy after
   further changes. Leaving, reloading, changing language or changing session clears the visit.
   A browser may close without showing a warning.
3. Return to **Research table** and choose **Open table file**. Check the file name,
   record count and first titles. Replacing the current table discards its changes.
   Cancelling or selecting an invalid file keeps the current work intact.

## File and work limits

The [file reader](../../apps/web/src/knowledge/table/records.ts) accepts a closed JSON
object with `format` equal to `rezics.research-table.v1`, a positive safe integer `nextId`
and an ordered `rows` array. Each row has a unique positive safe integer `id` below
`nextId`, a nonblank single-line `title` (160 UTF-16 code units), single-line `source`
(320), `finding` (1,800, LF line breaks), `year` (integer 1–9999 or null for unrecorded)
and `status` (`queue`, `reading` or `cited`). Title, source and finding are plain text.
A file can contain untrusted URLs. The page never follows them. IDs have meaning within
one table. Opening a different file replaces the working set without merging IDs.
View, filter, undo and reader state stay outside the file.

The thirteenth record is the first one a search of rendered rows would miss. Filter all
200 possible records before slicing 12 results and grouping that page. One comparison
pass reads at most 456,000 UTF-16 code units of stored text against a query of at most
160 units. Status changes and deletes replace one bounded array and retain one undo step.
The file picker rejects more than 3 MiB before reading. Even six JSON bytes per text
unit leave room for all 200 rows with keys and formatting. A 201st record or an exhausted
ID sequence calls for a separate file. No request walks a person's notebooks or memos.

## Design evidence

[Notion views](https://www.notion.com/help/views-filters-and-sorts) show different layouts
of one database with view-specific settings. [Its board guide](https://www.notion.com/help/boards)
ties grouping to a property. [Baserow's Kanban guide](https://baserow.io/user-docs/guide-to-kanban-view)
describes moving between columns as an edit to a single-select field.
In [AppFlowy's BoardBloc](https://github.com/AppFlowy-IO/AppFlowy/blob/main/frontend/appflowy_flutter/lib/plugins/database/board/application/board_bloc.dart)
(blob `a2c6c895783c7d9967ac5b68f8134d5ba28f5cad`), the adjacent-group action looks up
the row by ID and requests focus in the destination after a successful move.

For this short research visit, keep one filter and page across layouts so readers can
compare the exact same subset. A selector supports a phone and keyboard without dragging.
Return focus to the moved record when visible. Otherwise show the effect beside Undo.
There is no independent card order, shared view configuration or free-form schema.
[Notebook-local databases](../knowledge-workspaces.md#release-priorities) still require
their own storage, indexing and release decision.
