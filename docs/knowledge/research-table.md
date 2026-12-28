# A private research table in Notes

Open **Research table** from [Notes](../products/personal/knowledge.md).
Choose a name under **My tables** to continue, or use **New table** to start a project.
**Temporary table** lets you work without saving a project. Add a record, define
a property, import rows or open a JSON backup. Opening a file always starts a
temporary copy. To keep the work, choose a destination and confirm the name.

## Keep a working table

1. Choose **On this device** for a table in this browser profile. Check who can see it
   before you choose **Keep on this device**. Anyone using this browser while signed
   out can open guest tables. The app shows each signed-in account its own separate
   list. Signing in does not claim a guest table. Use a trusted browser. Someone with
   access to its stored data may be able to read the table. Clearing site data or
   losing the profile removes this copy.
2. With account access, **In my account** lists private tables for the current account.
   **Save to account** sends the whole table, including private reference IDs, after
   confirmation. Check the date and identifier when names repeat. Available actions
   depend on permission. With **Read only**, edits stay on the page unless you keep
   a separate copy. Reading a linked note always requires current permission.
3. For [field observations](../research/product-visits/tablehome.md), create a table,
   add a text property called Station and enter two observations. Choose **Board**,
   use **Save view** and move one card to Reading. Applied changes, including imports
   and undo, save automatically to the indicated location. Wait for **Saved**.
   Drafts still need **Apply**. **My tables** returns to the list.
4. Reopen the table. The device remembers the current filters, layout and page,
   even without a named view. The account opens the most recently saved view on
   page one, like a file. Use **Save view** to preserve a particular comparison.
   Selection, review panels and undo history last only for this visit.
5. Use the menu beside a name to **Rename**, **Duplicate** or **Delete table**.
   Confirm the name and location before deleting. Deletion removes the whole
   table and cannot be undone. Duplicating or saving to another location opens
   an independent copy. The original stays where it was.

