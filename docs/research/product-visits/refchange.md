# Which study will the reader open?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#review-changed-references)

**Check the citation attached to the claim even when every word matches.**
An editor writes that the authors report a reduction in peak flow. A correction
keeps the sentence and the link text *See study*. It changes the reduction
from 12% to 2% and the new interval includes zero. I would pause publication
and qualify the sentence. A reader who follows the new citation has reason
to doubt the strength of the claim.

In the [earlier review](publishdiff.md) the number appeared in the note.
This time the number appears only in another publication. It would be easy
to miss the change during a text review or to check the wrong *See study*
when one points at the abstract and another at the result.

## What a citation identifies

I read the public [Zotero Word plugin guide](https://www.zotero.org/support/word_processor_plugin_usage)
and the [MediaWiki comparison guide](https://www.mediawiki.org/wiki/Help:Diff).
I did not edit a shared page or use an external account.

Zotero describes a locator such as a page range on an individual citation.
Refreshing citations can also incorporate changed item metadata from the
library. Those are separate operations. If two citations share a paper and
one changes from the abstract to the result, a comparison of bibliography
entries alone can miss the edit. Keep the individual occurrence and its
passage. A public author review has no reason to refresh the cited library.

The MediaWiki guide shows the previous and selected revisions side by
side. It also explains how to choose the pair in history. Here the public
selection and the saved preview already define the pair. Put the reader's
version first. Preserve those headings when a narrow screen stacks the
two versions. Show the number each reader sees even when the citation
has moved.

I also inspected the [Pandoc types at 1.23.1](https://github.com/jgm/pandoc-types/blob/1.23.1/src/Text/Pandoc/Definition.hs)
and its [BSD-3-Clause package declaration](https://github.com/jgm/pandoc-types/blob/1.23.1/pandoc-types.cabal).
The Cite constructor carries a list of citations and a list of inline
elements. The citation record includes an identifier, prefix, suffix and
mode. This is evidence for keeping structured identity apart from the words
on screen. It does not establish a stable mapping between two edited files.
REZICS can pair occurrences because its own [reference model](../../../apps/web/src/knowledge/reference-model.ts)
requires unique IDs inside a source revision.

## From the author's preview to the reader's result

I used [constructed Web examples](../../../apps/web/src/stories/content/knowledge/knowledge-publication.stories.tsx)
for the author and two independent guest visits at desktop and phone widths.
The earlier comparison ended with a visible text match. In the guest reader a marker already led to a
particular reference row, even for repeated labels. I kept that same
destination in the author's preview.

In **Compare references** I opened the publication preview and compared
it with the current publication. Both called the paper *See study*. A
new live link had taken the second position. The result citation moved
from [2] to [3]. The reference ID and the block containing the claim
stayed the same. The revision and digest differed, with both revisions
pointing at the result passage.

The next pages showed a citation moved from the survey to the limitations
paragraph and a role changed from About to Explains. One target was
withheld in the preview and another was unknown on both sides. Both
occurrences still existed. The last two pages showed an actual removal
and addition. Pairing by position would have turned the insertion into a
series of apparent replacements.

**Back to preview** on the first pair focused [3]. **Back to passage**
returned to the claim. I cancelled there. In a separate case the preview
proof changed during comparison. Neither the reference pair nor a publish
confirmation remained available.

These are alternative readings of a synthetic note. The author did not
publish it. In **Guest original** I followed [2], chose **Inspect target**
and jumped past 42 stations to the cited result. In **Guest correction**
I followed [3] to the same block ID on another revision. Only these
reader actions loaded the cited paper. They supplied the two percentages
and the change to the interval. The author comparison by itself could
show only which citation would change.

## When a reader still has to open the paper

A live reference can have the same document ID in both versions while its
publisher replaces the underlying report. No change in the citing note would
tell the editor whether this morning's paper still supports the argument.
Use the public reader's explicit inspection for that decision. The same
limit applies to an ordinary hyperlink whose destination redirects. A
reference review cannot establish the truth of a claim or recover a
withheld destination.
