# Bookmark a passage or resume reading

[Hosted Book reader](README.md)

Use a passage bookmark for a quotation, a checkpoint for a particular reading
position and [Library progress](../../library/activity/README.md) for what a person reports.
A server bookmark must stay attached to the admitted text. Private positions
cannot appear in a shared link.

## Controls and progress

Keep the article visible while the reader inspects, saves or clears a position.
Check the current account and chapter before acting on a saved block.

### Review changes at a saved place

Open **Bookmarks** in the saved chapter or the current version of the same chapter.
Choose **Changes before my place** beside an earlier checkpoint. For a named account bookmark,
open its original chapter and choose **Changes before this bookmark**. The reader starts with
the closest paired change before the saved block. Use **Previous change** and **Next change**
to move through the changes in the order you originally read them. If the paired wording and order
match, the last paired passage is available for a recap. A chapter-only checkpoint has no passage
boundary. A save at the first paragraph has no earlier text.

To review a smaller range, reopen the earlier quotation or select text in the earlier publication
and choose **Compare selection**. A partial selection must still match exactly in the same block.
If its surrounding text changed, the words must appear only once on each side. Selecting an entire
paragraph can also show revised wording within the same paragraph when its ending is unique, the final word and
punctuation match, the sentence count stays the same and both versions fit. The reader leaves a missing or ambiguous match unresolved.
[Ask assistant](reading.md#ask-about-a-passage) remains available for the original selection alone.

Check both versions under **Publication details**. **Ask your assistant** passes the two shown
excerpts, their exact chapter addresses, visible passage numbers and UTF-16 ranges with your question.
The assistant can recap or compare these excerpts. Its reply must cite both. The review marks the
supporting words on each side. Changing passages or closing the review retires the request. A recap
makes no edit to Notes, quotations or bookmarks. **Keep reading here** closes the review. Opening the
other chapter starts an explicit visit to that publication and keeps your language preferences.
Save a new place separately.

The [private review](native-chapter-change.ts) rechecks the viewer, checkpoint revision or bounded
account bookmark list and the admitted [published occurrences](chapter-change-read.ts). An account
bookmark must still point to the expected block, even when its name and ID are unchanged. A selected
quotation supplies a block ID, offset, length and digest in a private Web request. Content receives only
publication and chapter selectors. Each review step reads at most two canonical chapter bodies
(up to 2 MiB each), verifies both digests and returns at most one [paired excerpt](chapter-change.ts)
of up to 240 UTF-16 units per side. It never requests a neighbour or chapter list. Before showing a
reply or switching editions it verifies the exact pair again. A temporary failure can retry. A changed
save or head requires a fresh visit. Unavailable historical evidence cannot support a text comparison.

A saved position identifies the beginning of a block. Stop before the same stable block in both
editions. Compare only visible top-level paragraphs or headings with shared IDs, the same occurrence,
source and language. Blocks found on only one side might have crossed the reading boundary. Leave them
out. A change of paragraph number alone cannot prove reordering. The reader checks the relative order
of shared IDs. A changed parent establishes a chapter move independently of wording. An excerpt of
a long passage centers on its first difference. Neither matching details nor matching excerpts prove
that the whole chapter is unchanged.

### Passage bookmarks

Open **Bookmarks** at the paragraph to remember and choose **Add current position**. Use the first visible block
before the panel covers the text. Preview a short excerpt of visible prose in that block, excluding
spoilers, and check the block again on save. A draft name stays with its chosen block when Bookmarks closes.
Reopening Bookmarks at another block offers both passages, with the draft selected. Refresh the excerpts
from the admitted chapter. An unavailable draft cannot be saved until the reader chooses a visible passage.
A typed device quotation keeps its own occurrence selection. **Save this passage** confirms the name and
block against the returned list. An interrupted account change retains its exact request for deliberate retry.
Removing a bookmark requires a separate confirmation naming the bookmark. Escape cancels it.

The signed-in Reader combines account and device bookmarks in one list with a source filter. A reader can save up to 32 account bookmarks
per release, including for a Book without a Subject. The current chapter shows its own passages first.
Other chapters and translations show only the reader's bookmark names. Selecting one rereads the private
entry and checks present access to the exact frozen chapter and language before navigating. The block
position stays in memory for that navigation. An inaccessible bookmark can still be removed by its owner.

[Account bookmarks in Library](../../library/activity/README.md#account-bookmarks) also finds a passage without
first opening its release. Share the exact pair and bookmark ID resolver with Bookmarks. Recheck the reader
before and after chapter admission. Only a matching live chapter can consume the incoming block focus.
A failed or offline visit cancels it. If Reader loses access after Library checks the bookmark,
**Back to account bookmarks** still returns to the same list page for that live visit, even without a
Subject. Retry cannot replay the jump. The chapter URL alone opens no private position.

The device list stores an explicitly supplied name and exact zero-offset block address in one
bounded browser bucket per account and catalogue. It retains up to 32 bookmarks across available
releases. A saved quotation adds the selected text offset, length and digest. The device stores no
quoted text. Choosing a saved passage reopens the original release and chapter through normal
Content admission. Focus moves to a block only when the current reading matches that address.
Unrelated navigation or session replacement retires the one-time focus request.

A [conditional passage](contents.md#story-route-in-contents) has a single authored block. Its
default paragraph and each alternative have distinct quotation offsets, even when they repeat
the same words. A passage bookmark returns to the block. To keep a specific quotation, first
expand **Read alternate passages** if the text is folded. Open **Device bookmarks**, enter the
bookmark name and quotation, and choose **Find matches**. Check the surrounding text with
**Preview match** and choose **Save this occurrence**. Folded text stays out of search.
Keep a failed search or unavailable position visible beside the form in **Device bookmarks**.

Reopening a quotation requires the exact readable body, visible paragraph and matching text at
the stored offset. When the saved occurrence is folded, focus moves to
**Open alternate text at my quotation** in the [original block](quotation-disclosure.ts).
The alternatives stay folded until the reader opens them. Opening the control rechecks the
text and selects the exact quotation. Moving focus away cancels that request. If verification
fails, show that the position is unavailable. Never substitute the same words from another
alternative or the default paragraph.

To use an exact quotation on another device, open **Bookmarks → Sync settings → Quotation sync** in the signed-in
Reader. **Quotation bookmarks** syncs account copies by default. Device bookmarks
stay local. If you paused sync, you can still open copies already on this device.
Resume before adding another. In the original chapter, use **Preview match** to distinguish repeated words, then
choose **Copy for sync** beside the name to include. Expand folded text first. The Reader verifies
that occurrence again and checks the saved name and address against the device entry in one
local write. The copy keeps the name, versioned chapter and block address, range and digest.
The search text, surrounding prose and device entry ID stay out of the account.

The [quotation list](quotation-sync.tsx) shows the current book's copies. Open a name to return
through the same admission and position checks. A withdrawn version remains unavailable.
Confirm removal by name to remove the copy independently of the original. Ordinary device
bookmarks and native account bookmarks never enter this list. The [local store](quotation-sync-store.ts)
keeps up to 32 copies per account and catalogue, including offline changes. While sync is enabled,
the [shared control](../../account-sync/index.tsx) reconciles this account's copies across books
and retries on reconnect. Check its status for delivery and review competing names for one
occurrence there. A change of reader retires the request. Closing the panel leaves a committed
copy or removal in the original account’s sync queue.

The [W3C text position selector](https://www.w3.org/TR/annotation-model/#text-position-selector)
describes how to avoid copying text and why a position needs a known resource state.
The [ePub.js comparison](../../../../../docs/research/product-visits/returnpassage.md#following-an-annotation)
also separates section selection from locating a range. Here the frozen chapter and body digest
identify that state. The Reader then checks its own block offsets and quotation digest.

Opening a bookmark dismisses Bookmarks after the destination is checked. Outline the focused passage
even when the whole chapter fits on screen. Clear the outline when focus leaves, another passage
opens or the reading ends. A saved quotation keeps its exact text selection. For a cross-chapter trip,
keep one originating block in memory if a passage was visible. Show the newly admitted chapter
title with **Return to previous position**. Readmit the origin before restoring its block. Browser
Back can also restore that same entry. A new link to the same address does not inherit the position.
Keep the block, excerpt, name and quotation out of navigation and history payloads. Neither opening
nor returning writes a checkpoint or changes Library progress.

Keyboard navigation focuses the heading while its original focus intent remains. Pointer activation never schedules
a focus transfer. Contents return focuses the selected occurrence where present. Moving focus during a request cancels the transfer. Arrow
navigation stays inside the reading region, mirrors the document direction, and respects text selection, editable
and interactive controls, modifiers, held keys and input methods. Controls wrap at the official control size and keep phone safe
area spacing; the document's language/direction is independent of the interface locale. Eight launch locales cover
controls and recovery: en, zh-Hant, zh-Hans, ja, ko, de, fr and es.

### Return in the same tab

For an ordinary online chapter, [chapter return](chapter-return.ts) samples one visible block after movement
settles or before a link leaves. Keep only its ID, the admitted coordinates and navigation identity in
the current router. A newer reading replaces it. Discard it after 30 minutes, a page exit or a change
of reader. Never persist this record, add it to a URL or history state, mark anything read or write a
checkpoint. Opening a link in a new tab starts a new visit.

Browser Back can restore that history entry. A work or selected edition's **Read** may also resume the
current tab once its fresh entry still identifies the same subject, sole publication, revision and
language choice. Rebuild the exact chapter address with the current work and catalogue returns.
Readmit it and require the same structure, occurrence, body, language and visible anchor. Reader input
cancels a pending reveal. An explicit link, saved chapter, named passage, memo or chapter start
keeps its own destination. The saved checkpoint remains separately available during a reread.

### Observe a saved checkpoint

Chapter position measures the visible extent of the current article above the entire bottom row.
A scroll or resize schedules at most one measurement per frame, scoped to the current article. Saved
positions and account reading progress keep their separate controls.
At an eligible chapter ending, [Mark chapter read](../../library/continue/chapter-queue.md#mark-a-chapter-in-the-reader)
changes only this browser's Catch up record for the active text. It rechecks the save
without restoring, replacing or clearing it.

Initial checkpoint observation and successful save/clear readback use the published
`libraryHostedReading.metadata.get` endpoint, one body-free private request per observation. The checkpoint UI never
uses the byte-bearing checkpoint get; opening a chapter keeps its existing Content admission and exact canonical-byte
verification.

`checkpoint.tsx` renders the native Library checkpoint within the admitted page lifetime. It makes one private
metadata request after the chapter or contents is ready, using the prepared session and expected viewer.
Anonymous and catalogue-only visits perform no private read. Subject discovery links supply the Subject; callers
may also pass it to `HostedBookReaderLink`. The native save validates the Subject/catalogue association, publication,
occurrence and exact target, so a URL Subject never creates authority.

### Capture the visible block

Explicit Save records the visible stable `data-block-id` within the admitted chapter article with offset
`0`; native nonzero offsets are preserved on read and resume at their containing block. The shared checkpoint
controls stay available while scrolling, and all eight locales label the block save. No character precision is
inferred from geometry. Exclude concealed anchors and text behind the bottom row. If no visible
anchor exists, Save retains the exact chapter with a null position and confirms a chapter-only save. The shared
renderer keeps authored IDs on code and table defaults or caller-output wrappers, so a code-only chapter can save
and restore its existing block identity together with its authored language and direction.

`checkpoint-position.ts` binds capture and restoration to one current page and its article ref. Save scans that
article once, below the visible checkpoint controls, choosing the innermost block at the viewport's reading edge or
the first visible block below it. It does not scan the global document or retain an anchor index. The initial private
checkpoint observation may restore once, after the renderer mounts, only when the prepared viewer remains current,
resume is available, catalogue, release, occurrence, language, source, revision and digest match the admitted body, and its anchor exists
and is rendered. Restoration scrolls instantly below any pinned checkpoint controls without focusing. User wheel, touch, pointer,
scroll-key input or a changed viewport cancels the pending restoration. An accepted keyboard turn
cancels it even when only the sheet scrolls horizontally. Keys handled by a control do not turn pages.
Initial navigation focus settles before the restore frame. Missing/hidden anchors, old null positions and stale exact coordinates leave normal
chapter navigation usable. No observer waits for a missing anchor and later readback never moves the reader.

### Restore the right chapter and language

For a checkpoint saved without a language key, Library resolves the canonical language of that exact
published occurrence. The reader only restores the position in that language, even if another translation
uses identical bytes.

On the currently admitted exact chapter, ordinary Resume can reveal the verified saved block in place.
Keyboard activation focuses the block. A device conflict keeps its explicit comparison. The saved title stays
beside Resume on wide screens when the destination differs from the chapter being read. For another chapter,
language or absent block, ordinary activation reopens the exact link through the mounted Router under normal
Content admission. Modified activations keep the native link. On explicit keyboard Resume, only a verified
position can take focus from the arriving chapter heading, and only while that heading still owns focus.
Tab cancels a pending restore. Reader Resume preserves the originating saved list, work and publication chooser
returns where supplied. Library and Resume links carry only their existing public coordinates.
Private block IDs and offsets never enter a URL,
history or a separate reading store. A withheld resume keeps the exact saved address and clear action without an
actionable resume link. The browser receives availability and title, never the checkpoint operation's extra disclosed
document bytes. The external-response boundary rejects a mismatched occurrence, source kind, ID, revision or digest
before offering a saved chapter.

### Reread without moving a saved passage

In [Continue](../../library/activity/README.md#show-the-saved-publication), a saved passage has two destinations.
**Continue reading** allows the ordinary verified restore. **Read from chapter start** keeps the same exact
publication, occurrence, body and language and adds `start=chapter`. This public preference is valid only with
a pinned chapter. It suppresses automatic restoration for that visit, including a retried observation.
The chapter still checks admission and reads the live checkpoint. The reader can use **Continue reading**
to reveal it. A chapter-only save needs one link. It always carries the same chapter-start preference on Books,
the shelf and Continue, even if another device saves a passage after the list was shown. A withheld chapter has neither action.

[Updates](../../library/activity/README.md#compare-an-updated-release) opens a revised chapter or its successor
at the chapter start too. A save may have moved while the reader was choosing. Never substitute that position
for a requested opening. Generated turns, Resume, Contents and copied canonical links omit the preference.
The preference supplies no saved block, session identity or access.

While reading from the start, ask before replacing a saved passage with a different one. Capture the proposed
address before opening the dialog. For two passages in the same chapter, use the existing visible block reader
to show up to 72 UTF-16 units of each, excluding concealed text. Only the current admitted chapter may supply
an excerpt. Keep these previews in the pending review only. Cancel restores the trigger and leaves the original
save available. Confirmation uses the revision and position under review. Device reconciliation stays separate.

**Why keep two destinations?** KOReader's
[location history](https://github.com/koreader/koreader/blob/e39e2b93b1ea8440422db4faacd3e312d2b89ff3/frontend/apps/reader/modules/readerlink.lua#L792-L815)
keeps a return position across a jump. Its
[sync decision](https://github.com/koreader/koreader/blob/e39e2b93b1ea8440422db4faacd3e312d2b89ff3/plugins/kosync.koplugin/main.lua#L882-L943)
uses time when available to identify the newer position, with a percentage fallback. A newer place can be
earlier in the book. REZICS keeps the admitted checkpoint available during a reread and asks which place to
keep. A percentage cannot identify a passage across editions. The existing return visit and one checkpoint
per work suffice without storing another navigation history.

Mihon's [release schedule](https://github.com/mihonapp/mihon/blob/2c2122124d5d33981833919a424ca022a1afdfce/domain/src/main/java/tachiyomi/domain/manga/interactor/ReleaseSchedule.kt#L27-L60)
uses release history and breaks to decide when to check again. Here only the disclosed successor and the
earlier release's confirmed end establish an appended chapter. Keep that comparison on demand. Neither a
predicted release nor the date of a save establishes an unread chapter.

[The reread example](../../stories/library/continue/library-continue.stories.tsx) pairs a passage in chapter 2
with an active session for a different edition. Previously opening the only link restored the passage and
the chapter offered only creation. The second link adds no request to the list or chapter visit. Comparing
the two excerpts requires at most two block lookups in the current article on an explicit save. Following
**Find active sessions for this work** opens the [existing paged index](../../library/activity/progress/progress-index-windows.md)
filtered by Subject and active state. List and create permissions are independent. Never assume a matching work
is the same reading. Only **Start a new reading session** submits the page tracking command.

### Recover a save or clear

Save and clear use native CAS revisions, idempotency keys and the installed POST BFF's session/CSRF checks. Each
successful command is followed by one current body-free metadata read before showing the result.
Capture the observed revision even when no position is saved. A clear on another device invalidates that
observation. After a conflict, review the current position before starting a new save. After a confirmed
clear, the next save uses the empty revision returned by [Library](../../../../../services/kernel/src/library/hosted-reading.md#checkpoint-save-resume-and-export).

Uncertain save/clear replay retains the original command, CAS, key, viewer, locale, CSRF header, sender and
owning abort signal. Each effect incarnation and request has its own completion fence; even an equal-value replacement
reading cannot inherit its intent. A separate observation never confirms an uncertain command. Acknowledged readback
confirms Save only when the receipt matches the requested address and position and the current read matches
both that address and the receipt's checkpoint revision. A later write of the same position still requires
changed-reading recovery. Clear reads back native none. Replay, failed checkpoint read
retry and explicit current-reading recovery are distinct actions. Original action context and supplied saved chapter
context remain visible beside uncertainty while access permits. A refused replay cannot settle a lost reply.
Denial hides the previous private observation. Platform closure has its own explanation. Rate limits and retryable
refusals keep the same action and honor Retry-After before enabling it, without submitting automatically.

A validated applied effect or a valid receipt followed by unavailable readback offers only current-reading
recovery. A changed revision also requires that fresh visit, even when the saved position looks identical.
New writes stay unavailable until the original outcome is resolved. Recovery adds no polling, persistence or
private snapshot.
Reading retirement aborts private requests and fences completion and controls. Ordinary Library
Progress, page units and Continue remain independent, as owned by [Library](../../../../../services/kernel/src/library/README.md).

### Return focus and show reported progress

Keyboard checkpoint actions focus their result only while the initiating control still owns focus; moving focus or
choosing another control cancels the transfer. Pointer actions retain pointer focus. Read retry preserves the original
observation operands and the existing once-only position restoration. Within a visit the controls keep their live
section through loading/readback, preserving the restore frame's control inset; replacement discards pending result
focus. An unavailable checkpoint observation is labelled separately from Library progress. Clearing affects only the native checkpoint;
Library progress and membership remain unchanged.

The ordinary Web route uses `renderProgress(page, isCurrent)` for the signed-in reader's explicit Library
Progress start. A Subject in navigation is the candidate association. The native create proves that Subject's
current disclosure, the catalogue association and exact published chapter metadata before it writes the new
session. The existing Progress detail owns recording page amounts and completing the session. Only its private
point read can offer a link back to the original publication, occurrence and body language after rechecking
current access. The chapter, checkpoint and device controls have independent lifetimes.

## Check position recovery

In [checkpoint cases](../../../tests/hosted-book-checkpoint.test.tsx), save an explicit
block position, reload and reopen through Library and Resume. Try a stale revision,
digest, publication or occurrence, a missing anchor, an older null position and
a withheld target. Replace the viewer during the read and the restoration frame.
Scroll before a late response. Verify the saved block is visible, nonzero offsets
survive readback and restoration leaves focus alone. Confirm server effects through
the [mounted Book journey](../../studio/README.md#hosted-book-author-to-reader-witness).