This browser remembers the chosen list for your account when storage allows.
On another device choose **In my account** and open the table by name and ID.
Offline, applied changes to an open account table stay in this tab. Reconnect
and wait for **Saved**. Before closing offline, choose **Keep on this device**
or store a [JSON backup](#keep-the-whole-table) privately.

If the account table changed, save a separate copy first or choose **Open
latest version** and confirm to replace the work here. Cancel to keep editing.
A deleted table can be saved as a new one. If a save is unconfirmed, check
the account list before trying again. Temporary tables and files remain
available without account access.

When the same account renews its session, your open table and unfinished record
stay in place while account actions wait for permission. Choose **Apply** to put
the record in the table, then wait for **Saved**. Switching accounts or losing
read access closes the private table. Refreshing the page discards unconfirmed edits.

## Ask a question about each source

Choose **Board** even before the first record to see the empty To read,
Reading and Cited groups. **Add record** starts in To read. Select a
different status in the editor to place the first card elsewhere. Switch
between **Table** and **Board** without losing checked records.

Give each source a title. Add a page or other locator, the year and what you found.
Use separate records for two passages from the same edition. The number beside a
title stays with the record across edits and JSON backups. Select the title to read
or edit the whole record. **Apply** changes the table. **Discard edits** returns
to the same view.

For a study of eyewitness accounts, add **Witnesses** as a count and **Evidence**
as a single choice with Direct and Indirect on separate lines. Add a short text
property for the interviewer if useful. Under **Properties**, add another question or
select an existing one. Renaming a question preserves answers. Changing the order of
choices also changes their sort and board order. Keep choices that records or filters
still use. Remove references from saved views before deleting a property. Review the
number of affected records before removing its answers across the file.

## Build a board from saved notes

1. Open or create a table. Choose **Board** if you want cards. With access
   to your notebooks, outlines and private pages, choose **Import rows →
   Saved notes**. Choose a notebook and select up to ten pages within the
   available space. You can switch notebooks while keeping your selection.
2. Compare the opening words and **Source details** for
   [two notes with the same title](../research/product-visits/tableintake.md).
   You can pick each page once. If a record already links to that page,
   even in a hidden row, skip the page or confirm another record.
3. Copy the notebook name to **Source or page** or an existing text property,
   or skip it. **Copy opening excerpt** fills Finding with the first visible
   text run, up to 280 characters. Leave it off to write your own finding.
   **Preview** shows the proposed numbers, titles and exact revision links.
   An ellipsis marks a shortened suggestion. Edit the fields, including
   any custom questions. Return to **Saved notes** to pick more pages.
   Editing a field keeps the mapping fixed for the rest of this batch.
4. Check the destination. **Add records** copies the proposed fields and private
   revision IDs together. Copied text stays in the table and can appear in
   exports even if you omit the references or later lose notebook access.
   If a page changed or became unavailable, nothing is added. Select it again
   to review a fresh proposal or continue with the remaining drafts.
5. The first page shows the new records with filters and sorting cleared.
   Board grouping and named views survive. Open a record to
   [check the exact revision](#check-the-source-of-a-finding). **Undo** restores
   the previous records, view, page and checks. New numbers stay retired.
   For a saved table, wait for **Saved** after adding or undoing.

## Bring in answers from memos

1. In Notes, download a [memo JSON export](../../apps/web/src/knowledge/memo-portability.md)
   of your completed [templates](../../apps/web/src/knowledge/writing.md#start-a-report-with-blank-fields).
   In Research table, choose **Import rows → Choose memo JSON**.
   Review one file at a time. **Open table file** remains for replacing
   the table from its own backup.
2. Check the file name, memo numbers and answers. The heading gives the
   observation time the writer entered. **Captured** shows the original
   capture time if available, otherwise creation time. **Saved** identifies
   the revision. Those two timestamps are in UTC. Two stations can have the
   same heading. Check matching answers before counting both.
3. Check memos with the same prompts in the same order. Clear your picks to
   switch to a different set of prompts. In **Map columns**, an empty table
   starts with Observation time as Title. In a populated table, choose
   **Append as new records** under **Match by** and map a title, or
   [compare corrections](#compare-corrected-memos). Map at least one answer. For a
   [river survey](../research/product-visits/memosheet.md), assign Station to
   Source or page, Fish to **New count property** and Notes to Finding.
   Next time, choose the existing Fish property.
4. **Preview** shows the mapping and each result. A blank or `___` leaves
   a count unknown. Zero counts as known. Check a reading like *about 4*
   against your source before correcting it, skip that record or keep the
   value as text. A correction affects only the table copy.
5. **Add records** appends the reviewed data in one undoable change. Each
   imported record gets a fresh number, even on repeat imports. Sort by
   Fish, open [Totals](#reconcile-totals) and follow the sum to a record.
   Keep a JSON backup. Memos stay unchanged.
   The table keeps no source IDs, tags, pins or capture and save times.

## Compare corrected memos

1. Keep a table JSON copy first. Choose **Import rows → Choose memo JSON**
   and select the corrected reports. File positions identify the memos in
   this export. Check **Saved** against the version you intended to use.
   A later save can contain an earlier observation. If the writer has
   changed the report again, discard the preview and open a fresh export.
2. In **Match by**, choose Source or page or an existing text property.
   Add **Also match by** when both values together identify a record.
   For the [full survey register](../research/product-visits/updategrid.md),
   match Source or page and Survey Day. Assign Station to Source or page,
   Survey Day to the existing text property and Fish to the existing count.
   Leave Observation time skipped to keep your titles.
3. **Preview** compares the chosen memos against every record. Expand
   **Absent from selection** for other table keys. Check the memo and record
   numbers. Blank or repeated keys on either side block the row. Other blanks
   keep existing values. Edits stay in the comparison. Changing a key clears
   conflicting selections across pages.
4. Check only the changes you want. A full table can still accept updates.
   To include a new observation, map a title and check **Add record** for
   that row while space remains. **Review changes** shows the selected
   values and their sources. **Apply selected changes** makes one change
   you can undo. Keep the updated table as JSON. The original memos stay unchanged.

## Bring in a spreadsheet

1. Choose **Import rows → Choose CSV file**. For a Notion full-page database, extract its CSV from
   the Markdown & CSV export first. Choose only that file. Page bodies, relations
   and attachments stay outside the table. To update Library history, use the
   [Goodreads importer](../library/import-goodreads.md) or
   [Letterboxd diary transfer](../library/consumption-diary.md#transfer-a-letterboxd-diary-row).
2. Check the numbered headers and examples. To add rows, keep **Append as
   new records** and give one column to Title. For a revised file,
   [compare changes](#compare-a-revised-spreadsheet) instead.
   Matching names suggest destinations only when unambiguous. Choose other
   fixed fields, existing properties or a new text or count property.
   To fill a single choice, define it in the table before importing.
   Skip columns you do not want. A URL or formula is ordinary text.
   Nothing in a CSV creates a notebook reference.
3. Choose **Preview**. Check the skipped columns. A full date in Year needs
   correction. For example, keep 03/04/1954 as text or enter 1954. Only Finding
   accepts line breaks. Status takes a file code or a current display label.
   Empty status starts at **To read**. Counts take one to nine digits and
   choices match exactly. Fix a row, skip it or return to **Map columns**.
   Edits follow the numbered source column through remapping. **Undo** beside
   a changed cell restores the original file value. Discarding the
   import leaves the original table and view intact.
4. **Add records** puts the included rows first in file order with fresh numbers.
   Repeated imports create separate records. The table shows all records again.
   Undo restores the previous data and view while retiring issued numbers.
   Keep a JSON backup. See the
   [spreadsheet comparison](../research/product-visits/tablemove.md).

## Compare a revised spreadsheet

1. Keep a full JSON copy. CSV carries no table identity or record numbers.
   In **Import rows → Match by**, choose **Source or page** or an existing
   text property. Leave **Also match by** empty for a unique code. When both
   Station and Survey day repeat, use the pair. Map both keys and the fields
   to compare to existing destinations. To correct Source, use a different key.
2. **Preview** compares all rows, including hidden records. Check both mappings.
   Station may be CSV column three and Survey day column one. Both must match
   one record exactly. Case, spaces and leading zeros count. Blank keys or
   repeats on either side block the row. Check the conflicting numbers.
3. Expand **Absent from CSV** for complete table keys missing from the file.
   **Missing key in table** lists incomplete ones separately. Check the
   [delivery example](../research/product-visits/tablereconcile.md#what-never-came-back).
   A changed key can look like a new record. **Edit record** corrects incoming
   values, including obsolete choices. Editing clears that row’s picks and
   newly conflicting ones. Remapping keeps edits and clears picks.
4. Expand **Rows with blank cells** when shown. It counts matched rows
   where a mapped blank or whitespace keeps a saved value, including zero.
   Even an **Unchanged** row can appear. For example, **CSV 7 · #4** means
   the seventh data row matched record four. Check the column number, header
   and destination field. A blank tells you nothing about why the value is
   missing. Blocked rows, skipped columns and fields already empty stay out.
   After correcting a key, check the list again.
5. Choose fields to update. Zero can replace ten. Clear fields directly in
   the table. Missing records and notebook references stay intact. Updates
   work in a full table. For a new row, map Title and choose **Add record**
   for all mapped fields.
6. **Review changes** shows your picks. Under each update, **Kept from table
   (blank in CSV)** lists any mapped blanks that keep saved values. If the
   review spans pages, **Rows with blank cells** lists these fields across
   all selected updates. **Apply selected changes** returns to the
   unfiltered table. **Undo** restores rows, view, page and selection,
   retiring new numbers. Choose **Keep a copy → Include private IDs** for
   notebook references. See [station by survey day](../research/product-visits/pairedkey.md).

## Check the source of a finding

A record can reference one private note. **Source or page** remains ordinary text.
Keep working in the record while checking the note.

1. With private reading available, open **Notebook reference**. Paste a private
   document link from this site or choose a notebook and explore its outline
   when those operations are available. For two notes with the same title, compare
   the distinguishing identifier, preview and **Source details**.
2. Use **Choose a passage** to pin a specific paragraph, heading or code excerpt.
   Review the words and choose **Cite this source**. To pin the entire revision,
   choose **Use this saved revision**. For a reading list that should follow changes,
   choose **Use this live document** instead. The selection is checked again.
   **Apply** commits the record to this table.
3. Open the record and select its reference. **Check note** reads that address
   with current access. A live reference shows the latest saved text, including
   a rename. An exact reference stays with the cited version and compares its
   identity with the current version. **Preview note** shows readable text
   outside spoilers. Media and linked documents stay closed.
4. If the version changed, choose from the latest version to replace the citation.
   A missing passage, wrong digest or lost access keeps the reference unresolved.
   Retry, use another link or remove the reference. Close inspection to return
   to the same unsaved record. Discarding the record edits leaves its reference alone.

Other records for the same note come from this file, including hidden rows and
different revisions. Compare each locator in its details. This list makes no
claim about [notebook backlinks](references.md#backlinks-to-a-saved-revision)
or other files. See [the comparison with Joplin and Notion](../research/product-visits/rowlinks.md).

## Review sources across records

1. Check records on any pages of the table or board. With at least one
   exact reference selected, choose **Review sources**. Review the listed
   record numbers and **Source details** before requesting any private reads.
   Live links and rows without a reference are skipped. Use the page controls
   for another group of ten exact references in file order.
2. Choose whether to include checked records outside your filters.
   **Check revisions** reads just the included addresses on this review page.
   **Current at check** means both versions matched at the time of the read.
   **Unverified** keeps the old citation. Check your access or retry later.
3. For **Newer revision**, compare both titles, IDs and visible text. Whole
   documents show their opening excerpts and one difference at a time.
   A passage citation compares the saved block. If it is missing or no longer
   readable, choose a replacement passage from the new version or leave
   the old citation alone. Spoilers, formatting and media stay out of the
   text comparison.
4. Select **Update citation** for each record you want to change. The link
   stays pinned to the reviewed version. **Also replace finding** appears
   only when the entire finding matches the old opening excerpt or cited
   passage and the new text fits. This is a text match. Check your own
   wording before replacing it. For [Rivera’s correction](../research/product-visits/sourcechanges.md),
   keep a personal caveat and replace only the copied quote.
5. **Apply selected changes** rechecks your choices. If a source has changed
   again or cannot be read, the table stays intact. Review the remaining
   choices or retry. Applied changes save normally. Updating a finding can
   change its place in filtered results. **Undo** restores the prior records,
   view, page and checks. Finish or clear the current choices before moving
   to another review page.

## Compare and return

1. Search titles, sources, findings and answers. In **Filter & sort**, combine exact
   year, status and choices with case-insensitive text and minimum counts. Enter 0
   for all known counts, including zero. A blank input sets no limit.
2. Sort Witnesses descending. **Group by → Evidence** opens a board of the same 12
   records as **Table**, after filtering and sorting the whole file. On longer lists
   compare page and total counts per group. Zero here can mean more on another page.
3. Use a card selector by touch or keyboard. Group by Status to edit progress.
   An edit in either layout can move a record off the page or out of the results.
   **Clear filters** resets filters and order. **Undo** reverses the last record,
   property or saved view change.
4. Use **Save view** to name, update or delete a comparison. Switch beside search.
   A copy opens the last view saved. Browsing and changing filters or layout leave
   named views alone until you save.

## Find incomplete sources

1. Open **Filter & sort**. For the [weekly interview review](../research/product-visits/tablemissing.md),
   set Year to 1954. Choose **Answered** for Witnesses and Evidence and
   **Missing** for Interviewer. The summary stays visible when you close
   the controls. Zero and a literal choice called “No value” are answers.
2. For a wider review, set several fields to **Missing**. **All missing**
   requires every gap. **Any missing** finds records with at least one of
   those gaps. Search, status, answered fields and value comparisons still
   apply to every match. Whitespace alone counts as missing in Source or
   page and Finding. Year is missing when unknown.
3. To return to a value comparison, choose **Equals** for Year, **At least**
   for a count or **Contains** for text. Changing the operator clears the
   previous value. For a choice, Source or page, or Finding, select **Any**
   to remove its condition. **Clear filters** also resets search and ordering.
4. **Save view** keeps the conditions. Choose **Keep a copy** for a JSON
   file to reopen next week. Switch views beside search to find an earlier
   review. Filling a gap can remove the edited record from the list.
   **Undo** returns it. To send the list, export **Current results** even
   if checked records are offered first. Include the columns you need.

## Reconcile totals

1. On either layout **Totals** compares matching records across all pages with
   the whole file. Search and filters matter. Checked rows have no effect.
2. **Summarize** counts, choices, [text](#find-repeated-text) or Records.
   **Group by** Status or another choice. An option number distinguishes a
   literal choice with the same label as an empty value.
3. Compare groups with the overall result. **Blank** counts unanswered records.
   Zero is **Known**. A dash means no recorded counts. For choices, compare
   option frequencies. Tap an underlined number or press Enter for its records.
   A sum opens all known counts. A maximum shows every tie in sort order.
4. Open a title to check the source. **Discard edits** returns unchanged.
   **Apply** recalculates and can move a record outside its group, maximum
   or search. **Undo** restores it. Return through **Totals** to **Table**
   or **Board** on the nearest remaining page.
5. For a [CSV comparison](../research/product-visits/tabletotals.md), export
   **Current results** with the measured property. JSON keeps edits and saved
   views. Reopen **Totals** to recalculate. Closing the panel resets its settings.

## Find repeated text

1. In **Totals → Summarize**, pick Title, Source or page, or a text property.
   Optionally choose a **Second field**. For a repeated pair, both values must match
   exactly, including case, spaces and leading zeros. A missing or whitespace-only
   value in either field counts as blank.
2. Open **Rows with repeats**. The first row checks the full filtered result.
   [Two copies](../../examples/opportunities/README.md#before-a-small-press-fair)
   in different groups can match here and in neither group. All occurrences sit
   together in order of first appearance. Two pairs give four rows.
3. Check each source. A match can be intentional, as in [two books by one author](../research/opportunities/reading.md#check-a-reading-bingo-card).
   Editing one code can clear a pair. **Undo** restores both. Nothing merges.

## Compare two fields in each record

1. In **Totals**, summarize Required and choose Confirmed as the **Second field**.
   Use two text properties, or include Title or Source or page. In the
   [album example](../../examples/opportunities/README.md#check-which-version-a-contributor-confirmed)
   group by Item. Look at all results before narrowing the view.
2. Open **Fields differ**. Every record here has two values. A leading zero,
   extra space or change of case matters. Check **Blank** separately for either
   value missing. A pair can repeat across records and still differ within
   each of those records. The counts can overlap.
3. Open a title and check the two codes against the actual reply. Changing
   one can remove the record from this list. **Undo** brings it back.
   Matching text alone cannot confirm receipt or approval.

## Change several statuses

1. Check the records beside their numbers on the table or board. Use Space
   on a focused checkbox or tap it. **Select this page** toggles only these
   results, across the board’s groups. Continue on another page. Changing
   search, filters, layout or saved view keeps your picks. The bar counts the
   whole selection, those on this page and any outside the filters.
2. Choose **Review selection** even when the view has no results. Compare
   record numbers, sources and years in file order. Uncheck a mistaken pick.
   Choose a **New status** and check which records will leave the results
   or move to another page. A record already at that status needs no change.
   To change selected records already outside the filters, confirm their
   inclusion or uncheck them. **Cancel** keeps the original selection.
3. **Apply** changes all checked records across the review in one operation.
   The view stays open on the nearest remaining page. Review again to find
   a missing card, or switch views. **Undo** restores the previous values,
   view, page and applied selection until the next edit. **Clear selection**
   leaves the data alone. Choose [Export selected](#send-selected-columns)
   to make a handout. Keep a JSON backup. Opening a file
   starts a fresh selection and undo history. See
   [the two logs](../research/product-visits/boardbatch.md).

## Fill a property on checked records

1. Check records as for [a status change](#change-several-statuses).
   Choose **Review selection** and switch **Field** from Status to an
   existing property. A question named Status appears as
   **Properties · Status**. If there are no properties, add one before reviewing.
2. Enter one value. Use one to nine digits for a count, up to 48 characters
   on one line for text, or an existing option for a single choice. A
   numbered option named **No value** is a real answer. Leaving the input
   blank never clears answers.
3. Check the proposed changes in file order. Only blanks fill by default.
   Zero is an answer. Values already equal to your proposal stay as they
   are. Uncheck individual exceptions, including any on later review pages.
   **Replace existing values** also changes differing answers. Confirm
   changes outside the filter separately. Changing the value or included
   records resets both confirmations. Switching fields clears the input.
4. **Apply** commits once across all review pages. **Undo** restores the
   prior values, view, page and applied selection. **Cancel** discards
   the proposal and keeps the original checks. To correct a record or
   change a property first, cancel and start a fresh review afterward.
   Keep a JSON backup. See the
   [reading group example](../research/product-visits/propertyfill.md).

## Send selected columns

1. Check records across pages or board groups and choose **Export selected**.
   The header’s **Export CSV** also starts with **Checked records** when you
   have a selection. Compare the checked count with the number of results.
   Checked records follow file order, even after a sort or a search that
   hides every check. To drop a check, close the export and uncheck the
   record in the table or board.
   - **Current results** takes every match in sort order across pages.
     This is the starting choice with records and no checks.
   - **All records** includes the whole table in file order.
   - **Blank template** keeps only the selected headings. Add data before
     importing a template.
2. Start with Title and Year. Check the examples before adding other
   columns. Move the selected columns up or down. Include a title to
   [add records](#bring-in-a-spreadsheet). To
   [compare corrections](#compare-a-revised-spreadsheet), include the
   source or text property you match on, or both columns for a pair.
   Check the header names if a property shares a name with a fixed field.
3. Choose **Preview CSV**. Check the counts, skipped columns and every page
   you need. For [checked records](../research/product-visits/checkedrows.md),
   compare each CSV position with its local number, title, source and year.
   Only the quoted fields below that list go into the file. Confirm inclusion
   of any checked records outside the filters. **Back** lets you change
   scope or columns and requires fresh confirmation. Record numbers,
   notebook references, property definitions and views stay out. Property
   names and anything typed into the selected fields still travel.
4. **Download CSV** requests a new file. Import as UTF-8 text with comma
   separators, double quotes and formula evaluation off. Opening a file
   directly can evaluate formulas and discard leading zeros. A possible
   formula requires confirmation to keep the literal text. If unsure,
   remove the column or use a trusted text reader. See the
   [handoff comparison](../research/product-visits/tableout.md).
5. If the request fails, retry or select the complete text below the error
   and save as UTF-8 CSV. **Close** returns to the original page with edits
   and undo intact. Checks survive the export. Reopening the export uses
   current values and excludes deleted records. Keep a JSON backup separately.

## Keep the whole table

1. Finish editing. Choose **Keep a copy** and **Download JSON**. The file includes all
   records, properties and saved views, even records outside the filter or page.
   For linked records, choose **Include private IDs** for a complete backup.
   Anyone with the file can read those identifiers. **Copy without references**
   leaves the managed locators out and keeps the unsaved warning. Both copies
   include everything you typed into ordinary fields.
   If delivery fails, select all the JSON and save it as UTF-8 with a `.json` extension.
2. Check that the file arrived before choosing **I have my copy**. Keep another copy
   after changes. Leaving, reloading, changing language or switching sessions clears
   temporary work. A browser may close without showing a warning.
3. Under **Temporary table**, choose **Open table file**. Check the file name,
   record count, first titles, properties and opening view. Replacing the table
   discards its changes. Cancel or choose a different file if any detail looks wrong.
   A rejected file leaves current work available to edit or download.

## File and work limits

The [device library](../../apps/web/src/knowledge/table/device-tables.ts)
stores up to 64 named tables per browser profile and viewer in IndexedDB.
Names are trimmed single lines up to 64 UTF-16 units, distinct after NFC
normalization and lowercasing. The list reads summaries only. A write checks
the previous version and commits the summary and structured table together.
The table must pass the same validation as a file. The active view is checked
against its properties. Account operations use the
[account adapter](../../apps/web/src/knowledge/table-account.ts) with paged
summaries and version checks. Each open table sends at most one revision
at a time, then catches up to the latest applied changes. Returning to the tab
or reconnecting checks the open table or current list page. An uncertain save
can be confirmed by the exact intended table and name. Automatic updates
never copy a table between locations.

The [reader](../../apps/web/src/knowledge/table/records.ts) accepts a closed UTF-8 JSON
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

Row 13 is the first one a page-local sort can miss. Scan at most 200 rows and
494,400 stored text units per search. Sort at most 200 matching values with
stable ties in file order, missing last, lowercase text in code-unit order and
choices in definition order. Only 12 rows mount. The board counts at most seven
groups across those matches. Edits retain one prior bounded snapshot. The picker
rejects more than 3 MiB before reading. Even at six JSON bytes per stored text
unit, record text takes at most 2,966,400 bytes. Compact JSON reserves under
110,000 bytes for 200 references and leaves over 69,000 bytes for structure,
definitions and views. The export reopens the entire
serialized copy through the same reader before delivery.
A 201st record or exhausted ID sequence needs another file.

[Totals](../../apps/web/src/knowledge/table/totals.ts) uses `matchingRows`.
The overall line and up to seven groups each have at most eight figures with
200 records per figure. Only six contributors mount. Index each text pair
once per scope. Compare the two complete fields on that same pass through
the index. A wrong version in row 13 stays visible even if all pairs are unique.
The largest sum is 200 × 999,999,999 = 199,999,999,800, an exact integer.
Use stored status or option keys and distinct markers for the whole result and
a missing choice. Totals reads no notebook and adds nothing to the file.

A selection limited to mounted rows would miss the thirteenth match.
[Selection review](../../apps/web/src/knowledge/table/batch.tsx) holds up to 200
file-local numbers and mounts six entries at a time. It collects the changed
numbers, maps the file once, repeats the same filter and stable sort on that
candidate, then indexes old and new result positions by number. Applying
uses that candidate once. [Property edits](../../apps/web/src/knowledge/table/property-fill.tsx)
compare one answer per included record with the current definition on each
edit. The review belongs to one table, selection and view. An incomplete
set of record numbers blocks application. Neither selection nor review
reads a notebook or changes a saved view.

The [memo reader](../../apps/web/src/knowledge/table/memo-sheet.ts) accepts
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

The [CSV reader](../../apps/web/src/knowledge/table/csv.ts) checks 3 MiB before
decoding strict UTF-8. Use comma delimiters, one header record with at least one
name, and 1–200 data records of equal width. It skips empty physical lines,
accepts doubled quotes inside quoted fields and normalizes line breaks to LF.
It rejects NUL, a 33rd column, headers over 160 units and cells over 4,096.
The scan is linear in input bytes and retains at most 6,432 fields including
headers. A changed preview checks up to 200 × 9 mapped cells, even when the
first error is record five on the next page. Each draft cell
also has a 4,096 unit ceiling. Adding requires enough row and ID space for
the whole selection. The candidate must pass the JSON backup reader before
one local change. [Key comparison](../../apps/web/src/knowledge/table/csv-match.ts)
indexes up to 200 incoming and 200 stored keys, including conflicts outside
the preview page. A single field already fails on the second day at one station.
Two levels of lookup preserve each cell exactly. Each record contributes
one position to one group, even when all 200 pairs repeat. Each displayed
conflict lists up to four positions per side. One pass over stored keys
separates incomplete keys from absent ones. The CSV preview also checks
up to 200 × 9 current mapped cells for blanks on unblocked matches before
hiding unchanged rows. The list exposes row and field locations only.
The [preview and its read-only lists](../../apps/web/src/knowledge/table/csv-reconcile.tsx)
each show up to four records per page. Apply repeats the comparison,
checks every selection and validates the full candidate. The source file
stays local. Only applied edits enter the working table and its chosen storage.
CSV import never looks up a notebook.

The [checked export](../../apps/web/src/knowledge/table/csv-export.tsx) resolves
the same local selection against at most 200 stored records and compares it
with the full match list once per configuration change. A missing selected
number blocks that scope. Edits, imports and replacements require leaving
the export, which discards its preview and confirmations.

The [CSV writer](../../apps/web/src/knowledge/table/csv-output.ts) projects up
to 200 × 9 cells plus nine headers. It uses the fixed field names and status
codes above, property names as typed, empty fields for absent values and
decimal digits for numbers. It quotes every field, doubles embedded quotes,
keeps LF inside findings and uses CRLF between records. Even at three UTF-8
bytes per text unit the data and framing fit under 1.5 MiB. Preview mounts
four records at once. Duplicate headings, NUL and malformed Unicode block
delivery. The check for possible formulas includes headings and later pages.
It is a warning heuristic. CSV cannot enforce spreadsheet cell types.

[Saved notes](../../apps/web/src/knowledge/table/note-intake.tsx) reads one
current page per pick and rechecks at most ten selected heads sequentially
before adding. It retains short text projections and identities. Changing
reader admission retires the preview. Only an explicit pick supplies a read
address. Existing rows contribute at most 200 local comparisons per pick.

Opening, filtering and editing a row never resolve file references. The
[private inspection](../../apps/web/src/knowledge/table/note-access.ts) sends
the chosen address through the session-bound reader. One live check costs one
document read. A successful exact check adds one current read for comparison.
Attaching a selection rechecks only that target. A review retains the text
projection of one version and mounts six passage choices at once. Browsing
requests one notebook or outline page at a time, up to 20 entries per request.
[Review sources](../../apps/web/src/knowledge/table/source-changes.tsx) resolves
the checked set locally against at most 200 records. A review page admits
ten exact references. Each included row requires one verified private
revision read before one current read. Applying repeats those reads only for
chosen replacements. Requests run sequentially. A failed exact read stops
that pair. The panel drops comparisons when the reader changes or the
review page closes. The candidate passes the table backup reader before
one local edit enters the existing save path.

The first hidden match can be row 13. Compare at most 200 notebook and document
ID pairs locally and show six matching records at a time.

[Comparison with Notion and Baserow](../research/product-visits/tableviews.md)
covers the second-page counterexample and limits on shared work.
[Notebook-local databases](../knowledge-workspaces.md#release-priorities) still need
their own storage, indexing and release decision.
