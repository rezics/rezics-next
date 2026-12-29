# Can I hand over a reading list without sending my private table?

[Current contract](../../capabilities/knowledge/research-table.md#send-selected-columns)

**Use a reviewed CSV for a one-time exchange with someone who can import
text.** A colleague needs the field observations in date order. Two logs
share a title, so the colleague needs the source codes as well. They have
no use for the interviewer's address, a private notebook link or the
desk research. A full backup would disclose too much. Saving the twelve
rows on screen would drop the undated observation.

## What determines the file?

I read public help and the Grist source below. These are documented actions
and implementation details. I did not open a customer's base, test paid
features or transfer data through an external account.

- **Baserow.** Under a Grid view's menu, [Export view](https://baserow.io/user-docs/export-a-view)
  offers a view choice, file format and options including row identity.
  The comparison with [table export](https://baserow.io/user-docs/export-tables)
  distinguishes filtered, visible fields in view order from a whole table
  in its own order. Adopt the explicit choice of population. Separate column
  selection from screen layout. On a phone, a source appears below a title
  and a board groups cards on one page at a time. Neither arrangement
  defines which fields someone can disclose.
- **Airtable.** The [view guide](https://support.airtable.com/articles/5189551686-Getting-started-with-Airtable-views)
  describes downloading CSV from a grid and removing filters to get all
  records. It distinguishes omitted comments from attachment fields that
  can carry a filename and URL. That distinction matters here. Omit managed
  note addresses entirely. A writer can still type an address into a
  finding. Show the actual selected text, and let them go back and exclude
  Finding without altering the underlying view.
- **Grist Core v1.6.0.** In [Export.ts](https://github.com/gristlabs/grist-core/blob/v1.6.0/app/server/lib/Export.ts)
  ([Apache 2.0](https://github.com/gristlabs/grist-core/blob/v1.6.0/LICENSE.txt)),
  `doExportSection` considers unsaved and saved filters, orders view fields
  by position and sorts row IDs. The columns used in filtering can differ
  from those being delivered. Reuse the live match list in Notes even if
  the researcher just changed a condition. For 200 records at most, the
  page already owns that list. Another read or a background job buys nothing.

## Follow the second crossing

In the local [Table Handoff example](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx),
**Field notes** includes 13 of 14 records. Open **Export CSV**, keep the
current results, add Source and Finding and move Source first. Leave the
contact and Register unchecked. The Register condition still excludes
*Port registry*. Check the two *The crossing* entries. The later log has
code `00018`, the earlier `00017`. The comma, quotes and second line in the
earlier observation belong to one field.

The final result starts with `=2+3`. It needs a decision even on the first
preview page. [CSV quoting](https://www.rfc-editor.org/rfc/rfc4180#section-2)
delimits text but cannot specify what a spreadsheet will do with it.
[Calc Text Import](https://help.libreoffice.org/latest/en-US/text/shared/00/00000208.html)
documents separate controls for quoted text, column types and formula
evaluation. Choose comma, double quotes and text fields, with formula
evaluation off. Do not strip the zeros or add an apostrophe to the value
in the file. Both edits change what [Notes import](tablemove.md) reads.

Open **Import rows** in an empty research table. Check the numbered mappings
before adding. The two logs now have new local numbers. Open the second,
check its source and line break, then read the last finding on page two.
Only the original table can still inspect the private note. To exchange
the column names without the readings, use the header template and fill
at least one record before importing. It carries no validation rules.

**Reverse the recommendation** if the receiving lab opens every attachment
directly and reconciles by title. Suppose it turns `00017` into 17, evaluates
the last observation as 5 and edits the first crossing to correct the second.
Even a correctly quoted file has failed all three needs. Use a controlled
text import and a reviewed unique key for updates, or keep the corrections
in the original table. CSV cannot restore a citation, enforce text types,
merge revisions or retract an address someone already received.
