# Does a correction change the second finding?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#replace-a-revised-source)

In the [Research example](../../../apps/web/src/stories/content/knowledge/research.stories.tsx),
a reviewer compares four fictional papers about restored wetlands. The claim is a reduction
of at least 10% in summer peak flow. Paper 2 reports 12%, so the reviewer marks it as
supporting the claim. A correction removes duplicate readings. The same paragraph now
reports 2%.

The reviewer needs to change one finding while keeping the other three papers in order.
In the earlier Research visit, checking versions exposed both readings, but adding the
correction required a free position. Removing paper 2 renumbered 3 and 4. Adding the
correction put it last, left its assessment blank and hid Undo at the four-source limit.
A fresh assessment was appropriate. Losing the previous reasoning and position was avoidable.

## How readers return to an earlier decision

**Follow the paper in both directions.** The public [eLife list](https://elifesciences.org/reviewed-preprints)
distinguishes first and revised versions. I followed the history of one paper. The
[August 13 first version](https://elifesciences.org/reviewed-preprints/112104v1) pointed
to a newer version. The [December 23 revision](https://elifesciences.org/reviewed-preprints/112104v2)
pointed back and used a different title. Both had their own reading addresses. The
[eLife review process](https://elifesciences.org/about/peer-review) describes the author
response and how editors and reviewers can update assessments and reviews after revision.
A link to a later text is useful even when nobody has judged that text yet.

**Ask what changed.** [Crossref’s versioning guidance](https://www.crossref.org/documentation/principles-practices/best-practices/versioning/)
describes separately identified update notices with an explicit relation to the affected
work. The notice, the first result and a revised result can be three separate things to
cite. A newer date or similar title cannot establish which of those the reader is seeing.

**Keep status and action separate.** [Zotero’s public description](https://www.zotero.org/blog/retracted-item-notifications/)
shows the library warning and another decision when citing an item, including previously
cited items on refresh. In the [Zotero 7.0.15 source](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/retractions.js#L1-L16)
(AGPL-3.0-or-later), [identifier mapping](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/retractions.js#L753-L820)
associates cleaned DOI and PMID values with sets of library item IDs, including identifiers
from Extra. The [item state and citation checks](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/retractions.js#L113-L159)
treat hiding a retraction and disabling its citation warning differently. An identifier can
find several records. The decision to act still belongs to a particular record. I inspected
the released code and public guidance without running Zotero or submitting a review.

## Which operation fits the claim?

For the 10% question I would **replace paper 2**. Research already knows which Knowledge
document the reader selected. It can compare that exact publication with the current one
and show the two texts at `result`. A stable block ID tells us where to look. It gives
no reason to carry “Supports” over to 2%. An editor could even have returned to an
earlier revision. Research has no evidence for a retraction label or a publisher alert.

The [Web comparison](../../../apps/web/src/knowledge/research/workspace.tsx) owns the
position and the reader’s words. The [version review](../../../apps/web/src/knowledge/research/replacement.tsx)
shows both dates, revision identifiers, locators, exact addresses and available excerpts.
The choice sits beside the changed result. Cancel keeps the review open. Confirm checks
the exact publication and the current selection again. If the live selection moved during
the decision, the reviewer can check again without losing the four positions.

After switching, the reader can write a different reason, review again and explicitly
include the new citation. The prior reading is available from the same position for this
visit. Reopening it requires its own exact read. A refusal leaves only its address and
the reader’s previous words. Restoring a readable version brings the words back with a
previous assessment, so the reader must judge it again. There is room for one displaced
selection per position. For a longer project, keep a [working file](researchresume.md)
before switching. Copies, reports and notes use active selections only.

## What the comparison costs

On a wide screen the reader can compare dates, locators and results side by side. Stacking
them makes room for long titles but puts the two percentages far apart. On a phone the
two-column layout split the short identifiers and forced the corrected passage onto five
lines. Stacking fits both results and the decision in the first view with a short note.
Longer reasoning or expanded addresses can scroll. A single confirmation takes two more
reads after preview to guard against both a withdrawal and a change of current publication.

**Change the question and the choice reverses.** If the question is how the reported
effect changed from October to November, 12% and 2% are both evidence. Add the second
reading alongside the first. With four positions already occupied, save the original
comparison and choose which paper to remove, or start a separate comparison. Cite an
independent correction notice separately. A reviewer who needs a permanent, searchable
version history across a library should keep that library. A temporary previous selection
cannot supply it.
