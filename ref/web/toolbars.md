# Sort, View and actions on a selection

**Can the reader reverse the current order?** On a shelf, Title can run A–Z or Z–A. In Search,
Top rated already specifies the order. Whether a change needs **Apply** is a separate decision.

## REZICS controls

Choose a [toolbar](../../packages/ui/README.md#toolbars) by what changes. A result set uses
`ListToolbar`. A selected set uses `SelectionBar`. One document, editor or resource uses
`ActionBar`. The [list controls guide](../../packages/ui/docs/lists.md) covers the shared API,
pointer and keyboard behavior and the matching component stories.

| Reader’s task | Desktop | Phone |
| --- | --- | --- |
| Reorder a [tracked shelf](../../apps/web/src/library/shelf/README.md#saved-shelf-presentation) | Scope and count, Sort, Filters, View, Select. Show the field and direction on one trigger. Separate their radio groups inside. | Let the heading wrap first. Keep the short field name where possible. Use a layout icon for View. Anchor Sort to its trigger. |
| Compare a column | Let sortable headers reverse their own order. Keep other supported keys reachable. | Use the shelf menu for hidden columns. A title lookup needs only the two title directions. |
| Rank [search results](../../apps/web/src/search/README.md#route-query-recovery-and-navigation) | Follow Relevance or Top rated directly. Distance requires a radius. Omit Sort for a fixed sequence. | Keep the active choice visible. Open the same links beside the trigger. |
| Refine a [draft query](../../apps/web/src/search/criteria.md#filters-and-condition-authoring) | Collect related edits in the sidebar. Results and order reflect the submitted query until Apply. | Share the draft with the sheet. Dismissal preserves edits. Keep Apply reachable. |
| Act on [selected entries](../../apps/web/src/library/shelf/README.md#select-entries-and-review-the-table) | Offer Select before the first check. Show count, scope, permitted commands and Clear. | Keep count, exit and the main command visible. Move secondary actions to More. Leave the last row clear of navigation and the bar. |
| Edit a [Studio chapter](../../apps/web/src/studio/workbench.md#writing-workbench) | Group chapter identity, save state, Preview and Save draft. Keep formatting with the editor and publication in its own review. | Move secondary commands into More before truncating the title. Keep save feedback and the primary action visible. Restore the caret on return. |

**Changing order.** Use [SortMenu](../../packages/ui/src/components/sort-selector.tsx) for immediate changes.
Show the active value and one chevron. Keep standalone choices in an anchored menu at every width.
Use the Sort tab for the same choices inside the combined mobile feed panel.
Commit a field with its effective direction in one navigation. Restart at the first window with compatible
filters. View keeps the window and selection. Group by needs complete groups across pages.
Use SortSelector for direct presets. A [different rating population](../../apps/web/src/search/rating-population.md#choose-and-apply-an-order)
requires a separate decision. Confirm a Realm or clear it to use Global, then Apply.

**Changing the view.** Use [ViewMenu](../../packages/ui/src/components/view-menu.tsx) for several
immediate choices. On the [shelf](../../apps/web/src/library/shelf/entries-current.tsx) Large, Medium,
Small, List and Table are peers. One dot marks the active choice. Table’s Show disclosure contains the
column controls. Reset view keeps the sort. For two self-explanatory modes use `ViewPair`.
Keep different grouping dimensions visible as text when two icons could mean the same thing.

**Small shelves.** [Empty shelves](../../apps/web/src/library/shelf/README.md#choose-content-for-the-first-page)
omit Sort and View. Keep Clear filters on no matches. A single record can still switch layout
and show its columns. Omit orders that cannot change the result.

**Selection scope.** Shelf status changes cover this page. Labels can span pages.
To act on [every matching Collection item](../../docs/capabilities/library/bulk.md), capture and review the exact set.
A repeated work can represent two occurrences.

## Product decisions

| Area | What can change |
| --- | --- |
| [Web Library](../../apps/web/src/library/README.md) and [Launcher](../../docs/capabilities/launcher/library.md) | Collection titles open a source. Separate chevrons reveal members. An inspected record keeps its source available. Library reads one admitted window. Launcher filters the local catalogue. Both use the [shared rail](../../packages/ui/src/components/library-rail/index.tsx). |
| [Collections](../../apps/web/src/library/collections/README.md) | Directory previews and reader layouts each have two immediate choices. Directory page size can change with presentation. Preserve a reader’s exact occurrence and its original order, including repeated works. |
| [Search](../../apps/web/src/search/README.md), [feeds](../../apps/web/src/features/feed/home.md) and [threads](../../apps/web/src/threads/thread-page-view.tsx) | Keep the submitted query until Apply. Keep page-local scope in the accessible name. Best for replies requires a complete tree. Preserve draft text when the order changes. |
| [Favorites](../../apps/web/src/favorites/list.tsx), [graph](../../apps/web/src/features/pages/graph-browser/view.tsx) and [settings](../../apps/web/src/settings/watches.tsx) | Keep the active count and Cancel available during selection. A graph view change retains the selected item. Keep settings writes and recovery beside the affected object. |
| [Studio](../../apps/web/src/studio/workbench.md), [shared editor](../../packages/editor/src/components/editor-touch-bar.tsx) and [local editor](../../apps/local-editor/src/local-editor.tsx) | The document bar owns Preview, history and saving. Formatting keeps the editor’s selection, keyboard handling and composition session. The local editor also owns native file commands and platform shortcuts. |
| [Browser notes](../../apps/browser/src/workspace/Notes.tsx), [Connect](../../apps/browser-extension/src/library.tsx) and [Scripts](../../apps/browser-scripts/src/scripts-manager.tsx) | Search and order the local notes population. Connect keeps selection in the relevant results panel across eligible pages. Keep script source comparison and download together. |
| [Vault](../../apps/vault/items.md) | Apply order before slicing the list. Keep folders first. A reversed order starts a fresh window. Secret reveal, copy, access and timer controls stay with their records. |
| Account, desktop, mobile, Overlay and Handbook | Account directories keep server cursor order. The native shells reuse Web for browsing. Window, game focus, updater, recovery and documentation controls keep their platform semantics. |

The [shelf](https://storybook.rezics.dev/?path=/story/pages-library-entries--mixed-shelf) and
[current list](https://storybook.rezics.dev/?path=/story/pages-library-entries--shelf-record) examples
use the same records. Compare the action of a Collection title with its adjacent disclosure.
On a phone, open the Library chooser to reach the same source and placements.

## Evidence and exceptions

Public documents and publisher screenshots reviewed 2026-12-27. Viewport sizes and signed-in
interactions are unknown for these sources.

- [Windows File Explorer](https://support.microsoft.com/en-us/windows/media/quick-access-option-in-file-explorer.png) puts Sort beside View.
  The supplied example places extra keys and Group by inside Sort. [Shopify Inventory](https://help.shopify.com/en/manual/inventory-and-locations/adjusting-inventory/viewing-inventory#sorting-inventory)
  pairs field and direction. [Feishu Base](https://www.feishu.cn/hc/zh-CN/articles/793587578327-%E5%9C%A8%E5%A4%9A%E7%BB%B4%E8%A1%A8%E6%A0%BC%E4%B8%AD%E4%BD%BF%E7%94%A8%E6%8E%92%E5%BA%8F)
  and [SharePoint](https://support.microsoft.com/en-au/sharepoint/media/sorting-options-by-column-types.png)
  change the direction labels with the data type.
- [Drive](https://support.google.com/drive/answer/2375177?co=GENIE.Platform%3DDesktop&hl=en)
  uses columns in lists, a named field in grids and fixed order on Home and Recent.
  [Android Drive](https://support.google.com/drive/answer/2375177?co=GENIE.Platform%3DAndroid&hl=en)
  puts reversal beside the field. [Dropbox](https://help.dropbox.com/organize/sort-files) excludes folder size.
  [Spotify](https://support.spotify.com/sa-en/article/sort-and-filter/) keeps mobile library sorting and layout separate.
  [iPhone Files](https://ipcdn-web.apple.com/assets/v2/web/8d8c237e-d341-47b4-8d23-fe54eb0fadbc)
  collects both under More. [Notion](https://www.notion.com/help/views-filters-and-sorts) lets people reorder
  multiple rules and save them for everyone.
- [Douban Books](https://book.douban.com/tag/%E7%A7%91%E5%B9%BB) offers overall, publication and rating orders.
  [WeRead](https://weread.qq.com/web/category/all) links to separate ranked charts.
  [Etsy](https://help.etsy.com/hc/en-gb/articles/115015627947-How-to-Search-for-Items-and-Shops-on-Etsy?segment=buying)
  offers relevance alongside price and reviews. [Google Maps on Android](https://support.google.com/maps/answer/3092445?co=GENIE.Platform%3DAndroid&hl=en)
  collects refinements before Apply.
- [Gmail web](https://support.google.com/mail/answer/7401?co=GENIE.Platform%3DDesktop&hl=en)
  offers a second step beyond the selected page. [Android](https://support.google.com/mail/answer/7401?co=GENIE.Platform%3DAndroid&hl=en)
  selects up to 50 initially. [WordPress Media](https://wordpress.org/documentation/article/media-library-screen/)
  exposes Bulk Select and Cancel. Its [editor](https://wordpress.org/documentation/article/work-with-blocks/)
  gives each block its own tools. [Google Docs on Android](https://support.google.com/docs/answer/1663349?co=GENIE.Platform%3DAndroid&hl=en)
  opens Format after selection.

**Earlier guest views, 2026-11-29.** The [games study](../zone/games/first-party-structure.md)
found filters beside results at 1440 × 900. At 390 × 844 [Steam](https://store.steampowered.com/search/?term=Stardew+Valley&os=linux)
kept compact search and [GOG](https://www.gog.com/en/games) showed Filters and Sort.
[WebNovel Urban](https://m.webnovel.com/stories/novel-urban-male) showed five full rows below Filters and Popular.
[Both panels had Submit](../zone/books/reference-structure.md#webnovel-urban), even the five preset ranks.
Submission was untested and desktop access was challenged. [KadoKado](https://www.kadokado.com.tw/charts?tab=MostViewed&interval=Day)
linked to a chart with its own interval.

**Source cross-checks.** The [shelf study](../../docs/research/membership-and-ownership/shelves.md)
distinguishes [Komga’s page action](https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/next-ui/src/composables/selection.ts#L15-L48)
(MIT) from [BookOrbit’s query selection](https://github.com/bookorbit/bookorbit/blob/99aa7dce705986eac29a8f73aa65331de5f50680/client/src/components/SelectionActionBar.vue#L66-L80)
(AGPLv3 with additional terms). The [editor study](../../docs/research/reading-and-writing/editors.md#complete-document-workflow-docmost-and-outline)
documents contextual commands in Docmost and Outline.

**Review cases.** In the [mixed shelf](../../apps/web/src/stories/library/shelf/library-entries.stories.tsx)
fixture at 390 × 844, Last activity and descending priority can show the same arrow and first three
titles. Check that the closed trigger still identifies the key. In the [workbench](../../apps/web/src/stories/content/studio/studio-workbench.stories.tsx)
compare an unsaved preview with read-only access. Fixtures cannot establish persistence or permissions.
