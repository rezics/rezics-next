# Rezics UI

Start with the [UI Library](https://storybook.rezics.com/ui/?path=/docs/overview--docs).
Search for a task, export or import. Choose **All imports** to browse the package. A component name opens an
example. Its path opens the source. The [Web catalogue](https://storybook.rezics.com/?path=/docs/overview--docs)
shows where these choices fit into complete pages. Search there for “pager” or “account identity”.

## Choose a component

From the repository root, run `bun run guide select` to compare [fixed choices](#fixed-choices)
with commands or `bun run guide picker` for search. Start with the Web owner for data, navigation
and permissions. Use `@rezics/ui/<name>` for shared presentation and `@rezics/ui/shadcn/<name>` for a base control.
Import the theme from `@rezics/ui/styles.css`. The package root has no component exports.

### Pages outside the app

The [Desktop shell](../../apps/desktop/src/shell.html) and [Android recovery page](../../apps/mobile/native-assets/index.html)
need to open before Web can load. Their [shared CSS](src/native-page.css) styles ordinary HTML.
[Brand tools](../brand-tools/native-page.mjs) reads the light, dark and language declarations from
[the Web theme](src/styles.css) at packaging time. Keep action labels, availability and focus in the host.
Like the [Chromium network error page](https://chromium.googlesource.com/chromium/src/+/main/components/neterror/resources/neterror.html),
both pages bring their own assets. They leave browser zoom available. Check that the primary action remains
legible offline and that an unavailable chapter offers a retry without implying the copy is on the device.

### Fixed choices

Use [ChoiceField](src/patterns/choice-field.tsx) for one string from a known list. Give a clearable
choice its own localized item with value `''`. For grouped or multiple options compose Select.
See [fixed choices](docs/controls.md#fixed-choices) for form reset, change callbacks and native fallbacks.

### Entity picker

Use Combobox to filter suggestions. Use [EntityPicker](docs/identity.md#entity-picker) to look up a Subject
by identity. Try [matching titles](https://storybook.rezics.com/ui/?path=/story/forms-entity-picker--same-title)
and verify that the form submits the chosen ID.

### Choice controls

Use [Checkbox or RadioGroup](docs/controls.md#choice-controls) for visible options. Keep a server-rendered
checkbox operable while scripts load with [NativeCheckbox](https://storybook.rezics.com/ui/?path=/story/forms-native-checkbox--comparison).

### Catalogue filters

Use [FilterPanel](src/components/filter-panel.tsx) for labelled groups of visible choices.
Compose one `FilterLayout`. Keep short options over results and long names or tags in the right
[FilterRail](https://storybook.rezics.com/ui/?path=/story/forms-filter-panel--catalogue-sidebar).
Share `useFilterRail` between it and `FilterTrigger` so keyboard focus follows collapse and reopening.
Use `FilterSummary` only for values whose control is hidden. It measures the localized chips and Clear
action, then opens the same editor for the rest. Keep selected values in visible groups.
Use `layout="list"` for long names. Keep a group action beside its heading with
`labelAction` so the label remains a separate accessible name. On a phone bring the
groups together in one sheet.
See the [Books catalogue](https://storybook.rezics.com/?path=/story/pages-books-catalogue--catalogue-filters).

Use `FilterLink` for a result address and `FilterOption` for a local change. Set `selected` on the
current choice, including **Any** when nothing restricts the group. Mark **Any** with
`unrestricted` so the tinted check identifies only real selections. `FilterChip` removes one
criterion. Supply its localized removal label and either a destination or a local action.
Use `activeFilterClass` for a selected menu trigger or native choice with its own indicator.
The caller owns selection, labels, admission, paging and when to commit a draft.

### Bounded values

Use [Slider](docs/controls.md#bounded-values) to adjust a value such as zoom. Use [StarRating](docs/feedback.md#work-ratings)
to draft an overall or community work rating. [RatingSummary and RatingInput](src/components/rating.tsx)
provide population summaries and a standalone slider with immediate saving.
The [Subject control](../../apps/web/src/features/pages/rating-control.tsx) owns [voting](https://storybook.rezics.com/?path=/story/patterns-subjects-subject-rating--ready).

### Menu

Use [Button](src/shadcn/button.tsx) for one visible command, [Menu](docs/overlays.md#menu) for a choice of actions
and [ContentActions](src/components/content-actions.tsx) for shared content operations. Open More on
[Home](https://storybook.rezics.com/?path=/story/pages-discovery-home--signed-in) to see the actions admitted by
[ResourceMoreActions](../../apps/web/src/report/content-actions.tsx).

### Dialogs and sheets

Use [ResponsiveDialog](docs/overlays.md#dialogs-and-sheets) to keep one draft across a resize from desktop
dialog to phone sheet. Check [a long translated form](https://storybook.rezics.com/ui/?path=/story/overlays-responsive-dialog--long-copy-form).
Use Dialog when the editor needs a centered overlay at both widths.

### Toolbars

Choose the bar by what a command affects. Run `bun run guide toolbar` for imports and working examples.

| Scope                | Component                                                                                                                                    | Example                                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| A result set         | [ListToolbar](src/components/toolbar.tsx) places the heading or range, filters, order, view and actions in that order.                       | [Reorder a reading list](https://storybook.rezics.com/ui/?path=/story/actions-toolbars--organize-books)      |
| One work or document | [ActionBar](src/components/toolbar.tsx) keeps the identity and current state beside secondary actions and one primary command.               | [Preview and save a chapter](https://storybook.rezics.com/ui/?path=/story/actions-toolbars--chapter-actions) |
| Selected records     | [SelectionBar](src/components/selection-bar.tsx) keeps the count, primary command and exit mounted. More holds secondary commands on phones. | [Review selected entries](https://storybook.rezics.com/?path=/story/pages-library-entries--member-selected)  |

Use `ToolbarButton` from `@rezics/ui/toolbar` for a labelled command or disclosure. Pass an icon and
`compact` to hide the text and chevron when the viewport or the bar is under 40 rem. Keep the active
order legible first. Use `scopeClassName` to wrap a list heading as a unit before a command is stranded.
The bars supply grouping and spacing. The caller owns links, forms, permissions and persistence.
When the trigger shares its row with another command, use a menu, popover or dialog.
See [expanding in place](../../docs/design/components.md#expanding-in-place),
[order and view](docs/lists.md#order-and-view) and [placement](../../docs/design/components.md#controls-and-placement).

### Library navigation

[LibraryRailGroup and LibraryRailItem](src/components/library-rail/index.tsx) keep navigation and disclosure
independent. Supply links or buttons, localized names and known counts. The caller owns access, data windows
and the selected occurrence.

A dedicated navigation group [expands in place](../../docs/design/components.md#expanding-in-place)
even when `render` makes the name a link or button. In the
[Library sidebar](../../apps/library/src/renderer/library/sidebar/library-sidebar.tsx), track open groups
by ID so people can compare several lists and close each independently. The
[Web shelf](../../apps/web/src/library/workspace/collection-rail.tsx)
sets `membersInPopover` for a compact preview. Extra row actions such as Pin also put members in a popover.
[Try both controls](https://storybook.rezics.com/ui/?path=/story/data-display-shelves-library-rail--browse-collection)
with the keyboard or by touch.

### List presentation

[ViewPair and ViewMenu](src/components/view-menu.tsx) offer two direct controls or one menu of presets.
[MemberReadingItem](docs/lists.md#list-presentation) renders a Collection entry with its own Inspect detail.
[Switch views](https://storybook.rezics.com/?path=/story/pages-collections-showcase--books) from the
[toolbar](../../apps/web/src/library/collections/reader/collection-reading-toolbar.tsx). The [reader](../../apps/web/src/library/collections/reader/collection-reading.tsx)
owns selection.

### Content items

[ContentItem](src/components/content-item.md) keeps controls independent of the primary destination.
Use [FeedCard](src/components/feed-card.tsx) for the same item in Home, Search and release lists.
It composes one heading, optional linked byline, upper-right menu, full-width summary and lower actions.
Supply marked text with `titleContent`, a plain title and any precise accessible name from the result owner.
[Compare titles](https://storybook.rezics.com/?path=/story/pages-discovery-search--same-title)
in [Search](../../apps/web/src/search/results.tsx).

### Identity and disclosure

Keep a visible name beside the decorative [AccountAvatar](src/components/account-avatar.tsx).
[ResourcePreview](src/components/resource-preview.tsx) can add context to a link. [Identify senders](https://storybook.rezics.com/?path=/story/pages-account-inbox--mixed)
in the [Inbox actor](../../apps/web/src/inbox/inbox-notice-actor.tsx). Check [disclosure rules](docs/identity.md#identity-and-disclosure)
before supplying private details.

### Page through results

Use [IndexedPageNavigation](src/components/page-navigation.tsx) for directly reachable pages.
Pass a real address for public links or a callback for private commands. For local slices,
`OffsetPageNavigation` maps the row offset, size and count to the same controls.
In Web use [CataloguePageNavigation](../../apps/web/src/search/catalogue-page-navigation.tsx) for that range
and [VisitedPageNavigation](../../apps/web/src/search/visited-page-navigation.tsx) for visited cursors.
Try the editable gaps on [a large Shelf](https://storybook.rezics.com/?path=/story/pages-library-entries--member-large).
[Jump in Games](https://storybook.rezics.com/?path=/story/zones-game--catalogue) or
[return to a visited account page](https://storybook.rezics.com/?path=/story/pages-account-management-accounts--return-to-second-page).
See the [paging decision](../../docs/design/lists.md#moving-through-a-list).

## Work on a shared interaction

| Task                                                  | Owner guide                                                                                                     |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Find an import, run a story or refresh a primitive    | [Inventory, review and shadcn](docs/maintenance.md)                                                             |
| Lay out a form or pick a value                        | [Theme, fields and choices](docs/controls.md) and [control sizes](#control-sizes)                               |
| Open a menu or dialog and return focus                | [Overlays and navigation](docs/overlays.md) and [secondary button actions](secondary-actions.md)                |
| Distinguish records without exposing private data     | [Identifiers, identity and entity selection](docs/identity.md)                                                  |
| Handle reactions, deletion, progress or an empty view | [Feedback and missing content](docs/feedback.md)                                                                |
| Frame artwork or browse related works                 | [Cover, cards and work shelves](docs/covers.md)                                                                 |
| Build a list, switch views or continue scrolling      | [Lists and shelves](docs/lists.md) and [content rows with independent controls](src/components/content-item.md) |
| Reveal a spoiler, display a document or open media    | [Documents and media](docs/media.md)                                                                            |

Run [`bun scripts/storybook/ui-inventory.ts`](../../scripts/storybook/ui-inventory.ts) from the repository root
for searchable JSON. The [export map](package.json) defines the public imports.

## Control sizes

[Design Foundations](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--foundations)
shows the installed controls side by side. Keep Maia's sizes and Neutral state colors. Choose the control by
what the reader can do, then choose its density. Sizes below are CSS pixels at a 16 px root. Use the shared
spacing scale in code. Count the entire box, including borders and any inset around a single-line field.

| Use                                 | Button size     | Single line | Wrapping label          |
| ----------------------------------- | --------------- | ----------: | ----------------------- |
| Inline tool                         | `xs`, `icon-xs` |          24 | Keep inline tools short |
| Repeated action in a row            | `sm`, `icon-sm` |          32 | `ui-control-sm`         |
| Standalone action, search or filter | default, `icon` |          36 | `ui-control`            |
| Prominent action                    | `lg`, `icon-lg` |          40 | `ui-control-lg`         |

Write a short action that makes sense where it appears. An action on a notification can say **Mark as read**.
Use **Mark all as read** only when it covers the whole set the reader expects. If the action covers a range,
show its boundary beside the control before activation. Keep consequences visible without hover.
Let a row break between controls first. A translated label can still wrap at high zoom or in a narrow space.
Show the ordinary action in the catalogue and keep forced wrapping in a focused regression story.

Let the full visible action supply its accessible name, including a displayed audience or price. Append
the target when repeated actions need context. Keep supporting status beside a link and reference it
with `aria-describedby` when it helps identify the destination. A speaker should be able to activate
the control using the words on screen.

Use the matching size on Button and on links styled with `buttonVariants`. Name icon controls. The wrapping
classes let labels break, keep their minimum height and reserve a touch target. Add `ui-touch-target` to an
independent icon or other control needing the same target without label wrapping. On a viewport below 48rem
or with a coarse primary pointer, reserve at least 44 × 44 for these actions. Give each target its own space.
Allow the toolbar to wrap before clipping labels or overlapping adjacent controls. Preserve explicit larger
targets for confirmations, reader controls and other journeys that require them. Grouped inputs share one frame.

Use the [Button variants](src/shadcn/button.tsx) and [target utilities](src/styles.css).
The [control-size check](../../scripts/ui-controls.ts) points here for corrections.
See [shape, spacing and type](docs/controls.md#shape-spacing-and-type) for grouped controls and fields.
