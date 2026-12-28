# Reading source feeds

[Feeds](../../../../docs/feeds.md) owns feed selection and placement. This guide describes the Web reader for a source feed.

The [reader](./read.ts) combines bounded current source pages. Channels advances actor
and organization cursors independently. Other feeds use the narrowest common Follow target type and a
separate Collection member cursor when selected. One activity read considers up to eight follows, or four
when resolving works, and the same limit of selected members. Two sources resolve concurrently. An expanded
sidebar or Sources view reads up to twelve candidates per population without loading activity.
A sparse read can advance over two additional empty pages. Refresh rereads the current selection.
On a transport error while moving, keep the displayed selection and offer retry. A withdrawn
population during continuation retires earlier private results. An initial read can still show
an independently admitted population with a partial result notice. Expired cursors offer a fresh start.

Activity starts newest first. Newest, Oldest and Title apply within each page or batch. Later
sources may contribute newer releases. Explain date order and the chapter limit beside the sort
control. In continuous mode, label each change of batch with the active order and describe the
first link with that label so retry and Back retain the context. Advance on downward travel near the
end, keep an explicit keyboard action and stop automatic movement for sparse, failed, partial or
repeated results. Keep up to four batches. [Reading continuity](../features/feed/home.md#new-items-and-return) owns the trail and its storage budget. A release found
through multiple sources keeps its first position and distinct paths while those batches are
present. Retiring the original batch cannot move an overlapping copy down the timeline.

The timeline combines recent observations and does not provide a complete event archive.
Authored and discussion reads request five rows per selected list.
Released work evidence uses the current public catalogue, bounded inverse links, exact day precision
and [Hosted chapter selection](../../../../services/kernel/src/content/hosted-catalogue-subject.md). An edit
timestamp cannot stand in for a release date. Distinguish Following from selected Collection membership.
Show author, developer and publisher roles only for a confirmed credit or the author's own Hosted publication.
An empty source page with more candidates offers continuation. A quiet set of sources leads to Sources.
A partial or failed read keeps its own recovery. Current account attribution determines authorship. A mention alone cannot put a post in Channels.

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

The source receives the requested conditions. Keep the title, private feed ID and remaining
interests in owner settings. A full list uses the ordinary Search or Zone URL containing
the chosen filters. An editable saved feed remains manageable during a read failure.
