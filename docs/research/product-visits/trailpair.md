# Can I check a citation without dismantling my comparison?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#research-a-claim)

**Keep the working comparison open.** When a citation needs a closer look,
open just its two endpoints in a second Research tab. Use this for checking
an exact reference. For a lasting record of the whole search, use a tool
that saves branches.

## Keep four sources, investigate two

I am checking two reports against observations from two monitoring stations.
All four selections matter to my claim. The reports cite a regional review.
That review cites two versions of a study with the same title and the same
passage name. I want to know what the review said about the October result
before discussing the November correction.

In the [constructed river records](../../../apps/web/src/kernel/fake/knowledge-reference-trail.ts),
the second page of references has the fifth station. Add that station and the
second station to the two reports. Open **Trace references** again. Follow the
regional review, then **Read reference** for the revision ending in 000404.
**Compare citation** shows the original 12% result, the current 2% result
and the review’s explanation of the revision.

1. Under the review passage, check that the role points to 000404 and the
   block is `result`. Choose **Check pair separately**. That checks the actual
   referring attachment, which can differ from where you entered the review.
2. **Open pair in a new tab** puts the review’s `estimate` first and the
   October `result` second. Follow **[1] Cites [2]** from either selection.
   **Check versions and review** can show the November result alongside
   the October one. It has no place in the pair unless chosen separately.
3. Return to the first tab. The review, inspection and four selections are
   still there. Back returns to the October choice in the review’s references.
   Use **Back to comparison** when finished with the trail.

## A case where two valid addresses are insufficient

If the review stops disclosing the October citation while I am reading,
the October study may still open on its own. Both addresses can pass their
individual checks. Substituting the current publication would even produce
a plausible-looking citation because the review also cites November.
[Checking the directed relationship](../../../apps/web/src/knowledge/research/citation-context.tsx)
requires the original role, referring attachment and exact destination.
The reader can go back and investigate November deliberately.

The [ordinary Research link](../../../apps/web/src/knowledge/research/evidence.ts)
holds two public addresses, including their revision, digest, publication and
optional block. It carries neither an assertion that one source cites the
other nor a copy of the researcher’s reasoning. The new reader derives the
relationship again. If a source disappears after the check, this link cannot
serve as an archive of the old evidence.

## How other tools separate a branch

[ResearchRabbit’s Rabbit-hole guide](https://learn.researchrabbit.ai/en/articles/18440185-what-is-a-rabbit-hole-in-researchrabbit)
allows a reader to open a paper’s references or citing papers in another
tab within the search, leaving the base map in place. That is a stronger
choice for exploring beyond one link. In Research the question is narrower.
A single authored reference sets the direction, even if the reader starts
with the cited paper.

[Sharing a Litmap](https://docs.litmaps.com/en/articles/10108900-how-to-share-a-litmap)
lets a viewer explore a map without an account. The link includes saved
articles and excludes suggestions. A visible candidate and a deliberately
selected item have different consequences. Here the correction can be
visible while only the cited version travels with the referring passage.

In Zotero [7.0.15](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/zoteroPane.js#L1-L21)
(AGPL-3.0-or-later), [selectItems](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/zoteroPane.js#L2991-L3026)
accepts item IDs, asks the collection view to select them and focuses the
items pane on success. [Opening an attachment](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/zoteroPane.js#L4987-L4996)
passes the reading location separately from the choice of window.
For this visit the block belongs in each address and the tab choice belongs
to the reader. A title cannot identify the destination.

These observations use public guides and the cited source version. The
example uses simulated Web publications. It does not compare provider coverage
or depend on a signed-in session with an external product.
