# References, placements and private notes

[Current contract](../../capabilities/knowledge/README.md)

Compare references to a published object with containment inside a notebook. A reusable citation needs an address and its own disclosure check. [Knowledge workspaces](../../capabilities/knowledge/README.md)

## Primary external evidence and interpretation

Retrieved 11 November 2026. Mutable product documentation has no inspected immutable revision; this is behavioral evidence, not benchmarking. No external code was copied or adapted.

- [Notion synced blocks](https://www.notion.com/help/synced-blocks): reused content still requires access to its original source.
- [Obsidian links](https://obsidian.md/help/links): note, heading and block addresses have distinct granularity.
- [Obsidian publishing](https://obsidian.md/help/publish/publish): selective publication, deliberate updates and separate local retention after withdrawal.
- [Web Annotation](https://www.w3.org/TR/annotation-model/): body, target and selectors are distinct. This supplies interchange vocabulary, not Access.
- [PROV-O](https://www.w3.org/TR/prov-o/): entities, activities and agents distinguish provenance from correctness.
- SKOS, Lean, replicated-tree research, Yjs, KaTeX and Notion performance guidance are linked at the relevant analysis above.

Check exact dependency revisions/licences before implementation or adaptation; this report makes no code-reuse claim. The attempted OpenMath URL was unavailable, so no OpenMath-specific encoding is selected. Obsidian's first publication URL failed; the official current page above was retrieved.

## How can a writer check the right page without leaving a draft?

A novelist has two scenes named *Crossing at dusk*. One follows the sister on shore and the other follows
Mara on the ferry. The second appears after a page break. The writer needs to find both, compare their
opening lines and link just one. Choosing a link has no effect on where either scene lives in the outline.

### Observed operations

Read on 27 December 2026 using public documentation and source. These sources describe the operations.
We did not run signed-in competitor workspaces or measure their speed.

- [Notion links and backlinks](https://www.notion.com/help/create-links-and-backlinks) offers inline
  page selection by typing part of a name. A separate page-link block can surface the linked page under
  the current page in the sidebar. A block has its own address. The [backlink walkthrough](https://www.notion.com/help/guides/creating-links-and-backlinks)
  describes returning to the mention and updating a link when the destination title changes.
- [Craft's document model](https://support.craft.do/en/introduction/documents) lets a block serve as
  both content and the entrance to a nested page. Moving a block inside a space preserves its links.
  [Navigation](https://support.craft.do/en/introduction/navigation) describes separate spaces, a heading
  outline within a document and tabs for working across documents.
- AppFlowy's [mobile page selector](https://github.com/AppFlowy-IO/AppFlowy/blob/8fcee27d9bd93aad4ee0191d5d8d915d6a9a4e93/frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/mention/mobile_page_selector_sheet.dart)
  fetches all views, excludes the current view, filters names as the writer types and returns the selected
  object to the caller. It distinguishes loading failure from an empty result. The
  [mention controller](https://github.com/AppFlowy-IO/AppFlowy/blob/8fcee27d9bd93aad4ee0191d5d8d915d6a9a4e93/frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/mention/mention_page_bloc.dart)
  separately resolves the page by ID and observes updates and deletion. Read as design evidence only.
  [Repository licence at the inspected revision](https://github.com/AppFlowy-IO/AppFlowy/blob/8fcee27d9bd93aad4ee0191d5d8d915d6a9a4e93/LICENSE) is AGPL v3.

### Application to Notes

| Decision | Why it matters for this manuscript |
| --- | --- |
| Use the same nested list when opening a note and choosing a link. Keep ancestors visible when filtering. | The parent distinguishes scenes in different chapters. A compact placement code and a checked excerpt distinguish same-name siblings. |
| Let the writer open the current note's children but exclude the current note as a target. | A chapter draft can reference a scene below it. Removing the whole row would hide the scene. |
| Filter only explicitly loaded titles and keep each branch's continuation. | An all-views read grows with the entire notebook. A zero count says nothing about the next page or an unopened branch. |
| Offer private inspection in place, with a separate link to the current editor after admission. | The author can check an exact revision and return to the pending draft. Opening the latest version is a different decision. |
| Keep link text authored and placements independent. | Copying a private scene title into publishable prose can disclose it. A link may form a cycle and cannot safely imply containment. |

See the [Web contract](../../../apps/web/src/knowledge/writing.md#find-a-page-and-link-it) and
[release priorities](../../capabilities/knowledge/README.md#release-priorities). A writer who knows only a title
in an unopened branch still needs to browse. A complete lookup across unseen titles would require a
separately authorized, paged search with current visibility checks.
