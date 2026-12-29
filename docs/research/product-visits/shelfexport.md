# Can I take the right books with me?

[Current contract](../../../apps/web/src/library/shelf/README.md#download-a-shelf-inventory)

Take a spreadsheet inventory when the question is “which editions did I plan to read?”
Keep the original provider file when a destination needs reading history. Neither a completion
status nor a last activity time tells us how many times somebody read a book.

## Follow a selection across pages

On the 637-entry Web shelf, select *Atlas of Water · 1*, jump to page 20 and select
*Kitchen Almanac · 373*. The bar counts both. **Review this page** offers one status edit.
[One book’s status](../../../apps/web/src/library/records.md#export-one-books-reading-status)
would require two separate downloads. The [private archive](../../capabilities/library/export.md)
includes whole sections outside this selection. The [review text picker](../../../apps/web/src/ratings/own-votes/README.md#local-reading-copy)
starts from answers and review openings. A book without a review can still be on the shelf.

Keep **Export CSV** with the selection. Check both rows, remove unwanted columns and
download once. Return to page 20 with the same checks. The reader decides what leaves,
including whether the file reveals private status and activity dates.

## Look at both ends of the move

- **Goodreads.** The [Import/Export page](https://www.goodreads.com/review/import)
  [inspected in the inbound visit](shelftransfer.md) puts export and sample upload near each other.
  Its warning about replacing ratings and reviews makes an approximate handoff consequential.
  [Goodreads help](https://help.goodreads.com/s/article/How-do-I-import-or-export-my-books-1553870934590)
  is the provider’s starting point. No personal export or upload was requested.
- **StoryGraph.** The [product team’s export answer](https://roadmap.thestorygraph.com/requests-ideas/posts/export-csv)
  points from account management to User Export. For the reverse journey its
  [spreadsheet guide](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146300-bulk-import-template)
  describes editing a copy into the Goodreads layout. It needs author, rating, date added,
  an exclusive shelf and read count alongside title. It recommends ISBN-13 for edition selection
  and describes spreadsheet damage to identifiers. The [duplicate guide](https://thestorygraph.freshdesk.com/support/solutions/articles/79000141985-duplicate-books-in-lists)
  matters on repeat. A second inventory download should create no new read. These are documented
  flows, without testing a live account or assuming the exported columns match the template.
- **BookWyrm.** Inspected [revision fe2fa0b](https://github.com/bookwyrm-social/bookwyrm/tree/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4)
  under its restricted [Anti-Capitalist Software License 1.4](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/LICENSE.md).
  Its [CSV writer](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/views/preferences/export.py#L37-L143)
  takes a set of editions across shelves, reading activity and posts. It chooses one readthrough
  and independently finds the latest rating and written review. The
  [two importers](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/importers/bookwyrm_import.py)
  separate the archive job from CSV column mapping. The
  [resolver](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/models/import_job.py#L170-L190)
  treats a supplied ISBN differently from a title guess. Keep edition identity, leave unrelated
  posts alone and make no ISBN claim based on catalogue prose.

## Try to disprove the choice

In the [Web fixtures](../../../apps/web/src/stories/library/shelf/library-entries.stories.tsx),
*Port of Glass* appears three times. Two entries name editions, one without details.
The third names the work. Grouping by title would silently collapse three decisions.
Follow the distinct catalogue targets from preview. An empty description has no identifying
power. Keep all three IDs, type and status. Read the CSV as text, including the title
`000073`, a formula-like title and a multiline title containing quotes and a comma.

In the changed shelf, one description changes under the same entry revision and the second
edition disappears. A download based on revision alone would still misdescribe one book.
Stop the entire file, show which rows need another decision and let the reader omit them
explicitly. A new selection is necessary to take the changed facts.

Reject this path for a one-click transfer into another catalogue. The shelf lacks reliable
provider identifiers, authors and reread counts. A destination-specific file would need a
verified edition mapping, a reviewed status conversion and a real destination trial.
For native recovery use the [archive workflows](../../capabilities/library/portability.md).
