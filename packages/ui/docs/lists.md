# Lists, reading views and shelves

[UI components](../README.md)

## Lists

Import `ListRow`, `ListRowLink` and `ListRowControl` from `@rezics/ui/list-row` for item lists. Rows have no fixed
height, dividers, borders or card background at rest. The rounded overlay follows the primary target on hover,
keyboard focus and press. Use a stretched title link for a row that opens a destination. Put controls or secondary
links above it in `ListRowControl`. Let an action group wrap below the title when both no longer fit. The
[List Row example](../src/components/list-row.stories.tsx) uses a flexible title basis so this also works inside
narrow panels on desktop. Keep rows without a primary action and detail page content static.

Shelf rows use covers at least 72 px wide on a phone and 96 px from `sm` up, at the subject's own ratio.
Compact [Feed cards](#feed-cards) and cover grids have their own layouts.

### Selecting rows

Use [SelectableListRow](../src/components/selectable-list.tsx) from `@rezics/ui/selectable-list` for a list
that switches from opening rows to acting on several of them. Pass the displayed IDs in order to
`useListSelection` and share its result with `ListPageCheckbox` and each row. Remount the selection owner
when changing page or query. Put independent controls in `actions`. A row's main button handles touch,
keyboard and range selection. See the [page example](https://storybook.rezics.com/ui/?path=/story/data-display-selectable-list--page-selection)
and [Drive](../../../apps/web/src/drive/files.tsx).

### Content items

Import `ContentItem` and `ContentItemProps` from `@rezics/ui/content-item` for a shared content row. By default it renders an `li` inside a `ul` or `ol`. If the caller already
owns the `li`, use `as="div"`. With `href`, one stretched `ListRowLink` takes its accessible name from the visible heading by default. Without a destination the heading remains plain text.

Use the [content item contract](../src/components/content-item.md) for slot order, reading hierarchy and
[independent controls](../src/components/content-item.md#independent-controls-in-content-slots).
Keep artwork widths with the caller and frame ratios with [Cover](covers.md#cover).

For streams and search, use the [Feed card](#feed-cards) composition. For a dedicated
reading or editing row, `previewPlacement="below"` lets the body span the whole row
under a compact cover and heading.

Let titles, context, metadata and status wrap. Keep the control rail below text until the row itself reaches
40 rem. At larger widths the rail takes at most 40% of the remaining content width. Preserve positioned cover
actions, visible focus and [control sizes](../README.md#control-sizes). Exclude disclosures, labels, fields
and composite controls from row selection.

Render only the identity and facts the caller supplies. Keep grid titles and sort context readable.
Table headers retain `aria-sort` and a visible direction arrow. Cover reveal, selection and menus
remain available without hover.

Titles are 17–18 px on phones and 18–20 px on desktop; metadata is 13–14 px. Rows use 12–16 px vertical breathing room and 12–16 px phone / 16–20 px desktop gaps. The component forwards ordinary `li` attributes, including `data-*`, and uses the `ListRow` overlay for hover, focus and press, with a visible focus outline and reduced-motion transition handling. Native forced-colors behavior is retained by using ordinary headings, links, controls and list semantics.

[ShelfListRow](../src/components/shelf-list.tsx) composes the shared item for Library. Selection callbacks,
overflow menus, status, date, progress and stepper each have a single responsive presentation.
Keep metadata visible on phones. Unknown progress retains its position label without a bar.
Set only the cover wrapper width, including in table cells. Use `ShelfTable` for tabular data.

### Feed cards

[FeedCard](../src/components/feed-card.tsx) uses the same compact `ContentItem` for Feed, catalogue,
Book and release results. Put an admitted decorative cover in `FeedCardVisual` with its actual aspect,
a wrapping name and a linked byline in the heading row. The name remains a semantic heading.
Use `menu` for the single overflow on its right, `metadata` for disambiguation,
`preview` for the excerpt with match evidence and `actions` for the primary task.
For a [Book or Edition](https://storybook.rezics.com/ui/?path=/story/data-display-feed-card--book-result)
supply `layout="book"`. The portrait sits beside the whole body at 64 px on phones and 76 px from `sm` up. Short previews
keep the metadata near the bottom of the cover. A verified shelf control uses `headerAction` beside
the menu. A long title can continue below those controls. Omit unavailable controls entirely.
[Search results](../../../docs/design/lists.md#search-result-rows) use the same reading frame as Feed.
A conversation can instead compose its author and heading with `FeedCardHeader`.
Use `primaryLinkProps` to bind the exact return anchor. A stationary press follows it, dragging
selects the underlying text, and author links keep their own keyboard targets. The caller owns the
destination, eligibility, search evidence and any request for current data.

### List presentation

The joint authority is [Collection presentation](../../../docs/capabilities/library/collection-presentation.md). Import `MemberListRow`
from `@rezics/ui/list-presentation` and the `ListPresentation` type from `@rezics/ui/cover`. Both member rows and
`CoverCard` accept optional effective `listPresentation` input: `imageAspect` chooses portrait 5:7, landscape 16:9
or square 1:1; `keyFacts` selects up to four ordered unique effective property CURIEs. The renderer never invents
inherited hints or fact values. The caller supplies already available, localized facts as content or card metadata.

Use `MemberListRow` for the [Library presentation preview](../../../apps/web/src/library/collections/editor/collection-presentation-review/loaded-preview.tsx).
It composes `ContentItem` with a decorative cover, a linked heading, supplied metadata and an independent trailing
control. The caller supplies localized facts and links. Use `FeedCard` from `@rezics/ui/feed-card` for streams and search results with credited matches. For other linked summaries see [Content items](#content-items).

`MemberReadingItem` is the compact Collection composition for either `list` or `grid`. It uses the same
proportional thumbnail, semantic title and supplied summary. Horizontal reading rows have a bounded width and grow with their supplied content. The summary is limited to four lines. Full facts and secondary action evidence belong
in Inspect detail, leaving the default row compact without an inner scroll area. The caller
supplies occurrence identity, position, an explicit Inspect action and essential action evidence. A grid keeps
that evidence and the Inspect action in its card content flow.

A grid `MemberReadingItem` places its summary, position, action evidence and Inspect control inside the
same card content flow. The entire item contributes to its grid row, so continuation follows every item and its
controls stay directly hittable for covered, placeholder and unavailable subjects.

The [member reading contract](../src/components/list-presentation.mdx#member-reading) owns occurrence-local Inspect detail,
opening and closing focus, replacement retirement and supplied evidence. Render the selected detail in that
`MemberReadingItem`'s outlet, after the compact row or inside the grid card's measured content flow.

Released hints take precedence. A Video work falls back to landscape 16:9 and uses the catalogue duration
when it is already in the read. Unknown Types keep a valid composition ratio or default to portrait 5:7.
Each Collection member retains its actual Type. Rows use 72/96 px portrait and square frames and 128/192 px explicitly
configured landscape frames on phone/desktop, with a common radius and wrapping attached title. Artwork keeps
its own dimensions and fit independently of the frame. Standalone `Cover` accepts list presentation when passed.

Try the same Collection in [list](https://storybook.rezics.com/ui/?path=/story/data-display-list-presentation--collection-reading-list)
and [grid](https://storybook.rezics.com/ui/?path=/story/data-display-list-presentation--collection-reading-grid).
Compare the two occurrences of one work and open their different notes. The
[List Presentation docs](https://storybook.rezics.com/ui/?path=/docs/data-display-list-presentation--docs)
also show per-Type proportions, missing or withheld images, facts and a member with actions.
Use the same examples at 390 and 1280 with the locale and theme toolbars.

## Metadata lines

Use `MetaLine` (or `metaText` for string props) for metadata separators; each separator stays with the following item so a wrapped line never ends with one, and separators are decorative to screen readers.

## Order and view

Use [ListToolbar](../src/components/toolbar.tsx) above the results it changes. Put the scope and any visible
search or choice fields first. Follow with sort, the filter trigger, view and actions in reading and focus order.
Use `fields` for inline inputs and `filters` for a panel. A view change preserves the order, current window and selection.

Open a panel with [FilterButton](../src/components/filter-panel.tsx) from `@rezics/ui/filter-panel` or use
`FilterTrigger` for a collapsible rail. The sliders icon stands alone with a 44 px phone target.
Keep a stable localized label and pass a formatted `count` only for applied criteria. A draft leaves the
count unchanged. Keep only hidden criteria in a measured `FilterSummary` below the row.

Anchor immediate sort choices to the trigger on desktop and phone. Show the current choice and one
chevron. Skip a generic sort icon, visible scope and repeated heading. Use a short `triggerLabel` for
a long field, keeping its full name and current direction in the accessible label. Where the phone
already combines feed controls in a panel, put the same choices directly in its Sort tab.

| Operation                                | Control                                                                                                                                                                                                                                                       | Caller                                                                                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Apply one order immediately              | `SortMenu` from [sort-selector](../src/components/sort-selector.tsx). Supply fields and optional direction and grouping. The menu separates the two radio groups and opens Group by as a submenu.                                                             | [Library](../../../apps/web/src/library/shelf/entries-current.tsx) and [installed games](../../../apps/library/src/renderer/library/shelf/installed-games.tsx)                                   |
| Follow order links or presets            | `SortSelector` and `SortOption` from the same entry. Use anchors for routes and preserve modified clicks. Pass `closeOnNavigation` for link menus and `navigationAddress` when the displayed router address differs from `document.URL`.                      | [Discussions](../../../apps/web/src/threads/discussion-sort.tsx) and [Search](../../../apps/web/src/search/sort.tsx)                                                                             |
| Switch between two views                 | [ViewPair](../src/components/view-menu.tsx) shows two named icon buttons in the supplied order. Give the active choice its value, or pass `undefined` while an extension controls the presentation.                                                           | [Collection reader](../../../apps/web/src/library/collections/reader/collection-reading-toolbar.tsx) and [directory](../../../apps/web/src/library/collections/directory/collection-browser.tsx) |
| Choose a view with multiple presets      | [ViewMenu](../src/components/view-menu.tsx) shows one radio group. Supply `show` for independent fields and `reset` for explicit presentation overrides. Keep display preferences in settings.                                                                | [Tracked entries](../../../apps/web/src/library/shelf/entries-current.tsx)                                                                                                                       |
| Choose the population for a rating order | Open a form from the dedicated rating source entry only. Keep the applied order on the trigger until submission. Before hydration, anchor the same form below the trigger without [expanding the row](../../../docs/design/components.md#expanding-in-place). | [Search](../../../apps/web/src/search/search-regions/results.tsx)                                                                                                                                |
| Reverse a visible column                 | Use a sortable header and `aria-sort`. Keep the same state when the column is hidden or the reader changes layout.                                                                                                                                            | [ShelfTable](../src/components/shelf-table.tsx)                                                                                                                                                  |

Commit a field with its default direction in one change. A direction alone is useful for title lookup.
Omit direction for a complete preset such as Popular and omit the trigger for a fixed sequence.
Order the whole matching set before taking a page when the source supports it.
[PageSort and the feed presets](../../../apps/web/src/features/feed/page-sort.tsx) keep orders flat.
Use Best for a ranked source and Newest for a chronological one. Expose Newest, Oldest and Title only
where meaningful, once each. Keep request boundaries off the toolbar. Explain limits on coverage
where they affect a choice.
Offer Group by only where the owner can construct the whole groups.
[Try field, direction and grouping](https://storybook.rezics.com/ui/?path=/story/actions-toolbars--sort-and-group).

## Shelves

The UI Library groups reusable shelf components under `Data Display / Shelves`. The Web catalogue owns complete
Library and Collection routes. Their owner document covers membership, route state, permissions and persistence.
[Library and Collections](../../../docs/capabilities/library/README.md)

- `ShelfList` supplies list semantics. Each `ShelfListRow` displays one supplied entry with independent links,
  progress, selection and actions. [List row](https://storybook.rezics.com/ui/?path=/story/data-display-shelves-list-row--independent-controls)
- `ShelfTable` keeps selected columns and sortable headers in one table across widths. Give row actions a
  localized `actionsLabel` and supply `row.actions` independently of optional cells. Use
  `selection.trigger = 'checkbox'` where titles still open their destinations during selection. On wide shelves
  that fit, headers stay above the rows. Supply `--shelf-header-top` for a sticky page header. Narrow shelves
  move labelled dates beneath the work. `ShelfColumnPicker` changes the caller's column visibility and order. [Table columns](https://storybook.rezics.com/ui/?path=/story/data-display-shelves-table-columns--reorder-and-show)
- `ShelfTabs`, `ShelfTypeChips` and `ShelfToolbar` take caller-owned options and report changes.
  Sort, Filters and View open independently at both widths. `shelfViewOptions` offers large, medium and small
  covers, followed by List and Table. Choosing a cover size commits grid and size together. List and Table
  retain the last cover size. Table can expose an independent column picker under Show. Reset view clears
  layout, size and field overrides while keeping the order, filters and position.
  [Toolbar](https://storybook.rezics.com/ui/?path=/story/data-display-shelf-page--configurable)
- `ShelfEmpty` displays supplied copy and recovery actions for a new shelf, an empty status or a filtered result.
  Mount a `floating` [SelectionBar](../src/components/selection-bar.tsx) after the list and its pager, inside
  the list column. It reserves room for the final row, keeps the primary action visible and moves secondary
  actions into More on phones and narrow lists. The owner supplies an accessible count and clear action and
  restores focus if an operation retires the selection.
  [Empty state](https://storybook.rezics.com/ui/?path=/docs/feedback-shelf-empty--docs)

Browse each example at both toolbar widths. [Cover cards](covers.md#cover-cards) explains the tile and container contract.

## Numbered pages

Follow [the list navigation decision](../../../docs/design/lists.md#moving-through-a-list).
Use [IndexedPageNavigation](../src/components/page-navigation.tsx) for directly reachable page numbers.
Give it the first and last reachable address, the committed page, localized names and a link or a private
command. The component shares `numberedDestinations` and `PageJump` with limited cursor histories.
Keep the ordinary link usable with keyboard and modified clicks. Give long-page regions distinct names.
Use `OffsetPageNavigation` for a known range addressed by offset.

## Continue a scrolling list

Import [`useContinuousList`](../src/hooks/use-continuous-list.tsx) from `@rezics/ui/hooks/use-continuous-list`.
The feature owns the fetched window, retries, retention limit and cursors. The hook follows the document
by default. For an independently scrolling panel, supply its ref as `scrollContainer` and identify
the earlier edge with `previous.cursor`. Measurements, scroll events and position corrections stay local.
Mark rows with the configured `rowAttribute` and a stable key. Call the returned `rememberReadingRow()` before
changing layout to identify the batch to keep. A visible focused row takes priority over a row near the top.

The trigger distance is capped at 720 px and uses 80% of the document viewport height or
35% of the panel height. Recheck the supplied
`beforeAutomaticCommit` guard just before replacing rows in either direction. A hidden document, a disconnected
or inert edge, focus on the edge or a move away from it can invalidate a pending read.

- [Search](../../../apps/web/src/search/search-window/continuous.ts),
  [Home](../../../apps/web/src/features/feed/home-feed.tsx) and [Feeds](../../../apps/web/src/feeds/page.tsx)
  load on movement toward an edge. The default mode pauses for footer or editor focus, menus, dialogs,
  text selections and rows with busy or expanded controls. Require fresh movement after a read. Preserve a visible row when
  prepending previous results. Guard against a change of direction while that read is pending.
  See [feed browsing](../../../apps/web/src/features/feed/home.md#feed-browsing) for the user-facing limits.
- The [writing outline](../../../apps/web/src/studio/use-writing-outline.ts) loads automatically at either
  panel edge. Each stable row is its own focus target. If a focused row scrolls out and retires, focus can
  move to a visible row. The manuscript keeps its own selection and scroll position.
- [Thread replies](../../../apps/web/src/threads/continuous-replies.tsx) opt into `automatic: true`.
  A nearby edge can trigger a read before scrolling. Supply `retiringKeys` for rows the new window would
  remove. Protect visible rows, open controls, pending actions, selection and interactive focus. A static article focused by a
  fragment can hand focus to a visible article without scrolling.

Exercise both directions with a slow response. Open a dialog or menu, edit a field or select text
during a read and verify that an update cannot displace the interaction. Check the last visible row
and focus after a retry.
