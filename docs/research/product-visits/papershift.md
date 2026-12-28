# Which source changes the conclusion?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#review-publication-changes-in-a-project)

A researcher reopens a saved comparison of four wetland studies. Her question is whether
restoration lowers summer peak flow by at least 10%. Source 2 originally reported 12%.
The paragraph now reports 2% after duplicate readings were removed. The other three
publications are still current. Should she change the claim, the citation or both?

## When to ask for a decision

I read [Zotero’s description of retracted item notifications](https://www.zotero.org/blog/retracted-item-notifications/).
Its items list flags a record, the item pane gives details, and refreshing citations
can warn about work cited earlier. That last step matters to someone returning to
a draft. A library-wide warning alone would leave her to find which sentence depends
on the result.

In [Zotero 7.0.15](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/retractions.js#L1-L18)
(AGPL-3.0-or-later), I inspected the [item flag and citation warning logic](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/retractions.js#L113-L158).
Hiding a retraction and suppressing future citation warnings set different flags
for one item. The latter leaves the retraction visible. This is a useful distinction
between the state of a source and a choice about its use. I read the released code
and public guidance without running Zotero.

[Crossref’s version guidance](https://www.crossref.org/documentation/principles-practices/best-practices/versioning/)
distinguishes a preprint from an accepted version and describes a separate notice
for significant changes. A publication, its correction notice and a revised work can
each have an identifier. A change of current selection alone establishes none of
the editorial reasons behind it. Research can compare two admitted versions of one
document. It has no basis for issuing a retraction warning or treating the most
recently dated item with a similar title as the replacement.

## Follow the finding through the project

[Local projects](researchprojects.md) already recover the pin, conclusion and earlier
reason. [Single-source replacement](newfinding.md) already checks the correction.
On the original four-source page I could compare the two percentages during output
review, but the judgments were read-only there. Switching one source returned me to
four editors with the version checks gone. To replace a missing paragraph I would
have had to save a whole document first.

The [project review](../../../apps/web/src/knowledge/research/project-review.tsx)
keeps the four decisions together. Source 2 opens first with the exact readings,
the previous assessment and its reason. The researcher can keep the old citation,
or inspect the candidate, choose its result paragraph and verify the switch.
Only the second position changes. She can mark it **Challenges**, explain the
duplicate readings, consider the other three sources, and revisit her conclusion
with the judgments in sight. A fresh source review precedes notebook handoff.

**Reverse the question.** Suppose the claim is that the October report originally
met the 10% threshold. Keep October’s passage and its reason. Citing November’s 2%
would answer a different question. To document the correction too, use a free place
or save a separate comparison. Neither keeping nor switching suppresses a future
check. Local writing and selected links persist. Checked publication text and the
review marks expire with the review.
