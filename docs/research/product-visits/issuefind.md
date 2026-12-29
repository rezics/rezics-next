# Finding one saved letter by its headline

[Current contract](../../capabilities/community/feeds.md#search-subscribed-posts)

A reader remembers the writer and two words. Start in **Feeds → Author updates →
Reading queue**. Let the reader narrow the writer before looking through stars,
and let them search for both words anywhere in the title. Keep the existing
phrase search for readers who remember a line from the letter.

## Where the earlier search loses a letter

In the routed Web fixture I starred *The keeper’s garden* by @mira-north,
moved to the second page of Unread and searched for `garden keeper`. Switching
to Starred still missed it. Searching for `garden` worked, but another writer
used the same title. The separate account finder opens a writer’s archive.
It cannot select that writer’s local stars.

The [earlier passage search](feedsearch.md) solves a different problem. Turning
every query into loose terms could match a title and a distant paragraph without
finding the line the reader was looking for. A choice inside search lets readers
switch strategies without losing their page.

## What the references do

[Feedbin’s search manual](https://feedbin.com/help/search-syntax/) distinguishes
terms from quoted phrases. It lets a reader group terms under a title field
and combine them with star or unread constraints. It separates the author field
from feed identity. Here, an account that publishes a post is the subscription
identity. Picking a handle from current subscriptions avoids asking readers for
an internal identifier or a query language.

In Miniflux 2.2.9 ([Apache 2.0](https://github.com/miniflux/v2/blob/2.2.9/LICENSE)),
the [Web search handler](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/search.go#L24-L55)
uses the current reader, excludes removed entries, limits the page and asks for
a count. The [query builder](https://github.com/miniflux/v2/blob/2.2.9/internal/storage/entry_query_builder.go#L35-L57)
uses a document vector and PostgreSQL plain text query. The
[entry API](https://github.com/miniflux/v2/blob/2.2.9/internal/api/entry.go#L88-L181)
can narrow a list by feed and status. Status changes address entries by ID.
These are observations from public documentation and source. I did not use a
hosted account or infer which API combinations the Web form exposes.

## Applying the distinction

Consider six saves. The oldest is one of two @river letters with the same date
and subject. Five newer saves belong to other writers. Filtering five displayed
stars yields an empty page. Reading @river’s saved references first finds the
older star in one step. The writer’s newest page still needs an access check and
the saved discussion may need a separate read. A title alone can never authorize
a result or identify which post to mark.

In the [headline fixture](../../../apps/web/src/stories/library/following/author-updates.stories.tsx),
search for `garden keeper`, choose @river and **Title words in any order**.
Compare the old landing with the tide table in the openings. The two links
and controls also distinguish their thread references. Switch to **Starred**,
open the old landing and return. Explicitly mark that post read. **Unread**
still has the tide table. **Back to queue** returns to the interrupted list.

If all 300 saves are from @river, choosing the writer saves no pages.
The last star can still take 60 steps. A server with an admitted searchable
archive and synchronized stars could answer that case more directly. Here,
stars belong to one reader in one browser, and current access comes from each
writer’s native list. Preserve that boundary. Offer the next page even after
a miss, surface gaps and avoid totals. A reader who remembers only a line in
the body should use the ordinary phrase search instead.
