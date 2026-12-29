# Two notes called Crossing

[Current contract](../../capabilities/knowledge/research-table.md#build-a-board-from-saved-notes)

I have a diary entry and a revised account of the same trip. Both pages
are titled *Crossing*. I want to compare them on my Evidence board, see
which one is already there and reopen the edition behind each finding.

| Product evidence | Decision for the researcher |
| --- | --- |
| [Notion relations](https://www.notion.com/help/relations-and-rollups) let a reader open a related page from a database property. | Keep a usable source on each card. Pin the reviewed revision so a later correction can be compared with it. A table caption is independently editable. |
| [Airtable CSV import](https://support.airtable.com/docs/csv-import-extension) shows mappings and previews the effect on records before creation. | Show real destination fields, record numbers and available room. Offer notebook name as a source or an existing text answer. Leave copying note text off by default. |
| [Grist Core v1.2.0 Importer](https://github.com/gristlabs/grist-core/blob/v1.2.0/app/client/components/Importer.ts) separates the preview grid from the decision to update by matching columns ([Apache 2.0](https://github.com/gristlabs/grist-core/blob/v1.2.0/LICENSE.txt)). | Append only. Compare notebook and document IDs across the whole table. Ask before adding another observation for an existing source, even when filters hide it. |

**Why the table owns this.** The [single-record picker](rowlinks.md) already
distinguishes pages and editions. Opening an editor for each note hides the
other proposed records during comparison. The memo file path deals with
answers to prompts and carries no notebook identity. Reuse the private outline
and the table editor together in **Import rows**. Browse only on request.
Recheck each selected head on **Add records** and commit once through the
named table's existing save and undo flow. A racing edit can still land
after a read. The pinned revision identifies the evidence in that case.
