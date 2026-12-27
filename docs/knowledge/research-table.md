# A private research table in Notes

Choose **Research table** from [Notes](../products/personal/knowledge.md) at
`/knowledge?view=table`. Start with **Add record**, **Add property** or **Open table file**.
Visitors and signed-in writers have the same file controls. The working table lives
on this page. Anyone who can read a downloaded file can read its contents.
Keep it somewhere private. There is no account save, publication, team access or transfer to a notebook.

## Ask a question about each source

Give each source a title. Add a page or other locator, the year and what you found.
Use separate records for two passages from the same edition. The number beside a
title stays with the record across edits and downloads. Select the title to read
or edit the whole record. **Apply** changes the table. **Discard edits** returns
to the same view.

For a study of eyewitness accounts, add **Witnesses** as a count and **Evidence**
as a single choice with Direct and Indirect on separate lines. Add a short text
property for the interviewer if useful. Under **Properties**, add another question or
select an existing one. Renaming a question preserves answers. Changing the order of
choices also changes their sort and board order. Keep choices that records or filters
still use. Remove references from saved views before deleting a property. Review the
number of affected records before removing its answers across the file.

## Compare and return

1. Search across titles, sources, findings and answers. **Filter & sort** combines
   an exact year and status with any property conditions. Text contains the query
   regardless of case, choices match exactly and counts are minimums. Enter 0 to
   find all known counts, including zero. Leave the condition blank to include unknowns.
2. Sort Witnesses descending. Choose Evidence under **Group by** to open the board.
   The whole file is filtered and ordered before taking 12 results. The board groups
   those same 12. When there are more results, each heading shows the number on this
   page and the total matching that group. A group with zero on this page can have
   more records on another page.
3. Change a card with its selector, including by keyboard. Group by Status to change
   reading progress instead. **Table** shows the same edits. A change can move a row
   to another page or outside the filter. **Clear filters** removes filters and ordering.
   **Undo** reverses the latest record, property or saved view change.
4. Use **Save view** to name this comparison. Change the conditions and save another,
   or choose a name there to update or delete it. Switch views beside search.
   The view saved most recently opens first in the next copy. Browsing, changing
   filters and switching layouts leave saved settings alone until you save a view.

## Keep the whole table

1. Finish editing. Choose **Keep a copy** and **Download JSON**. The file includes all
   records, properties and saved views, even records outside the filter or page.
   If delivery fails, select all the JSON and save it as UTF-8 with a `.json` extension.
2. Check that the file arrived before choosing **I have my copy**. Keep another copy
   after changes. Leaving, reloading, changing language or changing session clears
   the visit. A browser may close without showing a warning.
3. Return to **Research table** and choose **Open table file**. Check the file name,
   record count, first titles, properties and opening view. Replacing the table
   discards its changes. Cancel or choose a different file if any detail looks wrong.
   A rejected file leaves current work available to edit or download.

## File and work limits

The [reader](../../apps/web/src/knowledge/table/records.ts) accepts a closed UTF-8 JSON
object with `format` equal to `rezics.research-table.v1`, a positive safe integer `nextId`
and an ordered `rows` array. Each row has a unique positive safe integer `id` below
`nextId`, a nonblank single-line `title` (160 UTF-16 code units), single-line `source`
(320), `finding` (1,800, LF line breaks), `year` (integer 1–9999 or null for unknown)
and `status` (`queue`, `reading` or `cited`). Text is inert. A URL never causes a fetch.
IDs belong to one file. Replacement never merges IDs.

- Optional `properties` holds up to four definitions with distinct keys `p1` through
  `p4`, distinct names (48 units) and type `text`, `count` or `choice`. Choices have
  2–6 distinct ordered `options` (32 units each). Names and options are trimmed and
  compared after NFC normalization and lowercasing.
- Optional row `answers` maps defined keys to single-line text (48 units), a whole
  number from 0 through 999999999 or an exact option. Omit an unanswered key.
- Optional `views` holds up to eight distinct names (48 units), each paired with a
  `view`. It saves search `text` (160), `status`, `year` as digits, property conditions
  in `where`, `sort` (title, year, status or a property key), booleans `descending` and
  `board`, and `group` (status or a choice key). Empty strings clear search, status,
  year and sort. The first view opens on page one. Session, page and undo stay out
  of the file. Files with just the fixed fields remain valid. Older readers that
  only understand fixed fields reject extended files.

Row 13 is the first one a page-local sort can miss. Scan at most 200 rows and
494,400 stored text units per search. Sort at most 200 matching values with
stable ties in file order, missing last, lowercase text in code-unit order and
choices in definition order. Only 12 rows mount. The board counts at most seven
groups across those matches. Edits retain one prior bounded snapshot. The picker
rejects more than 3 MiB before reading. Even at six JSON bytes per stored text
unit, 2,966,400 bytes leave over 179,000 for structure, definitions and saved views.
The export reopens the entire serialized copy through the same reader before delivery.
A 201st record or exhausted ID sequence needs another file.

[Comparison with Notion and Baserow](../research/product-visits/tableviews.md)
covers the second-page counterexample and limits on shared work.
[Notebook-local databases](../knowledge-workspaces.md#release-priorities) still need
their own storage, indexing and release decision.
