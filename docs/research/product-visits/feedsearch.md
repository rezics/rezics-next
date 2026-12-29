# Which letter mentioned the old landing?

[Current contract](../../capabilities/community/feeds.md#search-subscribed-posts)

A month after catching up, a reader remembers a phrase. They marked a ferry
report read and starred it. A later crossing report used the same phrase beyond
the first 160 characters. Searching only the unread queue misses the first
report. Searching only previews misses the second.

## What to borrow from feed readers

[Feedbin’s search syntax](https://feedbin.com/help/search-syntax/) describes
exact title and content searches, narrowing by feed, and independent unread
and starred conditions. These are useful distinctions when someone remembers
the passage better than the title. A bare multiword query there can match
individual words. For a reader copying part of a sentence, use one literal
phrase here. Keep the four scopes visible so a reader can repeat the same
search across read states without learning operators.

In [FreshRSS 1.26.3](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/LICENSE.txt)
(AGPL-3.0), the [search parser](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/app/Models/Search.php#L110-L143)
separates field restrictions. The entry query has [title and text conditions](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/app/Models/EntryDAO.php#L973-L1007)
and [read and favorite conditions](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/app/Models/EntryDAO.php#L1174-L1189).
Apply both decisions before offering results. REZICS keeps the text with its
original discussion and the marks in the reader’s browser. A local index of
old excerpts could still match a withdrawn post. Reopen each contributing
source, even for an exact star, and keep only navigation information for Back.

These comparisons use the published manual and release source. They establish
available operations. They say little about retrieval time or how existing
customers use them. No external account or imported article was needed.

## A misleading empty page

In [Search subscriptions](../../../apps/web/src/stories/library/following/author-updates.stories.tsx),
choose **Feeds → Author updates → Reading queue → All**. Search for `garden`.
Two writers named Mira Okabe used the same title. A third writer, @mira-west,
has an unavailable archive. The unrelated river journal has over fifteen entries.

Waiting to find a match or exhaust every writer hid both November letters
on the first page. The river scan had already reached June of the following
year. Since the [native list](../../../services/kernel/src/content/authors-contract.md#public-author-contribution-context)
advances by creation time, its next unseen item cannot precede either letter.
Use that bound only during the current read. Without a date, or at a tie,
leave the decision to the next page. A blank page with a continuation says
nothing about the rest of the archive.

Compare the two results on a phone. The handle identifies the account. The
excerpt distinguishes beans from a pear tree even when the reader has
forgotten which Mira wrote about the harbour. Open the pear tree letter.
Back must return to the second link, still @mira-north. A title-only list or
a return keyed by title loses one of these decisions.

## When to choose another tool

For a recent shortlist, start in **Starred** and continue five references at
a time. For an unstarred letter, **All** can require a long walk. Even one
writer with 300 posts and a single match at the end needs twenty steps at
fifteen posts per step. A reader who frequently needs arbitrary old passages,
ranked results or shared cross-device marks would benefit from an indexed
reader. Revisit the design if an admitted text index can apply the exact
subscription and disclosure rules. The current search makes no claim about
replies, hidden writing, unavailable sources or external newsletters.
