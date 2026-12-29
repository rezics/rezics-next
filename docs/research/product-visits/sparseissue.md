# One place name in a year of letters

[Current contract](../../capabilities/community/feeds.md#search-subscribed-posts)

A reader is partway through **Feeds → Author updates → Reading queue**.
They remember a writer and the spelling `Moerbank` from a ferry timetable.
How long should the reader have to keep pressing Next when each page
looks the same?

## A real gap between matches

I started on page two of Unread in the routed **Winter backlog** example.
A search for `Upstream trip 170.` by **@river** returned a message about an
empty page. The next ten pages said the same thing. The eleventh press
found the letter on page twelve. Its highlight was correct. **Back to queue**
still returned to the interrupted reading on page two. The cost for the
reader was repeatedly deciding to continue without any new evidence.
Repeating that phone visit with the bounded action took four presses after
submitting the search. Both walks checked the same twelve queue pages.

## What other searches can assume

[Thunderbird Quick Filter](https://support.mozilla.org/en-US/kb/quick-filter-toolbar)
lets a reader combine Unread or Starred with particular message fields.
Pinning keeps filters when switching folders. That distinction matters when
a reader narrows a backlog. Here the selected writer, exact phrase or
title words and reading filter should stay visible while pages advance.
Changing the writer starts a new search.

Mozilla’s PDF.js [4.10.38, Apache 2.0](https://github.com/mozilla/pdf.js/blob/v4.10.38/LICENSE)
[Find controller](https://github.com/mozilla/pdf.js/blob/v4.10.38/web/pdf_find_controller.js#L936-L1019)
keeps an offset, waits for a pending page and can cross a page boundary
for the next match. The document has a known page count. Its controller
can arrange match calculation across all pages as text becomes available.
A queue of private discussions can lose an author between two reads. We
can borrow the stop at a match and the resume position. Starting work on
every remaining page would require unbounded requests under changing access.

[Amazon’s scan guide](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Scan.html)
gives a useful counterexample to inferring completion from the size of a
result. Its limit applies before filtering. Continuation depends on the key
returned with the page. The queue has a similar distinction between posts
examined and rows shown. Here the cursor belongs to the writer’s native
list or the device’s star order. I read public documentation and source,
without operating another reader’s mailbox or a hosted database.

## The decision at an empty page

Offer **Continue to first result** for one available writer. Show the
current queue page and what the next press can cost. Use at most three
ordinary queue steps, stopping on the first page with a match. Keep page
numbers for smaller moves. The limit cuts repeated decisions by up to
two thirds while keeping every intermediate page reachable.

A [single writer](issuefind.md) may need nine list requests to check
45 openings. [Starred](authorqueue.md) uses a different order and each
saved reference may require its own check. Limit the same three steps to 15
references. If a whole 16-writer search were allowed to take three steps,
it could require 144 list requests. I would keep single-page movement for
that search. An authorized search index with a stable scope and continuation
could change that decision.

## Follow the timetable

In [River gazette](../../../apps/web/src/stories/library/following/author-updates.stories.tsx),
choose **@river** in **Search options** and submit `Moerbank` from page two
of Unread. Three older letters precede 300 crossings. The spelling occurs
in the 277th opening. Starting from search page one, six presses reach
pages 4, 7, 10, 13, 16 and 19. Review the current spelling in context.
Open the discussion and go Back. Visit page 18 and continue once more.
The queue stops on 19 even though a further page exists. **Back to
queue** returns to the interrupted reading. Searching never marks it read.

I also starred fifteen letters in order and searched for the first one saved.
The first five stars yielded no hit. When I withheld the writer’s list on
the next step, five more references remained. A next cursor could still
exist even though no comparison was possible. Keep the retry and omit the
empty claim. Once access returns, review that group before moving on.

If the reader stops during page three, retry that page before advancing.
If the account disappears, recheck the same account when requested. An
expired cursor requires a fresh start with the submitted filters. A page
number describes this walk. It cannot establish the number of matches
or promise that yesterday’s page still contains the same letters.
