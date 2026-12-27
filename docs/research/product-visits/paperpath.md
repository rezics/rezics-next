# Can two papers lead back to the same disputed result?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#research-a-claim)

**Use Research to check what a particular public revision actually references.** Keep a
literature search tool when the task is to discover work outside those references. Two
reports can both rely on the same review. That does not give the underlying result two
independent measurements.

## Follow the number

A river plan predicts a 12% drop in peak flow. A risk assessment mentions a correction.
Start [Research](../../../apps/web/src/routes/knowledge/research.tsx) from either public
reading with **Compare sources** and add the other link. Both cite the same estimate in a
regional review. The citations occur on different blocks and have different implications.

1. **Trace references** brings their common destination to the top. Check both citing
   passages. The source title opens that exact attachment in context. A missing target
   remains visible beside its origin. An unidentified target cannot increase the shared count.
2. **Read reference** opens the review without spending a comparison slot. It points to
   two papers with the same title and the same block name. Follow the first revision. The
   published result says 12% and excludes zero. Return to the review and follow the other
   revision. The corrected result says 2% and includes zero. The review alone could not
   establish which figure a reader saw.
3. Add the correction if it matters to this comparison. The review does not come along.
   Alternatively return to the original two reports. The claim, notes and judgments stay in
   their [existing workspace](claimbook.md). A public link carries only reviewed selections.
   Another reader can retrace accessible references but cannot resume this visit's search.

This example uses [constructed Web records](../../../apps/web/src/kernel/fake/knowledge-reference-trail.ts).
The following observations come from public product guides and source, without using an
account or testing a competitor's database coverage.

## Which connections count?

| Public operation | What it establishes | Choice for this reader |
| --- | --- | --- |
| In [Litmaps](https://docs.litmaps.com/en/articles/11128319-make-a-litmap-with-an-article-s-references), choose an article and open References beneath its title. Citations opens a separate map in the other direction. | A direct list has a direction. The [search algorithms](https://docs.litmaps.com/en/articles/9029858-search-algorithms-in-litmaps) also use wider connectivity across inputs and can recommend by authors or similar text. | Group outgoing exact destinations across the selected revisions. Keep the authored role beside the citing block. No inference from proximity, similar titles or later publication dates. |
| [ResearchRabbit](https://learn.researchrabbit.ai/en/articles/12454543-how-to-search-from-a-paper-s-references-earlier-work-in-researchrabbit) distinguishes one paper's Refs from growing the main map using all seed references. | A [Rabbit-hole](https://learn.researchrabbit.ai/en/articles/18440185-what-is-a-rabbit-hole-in-researchrabbit) can lead to another. The reader can merge selected finds into a chosen search. [Search history](https://learn.researchrabbit.ai/en/articles/18442098-how-to-find-your-past-searches-search-history) saves the branches too. | Keep exploration separate from assessment. Choose one pin to add. Use local back steps with fresh admission. Saving even an old title or a trail of interests would need a separate history decision. |

I also traced Zotero [7.0.15 RelatedBox](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/elements/relatedBox.js#L1-L23)
(AGPL-3.0-or-later). This is a library relationship editor, not a citation index.
[Notification and rendering](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/elements/relatedBox.js#L58-L139)
resolve related keys within the item's library, respond to changes and deletion, filter
missing records, sort by display title and open by ID. [Adding a relationship](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/elements/relatedBox.js#L155-L190)
restricts selection by library and writes both directions in a transaction. Identity before
display order transfers well. Dropping missing records would conceal a gap in this argument.
Making references reciprocal would falsely attribute the river plan to the earlier paper.

## When to switch tools

Suppose the regional review cites only the original result and the correction cites that
original. The two selected reports still converge on the review. Even after opening every
outgoing reference, the reader may never see the correction. Start with the original in a
[later-work search](https://learn.researchrabbit.ai/en/articles/12454547-how-to-explore-a-paper-s-citations-later-work-in-researchrabbit)
to look for a separately published notice. If the publisher instead selected another version
of the same Knowledge document, add the original and use **Check versions and review**.
Neither a changed selection nor an unavailable target establishes a retraction.

The [Web examples](../../../apps/web/src/stories/content/knowledge/reference-trail.stories.tsx)
also distinguish an interrupted read from a lost target. Retry the interruption. After loss,
return to the citing revision to see what it now discloses. The remaining link can still
be read. A missing reference, a link to a live document and an outgoing list with no exact
pins are different limits on the available evidence.
