# Can a reader change texts and still return to the right chapter on Windows?

[Current contract](../../products/applications/reader.md#read-and-return)

**Recommendation.** Keep the saved passage available while the reader tries another text. Next follows the order of
the publication on screen. A different edition can put the same chapter elsewhere, use a different
translation or repeat it. Even a correct match between chapters says little about the next paragraph.

## What a guest could do

On 28 December 2026 (UTC+8), I used BrowserOS Neo on Windows at 2320 × 1309 in a dedicated task.
I followed public links and stopped at sign-in. I added nothing to a shelf, uploaded nothing and made
no purchase. These are desktop web observations. The Android evidence below comes from documentation
and code. No installed client or account sync was exercised.

### WeRead

From the [store](https://weread.qq.com/), I opened the [illustrated five-volume Les Misérables][illustrated].
The reader offered Add to shelf and My shelf. My shelf opened a QR sign-in prompt. On the public
[Book I page][volume], I chose its first numbered section in Contents and used Next page once.
Reopening Contents showed the current marker on section two at 1%. Selecting section one again moved
the marker back to section one, also at 1%. The volume heading and URL were the same in both states.
A page turn crossed a section here. The percentage and address alone could not distinguish those two stops.

Searching for the same novel and opening the [complete edition][complete] in a fresh tab landed on
its introduction. Counting from the title page, the eighth Contents row in the illustrated edition
was the first numbered section. In the complete edition row eight was the volume heading and row nine
was the first numbered section. Even the name in those section titles differs, *米里埃* versus
*米里哀*. This was manual rediscovery. I saw no transfer of the earlier place.
[Tencent’s agreement, §5.5][tencent] describes shelf and reading activity, without specifying how
positions correspond across editions.

### Qidian

[My shelf][shelf] from the [home page][qidian] led to account sign-in. From the public listing for
[Da Jing Survival Guide][book], Free trial opened [chapter 1][q1]. Next chapter opened
[chapter 2][q2]. The book ID stayed `1051601622` and the chapter ID changed from `938706195`
to `938716601`. Previous pointed to the first URL and browser Back restored its first chapter heading.
That verifies navigation between two chapters, leaving the exact scroll position and account resume
unverified. [Yuewen’s product page][yuewen] advertises a personal shelf and cross-device progress
sync. I found no cross-edition switch in either guest reader. Signed-in controls remain unknown.

[illustrated]: https://weread.qq.com/web/reader/66b32a40813aba3e7g018a3f
[volume]: https://weread.qq.com/web/reader/66b32a40813aba3e7g018a3fk8f132430178f14e45fce0f7
[complete]: https://weread.qq.com/web/reader/87b32c707187836c87b1b12
[tencent]: https://cdn.weread.qq.com/app/weread_user_agreement_android.html
[qidian]: https://www.qidian.com/
[shelf]: https://my.qidian.com/bookcase/
[book]: https://www.qidian.com/book/1051601622/
[q1]: https://www.qidian.com/chapter/1051601622/938706195/
[q2]: https://www.qidian.com/chapter/1051601622/938716601/
[yuewen]: https://www.yuewen.com/app?type=appqd

## Two different source changes in Legado R

The [original guide](https://gedoor.github.io/docs/GettingStarted) starts on the shelf and distinguishes
local files from configured sources. The [original repository][notice] showed only a notice and no
releases when opened. I traced the separate Android fork **Legado R [3.26.062203][release]**.
All code links below pin the commit shown on its release page. I did not install the app or connect a source.

- **From the shelf.** [Open][open] starts the book activity. The [reader model][init] looks up the
  book by URL and the [reading state][state] takes its chapter index and position.
  [Next][next] increments the index and resets the position to zero when another chapter exists.
  [Save][save] records the current index, position and, on a chapter change, display title.
- **Replace this chapter’s text.** The [reader menu][menu] distinguishes chapter and book changes.
  Picking a [candidate chapter][pick] passes its [content][content] through the [reader callback][callback].
  [Save content][replace] writes text for the current book and chapter and reloads that index.
  The existing slot remains in use. This path provides no evidence that the old passage survives.
- **Switch the book.** For ordinary text with a nonempty new contents list, the [switch handler][switch]
  [migrates][migrate] state, calls delete on the old book, inserts the replacement and its contents,
  then reloads. The [matcher][match] searches an index range for similar [normalized titles][normalize],
  considers chapter numbers for weak matches and can fall back to a clamped index. Migration copies
  the position within the chapter. I found no independent pre-switch checkpoint in this path.
  Switching back through the same matcher would run another guess.

[notice]: https://github.com/gedoor/legado/blob/9bb0569269ed557753fc3866250970de6d454fcf/README.md
[release]: https://github.com/refgd/legado/releases/tag/3.26.062203
[open]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/main/bookshelf/style1/books/BooksFragment.kt#L344-L346
[init]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/read/ReadBookViewModel.kt#L88-L101
[state]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/model/ReadBook.kt#L129-L141
[next]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/model/ReadBook.kt#L366-L375
[save]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/model/ReadBook.kt#L1041-L1060
[menu]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/read/ReadBookActivity.kt#L510-L526
[pick]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/changesource/ChangeChapterSourceDialog.kt#L365-L374
[content]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/changesource/ChangeChapterSourceDialog.kt#L84-L87
[callback]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/read/ReadBookActivity.kt#L1194-L1216
[replace]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/read/ReadBookViewModel.kt#L442-L450
[switch]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/read/ReadBookViewModel.kt#L315-L328
[migrate]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/data/entities/Book.kt#L400-L419
[match]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/help/book/BookHelp.kt#L604-L651
[normalize]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/help/book/BookHelp.kt#L698-L714

## Which chapter called *Return* should open?

Consider two synthetic publications of one novel. The letters identify occurrences in this example.
The editor confirms that B’s final chapter corresponds to A’s second *Return*. The two chapters
called *Return* tell different stories.

| Contents row | A, original serial | B, revised edition |
| --- | --- | --- |
| 1 | Departure (a1) | Departure (b1) |
| 2 | Return (a2, the scout) | Return (b2, the scout) |
| 3 | Return (a3, the ship) | Winter (b3) |
| 4 | Winter (a4) | Return (b4, the ship) |

Resume a2 from the shelf, choose Next and save at the ship’s arrival in a3. For the Legado R example
use character position 120. In the replacement book, index 2 (zero-based) lands on Winter.
The matcher instead sees two perfect title scores within its window. Its strict greater-than update
keeps the first, b2, and migration copies 120 into the scout’s story. This is a prediction from code.
Even choosing b4 by hand cannot justify carrying 120 if the editor inserted a preface.
Next from a3 leads to Winter. In B, b4 ends the book.

## What the Windows caller can recover

I traced REZICS at `2fc3ea3b74`. Four questions determine what can safely resume.

1. **Which text?** A [hosted source](../../../services/kernel/src/library/hosted-reading.md#checkpoint-save-resume-and-export)
   identifies a manuscript document or reused Post, its revision and digest, with the selected body
   language resolved for that reading. Reusing the same Post twice can give identical text different neighbours.
2. **Which version and place?** [Continue](../../../apps/web/src/library/continue/continue-page.tsx)
   renders [saved books](../../../apps/web/src/library/continue/hosted-checkpoint-books.tsx).
   [Their links](../../../apps/web/src/library/continue/hosted-checkpoint-source.ts) pin the catalogue,
   publication revision, occurrence and text. [Ordinary turns](../../../apps/web/src/books/reader/book-reader-surface.tsx)
   follow that publication. A continuous scroll turn can [replace the history entry](../../../apps/web/src/books/reader/reading.md).
3. **What changed?** Both the [saved-book comparison](../../../apps/web/src/library/continue/hosted-checkpoint-update.ts)
   and the [reader action](../../../apps/web/src/books/reader/current-chapter.tsx) use
   [current placement](../../../apps/web/src/books/reader/current-placement.ts). Within one catalogue they
   can follow a surviving occurrence across releases, inspect one successor and check the public head.
   The reader rechecks the displayed successor before opening it. A separate catalogue with b4 has no
   such correspondence in these callers. [Choosing another language](../../../apps/web/src/books/reader/contents.md#chapter-body-languages)
   also leaves the old passage tied to its original text.
4. **Where does return land?** [Desktop restart](../../../apps/desktop/src/main.ts) can reopen the last
   [public chapter](../../../apps/desktop/README.md#open-a-shared-book-chapter) after fresh admission.
   That may be B. **Continue reading** uses the one saved checkpoint for the linked Subject.
   [Restoration](../../../apps/web/src/books/reader/checkpoint-position.ts) checks the exact reading and
   [restores the visible block](../../../apps/web/src/books/reader/progress.md#capture-the-visible-block)
   when available. Opening B alone leaves A saved. An explicit replacement for the same Subject can
   displace A. Account bookmarks can keep both passages. Reported Library progress is separate.

## A Windows check for the gap

Use the table in a Windows fixture with two catalogues linked to one Subject. Save A at a3, block
`arrival`, then choose B through Contents. Show each candidate’s edition, parent and neighbours.
Let the reader choose b4 and start there without borrowing A’s block. After closing and reopening,
check Desktop’s last chapter separately from Continue. Continue should still restore a3 at `arrival`,
with no change to membership or reported progress. Withdraw A and repeat. The saved place should
remain private and unavailable, with no jump to b2 or b4.

As a control, publish the reordered list **in A’s catalogue**, preserving a3 and moving it to the end.
Compare from the old release. Ordinary Next should still open a4 while the current release reports
an end. In a further release, put a withheld slot after a3 and expect
an [unavailable result](../../../apps/web/src/books/reader/native-mapper.ts). Record requests to distinguish
a single neighbour check from scanning or fetching candidate bodies. These checks remain unrun.
A publisher-supplied mapping between occurrences could justify offering b4 directly. Restoring a
passage there would still require evidence that the block survived the edit.
