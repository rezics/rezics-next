# Can I resume a Goodreads import after the spreadsheet changes?

[Current contract](../../capabilities/library/import-goodreads.md#save-and-resume)

Use **Save progress** when deciding which printings to add will take several sittings.
Keep both files. The CSV supplies the books, while the smaller selection of prior decisions
helps find particular rows again. A reader who needs automatic background completion or a
record of every reread should keep their original system. A private status is insufficient
evidence for either job.

## What a second visit means

**Goodreads.** On [My Books → Import/Export](https://www.goodreads.com/review/import)
I could see Export Library, the sample file, import controls and instructions to come
back to that page for duplicates and problems. The file tips distinguish an existing
exclusive shelf from ratings and reviews that an import can overwrite. I requested no
export and inspected no personal records. My inference is that the return destination
matters even for a file the reader already owns. A second export may include more books.
A row number is a useful direction within one version and a poor identity across versions.

**StoryGraph.** The [bulk template](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146300-bulk-import-template)
recommends editing a copy and describes how a spreadsheet can truncate an ISBN. Its
[duplicate guide](https://thestorygraph.freshdesk.com/support/solutions/articles/79000141985-duplicate-books-in-lists)
discusses both clearing account data before importing again and removing a specific read
from history. Repeated reads can be intentional. Those are documented remedies, not steps
I performed. A changed ISBN in a revised copy calls for new review here. Erasing existing
Library entries to make a retry convenient would cost the reader independent work.

**BookWyrm.** In [manual review at fe2fa0b](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/views/imports/manually_review.py#L19-L66),
the job owner gets a paged list of guesses in source order. Approval queues import work.
Dismissing a guess clears it. [Troubleshooting](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/views/imports/troubleshoot.py#L20-L53)
can start a retry job for failures. I inspected source under the
[Anti-Capitalist Software License 1.4](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/LICENSE.md).
Keep a navigable list of previous decisions. A server job would extend private custody.
Use an explicit file and require a new confirmation instead.

**Openreads.** The [Goodreads importer introduced in #335](https://github.com/mateusz-bak/openreads/blob/f3b45bca4c5215a3113588333fbbfa536627d14e/lib/core/helpers/backup/csv_goodreads_import.dart)
([GPL v2 license file](https://github.com/mateusz-bak/openreads/blob/f3b45bca4c5215a3113588333fbbfa536627d14e/LICENSE))
reads a chosen document, gathers nonstandard exclusive shelves and asks which means
unfinished unless it recognizes a lone default. It then passes parsed books to the
library importer. This is source evidence for that revision. A single interpretation
can save effort across hundreds of books. It cannot establish that a particular Edition
still offers a particular state. Keep shelf text visible and use today's released choices.

## Follow two printings

In the [synthetic Web example](../../../apps/web/src/stories/library/imports/goodreads-transfer.ts),
choose the second printing on row 1 and a different author's book with the same title on
row 9. Skip the unknown row 3. Save, close and open the revised CSV with the progress file.
The earlier row 1 is now row 160 and the candidate order has reversed. The other author
is now on row 4. Follow each saved row, compare the exact current Edition, use the draft,
review and confirm the pair. Reopen each from the receipt or preview the CSV again to
check current Library status. A newly present Entry on row 9 blocks reuse of a proposal
to add it. Reapply the exclusion on row 3 only if it still makes sense.

A counterexample changes the recommendation. Suppose two translations have the same
title, author and shelf, with neither ISBN supplied. A previously ignored note is the
only clue. If both rows occur together, neither can inherit the prior choice. If the
reader substitutes one for the other between exports, the five retained cells cannot
reveal the substitution. Verify the printing independently and correct the CSV before
using a suggestion. When that evidence is unavailable, leave the row unresolved.

A local index can locate row 160 without previewing the preceding nineteen pages. It
cannot know which printings are still offered. Each jump costs another bounded preview
of the CSV. For a complete migration the [full pass cost](../../capabilities/library/import-goodreads.md#cost-and-acceptance)
still applies. These comparisons cover public instructions, source and the synthetic
caller, with no third-party imports or account changes.
