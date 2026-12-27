# Can an editor get the same two chapters after the outline changes?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#reuse-a-selection)

**Use Studio for an occasional private excerpt that the author can review again.**
Keep the source chapters in the Book. Give the writer a small selection file and
give the editor the actual proof. The file reveals private headings and version
identifiers. It cannot reopen the Book or confer any access.

## What should survive a second compile?

I read public help, a user discussion and the source below. I did not run the
commercial editors or upload a manuscript.

- In [Scrivener 3 for Mac, §23.4.1](https://www.literatureandlatte.com/docs/Scrivener_Manual-Mac.pdf#page=578),
  the writer selects the group for Compile in Contents. A collection and the
  current selection are separate choices. Project settings survive a compile.
  A [Windows writer’s example](https://forum.literatureandlatte.com/t/sharing-a-collection/140127)
  asks for finished sections in a chosen order. The reply distinguishes a flat
  collection from the document hierarchy that section types can produce.
  Studio can preserve sequence without editing the outline. It has no equivalent
  section designer, so a custom sequence leaves out part headings.
- [Reedsy’s writing guide](https://reedsy.com/studio/resources/book-writing-software-faq/)
  describes dragging chapters in the manuscript sidebar. Its
  [formatting help](https://reedsy.com/faq/studio-app/common-questions/formatting-options)
  distinguishes front matter switches from hiding chapter numbers during export.
  [Exports](https://reedsy.com/faq/studio-app/export-options/export-book) delivers
  chosen formats together by email. These pages do not establish how to
  remember an independent selection after insertion. Here the writer must
  be able to compare the same two numbered passages in several formats
  without reordering the source, inviting the editor or addressing an email.
- In [novelWriter’s build settings](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/manuscript/buildsettings.py#L441-L540)
  ([GPL-3.0-or-later](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/LICENSE.md)),
  item handles carry explicit inclusion and exclusion decisions alongside
  filters. The [builder](https://github.com/saga-soft/novelWriter/blob/768781ba310bfe3c42a01a7806589695ccabe0a4/novelwriter/manuscript/docbuild.py#L110-L121)
  can queue allowed items from the project tree. An active new chapter could
  satisfy a filter the author chose last week. That is useful for a rolling
  draft. For a private sample, record only the intended occurrences.
- [mdBook 0.4.52](https://github.com/rust-lang/mdBook/blob/v0.4.52/src/book/summary.rs#L250-L282)
  ([MPL-2.0](https://github.com/rust-lang/mdBook/blob/v0.4.52/LICENSE)) rejects
  a repeated file location even inside nested summary entries. A
  [link label and its location](https://github.com/rust-lang/mdBook/blob/v0.4.52/src/book/summary.rs#L371-L389)
  have different jobs. In Studio two placements may share both their label
  and document. Reject duplicates of the placement itself.

## Follow a sample through revision

In the [Studio examples](../../../apps/web/src/stories/content/studio/studio-manuscript-export.stories.tsx),
resume *The Last Ferry*. Choose **Chapter drafts → Export & print**, prepare
12–14 and uncheck 13. Save the selection and download the text. Close the Book.
In the return example a third *The night watch* takes slot 12. Slot 14 now
contains the unfinished confrontation. Reusing the two numbers would deliver
**both wrong chapters**.

Read the current outline and open the file. Former 12 is now 13, and former 14,
*Salt on the windows*, is now 15, *The name in the glass*. Check the prose and
apply both matches. The [job](../../../apps/web/src/studio/manuscript-export-job.ts)
already owns the opening and exact pinned bodies. The file can propose only
rows in that review. If the writer repeats the old 12–14 range, 15 cannot
match. Cancel and widen the scope. The cost is preparing that wider scope
before comparison, even for a two-chapter file.

An editor wants the glass passage first. Move it to position one in the copy.
Look for the writing on the window before the purser’s list in the text,
[paper](pageproof.md) and [ebook](proofbook.md). The opening remains first.
Save a second selection to keep both orders available.

## What reached the reader?

I used a synthetic Book in local Web Studio at 1,280 and 390 CSS pixels.
I opened the selection from the first visit in a fresh review. Searching for
*night watch* showed all three unchecked. The two current headings appeared
in the downloaded text in outline order. After saving and reopening the
reversed selection, I read 15 before 13 in the downloaded text and in the
EPUB navigation and chapter files. Chromium placed the glass passage on
page two and the list on page three of the PDF. Neither the unfinished note
nor the new interlude appeared. This covers one browser with emulated phone
input and its print layout. It cannot establish physical printer behaviour.

In a separate pass I resumed an interrupted read and included the last chapter.
That placement moved from 21 to 22 and received a new version. Its suggestion
was unchecked until I read the new ending and included it. A different Book
identifier and duplicate placement were rejected. A concurrent outline swap
stopped saving the selection until a fresh review.

## When would the decision change?

Suppose 15 is the closing argument of *Winter service* and its heading only
makes sense under that part. The editor wants 15, a chapter from *Spring*,
then 13 under *Winter service* again. Preserving the original heading once
would put 13 under the wrong season. A flat list loses that context too.
Use a tool with explicit output sections or build a separate edition.
A recurring release that automatically picks up newly approved chapters also
needs its own approval rules. A private selection cannot represent that policy.
