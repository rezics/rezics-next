# Verify chapter identity, bounds and return

[Hosted Book reader](README.md)

Check the [reader](../../../tests/hosted-book-reader.test.tsx) on the default
file route and verify [publication from Studio](../../studio/README.md#hosted-book-author-to-reader-witness)
with an independent reader. Distinguish fixtures from installed browser and
native behavior.

## Bounds and evidence

The Subject catalogue chooser retains eight observed predecessor coordinates plus current/staged
coordinates in the existing route owner, scoped to Subject, locale and viewer/session. Each cursor is at most
4,096 characters. Only successful explicit More traversal creates a predecessor; sparse pages count as pages.
Back/Forward can revisit retained coordinates; direct/evicted positions never invent Previous. First page clears
the frontier after fresh admission. Failed reads retain their exact URL for Retry. Later pages also offer a
restart that omits only the chooser cursor. Selected publications carry an explicit `catalogueReturn=1`
and optional `catalogueCursor` independently of chapter/contents return operands, so ordinary and modified links can return to that same position through one
fresh native discovery read. The marker also distinguishes an admitted first-page origin from a direct Book link.
Chooser memory survives selecting a publication and returning within the Book route, but session/viewer, locale,
Subject replacement, pagehide or leaving that route retires it and pending focus. No catalogue rows, bodies or
private reading positions enter the descriptor or history. The chooser records coordinates only after a visit commits,
so a cancelled navigation preserves the last admitted window. Each explicit page, Retry or return uses one
discovery request without prefetch, refill, per-publication reads or catalogue scan. Keyboard traversal focuses the admitted chooser heading; return
focuses the selected publication when present, otherwise the heading. Pointer traversal does not move focus.

The outline retains occurrence-keyed branch expansion independently of the center chapter. Each visible expanded
branch mounts up to 20 immediate occurrences. Previous and More traverse already loaded windows locally. More at
the retained frontier performs one native continuation read and preserves source order and first-reveal
deduplication. Empty and duplicate-only pages advance the supplied continuation without refill or discarding
visible rows. Collapse retains the branch's records, window, continuation and failure. Each initial expansion or
frontier Retry makes one bounded source read. Retry retains the exact cursor, selection and locale. A failed branch
keeps its visible rows and the chapter and checkpoint active. Keyboard pagination focuses the first new row or the
requesting branch's recovery control while the requester still owns focus. Populated single-page branches keep
the end marker for assistive technology and keyboard focus. Paged branches show it at the end of the
continuation. Pointer pagination scrolls a replacement window into view while preserving focus.

The route-owned contents visit retains revealed rows, branch expansion, first-reveal occurrence origins and cursor
operands, using O(revealed rows + explicitly opened branches) memory. Mounted outline rows scale with the visible
expanded branches, at most 20 per branch. The visit keeps one center chapter in memory.
Each chapter's canonical link and originating contents position use the page which actually revealed that occurrence;
reused body bytes never merge distinct placements. Selected state compares the publication, occurrence and exact
body. A direct chapter entry shows only its admitted current chapter and bounded ancestors until an explicit
**Expand outline** request reveals the root without replacing the body. Ordinary chapter/contents navigation may retain the outline; Back/Forward still prepares admission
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

Checkpoint transport costs one body-free metadata request on initial observation and one after each successful
save or clear. A later chapter open still performs its existing exact-body admission and canonical-byte verification.

For route admission, navigation and lists, expect zero body requests for selected
and moved chapters. For an opened body, check one exact request and independent
byte and digest validation. Compare sparse traversal, title fallback, return with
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

`illustrative-source.ts` supplies labelled native-format examples through the actual mapper, exclusively for tests
and stories. It is never a production source. Story IDs remain `interfaces-hosted-book-reader` with named states
`nested-contents`, `exact-chapter`, `sparse-continuation`, `failed-page-recovery`, `moved-occurrence`,
`unavailable-navigation` and `retired-reading`. `multiple-contents-pages`, `nested-level-return` and
`failed-previous-retry` cover branch append, independent sibling restoration, frozen chapter return
and exact failed-page recovery; `saved-continue` and `independent-checkpoint-failure` cover checkpoint
presentation independently of the body. Review at 390px/1280px in light/dark and all eight locale globals.
The reading column keeps the shared reading measure, wrapping controls, focus rings and safe area spacing.
`long-contents` supplies 243 chapter occurrences through the same mapper, including multilingual labels, long
titles and unavailable entries. The mounted regression traverses all pages, returns locally and follows the final
chapter back to its exact native cursor.

Review stories opt into two parts and distinct multilingual chapters, including long titles, prose, a table and a
code block through the actual mapper and shared renderer. Regression fixtures retain their original small default.
The saved Continue example opens its exact saved occurrence. The checkpoint-unavailable example keeps an independent
unsaved progress edit under Review reading progress; Retry does not reset that edit. Checkpoint controls are the
same presentation used by the native owner, with explicitly local illustrative state. Main review stories remain
manual and stable; set the Storybook `readerJourney` parameter to `true` to run the retained interaction assertions.

`book-checkpoint-recovery.stories.tsx` mounts the actual checkpoint component inside the shared Book reader with
installed native response shapes. Its named states are `saved`, `unknown-save`, `unknown-clear`, `failed-read` and
`replaced-visit`; all use locale globals and wrapping controls.

`MultipleCataloguePages`, `SparseCatalogueContinuation`, `DirectCatalogueEntry`, `FailedCatalogueRetry` and
`SelectedCatalogueReturn` mount the real chooser/reader route composition with illustrative native-format responses.
Their local HTTP and Router seams retain only the explicit address, abort replaced reads and restore the HTTP seam
on unmount.

Test keyboard and pointer focus at the end of a page. Open a failed selection
and an expired direct address. Confirm a changed edition or account cannot
restore a private position. A prepared story leaves native delivery, download
custody, visual review and accessibility checks open.
