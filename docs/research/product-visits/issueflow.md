# Can a subscriber catch up with two writers on the same subject?

[Current contract](../../capabilities/community/feeds.md#author-updates)

**Use Author updates for a small reading list of native writers read in sequence.**
Use [Reading queue](issuequeue.md) for independent marks in one browser. Keep a feed
reader for outside publications or shared read status across devices.

Suppose Mira writes five island letters since the last visit. The newest one assumes
the reader knows about the fog. Her fifth most recent letter explains it.
A second writer also named Mira describes the same crossing from the harbour.
The useful comparison is the next letter from each, with a way back to each account’s
earlier piece. Sorting the ten newest posts by date could miss either starting point.

## What the other readers know

These are public product instructions, a release article and versioned source. I did
not use a subscriber account, send a message or measure any service.

- [Ghost’s newsletter setup](https://ghost.org/help/setup-email-newsletters/#using-multiple-newsletters)
  gives one publisher several named newsletters. A member can choose by topic or
  frequency and change subscriptions. The publisher can opt existing members into a
  new letter. Here the reader chooses every account. An existing follow is a route
  to preview a source, never permission to subscribe. Two topics from the same account
  still share one position. A writer cannot promise a topic-only list or delivery.
- [Feedly’s reading preferences](https://docs.feedly.com/docs/personalization-reading-experience)
  put date order and the unread filter on a feed or folder. A reader can show older
  read articles. After 30 days Feedly generally retires unread status, with an
  exception for favorite sources. The weekly subscriber returning after six weeks
  needs the next visible letter even if it is over a month old. Keep the place until
  the reader moves or removes it and keep the author’s archive available.
- [Inoreader’s product account](https://www.inoreader.com/blog/2026/12/inoreader-q4-highlights-new-ways-to-discover-and-manage-content.html)
  describes topic discovery and following groups of feeds. Its separate Read later
  list can filter by reading progress, sync position and optionally archive finished
  articles. Readers can also mark an old item unread again. Here the group comes from
  the reader’s subscriptions. A short excerpt cannot establish completion, and the
  place identifies an opening, with no paragraph position or archive action.
- In [Miniflux 2.2.9](https://github.com/miniflux/v2/blob/2.2.9/LICENSE)
  (Apache-2.0), the [unread page](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/unread_entries.go)
  counts and fetches unread entries with the reader’s ordering and page limit.
  The [feed view](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/feed_entries.go)
  narrows that selection to a feed. This requires stored article state. Counting
  newer rows on one visible REZICS page would give a misleading total.
- [FreshRSS 1.26.3](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/LICENSE.txt)
  (AGPL-3.0) [dispatches read actions](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/app/Controllers/entryController.php)
  by entry, feed, category or broader selection and passes an upper ID bound for
  grouped operations. Keep the scope evident beside each title. Saving a place
  in one row has no authority to advance the other, including when the names match.

## Follow the two letters

1. From [Feeds](../../../apps/web/src/feeds/page.tsx), open **Author updates**. A
   handle preview or a Channel leads to one writer. Subscribe after checking the
   handle. The [account preference](../../../services/kernel/src/access/preferences-contract.md#viewer-preferences)
   stores the account ID and optionally one thread ID. The inbox compares two
   subscriptions at a time in subscription order. The shared subject is the reason
   for choosing the authors, with no automatic classification or subject filter.
2. [Catch up](../../../apps/web/src/feeds/issue-inbox.tsx) starts an unmarked writer at
   the oldest visible opening. With a place, [follow the native list](../../../apps/web/src/feeds/next-issue.ts)
   until that exact opening. In newest-first order the last visible entry immediately
   before it is next. A gap can span empty pages. Continue the search or switch to
   the other author. If a source fails, retry it independently. A missing marker
   leaves the next post undecided until the reader picks a new place or clears it.
3. Open the title in its original discussion. Back returns to the same group and
   checks access again. Choose **Save my place** to advance one writer. Open the
   linked saved title to reread it, or choose the writer to browse older pages,
   move back, clear the marker or unsubscribe. A withdrawn account remains removable.

In the [local Harbour inbox fixture](../../../apps/web/src/stories/library/following/author-updates.stories.tsx)
two empty pages separate *When the fog lifts* from *The bell at low tide*. The harbour
writer has a separate bell story. A match on title, display name or loaded pages would
lose the distinction. These are simulated reads, with no live publication evidence.

## When to choose another reader

Read letters 1 and 3 while saving 2 for a class. If the reader moves the place to 3,
the inbox offers 4. Moving it back to 1 recovers 2 but also brings 3 back into the
sequence. In one browser, mark 1 and 3 read in Reading queue to keep 2. Choose
another reader if the class also needs the gap on a second device or a selection
restricted to letters about this subject.
