# Can I move a Goodreads shelf without losing the edition?

[Current contract](../../capabilities/library/import-goodreads.md)

Use Library transfers for **selected private reading statuses on known editions**. Keep the
original CSV. A reader moving a decade of dated rereads, reviews and tags needs a history
importer. A successful batch here adds an Entry for each selected edition and says nothing
about how many times the reader finished it.

## Compare the same move

- **Goodreads, directly viewed.** [My Books → Import/Export](https://www.goodreads.com/review/import)
  offers a library export, sample file and upload on the same page. It tells readers to return
  there for problems and duplicates, and warns that incoming ratings and reviews can replace
  existing ones. I inspected those controls and instructions without requesting an export,
  submitting a file or examining a stored library. In REZICS the reader brings their own CSV to
  `/library/import-goodreads`. Keep problems reachable from review and leave existing statuses alone.
- **StoryGraph, official guidance.** Its [template](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146300-bulk-import-template)
  separates the exclusive shelf from tags, handles custom shelves and recommends ISBN-13 for
  a particular edition. Its [edition switch](https://thestorygraph.freshdesk.com/support/solutions/articles/79000141927)
  lets someone repair an imported format later. The [duplicate guide](https://thestorygraph.freshdesk.com/support/solutions/articles/79000141985-duplicate-books-in-lists)
  distinguishes importing twice from rereading and discusses clearing previous data before
  reimport. [Read history](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146277-finished-book-showing-up-twice-in-read-list)
  can remove one extra read while keeping a journal. Preserve that distinction here by choosing
  the printing before writing and keeping an existing Entry on repeat. Never infer sessions
  or erase the destination to restart.
- **BookWyrm, inspected source at [fe2fa0b](https://github.com/bookwyrm-social/bookwyrm/tree/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4)**
  ([Anti-Capitalist Software License 1.4](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/LICENSE.md),
  restricted). The [Goodreads importer](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/importers/goodreads_import.py)
  keeps the provider key. [ImportItem.resolve](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/models/import_job.py#L170-L190)
  stops an ISBN miss from turning into a title guess. Its [manual review](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/views/imports/manually_review.py)
  pages through guesses in source order, while [troubleshooting](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/views/imports/troubleshoot.py)
  starts a retry job for failed items. Keep the visible distinction between an identifier and
  a guess. REZICS still offers verified title candidates after an inconclusive identifier,
  so show both source cells and flag title-only suggestions even when just one edition remains.
  A retained server job would change private upload custody. The REZICS retry repeats only the
  original uncertain command during this visit.

## Try to disprove the recommendation

In the [synthetic Web visit](../../../apps/web/src/stories/library/imports/goodreads-transfer.ts),
choose the **second** of two identical labels on row 1. Keep the current status on row 2.
Row 3 has no match. On row 9 the title repeats with a different author and two incompatible
identifiers. Compare the title suggestion with the edition in a separate tab. Row 10 offers
the same printing as row 1. Two different source keys still cannot put the same edition
in one batch twice.

On a phone go to page 21. Row 161 repeats the title and author of row 10 with a different
shelf. Row 162 has a different title but repeats row 1's ISBN. Follow each to its first source
row. Confirm only the reviewed rows across pages and reopen the second printing from the
receipt or the decisions list. A lost reply must leave the same request available. Reopening
the CSV after departure starts over against the current Library.

Now make rows 10 and 161 two real translations with no identifiers. The duplicate rule collapses
the second even if both deserve an Entry. Stop here, verify the independent editions and correct
a copy of the CSV with reliable identifiers before repeating. If the records instead document
two reads of one printing, keep the original history. Neither a title match nor a second
status change can recover those dates.

The first page boundary previously discarded a review. Carrying a bounded batch across it
costs no background imports. The [preview and review limits](../../capabilities/library/import-goodreads.md)
still make a complete scan of 5,000 rows a deliberate 625-page operation. This is a poor fit
for an unattended whole-library migration.
