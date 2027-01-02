# Page discussions and follows

[Page operations](../operation.ts) supply the verified actor, current team and Page, transaction and clock.
The [article read](../reading/discussion.sql) selects the effective revision by article ID. Direct links can reach
unlisted releases. Drafts, future releases without a current version, withdrawn articles and trashed Pages have
no public comment range. Closing comments at either level stops new comments while keeping the discussion readable.

## Return to a reply

After REZICS sign-in, reopen the article and use `comments` with the selected comment ID in `startAt`.
Keep it on subsequent cursor requests. [List cursors](cursor.ts) belong to the current viewer, request filters and
generation. A hidden or removed target returns a missing result. Reopen the latest comments without a reply target.
[Writing a reply](comments.ts) holds the article and the exact visible parent on that article through commit.
Only the acting account supplies the author. The comment stores plain text and an optional parent ID.
The preview uses the currently visible parent and today's public account names. Removing a parent preserves
other people's replies and removes its preview from them.

Authors can remove their own comments on a readable article. Owners, admins and editors can remove, hide or
restore comments from [moderation](moderation.sql), including discussions retained during withdrawal.
Only an active release receives a public link. Owners, admins and analysts can read aggregate engagement.
The counts cover saved follows, the subscribed subset and comments that have not been hidden or removed.
Withdrawing a publication leaves the discussion and its counts intact.

## Follow a Page

[Library Follow](../../../library/cost-follows.md#page-follows) owns the saved Page and its subscription.
Use `PUT /v1/follows/{pageId}?pageSubscription=no` to follow a Page or switch an existing subscription
to an ordinary follow. Choose `pageSubscription=yes` for priority and a preview of a recent public article
on each visit. The private `relationship` and `following` reads require the signed-in account's
`follow:read` and `follow:list` scopes respectively, in addition to Page read admission. Readers who want delivery to a feed reader can use the public blog's RSS or
Atom feed. [Native Following delivery](../../feed-publication.md) and
[discussion alerts](../../board-watch-notices.ts) use their own source types and do not send Page updates.

[When access changes](../../../../test/content/page-following.test.ts), the private list retains the reader's
saved ID with `unavailable: true`. It omits the Page name, subscription details, destination and reason.
Use `DELETE /v1/follows/{pageId}?targetType=page` to stop following and clear the subscription.
The [command](../../../library/follows.ts) acknowledges the reader's requested ID even when the reader had
no saved record. Following again requires a fresh Page disclosure.

## Bounded reads and cleanup

- [Comments](comments.sql) seek by time and ID, with a separate visible range so hidden rows cannot bury
  the next result. Each request reads at most 51 candidates for 50 comments, one immediate parent per
  candidate and up to 100 distinct [public identities](../../access-port.ts). The final examined key advances
  even if an unavailable account suppresses a comment.
- [Following](following.ts) prioritizes subscriptions and then the most recently changed follows. It checks
  up to ten distinct Pages per request, shows saved IDs for inaccessible Pages and batches the
  [recent article previews](../reading/latest.sql) for subscriptions. An empty preview can mean the bounded
  window has no current article. The Page archive remains available through its own continuation.
  Following grants no audience permission.
- [Comment analytics](analytics.sql) sums at most 32 rows per Page. Insertions, moderation, removals and
  [account erasure](erase.ts) adjust those rows in the same transaction. Each erasure turn removes at most
  fifty comments, including hidden comments. Page owner cleanup drains comments before article removal.
  The remaining comment counter rows disappear with their Page. Library supplies exact
  [follower and subscriber counts](../../../library/adapters/page-follow-counts.sql) in the same read snapshot
  and handles each reader's own erasure.
