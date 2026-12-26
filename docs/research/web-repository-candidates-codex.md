# Repository candidates for the REZICS Web rebuild

This 2026-11-20 assessment uses REZICS revision `0556afc8d696` and the current checkout's interface contracts.
It covers Web, shared UI and Editor interactions. This report supplies candidate packages and acceptance scenarios
for later owner decisions. The first trials follow the [UI SDK decision](../../packages/ui/README.md#inventory-and-local-review).
Evidence comes from versioned source, test source, documentation and package metadata. No upstream project was
built or run. The versions identify the research snapshot.

## Findings

- **Use React Aria directly for an interactive table that fits its collection model.** Library's table presentation
  is the clearest candidate once it needs cell navigation, selection or action menus. Start with `Table` alone.
  TanStack Table's own React Aria example is a useful integration reference if several workbenches later need
  reusable column and row state.
- **Put Headless Tree and Atlassian's move dialog beside the UI SDK chapter-tree trial.** They show two distinct
  quality targets. The first proves keyboard reparenting and rejection of invalid targets. The second gives
  people an explicit destination-and-position form for moving an item without dragging.
- **Use application tests as references now.** Ghost's exact revision preview and recovery, Zotero's selection
  continuity, Wikimedia PageTriage's disclosure regression and ARIA-AT's spoken assertions give immediate
  acceptance cases with no new runtime dependency.
- **Measure before adopting rendering or diff helpers.** TanStack Virtual, React Flow and jsdiff have bounded
  roles in a named surface. A package earns adoption when a baseline fails an observable requirement and the
  comparison shows that the candidate solves it within the existing product contract.

## Data views, virtualization and graph

### React Aria Components and TanStack Table

React Spectrum ships `react-aria-components` 1.22.1 under Apache-2.0.
At source revision `740c6c5c`, the Table tests cover returning focus to a dialog trigger inside a cell, a row
removal leaving no focusable rows, navigation within the same column and keyboard drag targets. These are
relevant to Library bulk-review return and the moderation workbench. A read-only list or plain data table can
use semantic HTML. For interactive tables, connect React Aria to the admitted row collection, existing sort
intents and explicit cursor controls. Treat the row key as the current authorized entry or occurrence identity.
Review receives the selected rows and existing native action advice. [Table API](https://react-aria.adobe.com/Table),
[focus test](https://github.com/adobe/react-spectrum/blob/740c6c5c4a717ca8c82fc4d15d199f6166cd42dc/packages/react-aria-components/test/Table.test.js#L458),
[empty focus test](https://github.com/adobe/react-spectrum/blob/740c6c5c4a717ca8c82fc4d15d199f6166cd42dc/packages/react-aria-components/test/Table.test.js#L1167),
[Library selection contract](../../apps/web/src/library/collection-editing.md#library-selection-review).

TanStack Table is MIT. The inspected React package is 9.3.1 at
`1cfb2e57`. Its kitchen-sink example uses TanStack state for header sorting with React Aria buttons and menus.
Use that pairing only when shared column state, visibility, sizing or pinning pays for the extra dependency.
Manual pagination reads the rows supplied by the application. Its selected-row model contains only those rows,
while the selection state can still contain other IDs. Keep REZICS's current-page selection and cap, preserve the
opaque native cursor, and make sort controls request the native order.
Users should see continued, stale and unavailable windows distinctly. [React Aria header example](https://github.com/TanStack/table/blob/1cfb2e57cbfecf25e3d4ee1bda32fbd65e4e0327/examples/react/kitchen-sink-react-aria/src/components/data-table/data-table-column-header.tsx),
[row selection documentation](https://github.com/TanStack/table/blob/1cfb2e57cbfecf25e3d4ee1bda32fbd65e4e0327/docs/framework/react/guide/row-selection.md#access-row-selection-state),
[moderation queue contract](../../apps/web/src/moderation/README.md#workbench-queue-and-scope).

### TanStack Virtual

TanStack Virtual is MIT. The React adapter 3.14.26 at `f31da5e0`
supports stable item keys, measured row sizes, an initial offset and a custom visible range. Its tests exercise
preserving the visible row across prepend, dynamic sizing and iOS momentum. It is a candidate for a measured
rendering problem in a library, timeline or tree that already has a permitted window. Compare it with React Aria
Virtualizer for an Aria collection and with the SDK's own virtualizer for an SDK widget. Use one geometry owner
and have the interaction owner restore the same admitted row by key. A library that renders fewer DOM nodes
only changes rendering cost. The caller still owns page fetching, retention, selection, disclosure and focus
when the focused row would leave the DOM. Most current short native windows can be tested with ordinary markup.
[Virtualizer source](https://github.com/TanStack/virtual/blob/f31da5e053fe31d01db124d49201de2fa1a1859c/packages/virtual-core/src/index.ts),
[prepend tests](https://github.com/TanStack/virtual/blob/f31da5e053fe31d01db124d49201de2fa1a1859c/packages/virtual-core/tests/prepend-hold.test.ts),
[React Aria Virtualizer](https://react-aria.adobe.com/Virtualizer), [UI SDK list behaviors](https://ui-sdk.dev/docs/core/behaviors/lists).

Immich at `5eed063a`, AGPL-3.0, provides a concrete return-navigation
reference. Closing its viewer passes the exact asset ID back as the grid scroll target. Test the corresponding
REZICS return after re-admitting the entry and exact cursor. If the exact entry is absent or the visit is retired,
use the owner's recovery. Immich's Select All loads each timeline month. Keep REZICS selection over the currently
supplied rows and use the native review contract for any broader operation.
[Immich viewer source](https://github.com/immich-app/immich/blob/5eed063a72e913238716e8d0f440651e4dae2d2d/web/src/lib/components/timeline/TimelineAssetViewer.svelte#L99-L107),
[Immich selection source](https://github.com/immich-app/immich/blob/5eed063a72e913238716e8d0f440651e4dae2d2d/web/src/lib/utils/asset-utils.ts#L216-L237),
[REZICS Progress return](../../apps/web/src/library/reading.md#progress-return-navigation).

### React Flow

xyflow ships `@xyflow/react` 13.0.2 at `29ab9e00`, MIT. Its node wrapper
exposes keyboard focus and accessible names, and its accessibility descriptions and live announcements are
configurable. Trial it in the Subject graph diagram if panning, zooming or keyboard navigation proves costly to
maintain in the current renderer. Feed it the same bounded native page as the default readable list. Keep the
selected node or edge ID shared across views, localize instructions, and configure a read-only canvas for
inspection. Graph expansion and private edge disclosure remain native operations.
Test an exact edge, long labels, sparse continuation, Back and the list fallback before choosing the package.
[Node wrapper](https://github.com/xyflow/xyflow/blob/29ab9e001c2ba320c9d84b00c729c745132d9145/packages/react/src/components/NodeWrapper/index.tsx#L155-L223),
[accessibility options](https://reactflow.dev/learn/advanced-use/accessibility),
[Subject graph contract](../../apps/web/src/features/pages/graph-browser/README.md#selection-and-return).

## Studio, Knowledge and editing

### Headless Tree and Pragmatic drag and drop

Headless Tree ships paired React and core packages at 1.8.0,
revision `8a96358a`, MIT. Its keyboard tests cover changing parent, cancelling a move and skipping targets
where `canDrop` rejects the position. The async loader tests cover invalidation and duplicate getter calls.
Use these cases alongside UI SDK Tree. Consider Headless Tree as a complete independent widget if it delivers
a simpler, verified Studio or Notebook outline. Feed only the active window's permitted identities and use the
native operations for destination validation and cursor movement.
[Keyboard tests](https://github.com/lukasbach/headless-tree/blob/8a96358a139c4793f8e572201fd714d1a2d26e83/packages/core/src/features/keyboard-drag-and-drop/keyboard-drag-and-drop.spec.ts),
[async tests](https://github.com/lukasbach/headless-tree/blob/8a96358a139c4793f8e572201fd714d1a2d26e83/packages/core/src/features/async-data-loader/async-data-loader.spec.ts),
[Studio outline and anchors](../../apps/web/src/studio/outline-editing.md#stable-draft-outline-anchors).

Pragmatic drag and drop core 4.0.0 at `0d8e7762`,
Apache-2.0, has a useful alternate move flow. The tree example chooses a destination and a position in a form.
Use REZICS's exact source, permitted target anchor and review, then restore focus and announce the result after
the operation is accepted. Provide this path for keyboard and touch users independently of dragging. Consider
the core package only for a demonstrated pointer or cross-surface interaction gap. The example's in-memory tree
and numeric sibling offsets apply to that example's complete tree. [Move dialog source](https://github.com/atlassian/pragmatic-drag-and-drop/blob/0d8e7762290a619915bbf1363c4eab412aca4f39/packages/documentation/examples/pieces/tree/move-dialog.tsx#L30-L125),
[accessibility guidance](https://atlassian.design/components/pragmatic-drag-and-drop/accessibility-guidelines/),
[WCAG dragging movements](https://www.w3.org/TR/WCAG22/#dragging-movements).

### Ghost and revision diffs

Ghost at `331101c5`, MIT, has browser acceptance tests for previewing an
exact historical body and assets while the working editor keeps its state. The tests also cover a missing body,
the confirmation during saving, refusing a restore and returning focus on close. Use this sequence to test
Studio and Knowledge on the mounted route. REZICS keeps restoring to a draft and acknowledging publication
as distinct commands with separate native evidence. Ghost allows a restore flow to update published content.
[Ghost revision acceptance](https://github.com/TryGhost/Ghost/blob/331101c5f047cee6945c1cf41c7dc9eaf1b6ba5f/apps/admin/src/editor/editor-settings-post-history.acceptance.test.tsx#L273-L641),
[REZICS editor contract](../../docs/editor.md).

jsdiff 9.0.0 at `db0b12ac`, BSD-3-Clause, accepts an
`Intl.Segmenter` for word diff and `timeout` or `maxEditLength` for a bounded attempt. It is useful if the
reviewer needs word highlights within an already corresponding text block. Apply a hard input-size limit first
and fall back to the current exact before/after rendering on refusal. Test mixed CJK/Latin, punctuation, links,
ruby and repeated text. The structural comparison already pairs blocks by stable identity, then renders the
admitted snapshots. The Tiptap dependency already exports `@tiptap/pm/changeset`, locked to
`prosemirror-changeset` 2.4.4 (MIT) transitively, for summarizing a supplied sequence of document changes. Evaluate
that export first for a step-based review with admitted steps. Keep identity, disclosure and restore authority in
the feature owner for both options.
[jsdiff word source](https://github.com/kpdecker/jsdiff/blob/db0b12ace208da7fd741cf96d97f009347a9eaa8/src/diff/word.ts#L65-L82),
[diff work limits](https://github.com/kpdecker/jsdiff/blob/db0b12ace208da7fd741cf96d97f009347a9eaa8/src/diff/base.ts#L90-L104),
[published ChangeSet metadata](https://registry.npmjs.org/prosemirror-changeset/2.4.4),
[current Knowledge comparison](../../apps/web/src/knowledge/history-comparison.tsx).

## Search, catalogue and moderation references

### Zotero and React Query Builder

Zotero at `9dfb1d36`, AGPL-3.0, tests mixed Boolean groups and nested
saved searches against actual data. Its collection tree tests prove that renaming keeps the same selection,
removing a preceding row keeps the active row, and removing the active row selects a surviving target. Use
these scenarios for the shared Search and Library interaction. A released predicate change can change dynamic
membership independently of a manual Collection's exact occurrence. In REZICS, unavailable, pending and
admitted empty each retain their own meaning, and fallback focus uses only the current permitted window.
[Zotero nested query tests](https://github.com/zotero/zotero/blob/9dfb1d36e241eb648351ea23ee723ea902398dd8/test/tests/searchTest.js#L283-L340),
[tree continuity tests](https://github.com/zotero/zotero/blob/9dfb1d36e241eb648351ea23ee723ea902398dd8/test/tests/collectionTreeTest.js#L423-L550),
[REZICS Search filter contract](../../apps/web/src/search/README.md#filters-and-condition-authoring).

React Query Builder 8.27.1 at `fe02117f`, MIT,
has recursive rule-group rendering and per-ID validation. The useful reference is accessible grouping,
explicit combinators and field-local validation. REZICS already has an editing model for released condition
metadata and one Apply boundary; preserve those. The package's generic query shape, Redux dependencies and
formatters would add a second editing model. Some formats can omit invalid rules. REZICS needs to preserve
the refused operand and explain its error without submitting a broadened query.
[RuleGroup tests](https://github.com/react-querybuilder/react-querybuilder/blob/fe02117f28a57e48ea096e09bffdc623747f5465/packages/react-querybuilder/src/components/RuleGroup.test.tsx),
[formatting behavior](https://react-querybuilder.js.org/docs/utils/export#validation).

### Open Library and MusicBrainz

Open Library at `fb5f9804`, AGPL-3.0, separates a selected
edition, the featured window and the complete edition count. Current tests reject merge undo if a historical
referent moved or disappeared, without changing current data. REZICS already models Work and Edition
separately. Use the reference for mounted wrong-grain and history-refusal scenarios. Keep the currently
admitted exact identity visible, and show the operation-specific refusal with the existing recovery path.
[Edition list source](https://github.com/internetarchive/openlibrary/blob/fb5f98049615a18aa8acb884003c3e6fa55806ea/openlibrary/templates/type/work/editions_datatable.html#L6-L45),
[undo tests](https://github.com/internetarchive/openlibrary/blob/fb5f98049615a18aa8acb884003c3e6fa55806ea/openlibrary/tests/plugins/upstream/test_recentchanges_undo.py#L73-L184).

MusicBrainz Server at `42caf9ae` is primarily
GPL-2.0-or-later, with listed file-level exceptions. Its release group loads one release page, hydrates related
fields in batches and renders exact linked releases with medium, region, date, label and catalogue number.
Tests exercise competing edits, fields absent from an edit, and invalidating an old group cover selection when
its supporting release moves. The REZICS cases are same-title editions with distinct IDs and exact historical
operands when a reference exits the current view. Present only the facts and available relations admitted to the
selected release, and use REZICS's own artwork assertion authority.
[Release Group source](https://github.com/metabrainz/musicbrainz-server/blob/42caf9ae663cef43ec489853786b866f3dbe6316/lib/MusicBrainz/Server/Controller/ReleaseGroup.pm#L77-L104),
[release edit tests](https://github.com/metabrainz/musicbrainz-server/blob/42caf9ae663cef43ec489853786b866f3dbe6316/t/lib/t/MusicBrainz/Server/Edit/Release/Edit.pm#L101-L205),
[license](https://github.com/metabrainz/musicbrainz-server/blob/42caf9ae663cef43ec489853786b866f3dbe6316/COPYING.md).

### Wikimedia PageTriage

PageTriage at `ff690384`, MIT, tests suppression
across two real API reads. The reviewer initially appears. After suppression, name, ID, user page and contribution
links are gone from the serialized response. Its action tests make already reviewed and permission refusal
distinct. Translate this to a private REZICS moderation route and real BFF responses. Switch or invalidate
the authorized visit, and exercise list, exact detail, Back and late old results. Verify that permitted control
and action responses remain distinct from denial and an uncertain retry. PageTriage's public backlog is a
different exposure model from a REZICS Board or Global queue.
[Suppression test](https://github.com/wikimedia/mediawiki-extensions-PageTriage/blob/ff690384f731ddf4ca5bfb19ab24e1a1dc3440de/tests/phpunit/integration/ApiPageTriageListTest.php#L941-L995),
[action tests](https://github.com/wikimedia/mediawiki-extensions-PageTriage/blob/ff690384f731ddf4ca5bfb19ab24e1a1dc3440de/tests/phpunit/integration/ApiPageTriageActionTest.php#L132-L195).

## Accessibility test reference

W3C ARIA-AT at `6c004450` publishes test plans under the W3C Document
License. Its combobox plan records the mode and key sequence separately from what a person should hear,
including role, name, collapsed/expanded state and the selected option. For EntityPicker, write equivalent
acceptance assertions on the real REZICS control. Include an IME query, delayed replacement, Escape, focus
return and spoken empty or unavailable state. Verify them with iOS VoiceOver and a desktop pairing. Browser
role assertions and axe checks cover additional layers. [Combobox test plan](https://github.com/w3c-cg/aria-at/blob/6c0044502636c8fa6452579f6e10a0d7ca80b3b1/tests/apg/combobox-autocomplete-both-updated/data/tests.csv),
[license](https://github.com/w3c-cg/aria-at/blob/6c0044502636c8fa6452579f6e10a0d7ca80b3b1/LICENSE.md).

## What would change the choices

1. **EntityPicker and Studio.** If SDK parts pass the tightened behavior cases and remove meaningful custom
   focus or composition code, expand by component family. If the outline still needs a second homegrown tree
   model, compare a complete Headless Tree or React Aria Tree against the same exact-anchor acceptance.
2. **Library and moderation.** Choose React Aria for a verified interactive table with focus recovery. Add
   TanStack column modeling only with real reuse across surfaces. Add a virtualizer only after measuring a
   rendering problem with admitted data and proving focus, stable keys and scroll recovery.
3. **Graph and revisions.** Keep the current bounded list/diagram and exact block comparison as baselines.
   Trial packages against specifically requested canvas navigation or inline highlighting. Measure route
   payload and interaction size, including a static reader path and the relevant mounted interaction.
4. **Reuse boundary.** Record the source revision for adapted code and preserve applicable notices in the
   package owner. Keep observed behavior, source delivery and mounted acceptance distinct. A product reference
   can change a test immediately. A runtime dependency needs an implemented and tested integration.
