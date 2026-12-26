# Rezics UI

Start with the [UI Library](https://storybook.rezics.com/ui/?path=/docs/overview--docs).
Search for a task, export or import. Choose **All imports** to browse the package. A component name opens an
example. Its path opens the source. The [Web catalogue](https://storybook.rezics.com/?path=/docs/overview--docs)
shows where these choices fit into complete pages. Search there for “pager” or “account identity”.

## Choose a component

Start with the product behaviour. Run `bun run guide select` to compare
[fixed choices](#fixed-choices) with commands and `bun run guide picker` for search. A Web owner already handling the data, navigation or permissions is the first
place to look. For shared presentation use `@rezics/ui/<name>`. For a base control use `@rezics/ui/shadcn/<name>`.
Import the theme from `@rezics/ui/styles.css`. The package root has no component exports.

| Task                     | Shared choice                                                                                                                                                                                                                                                             | Web example and owner                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Switch list and grid     | [LayoutSelect](src/components/layout-select.tsx) chooses among supported views. [MemberReadingItem](src/components/list-presentation.tsx) renders a Collection entry with its own Inspect detail.                                                                         | [Switch views](https://storybook.rezics.com/?path=/story/pages-collections-showcase--books) in the [Collection toolbar](../../apps/web/src/library/collection-reading-toolbar.tsx). The [reader](../../apps/web/src/library/collection-reading.tsx) owns selection.                                                    |
| Page through results     | [Pagination](src/shadcn/pagination.tsx) supplies markup. Use [CataloguePageNavigation](../../apps/web/src/search/catalogue-page-navigation.tsx) for known positions and [VisitedPageNavigation](../../apps/web/src/search/visited-page-navigation.tsx) for known cursors. | [Jump in Games](https://storybook.rezics.com/?path=/story/zones-game--catalogue) or [return to a visited account page](https://storybook.rezics.com/?path=/story/pages-account-management-accounts--return-to-second-page). See the [paging decision](../../docs/development/design/lists.md#moving-through-a-list). |
| Link a result            | [ContentItem](src/components/content-item.tsx) keeps secondary controls independent. [SearchResultRow](src/components/search-result.tsx) carries highlighted matches and credits.                                                                                         | [Compare titles](https://storybook.rezics.com/?path=/story/pages-discovery-search--same-title) in [Search](../../apps/web/src/search/results.tsx).                                                                                                                                                                     |
| Identify an account      | [AccountAvatar](src/components/account-avatar.tsx) is decorative. Keep a visible name. [ResourcePreview](src/components/resource-preview.tsx) can add context to a link.                                                                                                  | [Identify senders](https://storybook.rezics.com/?path=/story/pages-account-inbox--mixed) in the [Inbox actor](../../apps/web/src/inbox/inbox-notice-actor.tsx).                                                                                                                                                        |
| Show or collect a rating | [StarRating](src/components/star-rating.tsx) collects a work score. [RatingSummary and RatingInput](src/components/rating.tsx) cover summaries and other scales.                                                                                                          | [Try Subject rating](https://storybook.rezics.com/?path=/story/patterns-subjects-subject-rating--ready). The [Subject control](../../apps/web/src/features/pages/rating-control.tsx) owns voting.                                                                                                                      |
| Offer a command          | Use a [Button](src/shadcn/button.tsx) for a visible command, [Menu](src/components/menu.tsx) for a choice of actions and [ContentActions](src/components/content-actions.tsx) for shared content operations.                                                              | Open More on [Home](https://storybook.rezics.com/?path=/story/pages-discovery-home--signed-in). [ResourceMoreActions](../../apps/web/src/report/content-actions.tsx) owns the permitted actions.                                                                                                                       |

For more choices see [fields](#form-fields), [menus](#menu), [dialogs and sheets](#dialogs-and-sheets),
[identity](#identity-and-disclosure), [covers](#cover), [lists](#lists), [shelves](#shelves) and
[media](#media-image). Use `@rezics/ui/responsive-dialog` to keep one open interaction across a resize
between Dialog and phone BottomSheet.

## Inventory and local review

From the repository root, run `bun scripts/storybook/ui-inventory.ts` for the same task choices and import
inventory as JSON. Each module lists a package entry, named runtime exports, source and matching story file
when present. A `shownIn` story ID identifies a use inside another component. Module paths start at `packages/ui`. A task’s `webSource` starts at `apps/web/src`. The inventory
reads the [export map](package.json) for components, patterns, hooks and shadcn. It includes helpers and compound parts. Styles, assets and Editor
have their own entry points. **Source only** means the UI index has no matching public example by component
path, companion story file, linked use in another story or task-linked Web example. A larger example may still use the module.
For [feed browsing](../../apps/web/src/features/feed/home.md#feed-browsing), search for `useContinuousList` and follow the Web example to exercise the behavior inside Home.

Run `bun run storybook` in this directory to review components. Run `bun run check` to type-check the package and run its unit and accessible browser story tests.

For isolated local agent inspection, follow [Storybook agent access](../../docs/development/storybook/preview.md#agent-access).
The UI dev server exposes native component documentation through `/mcp`. Use `docs-list` and `docs-show` to check
the available IDs and props. Set Web's `STORYBOOK_UI_URL` to this UI server's origin when composing both catalogues.

[UI browser checks](tests/stories.test.ts) group shared components and shadcn primitives separately. The
[Editor selection](../editor/tests/editor-stories.test.ts) uses the same runner in the Editor package. Each selected
file must have passing results. An isolated unnamed-button fixture must fail its accessibility check.
Add interactions to the relevant story and extend the selection when a new file owns that behavior.

Tests run in a private network namespace that holds only loopback, so changes to the host's network interfaces cannot interrupt browser requests. Run one test file with `bun run test <file>` to use the same isolation. Run `bun run test:stories:slow-frames` after changing a story or an editor or overlay component: it delays every animation frame by 400 ms, which reproduces the failures a loaded host causes.

The logo red (`--brand`) marks identity and highlights rating graphics. Use Neutral `--primary` for primary actions. Reserve `text-destination` for navigational cues alongside weight, an underline or an icon. Source Serif 4 sets the cover placeholder's title and Work titles marked inside documents; titles in rows, cards and page headings use Manrope. Fonts are self-hosted, with locale CJK fallbacks, and theme selection belongs on `<html>` without a script: `.dark` or `.light` is explicit, and no class follows the system preference. Mark the logo with `fill-brand` or `stroke-brand`.

## shadcn components

When the existing package has no suitable component, check [SHADCN.md](SHADCN.md) for the upstream registry, purpose and add command. Add the shadcn component when one exists. Build our own only for what shadcn does not offer, and say so in that component's doc comment.

The package uses the official shadcn Maia style (`base-maia`) with Base UI and the Neutral palette in light and dark mode. `apps/web/components.json` shares that configuration, so running `bunx shadcn@latest add <name>` from either directory writes into `packages/ui`.

- The shadcn CLI owns `src/shadcn/`. Import them as `@rezics/ui/shadcn/<name>`; the package root is empty and consumers use explicit component entries.
- `src/components/` holds only what shadcn does not offer: the site's components (`Cover`, `Reactions`, `ContentActions`, `ReportDialog`, the rating components, `MediaImage`, `EntityPicker`) and a few small helpers and display pieces with no shadcn counterpart. A component there never wraps a control that shadcn provides.
- `src/patterns/` holds shared compositions for arranging fields and actions, selecting files, and revealing
  details. Export each pattern through its own `@rezics/ui/<name>` entry. Patterns use the shared theme and base
  controls. Product forms supply localized copy, field values, validation, permissions, and submission.
- Official Neutral tokens live in `src/styles.css`. Rezics keeps font stacks, CJK fallbacks, system and explicit dark handling, animation hooks still required by custom components, safe-area and scroll behavior, the hitbox utility, logo identity, and minimal aliases so those components keep working. The aliases point at official surfaces and tokens. They do not recreate a palette, radius scale, shadow language or control-state theme. `aura-canvas` and `aura-surface` are flat official surfaces. Domain status colors are semantic aliases of official tokens.
- Stories for shadcn components live in `src/components/shadcn-<name>.stories.tsx`, beside other stories
  outside the CLI-owned source directory. Browse them by use in the [UI Library](../../apps/web/.storybook/README.md#ui-library).
- `shadcn-sync.json` records the last successful sync time and CLI version. The daily GitHub check opens one shared `shadcn-sync` issue when that sync is more than seven days old; it never syncs components. Anyone with repository issue access can also run `bun run shadcn:sync-check` in this directory.
  The workflow uses the repository's `shadcn-sync` label and the built-in GitHub Actions token.
- Whoever takes the issue runs `bun run shadcn:sync` here as an ordinary task. It re-adds every cloned component from `shadcn@latest`, refreshes `shadcn-registry.json` and `SHADCN.md` with `scripts/shadcn-index.ts`, pins dependencies exactly, updates the sync record and shows the diff. Review all changes and run `bun run check` before committing. Include `Closes #<issue-number>` in the sync commit message; the issue closes when the commit reaches the default branch. The sync never runs automatically, so people do not redo it in parallel.
- To refresh only the capability index outside a sync, run `bun scripts/shadcn-index.ts`; `--offline` regenerates `SHADCN.md` from the committed registry snapshot.

## Control sizes

[Design Foundations](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--foundations)
shows the installed controls side by side. Keep Maia's sizes and Neutral state colors. Choose the control by
what the reader can do, then choose its density. Sizes below are CSS pixels at a 16 px root. Use the shared
spacing scale in code. Count the entire box, including borders and any inset around a single-line field.

| Use | Button size | Single line | Wrapping label |
| --- | --- | ---: | --- |
| Inline tool | `xs`, `icon-xs` | 24 | Keep inline tools short |
| Repeated action in a row | `sm`, `icon-sm` | 32 | `ui-control-sm` |
| Standalone action, search or filter | default, `icon` | 36 | `ui-control` |
| Prominent action | `lg`, `icon-lg` | 40 | `ui-control-lg` |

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

### Shape, spacing and type

- Use rounded ends for ordinary single-line inputs, action buttons and standalone toggles. Use a circle for
  a person or an icon-only action. A picture can be smaller than its trigger. Multiline fields keep their
  installed `rounded-xl` corners.
- Apply the radius at the exposed boundary. Use straight seams inside a joined control. Keep full-width headers,
  tables and edge-to-edge row bands straight. Use `shellNavigationLinkClass` for inset navigation in sidebars
  and their phone drawers. Icons, disclosure rows and links share the same label inset and rounded ends
  through hover, focus and selection. A content row uses the [ListRow overlay](#lists) only during interaction.
- Keep standard popovers and standalone cards at `rounded-2xl` (18). In a menu with one spacing unit (4) of
  padding, `rounded-xl` (14) on the rows follows the panel's contour. Forms have their own spacing. Dialogs
  use the installed `rounded-4xl`. Preserve artwork ratios and the Cover frame.
- Keep controls on the same centerline. Start with a 2-unit gap (8) between independent actions, 3–4 units
  (12–16) between related fields and 6 units (24) between sections. Let content and translated labels grow.
  Keep the shared interface font for controls, headings and labels. Use medium 14 px labels, 12 px supporting
  text and 16 px action icons at the ordinary size. Let input text remain readable on phones.
- Keep focus visible independently of hover, selection and the current page. Use the installed foreground,
  background, accent, muted, primary, destructive and ring roles in both themes. Keep selection legible in
  forced colors. A state change should preserve the trigger's dimensions and the position of adjacent controls.

### Connected choices

Use the [choice control styles](src/patterns/choice-controls.tsx) from `@rezics/ui/choice-controls` on the
installed ToggleGroup (`variant="outline"`, `spacing={0}`, `choiceGroupClass`) and its items (`choiceItemClass`).
Use `choiceToggleClass` on an independent outline Toggle. For a required choice, pass the applied value as a
one-element array and ignore an empty change. Use tabs for peer panels and links for destinations.

For a small set of stateful local panels, pass the active value to `useVisitedTabs` from
`@rezics/ui/hooks/use-visited-tabs` and set `keepMounted={visited.includes(value)}` on each
`TabsContent`. Reset the owning tree when its reading scope changes. Use unique IDs across retained
panels. Base UI marks an outgoing panel inert immediately, so let the shared styles take it out of
layout and avoid measuring a hidden panel as a zero-width resize.

When four choices need two rows on a phone, use `choiceGridGroupClass` and `choiceGridItemClass` together.
When the final choice is hidden below `sm`, add `choiceMobileEndClass` to the last visible item. Keep longer
sets of independently framed chips in a scrollable row with room for keyboard focus.

In Inbox, All and Unread choose the scope. Mention can combine with either. Keep the previous applied selection
while a replacement is pending. Reuse the same connected choices on directories and Library controls.
[Control lint](../../scripts/docs/source-checks.md#ui-control-lint) flags new page overrides. Put repeatable
roles here, keep generated shadcn source intact, and show changes in Design Foundations and a real consuming story.

## Presentation surfaces

Use aligned headings, type and spacing for ordinary page sections. Use the shared `Card` from
`@rezics/ui/shadcn/card` for a self-contained preview that benefits from the theme's card surface. Its fill and
spacing describe the grouping. Keep the outside edge free of borders, rings and outline-like shadows, including
slot overrides. Header or footer separators can distinguish content within the preview.

Use flat `ContentItem` rows for feeds and lists. The owning list may add simple dividers between repeated rows.
Cover tiles keep their artwork frame and use the shared focus and selection affordances. Keep visible control
boundaries and feedback for keyboard focus, selection, dragging and errors. Keep separators that describe a table
or divide regions within a control.

### Spoilers

Wrap a complete, admitted row in `SpoilerBlur` from `@rezics/ui/spoiler-blur` to leave its shape visible while
blurring its contents. Supply localized `label` and `hideLabel` for the disclosure button's accessible name
and native hover tooltip. The blurred row has no visible icon or caption. A pointer cursor and a keyboard
focus ring indicate the target.
Click anywhere on the row or use Enter or Space to reveal it. Focus moves to the revealed content.
The button disappears and Tab reaches the links and actions. Selecting text and following links leave the
content visible. Disclosure belongs to this reading only. Reloading the page starts again with the reader's
normal spoiler threshold. Never save local reveals in the account, URL or browser storage.

Block rows default to one-way disclosure. Set `allowRehide` for a compact crossed-out eye next to the revealed row.

Keep headings and controls that disclose the spoiler inside the wrapper. Key the wrapper by content and
occurrence. Changing `ReadingDisclosureScope` or `resetKey` clears a previous reveal. Keep the same wrapper
with `gated={false}` when a settings change admits a visible child whose state should survive.

Only supply content the reader is allowed to receive. The normal blurred children remain in the DOM.
Nested `Cover` and `MediaImage` frames defer their image URLs until disclosure. For other media, portals,
focus effects or evidence that should mount only on request, use `defer`. Supply a passive
`placeholder` matching the row with an admitted excerpt or a cover frame. The fallback has two blurred lines
and can change height on reveal. Re-hiding unmounts deferred children. `canReveal` checks a retained interaction
at activation time. Use `onOpenChange` to retire any related panel mounted outside the wrapper.

Use `InlineSpoilerBlur` from `@rezics/ui/inline-spoiler-blur` inside a paragraph. Its localized button is
the entire concealed presentation, including before styles load. Mount the passage and move focus to it
on activation so Tab can reach its links. Web readers enable `allowRehide` for a visible trailing hide button.
That button and Escape within the passage or its controls restore focus to the same reveal button, including
after scrolling to the end of a long passage. Editable draft decorations belong to the editor.

## Identifiers

First decide [whether a reference belongs here](../../docs/development/design/components.md#comparing-identifiers).
For an inline reference import `ShortIdentifier` from `@rezics/ui/short-identifier`. Web supplies
translations through [ResourceIdentifier](../../apps/web/src/resource-identifier.tsx). Pass the exact
`value`, only the disclosed IDs in the comparison group as `peers`, and localized `labels` for
`copy` (Copy full ID), `copied` and `failed`. Omit peers for a standalone value. An optional `label`
names the target for assistive technology and the copy hint. Use `full` for deliberate exact inspection.

When the need for a reference depends on the surrounding list, call `identityPeers(items, id, visible)`
once for that list. Return each unique record key from `id` and an array of its displayed facts from
`visible`. For example, use the printed date at the page's precision, without hidden seconds. The map
provides `peers` only for records with the same visible facts. Reserve a separate fallback for unnamed
records when someone must recognize a target even in isolation. If a selection outlives its result
page, retain `identifierPreview(value, peers)` with that choice and pass it as `preview` to preserve
the same distinguishing characters without retaining the other records. Replace the preview with
the choice when the reader or the selected ID changes.

The dotted, tinted text is one button. Hover or focus to read the exact value. Activate by touch,
click or keyboard to copy the original. Confirm a successful copy briefly without repeating the
full value over the surrounding facts. A failed copy leaves selectable text.
Keep this button outside links, labels and other controls. Inside a selection or navigation control,
use `shortenIdentifier(value, peers)` as plain text and offer inspection at the destination.
Short values and readable slugs stay intact. For shared prefixes and suffixes the
[edition example](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--edition-identifiers)
shows how differing characters disambiguate records. Where people search by an established ID prefix,
set `prefixLength` on the button and pass the same number as the third argument of
`shortenIdentifier` in the choices. This keeps a contiguous prefix, extending it through the first
difference among visible peers. For SHA-256 releases the ordinary abbreviation compares digest
characters. Copy and exact inspection preserve the full original value, including its `sha256:` tag.

## Form fields

Compose `FormSection`, `FormFields`, and `FormActions` from `@rezics/ui/form-layout` for forms that need a
labelled section, fields that stack on a phone, or a wrapping action row. Hosts supply section headings and
localized help. Section spacing aligns the headings and fields. Compose shadcn `Field` controls inside the layout
and keep submission, errors, and field names with their owning form.

Use `FileDropzone` from `@rezics/ui/file-dropzone` for a native file field that also takes dropped files.
Supply localized instructions and drop errors, a field label, and the accepted types. The caller owns file reads,
validation for submission, and upload. The native input carries the selected files for both interactions.

Use `NativeTextDisclosure` from `@rezics/ui/native-disclosure` for an excerpt that can be read in full on the same
page. Supply the excerpt, the admitted full text and localized “Read more” and “Show less” labels. The browser
handles activation, focus and the open state before hydration. Use `NativeDisclosureSummary` inside an existing
`details` to preserve its attributes and handlers, with localized open and close labels or its existing specific
action. Text summaries include a state chevron. When supplying a direct SVG child, include the
interaction cue in that custom layout. `NativeDisclosure` uses an inline, keyboard-focusable summary and a separator above the revealed body.
Use `DisclosureLabels` inside a button with `aria-expanded` when the caller owns the open state. A row that
leads to a full view uses a link with an end chevron.

### Fixed choices

For one value from a known list use [ChoiceField](src/patterns/choice-field.tsx). See the
[edition form](https://storybook.rezics.com/ui/?path=/story/forms-choice-field--default) and
[feed editor](../../apps/web/src/feeds/editor.tsx). Give it one list of stable string values and
localized labels. The same list supplies the current label, options and submitted value.

```tsx
import { ChoiceField } from '@rezics/ui/choice-field';

<ChoiceField
  label={labels.edition}
  name="edition"
  value={edition}
  onValueChange={setEdition}
  items={[
    { value: '', label: labels.noEdition },
    ...editions.map(({ id, title, lang, available }) => ({ value: id, label: title, lang, disabled: !available })),
  ]}
/>
```

Use `label` for a complete field. With an existing label, pass its target `id`, `aria-labelledby` or an
accessible name on the trigger. Use `defaultValue` for an uncontrolled form. It defaults to the first enabled
item. Resetting that form restores the default value and its label. An explicit empty item clears to `''` and submits
that string. It fails `required` validation.
Use `wrap` when the end of a long label distinguishes two records, as in [Atlas sheets](../../apps/web/src/atlas/studio-fields.tsx).
Use `onValueChange` for effects such as protecting an unsaved draft or clearing a previous error.
The [report editor](../../apps/web/src/benchmarks/report-editor.tsx) passes the same callback to its
fields and the form. A choice updates `FormData` without firing a native change event on the form.
Keep a retained unavailable value in the list with its label and `disabled`. The caller owns availability,
validation, saving and the route. [Gallery](src/components/gallery.tsx) updates its media immediately
while retaining the choice.

- For commands or destinations use a button, a link or [Menu](#menu). For example,
  [pinning a feed](../../apps/web/src/shell/sidebar-customizer.tsx) changes the draft on activation.
- For filtered suggestions use [Combobox](src/shadcn/combobox.tsx). For a Subject lookup by identity
  use [EntityPicker](#entity-picker). Use [Checkbox or RadioGroup](#choice-controls) for visible options.
- Compose [Select](src/shadcn/select.tsx) directly for grouped options, complex items or multiple values.
  Supply `items` for the closed label, label the trigger and preserve the field name and submitted values.
  The [Select patch](patches/shadcn/select.patch) keeps scalar `data-value` available for locale-independent
  interactions. It maps the empty choice (`null` in Select) to `''` and omits objects.

An HTML `<select>` belongs only at a browser form boundary that must work without scripting.
The [search GET field](../../apps/web/src/search/get-choice-field.tsx) preserves edits and focus across
hydration. [Library copies](../../apps/web/src/library/copies-fallback.tsx) and
[rating](../../apps/web/src/features/pages/rating-control.tsx) provide fallback forms.
For navigation without JavaScript, use links or submit buttons.

### Bounded values

Use [Slider](src/shadcn/slider.tsx) to adjust a bounded value. Pass one array entry per thumb in `value`
or `defaultValue`. Connect a visible label with `aria-labelledby`. Show the current value beside it and
update the preview from `onValueChange`. [Zoom an avatar crop](https://storybook.rezics.com/ui/?path=/story/forms-slider--default)
uses the same `locale` and `format` for the readout and native range. In
[Profile](https://storybook.rezics.com/?path=/story/pages-account-settings--profile-workspace), choose a PNG or JPEG
to try position and zoom together. [ProfileAvatarCrop](../../apps/web/src/settings/profile-avatar-crop.tsx)
owns the preview and passes changes to the draft.

Use `thumbProps` for a [custom value such as Muted](https://storybook.rezics.com/ui/?path=/story/forms-slider--named-single).
The range input carries that text. The root labels the group. Compose
[separate Base UI thumbs](https://storybook.rezics.com/ui/?path=/story/forms-slider--named-range) when the two
ends need distinct names. For a vote use [RatingInput](https://storybook.rezics.com/ui/?path=/story/forms-rating--rate-with-one-control)
or the [Subject rating control](../../apps/web/src/features/pages/rating-control.tsx) for its question and audience.
Both distinguish an unrated question from a value on its scale.

Ordinary inputs, grouped comboboxes and select triggers align with the default Button in a form row. Inline combobox tokens and editor tools use compact sizes. Keep pointer targets within their own control or the space reserved for it. Grouped inputs keep their shared boundary. Focus, invalid and disabled states use the shared component styles.

## Symbol pickers

Use the separate leaf entries from an open surface. `@rezics/ui/emoji-picker` supplies
`EmojiPicker`, a localized Unicode catalogue with search, keyboard selection, and skin tone.
It uses [Frimousse](https://github.com/liveblocks/frimousse) with pinned
[Emojibase](https://emojibase.dev/docs/datasets/) data from a same-origin bundle for the
requested interface locale. No request leaves the application for a lookup, and the picker
does not store any account preference or visit. Hosts receive only `{ kind: 'emoji', emoji }`.
The normal platform emoji font renders the selection.

`@rezics/ui/icon-picker` supplies `IconPicker` and `defineIconCatalogue`. Define a catalogue of installed glyph
components with stable, unique IDs, localized labels and optional keywords. Search ranks the complete local catalogue
and mounts at most 24 options. Each page is replaceable and editing the query returns to the first page.
The picker returns `{ kind: 'icon', id }` from that catalogue. Use the same catalogue's
`resolve` at readback to reject unknown IDs; it never interprets an ID as CSS, HTML or a URL.
Neither picker owns rendering of a stored avatar, document mutation, media, persistence,
confirmation or authorization. Compose the existing host dialog/sheet and lifecycle for those.

## Dialogs and sheets

`DialogContent` and `AlertDialogContent` keep their centered widths and are bounded by the dynamic viewport with safe-area gutters. Their popup is the vertical scroll container, so long forms, descriptions, the close control and final actions stay in one reachable flow. Long unbroken text wraps within the popup. `SheetContent` keeps its selected edge and width, uses the dynamic viewport between safe insets, and scrolls long content inside the panel; `SheetFooter` does not shrink when the panel is constrained. `AlertDialogAction` remains a plain button: the caller performs the confirmed action and decides whether pending work blocks dismissal.

The shared defaults use `cn`'s caller-last class merging. Explicit `className`, `style`, refs and primitive props remain
forwarded, so existing `max-h-*`, `overflow-*` and width utilities keep their caller override behavior. A popup with a
nested scroll owner can keep that contract by supplying its existing explicit overflow class (as `CommandDialog` does);
avoid adding a second unconstrained scroller inside custom content. The shared scroll bounds do not replace caller-owned
pending, confirmation or close behavior.

## Menu

Choose [Menu](src/components/menu.tsx) for a list of commands, such as the Library shelf’s status submenu.
[ContentActionMenu](src/components/content-actions.tsx) gives custom commands and links a compact More
button, as in [thread activity](../../apps/web/src/threads/thread-activity/view.tsx).
[ContentActions](src/components/content-actions.tsx) adds the standard content commands and their dialogs.
In Web, use [ResourceMoreActions](../../apps/web/src/report/content-actions.tsx) for a resource with a
canonical destination and reader permissions. See [Home](../../apps/web/src/features/feed/home-feed-actions.tsx).

For repeated More buttons, pass the row’s visible title as `contentTitle`. The localized action and target name
the button and its anchored menu. A phone sheet covers the row, so its short action heading has a separate
target description. Leave the title out when the row discloses no identity. Never infer it from a URL or share payload.

Use `Menu` from `@rezics/ui/menu` for package menus. It takes one ordered entry list for items, links, radio groups,
submenu pages, separators and destructive actions. Below the `md` breakpoint, or with a coarse primary pointer, the
menu defaults to a bottom sheet with a title and rows at least 44 px high. Sidebar navigation uses
`sheetSide="left"` for a full-height drawer with horizontal dismissal. On wider fine-pointer screens it opens as
a dropdown anchored to its trigger. Both triggers are available on first render. Keyboard focus or pointer down starts loading the
corresponding panel, including gesture controls for a sheet. Menu labels, including the title and Back control, come from the caller's native
locale messages. A submenu becomes a sheet page. Browser Back returns to the previous page and then closes the sheet.
Closing a nested sheet leaves the outer drawer and its draft open. If a command removes or disables its own
trigger, the caller moves focus to the result, as in [sidebar customization](../../apps/web/src/shell/sidebar-customizer.tsx).
An enabled choice closes the sheet even during its opening animation, unless the item requests `keepOpen`.
Selecting a radio value closes the menu once. Escape closes either form, and focus returns to the trigger.
A navigation Menu can register a phone opener through `navigationOpener`. Its current button owns focus return
when the user dismisses the sheet, including an immediate Escape during opening. A route change or successful
selection cancels this return. A second trigger never creates another sheet or history entry.
Decision: current item and link entries retain `aria-current="page"` and show a decorative location-pin marker at
the end of their row in both forms, including submenus. The marker adds no accessible-name text and is distinct
from radio selection. Entry labels (items, links, submenus and radio options) wrap, including unbroken words,
within viewport-bounded dropdown panels and the sheet width. Markers and submenu arrows keep their space;
multiline rows grow with wrapped labels above that minimum height. This treatment belongs to entry rows, not custom content.
Decision: disabled link entries expose `aria-disabled="true"`, have no native destination or keyboard stop, and
never select or close either menu form. Their labels and current markers remain visible; enabled neighbors retain
native navigation. The `DisabledCurrentLink` story covers both presentations with fixture destinations.
Custom menu content with client-side links can set `closeOnNavigation` to dismiss the menu when a destination is
selected. Selecting the exact current address dismisses the menu and returns focus to its opener. The full URL
comparison includes query and fragment. Pass the router's public address as `navigationAddress` when the menu
belongs to a routed visit, including memory-router previews.

Decision: accepted contextual document choices call `dismissMenuForNavigation(physicalHost)`; `closeOnNavigation`
admits that event and primary same-window anchors through the physical DOM, including route-owned portals. Call
only after admitting a choice or its existing dirty-switch review. Destination wrappers with
`data-menu-navigation-selection` take responsibility for admitting both their anchors and buttons through this
seam. Expansion, More, Retry and refused or pending selections do not signal selection. Modified links, downloads
and new-window links retain native behavior. Ordinary dismissal restores the opener. A different address or an
admitted contextual choice leaves focus to its destination or review and retires queued opener restoration. Reopening, caller replacement and
unmount also cancel that restoration. Hosts pass a `navigationScope` identity so retiring a route or reader also
cancels pending focus after its panel has closed. The shell guide lists the installed consumer coverage.

For a custom list, place `ui-menu-list` on the outer element passed as content and `ui-menu-row` on its links,
disclosure summaries and action buttons. This opts into a 4 px desktop inset and aligned 36 px rows with
room for longer labels. Keep identity blocks, forms and explanatory text outside the row treatment.
Leave the ordinary 16 px inset on custom form panels.

Caller-supplied content remains a form or link panel; `Menu` does not convert it to menu entries. On desktop, the
panel uses the shared anchored Popover, sizes to its content between a 16rem minimum and 32rem maximum, and clamps
both limits to the available viewport width. It flips or shifts around its trigger and bounds its height to the
available space. The Popover owns vertical scrolling and repositions when its trigger, viewport or content changes.
Inputs, choice fields and textareas remain keyboard reachable. Initial focus moves to the first tabbable control.
Escape restores focus to the trigger. An outside press closes the panel while leaving focus on the clicked control,
and a primary-navigation link remains exempt from outside dismissal. On phone, custom
content stays in the BottomSheet and its body owns scrolling. Avoid adding a second viewport-height scroller inside
custom content.

Callers use `Menu` or a component built on it; they never import shadcn's dropdown primitive to implement a
menu. `editor-selection-menu.tsx` is a floating formatting toolbar over a text selection, not a menu. `cover.tsx`'s
credit control is not a menu.

- **Operation:** Render a menu and its entries.
- **Touches:** No new reads; rendering only, over data the page already loaded.
- **Bound:** Constant work per entry rendered.
- **Growth check:** None; no read path changes.

## Bottom sheets

Callers use `Menu` or `BottomSheet` and never import the shadcn drawer. Every bottom sheet shows a grab handle, title
and Done control, and keeps safe-area padding below its scrollable body.

## Editor and document body

The editor, static reader, schema bridge and prose styles are owned by `@rezics/editor`. See the
[editor product contract](../../docs/editor.md) and [package integration guide](../editor/README.md).
UI supplies their generic primitives and does not import or re-export the editor.

## Content feedback

The vote pill presents two directions and a single net score. The reader’s current choice fills its arrow
and colors the group with `--vote-up` (derived from brand red) or `--vote-down` (destination blue).
The score can have either sign in either state. Unselected groups use the same neutral surface as adjacent
actions. The visible surface stays compact while each touch target has its own reserved space.
Other admitted reactions use the labelled smile-plus picker. Chips retain the text trigger and primary selection.

`Reactions`, `ContentActions`, `ReportDialog` and the rating components use the shared `Menu` for choices and overflow actions, with shadcn primitives for buttons, confirmations, dialogs, fields, textareas, sliders and badges.

- On a detail page the reaction cluster sits top right and reporting lives in the `ContentActions` overflow menu; there is no visible report button.
- `ReportDialog` groups the reason choices and additional details in consecutive form sections. The selected reason
  has a visible row state, and the character count sits beside the details hint when space permits. The verification
  slot and submission actions follow the fields within the dialog's scroll area.
- `Reactions` offers upvote, downvote, like, love, laugh, insightful and sad unless the caller narrows the permitted kinds. Each reader has one slot per target. `disabled` turns the chips and the React trigger off until the page has hydrated.
- `RatingBands` displays the admitted score ranges and counts shared by Subject reviews and the standard rating examples. Supply links for filtering only where a review destination exists. The caller owns scale, population and publication checks.
- `RatingSummary` shows the headline population and its count. Use `wholePointBands` for the standard ten-point question. Other questions retain their own histogram. Keep other populations and imported scores separate. Below threshold, show the missing votes. An empty population has no score.
- [StarRating](https://storybook.rezics.com/ui/?path=/story/forms-rating--quarter-stars) edits a standard work vote in quarter-stars or by typing a score. Pass the stored integer units or `null` and stage changes locally. The [Subject editor](../../apps/web/src/features/pages/rating-control.tsx) owns the draft, audience, Save and Clear.
- `RatingInput` is one slider over the question's scale plus a clear button. It works in displayed points and reports stored units, saves optimistically and rolls back with an announced message when saving fails.

## Identity and disclosure

Recognizable supplied human identity leads; a missing label is unavailable, never an invented name. Known, unknown
and explicitly deleted records remain distinct, and only an explicit deletion reason permits a deleted tombstone.
Withheld identity must not enter markup or attributes, including inside a closed disclosure. Optional technical
details never hide essential warnings, permission/status, unknown outcomes or the decision identity beside an
action. Full exact dangerous operands remain inspectable before confirmation. Presentation adds no row hydration,
name lookup or fabricated richer fields.

Use `AccountAvatar` beside the supplied name, address or identifier. Pass the same admitted account
ID across surfaces for a stable local colour and use `initials` on the label available in that context.
Pass `src` only for a portrait already admitted with this identity. Removing the portrait or failing to
load it restores the same fallback at every size, including `sm` for compact rows. Supply `organization`
only for a known organization. Use a generic icon for missing labels and a null ID for concealed accounts.
Two people can share initials and colours. Keep the identifying text visible, including the handle or
domain that distinguishes similar records.

### Reviewing similar records

In Design Foundations, find the second Rae Reader by handle. Compare these two ways to review the same role
change. Both keep the handle and current role in `ContentItem.metadata` and explain a blocked change in
`preview`. A reader can distinguish the last owner from an account that failed to load before opening anything.

- Use [Inline review](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--inline-review)
  for a short explanation or to compare several records. Keep the identity above the open disclosure.
  Repeating it inside can look like the start of another row. Opening a detail moves later rows down.
- Use [Role review](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--role-review)
  to focus on one proposed change. A dialog preserves row positions but obscures the list. Repeat the name
  and distinguishing handle in its title. Escape returns to the same trigger. Keep the default responsive
  action placement when a side button would split a long handle on a phone.

Include the distinguishing text in each trigger’s accessible name. These examples stop at review.
The product owns the available actions, confirmation and recovery.

Compare the rendered page with its shared UI components, story inputs and deployed revision.
Identical page source can still yield different results when a renderer or shared component changes.

## Deletion

Import `Tombstone` from `@rezics/ui/tombstone` for a reference to a deleted, withheld or unavailable record. Ordinary reads
omit deleted records; only references keep a tombstone, following [the deletion policy](../../docs/deletion.md).
Pass the replaced `shape` (`post`, `card` or `row`). Never pass the record's
title, author, image or link. Cards keep an empty cover frame and inherit the ratio from `CoverGrid` or `CoverRow`;
outside a collection pass `ratio`. Match a surface's known item dimensions with `className` or `style`.

`reason` defaults to `unavailable`: “Not available”, with no claim about why a reference cannot be read. Pass
`deleted` or `withheld` only when the wire supplies that reason. For a notice covering one part, import `Withheld`
from `@rezics/ui/withheld` in place of that image, passage or field, leaving the record's other fields visible.
Pass `shape="image"` with a numeric width/height `ratio`, `shape="passage"`, or `shape="field"` with its public `label`.
It keeps the image frame, passage block or field label on one muted surface with a notice message and no action;
`className` or `style` can reserve known dimensions. Pass no withheld content, alt text or file name. Its `labels`
prop overrides the English notice message. A purge keeps the record's identifier, type, relations, counts and
tombstone as the deletion policy requires; neither display component purges data.

Only an owner's deleted reference receives both `restoreUntil` and `onRestore`. It offers Restore with a relative
deadline until that instant, then removes the control and deadline automatically. Withheld records never offer
restore. The caller supplies the server's 30-day deadline and performs and authorizes the restore; the component
makes no request. `labels` accepts English-default message, Restore and deadline-format overrides; relative dates
use `LocaleProvider`.

Call `undoToast('Post deleted', onUndo)` from `@rezics/ui/undo-toast` after a successful action, with the existing
`Toaster` mounted once at the application composition root (`AppShell` imports `@rezics/ui/toaster`). Its manager and
accessible viewport remain mounted. The first notification loads its message renderer. Pages and their Library
regions share that provider without adding a Toaster. Standalone stories and fixtures must supply one provider;
intentionally independent managers may each own a separate Toaster. It announces the result politely and offers Undo for eight seconds, including while
hovered or focused. A second call replaces the previous result and invalidates its callback; Undo calls the current
callback at most once. Pass a third `labels` argument to translate Undo. This immediate feedback complements the
owner's longer restore window; the site supplies all delete and restore calls.

## Cover

`Cover` draws the image area of any subject: a work, edition, character, person, organization, recipe or Realm. Import it from `@rezics/ui/cover`. Do not draw subject images with a bare `<img>`.

The cover area always renders. `Cover` reserves its box from the frame ratio before any byte arrives, so a missing, slow, failed, withheld or taken-down image never collapses the layout or leaves an empty hole. Every state below renders a designed result at the same size.

| State                           | Result                                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| Image available                 | The image, fitted to the frame, over its placeholder colour while it loads             |
| Loading                         | The placeholder colour or decoded ThumbHash in the frame, no spinner                   |
| No image                        | The typographic placeholder                                                            |
| Load error                      | The typographic placeholder, never a broken-image icon                                 |
| Withheld for suitability        | The image blurred behind a short label and a reveal control, per the viewer's settings |
| Taken down, or no right to show | The typographic placeholder, exactly as if there were no image                         |

### Inline Subject previews

`Cover` accepts `inline` to keep the frame inside phrasing content and `crop` for a particular use's fitting,
position, zoom percentage and rendered pixel width. [Post previews](../../apps/web/src/threads/subject-boards/README.md)
use `previewArtworkDefaults` on the current structural types. People and characters prefer square portraits,
organizations square logos and albums square covers. Games use covers unless a square frame favors the icon.
Other types start with the normal cover geometry. These choices do not change the catalogue frame.
[Artwork selection](../../services/kernel/src/semantic/README.md) owns the supplied images.

### Frame ratios

Every kind defaults to the same portrait frame, **5:7** (width:height): books, editions, manga, anime,
films, games, albums, recipes, people, characters, organizations, Realms, Zones, concepts and unknown Types.
Source artwork dimensions never choose the frame. `coverRatio(types)` and `sharedRatio(subjects)` return this
stable default, including for an empty type list or composition. The current catalogue declares the same default
through inherited `coverRatio` and `listPresentation` annotations.

5:7 (0.714) is close to common book, disc-case and poster proportions. An explicit valid `ratio` remains supported,
as do configured list aspects. A parsed `listPresentation` takes precedence over a composition `ratio`, then the
shared default applies. The subject page resolves an explicit released `coverRatio` through structural bases;
a missing annotation falls back to the shared default. Historical releases and user configuration retain their
valid alternate ratios. Members keep their actual semantic Type and factual hints regardless of Collection kind.

Use `ratio="artwork"` when the placement follows the selected artwork. An explicit crop takes precedence
over its file dimensions. The editor uses `ratio="original"` to frame the physical file before selecting a
crop. On a fixed frame, a selected image within 15% of the requested proportions fills the frame. For a
more distant match, the entire selected crop fits inside the frame, preserving its focal point and zoom.
Plain unframed images use their source dimensions. Portraits of characters and people favor the top edge
unless the selected crop specifies its own focus.

### Typographic placeholder

The placeholder is designed, not empty: the subject's title set in the Work title face, its principal creator or type label in the interface face, on a background chosen deterministically from the subject id alone. Its colour does not depend on the title, byline or type, so the same id always looks the same on every surface. At 64 px and wider, every placeholder shows the title in the colour field, including tiles and list rows beside a visible title. Below 64 px it shows one centred neutral image icon on the colour field, with no text or initials. Titles wrap at normal word boundaries; CJK may break between characters. A word wider than the field reduces the type size instead of splitting, and longer titles are clamped with an ellipsis to the lines that fit. Text stays legible against its background in both themes.

A suitability-withheld cover shows its decoded ThumbHash blurred behind the label and the reveal button, and requests no image byte until the viewer reveals it. `placeholder.color` is painted first, and the ThumbHash (decoded with the `thumbhash` package) over it while the image loads; a contained image keeps the colour alone as its backdrop. The placeholder colour is derived only from the subject id, and its light text keeps at least 5.5:1 contrast in both themes and at every size. At 64 px and wider, the placeholder also shows the byline when available. The labels (`withheld`, `reveal`, `credit`, `via`) are English by default and the site passes translations in `labels`.

### Sizes and loading

`Cover` takes a named size (`xs` 48 px, `sm` 96 px, `md` 160 px, `lg` 240 px, `xl` 320 px wide in CSS pixels) or `fill` for a frame sized by its parent. It writes `srcset` from the variants the kernel returned, offers AVIF before WebP through `<picture>`, and sets `sizes` from the named size so the browser picks the smallest sufficient variant. It sets intrinsic `width` and `height` from the frame. Cover actions and suitability reveal sit outside the clipped artwork frame at the appropriate control size for the frame, with matching icon sizes; the artwork retains its configured ratio. Covers below the first viewport load lazily; the subject page's own cover loads eagerly with high fetch priority because it is usually the largest element.

### One summary everywhere

Every surface builds `Cover` from the cover summary the kernel returned with the subject, never from a per-surface reconstruction, so the type, crop, placeholder and credit are the same on the subject page, in search, on a Zone card and in a thread attachment. A surface that cannot get a summary still renders the frame with the placeholder.

### Credit and text alternative

The `alt` text is the subject's title. Decorative repeats of a cover next to its visible title use `alt=""`. When a caller supplies an action for a usable cover, its native button opens the viewer, where the original image and supplied rights holder, linked source and licence stay together. Sources and credits are collected in the page's Sources section; the `Cover` frame never renders an inline caption or credit control.

## Cover cards

Import `CoverCard`, `CoverGrid` and `CoverRow` from `@rezics/ui/cover-card`.

Any surface that shows a subject as a card (shelves, Continue, home rows, collections, search results in grid
mode, relation, edition and character tiles) follows one pattern:

- The cover sits centered at the tile's top, followed by the caption on the page background. The tile has no
  background, outline, border or shadow, including on hover. Keyboard focus shows a visible ring around the whole
  tile. `Cover` owns the one cover radius. The cover frame in a tile, each `CoverRow` or `CoverGrid` item and a
  standalone `Cover` use that radius; the `CoverRow` rail uses it too, while `CoverCard` sets no radius of its own.
  At 1280 px about eight tiles fit per row with an 8 px gap; the title is centered and wraps to remain readable.
- Below the cover: the wrapping title, then supplied secondary text (creator, year, relation label or active
  sort context), then the item's state (progress, status or score). Full details belong on
  the subject page. The last row wraps when needed, with state or progress first and the menu at the end, aligned with the tile’s right edge. It sits at the bottom of the full-height tile so tiles in a grid row line up. A menu alone stays at the end; with neither state, progress nor menu, no last row is rendered.
- Every card defaults to the shared portrait frame and honors its actual member Type's configured list aspect. Its title and metadata remain attached beneath that image;
  a grid's composition ratio is only the fallback when the member has no known list presentation.
- Density bounds only the image frame, never the whole card or its text and controls. Medium is the default:
  its maximum block size is the shared 160 px wide, 5:7 portrait geometry (224 px high). Small uses the compact
  96 px scale (134.4 px high); large explicitly opts into the 240 px scale (336 px high). Cards inherit density
  from `CoverGrid` or `CoverRow` and can override it. The effective portrait, landscape or square ratio determines
  the bounded width; narrow tracks shrink both axes, while wider tracks leave space around the cover. The
  three-member Collection preview uses small. Standalone `Cover` and work-detail hero defaults are unchanged.
- The title link stretches across plain card areas to the subject; a site passes its client-side router link as
  `link`. Supplied secondary/meta and state content can keep independent links, disclosures and form controls above
  that target. Each native control is raised and receives a visible focus outline; plain slot content stays under the
  title target. Item actions such as changing status, removing or adding to a Collection belong in the card's ⋯ menu.
- Grid columns follow the container width (two on a phone, more on wider screens), with the same gap between
  cards in both directions.

Use `essentialCredit` for a credit row with a subject link and independently linked qualifiers. At small
density, the image uses a 48 px track beside the wrapping name and details. Even a name with no additional
details keeps this row layout. For a credited person or organization, pass `creditAvatar` to show a
32 px portrait or company mark with shared initials when no image is supplied. Subject covers keep
their supplied ratio. Both treatments honor the same suitability rules.

A tile with progress takes `progress={{ value, label }}` and renders `ProgressRow` in its state line. A known fraction
shows the bar and percentage on one line; unknown progress shows its position label without a bar. Pages do not build
their own progress row inside a cover tile.

A tile can take `status={{ label, href? }}`. The caller passes the status label already localized for the subject
profile. The quiet, neutral chip sits in the caption after the title and byline and before progress; its ink uses the
foreground or muted-foreground token. A long label wraps within the tile. When `href` is present, the chip is a separate link above the stretched subject link at the compact caption size, with a matching icon, so pointer
and keyboard users can reach it; keyboard order is subject, status, then the menu.

### Work shelves

`CoverRow` presents the currently loaded cards as a named, horizontally snapping shelf. While the row itself has
keyboard focus and overflows, Home and End jump to the first and last loaded edges in the current reading direction.
Native scrolling and the card links and actions retain their own keyboard behavior. Supply cards in product order.
Keep pagination, recovery, follow-up focus and return addresses beside the feature's data source.
The narrow `CoverPreview` shares Home and End travel. Its wider presentation is a grid.

For a finite set, pass `layout="container"` for responsive tracks and `navigation={{ previous, next }}` for
localized scroll controls. Set `placement: 'before'` when controls precede the shelf. The controls advance to
adjacent covers in reading order and reflect the current scroll range when the shelf resizes or its items change.
The default density layout also accepts navigation. Use the existing row without navigation when a feature owns
its own scrolling controls. A loaded window may still have a separate product continuation action.

For a cover-led choice among works, pass `layout="discovery"` with a linked `heading` and localized
`navigation`. Put each `CoverCard` in a list item and give the row `role="list"`. Provide a short
distinguishing cue in `secondary`. The controls sit beside the heading only while the row overflows.
The arrow keys move between title links in reading order. Home and End focus the first and last
loaded titles. Focusing a title on return reveals its card. One work fits beside its caption.

`CoverCarousel` presents a finite set of portrait cover cards with page controls. It sets a responsive
cover width and centers the arrows on the artwork. Pass large-density cards with compact captions.
The renderer receives the visibility of each slide so it can defer supporting reads.
Key the carousel by the collection identity so navigation starts at the beginning of each new collection.

`SectionCarousel` combines `ContentSection` with a carousel that requests another page at the trailing scroll edge.
The caller supplies the collection destination, cursor loader, card renderer and localized labels. The component
retains up to 50 distinct cards and presents a link to the full collection when continuation ends. Its Work Shelf
Carousel story exercises a fixture producer. Choose it only when a product calls for automatic append and a
full-collection destination.

#### Adoption

| Reader task and caller                                                                                                                                                    | Existing implementation and next owner action                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resume a work from [Library or Continue](../../apps/web/src/library/continue.tsx)                                                                                         | `ContinueRow` uses `CoverRow` and `CoverCard` with progress, resume links and independent work menus. It browses the current loaded window, and the Continue route owns cursor-addressed replacement. Use the shared row for browsing. Library owns its pointer controls and may consolidate them when a second caller needs the same controls. |
| Browse more [Realm publications](../../apps/web/src/community/realm-page.tsx)                                                                                    | `RealmShelf` appends to `CoverRow` using the publication continuation. Zones and Realms owns the explicit action, retry, focus on the first added work and exact work return addresses. Keep continuation with that owner.                                                                                                                      |
| Browse a tab in the [Books Zone preview](../../apps/web/src/zones/previews/books.tsx)                                                                                     | `BookTabCarousel` still composes shadcn directly. First candidate for caller migration when Zones and Realms adopts the shared work shelf. Verify responsive card width, previous and next controls, tab-scoped links and their return target.                                                                                                  |
| Browse a destination in [Zone discovery](../../apps/web/src/zones/previews/discovery-home.tsx) or open a [post photo](../../apps/web/src/threads/post-image-gallery.tsx) | The hero rotates a featured destination and the post gallery opens media. Keep these interactions with their feature owners. The renderers need rotation and slide selection or image inspection.                                                                                                                                               |
| Discover [related books and published volumes](../../apps/web/src/features/pages/work-shelf.tsx) | `WorkShelf` supplies discovery navigation for a bounded set. The feature owns title links, descriptions, qualifiers and the full destination. |
| Scan [configured lists and relation previews](../../apps/web/src/features/pages/cover-list.tsx) | Use `CoverGrid` or `CoverPreview` for general lists and `WorkShelf` for literary discovery. The feature owns the continuation and navigation outside the preview. |
| Scan linked text results in [Search](../../apps/web/src/search) or [Feeds](../../apps/web/src/features/feed)                                                              | `SearchResultRow` carries match evidence and credits. Use `ContentItem` for summaries with independent controls. Both compose `ListRow`.                                                                                                                                                                                                        |
| Read settings and adjacent page regions                                                                                                                                   | `ContentSection` groups headings, descriptions and actions in [Settings](../../apps/web/src/settings/settings-page.tsx). Reuse the section at the caller when it replaces duplicate section structure.                                                                                                                                          |

The shared UI owner maintains these contracts and the common Storybook catalogue. Web feature owners maintain their
feature adapters, routes and connected stories. The [Storybook Overview](../../apps/web/src/stories/overview.mdx)
links shared examples to the pages that use them.

## Navigation, selection and working context

Navigation, disclosure and command selection are separate interactions. A document row opens its destination or
current canvas through an ordinary link or button; the active row communicates location. A separate chevron expands
children without opening or selecting them. Use nested lists and labelled disclosure buttons for ordinary navigation,
not menu or tree roles without their complete keyboard contract. Contextual actions belong to a separate ellipsis
button. Do not use radio buttons or checkboxes to navigate.

Checkboxes select explicit command operands, such as publication inclusion or a batch operation. Radio groups choose
one form value. Neither changes because a person opens a document. Preserve each domain's existing selection,
permission and confirmation owner. Reuse ContentItem/ListRow, Menu and disclosure controls; do not create a parallel
row implementation merely to change spacing.

Present current identity, available primary work and its result before optional provenance or technical detail.
Secondary disclosure must not hide unsaved work, actionable failure, uncertain command recovery, availability,
required consent or a currently applied scope. Moving presentation never authorizes more data or changes a command.
Keep a single editor/form owner mounted when switching supporting views. Phone layouts preserve the same task and
controls, with wrapping content and actions available without hover.

Close or cancel returns to the current connected, visible opener or an appropriate current heading. Accepted
navigation follows its destination's focus owner instead of bouncing to the old opener. Delayed work cannot focus a
retired view or override a person's subsequent focus. [Shell](../../apps/web/src/shell/README.md#current-workspace-navigation)
owns navigation placement and phone dismissal; [Studio](../../apps/web/src/studio/workbench.md#writing-workbench) owns
its retained canvases and publication selection.

The interaction basis is [Notion's sidebar](https://www.notion.com/help/navigate-with-the-sidebar) and
[mobile workspace guidance](https://www.notion.com/help/workspaces-on-mobile),
[Outline's collection organization](https://docs.getoutline.com/s/guide/doc/collections-l9o3LD22sV),
[AppFlowy's read-only disclosure and navigation repairs](https://github.com/AppFlowy-IO/AppFlowy/releases/tag/0.15.0),
and [WAI-ARIA disclosure navigation](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/).
These inform the distinctions above; REZICS keeps its existing authority, disclosure and command contracts.

## Choice controls

Checkboxes and radio buttons use the shadcn `Checkbox` and `RadioGroup` inside a `Field`. A control that must work before hydration uses `NativeCheckbox`. Callers never render a bare checkbox or radio input.

## Lists

Import `ListRow`, `ListRowLink` and `ListRowControl` from `@rezics/ui/list-row` for item lists. Rows have no fixed
height, dividers, borders or card background at rest. The rounded overlay follows the primary target on hover,
keyboard focus and press. Use a stretched title link for a row that opens a destination. Put controls or secondary
links above it in `ListRowControl`. Let an action group wrap below the title when both no longer fit. The
[List Row example](src/components/list-row.stories.tsx) uses a flexible title basis so this also works inside
narrow panels on desktop. Keep rows without a primary action and detail page content static.

Prefer a larger vertical cover over denser rows. Covers are at least 72 px wide on a phone and 96 px from `sm` up,
at the subject's own ratio. Grids of cover cards have their own layout.

### Content items

Import `ContentItem` and `ContentItemProps` from `@rezics/ui/content-item` for a shared content row. By default it renders an `li` inside a `ul` or `ol`. If the caller already
owns the `li`, use `as="div"` as in [account discovery](../../apps/web/src/search/discovery-account-row.tsx)
and [public results](../../apps/web/src/search/discovery-public-rows.tsx). The required `title` renders as a named `h2`, `h3` or `h4` (default `h2`). With `href`, one native `ListRowLink` is stretched across the row and labelled by that visible heading; without a destination, the heading remains plain text. No slot is nested inside the primary anchor, and there is no duplicate title link or tab stop.

The optional slots render in this order: `visual`, `context`, `metadata`, `preview`, `state`, `actions`, `trailing`, with the title between context and metadata. A visual supplies its own cover or avatar width; omitting it leaves the content column flush with the row rather than an empty visual column. Use `metadata` for supplied facts and secondary links, `preview` for short content summaries, `state` for progress or status, and `actions`/`trailing` for actual independent controls. Independent controls sit above the stretched link; plain metadata remains part of the primary row hit area. Links, buttons, disclosure summaries and labelled controls use the [shared control sizes](#control-sizes), including on touch.

Within `visual`, `context`, `metadata` and `preview`, the row raises each native link, button, disclosure summary, form label and form field individually and supplies a visible focus outline. Those slot wrappers stay in normal flow, so plain preview content keeps the primary row hit area. Do not put an entire preview inside `ListRowControl`; reserve that wrapper for the existing `state`, `actions` and `trailing` layers. Absolute and fixed controls keep their positioning; keyboard-focusable composite controls also receive the independent layer. See [the supported content-item composition](src/components/content-item.md) for a disclosure and form example.

`ContentItem` is also the supported composition for feed and post summaries. Put community or author links and age in
`context`, the supplied title and destination in `title`/`href`, supplied media or text in `visual`/`preview`, and
independent reactions, comments or sharing controls in `actions` or `trailing`. Use `previewPlacement="below"`
when the body should span the whole row under a compact cover and heading.

Decision: preserve caller-owned cover ratios and presentation, wrap supplied titles/context/metadata/status, and
place the independent control rail below text until the row itself reaches 40 rem. Wide rows bound that rail to
40% of the remaining content width. Shared control layers preserve positioned cover actions, use visible focus and
the [shared control sizes](#control-sizes), and exclude disclosures, labels, fields and composite controls from row selection. No identity
hydration, synthesized facts or renderer is added. Grid titles and supplied sort context wrap; table sorting retains
`aria-sort` and a visible direction arrow. Cover reveal, selection and menus remain available without hover.

Titles are 17–18 px on phones and 18–20 px on desktop; metadata is 13–14 px. Rows use 12–16 px vertical breathing room and 12–16 px phone / 16–20 px desktop gaps. The component forwards ordinary `li` attributes, including `data-*`, and uses the `ListRow` overlay for hover, focus and press, with a visible focus outline and reduced-motion transition handling. Native forced-colors behavior is retained by using ordinary headings, links, controls and list semantics.

`ShelfListRow` from `@rezics/ui/shelf-list` remains the compatibility adapter for library callers. It composes the shared item while preserving selection callbacks, status and overflow menus, progress labels (including unknown values), cover presentation, date and progress controls. Metadata remains visible on narrow screens. Cover wrappers set only width: `Cover` owns the proportional frame, including configured landscape/square presentation and explicit ratios. Table cover cells follow the same rule. Status, progress, stepper and date each render once and reflow with the same responsive state composition; unknown progress keeps its position label without a bar. Use `ShelfTable` for tabular data rather than changing table semantics. The shared row keeps the established `ListRow` hover, focus and press overlay as its sole surface feedback.

### List presentation

The joint authority is [Collection presentation](../../docs/library/collection-presentation.md). Import `MemberListRow`
from `@rezics/ui/list-presentation` and the `ListPresentation` type from `@rezics/ui/cover`. Both member rows and
`CoverCard` accept optional effective `listPresentation` input: `imageAspect` chooses portrait 5:7, landscape 16:9
or square 1:1; `keyFacts` selects up to four ordered unique effective property CURIEs. The renderer never invents
inherited hints or fact values. The caller supplies already available, localized facts as content or card metadata.

Use `MemberListRow` for the [Library presentation preview](../../apps/web/src/library/collection-presentation-review/loaded-preview.tsx).
It composes `ContentItem` with a decorative cover, a linked heading, supplied metadata and an independent trailing
control. The caller supplies localized facts and links. For search matches and credits use `SearchResultRow`
from `@rezics/ui/search-result`. For other linked summaries see [Content items](#content-items).

`MemberReadingItem` is the compact Collection composition for either `list` or `grid`. It uses the same
proportional thumbnail, semantic title and supplied summary. Horizontal reading rows have a bounded width and grow with their supplied content. The summary is limited to four lines. Full facts and secondary action evidence belong
in Inspect detail, leaving the default row compact without an inner scroll area. The caller
supplies occurrence identity, position, an explicit Inspect action and essential action evidence. A grid keeps
that evidence and the Inspect action in its card content flow.

Decision: a grid `MemberReadingItem` places its summary, position, action evidence and Inspect control inside the
same card content flow. The entire item contributes to its grid row, so continuation follows every item and its
controls stay directly hittable for covered, placeholder and unavailable subjects.

The [member reading contract](src/components/list-presentation.mdx#member-reading) owns occurrence-local Inspect detail,
opening and closing focus, replacement retirement and supplied evidence. Render the selected detail in that
`MemberReadingItem`'s outlet, after the compact row or inside the grid card's measured content flow.

The current released hints and exact Type fallbacks all select portrait 5:7. Unknown Types retain a valid
configured composition ratio, otherwise the same portrait default. A Collection kind may guide composition;
it never rewrites a member's actual Type. Rows use 72/96 px portrait and square frames and 128/192 px explicitly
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

## Progress

Import `ProgressRow` from `@rezics/ui/progress-row`.

Reading, watching or playing progress shows as one row: the item's ⋯ menu at the start where the card has one, a
thin progress bar filling the remaining width, and the percentage after it in tabular figures. The bar and the
number never sit on separate lines. Where a unit is meaningful the number may be the unit instead ("Ep 3/12",
"p. 120/310"), with the same row layout. An item without known progress shows no bar rather than an empty one.
`CoverCard` builds this row when given `progress={{ value, label }}`; `value` is a fraction from 0 to 1, or `null`
when only the position label is known.

## Empty-state frame

Import `EmptyState` from `@rezics/ui/empty-state` for an explained page or compact empty/recovery state.
It composes the existing shadcn `Empty` family, with a decorative `icon`, semantic `title` heading
(`headingLevel`, default 2), optional `description` and independent `actions`. `density="page"` provides
feed-page spacing; `compact` fits a pending result. Both wrap long strings and action rows on a 390px phone.
Action links and buttons use the [shared control sizes](#control-sizes). Callers supply keyboard focus styles and
localized destinations; the frame never navigates, fetches or focuses.

The default has no live role. Supply `role="status"` for an ordinary explained state or `role="alert"` for
a failure that needs immediate attention. Only the title/description are live and atomic, not the icon or
controls. `tone="attention"` uses a neutral unavailable surface without implying a destructive action.
The owning page selects the state and heading level; the frame does not infer emptiness from missing data.
Home uses this port now. Board can optionally adopt it while retaining its page-empty/end/pin contract.
`ShelfEmpty` and other independent owners keep their current compositions and recovery meanings.

## Shelves

The UI Library groups reusable shelf components under `Data Display / Shelves`. The Web catalogue owns complete
Library and Collection routes. Their owner document covers membership, route state, permissions and persistence.
[Library and Collections](../../docs/library/README.md)

- `ShelfList` supplies list semantics. Each `ShelfListRow` displays one supplied entry with independent links,
  progress, selection and actions. [List row](https://storybook.rezics.com/ui/?path=/story/data-display-shelves-list-row--independent-controls)
- `ShelfTable` keeps selected columns and sortable headers in one table across widths. Give row actions a
  localized `actionsLabel` and supply `row.actions` independently of optional cells. Use
  `selection.trigger = 'checkbox'` where titles still open their destinations during selection. On wide shelves
  that fit, headers stay above the rows. Supply `--shelf-header-top` for a sticky page header. Narrow shelves
  move labelled dates beneath the work. `ShelfColumnPicker` changes the caller's column visibility and order. [Table columns](https://storybook.rezics.com/ui/?path=/story/data-display-shelves-table-columns--reorder-and-show)
- `ShelfTabs`, `ShelfTypeChips` and `ShelfToolbar` take caller-owned options and report changes. The toolbar groups
  sort, filter and display in the phone View sheet and keeps all three layout choices available. `LayoutSelect` can be used on its own for a bounded set of layouts.
  [Toolbar](https://storybook.rezics.com/ui/?path=/story/data-display-shelf-page--configurable)
- `ShelfEmpty` displays supplied copy and recovery actions for a new shelf, an empty status or a filtered result.
  `SelectionBar` keeps secondary actions in the phone More sheet when the caller supplies them.
  [Empty state](https://storybook.rezics.com/ui/?path=/docs/feedback-shelf-empty--docs)

Browse each example at both toolbar widths. [Cover cards](#cover-cards) explains the tile and container contract.

## Media image

`MediaImage` draws an image inside a document or a gallery that is not a subject cover. Import it from `@rezics/ui/media-image`. It takes the same image summary as `Cover` (`media`, `width`, `height`, `placeholder`, `variants`), a `src` builder from the site that turns `{ media, format, width }` into a URL, the `alt` text and a `sizes` string.

- The frame reserves the image's own ratio before any byte arrives and stops at the image's own width, so the page does not shift and a small image is never enlarged. `frame` sets one ratio for gallery tiles that must align; the image is then cropped to it.
- The stored placeholder colour is painted behind the image while it loads. A summary without a safe colour falls back to the surface tone.
- `<picture>` offers AVIF before WebP, each with `srcset` from the variants the summary lists and the `sizes` prop. Images load lazily; `priority` loads one eagerly with high fetch priority.
- A failed image, or a summary with no variants, becomes a quiet frame of the same size holding the alt text. The browser's broken-image icon never appears. An empty `alt` marks the image decorative and leaves the frame blank.

The variant and placeholder code lives in `media-image-sources.ts`, so `Cover` can import the same summary types and `srcset` writer.

The content-owned `NativeDocumentImage` keeps its wrapper where derivative failure must stay bound to the native `id` plus digest identity and hide source credit when no derivative remains available. A changed `id` or digest clears that failure and remounts the admitted image so stale errors cannot suppress or reuse it.

## Gallery

Use `Gallery` from `@rezics/ui/gallery` for explicitly selected images and external videos. The caller provides the
permitted entries, localized labels, image renderer and credit. A labeled [ChoiceField](#fixed-choices) and Previous/Next buttons
move within the admitted entries. Each selection mounts one image or video. The image renderer keeps its owning
media disclosure and retry. Selecting a supported YouTube video loads the privacy-enhanced player without autoplay,
including when the video is the initial selection. The player reports provider errors and startup timeouts, offers
retry and retains the source link. A safe HTTPS source without inline playback uses a labeled outbound action.
The layout stacks the media and controls on phones and places the controls beside the media on wider screens.
Review `Media/Gallery` in Storybook.

For a mixed preview, set `navigation="filmstrip"` and supply `renderThumbnail`. Numbered tiles stand in for withheld
or failed images. Video tiles use a play symbol and make no provider request. The strip keeps a draggable horizontal
scrollbar visible while it overflows. Arrow keys, Home and End select media and bring the active tile into view.
An optional `captionAction` links to the complete gallery. Renderers that handle image inspection can supply
`closeInspector` and `expandVideo`, use the shared `DialogTrigger` and portal the current image, credit or recovery
controls into `inspection.panel` when mounted. The dialog and the filmstrip follow the same mixed sequence.
Closing returns focus to the opener or the current thumbnail if the selection changed.

Use `MediaStage` and `MediaViewerDialog` from `@rezics/ui/media-viewer` for inline and expanded media.
[Yet Another React Lightbox](https://yet-another-react-lightbox.com/) supplies inline navigation, gestures,
image zoom and HTML video playback. A caller can supply an admitted image or video slide, or render its own
reader or provider frame as the current slide. Other positions carry no addresses. The host owns disclosure,
attribution, failure recovery and selection. Use transparent `MediaButton` targets for media actions. Expanded
images use a black canvas, edge arrows and an upper toolbar. Keep image information and credits near the lower edge.
Set `finite` on the stage and dialog to stop at the first and last item, as in
[post photo previews](../../apps/web/src/threads/reading.md#post-photo-previews).

The [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference) binds to the selected
privacy-enhanced frame. Its custom controls follow the separate control bar pattern in
[Media Chrome](https://www.media-chrome.org/docs/en/get-started). Place playback, timeline, mute and volume
below the iframe and keep gallery navigation outside its bounds. The browser can supply native controls if the
API script is blocked. Switching between inline and expanded playback passes the last available whole second as
a start cue. Choosing a different entry discards the cue. Playback always requires user action.

## Entity picker

`EntityPicker` chooses subjects by searching. Import it from `@rezics/ui/entity-picker`. The site passes `search(text, signal)`, which resolves `{ id, title, types, typeLabel, year?, cover }[]`, and the `src` builder `Cover` needs.

- It searches as the person types, after a pause (`debounce`, 250 ms by default), and aborts the search a newer keystroke makes stale. Results of an aborted search are never shown.
- Supply `name` for a form field and `required` when an empty selection must block submission. The form
  receives each chosen subject's full ID. Search text and display titles stay in the picker.
- Editing a single selection clears the submitted choice immediately, including when a paste replaces
  the whole name. Keep the draft query so that someone can finish searching. Escape closes the list and
  aborts pending work. A cleared field cannot submit a previously chosen subject.
- Each result shows a small cover, the title, type and year. Only matching rows need a short reference.
  The option is one selection target. A single selection keeps the distinguishing facts beside the field,
  where its reference can be copied. Multiple selections compare their visible rows. Keep type labels
  free of identifiers. The cover uses `Cover` at `xs` with one frame ratio for the list.
- For a review or an editor that remounts the picker, use `entityPickerDistinctions` on the admitted
  suggestions. Attach the matching `distinction` to each affected suggestion. Keep only the chosen
  suggestion in the current editor. Read its `entityPickerDistinction` when showing a linked name
  in review. Preserve the distinguishing type and year, and use the returned preview when those also
  match. Keep this display context out of commands.
- Arrow keys move through the results and Enter selects, as in the shadcn `combobox` it builds on. `multiple` keeps the chosen subjects listed below the search box, each with a remove button.
- `preserveSelectionOnSearch` keeps the single selection while the search text changes. Callers using it
  keep the committed object visible beside the query and provide a way to replace or remove it. Dismissing
  the search returns to that title. In multiple mode, the remove buttons return to the Tab order when the
  results popup closes.
- An empty answer says nothing matches the text. A failed search says so in words and offers Try again. While a search is running the earlier results stay but cannot be chosen.
- Long result and selected titles wrap to at most two lines; type metadata clips to one line. Status text wraps,
  the popup fits the available viewport, and selected rows reserve space for their remove control. A disabled
  picker disables both its native input and removal. Presentation never substitutes ids or manufactures results;
  the caller's independent search remains authoritative. Imports owns exact-value forms, Commerce owns copy
  selection, and Accounts owns agent selection.
