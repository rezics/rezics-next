# Can a researcher move a spreadsheet into Notes?

[Current contract](../../capabilities/knowledge/research-table.md)

**Move a small source register when the unit of work is one finding per row.**
Take two logs called *The crossing*. Keep the source beside each title, preserve
the date as written and rank the accounts by witness count. A successful move
lets the researcher open the second log, change a finding and reopen the whole
comparison tomorrow. Counting accepted rows alone misses the hard part.

## Start from a real sheet

In the public Notion [Reading list](https://notion.notion.site/77dd69d1250d4d48b3bfe6a74356d503?v=38bbe9bdfaf7436a97ff9420756688c6),
I opened **list** and found *Design in Tech Report* under **headline** beside
a shortened URL, tags and a category. The view also had status and note columns.
A rule that assumes the first column contains the title would choose status.
If a CSV has those headings, select headline for Title, url for Source and note
for Finding. Keep category in a text property. Inspect the actual status values
before deciding whether they encode reading progress. The visible URL alone
does not establish which characters an export would include.

## What a CSV can carry

I read the public manuals below and inspected the named Grist source. I did
not sign in, export a customer database or run an import on another service.
The destinations and tradeoffs for Notes are my decisions.

- **Notion.** The [export guide](https://www.notion.com/help/export-your-content)
  describes **Markdown & CSV** for a full-page database. The archive separates
  database rows from subpage files. Extract the database CSV. Look for the
  observation in a property before relying on the move. Prose inside the
  page may be elsewhere. In the [import guide](https://www.notion.com/help/import-data-into-notion),
  **Merge with CSV** maps columns and adds rows even if a title matches. A new
  import cannot construct formulas or rollups. Keep the distinction between
  adding rows and replacing the entire local table. The earlier
  [Windows visit](../reading-and-writing/windows-tables.md#what-comes-back)
  explains why a relation URL cannot stand in for a verified notebook reference.
- **Airtable.** Its [CSV import extension](https://support.airtable.com/docs/csv-import-extension)
  shows sample records as mappings change and offers a separate merge path.
  Under the documented field rules, an unsupported date or an unrecognized
  selection can leave a blank cell in a record that otherwise imports.
  A blank count in a witness study means unknown. A malformed count is evidence
  the researcher needs to see. Show the source value and require a correction,
  a different mapping or an explicit skip, even beyond the sample.
- **Grist.** [Importing more data](https://support.getgrist.com/imports/)
  describes inferred types, highlighted mismatches, a choice of unused source
  columns, skipping and a formula preview. It also describes the consequences
  of repeated matching keys during updates. In the
  [Grist Core v1.6.0 importer](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/client/components/Importer.ts)
  ([Apache 2.0](https://github.com/gristlabs/grist-core/blob/v1.6.0/LICENSE.txt)),
  the client tracks column mapping separately from update settings and checks
  for a missing merge key when updates are requested. Follow the separation.
  A CSV row has no trusted local record identity, so Notes offers only additions.
  Text remains inert, including formula-like strings.

## Follow the second log

The [local Spreadsheet example](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx)
uses constructed data. The existing file has 14 records, two properties and a
saved comparison. The incoming sheet contains two **Name** columns. Mapping
the first as Title would identify a person instead of the log. Choose the second,
keep Source and assign Notes to Finding. The quoted line break belongs inside
the first finding. Mapping Date to Year exposes `03/04/1954` and `04/03/1954`.
Either order is plausible. Use a new text property named Date to keep both values.

Preview four records, then follow the error to the fifth. Change *several* to
13 only if the source establishes that count. Otherwise leave the count unknown
by clearing it or skip the record. Return to mapping and preview again to check
the choice. With all five included, **Witness accounts** should rank 13 and 12
ahead of the old leader with 10. Select record 16 to read Notebook B, distinct
from Notebook A at 15. Keep the JSON, reopen it and repeat the comparison.
A CSV sent back out would lose the saved board, property definitions and
identity, and could expose arbitrary text to spreadsheet formula interpretation.
Keep JSON as the backup.

**Reverse the recommendation** for a weekly correction feed. Suppose both logs
use the same title and date, and the supplier revises Notebook B from 12 to 9
witnesses. A title match might change A. Adding another row would leave B's
obsolete 12 above the log with 10. Use a system with a verified unique source
key and reviewed updates, or correct B in place after reading the source.
A shared database also remains necessary for concurrent edits or a ranking
across more than 200 records. Splitting files cannot answer that ranking.
