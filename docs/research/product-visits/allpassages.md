# The morning report and the correction

[Current contract](../../capabilities/community/feeds.md#search-subscribed-posts)

A reader wants to know whether the old landing is still open. In **Feeds →
Author updates → Reading queue**, the first mention says boats can dock there.
A later correction closes it. A longer excerpt around the first hit cannot
solve this when the correction sits in a different paragraph.

## The observed gap

In the routed Web **Bridge reports** example, searching for `bridge` showed
the same interrupted dawn sentence in two different letters. Opening *Looking
for the ferry* revealed a second visible match at noon. The other letter had
no noon report. The [existing context control](queuecontext.md) correctly stops
at a concealed word. A reader needs to move to the next visible match without
joining the two sides of that gap.

## What to borrow from Find

[Firefox Help](https://support.mozilla.org/en-US/kb/search-contents-current-page-text-or-links)
describes a current match, a total, arrows to move in either direction and a
separate option to highlight other occurrences. This works well when the whole
page is present. Browser Find cannot reach an opening that the queue has
received only as a bounded excerpt.

In Mozilla PDF.js [v4.10.38, Apache 2.0](https://github.com/mozilla/pdf.js/blob/v4.10.38/LICENSE),
the [find bar](https://github.com/mozilla/pdf.js/blob/v4.10.38/web/pdf_find_bar.js#L81-L108)
dispatches a direction and [reports progress](https://github.com/mozilla/pdf.js/blob/v4.10.38/web/pdf_find_bar.js#L147-L166).
The [controller](https://github.com/mozilla/pdf.js/blob/v4.10.38/web/pdf_find_controller.js#L936-L1019)
distinguishes moving within one page from advancing to another page.
I read the public help and release source. I did not run the PDF viewer.

[Memo Find](nextmatch.md) is closer to this decision. Its
[match controls](../../../apps/web/src/knowledge/memo-match.tsx)
belong to a specific result. Its count can be partial while it reads a saved
memo in groups. Here each admitted opening is already present during the Web
read. Count its visible matches in one pass and send only the chosen passage.
Stop at each end. The queue has its own pages and the next issue may be a
different writer’s account of the same incident.

## A worked return

In [Landing correction](../../../apps/web/src/stories/library/following/author-updates.stories.tsx),
search for `old landing` from page two of Unread. Advance from the morning
observation through a midday inspection to the correction. A bold word and
plain text join in the midday match. Concealed words and the apparent phrase
on opposite sides of the spoiler contribute nothing. Compare the surrounding
lines, then visit the next queue page. *Crossing 200* mentions the landing
only once. Return to the first page and open the original letter. Back can
restore the selected occurrence after rechecking the opening. It cannot
select a range inside the discussion. **Back to queue** returns to the
interrupted page. Finding the correction leaves both posts unread.

If the author revises the letter, the same ordinal can now mean another
sentence. Show the revision change and start with the first current match.
If access is gone, remove the affected result and offer recovery. Never use
the saved position to reconstruct missing text.

For a common phrase repeated hundreds of times, a viewer with the whole
document could move much faster. Each move here checks current access and
reads the requested opening again. This keeps the excerpt response bounded
and makes a newly withdrawn correction disappear. A more distinctive phrase
can shorten that walk.
