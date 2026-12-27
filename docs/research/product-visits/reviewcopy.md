# Which score belongs in a copy of my review?

[Current contract](../../products/community/reviews.md#take-a-copy)

**Choose answers and reviews separately for a reading copy.** A reader gave the
paperback three points for the translation of the captain’s letters, quoted the
score in a review, then changed the answer to one. A single row with today’s
score next to last month’s text makes the writer appear to contradict the
review. The paperback and serial also share a title. Neither title nor current
score is a safe way to join them.

## What a transfer takes along

- [Letterboxd’s account export](https://support.letterboxd.com/hc/en-us/articles/15179196880911-Can-I-get-a-copy-of-my-account-data)
  bundles CSVs in a ZIP from desktop settings. It can include deleted material.
  Its [rating guide](https://support.letterboxd.com/hc/en-us/articles/15178802067855-When-I-rate-a-film-do-all-my-ratings-for-it-change)
  distinguishes a film’s current rating from earlier reviews. Keep that distinction
  here. An account archive would make the reader remove unrelated activity before
  handing a few reviews to an editor.
- [BookWyrm’s data settings](https://docs.joinbookwyrm.com/settings-data.html)
  separate a book CSV from account migration. In the
  [inspected export view](https://github.com/bookwyrm-social/bookwyrm/blob/99ffe50c970826ea2398139cfecfe9658477e847/bookwyrm/views/preferences/export.py#L37-L141)
  ([Anti-Capitalist Software License 1.4](https://github.com/bookwyrm-social/bookwyrm/blob/99ffe50c970826ea2398139cfecfe9658477e847/LICENSE.md)),
  the edition set includes shelves, reading activity, reviews, comments and quotations.
  Rating and written review have separate lookups. They can come from different
  records. A warning travels in its own field. Keep the edition and distinguish
  the two observations. A plain text file has no spoiler control, so omit marked
  passages before matching or previewing them.
- The public [Goodreads Import/Export page](https://www.goodreads.com/review/import)
  offers a library export and warns that an import containing ratings or reviews
  can replace existing ones. Use a text document for revision outside REZICS.
  An import template would imply a mapping between questions, audiences and
  editions that another service might lose.

These are help pages, a public form and pinned source. No signed-in export or
cross-service round trip was performed. The selection and disclosure recommendations
are design judgments.

## Try the same title twice

[My ratings](../../../apps/web/src/ratings/own-votes/page.tsx) already knows the
owner, current audience and exact question. Browsing reviews that cite a score
misses a review written without one. A public profile misses private answers.
The [author read](../../../apps/web/src/ratings/own-votes/review-copy-read.ts)
can admit the signed-in writer’s own openings without exposing other readers’
replies. Each choice stays local to the dialog. Closing returns to the rating
editor and discards those choices. A draft score stays in the editor.

In the [worked example](../../../apps/web/src/stories/library/reading-activity/own-votes.stories.tsx),
select the revised French pocket edition. The serial shares its title and the
question about the captain’s letters. Find the paperback’s second question
by searching *on the pier* and continuing to the next matches. The club’s question
and the publication place are independent.
**Reviews of this item** seeks the exact original target. If a review was posted
on the work, the edition lookup can legitimately be empty. **Your reviews** also
finds work reviews and writing without ratings. Never infer which printing the
writer meant.

Preview a public opening, remove a protected one and keep a private zero only
if the file is for your own use. The preview shows each selected entry
in file order. A standard quoted rating has a known display scale.
Custom quotations retain recorded units and vote revision because today’s
question cannot establish its historical scale. A fresh author edit changes the
opening revision even if the title stays the same. A removed opening disappears.
Either event stops the transfer and leaves unaffected choices for another preview.
Editing the downloaded text leaves the original intact.

## When the file never arrives

The [download helper](../../../apps/web/src/shell/local-download.ts) can request
a file without knowing whether the device saved it. In the Web fixture, cancelling
that request left two reviews separated by **Remove** controls. Retrying the same
delivery gave the writer no way to take just the text in one step.

Follow the [reading report](../../../apps/web/src/library/passage-notebook/report-view.tsx).
Offer **Select all text** from the preview even before a download attempt. Let the
writer decide whether to put private answers on the clipboard. Recheck every
entry first. If the paperback score just changed from two to one, remove
the old selection and let the writer review the new score before taking a copy.

## Where the recommendation changes

If a reader needs 800 reviews with original formatting, attachments, deleted writing
or every past rating, choose a dedicated account archive with its own access and
retention decisions. This visit collects up to twelve items. Its
[bounded reads](../../../apps/web/src/ratings/own-votes/README.md#local-reading-copy)
can reach later windows but cannot promise an indexed full-text search or a
single instant across all records.
