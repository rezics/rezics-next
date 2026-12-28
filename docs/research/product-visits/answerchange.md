# Can I still cite this printing’s accepted answer?

[Current contract](../../../apps/web/src/threads/exact-revision-lifetime.md#compare-a-reply)

A reader checks whether the 356 pages in a hardback include a folded map. The answer they opened
says “includes”. The edited reply says “excludes”. The ISBN, total and publisher’s link stay the same.
The decision might still point at the first text. Read the words and check the decision separately.

## Choosing the two sides

As a guest I opened the edit indicator on the [Discourse Meta wiki guide](https://meta.discourse.org/t/editing-and-creating-wiki-posts/30801).
History showed an editor, date, rich and raw content choices, unified and side-by-side layouts and
first, previous, next and last controls. At 40 → 41 of 41 it withheld the edit because part of the
history was hidden. A visible version number alone did not entitle me to a diff.

The [v3.4.0 history component](https://github.com/discourse/discourse/blob/v3.4.0/app/assets/javascripts/discourse/app/components/modal/history.js#L22-L64)
defaults to inline on mobile and side by side elsewhere. The
[serializer](https://github.com/discourse/discourse/blob/v3.4.0/app/serializers/post_revision_serializer.rb#L110-L124)
offers rich and Markdown comparisons ([GPL](https://github.com/discourse/discourse/blob/v3.4.0/LICENSE.txt)).
That source is a versioned precedent, independent of the live deployment. Switching to raw content
helps an editor investigate markup. A reader citing this answer needs the two disclosed sentences,
with enough context to see which one they can quote. A raw source view could expose spoilers.

BookStack v25.07 ([MIT](https://github.com/BookStackApp/BookStack/blob/v25.07/LICENSE)) puts revision
numbers, authors, dates and change notes together in its
[revision list](https://github.com/BookStackApp/BookStack/blob/v25.07/resources/views/pages/revisions.blade.php#L19-L56).
Its [changes action](https://github.com/BookStackApp/BookStack/blob/v25.07/app/Entities/Controllers/PageRevisionController.php#L89-L115)
gets the predecessor and compares HTML. This is useful for reviewing one contribution. Consider a
second edit tomorrow that fixes a comma in paragraph 2. The latest adjacent comparison would show
that comma and miss the reversal in paragraph 27. Keep the left side fixed to the cited revision,
even if several revisions intervene. This is a source review of BookStack, without a signed-in visit.

## Where the comparison belongs

In the routed Edition Questions reader, the accepted link led to the immutable post, credit,
licence and printing return. The separate thread action led to the edited reply. The thread’s opening
alone supplies the original reader’s different-version hint. The
[history reader](../../../apps/web/src/threads/post-history-current-comparison.tsx) already opens
an admitted pair with whole documents and compares distinct link addresses. A shared address
produces no link change. The [correction reader](../../../apps/web/src/threads/reply-evidence.ts)
checks linked subjects and disclosure before carrying evidence to a proposal. A reader deciding what
to quote should have to start neither a proposal nor a search through older pages.

The [publication reader](../../../apps/web/src/knowledge/public-comparison.tsx) follows a saved
identity through insertions and moves. Reuse its block matcher and the
[manuscript reader’s bounded word highlighting](../../../apps/web/src/studio/manuscript-text-diff.tsx).
In the exact reply reader, keep comparison beside the existing byline and licence. Show one pair of
excerpts at a time and stack the recorded one first on narrow screens. Underline the changed words.
Keep both exact links available without changing the original citation or consuming the return.

An inserted paragraph can move a passage without changing its words. Pair by block ID, keep the
saved position on each side and show a one-sided passage when an ID disappears. Recreated blocks
can therefore take more steps to inspect. A change to a destination, formatting or illustration alone
can leave visible wording identical. Keep the links to the originals and scope the match accordingly.

## Cost and authority

Only the reader’s action pays for current reply discovery, fresh admission of both pins and a
separate [decision read](../../../services/kernel/src/content/reviews-contract.md). The
[document limit](../../../services/kernel/src/content/contract/bounds.ts) bounds each source at 2 MiB.
The index and visible-text comparisons scale linearly with the two documents. Only the chosen
passage pays for word alignment, with a cap of 65,536 cells. This still costs a document read for
current address discovery. There is no history walk, polling or stored comparison. These reads are separate observations. The reader can check again before
quoting. The selected revision may be old, the selected answer may now be a different post, and a
reader may lack access to the choice. None of those cases can redirect the right side. Ordinary
readers cannot infer a withdrawal from an empty answer. A matching writer observation can distinguish
a cleared selection from one whose contents are concealed. It supplies no extra content to compare.

## Reading the example

In the [routed Edition answer examples](../../../apps/web/src/stories/subjects/community/edition-answer.stories.tsx),
open the accepted answer for the English hardback. **Compare with current reply** goes straight to block
27 of a 32-paragraph answer. In the first phone pass, both words were visible but the fixed navigation
covered part of **Check again**. Bring the whole comparison into view when it fits. Keep the decision
and difference count first for a longer passage. Tabbing from that summary reaches the recorded and
current links in that order. Closing returns focus to the same control. Browser Back from the open
comparison restored the accepted link in the same printing’s oldest-first list.

Use the writer example to change the selection on successive reads. In the withdrawal example,
the same action removes the original text, paired excerpts and citation controls. Keep the route to
Questions available. In the spoiler example, changing only the ending behind the reveal control left
visible text and order equal. Neither ending appeared in the comparison.

These observations use synthetic routed responses. They cannot establish live
replication timing, simultaneous edit ordering or permissions for another account.
