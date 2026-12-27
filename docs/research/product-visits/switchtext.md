# Which Return should I read in the other edition?

[Current contract](../../../apps/web/src/books/reader/contents.md#try-another-edition)

**Let a reader try the other text and keep a way back to the saved passage.**
When two publications share a work, the reader can often recognize the right chapter
from the surrounding titles. Guessing wrong costs a detour. Moving the saved place
as part of that guess can lose the original passage.

## Two ways to change texts

I opened two public WeRead readers in separate desktop tabs as a guest. In the
[illustrated Les Misérables][illustrated], the Contents marker showed 1% on the first
numbered section of Book I. Counting the title page as row one, that section came
eighth. In the [complete edition][complete], row eight was a volume heading. I
selected row nine and reopened Contents on the [destination][destination].
It marked that section at 1%. Even the bishop’s name differed in the two lists,
米里埃 and 米里哀. Comparing the headings on either side helped me recognize the
sequence. I chose that row myself. This visit establishes neither signed-in sync
nor automatic alignment. The [Windows visit](../reading-and-writing/windows-reading.md#weread)
also observed two different stops at the same percentage within one edition.

In the Android fork [Legado R 3.26.062203][release] ([GPL v3][license]), I read the
following paths at the pinned revision. I did not install it or configure sources.

| Choice | Effect in source | Consequence for a trial |
| --- | --- | --- |
| Replace a chapter | [saveContent][save] writes the chosen text under the current chapter and reloads its index. | Keeping a slot can change the text under a saved place. An exact passage needs the original bytes and occurrence. |
| Change the whole book | [changeTo][change] migrates state to the chosen book, deletes the old book and inserts the replacement and its chapters. | That is a commitment. I found no independent return checkpoint in this operation. |
| Find the corresponding place | [migrateTo][migrate] copies the within-chapter position. [getDurChapter][match] searches a neighbourhood of the old and adjusted indices, considers chapter numbers for weak matches and has an index fallback. | Similarity can help with discovery. It cannot authorize moving a checkpoint. |

## A choice that looks obvious twice

Take the [two Return example](../reading-and-writing/windows-reading.md#which-chapter-called-return-should-open).
The scout comes home in the second chapter of both books. The ship returns in
A’s third chapter and B’s fourth. The editor knows the correspondence. The reader
has no such assertion in either Contents list.

| Row | A · Original serial | B · Revised edition |
| --- | --- | --- |
| 1 | Departure | Departure |
| 2 | Return · scout | Return · scout |
| 3 | Return · ship | Winter |
| 4 | Winter | Return · ship |

Suppose A is saved at character 120 in the ship’s story. Carrying the row number
opens Winter. Under the inspected matcher, the two Returns score equally and
the running best changes only on a strict increase. I predict the earlier scout
wins. Even a human choosing row four would miss the ship by carrying 120 past
an inserted opening paragraph. The scout and ship labels above explain the
counterexample. They do not appear in the chapter titles.

## Follow the saved place in Web Reader

The [local example](../../../apps/web/src/stories/book/reader/edition-trial.stories.tsx)
starts in Continue with the scout saved in *The Night Crossing*. These are synthetic
chapters. Open the saved entry, choose Next and save at the ship’s arrival. In
Contents, **Try another edition** opens a publication choice above the original
outline. On a phone the choice occupies a sheet. Dismiss it to keep reading A.

- **Inspect B.** Choose the revised publication. Within its ordered list, row two
  follows Departure and precedes Winter. Row four follows Winter. The list includes
  the selected language when disclosed. A missing chapter stays unavailable.
- **Read and correct.** Choose row two to see the scout. Next opens Winter and
  then the ship. Opening row four directly starts at the revised opening. B ends
  there, while A’s ship still leads to Winter. The [chapter link][link] pins the
  publication, occurrence and body independently of a repeated label.
- **Return.** [Go to saved place][return] uses the account checkpoint for the
  Subject. Saving in B asks to replace it. Cancel and return to A’s exact reading
  and its visible block when available. If A has been withdrawn, keep the
  checkpoint unavailable. No chapter in B can stand in for it.

Discovery can expose a different volume or another publication associated with
the same Subject. It cannot establish that one translates another. An edition
indexed solely under a different Subject needs separate discovery. A guest can
open a candidate and use browser history, without an account checkpoint.
[Two saved passages](parallelreading.md) serve a reader who needs to keep both.
A [current release in one catalogue][current] is a separate decision.

**What would change this recommendation?** A publisher could explicitly link
A’s third occurrence to B’s fourth, binding both release identities. That would
justify offering the ship directly. Verify a second example where B splits that
chapter across two parts. A one-to-many link still requires a choice. Even a
one-to-one link would need independent passage evidence before restoring an
offset. Desktop restart, installed clients and live account synchronization
remain outside this Web example.

[illustrated]: https://weread.qq.com/web/reader/66b32a40813aba3e7g018a3fk8f132430178f14e45fce0f7
[complete]: https://weread.qq.com/web/reader/87b32c707187836c87b1b12
[destination]: https://weread.qq.com/web/reader/87b32c707187836c87b1b12ka1d325c032f0a1d33d0deae
[release]: https://github.com/refgd/legado/releases/tag/3.26.062203
[license]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/LICENSE
[save]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/read/ReadBookViewModel.kt#L442-L450
[change]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/ui/book/read/ReadBookViewModel.kt#L315-L328
[migrate]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/data/entities/Book.kt#L400-L419
[match]: https://github.com/refgd/legado/blob/accef33f047d6b3236a9e4291fec4fee2a575fbb/app/src/main/java/io/legado/app/help/book/BookHelp.kt#L604-L651
[link]: ../../../apps/web/src/books/reader/subject-contents-model.ts
[return]: ../../../apps/web/src/books/reader/checkpoint.tsx
[current]: ../../../apps/web/src/books/reader/current-placement.ts
