# Verify chapter identity, bounds and return

[Hosted Book reader](README.md)

Check the [reader](../../../tests/hosted-book-reader.test.tsx) on the default
file route and verify [publication from Studio](../../studio/README.md#hosted-book-author-to-reader-witness)
with an independent reader. Distinguish fixtures from installed browser and
native behavior.

## Ask about a passage

In [Ask About Passage](../../stories/book/reader/hosted-book-reader.stories.tsx), select the sentences
about two notebooks. The adjacent chapter repeats them. Inspect the personal prompt for only the chosen
words and location. Revoke the request and try the previous ticket, a later sentence and an incorrect
offset. Only a current ticket with exact evidence should reach review. Edit a memo, dismiss it, stay,
undo and save once. Follow each numbered source in Notes and verify the exact words and Back.
[Repeated quotation cases](../../../tests/hosted-book-retained-quotation.test.ts) cover selection
changes, concealed runs, edited links and the same body at another placement.

The [selection](reader-selection.ts) counts visible passages in one admitted chapter. Each access
check reads one exact [metadata record](passage-admission.ts) on open, reply review or save.
Check that a temporary interruption allows retry, a withdrawn placement hides the result and a
replaced session retires the request. The source receives no selection or private draft.
[Memo return](report-passage.ts) checks the signed-in visit, publication, occurrence, language,
body revision, passage count and range digest. A mismatch leaves the ordinary chapter link usable
without searching elsewhere for similar words.

## Compare a changed chapter

Open **Saved Chapter Changes** in [Installed Reader](../../stories/book/reader/installed-reader.stories.tsx).
In Bookmarks, choose **Changes before my place**. Check the lantern wording, then go back one change.
The skiff moves while its words stay the same. Check both exact versions, then return to the lanterns
and ask for a comparison. The request must omit the letter, the other passages, the block ID and all
account information. Try citing the earlier words on both sides. Only a reply citing both excerpts
correctly should reach review. Keep reading here, then reopen the comparison and choose the current
chapter. Bookmarks must still offer the earlier place. Open the earlier chapter and compare
the named account bookmark. It stops before the lanterns and offers two order changes. Select the
whole lantern sentence to compare its wording, close the sheet and check the exact restored selection.

Use **Unmatched Saved Place** for an identical sentence with a replaced block ID and **Withdrawn Saved
Place** for lost historical access. Neither permits an assistant request or a guessed difference.
The [regression cases](../../../tests/hosted-book-chapter-changes.test.ts) also cover crossed boundaries,
concealed text, repeated words, long passages, release changes during the read and invalid evidence.

## Bounds and evidence

The Subject catalogue chooser retains eight observed predecessor coordinates plus current/staged
coordinates in the existing route owner, scoped to Subject, locale and viewer/session. Each cursor is at most
4,096 characters. Only a successful forward read creates a predecessor. Replace an empty page with its
offered successor at the same rank, including in browser history. Keep the count and bounded cursor
watchdog across route remounts. After 32 consecutive replacements, wait for Resume.
Page numbers follow a traversal starting with the first page and keep their ranks as earlier addresses
expire. A jump can reach only a retained predecessor or the single offered successor. Back and Forward
can revisit retained coordinates. Direct or evicted positions have no assumed rank. First page clears
the frontier after fresh admission. Failed reads retain their exact URL for Retry. Later pages also offer a
restart that omits only the chooser cursor. Selected publications carry an explicit `catalogueReturn=1`
and optional `catalogueCursor` independently of chapter/contents return operands, so ordinary and modified links can return to that same position through one
fresh native discovery read. The marker also distinguishes an admitted first-page origin from a direct Book link.
Chooser memory survives selecting a publication and returning within the Book route, but session/viewer, locale,
Subject replacement, pagehide or leaving that route retires it and pending focus. No catalogue rows, bodies or
private reading positions enter the descriptor or history. The chooser records coordinates only after a visit commits,
so a cancelled navigation preserves the last admitted window. A page, Retry or return reads one discovery
window at a time. Stop on the first visible row, failure, repeat or end. Never prefetch a publication. Keyboard traversal focuses the admitted chooser heading; return
focuses the selected publication when present, otherwise the heading. Pointer traversal does not move focus.

Open the [reading drawer stories](../../stories/book/reader/reader-contents.stories.tsx) in scrolling
and page-turn modes. Seek chapter 8,000 directly, scroll in both directions past the retained windows
and locate it again. Expansion should reveal a four-level path on a phone. Check that wrapping,
duplicate titles, unavailable chapters and volumes with both text and children retain their own actions.
The browsing tree measures visible rows plus eight on either side. It retains up to nine pages per branch
and 64 branches. Closing the drawer cancels pending work. A new chapter creates a fresh tree.

[Search titles](../../../tests/hosted-book-title-search.test.ts) from the same drawer. A step reads up to
eight source windows, stopping after at least 20 matches or exhaustion. Without matches, the visible drawer can check another 64 batches online. Stop or resume at the same edge.
An interruption or a new query ends the run. Check the first new result receives keyboard focus after an explicit step.
Retry a late interruption at the failed cursor with all earlier matches from that step still available.
On return across an evicted volume, seek its last sibling window and verify the same order of occurrences.
The provider owns uniqueness across windows. The reader also excludes overlapping keys in its retained
and incoming pages. It retains at most 120 matches and keys and stages at most 19 plus one 40-row page.
It publishes references to whole pages, copying zero previous result entries. For 500 windows of 20
matches, copying the previous prefix at every step would copy 2,495,000 entries. The same fixed bounds
apply halfway through the visit. For n occurrences, a single traversal costs O(n) reader work. Sibling
rank seeks at branch boundaries keep native work within O(n log n) for bounded depth and page size.

Open a [Chapter and its discussion](../../../tests/hosted-book-chapter-record.test.ts) without a return
hint. Check the 21st hosted item printed as 100 and the third placement in a tie. Repeat a body at two
occurrences and verify the link for the selected one. A sparse preparation advances at most four native
windows of twelve placements per request. A failed continuation retains its cursor. Check a withdrawal
before opening the discussion and a visit replacement while a read is pending.

The standalone contents outline retains occurrence-keyed branch expansion independently of the center chapter. Each visible expanded
branch mounts up to 20 immediate occurrences. Page numbers traverse already loaded windows locally. More at
the retained frontier preserves source order and first-reveal deduplication. Cross up to 32 empty or
duplicate-only pages before waiting for Resume. Preserve visible rows. Collapse stops checking and
retains the branch's records, window, continuation and failure. Retry retains the exact cursor, selection and locale. A failed branch
keeps its visible rows and the chapter and checkpoint active. Keyboard pagination focuses the first new row or the
requesting branch's recovery control while the requester still owns focus. Populated single-page branches keep
the end marker for assistive technology and keyboard focus. Paged branches show it at the end of the
continuation. Pointer pagination scrolls a replacement window into view while preserving focus.

The route-owned contents visit retains revealed rows, branch expansion, first-reveal occurrence origins and cursor
operands, using O(revealed rows + explicitly opened branches) memory. Mounted outline rows scale with the visible
expanded branches, at most 20 per branch. The visit keeps one center chapter in memory.
Each chapter's canonical link and originating contents position use the page which actually revealed that occurrence;
reused body bytes never merge distinct placements. Selected state compares the publication, occurrence and exact
body. A direct chapter entry loads the drawer only when the reader opens **Contents**. Ordinary chapter/contents navigation may retain the outline; Back/Forward still prepares admission
and rereads the exact URL. The compatibility coordinate window retains at most eight observed predecessor operands;
it does not drive append or expansion. Failed/withheld admission, chooser entry, source retirement, publication/current release/structure, locale, session,
viewer/credential replacement, pagehide and departure discard all branches, pending reads and focus. A same-address
admission refresh starts a fresh outline. Late completions cannot populate a replacement owner.

Each catalogue host observation makes at most three native operations. Subject discovery makes one, with a
separate optional work preview for the mounted chooser. Each source
observation makes at most 32: chapter `7 + ancestors + changedRelease`, contents
`5 + parentProbe + ancestors + selectedResolves`. Each operation retains Content's own bounds: at most 40 consumer
rows per source page (native maximum 20), 24 ancestors and two neighbours. Body bytes are at most 2 MiB per
resolution. Consumer cursors allow 8,192 characters; native/route cursors allow 4,096. No private checkpoint enters
the retained outline or a public link.

Checkpoint observation and each successful save or clear read `/libraryHostedReading/metadata` once.
Observe the same empty checkpoint on two devices. Save and clear on one, then submit the other device's
delayed save and expect a conflict. Replay the committed save with its original key and input. Check the
receipt and independently read the [empty position and newer revision](../../../../../services/kernel/test/library/hosted-reading-list.test.ts).
For a withheld save the reader also checks the public catalogue before offering Contents.
The reader verifies exact bytes for each opened chapter and each prefetched neighbour. Check a [manuscript](../../../tests/hosted-book-document.test.ts)
and a [translated Post](../../../tests/hosted-book-reader.test.tsx) with separate Subject and source IDs.
After a correction, keep the original release, occurrence, language, revision and digest.
An exact response with a withheld chapter and null bytes denies access. Only an interrupted turn offers Retry.

For route admission, navigation and lists, expect zero body requests for selected
and moved chapters. For an opened body, check one exact request and independent
byte and digest validation. Account for adjacent reads separately and ensure the handoff reuses the verified body. Compare sparse traversal, title fallback, return with
Back and Forward and replacement of locale, viewer, session and source.
Exercise the eight-predecessor limit and the 4,096-character URL bound.

### Storybook section coverage

The [Hosted Book Reader stories](../../stories/book/reader/hosted-book-reader.stories.tsx) use the original
observatory and harbor fiction in [illustrative-source.ts](illustrative-source.ts) and the synthetic exact
translation in [hosted-book-reader-fixtures.ts](../../stories/book/reader/hosted-book-reader-fixtures.ts).

| Section or state                                                                                                                                     | Mounted example                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Publication heading, breadcrumbs, chapter outline, Contents, reading column, chapter find, reading display, reading-position indicator and neighbors | `ReadingChapter` shows the ordinary signed-in opening. `OpeningChapter` shows a short first chapter. `OfflineChapter` renders a fictional download through the offline receiver. `ChapterReadingTools` exercises its controls. `ExactChapter` shows a distinct long multilingual chapter and display changes. `NestedContents`, `SparseContinuation`, `FailedPageRecovery`, `MovedOccurrence` and `UnavailableNavigation` exercise signed-out and unavailable navigation.                      |
| Document headings, concealed text, links, wide content and original-language text                                                                    | The first chapter supplies the outline, spoiler and link examples. The harbor and night chapters supply the table, long prose and code examples in the same renderer. `IndependentToolRecovery` starts with the short first chapter and switches to a separately hashed short French body.                                          |
| Named passage and cross-chapter return | `PassageBookmarks` saves in Dawn, opens from the same text in a different occurrence and returns to a different paragraph. It leaves the list open to repeat the visit. `PassageRecovery` keeps an unconfirmed save available to retry. Both use a simulated account and the installed device store. |
| Reading language, account and device passage bookmarks, saved position, discussion action and progress review                                        | `ChapterReadingTools` keeps drafts through disclosure changes. `InterruptedPassageDraft` closes Tools mid-name, moves within the chapter, verifies the retained account passage and an explicit device switch, and checks which paragraphs receive focus. `SavedContinue` opens and closes the saved-position panel and follows its link to the exact repeated chapter. `IndependentToolRecovery` shows a retained, withheld checkpoint and recovers a failed language list without disturbing the chapter. |
| Device download inventory                                                                                                                            | `DownloadedChapterRecovery` mounts the ordinary inventory against the installed host bridge interface with an original exact chapter. An unavailable list recovers on reopen. The ordinary browser Reader omits the inventory when `bridgeForNativeHost()` returns no bridge.                                                       |

The Reader's title and context contract is `BookChapterPage` in [source.ts](../../../../../packages/reader/src/source.ts).
That page carries the exact body, language, publication title and ancestors. It has no contributor, role, contributor URL,
rating or book-description projection. `ChapterReadingTools` and `ExactChapter` show that reading context. Credits and
public Book metadata belong to the Book detail owner. Discussion completion needs the current Subject/catalogue
association and exact body proof in [native-discussion.ts](native-discussion.ts). The fixture mounts the action and
leaves that destination unavailable. EPUB, print and native-download actions also depend on the optional
`epubExportHref`, `printHref` and `downloadHref`/host checks in [route.tsx](route.tsx). The component-level chapter
stories omit those route actions. The installed native offline journey remains the acceptance for actual downloads.

### Check recovery and long chapters

Review `interfaces-hosted-book-reader` at 390px and 1280px in light and dark across all eight locale globals.
Set `readerJourney` to `true` for the optional traversal checks. `MultipleContentsPages`, `NestedLevelReturn`
and `FailedPreviousRetry` cover branch append, sibling restoration and exact return after failure.
`LongContents` has 243 occurrences with repeated bodies, long titles and unavailable entries.
Reveal eleven windows. Check that a jump to twelve stays in the input, Escape restores its trigger,
and a jump to four restores chapter 61. Continue through the last window.
Follow the last chapter back to its cursor. In `IndependentCheckpointFailure`, retry with a progress edit pending.

`MultipleCataloguePages`, `SparseCatalogueContinuation`, `DirectCatalogueEntry`, `FailedCatalogueRetry` and
`SelectedCatalogueReturn` use the reader tests' illustrative responses for nested chapters.
Check that the publication beyond the gap appears automatically, Previous reaches the last populated page
and a selected publication returns to the exact chooser cursor.
In `ChapterLanguagePages`, wait for the interruption after the empty page and retry with Enter. Check that the French option
receives focus and that the original chapter stays mounted until a choice is made.

[Checkpoint Recovery](../../stories/book/reader/book-checkpoint-recovery.stories.tsx) mounts the checkpoint
component with a simulated transport. Inspect `Saved`, `UnknownSave`, `UnknownClear`, `DelayedRetry`, `Applied`,
`Denied` and `FailedRead`. In `ReplacedVisit`, deliver the old response and check that no saved link appears.
The [mounted cases](../../../tests/hosted-book-checkpoint.test.tsx) also replace a visit with an identical address.

In [OriginalWithdrawn](../../stories/book/reader/edition-trial.stories.tsx), open the revised edition.
Before replacing the save, return to Continue. Both the reader and the [saved list](../../../tests/hosted-checkpoint-receiving.test.tsx)
must withhold the old chapter title and link. Saving the revised edition should make that edition available.

Test keyboard and pointer focus at the end of a page. Open a failed selection
and an expired direct address. Confirm a changed edition or account cannot
restore a private position. A prepared story leaves native delivery, download
custody, visual review and accessibility checks open.
