# Which version supports the sentence in my draft?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#research-a-claim)

**Start in Research when you have the public REZICS address or can identify the
paper among a Subject’s publications.** Use the original archive to check an
external version. Use a reference manager when the goal is to build a library
from identifiers. A DOI alone cannot select a published Knowledge revision.

## A number that changes the answer

I opened [1706.03762v1](https://arxiv.org/abs/1706.03762v1) on arXiv and followed
the latest-version link to [v7](https://arxiv.org/abs/1706.03762v7). Each page
showed the same title and DOI, its own versioned citation, the unversioned
identifier and the submission history. In the English-to-French result in the
abstract, the first page reported **41.0** BLEU and the second **41.8**.

Suppose a scholar writes that the first submission reported 41.8. Resolving
the title or reading the latest abstract could seem to confirm the claim.
Opening v1 reverses the judgment. Keep the suffix in the link and check both
readings. This example uses the public abstracts. It says nothing about the
cause of the change or whether REZICS indexes either version.

## What a lookup buys

| Evidence inspected | Operation and result | Decision for Research |
| --- | --- | --- |
| [Crossref record for 10.1038/nature12373](https://api.crossref.org/works/10.1038/nature12373) | The public response identified a journal article on thermometry, issued 31 July 2013, with publisher links carrying version and intended-use information. I read the metadata only. | An identifier can help check the work. A publisher link confers no reading permission here. |
| [Crossref REST documentation](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) and [update policy](https://www.crossref.org/documentation/crossmark/version-control-corrections-and-retractions/) | Looking up one registered work differs from querying by words. An editorial notice can have a separate DOI and point back to the work. | Inspect a separately published correction on its own merits. Neither a later date nor an absent record establishes a correction. |
| [Zotero’s Add Item by Identifier](https://www.zotero.org/support/adding_items_to_zotero#add_item_by_identifier) | Its instructions accept several identifiers at once and name the metadata providers used for DOI and arXiv. | Keep the single paste action. Stop before adding evidence, so a reader can distinguish the requested text from a revised argument. |

I traced [Zotero 7.0.15 lookup.js](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/lookup.js)
(AGPL-3.0-or-later). The panel distinguishes no recognized identifier from
a search that returns no items. It chooses a library and collection, tries
translators and can continue after an individual lookup fails. A successful
addition closes the panel and returns focus to the item tree. That is source
inspection, without running a library import. Here a successful read leaves
the draft untouched. Only an explicit addition returns focus to a new source.
Partial batch success would make it too easy to miss the one dissenting paper.

## Repeat with two studies of flooding

The [Web example](../../../apps/web/src/stories/content/knowledge/paper-lookup.stories.tsx)
uses invented publications. Start with the 12% result and write a claim.
Choose **Inspect source** with a DOI or versioned arXiv ID. Check the displayed
external address before opening a separate tab. The [clipper](../../../packages/web-clipper/src/sources.ts)
recognizes such clues too. Neither that recognition nor the
[Subject index](../../../services/kernel/src/search/docs/documents.md#current-public-knowledge-by-subject)
connects them to a Knowledge revision. With Search access, look up the relevant Subject.
Otherwise start from the public note address or document ID.

1. The newest paper under Wetland restoration has the expected title. Its six
   coastal sites concern flood duration. Close inspection. Keep the draft and
   the list position. **More** reaches a second page and a different document
   with the same title, covering 42 stations and peak flow.
2. Paste the original passage link to check the revision relationship. The
   corrected result at the same block reports 2% and includes zero in the
   interval. Add that passage. A missing block requires an explicit new choice.
   A failed exact read never substitutes the current selection. An interrupted
   read can be retried without using a comparison slot.
3. **Check versions and review** checks the selected publications again. The
   reader can share the two public pins or take the assessments and conclusion
   into an unsaved private note. Neither path carries the external query.

If the only evidence is a DOI and a same-title result, keep the claim open.
A reviewed mapping from an external version to an admitted publication would
change that recommendation. A title index alone would still select the
coastal study first.
