# Continue reading, correct progress and publish a log

[Library](../README.md)

A saved chapter, a progress session, private journal text and a public snapshot
can coexist. Follow the [Book reader](../../books/reader/README.md) for chapter identity.
Keep [progress pages](progress/progress-index-windows.md) and [history pages](progress/progress-history-windows.md)
bound to the active owner.

## Library Activity

[Activity](navigation.tsx) groups Progress, History, Logs and Statistics. From
[Shelf or Collections](../workspace/sections.tsx), Activity opens Progress for a signed-in reader
with session list access and Logs otherwise. The same access controls the History link. Each destination
checks its own access again. Logs opens the reader’s published snapshots. Keep private journal text out
of this list and keep its original page and focus when returning from a publication.

Statistics opens Reading Insights. Use the link beside the report heading to switch between Insights and
the yearly completion goal. The reports share the selected year, including when one read fails or no
finishes were reported. Typing a different year leaves that link unchanged until the reader opens the year.
Opening a destination does not load the other reports, start a session or change a target.

## Opening a book

A personal shelf book opens through [the saved preference](../../settings/privacy.md#shelf-defaults),
including in a label shelf. By default the [reader](../../books/reader/reading.md#chapter-contents-and-publication-selection)
tries the saved chapter first. The other choices open the overview or locate Contents. Keep non-books
on the work page. [Check reading options](../../books/reader/book-link.ts) opens the saved
chapter, Contents or work page according to what the reader can access at that moment.
An explicit **Continue reading**, **Contents** or **Work details** follows its named destination.
Open a manual progress record at its measures. Never turn a count into a chapter address.
Loading a shelf makes no per-work requests for a reading position.

For a same-tab reading intent, retain a return only across the immediate history replacement with
the same work’s reader. Check the reader, locale and original shelf entry again when going back.
Preserve filters and focus the activating book if it remains available.

## Interactive reading

On the unfiltered shelf, **Interactive reading** shows up to three recently changed Gamebook
saves. Its heading opens [Continue](../../routes/library/continue.tsx) at
`/{locale}/library/continue#interactive-reading`. Continue shows up to eight saved editions per page.
This list, the saved chapter list and active Progress sessions each have their own destinations
and paging. The same book can appear in all three. An empty first visit leaves room for active
progress. Keep the result visible on a direct visit to Interactive reading or after a retry or deletion.

Open the saved title to resume that edition at its exact visit in the last saved language.
Each row shows the visit, language when recorded and time of the last change. The full list
also shows counts of saved bookmarks and reached endings when present.
**Earlier edition** distinguishes a previous release. If a title is missing or two visible
rows otherwise match, a short release reference distinguishes the save.

The [Website](../../narrata/saved-editions.server.ts) checks the current publication once per
catalogue and verifies the exact saved release before offering a link. A temporarily unavailable
edition offers a retry in Continue. Each current interactive edition has at most one destination
on that page, either its own saved row or **Open latest edition** from an earlier save.
If the latest release supports ordinary reading only, keep **Earlier edition** on the saved
row and omit **Open latest edition**. Starting a new edition keeps the older history.
A guest trial appears in the account only after the reader explicitly
[saves the trial](../../narrata/README.md#trial-and-library).

The [private section](../continue/interactive-reading.tsx) follows the current Library reader. Replacing
the account or credentials retires outstanding reads and actions. **Manage story saves** in
Continue shows record and byte usage and opens automatically at 90 percent of either limit.
A reader with write access can choose **Delete progress** even for an edition they can no longer
open. Confirm the exact release, visit and saved language. Deletion removes all paths, story
bookmarks and reached endings for that edition on every device. Other editions and ordinary
chapter bookmarks stay in place. To replay without deleting anything, choose **Start again**
at an ending.

After an interrupted deletion, Continue checks the selected edition’s generation, revision
and write access once. This private check also works after publication withdrawal. Only
matching writable progress offers **Retry deletion**, which repeats the original key and
preconditions on request. **Reload saved progress** repeats a failed check without deleting
anything. Changed or absent progress, a conflict or a confirmed deletion returns to the newest
saves. Only a command receipt confirms deletion.

## Account bookmarks

On the landing shelf, offer **Account bookmarks** to readers with session list access even when
the shelf is empty. Find it in the header on desktop and under **Organize** on phones. The shortcut
opens the same section on **Continue**. Keep its reads independent of saved chapters and works in progress.
Opening it reads one [page of private names](../../../../../services/kernel/src/library/hosted-reading.md#account-bookmark-directory).
Show up to three names in each publication before **Show more**. Compare short references on this
page only. A reader can open the next page without expanding any names.

Selecting one name checks its publication, chapter and language. Label a disclosed book title
as current. **Open saved passage** repeats the exact private and chapter reads and hands
the block to the [reader](../../books/reader/progress.md#passage-bookmarks) once. Keep a bounded cursor
trail, return choice and any reading report draft in memory for the same router, account observation,
language and history entry. Reread the page on Back and focus the same row if still present.
A missing bookmark or withdrawn chapter never redirects to a sibling. An expired page can restart
at the first page. The jump is independent of Subjects, checkpoints, archives and device bookmarks.

**Remove** is available after selecting a bookmark, including when the publication
has been withdrawn. Confirm the name, publication and short bookmark reference.
The [directory action](../continue/remove-directory-bookmark.tsx) sends only the
publication pair and bookmark ID to Library. A retry keeps the same request key.
After acknowledgement, check the private publication list for removal and refresh
the current page. No readable chapter, text or Subject association is required.
In the [withdrawn publication preview](../../stories/library/shelf/library-page-states.stories.tsx),
remove the second of two namesakes and recover the lost reply. The first stays.

[Write a passage note](../../../../../docs/capabilities/library/passage-notebook.md#passage-notes)
to keep a private explanation on one bookmark in this browser. Library checks
the original edition and paragraph before editing or jumping.

[Compare two passages](../continue/parallel-reading.md) to keep an observation about an ordered
pair in this browser. Either source can become unavailable without removing the observation.

[Collect a reading report](../../../../../docs/capabilities/library/passage-notebook.md#reading-report)
from individual bookmarks or ordered pairs. Review the chosen comments and exact
references. Save an editable private memo with chapter links, download the text
or copy it manually. A direct return from Notes keeps the report draft in memory.

[Study cards](../continue/study.md) turn a checked account bookmark into a question.
Each answer requires a fresh read of the exact saved passage. [Manage sync](../continue/study.md#sync-the-study-deck)
separately for the study deck, passage notes or comparison notes on each trusted device.

## Saved hosted Book chapters

The unfiltered first shelf page reads up to three recent saves. Below 48rem of section width, show the
most recent readable one or the original work on a live return. Keep an unavailable notice when none
can open. Wider shelves show all three together. The heading links to Continue for multiple chapters or a
continuation, including a sparse first page. Omit an exhausted empty preview unless a deliberate retry needs
feedback. Continue owns full paging. Neither requires tracked entries or a progress session. Lead with the
current work title and show the saved chapter and language beneath it. For an Edition, use the shelf's short
description from the same disclosed Subject preview. If the visible title and clue still match another
save on the page, distinguish the Subjects by short reference. Chapter language cannot identify an Edition.
If a work title is missing, show the admitted chapter and its save time. When those chapter titles repeat,
show the save date and distinguish the links and their Updates controls by the same short references.
Only compare available rows on this page. Each link opens the exact chapter.
Distinguish a chapter start from a saved passage, including in the Books preview. On Continue,
open **Updates** for the exact save time of a named work. A checkpoint without an explicit translation
may have an admitted canonical body language. Show it without changing the link. Keep block identifiers and offsets out of the list, URL and
history. The reader verifies the actual position after opening. Size the preview by the shelf section's width
and let a single saved work fill it.
Never join a chapter to a session based on work identity. An active session and a saved chapter can identify
different versions, languages and positions. A session card opens its own record, and the Progress directory
remains reachable even when Continue has no active works. For a multi-measure session the card uses the primary
unit's supplied meaning and leaves the other measures in the record.

If works in progress fail to load, [saved chapters](../../stories/library/shelf/library-page-states.stories.tsx)
remain usable. Retry reads only the failed section. Keep keyboard focus there through loading and return it to Retry
if the read fails again. An exhausted result after that retry stays visible on the shelf for feedback.

Pass the page language through the private read and refresh. FULL Continue, the ordered shelf and the
Progress record select labels and count forms from the same saved release. A reader may see an older
name or another language if their language was missing in that release. Keep that exact label with
its own count forms. Missing meaning stays unknown, even for a familiar unit ID. Home uses the same
Continue presentation. None of these labels grant recording permission.

### Page Continue independently

Continue keeps chapter paging independent of active works, replacing at most 20 native
checkpoint rows with at most eight accepted predecessor cursors. Books paging never changes the Entry cursor,
URL, persistent storage or QueryClient page cache. Retry repeats the failed cursor. Refresh rereads the
accepted page. Opening the newest page deliberately starts without a cursor. A sparse or empty
page retains its native continuation. Native order is preserved without sorting, deduplication or per-row reads.

The BFF prepares the private no-store session and matches its subject to the requesting viewer. Browser receiving
uses the Library application's actual recovery observation identity, including equal-value credential replacement
and A/B/A. Each replacement immediately withdraws titles, addresses, predecessors and active controls and aborts
the old read. Late results cannot settle. After the current stack, the mounted window notifies React and rereads
once for the latest signed-in reader. Initial and deliberate page reads still start immediately.
Locale replacement and disposal retire the window. Signed out,
denied, stale and unavailable reads never appear as successful empty pages. Unknown session state stays loading.

Keyboard paging and recovery keep focus on the Books region while its controls are loading. When the read settles,
focus returns to the same action if available or to the first enabled action. Unavailable reads focus Retry and
stale reads focus the newest-page action. Pointer activation leaves natural browser focus. Moving focus away or
replacing the reader, authorization, locale or route visit cancels the pending handoff.

### Show the saved publication

Available metadata supplies chapter titles. Show a compact save age in Continue, with the exact timestamp
available for inspection. The timestamp identifies a save, never a publication date or the current release. Only a separate
current publication observation can establish a different release. Withheld rows cross the BFF boundary as an unavailable indicator
alone, without an identity, timestamp, title, address or open action. Available links use the hosted reader's
public `hostedBookHref` with the exact saved Subject,
Catalogue, publication revision, occurrence and saved language. The mounted reader independently rechecks access.
An ordinary same-tab activation uses the mounted Router and the exact anchor address. The private
window must still match the current recovery observation. Modified clicks and new tabs keep the native
link. Do not preload a private chapter on hover. Navigation supplies no text, authorization, position
or account data from the list. The Book loader reopens the chapter and the checkpoint owner reads the
position for that visit. The [reader](../../books/reader/README.md) uses that release's chapter metadata to open
Contents at the parent part. A first checkpoint can populate Saved chapters while tracked entries remain empty.
Opening the Library or continuing a chapter never starts a Progress session.

For Back from a chapter, keep [one return page](../continue/hosted-checkpoint-return.ts) in router memory.
A same-tab detour through interactive reading on the same Book and Subject preserves that return
when the reader opens a chapter or Contents again. Another Book, a separate tab or a document
reload breaks the chain. Reuse the cursor and predecessors only for the original history entry,
locale, client and reader observation. Reread the page under current
admission on every return. Keep its latest successful window across repeat traversal. The shell can then
restore focus and viewport position to the same work's freshly admitted checkpoint if still present and the
reader has not moved focus elsewhere. A replacement can change the address and order. Never reuse the old
chapter link or infer a match by title.
[Timing and rejection criteria](../../../../../docs/development/performance/web-visits.md#edition-paragraph-and-return)

### Compare an updated release

**Check for updates.** Expand one available save to compare its stable chapter occurrence with the current
publication. Opening the shelf never starts a comparison. The private request carries just the viewer,
work, checkpoint revision and locale. The server rereads the owner's checkpoint and requires the same
revision and disclosed metadata. Reuse the reader's current placement and immediate successor reads with
a final publication check. Preserve the resolved saved language, including an implicit canonical choice.
A fallback language or concealed slot cannot supply a destination. A separate one-slot read of the older
publication can establish an appended chapter or a different successor. Sparse output cannot establish an end.
Revision identity says nothing about unread counts or the size of a change.

The original link always resumes the saved release. An alternative links to the exact observed revision
under fresh reader admission. It neither copies a position into that revision nor updates the checkpoint.
Keep only one comparison in memory. Collapsing it, leaving the page, paging, refreshing, changing locale or
replacing the reader retires it. A stale save offers a refresh and a transport failure offers another check.
[Saved updates](../../stories/library/continue/library-continue.stories.tsx) follows a same-title revision and
the return to the original link.

**Follow a serial.** At the end of a hosted publication, **Save position** makes that chapter
available in Saved chapters. Only an exact, disclosed match with the live checkpoint offers
**Updates and following** there. The ending shares the reader’s observation and replacement
review. It performs no extra private read until opened. **Saved chapters** returns to the original
Continue page when its return is still valid. Check any available row again with **Updates**.

After a successful comparison, one optional Subject preview identifies the follow target. Reuse the
same preview at a confirmed end for catalogue discovery. Omit Follow on missing, redirected or
ambiguous identity. Read one [follow](../follow-target-control.tsx) under its own admission.
Name the book and editions, series and volumes or individual edition. Choose the audience before
writing. Following and unfollowing preserve the checkpoint. The
[Book updates feed](../../feeds/README.md#reading-book-updates) can include other publications.
Use the comparison for the immediate next chapter in the saved language. Never turn an end into
a completion, a notification or a reading history entry.
[Serial reader comparison](../../../../../docs/research/product-visits/serials.md)

[Catch up](../continue/chapter-queue.md) checks several saved works in Continue.
Review earlier gaps and later chapters. [Sync chapter marks](../continue/chapter-queue.md#use-another-device) on each trusted device.

**Find another book.** Only a confirmed end in that comparison can offer sequels or a series. The end
describes the current publication. It says nothing about completion or the reader's preferred edition.
[Resolve one saved Subject](../continue/hosted-checkpoint-books-read.ts) under the same credentials. For an edition,
require a single disclosed Book on a current, unfiltered Work page with a two-row lookahead. Stop on
uncertainty, redirection or refusal. Read at most four incoming follows statements and four series
memberships on that Book. Use only disclosed, current, non-spoiler statements and labelled targets.
These first windows can be incomplete. Never derive reading order from a position or the first result.

A sequel opens **Editions**. A series opens **Contents**. Neither changes a save or promises reading
access. Immediate Back rereads the original list. If a fresh admission replaces an already focused list,
discard the old cursor and follow the same visible save only while the session and focus intent hold.
[Branching sequels](../../stories/library/continue/library-continue.stories.tsx) pairs a final digital chapter
with a paperback that still has a next chapter. Decline one sequel and choose a translation of the other.

### Keep session progress separate

A saved chapter and a Progress session identify either an original document in that Catalogue (`bodyDocument`)
or a reused Post (`bodyPost`), together with the exact body revision and digest. The Catalogue opening cannot
serve as a chapter. Before showing a title, Continue matches the disclosed metadata to the saved source kind,
document or Post ID, occurrence, revision and digest. For an original it also checks the Catalogue ID.
A mismatched or incomplete address never falls back to the latest release, another source or another language.
The checkpoint carries the paragraph position. Progress omits it. Passage notebooks use the same chapter
address with a required block ID and a zero offset.

The native owner is [hosted-reading](../../../../../services/kernel/src/library/contract/hosted-reading.ts).
The generated `client.libraryHostedReading.checkpoints.get(options)` operation reads at most three rows
for a preview or 20 for Continue, preserving the opaque cursor. After strict decoding, the BFF requests
work labels with at most one `client.subjects.previews.get` batch for the distinct available Subject IDs.
Both calls use the same prepared credential, locale, abort signal and private no-store transport.
Match each label to its original ID and require the summary ID to agree. A redirected, missing, duplicate
or unreadable label leaves the original chapter available. Do not send artwork or unrequested metadata
to the browser, guess work names from tracked entries or issue a series of individual lookups.

Checkpoint metadata positions follow Content's nonnegative safe-integer read convention, including 512 and
`Number.MAX_SAFE_INTEGER`; exact address/target checks and document-offset bounds stay unchanged. Library's server
response schema uses the same position bound. Web decoder fixtures do not establish native acceptance.

## Progress return navigation

Keep private Progress return context in router history state, re-read the native index before restoring row
focus, and offer first-page/current-work recovery when the original address no longer admits the selected
session; an explicit new session keeps its filters and removes only the Progress cursor.

The cursor path and page cost bounds are owned by [Progress index windows](progress/progress-index-windows.md).

Canonical session and Subject links remain ordinary shareable addresses. Same-tab Progress navigation
carries the filtered index selectors and opaque cursor privately, then accepts focus only for the same
admitted session ID, Subject ID and start time. A stale or changed source offers a safe restart instead of
searching later pages. Subject return context is revalidated against the currently disclosed work before it
is used.

Opening a session also keeps that selection on the original index history entry. Browser Back uses the current
account, admission episode, address and fresh matching row before recovering focus. A restarted cursor or deliberate
focus keeps its current target. The session's explicit return uses its existing navigation context.

## Progress, reported periods and corrections

A work can have several sessions on the same or different editions. Keep the supplied work, edition, current
position and recording limits together. Show missing historical meaning once alongside the recorded value.
Details expose the exact mode and unit and explain restricted actions. Starting another session leaves previous
ones intact. Opening a change for review captures that session's operands and revision. Cancel from history
returns to the change that opened review.
Cancel from the recording form restores the draft.

Insights leads with the selected year. Goals compares a saved target with the received completion count only
when both are available. A full bar can accompany an over-target count. Preserve the exact count in text.
History, Goals and Insights share a monthly table of reported finish dates. Each month links to its History
period. Keep year-only finishes in their own row outside the comparison scale. Bar lengths compare months with
the largest supplied month. All values are readable without the bars. At phone widths, distinct works and repeats
move into the monthly breakdown with date precision and unknown profiles. Empty months stay reachable.
Keep all-time, profile, current session and assessment scopes independent of the calendar.

Opening History from a report preserves its year and return destination. From Progress preserve applied filters
without forwarding the list cursor. Only a current reader can retain a same-year view during refresh. Replacement
or denial removes the old values and actions. Presentation costs one pass over each bounded response and a fixed
twelve months plus one year-only row per available year. No row lookups, new reads or cross-page totals are needed.

## Journal and history reading

Group adjacent native rows by recorded UTC day without sorting, accumulating windows or adding row reads;
open one occurrence for private text and accepted amount meaning. Contextual journal editing keeps explicit
Cancel, Review, Save and exact Retry. Capture the original journal comparison when reviewing a command, so a later
current read cannot rewrite its before-values. The current read remains separately labeled and never proves a retry.
The native reflection remains plain text in the existing Textarea and text reader; it is never converted to a rich
Document, copied to publication, or placed in a shared cache. Public logs remain explicitly published snapshots.

The timeline uses the supplied native Subject identity and language even when its current Subject is unavailable.
Reported dates retain partial precision; recorded dates and technical provenance are separate. Empty first use
links to Library; sparse continuation still offers the exact next window. Full multilingual writing wraps within a
readable measure, with mobile save/cancel targets in the selected editor. Active progress and session controls keep
their existing owner; this outcome only composes private journal and explicit publication sections.

## My Logs cursor windows

My Logs keeps up to eight admitted predecessor coordinates, the current coordinate and one staged target
in the named `/library/logs` QueryClient visit. Every cursor passes `myLogsSearch` and stays within 4096 JavaScript
code units. Only the matching current private read admits movement; a failed Previous or Newest retries its exact
staged cursor without changing accepted coordinates. A fresh direct later-page visit has no Previous. Newest reads
without a cursor. The visit stores no log rows and is retained across ordinary leaf remounts, then retired on reader,
viewer observation, credential, operation admission, locale or route disposal.

The page keeps only the current FULL native page of at most 100 rows. It adds no prefetch, refill, history read,
duplicate Subject/session data or mutation command. Native stale-cursor recovery retains its single bounded first-page
read; only its admitted restarted result resets accepted coordinates to the first position and keeps the restart
notice. Unavailable, denied, preparing, signed-out and invalid-address states do not admit a window.

A published snapshot is independently readable after later private session edits. Owner retract confirmation,
publish open, session-log paging and Undo use official control sizes, wrap long labels, and keep visible keyboard
focus; confirmation receives focus. Exact Undo restores the original snapshot, not the current private session. Ordinary 720-hour
retention removes expired output from API and pages. Return from a public log restores the original My Logs cursor
and row from this visit's history state with the current session; the public log URL never carries the private cursor.
Back href is the cursor-free My Logs address. Ordinary click uses history.back() only when this public-log visit
carries the captured My Logs frontier for this log and the current session; a direct visitor or a replaced session
follows the href. Official client publication stays with its owner. Relative timestamps use the Content
`threads/byline-time` public leaf.

## Check history and disclosure

Compare sparse and empty windows. Cancel a correction, then retry an uncertain
change using the original comparison. A published snapshot needs its own review.
Recheck the public page after another private edit and after withdrawal.
[Progress recovery](../archive-progress-recovery.md) is a separate archive operation.
