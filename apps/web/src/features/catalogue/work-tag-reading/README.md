# Work tag reading

Decision: apply the current spoiler preference before projecting tag rows, empty
state and pagination. Hidden associations contribute no placeholders or pages;
changing the existing reader preference restores the exact source assertions.
Repeated labels retain their original Concept identities. Disclosed associations retain their
statement, source weight, citation and qualification when navigating to Concepts.
The [assessment](../../../../../../docs/catalogue/scores.md#classification-assessment-on-pages)
uses the same visible rows. The Subject slot supplies local assessment controls only in the full reader.
Short Concept references distinguish namesakes. Short association references distinguish multiple assertions
for the same Concept in a group. Both comparisons use only rows admitted at the current preference.

In full classification, plain tags can share a line. A collision, spoiler marker or source metric
keeps the tag and its evidence in a separate row. The browse link describes that row's warning and
weight. Citations and inspection links name the same tag and any distinguishing reference.
Where the Subject slot can bind the disclosed association, a reader can inspect a repeated statement by
its reference or open a namesake's definition and schemes before browsing. The latter uses the
[Concept reader](../source-concept-explorer/meaning.tsx) on demand and returns focus to that tag.
The overview stays compact and the selected ballot retains its own inspection controls.

- Touches: released work facet statements and their supplied related Concepts;
  reading the list requires no extra requests. Assessment reads start on explicit selection.
- Bound: one pass over supplied facet statements, with pages of 12 disclosed
  associations. Only labelled rows contribute to the visible count. The page uses the
  supplied order for a native relation window and selects the best rank on a full read.
  Source weights stay with the original statement. No metric means no badge.
  Unknown, malformed or unsupported evidence cannot produce a score.
  A [released VNDB aggregate](../../../../../../services/kernel/src/semantic/docs/import-values.md#released-source-weighted-classification-tags)
  retains its exact decimal, unit and citations. A weight never becomes a spoiler filter.
- Growth check: `apps/web/tests/work-tag-reading.test.tsx` compares one visible
  association with the same association preceded by 24 hidden associations;
  `apps/web/tests/subject-concept-tags.test.tsx` exercises mounted navigation and
  preference replacement.

The Ever17 Storybook example uses the public VNDB v17 tag hierarchy captured at
each of the three spoiler levels. Its source-specific view preserves each
published row's tag identity, order, level, displayed score, vote link and
spoiler marker. Wide views flow into columns, and narrow views keep the list
in source order in one column. The preview's spoiler control changes the
selected public snapshot for that visit. The example provides ODbL 1.0 and
DbCL 1.0 attribution. The native facet reader uses the current bounded
classification associations and their validated source evidence.
