# Can I skip one letter and still find it after reading another writer?

[Current contract](../../capabilities/community/feeds.md#reading-queue)

**Use Reading queue for native authors in one browser.** For example, keep the first
ferry report for class, read two accounts of the same bell, then put just the island
letter back in the queue. [Catch up](issueflow.md) can identify the next letter in a
series. It cannot express that selection, even when every author has a saved place.

## What Miniflux keeps

I consulted the [public API reference](https://miniflux.app/docs/api.html) and read these files
from [Miniflux 2.2.9](https://github.com/miniflux/v2/tree/2.2.9)
([Apache-2.0](https://github.com/miniflux/v2/blob/2.2.9/LICENSE)). These observations
come from source, without signing into an instance or measuring its performance.

- The [Unread page](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/unread_entries.go)
  counts the user's globally visible unread entries. It resets an offset beyond that
  count, applies the same visibility and status to retrieval and adds an ID tie-breaker
  to the reader's order. The [feed page](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/feed_entries.go)
  can narrow by feed ID. A first page from one feed cannot supply the global count.
- In the [browser commands](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/static/js/app.js),
  `toggleEntryStatus` sends the opposite state for one entry ID and changes the
  command when it gets the response. `markPageAsRead` collects visible IDs and
  reloads the unread view or advances. These scopes make a practical difference
  when two letters share a title and the reader intends to keep one.
- [Storage](https://github.com/miniflux/v2/blob/2.2.9/internal/storage/entry.go)
  constrains the status update to the user and supplied entry IDs and updates
  the change time. Starring is a separate write. The [History page](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/history_entries.go)
  selects read entries, sorting by change time then publication time, newest first.
  A reader who remembers reading something yesterday can use that sequence.

## Which steps transfer?

Enter **Feeds → Author updates → Reading queue**. The account supplies subscriptions,
including writers beyond the two shown in Catch up. Each [author list](../../../apps/web/src/feeds/social.ts)
supplies currently visible openings. A reader's [local marks](../../../apps/web/src/feeds/issue-marks.ts)
answer a smaller question for those openings. For each writer, which still match
**Unread**? Take the earliest next match across the writers. Keep the native order
within a writer and prefer the earlier subscription for equal times across writers.

Use **Mark read** explicitly after returning from the discussion. Opening the wrong
letter costs one Back action. A screenful is particularly ambiguous on a phone
where only the start of the next letter may fit. [Review the checked titles](authorqueue.md)
before applying a change to several rows. Keep the changed row in place for
immediate correction. On a later visit **Read** runs the
same [ordered selection](../../../apps/web/src/feeds/issue-queue.ts) for marked posts,
so the same names and dates help locate them. This costs a fresh walk over visible
issues. It also avoids keeping a separate history of reading times or private titles.

In the [local Reading queue example](../../../apps/web/src/stories/library/following/author-updates.stories.tsx),
the fourth account supplies *Looking for the ferry* before either Mira's next letter.
Leave it unread. Mark the island and harbour versions of *The bell at low tide* read.
Reload, reopen the queue and choose **Read**. Mark the island letter unread.
The ferry and island stories now belong in Unread. The harbour letter
remains in Read. The island writer's saved place is still *When the fog lifts*.
This is a simulated Web example, independent of the Miniflux observations.

## When that choice fails

Read the harbour report on a laptop, then use a phone to check which accounts still
need a reply. The phone can know the saved place and still show that report as
unread. Keep a server-backed reader for that job, for searching by reading time,
or for outside feeds. A device mark cannot authorize an old report after access
changes. If the harbour list is withdrawn, show the remaining writers with a
partial result and let the reader retry from the start. An empty partial list is
insufficient evidence that the class has nothing left to read.
