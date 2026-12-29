# Correcting a full survey register

[Current contract](../../capabilities/knowledge/research-table.md#compare-corrected-memos)

**Use the station and survey day together when each station reports once
a day.** At the end of May a researcher has 200 observations. The corrected
Notes export contains a zero at South and a revised count at North. A new
record for either correction would count the observation twice. Deleting
old records to make space would discard evidence.

## Where to correct a reading

[KoboToolbox’s guide to editing submissions](https://support.kobotoolbox.org/howto_edit_single_submissions.html)
offers a web form that applies current form logic and an editor for
individual raw responses. A changed form can require new answers or
drop responses to removed questions. If the original submission is the
authoritative record, correcting it in the collection system gives the
team a better starting point.

Here the writer already corrected a memo. The researcher wants to
preserve the register’s own titles, findings and notebook references.
The [template answers](memosheet.md) came from an export. Its save time
identifies the version the researcher can see. It cannot prove the memo
is still current or that the table contains an older reading. Compare
the values, even if the file has a later date. Export again if in doubt.

## What happens when the evidence disagrees

These are documented behaviors and a source inspection. The river data
is a local example. No submissions were made to external services.

- [Grist’s importer](https://support.getgrist.com/imports/) uses all the
  selected merge fields and skips blank incoming values. Repeated matches
  use the last incoming row and the first stored row. In the
  [Grist Core v1.6.0 importer](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/server/lib/ActiveDocImport.ts)
  the comparison maps source columns to destination fields and gathers
  new records separately from updates ([Apache 2.0](https://github.com/gristlabs/grist-core/blob/v1.6.0/LICENSE.txt)).
  That distinction lets a full register accept a correction.
- [Airtable’s CSV extension](https://support.airtable.com/docs/csv-import-extension)
  takes the first incoming row for a repeated merge value. It can update
  every matching destination. This is useful when several copies of the
  same product need the same supplier correction.
- For the West station, two selected memos give 9 and 2 on May 2. Taking
  the first gives 9 and taking the last gives 2. Reversing the order
  reverses both decisions. At East the destination itself contains two
  records for May 2. Applying the East count to both might overwrite
  independent observations. Hold those changes and show both positions.

## A correction with no free rows

Open the [corrected surveys example](../../../apps/web/src/stories/content/knowledge/memo-sheet.stories.tsx)
or use **Notes → Research table → Import rows → Choose memo JSON**.
Choose memos 2–10 in the example. Use **Match by** with Source or page
and **Also match by** with Survey Day. Assign Station to Source or page,
then map Survey Day and Fish to the existing properties. Skip Observation
time to retain the register’s titles.

| Memo in the export | Stored record | Decision |
| --- | --- | --- |
| 2 · North, May 1 | #1 | Change Fish from 2 to 4. |
| 3 · South, May 1 | #199 | Change Fish from 12 to 0. |
| 4 · East, May 2 | #2 and #200 | Resolve the two stored readings first. |
| 5 and 6 · West, May 2 | #6 | Check which incoming report applies. |
| 7 · North | Missing day | Leave out until the survey day is known. |
| 8 · Bay, May 4 | No match | An addition needs room, a title and its own selection. |
| 9 · South, May 4 | #3 | Verify the estimate before proposing a number. |
| 10 · South, May 5 | #4 | Unchanged. |

Select just the first two Fish corrections. **Review changes** keeps the
original memo numbers beside the table numbers and shows the saved dates.
Apply both together, then **Undo** to recover 2 and 12. No table identity
has to travel through a memo.

If the team starts surveying each station twice a day, a unique station
and day in this week’s file could still match the wrong shift in the
register. Use a stable observation code recorded on both sides or check
the field sheets before applying a change. The local comparison cannot
infer the missing shift.

## A partial response

**Absent from selection** compares against memos 2–10 alone. In this
exercise I selected the first Fish change and followed the 193 other
records to the last page. #198 at Point 198 was outside that selection.
There is no evidence that the survey was skipped. **Review changes** still
offered only memo 2 for record #1. Applying and undoing returned Fish to 2.
Check the export and the chosen range before following up on a station.
