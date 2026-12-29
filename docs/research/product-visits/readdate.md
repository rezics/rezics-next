# Where did my Goodreads reading date go?

[Current contract](../../capabilities/library/import-goodreads.md#reading-date)

A reader finds the correct paperback in Library and still sees a gap in February’s
reading history. A shelf status describes a book. A finish date describes one reading
of that book. Keep the original export. Use the date shortcut for a single identifiable
completion. For rereads, compare the individual recordings in History.

## What the other tools establish

On the public [Goodreads Import/Export page](https://www.goodreads.com/review/import)
I could find the sample file, export action and tips for repeat imports. I performed no
account action. The [Reading Challenge guide](https://help.goodreads.com/s/announcements/a031H00000RJ9qrQAD/why-are-books-missing-from-my-reading-challenge)
explains how missing dates affect yearly counts and how to edit a book’s reading dates.
It gives a reader a reason to check the year separately from the shelf. It does not
guarantee that every reading in the account will have an identifiable CSV row.

[Openreads at f3b45bc](https://github.com/mateusz-bak/openreads/blob/f3b45bca4c5215a3113588333fbbfa536627d14e/lib/core/helpers/backup/csv_goodreads_import.dart#L349-L369)
splits Date Read into year, month and day and constructs a finish value. Its
[book mapping](https://github.com/mateusz-bak/openreads/blob/f3b45bca4c5215a3113588333fbbfa536627d14e/lib/core/helpers/backup/csv_goodreads_import.dart#L186-L201)
handles shelf status separately. I inspected code under [GPL v2](https://github.com/mateusz-bak/openreads/blob/f3b45bca4c5215a3113588333fbbfa536627d14e/LICENSE).
Keep the year-first calendar interpretation. Validate the components with the private
journal’s rules before display. Midnight in a browser timezone adds precision the export lacks.

[BookWyrm at fe2fa0b](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/models/import_job.py#L301-L336)
can take Date Added as a start for some Goodreads rows. During import it
[checks for an existing reading](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/models/import_job.py#L435-L447)
using reader, book and dates. This is source inspection under the
[Anti-Capitalist Software License 1.4](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/LICENSE.md).
A purchase in June can sit unread until December. Here the start stays untouched.
A date comparison can prevent an unnecessary correction, but two readings on the same
day still have distinct session IDs.

[StoryGraph’s duplicate guide](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146277-finished-book-showing-up-twice-in-read-list)
directs a reader to inspect individual reads. Removing the book risks losing both
records and their journals. The safer local response to two plausible completions is
to keep both, preserve the shelf decision and decline the shortcut.

## A visit through Library

In the mounted Web fixture I followed Library → Import Goodreads CSV. The previous
Results page showed the chosen printing, Read and a way to check its Library status.
It gave me no way to compare a date. The new fixture uses the same caller with synthetic
account, catalogue, file and journal responses. This was a browser visit, with no live
provider account or production write.

1. Keep the second row’s existing status. Its April 2023 value lacks a day. It gives
   me an explanation and leaves the status alone.
2. For *The Atlas of Quiet Harbours*, choose the second of two paperbacks with the
   same title. Review and apply Read. The receipt offers a separate date review.
   I can inspect the printing and session IDs and back out with Escape.
3. The reported start is February 21. The recording finished on March 1 UTC. The
   CSV says February 29, 2024. I can explicitly save that day without changing either
   the start or the recorded instant. I would decline if the session were the wrong one.
4. In the interrupted fixture the first response is uncertain. Retrying checks current
   values and repeats the same request if needed. The next response acknowledges the
   write but the subsequent read fails. One further check shows February 29 on that
   exact session. Back returns focus to the receipt on a phone. I closed the preview,
   uploaded the file again and chose Keep. The day was already there and no save was offered.

## Where this advice stops

Choose the first paperback instead. Two completed sessions now fit. Even if one
lacks a day, either might be the reader’s intended correction. An export of a reread
might include only the last date. Choosing the newest session or the blank field would
confuse a plausible guess with identity. Use History to inspect each session instead.
A reader reconstructing hundreds of rereads needs richer source records and individual
review. This approach is useful for occasional missing days. Each check resends the
file and reads one bounded session page, so it is a poor fit for bulk backfill.

The existing journal revision protects the selected entry. Another reading can still
arrive between discovery and saving. A later ambiguous read prevents a success claim
and the correction never switches to the new session. A future unattended transfer
would need a durable source occurrence and an atomic check of its association.
