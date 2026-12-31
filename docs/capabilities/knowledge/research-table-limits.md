# Research table formats and limits

Use the [Research table guide](research-table.md) to work in Notes.
For a backup, check the [JSON format](#json-files-and-saved-views).
For a spreadsheet, check the [import](#spreadsheet-imports-and-comparisons)
and [export](#csv-exports) rules separately.

## Device and account saves

The [device library](../../../apps/web/src/knowledge/table/device-tables.ts)
stores up to 64 named tables per browser profile and viewer in IndexedDB.
Names are trimmed single lines up to 64 UTF-16 units, distinct after NFC
normalization and lowercasing. The list reads summaries only. A write checks
the previous version and commits the summary and structured table together.
The table must pass the same validation as a file. The active view is checked
against its properties. Account operations use the
[account adapter](../../../apps/web/src/knowledge/table-account.ts) with paged
summaries and version checks. Each open table sends at most one revision
at a time, then catches up to the latest applied changes. Returning to the tab
or reconnecting checks the open table or current list page. An uncertain save
can be confirmed by the exact intended table and name. Automatic updates
never copy a table between locations.

## JSON files and saved views

The [reader](../../../apps/web/src/knowledge/table/records.ts) accepts a closed UTF-8 JSON
object with `format` equal to `rezics.research-table.v1`, a positive safe integer `nextId`
and an ordered `rows` array. Each row has a unique positive safe integer `id` below
`nextId`, a nonblank single-line `title` (160 UTF-16 code units), single-line `source`
(320), `finding` (1,800, LF line breaks), `year` (integer 1–9999 or null for unknown)
and `status` (`queue`, `reading` or `cited`). Text is inert. A URL never causes a fetch.
Record numbers belong to one file. Replacement never merges records.

- Optional row `reference` contains a notebook UUID `notebookId` and a closed
  [target](references.md#reference-and-mathematical-meaning) of kind `document`
  or `revision`. The latter requires the revision UUID and digest. A block ID
  fits 256 UTF-8 bytes after JSON escaping, excluding quotes. Longer block IDs
  cannot be selected for this file. The locator contains no titles or passages. Text copied
  into fields travels separately. The notebook and document must still exist at the original address.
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
  of the file. Files with just the fixed fields remain valid. Older readers reject files
  containing fields they do not recognize.

An optional closed `presence` object on a saved view maps one or more of
`source`, `finding`, `year` and defined property keys to `missing` or
`answered`. A presence rule for Year requires an empty `year` string. A rule
for a project property excludes that key from `where`. Only two or more missing fields
allow `anyMissing: true`. Omit it to require all. Every saved view is
checked, including ones that do not open first. The matcher checks at
most seven presence conditions per record before pagination. It tests
trimmed text for Source and Finding, null for Year and absent keys for
project answers. Row selection and notebook references are independent.

The picker rejects more than 3 MiB before reading. Even at six JSON bytes per
stored text unit, record text takes at most 2,966,400 bytes. Compact JSON reserves under
110,000 bytes for 200 references and leaves over 69,000 bytes for structure,
definitions and views. The export reopens the entire
serialized copy through the same reader before delivery.
A 201st record or exhausted ID sequence needs another file.

## Search, totals and bulk edits

Row 13 is the first one a page-local sort can miss. Scan at most 200 rows and
494,400 stored text units per search. Sort at most 200 matching values with
stable ties in file order, missing last, lowercase text in code-unit order and
choices in definition order. Only 12 rows mount. The board counts at most seven
groups across those matches. Edits retain one prior bounded snapshot.

[Totals](../../../apps/web/src/knowledge/table/totals.ts) uses `matchingRows`.
The overall line and up to seven groups each have at most eight figures with
200 records per figure. Only six contributors mount. Index each text pair
once per scope. Compare the two complete fields on that same pass through
the index. A wrong version in row 13 stays visible even if all pairs are unique.
The largest sum is 200 × 999,999,999 = 199,999,999,800, an exact integer.
Use stored status or option keys and distinct markers for the whole result and
a missing choice. Totals reads no notebook and adds nothing to the file.

A selection limited to mounted rows would miss the thirteenth match.
[Selection review](../../../apps/web/src/knowledge/table/batch.tsx) holds up to 200
file-local numbers and mounts six entries at a time. It collects the changed
numbers, maps the file once, repeats the same filter and stable sort on that
candidate, then indexes old and new result positions by number. Applying
uses that candidate once. [Property edits](../../../apps/web/src/knowledge/table/property-fill.tsx)
compare one answer per included record with the current definition on each
edit. The review belongs to one table, selection and view. An incomplete
set of record numbers blocks application. Neither selection nor review
reads a notebook or changes a saved view.

## Memo imports

The [memo reader](../../../apps/web/src/knowledge/table/memo-sheet.ts) accepts
one `rezics-memos-v1` JSON file up to 8 MiB with 1–10 entries. It checks the
memo envelope and document limits before interpreting a body. Review requires
the complete template layout, a level-two `YYYY-MM-DD · HH:mm` heading and
1–32 paragraphs each starting with a single bold prompt ending in a colon.
Only plain single-line answers follow. Each memo allows 64,000 text units
and each answer 4,096. Repeated prompt names after Unicode normalization
and lowercasing, entirely unanswered templates, hidden text and extra
blocks exclude the whole entry. Up to 10 headings and 320 answers appear
in selection. If the same memo ID occurs twice, both entries are unavailable.
No memo ID enters the comparison. Matching uses up to ten selected rows and all
200 stored rows with the same exact keys, four-row preview, destination
limits and backup check as CSV. Import reads no account and writes no file.

## Spreadsheet imports and comparisons

The [reader](../../../apps/web/src/knowledge/table/csv.ts) checks 3 MiB before
strict UTF-8 decoding. Only the chosen separator splits unquoted fields.
Supply at least one named header and 1–200 records of equal width. It skips
empty lines outside quotes, accepts doubled quotes and converts breaks to LF.
It rejects NUL, a 33rd column, headers over 160 units and cells over 4,096.
Each linear pass retains up to 6,432 fields including headers. Preview checks
up to 200 × 9 mapped cells across all pages. Draft cells retain the 4,096
unit limit. Adding requires room for all rows and IDs. The JSON backup reader
validates the result before one local change.

[Key comparison](../../../apps/web/src/knowledge/table/csv-match.ts)
indexes up to 200 incoming and 200 stored keys, including conflicts outside
the preview page. A single field already fails on the second day at one station.
Two levels of lookup preserve each cell exactly. Each record contributes
one position to one group, even when all 200 pairs repeat. Each displayed
conflict lists up to four positions per side. One pass over stored keys
separates incomplete keys from absent ones. The CSV preview also checks
up to 200 × 9 current mapped cells for blanks on unblocked matches before
hiding unchanged rows. The list exposes row and field locations only.

The [preview and its read-only lists](../../../apps/web/src/knowledge/table/csv-reconcile.tsx)
each show up to four records per page. Apply repeats the comparison,
checks every selection and validates the full candidate. The source file
stays local. Only applied edits enter the working table and its chosen storage.
CSV import never looks up a notebook.

## CSV exports

The [checked export](../../../apps/web/src/knowledge/table/csv-export.tsx) resolves
the same local selection against at most 200 stored records and compares it
with the full match list once per configuration change. A missing selected
number blocks that scope. Edits, imports and replacements require leaving
the export, which discards its preview and confirmations.

The [CSV writer](../../../apps/web/src/knowledge/table/csv-output.ts) projects up
to 200 × 9 cells plus nine headers. It uses the fixed field names and status
codes above, property names as typed, empty fields for absent values and
decimal digits for numbers. It quotes every field, doubles embedded quotes,
keeps LF inside findings and uses CRLF between records. Even at three UTF-8
bytes per text unit the data and framing fit under 1.5 MiB. Preview mounts
four records at once. Duplicate headings, NUL and malformed Unicode block
delivery. The check for possible formulas includes headings and later pages.
It is a warning heuristic. CSV cannot enforce spreadsheet cell types.

## Saved notes and reference checks

[Saved notes](../../../apps/web/src/knowledge/table/note-intake.tsx) reads one
current page per pick and rechecks at most ten selected heads sequentially
before adding. It retains short text projections and identities. Changing
reader admission retires the preview. Only an explicit pick supplies a read
address. Existing rows contribute at most 200 local comparisons per pick.

Opening, filtering and editing a row never resolve file references. The
[private inspection](../../../apps/web/src/knowledge/table/note-access.ts) sends
the chosen address through the session-bound reader. One live check costs one
document read. A successful exact check adds one current read for comparison.
Attaching a selection rechecks only that target. A review retains the text
projection of one version and mounts six passage choices at once. Browsing
requests one notebook or outline page at a time, up to 20 entries per request.

[Review sources](../../../apps/web/src/knowledge/table/source-changes.tsx) resolves
the checked set locally against at most 200 records. A review page admits
ten exact references. Each included row requires its own verified private
revision read. Only then can it use a current read. Each check reads the
current version once per notebook and document pair, including failed
reads. Applying repeats both reads independently for each chosen replacement.
Requests run sequentially. A failed exact read stops that pair.
The panel drops comparisons when the reader changes or the
review page closes. The candidate passes the table backup reader before
one local edit enters the existing save path.

The first hidden match can be row 13. Compare at most 200 notebook and document
ID pairs locally and show six matching records at a time.

## Product scope

[Comparison with Notion and Baserow](../../research/product-visits/tableviews.md)
covers the second-page counterexample and limits on shared work.
[Notebook-local databases](README.md#release-priorities) still need
their own storage, indexing and release decision.
