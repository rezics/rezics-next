# Can Studio prepare a private copy for a first reader?

[Current contract](../../../apps/web/src/studio/manuscript-workspace.md#prepare-a-reading-copy)

**Use Studio for a one-off plain-text reading copy of a placed manuscript.** Keep a
separate compilation tool when a writer needs reusable editions, press-ready layout or a
selection of research notes. The decisive question for this visit is whether a writer
can take chapters 12 and 14 together and withhold 13 without editing the Book.

## What the other tools put in the writer’s hands

I read these public instructions and source files. I did not sign in, submit an export
or run a competitor’s application.

- [Reedsy Studio’s export guide](https://reedsy.com/faq/studio-app/export-options/export-book)
  starts at the Bookshelf. Manage a book, open Exports, choose formats and options, then
  request the book. The ZIP arrives by email. This is a useful separation from writing.
  Its [formatting guide](https://reedsy.com/faq/studio-app/common-questions/formatting-options)
  shows why output matters. The same notes can fall at page ends in print and chapter
  ends in an ebook. These guides alone do not establish how a writer could exclude one
  middle chapter. Studio here keeps the Book entry and makes the private file locally.
- [Literature & Latte’s guide to compiling a character arc](https://www.literatureandlatte.com/blog/compile-multiple-timelines-or-point-of-view-character-arcs-in-your-scrivener-projects)
  describes checking individual files in Scrivener or applying a label, status,
  collection or current-selection filter. A saved search collection automatically
  picks up matching files. That saves time when checking several voices repeatedly.
  A [support discussion](https://forum.literatureandlatte.com/t/compile-not-including-all-of-the-documents-ive-selected/124667)
  illustrates the diagnostic problem when a group, individual checks and an active filter
  all affect output. One discussion cannot establish how often this happens.
  Here the range sets the input. Search and sorting change only the view. Checked
  occurrences determine membership and the outline supplies the default order.
- [novelWriter’s build guide](https://novelwriter.io/docs/user_interface/manuscript.html)
  describes saved builds, preview navigation, counts taken after formatting and an item
  tree with explicit overrides. I inspected
  [buildsettings.py at v26.3](https://github.com/saga-soft/novelWriter/blob/v26.3/novelwriter/manuscript/buildsettings.py)
  ([GPL-3.0-or-later](https://github.com/saga-soft/novelWriter/blob/v26.3/LICENSE.md)).
  The inclusion and exclusion sets use item handles. Resetting an override removes both
  entries. The filter resolves skipped items before overrides and serializes the two
  sets with the build. That supports repeated work in one project. An outline position
  in REZICS can refer to a different revision tomorrow. Carrying the same numbered
  choices forward could disclose a chapter the writer never reviewed.

## Follow the copy

1. **Resume draft** can return an unplaced translation. Check its saved text or stay in
   the editor if changes are pending. Open **Chapter drafts** or the original Book and
   choose **Export & print**. A document list follows recent changes. The
   [export reader](../../../apps/web/src/studio/manuscript-export-job.ts) follows the
   author’s outline and verifies the pinned sources. Saving alone cannot change that order.
2. Set the byline and optional chapter language. Inspect the whole outline or a range.
   In the [private Book example](../../../apps/web/src/stories/content/studio/studio-manuscript-export.stories.tsx),
   **Shortest first** surfaces the four-word reminder in chapter 13. Open both copies of
   *The night watch*. Chapter 5 contains a scene. Uncheck 13. A short piece may be a
   deliberate interlude, so length never makes this choice automatically.
3. Search for another chapter and check the total. **Preview .txt** uses the
   [actual file contents](../../../apps/web/src/studio/manuscript-export-text.ts).
   The opening remains, chapter 14 follows 12 and the empty *Interlude at the quay*
   heading disappears. The omitted chapter has no credit line. Check the ending and the revision notes. **Change selection** returns to the
   filtered list. Closing discards these decisions.
4. **Download .txt** checks the Book again. A new outline requires another review.
   A completed download stays on the device. Sending the file, changing the outline
   and [publishing a release](../../../apps/web/src/studio/release.md) are separate decisions.

## Where the recommendation changes

Suppose chapter 13 is revised, translated and moved before chapter 5 each Friday.
An editor wants the same two language editions regenerated with stable pagination,
illustrations and back matter. This writer must inspect both selections again, check
the opening’s language separately and supply media outside the text file. A saved
build with explicit per-document rules and a layout preview is the stronger choice.
For another private pass, a [saved selection](outlineproof.md) can now suggest
the same occurrences, subject to review of the current pins and order.

For a private print run, [compare the physical pages](pageproof.md) using the same selection.

The [operation limits](../../../apps/web/src/studio/manuscript-contract.md#export-cost-and-authority)
apply before individual exclusions. A large draft can require a smaller initial range.
A discussion source, withheld placement or unsupported passage cannot be silently
converted into text. The mounted samples exercise synthetic private data. They give
no evidence of live account access, print fidelity or production throughput.
