# Bring writing into Notes

Finish the current draft, open **Import & export** in [Notes](README.md) and choose **Import files**.
Preview runs on this device. Expand a row to inspect the text, date and warnings before selecting it.

| Local source | What to choose |
| --- | --- |
| [Memos export](https://usememos.com/docs/usage/export-import) | One account ZIP up to 32 MiB and 4,096 names, including attachments. If the archive is too large or unsupported, select smaller groups of matching `.md` and `.json` files from its extracted `memos` directory. |
| [flomo](https://help.flomoapp.com/basic/storage.html) | Extract your export and choose its single UTF-8 `.html` file (up to 4 MiB and 2,048 entries). Keep the ZIP and media folder separately. For smaller sets export by tag or search. |
| [Browser notes](../../../../browser/docs/notes.md#take-notes-to-another-workspace) | Choose **Save backup** in Browser and open the single JSON file (1–128 notes, up to 2 MiB). |
| Markdown or text | Each UTF-8 `.md`, `.markdown` or `.txt` file makes one memo. A combined reading export is also one memo. |
| [Visitor file](memo-portability.md#keep-a-visitors-note) | One REZICS Text JSON file up to 1 MiB. Review its addresses before choosing **Include link destinations**. |
| [Notes JSON](memo-portability.md) | One file up to 8 MiB with up to ten separate saved bodies. |

Each copy is private. By default only the current writing travels. Notes JSON retains its Text
snapshot, including formatting. Comments and archived entries become ordinary active memos.
Attachments, link relationships, ownership, history, location and sharing settings stay out of
the copies. Keep the original files.

A visitor file starts with link labels only. Inspect the displayed destinations
before keeping them. When the document contains spoilers, reveal destinations
explicitly to see the choice. A destination can contain private information.
Nothing follows a URL during review. Selecting the note and saving it are
separate decisions. Comparing the words cannot verify the destinations.

## Bring a checklist from Memos or Markdown

Expand the row and check the completed count and indentation. In a Markdown
bullet list, start a task with `[ ]`, `[x]` or `[X]`, then a space and the task.
Nested tasks keep their own checkboxes. Ordinary bullets between tasks stay
ordinary. The checkboxes in the preview show the file's state. Use the separate
row control to select the memo. After saving, open the private copy to change a
task and save the edit.

A numbered step keeps its number and the bracket marker stays in the text.
To make the step editable as a task, change its number to a bullet in a copy of
the source and review the file again. For examples, escape the opening bracket
or use a code block. Choose TXT to keep the spelling of the whole file. For
a return trip from Notes choose **JSON**. A text export loses checkbox states.

Two captures can have the same words and different completed tasks. Open both
previews before skipping one. **Check full text** also looks for changes to
checkbox positions and states, and recognizes earlier copies with the brackets
still in the text. A progress file can point to such a copy. Verification labels
it separately and leaves the original alone. See [the field checklist](../../../../docs/research/product-visits/tasktransfer.md).

## Keep Browser notes separate

In Browser, choose **Notes → Export → Review selection → Save backup**. In Web
open the JSON file. Each entry has its own number even if two titles or bodies
agree. Expand the item to check the text. **Include titles as first lines** starts
on. Turn it off to keep just the bodies of unsaved entries. A title-only note
always uses its title as the text. Skip it to leave it out. The file has no dates,
so Notes uses the import date. Workspace references stay behind.

**Save text** in Browser makes one reading file. A divider can also be part of
a note. To recover separate entries, return to Browser and save a backup.

## Bring flomo entries across

Review one row per capture in file order. Open a row to check the paragraphs,
line breaks and link labels. Media, destinations, styling and list markers stay
behind. A media-only entry cannot be saved. Compare [two sightings](../../../../docs/research/product-visits/flomo.md)
before excluding repeated text.

A valid clock appears as written, without a time zone. Copies use the import
date by default. **Append filename and original date if known** includes the
clock as plain text. The filename may reveal an account name. This option
does not change where Journal files the memo.

1. Select entries on the current page and choose **Dates**. Only selected
   entries with a readable clock appear, at most ten even in a staged group.
   An invalid or missing clock leaves the writing available at the import date.
2. Enter the fixed UTC offset at capture, such as `+05:45`, `-08:00` or
   `+00:00` for known UTC. No offset is assumed. Check each local Journal
   date. Uncheck a row here to leave its date alone and keep it selected for
   saving. A future or unsupported result blocks applying the checked set.
3. **Apply dates** returns to the review without writing. Repeat for a
   different leg of a trip or a daylight saving change. When the selection
   includes new clocks, previously assigned ones start unchecked in **Dates**.
   **Use import date** removes the assignment for checked clocks.
   Deselecting a memo retains the choice in this review.
   Skipping it clears the choice.
4. Save the selected copies. Open **Journal** on the displayed local date
   or choose **Review week** on the last day of interest. The same instant
   can fall on another day if the device changes zones. See
   [three captures across midnight](../../../../docs/research/product-visits/clockchoice.md).

The [conversion](memo-import-clock.ts) accepts signed hours and minutes
from −12:00 to +14:00. `-00:00` is unknown. The proposed instant must fit
the local Journal interval and the existing private create contract.
The service checks against its own time. An assigned offset stays in the
review only. A save sends the UTC instant in `originalCapturedAt`.
An exact retry keeps the same instant. Progress files keep their usual
decisions and receipts. Reapply dates for unsent entries after resuming.

Hashtags remain in the writing. **Keep tags and pins** can add each proposed path
as one editable label. For example, `#Trips/Rail` gives `Trips/Rail`. The reader
takes whitespace-separated paths of letters, marks, numbers, underscores and
hyphens. Other spellings remain text only. No source pin is inferred.

## Choose what to keep

The choices apply to unsaved entries across pages. You can save one group, then change the
choices for the next group. Saved entries show what went into each copy.

- **Keep tags and pins** uses the reviewed labels and pin from the preview.
  Expand a row to pin or unpin the copy. Open **Tags** to remove or replace labels. Save includes
  a valid tag still in the field. If the field has an error, correct it or turn the option off.
  The editor accepts 12 distinct tags of up to 48 characters each. It normalizes spacing and
  Unicode, and ignores case for duplicates. The preview shows how many source tags it skipped,
  with up to six examples. An invalid pin starts off. The body remains available throughout.
- **Use original dates** sets the capture date used for ordering and date filters. Notes uses
  the exported original capture, or the creation time if the original field is absent. Memos
  uses its creation time. Invalid or future dates are flagged and omitted. A missing or unusable
  capture falls back to the date of this import. File modification time is never used. The
  service still records the actual creation time and starts a new history.
- **Append filename and original date if known** adds a visible line to the text. This choice
  is independent of the capture date used for search.

## Review a second import

[Review](memo-import.tsx) starts with nothing selected. For a Memos ZIP, check the reported
account and export time. They describe the source only. Open **All** to narrow the
list to possible repeats, issues, unresolved items, skips or saved copies. Numbers refer
to the original file order across views. **Unresolved** includes unreadable entries and
unsent selections. **Issues** isolates unreadable entries and outstanding save problems.
A missing attachment alone leaves the text available.

Matching text within the files is flagged even when names or formatting differ. Choose
**Compare with recent memos** for up to 20 private excerpts. **Compare older memos** reads
one more page at a time. A failed read preserves previous results. Retry that page or
restart to refresh the comparison. Even the end of the active list cannot rule out edited
or trashed copies.

Expand a possible match. **Check full text** compares that example with the file, allowing
for an optional source line or Browser title. If the first ending differs, use **Check next match** until
the words agree or you reach the last candidate. If older memos remain, compare the next
page too. Restart if an example changed. Formatting, dates and filing can differ even
when the words agree. [The second sighting](../../../../docs/research/product-visits/importreview.md)
shows why a time and an opening alone cannot settle the choice.

**Select unmatched** checks the first occurrence of each text on this page unless an earlier
occurrence exists elsewhere in the review, a copy in the group was saved or a saved excerpt
matched. A comparison leaves existing selections alone. **Possible matches selected**
counts checked items flagged for review. An item can stay flagged when its opening
matches but the ending differs. **Deselect matches** unchecks flagged items on the
displayed page. Select an item individually to keep a distinct capture.
Deselecting leaves it unresolved. **Skip this item** removes it from the selection and
records the decision. **Undo skip** returns it to review unchecked.

## Finish an interrupted import

**Save page** sends only checked rows visible on this page. For more than ten items, clear
the selection and finish the active comparison to enable **Review next group** in All or
Unresolved. This selects up to 100 entries in file order. The group leaves out
repeated text, possible matches, warnings, individual edits (including
assigned flomo dates), prior attempts, skips and saved items.
A manifest count mismatch prevents grouping.

Comparing excerpts can miss edited copies. Review the entries ten at a time and
uncheck any you want to leave out. **Save group** sends checked items on every
page of the group, including pages you haven't opened. **Leave group** clears
the group selection. Neither opening nor leaving the group sends writing.

Stop leaves unsent choices selected. A save already sent can finish. If its result is
unknown, retry the exact request. Only that row is sent. Resume the rest separately.
Expand a saved item and choose **Verify saved copy** to check that the acknowledged
version is still current. A later edit or removal leaves the original save recorded.
Verification and full-text checks require read access. Comparing excerpts needs list
access. Every write creates a private copy. A previous import is never overwritten.

## Leave and resume later

For one Memos ZIP, flomo HTML file or Browser backup, use **Progress file** with
the same signed-in account and permission to list, read and create memos.

1. Finish or stop the current save. Retry an unknown result in this review if
   you can. Only this visit holds the exact command.
2. Choose **Save progress file** after a save, skip or unknown result. Check the
   download and keep it private alongside the original. Save a new file after
   further decisions. Closing clears the review, including any retry.
3. Reopen the original with its exact name and contents. Before making choices,
   use **Progress file → Load progress**. Check the counts, then choose **Resume
   review**. No memos are sent. Restore only your own latest file.
4. Open **Recorded** and use **Verify saved copy**. A fresh read checks the
   version and text. A changed or missing copy stays recorded. **Saved** counts
   only this visit. Check **Skipped** to undo a decision. Compare active memos
   before selecting unmatched entries and choose import options again.
5. An unknown save goes to **Issues**. Check for an existing copy or a later
   edit. **Skip this item** sets it aside. **Select for a new copy** explicitly
   includes it in a new save, which can create a duplicate.

The [progress file](memo-import-record.ts) holds a digest of the account, filename
and source bytes, plus one decision per original position. It is limited to 1 MiB.
A confirmed save contributes memo, revision and version IDs. Unsent positions
remain unresolved. Text, tags, selections, credentials and retry keys stay out.
The digest checks for a different input. It cannot prove who made the record
or detect later saves. A reordered export, a repacked ZIP or a different account
requires a fresh review. See [two identical observations](../../../../docs/research/product-visits/importrecord.md).

## Reading untrusted sources

The [standalone Text reader](memo-text-file.ts) accepts only the Text profile and
regenerates unit IDs. A single JSON selection uses the existing 8 MiB outer read
bound. A standalone document must fit 1 MiB, 20,000 nodes and depth 64.
The file reader rejects mentions, unsupported destinations and invalid snapshots.
Labelled HTTP, HTTPS and mailto links must also pass the
[portable writing filter](../threads/portable-writing.ts). Only the address can
survive with its label. Other link attributes revert to document defaults.
The reader retains a non-navigable body and, only when applicable, one linked
alternative for the explicit save choice. Both respect the 2 MiB memo limit.
This exception applies only to one standalone document.

A Browser backup must use `rezics-browser-notes-v1` and an ordered `notes`
array. Each entry contains just the strings `name` and `body`. The title is
trimmed, on one line and at most 160 UTF-16 units. At least one field must
contain writing. An invalid structure stops the whole backup. A Web text limit
or null character blocks that entry while keeping its number.

The [flomo reader](memo-flomo.ts) accepts an observed subset of the export.
It parses a detached template and takes only text from direct content sections
of memo divs. No imported nodes enter the page. It ignores scripts, styles,
media and file paths. Explicitly hidden or withdrawn entries stay unavailable.
Nested memos reject the file. A malformed individual section remains an issue
in its original position. The review cannot authenticate ownership or detect
records absent from the file.

Parsing stops before tree construction above 80,000 combined opening angle
brackets and equals signs. Inspection allows 100,000 nodes and depth 64.
Entry 2,049 rejects the whole file. Otherwise the reader yields every eight
entries and applies the same text and retained document limits as loose files.
Only the current review holds the extracted writing. No archive is persisted.

The [local reader](memo-import-preview.ts) follows the
[Memos 1.x format](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/docs/design/memos-export-format.md)
for account manifests and same-UID Markdown and metadata pairs. The
[ZIP index](../studio/hosted-import-archive.ts) accepts stored and deflated entries. Only the Memos reader
allows 4,096 names. The EPUB reader keeps its 2,048-name limit. Only the manifest and
memo pairs are read. Attachment paths and external URLs never supply input. A count mismatch warns about missing entries. An invalid pair can be revisited as Markdown
alone, without a claimed source date.

Choose up to 128 loose files. Text and individual archive records allow 1 MiB each. Text allows
10,000 lines. Total expanded reads and total retained document bytes each have a 16 MiB ceiling.
The [writing codec](../threads/portable-writing.ts) handles ordinary Markdown up to 64 KiB.
For a possible checklist, [task admission](memo-import-tasks.ts) also uses the
[explicit document parser](../../../../packages/document/src/markdown.ts) on the same source.
It rechecks the resulting Text tree, including extra list boundaries. Only one
snapshot stays in the preview. The earlier wording with brackets contributes
comparison keys. Numbered checkboxes stay out of **Review next group**.
Larger Markdown or markup with images, link targets or unsupported structure stays literal with
a warning. Notes JSON must contain validated Text snapshots without mention or link targets.
For each record the reader examines the first 128 source tags, each at most 96 UTF-16 code
units, and keeps the first 12 eligible labels in order. The skipped count includes everything
outside these bounds. The reader accepts UTC source dates and uses millisecond precision for
the optional capture field.

The first missed prior copy can be item 21. [Comparison](memo-import-overlap.ts) indexes
the local plain-text openings once, with and without the optional source line. Each requested
[active page](../../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations)
adds at most 20 lookups plus processing for matching rows. Keep up to 20 summary
references per local row in active order. When a whole page no longer fits, retain its
cursor and count later matches. Advancing beyond the window rereads at most one deferred
page per action. A sparse page can advance the cursor without changing the example.
Each check reads at most one body with link resolution off and compares the memo,
version and revision IDs. Only the verdict and bounded excerpts around the first visible
difference survive. No account-wide cache grows with the page count. These reads see
current writing and can race with later changes.

Only one ten-row page and one expanded body are mounted. [Saving](memo-import-visit.ts)
uses the admitted owner's ordinary private
[create operation](../../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations)
with a 2 MiB canonical limit per memo. Each request has its own key. A group issues
at most 100 sequential creates. A stop prevents the next request. The exact pending
intent, tag drafts and selection live only in the current visit. The
[mounted examples](../stories/content/knowledge/knowledge-memo-import.stories.tsx) cover a
duplicate, an attachment, a second page and a Notes file with an invalid pin, malformed date
and excess tags. The repeat visit covers same-day Memos pairs, a lost first response, an
unavailable comparison and two same-instant matches with different endings.
