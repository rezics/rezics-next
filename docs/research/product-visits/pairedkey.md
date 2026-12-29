# Which day at Marsh changed?

[Current contract](../../capabilities/knowledge/research-table.md)

**Match the station and survey day together when the register contains one
observation per station per day.** A returned CSV corrects Marsh on day
`03` from eight tracks to zero, supplies a photo for Weir on `04` and
adds Marsh on `05`. Neither column identifies a record alone. The title
*March survey* belongs to all three.

## Start with the returned file

In the constructed [Station Days example](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx)
the incoming sheet puts Survey day first and Station third. The local register
has 14 observations and a saved view hiding one. In the earlier
[single-field workflow](tablereconcile.md), Station blocked eight of ten
incoming rows and Survey day blocked nine. An accession number would work
if both copies contained it. Creating a number only in Notes would leave the
spreadsheet owner unable to identify the earlier readings.

Open the register in **Notes → Research table** and choose **Import rows →
Choose CSV, TSV or TXT**. Assign the correct destinations before trusting a match.
Set **Match by** to Station and **Also match by** to Survey day. Read each
CSV position beside its destination. Keep both day codes and station names
as text. Check the old and proposed values for the count and evidence, and
choose the new day separately. A blank count on the photo row leaves the
previous count alone.

## How the tools handle ambiguity

I read public documentation and inspected the named Grist release. The
survey above is a local example. I did not run imports in external accounts.

- [Grist’s importer](https://support.getgrist.com/imports/) matches on all
  chosen fields, refreshes the comparison when the selection changes and
  preserves existing values under incoming blanks. When keys repeat it uses
  the last incoming row and the first destination match. In
  [Grist Core v1.6.0](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/client/components/Importer.ts#L137-L154)
  the importer keeps an ordered list of merge columns. The
  [comparison helper](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/server/lib/ActiveDocImport.ts#L576-L601)
  maps destination columns back to the source for comparison
  ([Apache 2.0](https://github.com/gristlabs/grist-core/blob/v1.6.0/LICENSE.txt)).
  Keep the explicit mapping. Block both Marsh `04` entries at CSV positions
  4 and 7 because sorting the spreadsheet could reverse which count wins.
- [Excel Power Query](https://learn.microsoft.com/en-us/power-query/merge-queries-overview#select-column-pairs)
  numbers the selected columns on each side and matches by that order.
  In Notes the column mapping already links the two sides. Show those links
  in the chosen order through final review. Use a second labeled selector
  that also works on a phone without a modifier key.
- [OpenRefine’s cross function](https://openrefine.org/docs/manual/grelfunctions#cross)
  returns a collection of matches. Its example reads the first result and
  the guide suggests preparing or deduplicating keys. For the Pier reading,
  one of two matches is hidden by a filter. Show the conflicting record
  numbers and withhold both. Use OpenRefine first if the job is to resolve
  spelling variants across a large register.

## When the pair fails

Two readings per day at Pier require a shift or another stable identifier.
If the report lacks it, inspect the field sheets before updating either row.
A literal separator is another trap. Pairing `Inlet|B` with `05` and `Inlet`
with `B|05` produces identical text if joined with a pipe. Comparing the
two cells independently preserves both records. A missing component never
falls back to a one-field match.

Correcting a day can also invalidate a selection on another page. Revisit
the affected records, review just the selected changes and apply them once.
**Undo** restores the register and its prior selection. Keep a full JSON copy
to carry notebook references. Export both key columns for the next survey.
The comparison belongs to one local visit, with at most 200 records per side.

In the local return visit I exported all 15 records after applying the three
decisions. I reopened the JSON and compared that CSV by day first, then station.
Thirteen records were unchanged. The two Pier rows still conflicted in both
files, even though only one appeared in the saved view. The right outcome was
zero changes and two unresolved matches. Treating either as a new observation
would have inflated the survey.
