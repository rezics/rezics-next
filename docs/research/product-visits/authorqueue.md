# Can I clear a winter backlog and still find the ferry report?

[Current contract](../../capabilities/community/feeds.md#reading-queue)

**Use the Reading queue for a shortlist of native posts in one browser.** A reader
wants to finish a fortnight of dispatches, leave two unanswered and keep a report
for class even after reading it. One saved place per writer cannot identify both exceptions.
Leaving references unread makes the unfinished work indistinguishable from the
reading list. After another 200 reports, filtering the newest five by a star would
lose the reference too.

## What the other readers offer

These observations come from public help and release source. They cover the named
controls and request boundaries. I did not sign in to the products or measure their
services.

- The [Miniflux 2.2.9 Starred page](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/bookmark_entries.go)
  filters a user's entries by star, omits removed entries and adds an ID tie-breaker
  before pagination. Its [browser commands](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/static/js/app.js)
  handle bookmarking separately from marking a page read. The latter sends a list of
  entry IDs. [Apache-2.0](https://github.com/miniflux/v2/blob/2.2.9/LICENSE).
  Keep separate retrieval and explicit targets. REZICS cannot infer a global count
  from one walk over changing author lists.
- The [FreshRSS 1.26.3 entry controller](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/app/Controllers/entryController.php)
  passes a maximum ID to grouped read actions and can scope them by feed, category
  and search state. Favorites have their own action.
  [AGPL-3.0](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/LICENSE.txt).
  A server can apply a selection to its own stored entries. A date cutoff here
  could sweep in a writer whose list failed. Restrict the write to reviewed IDs.
- [Feedly Read Later](https://docs.feedly.com/docs/read-later) describes a personal
  list ordered by when an article was saved. It offers a bookmark on desktop and
  several phone gestures. Use save order so today's choice of an old report is easy
  to find. Keep the star visible on touch screens. A reader can use it without
  discovering a swipe or opening the discussion.
- [Substack's app guide](https://support.substack.com/hc/en-us/articles/19291693034004-Getting-started-on-the-Substack-app)
  puts Latest and Saved in Read. Latest has a swipe to archive. Saved also carries
  notes from Home. Keep the return in the reader, alongside Unread and Read. Only
  openings from the reader's subscribed accounts belong here. No archive operation,
  external feeds, replies or delivery follow from starring an issue.

## A visit that separates the decisions

In the [Winter backlog Web fixture](../../../apps/web/src/stories/library/following/author-updates.stories.tsx),
open **Feeds → Author updates → Reading queue**. Star *Looking for the ferry*.
Choose **Select page**, clear the island version of *The bell at low tide* and
leave the harbour version checked. Confirm 13. The ferry and island letters remain unread.
The two writers called Mira retain their different saved places.

On the next page, star *Crossing 3*. Open **Starred**, mark that post read, then
reload. The more recently saved crossing still precedes the ferry. Open the ferry
and go Back. Its author now has over 200 later posts. One current author page
and one [exact opening](../../../apps/web/src/feeds/social.ts) suffice to find
the ferry again. If the author list is withdrawn, even a working direct link
cannot put the title back in this view. Other available references remain usable.

## When to keep another reader

Suppose every one of 300 issues needs to be marked read except the last five.
With one writer and full native pages, reviewing 15 at a time takes 20 selections
and 20 confirmations, plus navigation and exceptions. Doing it on a laptop leaves
a phone untouched. For daily triage across devices or a single operation on a
whole feed, keep a server-backed reader. Use local marks when deciding
which posts to spare matters more than clearing a counter.
