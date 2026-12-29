# Which crossing accounts for the passenger total?

[Current contract](../../capabilities/knowledge/research-table.md#reconcile-totals)

**Count the matching logs first.** A researcher comparing ferry manifests
has checked two records for a status change. The board shows the first
twelve logs. The 1954 survey contains fifteen. One more belongs to 1955.
The researcher wants to reconcile the 1954 figures with a colleague’s
filtered CSV. Only one of those four populations will do.

## Where the calculation starts

I read the public guides and tagged source below. The comparisons concern
documented actions and query behavior. I did not run the external products
or open a private base.

- In [Notion’s table calculations](https://www.notion.com/help/tables),
  the column menu offers counts of rows and populated values. A numeric
  column also supports a sum. Keep the type distinction. Show the count
  of known values beside the sum so a missing manifest remains visible
  even if a second manifest reports zero passengers.
- [Airtable’s summary bar](https://support.airtable.com/articles/7344081006-Using-the-summary-bar-in-Airtable-views)
  shows group summaries alongside a view total. Selecting a range can
  change what is summarized. Keep the two levels of comparison together.
  In Notes, checks can survive a filter change and include hidden records.
  Binding the total to those checks would quietly change the survey.
- [Baserow’s grid footer](https://baserow.io/user-docs/footer-aggregation)
  updates with the filtered view. In the [1.33.3 view handler](https://github.com/bram2w/baserow/blob/1.33.3/backend/src/baserow/contrib/database/views/handler.py#L3127-L3170)
  ([open source edition, MIT Expat](https://github.com/bram2w/baserow/blob/1.33.3/LICENSE)),
  `get_field_aggregations` handles view filters, additional filters and
  search before computing field results. Supply the very same live
  matches to the board, totals and current-results export. Reading only
  the saved view would miss a search typed after opening it.
- In [NocoDB 0.264.9](https://github.com/nocodb/nocodb/blob/0.264.9/packages/nocodb/src/db/BaseModelSqlv2.ts#L719-L783)
  ([AGPL v3](https://github.com/nocodb/nocodb/blob/0.264.9/LICENSE)),
  `groupByAndAggregate` separates the grouping column from the aggregate,
  applies conditions before grouping and paginates the grouped query.
  Keep the independent choices. Here a single choice has at most six
  options. Include every option and an unanswered group together, then
  page the source records behind a figure.

## Follow a discrepancy

In the [Passenger Totals example](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx),
open **Totals** on the 1954 board. The twelve visible crossings sum to
462. All fifteen sum to 1,000,000,552. West includes a reported zero
on crossing 1 and a missing count on crossing 13. The last two crossings
would share a heading if labels were used as keys. One has the literal
route “No value” and 91 passengers. One has no route and 999,999,999
passengers.

Open the maximum in the unanswered group. Check the folio on crossing
15. Try a correction to zero. The known count stays at fourteen and
the sum falls to 553. Undo brings the outlier back. Summarize Route by
Status to see which logs still need classification. Returning to the
board preserves the survey. A current-results CSV with Passengers should
have fifteen data rows, one empty count and the same sum. A JSON copy
also preserves the excluded 1955 log.

**Change tools when the question is how many distinct people crossed.**
Two manifests can count the same traveler. A correct sum of boardings
cannot answer that question. It needs a reliable identity and a rule for
matching repeated trips. A survey with a 201st log also needs a different
home if the comparison must cover the whole collection.

## Check repeated numbers before counting

An [OpenRefine duplicates facet](https://openrefine.org/docs/manual/facets)
can isolate records that share a column value. A [museum with parallel registers](https://www.reddit.com/r/MuseumPros/comments/1bk3qah)
illustrates why erasing the extra rows would lose information. Two objects can carry
one number. Conversely, one printing can be cited on many rows.

Try [Unread logs](../../../apps/web/src/stories/content/knowledge/research-table.stories.tsx).
In **Totals**, choose Title and follow [Rows with repeats](../../capabilities/knowledge/research-table.md#find-repeated-text).
Compare the sources behind the same title on records 1, 13 and 14. Check the second
page of the table before concluding a title is unique. Change one title, check
which records still agree and undo. **Current results** compares the filtered set.
Use the unfiltered table for a register-wide check. A group total can miss a number
repeated in another department.

## When the same station reports twice

The [Airtable dedupe extension](https://support.airtable.com/articles/2534579068-dedupe-extension)
can compare multiple fields before merging. For a survey, keep both reports.
In **Station Days**, discard the CSV preview and check the Unpublished view.
Summarize Station and choose Survey day as the **Second field**. Thirteen records give no
repeated pair. Return to Table and clear filters. Of the fourteen records,
numbers 7 and 8 share Pier and 08. The two inlet codes have a bar in different
fields. Joining them with a bar would have produced a false pair.

The [index](../../../apps/web/src/knowledge/table/text-keys.ts) keeps the two text
values separate for both Totals and a revised spreadsheet. Only the spreadsheet
comparison always checks hidden records. A repeated pair there blocks an update.
Totals lets a reader inspect the contributors and decide whether either needs editing.
