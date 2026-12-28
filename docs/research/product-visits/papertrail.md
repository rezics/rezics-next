# Did the review cite the result I am reading?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#research-a-claim)

**Start with the publication that made the claim.** If a DOI and two local papers
share a title, check the external record and the local [publication details](paperlookup.md).
Then follow the exact local reference. A title can survive a change to the result.
So can the name of the paragraph.

## A correction and a misleading shortcut

In the [river example](../../../apps/web/src/kernel/fake/knowledge-reference-trail.ts)
a plan and a flood assessment both cite a regional review. It cites two versions of
one study. The October result says peak flow fell by 12% and the interval excludes zero.
The November correction says 2% and the interval includes zero. Both blocks are named
`result`. A scholar who opens the current study and keeps only its DOI loses the
distinction needed to check the plan.

In [Research](../../../apps/web/src/routes/knowledge/research.tsx), start with the two
reports and [follow their shared reference](paperpath.md). From the review, open
the October result. **Compare citation** brings the review’s exact passage back
beside the original and checks the current publication. In this example the
review’s passage mentions removal of duplicate readings. That gives a reason
to investigate the correction. Only the second reference in the review establishes
that the review actually cites the November version.

**Add both sources** keeps the review passage and October result. With the two
reports first, the review is now [3]. From it, **[3] Cites [4]** goes to the
October result. From [4] the same relationship goes back to [3]. No direct link
connects the plan to [4]. Change [4] to the whole paper and the passage link no
longer applies. Choose the original passage again to recover it.

The distinction also matters when access changes. Suppose both papers still open
but the review no longer discloses its first reference between comparison and
addition. Checking the two URLs separately would admit an unsupported pair.
[Rechecking the attachment and role](../../../apps/web/src/knowledge/research/citation-check.ts)
prevents the paired addition. A reader can still assess the papers individually.
Neither disappearance nor a different current version establishes retraction.
Check a published notice separately.

## What other tools make visible

| Question | Public evidence | Implication |
| --- | --- | --- |
| Which way does the arrow point? | [ResearchRabbit’s map guide](https://learn.researchrabbit.ai/en/articles/17309356-how-to-read-the-citation-map-in-researchrabbit) places older and newer work along a timeline. Citation arrows run from citing to cited work. The [ranking guide](https://learn.researchrabbit.ai/en/articles/12454660-how-researchrabbit-builds-and-ranks-your-map) includes work a step beyond the immediate neighbours. | Read the arrow independently of date, discovery order and the direction the reader is travelling. Even when the study is added first, the review still cites it. |
| Does seeing two papers together prove a citation? | The [Litmaps visualization guide](https://docs.litmaps.com/en/articles/9181490-use-and-edit-litmaps-visualization) shows a suggestion with no direct connection and offers other views including co-citation. | Useful for finding a missing third paper. In a claim review, sharing a neighbour or appearing beside a search result cannot justify a link. |
| What did the citing author use? | [Semantic Scholar’s citation intent](https://www.semanticscholar.org/faq/citation-intent) distinguishes background, methods and extensions of results when full text is available. | Read the authored role and passage together. A reference to a method can justify examining a study without endorsing its result. A reader’s assessment remains separate. |

Zotero’s [7.0.15 relations module](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/relations.js#L1-L38)
(AGPL-3.0-or-later) distinguishes ordinary relations, identity and replacement.
Its [registration and removal](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/relations.js#L73-L116)
maintain lookups by object and predicate. A [reverse lookup](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/relations.js#L119-L170)
can preserve the predicate with the subject. That is the useful distinction for
returning from [4] to [3]. The return action need not create a reciprocal citation.
Four selections fit a direct inspection of the disclosed references on each visit.
There is no persistent reverse index of readers’ selections.

## When the trail ends

Suppose the correction is a separate paper citing the original and the review
only mentions October. Following every outgoing reference from the review
can still miss November. Search for [later citations in ResearchRabbit](https://learn.researchrabbit.ai/en/articles/12454547-how-to-explore-a-paper-s-citations-later-work-in-researchrabbit)
or [switch direction in Litmaps](https://docs.litmaps.com/en/articles/11128319-make-a-litmap-with-an-article-s-references)
and verify the notice with the publisher. A local current-version check can
only find a publication of the same document. A discovered notice needs its
own public address to join the comparison.

This comparison covers public product guides and the indicated source revision. The walkthrough uses constructed REZICS publications.
It does not measure provider coverage, citation classification accuracy or signed-in
workflows in those products.
