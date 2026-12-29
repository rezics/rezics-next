# Which crossing changed?

[Current contract](../../capabilities/knowledge/research-table.md)

**Use a stable accession code when bringing corrections back to a private
research table.** Two logs titled *The crossing* carry sources `00017` and
`00018`. A colleague corrected the number of witnesses in the first. In the
meantime the researcher revised its finding and linked a notebook. Replacing
the record would lose that work. Appending the whole file doubles the evidence
in a count. The useful unit of approval is one changed field on one known log.

## What made the round trip

In the constructed [Table handoff](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx)
visit I exported current results from **Field notes**. The table contained
14 records, the file only 13. I selected Source, Witnesses and Evidence
alongside the default Title and Year. The actual header was
`"title","year","source","Witnesses","Evidence"`. It omitted the finding,
private contact, notebook addresses, property types, saved filter and record
numbers. The quoted text preserved both zeros and punctuation on disk. Opening
a code as a spreadsheet number can still turn `00017` into `17`.

With the original importer, bringing the unedited CSV back took the table
from 14 rows to 27. The [first move](tablemove.md) still works for unrelated
observations. A return visit needs its own decision at **Map columns**.

## How other tools decide

I read the public manuals and inspected the named open source release.
I did not operate a signed-in workspace or import personal data on these services.

- [Notion’s import instructions](https://www.notion.com/help/import-data-into-notion)
  describe **Merge with CSV**. Mapping a matching title still adds a row.
  This is appropriate for a new batch of independent observations. Keep
  append as an explicit option even when titles repeat.
- The [Airtable CSV import extension](https://support.airtable.com/docs/csv-import-extension)
  offers a merge field and counts of updated, unchanged and new records.
  It can skip blank or invalid cells and allow new select options. For repeated
  incoming keys the first wins. Several destination records can receive the
  same update. A blank key can add a record. Take the counts and preview,
  but require an explicit choice on each affected record. A retired evidence
  category deserves inspection before any part of its row changes.
- [Baserow’s existing table guide](https://baserow.io/user-docs/import-data-into-an-existing-table)
  separates append and update by a unique identifier. In Baserow 1.33.3 the
  [row handler](https://github.com/bram2w/baserow/blob/1.33.3/backend/src/baserow/contrib/database/rows/handler.py#L1739-L1768)
  splits updates from creates. Its [mapping handler](https://github.com/bram2w/baserow/blob/1.33.3/backend/src/baserow/contrib/database/rows/handler.py#L2845-L2949)
  pairs equal values using a position within each group, ordered by import
  position and stored ID respectively ([MIT for this backend](https://github.com/bram2w/baserow/blob/1.33.3/LICENSE)).
  Sorting two identical keys into reverse order can exchange their intended
  corrections. In Notes, block the entire ambiguous group even if only one
  record appears in a saved view.

## Decide before changing anything

In **Notes → Research table → Import rows**, match the revised file by Source.
For `00017`, check the numbered record and retained notebook marker. On a phone
open **Edit record** to correct an obsolete option using the current list.
Compare 10 witnesses with 0. Select that change and the corrected choice,
leave the proposed title unchecked and keep the year by leaving the cell blank.
A repeated `00018` blocks both incoming rows. Select a new ticket with
`00019` only after checking the source. Review the selected differences,
apply once and check **Undo** from the table. Keep a full JSON copy to
reopen the original saved view and follow the notebook reference later.

If the researcher corrected Source in Notes, choose an independent text
property present in both files. If both logs instead use *Harbour archive*
and lack another identifier, **stop**. Neither the title nor the order
can resolve them. Open the original logs and edit them individually.
If the job is a scheduled refresh of thousands of keyed rows with linked
tables, keep it in a database such as Baserow. The private visit compares at
most 200 incoming records with 200 stored records. It has no shared history,
background sync, schema migration or way to infer which copy is newer.

## What never came back

An [Airtable user](https://community.airtable.com/other-questions-13/csv-import-delete-prior-rows-12150)
wants to remove a row when its key disappears from a later spreadsheet.
[Power Query](https://learn.microsoft.com/en-us/power-query/merge-queries-left-anti)
can return just the unmatched rows with a left anti join. For a shipment,
first establish whether the return covers the full order. A partial shipment
and a dropped leading zero can both make an expected item appear to be missing.

In the [twelve-file handoff](../../../examples/opportunities/README.md#check-an-illustration-delivery)
I filtered to Mira before comparing. The old count of six included a request
that lacked a filename. Following the five complete pairs across two pages
now identifies two Mira files and three Nao files. The sixth needs a decision
about the request itself. A repeated incoming pair counts as present even
when neither size can be applied. If the order itself repeats an absent pair,
both record numbers matter. Keep these lists read-only. Confirm the spelling,
scope and file contents with the supplier before revising an agreement.
