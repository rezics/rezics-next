# Reading source feeds

[Feeds](../../../../docs/capabilities/community/feeds.md) owns feed selection and placement. This guide describes the Web reader for a source feed.

The [reader](./read.ts) combines bounded current source pages. Channels advances actor
and organization cursors independently. Other feeds use the narrowest common Follow target type and a
separate Collection member cursor when selected. One activity read considers up to eight follows, or four
when resolving works, and the same limit of selected members. Two sources resolve concurrently. An expanded
sidebar or Sources view reads up to twelve candidates per population without loading activity.
One native batch can advance over two additional empty pages. If there are still no visible
entries or sources, follow up to ten more batches while visible and online. The reader can stop or
resume. Saved Search, Topic, Zone and Author updates can cross 32 such cursors per request.
Replace each gap at its original page rank so Previous returns directly to the last useful page. Pull down at the top to reread the
current selection. With a keyboard, reselect the active stream or use the focus-only refresh action.
On a transport error while moving, keep the displayed selection and offer retry. A withdrawn
population during continuation retires earlier private results. An initial read can still show
an independently admitted population with a partial result notice. Expired cursors offer a fresh start.

Share [Home controls](../features/feed/home.md#feed-browsing) across saved readers. Activity starts
with Newest, or Best when ranking rules apply. Newest, Oldest and Title apply within each page or batch.
Later sources can contribute newer releases. Preserve the chapter coverage notice and the item anchor
without inserting a repeated heading between responses. Advance on downward travel near the
end, keep an explicit keyboard action and stop automatic movement after a populated batch
meets a gap, failure, partial read or repeated result. Keep up to four batches. [Reading continuity](../features/feed/home.md#new-items-and-return) owns the trail and its storage budget. A release found
through multiple sources keeps its first position and distinct paths while those batches are
present. Retiring the original batch cannot move an overlapping copy down the timeline.

The timeline combines recent observations and does not provide a complete event archive.
Authored and discussion reads request five rows per selected list.
Released work evidence uses the current public catalogue, bounded inverse links, exact day precision
and [Hosted chapter selection](../../../../services/kernel/src/content/hosted-catalogue-subject.md). An edit
timestamp cannot stand in for a release date. Distinguish Following from selected Collection membership.
Show author, developer and publisher roles only for a confirmed credit or the author's own Hosted publication.
An empty source page with more candidates advances within the same budget. A quiet set of sources leads to Sources.
A partial or failed read keeps its own recovery. Current account attribution determines authorship. A mention alone cannot put a post in Channels.

## Syncing Author updates marks

[Reading queue](../../../../docs/capabilities/community/feeds.md#reading-queue) mounts the account control in the
queue and **Up next**. The [Miniflux source review](../../../../docs/research/product-visits/issuequeue.md#what-miniflux-keeps)
informed the separate user and entry scopes and independent star writes. The
[FreshRSS review](../../../../docs/research/product-visits/changedissue.md#what-happens-to-a-correction-elsewhere)
informed the choice to retain an explicit revision baseline through sync. REZICS
can compare the reader’s mark without retaining an article or fetching one for sync.

The [mark store](issue-marks.ts) uses a compound key of kind, reader fingerprint
and issue fingerprint. The owner range doubles as the sync journal. A local
change commits there before notifying account sync. The shared control owns
this account’s per-device setting, application data access, retries,
tombstones and conflict review. A record carries only the issue fingerprint and
a reviewed revision fingerprint or `true` when a reader marks an opening
without a comparable version. A removal makes the issue unread.

In the [queue](queue-rows.tsx), open a title to read the post or use **Mark read** to record the
observed version. Check the compact age for its publication time. For matching titles from the
same author, show the dates and distinguish same-day posts by short reference. A changed post
shows its current excerpt when available. **Mark this version read** acknowledges the correction.
**Select page** starts with starred posts and **Up next** picks unchecked.

For each [admitted opening](social.ts), recompute the key from the signed-in
reader, writer and thread. Read up to five keys in one read-only transaction
within the reader’s range. Opening a page never changes a mark or infers a
reviewed version from a later post.

Read at most 4,097 owner entries in one snapshot. Beyond 4,096, report capacity
and keep local editing available. A truncated list would falsely imply removals.
Incoming changes compare the saved value in the same transaction as the write.
A completed batch reopens the current page under current access. During page
review, wait for submit or cancel. A changed selection fails its whole write
and offers reload. Search drafts, the page trail and picks remain in the visit.

## Syncing saved letters

Use the separate **Starred** control or the control in a subscribed author’s
archive. Both sync areas start automatically for this reader in Reading queue.
Pause or resume them independently. The
[Feedly and Miniflux comparison](../../../../docs/research/product-visits/authorqueue.md#what-the-other-readers-offer)
informed save-time order, separate commands and a stable second sort key.
A device sequence cannot establish save order on another device.

The [star journal](issue-stars.ts) uses the same bounded snapshot pattern in
its own reader range. Each record contains a writer account ID, a thread ID
and the originating device’s save time. Validate the reader, writer and
thread fingerprint on import. The timestamp orders the list and depends on
the device clock. Two saves of the same opening retain the later time.
A removal competing with a new save needs review.

Save or remove the journal row and the writer’s reverse lookup atomically.
The reverse key includes the save time and issue fingerprint so simultaneous
saves cannot overwrite one another or skip a page. Looking up membership
is read-only.

[Starred](issue-queue.ts) rechecks the directory, writer list and exact opening,
then checks membership again before displaying the post. A failed read never
deletes a star. Neither the sync record nor its ordering supplies access.
See [Starred posts](../../../../docs/capabilities/community/feeds.md#starred-posts) for paging limits.

## Reading Book updates

Follow a book to see its direct editions, or a series to see its direct volumes. A single edition
stays on that edition. A book selected through a Collection follows the same rule. A release identifies
the work, series or edition it opens, even when their titles match. Show an edition's format only
when its own public record or matching release card supplies a single unqualified, labelled format.
Never infer it from a title or a source. The chapter link
names the volume or publication when it differs from the source and shows the body language when
known. It opens the exact publication, occurrence, language and body revision with its digest.
The timestamp is the occurrence's first release. The reader checks access again on open.

**Find a chapter to read.** In Activity, select the number of
[unmarked chapters](../../../../docs/research/product-visits/feedchapters.md)
to focus the first one in the displayed order. Press Enter to open it.
**Other version read** still needs a decision for the current text.
**Watched replies** opens unread discussion watches in the Inbox.

With progress access, the [status row](chapter-status.tsx) checks only currently
visible chapter links. Each carries the exact Subject, language and text identity
needed by the [reader's mark store](../library/continue/chapter-queue.md#which-history-survives).
The displayed window uses one read-only transaction with two key lookups per
chapter. The reader still verifies a save before changing a mark. A reader who
enabled [chapter mark sync](../library/continue/chapter-queue.md#use-another-device)
can receive changes from another device. Recheck the visible links after a sync
change or on returning to the tab. The feed never uploads the links or marks
an item by opening it. A failed lookup leaves the links usable without a count.

With Updates selected, each activity read takes one page of up to two current direct relationships
per book. Check the source itself once and each child on its own page. For each target, ask for up to
two public catalogues and the latest eligible chapter that Content found in each. Use **Load more** or
the next numbered page to continue, including after a page with no eligible chapters. Finish the
remaining catalogues for those targets before moving to the next relationships. Other Follow or
Collection populations can advance independently. Sources and sidebar shortcuts do no chapter reads.

Keep the original source page and relationship position with unfinished catalogue cursors in the
private reading position. Reread both selections before using those cursors. An expired or repeated
cursor, a missing source or a lost association with a pending publication requires a fresh start.
A temporary failure while advancing leaves the last batch in place for retry. Refresh and return
reread current evidence. A publication without a disclosed chapter supplies no substitute text.
The [Book updates story](../stories/library/following/book-updates.stories.tsx)
follows four volumes, including a later publication of the third volume.

## Scoped topic feeds

[Reopen the original selection](topic-read.ts) under the current Zone, route, list, tab and
filters. Check the admitted plan and page before displaying works. A suggestion checks the
host revision. A saved feed follows the current revision. If the saved route is now an alias,
the Zone must still admit it. Use the returned primary route for new links. A missing list,
failed refinement or loss of access never triggers a Global lookup.

A saved [Zone topic](topic-selection.ts) can combine exact terms with the list's character
ranges or contain ranges alone. The title can change independently. The source link and
pinned shelf keep the full predicate. Reopening starts from the saved list and checks that
the current plan applied both kinds of conditions before using its rows.

The source receives the requested conditions. Keep the title, private feed ID and remaining
interests in owner settings. A full list uses the ordinary Search or Zone URL containing
the chosen filters. An editable saved feed remains manageable during a read failure.

## Following a game

Game updates walks the linked versions and add-ons independently. With both streams enabled,
read up to three versions and two add-ons per game per batch. Otherwise read five versions.
Advance even when all five are future, undated or outside the selected event type. Resume only
after confirming the same game in the same Follow or Collection page. Hold that page until
its active game and book cursors finish. Each resumed game requires at most one Subject read,
two link reads and five detail reads. Keep only the hashed source key and two native cursors,
never link metadata. Use the exact release identity for overlap and its publication day for order.
The release link on a game activity leads to the underlying release directory. Studio credit
feeds remain previews.

## Game announcements and player discussions

For each Subject discussion show the actual place and the admitted opening author. A publication
earns **Official** only for the followed Subject whose designated Realm currently approves that
direct link on this exact opening revision. The field name identifies the approval, for instance
“Patch notes”. Editing the opening, withdrawing the designation or losing access to classification
evidence removes the badge on the next read. A player discussion in the same Realm gets no badge
from the Realm alone. The subscription link opens that exact approval filter in the Realm.
Use Saved views to subscribe separately. The subscription follows the chosen Realm option even
if the Realm later loses its designation.

One social page can check at most five distinct Realm designations for a Subject and at most five
exact classification records, sharing each designation across that Subject's rows. No audience
expansion or directory walk. Missing evidence leaves the ordinary post readable.
