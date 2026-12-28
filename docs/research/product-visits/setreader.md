# Keep a course in the order its reader chose

[Current contract](../../../apps/browser-extension/README.md#read-a-set-in-order)

**Give the set its own place.** A seminar starts with a passage, then
compares April and July copies of the same article and ends with a
citation. The July copy was added to Read later most recently. Its
reader is halfway through it. Following that queue would put July first.
Opening the April copy from set review and advancing one part also
moved its place in Read later. In the local reader, reaching the last
part left **Next** disabled. To continue the seminar the reader had to
return to the export review, find July and open its reader separately.

## What advances

[Readwise Reader's navigation guide](https://docs.readwise.io/reader/docs/faqs/navigation)
describes an optional advance after moving a document, for example
into the archive. Its default returns to the previous list. The guide
also explains how sorting by date moved changes the effect of bumping
a document. This works well for triage. In a course the next item is
fixed even if both articles stay unread in the queue. Moving to July
should require no decision about April's status.

An EPUB has a different kind of order. In
[epub.js 0.3.93](https://github.com/futurepress/epub.js/blob/v0.3.93/package.json)
(BSD-2-Clause), the [default manager](https://github.com/futurepress/epub.js/blob/v0.3.93/src/managers/default/index.js#L451-L510)
can advance within a paginated view or ask for the next section at its
boundary. The [rendition](https://github.com/futurepress/epub.js/blob/v0.3.93/src/rendition.js#L318-L345)
resolves a display target against the book's spine and rejects a missing
section. Its [location report](https://github.com/futurepress/epub.js/blob/v0.3.93/src/rendition.js#L689-L713)
distinguishes the section and a position within it. This source reading
shows a navigation model. It does not establish persistence in a host
application. No live Reader account or third-party library was used.

Connect can keep the two coordinates without making a book. A part
belongs to immutable saved text. A clip can disappear, be cited without
text or appear in several courses. Use separate commands even at a part
boundary. Reaching the last part should never open a website.

## Compare the two observations

1. Under **Research sets**, open **Sound seminar**. Compare the capture
   times. Choose **Read from here** at clip 2. The reader starts April at
   the first part. **Next part** reaches the evening observation. Choose
   **Save place**. Only this set now points to April, part 2.
2. **Next clip** opens July from the beginning. Compare its last part.
   **Previous clip** returns to the part just visited in April. The
   numbered clip and part stay visible while scrolling on a phone.
   **Set** or Escape returns focus to the current row in review.
3. Reopen the set and choose **Resume clip 2 · Part 2**. Return to the set.
   Move April below July and update the set. The same saved copy is now
   clip 3. Its ID follows the move. A set saved under another name starts without
   a place. No marked words or private notes are copied into the set.
4. Delete April from the library. Resuming stops at the missing position.
   July cannot stand in for it. Retry an interrupted read, move explicitly
   to a neighbor, or return to remove the missing member and update the
   order. Clearing a place leaves membership alone. A concurrent order
   change requires reopening the set.

The [set reader](../../../apps/browser-extension/src/capture/set-reader.tsx)
uses the [device store](../../../apps/browser-extension/src/capture/saved.ts)
for each crossing. A set lookup checks the saved revision alongside the
one requested clip. Review reads up to 32 members. Saving a place checks
the current member and part in the same transaction as the set change.
There is no background tracking. A page already on screen can outlive
the stored copy. The next checked operation can detect its removal.

## When to choose another path

A commuter clears 60 news stories on the train, archiving each finished
story and expecting the next unread one immediately. Choose Reader's
auto-advance. A fixed set would take multiple batches, manual membership
changes and extra clicks. For precise word-level return to one article,
Connect's **Read later** can already save a selected word. The course
place resumes at a part boundary and stays on this device. A
[private set backup](clipset.md) transfers the ordered copies and their
individual reading places, leaving the course place behind.
