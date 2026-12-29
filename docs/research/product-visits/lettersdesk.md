# A short reading list inside a long author queue

[Current contract](../../capabilities/community/feeds.md#reading-queue)

[Reader instructions](../../products/personal/feeds.md#read-author-updates)

I follow several writers. Tonight I want the ferry report, then the earlier island
letter, and time to check a correction. I need the unread list again when I finish.

[Feedly’s reading controls](https://docs.feedly.com/docs/personalization-reading-experience)
let me narrow a folder, read oldest first, select the next article and open or save
it separately. That separation matters when scanning many headlines. Automatic aging
of read status would lose older letters I still intend to read.

[Miniflux 2.2.9](https://github.com/miniflux/v2/blob/2.2.9/internal/ui/static/js/app.js)
([Apache 2.0](https://github.com/miniflux/v2/blob/2.2.9/LICENSE)) separates list movement
in `goToListItem`, opening in `openSelectedItem`, bookmarks and explicit status changes.
An offset works for stepping through a fixed list. A changing filtered page needs a
stable post identity for return. These are public documentation and source observations.

## Decisions

- Choose several current follows in one visit. Make every new subscription explicit.
  Keep existing subscription order and places even when reading a smaller group.
- Add up to eight posts in pick order across filters and pages. Keep that working
  list in memory. Stars stay useful for references beyond the session. Both begin
  unchecked during page catch-up.
- Open the native discussion. Back returns to the same step or the same queue search.
  Recheck the author and opening before showing even a short preview. Keep missing
  steps removable and let the reader move on.

A writer publishes the same headline twice. I mark the first one read in Unread,
then open its still-visible link. Back now finds the other headline at the old
position. Returning to that title would silently substitute another post. Show
the first opening separately if it is still accessible, outside the filter and its
bulk action. Never infer a read or advance a checkpoint from navigation.
