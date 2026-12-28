# Which page count changed in the accepted reply?

[Current contract](../../../apps/web/src/threads/exact-revision-lifetime.md#find-a-passage-in-the-comparison)

A librarian has two copies of the English hardback. A reply lists the supplier’s count first and
the library’s count much later in the same paragraph. On the second printing the supplier changed
348 to 350. The library changed 352 to 356. Quoting the first change would answer the wrong question.

## Follow the words

[Firefox Find](https://support.mozilla.org/en-US/kb/search-contents-current-page-text-or-links)
describes a highlighted occurrence, its position among all matches, previous and next controls,
and Escape to dismiss. This is most useful when the words already appear on the page. In the
[recorded reply](answerchange.md), the body under the comparison is the old version. Browser find
can locate 352 there even while the comparison displays a different passage. The 356 on the other
side might be absent from the rendered page altogether. Keep native find intact and give the open
comparison its own explicit search over both admitted texts.

[GitHub’s review guide](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/reviewing-proposed-changes-in-a-pull-request)
separates getting to a file from inspecting the diff in a split or unified view. Likewise, locating
a block and locating an edit inside that block are different steps. The [publication reader](../../../apps/web/src/knowledge/public-comparison.tsx)
already pairs saved blocks and navigates between differences. In a reply with 40 changed paragraphs,
the 27th such step still leaves a reader hundreds of characters short of the second count. Even a
list of every changed paragraph would repeat that problem on a phone.

These are observations from the product guides. For implementation evidence, the
[CodeMirror search package at 6.5.6](https://github.com/codemirror/search/blob/6.5.6/src/search.ts#L199-L240)
([MIT](https://github.com/codemirror/search/blob/6.5.6/LICENSE)) wraps a cursor for the next occurrence,
searches backward by scanning chunks and bounds the number of saved ranges in its all-results path.
Its cursor can handle overlapping matches. Here an occurrence consumes the literal phrase once and
each revision has its own countable occurrences. Borrow the [chapter reader’s](../../../apps/web/src/books/reader/chapter-find-text.ts)
sparse checkpoints. A deliberate submission can scan the bounded pair once without retaining a range
or a DOM node per letter. The chapter reader can use a live rendered document. Reply comparison has
a stricter source, the visible text projection before any spoiler reveal.

## Read the corresponding passage

The same phrase “count in the” occurs twice on each side. Stepping through four hits should make
the active side unmistakable. Searching **356** is a harder test. Only the current revision matches,
but a librarian also needs the old 352. Filter neither column away. Use the existing bounded
[manuscript word alignment](../../../apps/web/src/studio/manuscript-text-diff.tsx) to carry the
location to the other side. Emphasize the active match separately from the underlined changes. Keep
the exact links, authorship, decision at check time and original Questions return. Offer an explicit
jump into that block’s edit controls. Escape from search keeps the previous comparison position.

The alternative of following the same character offset fails when an earlier insertion pushes the
second count down the paragraph. If the alignment budget runs out, show a nearby passage only with a
unique shared text anchor beside the hit. Leave an unresolved counterpart unpaired. The reader can
still open the exact side. This costs some missed comparisons after heavy rewriting and avoids
presenting unrelated numbers as an established correction.

## Routed observations

In the [Edition answer examples](../../../apps/web/src/stories/subjects/community/edition-answer.stories.tsx)
the English hardback led from Questions to a recorded revision with its own byline. The original
comparison showed one excerpt per changed block. In the first search pass, Enter found 356 in
block 27 beside 352. The recorded and current links kept different revision IDs on the same post.
Closing search returned to the initial difference, which left 26 steps to inspect the edits again.
That observation led to **Show edits in this block** alongside a match.

A second example changed only a concealed ending. The comparison reported equal visible wording.
The concealed phrase had no hits. The shared ISBN still had two, one per side. This distinguishes
searching the complete visible comparison from searching either all document text or changed text
alone. The fixtures use synthetic responses on the actual reader routes. They establish neither
production timings nor disclosure for a different reader.

With keyboard and touch, **Show edits in this block** reached edit 2 of 2 in difference 27 of 40.
Previous edit brought the supplier’s figures into view and next edit returned to the library’s.
Shift+Enter from the first of 471 single-letter hits wrapped to the last. In the long index of
leaves, a mixed-case search reached occurrence 70 of 88. Searching “stamped on the spine” in that
index showed the recorded “embossed” in context with a warning about the word alignment limit.
Neither the link destination nor the ellipsis added by the excerpt was searchable.

Using **Check again** while reading the second count removed both excerpts and their links when
the recorded revision became unavailable. Focus moved to the notice. Questions still returned to
the same printing. A separate close and reopen also required a new read.
