# A private research table in Notes

In [Notes](../../products/personal/knowledge.md), open **Research table**.
[Run local checks](../../../examples/opportunities/worksheets.md) on a backup or spreadsheet.
Open **My tables** or **New table**. Use **Temporary table** to work without saving.
JSON backups open as temporary tables. Save a named copy to keep changes.
Check [file and work limits](#file-and-work-limits) before importing or sharing files.

## Keep a working table

1. **On this device** saves in the current browser profile. **Keep on this device**
   shows the destination first. Anyone signed out here can open guest tables.
   Signed-in accounts have separate lists. Signing in leaves guest tables in place.
   Use a trusted profile. People with access to its stored data may read it.
   Clearing site data or losing the profile removes this copy.
2. **In my account** lists your private tables. **Save to account** sends the
   whole table, including private reference IDs, on confirmation. Check dates
   and IDs when names repeat. Actions require permission. With **Read only**,
   keep a separate copy or lose edits on exit. Note access is checked separately.
3. For [field observations](../../research/product-visits/tablehome.md), add a text
   property Station and two observations. Choose **Board → Save view** and move
   one card to Reading. Applied edits, imports and undo save automatically.
   Drafts need **Apply**. Wait for **Saved**, then choose **My tables**.
4. Reopen the table. This device remembers filters, layout and page. Accounts
   and files open the last saved view on page one. Use **Save view** to keep
   a comparison. Selection, review panels and undo last only for this visit.
5. Choose **Rename**, **Duplicate** or **Delete table** beside a name. Copies are
   independent. Check the location first. Account Trash keeps the table, records
   and views recoverable for 30 days unless cleared sooner. Device copies stay local.

Account lists may be cached. Check the ID in **In my account** on another device.
Offline edits stay in this tab. Before closing, wait for **Saved** or keep a
device copy or [JSON backup](#keep-the-whole-table).

If the account copy changed, save separately or **Open latest version** to discard
local edits. Save a deleted table as new. Check the list before retrying a save.
Files and temporary tables work offline.

Session renewal keeps the table and draft while permissions refresh.
Switching accounts or losing read access closes the private table.
Refreshing discards unconfirmed edits.

## Ask a question about each source

Start with **Board** to see To read, Reading and Cited. **Add record** defaults
to To read. Choose another status to move the first card. Checks survive
switching between **Table** and **Board**.

Give each source a title. Record a page or locator, year and finding. Keep
two passages from one edition separate. The number beside each title survives
edits and JSON backups. Select a title, then **Apply** or **Discard edits** to
return to the same view.

In **Properties**, add Witnesses as a count, Evidence as a single choice
(Direct and Indirect on separate lines) and Interviewer as short text.
Renaming keeps answers. Option order controls sorting and the board.
Retain options in use by records or filters. Before deleting a property,
remove saved view references and check how many answers will be lost.

## Build a board from saved notes

1. Open or create a table. Choose **Board** if you want cards. With access
   to your notebooks, outlines and private pages, choose **Import rows →
   Saved notes**. Choose a notebook and select up to ten pages within the
   available space. You can switch notebooks while keeping your selection.
2. Compare the opening words and **Source details** for
   [two notes with the same title](../../research/product-visits/tableintake.md).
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

## Keep findings from a personal agent

Suppose a source changed an estimate from 12% to 2%. You need the original
passage and the correction for next week. In the
[private citation review](../../../apps/web/src/knowledge/history-recovery.md#review-the-effect-of-a-correction),
choose the findings to keep. Decisions in the open checklist clear on close.
Ask your agent to prepare those findings in a new account table or in a
specific existing one. Give the agent your explicit picks in the trusted host.
The browser does not send checklist decisions to an agent.

1. Choose the current note and the exact earlier save for the original
   estimate. Choose the current passage separately for the correction.
   Review each proposed finding alongside its source excerpt. Check whether
   the evidence covers the claim, especially for a whole-note reference.
2. For an existing table, check the name, ID and saved version. Decide
   whether to add a new record or fill an empty slot in a numbered record.
   Check every repeated source, including matches outside your filters.
   Two passages from the same note can warrant two records.
3. Approve the exact private save separately. The table stores typed text and
   pinned note addresses. Preview excerpts stay in the host unless you put
   them into a field. Review copied text before any later export.
4. Follow **Notes → Research table → My tables → In my account**.
   Refresh the account list if needed. Match the last eight characters of
   the receipt's table ID, the name, saved time and record count. The
   [table page](../../../apps/web/src/routes/knowledge/index.tsx) opens the
   library with `/knowledge?view=table`. It accepts no private table address.
5. Choose **Clear filters** if the opening view hides a record. Check the
   returned numbers beside the titles. Open a title, [check its source](#check-the-source-of-a-finding)
   and edit the finding. Choose **Apply** and wait for **Saved**. A citation
   stays on the reviewed save even if the note changes again.

If a reply was lost, keep the original approved input and key. Check your
account before another decision. Creating a fresh table with the same name
can produce a duplicate. If another device edited the table, review those
changes and choose the remaining gaps again.

### Host workflow and limits

The [Knowledge guide](../../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md#keep-an-evidence-checklist-in-a-private-research-table)
describes the same calls for CLI, MCP and SDK hosts. The
[SDK example](../../../packages/client/examples/knowledge-table.ts) takes verified
pins and explicit findings from one checklist and returns a proposal for review.
Keep `knowledge` in the selected topics.

- [Account discovery](../../../packages/client/src/agent/knowledge-table-read.ts)
  uses one native page of 20 summaries. A window reads one complete private
  table under its version, filters the bounded records locally and returns up
  to ten with selected values, slot names and native property definitions.
  Only a request for the reference field returns the locator. Table access
  and private note access are separate.
- [Preparation](../../../packages/client/src/agent/knowledge-table-plan.ts)
  verifies one current private head per picked notebook and document pair,
  plus one exact read per selected earlier pin. It checks up to ten records,
  with excerpts of up to 280 units outside spoilers. A citation to a passage
  requires visible text in that exact block. Only the explicit picks supply
  addresses. Preparation and confirmation each repeat these checks.
- [Confirmation](../../../packages/client/src/agent/knowledge-table.ts)
  binds the owner, origin, operation, command key, proposed changes and
  evidence to the review. The native [revise operation](../../../services/kernel/src/content/knowledge-contract.md#named-research-tables)
  can replace a full snapshot. The agent tool accepts additions and empty
  slots only. It preserves untouched answers, references and saved views,
  validates the entire candidate with the shared reader and submits it with
  the original version guard. Note checks and the table write are separate.
  A receipt may refer to a superseded version.
- An uncertain revision can replay against the original base or an exact
  match for the proposed snapshot using the original guard and key. A
  different current snapshot requires reconciliation. The
  [dispatcher regression](../../../packages/client/tests/agent-knowledge-table.test.ts)
  covers that race, a hidden duplicate, a missing field in the last record
  of a full table and interrupted creation with an earlier citation.

## Bring in answers from memos

1. In Notes, download a [memo JSON export](../../../apps/web/src/knowledge/memo-portability.md)
   of your completed [templates](../../../apps/web/src/knowledge/writing.md#start-a-report-with-blank-fields).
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
   [river survey](../../research/product-visits/memosheet.md), assign Station to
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
   For the [full survey register](../../research/product-visits/updategrid.md),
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

1. In **Import rows**, choose a CSV, TSV or TXT file with headers.
   **Separator** defaults to **Comma**. Choose **Tab** or **Semicolon**
   before opening, after an error or if columns run together in **Map columns**.
   **Read again** clears import edits and mappings. **Cancel** keeps them.
   From Notion, extract the database CSV. Page bodies, relations and
   attachments stay out. For Library history, use the
   [Goodreads importer](../library/import-goodreads.md) or
   [Letterboxd diary transfer](../library/consumption-diary.md#transfer-a-letterboxd-diary-row).
2. Check the numbered headers and samples. Keep **Append as new records**
   and map one Title or [compare changes](#compare-a-revised-spreadsheet).
   Only unambiguous names suggest fields. Map codes like `007` and `7` to
   Source or a text property. Use existing fields, add text or count
   properties or skip columns. Define choices before import.
   URLs and formulas stay text. No notebook references are created.
3. In **Preview**, check skipped columns. Keep 03/04/1954 as text or enter
   1954 in Year. Only Finding accepts line breaks. Status takes a file code
   or display label and defaults to **To read**. Counts take one to nine
   digits. Choices must match exactly. Fix or skip rows. Edits follow the
   numbered column through remapping. **Undo** beside a cell restores its
   file value. Discarding keeps the original table and view.
4. **Add records** shows all rows, new ones first in file order. Each import
   issues fresh numbers, even for repeats. Undo retires those numbers and
   restores the previous data and view. Keep a JSON backup. See the
   [spreadsheet comparison](../../research/product-visits/tablemove.md).
   Try [a tab-separated stock report](../../../examples/opportunities/README.md#check-two-used-book-listings)
   where two wrong counts still add up to the right total.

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
3. Expand **Absent from file** for complete table keys missing from the file.
   **Missing key in table** lists incomplete ones separately. Check the
   [delivery example](../../research/product-visits/tablereconcile.md#what-never-came-back).
   A changed key can look like a new record. **Edit record** corrects incoming
   values, including obsolete choices. Editing clears that row’s picks and
   newly conflicting ones. Remapping keeps edits and clears picks.
4. Expand **Rows with blank cells** when shown. It counts matched rows
   where a mapped blank or whitespace keeps a saved value, including zero.
   Even an **Unchanged** row can appear. For example, **Row 7 · #4** means
   the seventh data row matched record four. Check the column number, header
   and destination field. A blank tells you nothing about why the value is
   missing. Blocked rows, skipped columns and fields already empty stay out.
   After correcting a key, check the list again.
5. Choose fields to update. Zero can replace ten. Clear fields directly in
   the table. Missing records and notebook references stay intact. Updates
   work in a full table. For a new row, map Title and choose **Add record**
   for all mapped fields.
6. **Review changes** shows your picks. Under each update, **Kept from table
   (blank in file)** lists any mapped blanks that keep saved values. If the
   review spans pages, **Rows with blank cells** lists these fields across
   all selected updates. **Apply selected changes** returns to the
   unfiltered table. **Undo** restores rows, view, page and selection,
   retiring new numbers. Choose **Keep a copy → Include private IDs** for
   notebook references. See [station by survey day](../../research/product-visits/pairedkey.md).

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
   Choose **Add record** for a new row or **Apply** to save an existing row.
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
or other files. See [the comparison with Joplin and Notion](../../research/product-visits/rowlinks.md).

## Review sources across records

1. Check records on any pages of the table or board. With at least one
   exact reference selected, choose **Review sources**. Review the listed
   record numbers and **Source details** before requesting any private reads.
   Live links and rows without a reference are skipped. Use the page controls
   for another group of ten exact references in file order.
2. Choose whether to include checked records outside your filters.
   **Check revisions** reads just the included addresses on this review page.
   Rows citing the same note compare against one current version per check.
   **Current at check** means the versions matched at that read. To check
   again, clear pending choices and choose **Read again → Check revisions**.
   **Unverified** keeps the old citation. Check your access or retry later.
3. For **Newer revision**, compare both titles, IDs and visible text. Whole
   documents show their opening excerpts and one difference at a time.
   For a passage, check the words and **Preceding text** on each side.
   Two interviews can end with the same sentence even if their headings
   have switched places. The cue shows only the immediately preceding
   visible text in the same container. An empty or hidden block leaves no
   cue. The warning compares the full visible text even if the preview is
   shortened. Spoilers, formatting and media stay out of the comparison.
   If the preceding text changed, keep the displayed passage with
   **Update citation** or use **Choose a passage** to select another.
   Choosing a passage clears that row’s checks. If the cited block is missing
   or no longer readable, choose a replacement before updating or leave
   the old citation alone.
4. Select **Update citation** for each record you want to change. The link
   stays pinned to the reviewed version. **Also replace finding** appears
   only when the entire finding matches the old opening excerpt or cited
   passage and the new text fits. This is a text match. Check your own
   wording before replacing it. For [Rivera’s correction](../../research/product-visits/sourcechanges.md),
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

1. Open **Filter & sort**. For the [weekly interview review](../../research/product-visits/tablemissing.md),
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

1. **Totals** compares all matching pages with the whole file in either layout.
   Search and filters count. Checked rows have no effect.
2. **Summarize** counts, choices, [text](#find-repeated-text) or Records.
   **Group by** Status or another choice. Option numbers distinguish labels
   that resemble missing values.
3. Compare groups with the overall result. **Blank** counts missing answers.
   Zero is **Known**. A dash means no counts. Choices show frequencies.
   Open an underlined figure by tap or Enter. A sum shows all known counts.
   A maximum shows every tie in sort order.
4. Open a title. **Discard edits** leaves it unchanged. **Apply** recalculates
   membership. **Undo** restores it. Return through **Totals** to the nearest
   remaining page of **Table** or **Board**.
5. For a [CSV comparison](../../research/product-visits/tabletotals.md), export
   **Current results** with the measured property. JSON keeps edits and named
   views. Reopening **Totals** resets settings and recalculates.

## Find repeated text

1. In **Totals → Summarize**, pick Title, Source or page, or a text property.
   Optionally choose a **Second field**. For a repeated pair, both values must match
   exactly, including case, spaces and leading zeros. A missing or whitespace-only
   value in either field counts as blank.
2. Open **Rows with repeats**. The first row checks the full filtered result.
   [Two copies](../../../examples/opportunities/README.md#before-a-small-press-fair)
   in different groups can match here and in neither group. All occurrences sit
   together in order of first appearance. Two pairs give four rows.
3. Check each source. A match can be intentional, as in [two books by one author](../../research/opportunities/reading.md#check-a-reading-bingo-card).
   Editing one code can clear a pair. **Undo** restores both. Nothing merges.

## Compare two fields in each record

1. In **Totals**, summarize Required and choose Confirmed as the **Second field**.
   Use two text properties, or include Title or Source or page. In the
   [album example](../../../examples/opportunities/README.md#check-which-version-a-contributor-confirmed)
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
   whole selection and shows a separate count for this page when it differs.
   Records outside the filters stay identified. On narrow screens use
   **More selection actions** for exports and source review.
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
   [the two logs](../../research/product-visits/boardbatch.md).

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
   [reading group example](../../research/product-visits/propertyfill.md).

## Send selected columns

1. Check records across pages or board groups. **Export selected** and
   **Export CSV** start with **Checked records** in file order. Even hidden
   checks count. Close the export to uncheck a record.
   - **Current results** takes all matches in sort order. It is the default
     with records and no checks.
   - **All records** takes the entire table in file order.
   - **Blank template** keeps only the chosen headings. Fill it before import.
2. Start with Title and Year. Check examples, add columns and move them up or
   down. Include Title to [add records](#bring-in-a-spreadsheet). To
   [compare corrections](#compare-a-revised-spreadsheet), include both keys
   for a pair or your single text or source key. Check for repeated headings.
3. In **Preview CSV**, check counts, omitted columns and relevant pages.
   For [checked records](../../research/product-visits/checkedrows.md), match CSV
   positions to local numbers, titles, sources and years. Only the quoted
   fields below that list travel. Confirm out-of-filter checks again after
   changing scope or columns via **Back**. Record numbers, references,
   definitions and views stay out. Property names and field text travel.
4. **Download CSV** requests a new file. Import as UTF-8 text with commas,
   double quotes and formulas off. Opening directly can evaluate formulas
   or strip leading zeros. Confirm any possible formula to keep it literally.
   If unsure, remove the column or use a trusted text reader.
   See the [handoff comparison](../../research/product-visits/tableout.md).
5. On failure retry or save the complete text below the error as UTF-8 CSV.
   **Close** restores the original page, edits, checks and undo. Reopening
   uses current values and skips deleted rows. Keep a JSON backup separately.

## Keep the whole table

1. Finish editing. **Keep a copy → Download JSON** includes every row,
   property and saved view, even hidden records. Choose **Include private IDs**
   for a complete backup. Anyone with the file can read them. **Copy without
   references** omits managed locators and keeps the unsaved warning.
   Both copies keep typed text. On failure save all the JSON as UTF-8 in a
   `.json` file.
2. Verify delivery before choosing **I have my copy**. Save again after changes.
   Leaving, reloading or switching languages or sessions can clear temporary
   work without warning.
3. Under **Temporary table**, choose **Open table file**. Check the name, count,
   first titles, properties and opening view. Replacement discards current edits.
   Cancel or choose another file if unsure. A rejected file leaves the current
   table available to edit or download.

## File and work limits

A [v1 table](research-table-limits.md#json-files-and-saved-views) holds up to
200 ordered records, four custom properties and eight saved views in 3 MiB of
UTF-8 JSON. Start another file for record 201 or when the record numbers run out.
Opening a table leaves its note references unresolved. Copied text stays readable
even if you lose access to the original notes.

- Check [device and account saves](research-table-limits.md#device-and-account-saves)
  for name, storage and version rules.
- [Search, totals and bulk edits](research-table-limits.md#search-totals-and-bulk-edits)
  can include rows beyond the 12 on screen.
- [Memo imports](research-table-limits.md#memo-imports) accept up to ten entries
  in 8 MiB. [Spreadsheet imports](research-table-limits.md#spreadsheet-imports-and-comparisons)
  accept up to 200 records and 32 columns in 3 MiB.
- [CSV exports](research-table-limits.md#csv-exports) can contain formulas.
  Import as text with formulas off. Keep a separate JSON backup.
- [Saved notes and reference checks](research-table-limits.md#saved-notes-and-reference-checks)
  require permission to read each chosen source.
