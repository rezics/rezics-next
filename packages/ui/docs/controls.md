# Theme, layout and form controls

[UI components](../README.md)

Choose the [control size](../README.md#control-sizes) first. Use [theme utilities](../src/styles.css)
for the shared surface and [form layout](../src/patterns/form-layout.tsx) for grouping and spacing.

## Theme

Use Neutral `--primary` for primary actions. Logo red (`--brand`) marks identity and highlights rating
graphics. Set `fill-brand` or `stroke-brand` on the logo. Reserve `text-destination` for navigational
cues alongside weight, an underline or an icon.

Source Serif 4 sets the cover placeholder title and Work titles marked inside documents.
Use Manrope for rows, cards and page headings. Fonts are self-hosted with locale CJK fallbacks.
Set `.dark` or `.light` on `<html>` to override the system preference. Omit both classes to follow it.

## Shape, spacing and type

- Use rounded ends for ordinary single-line inputs, action buttons and standalone toggles. Use a circle for
  a person or an icon-only action. A picture can be smaller than its trigger. Multiline fields keep their
  installed `rounded-xl` corners.
- Apply the radius at the exposed boundary. Use straight seams inside a joined control. Keep full-width headers,
  tables and edge-to-edge row bands straight. Use `shellNavigationLinkClass` for inset navigation in sidebars
  and their phone drawers. Icons, disclosure rows and links share the same label inset and rounded ends
  through hover, focus and selection. For compact destinations with numbers or secondary
  actions, apply `ui-navigation-row` to the visible row. Use `aria-current` on the destination.
  A wrapper around several controls mirrors that state as `data-current="true"`. Sidebar menu
  buttons share this treatment through their existing active state. One neutral fill and
  semibold text identify the current destination. Reserve outlines for keyboard focus.
  Keep the inline edges and label inset unchanged. A content row uses the [ListRow overlay](lists.md#lists) only during interaction.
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

## Connected choices

Use the [choice control styles](../src/patterns/choice-controls.tsx) from `@rezics/ui/choice-controls` on the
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
[Control lint](../../../scripts/docs/source-checks.md#ui-control-lint) flags new page overrides. Put repeatable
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

## Form fields

Compose `FormSection`, `FormFields`, and `FormActions` from `@rezics/ui/form-layout` for forms that need a
labelled section, fields that stack on a phone, or a wrapping action row. Hosts supply section headings and
localized help. Section spacing aligns the headings and fields. Compose shadcn `Field` controls inside the layout
and keep submission, errors, and field names with their owning form.

Use `FileDropzone` from `@rezics/ui/file-dropzone` for a native file field that also takes dropped files.
Supply localized instructions and drop errors, a field label, and the accepted types. The caller owns file reads,
validation for submission, and upload. The native input carries the selected files for both interactions.

### Expanding in place

Check [placement](../../../docs/design/components.md#expanding-in-place) in the closed layout. Run
`bun run guide disclosure` for the choices. Use the [shared family](../src/patterns/native-disclosure.tsx)
from `@rezics/ui/native-disclosure`. Each trigger keeps native keyboard activation and focus before hydration.

- [DisclosureSection](https://storybook.rezics.dev/ui/?path=/story/layout-inline-disclosure--sections)
  puts a title and optional `hint` on a full row. Supply a known count or current value. Let neighboring
  sections stay open independently. Group dividers belong to the caller.
- `NativeDisclosure` uses a compact label for secondary material such as a calculation or provenance.
- [NativeTextDisclosure](https://storybook.rezics.dev/ui/?path=/story/layout-inline-disclosure--reading-preview)
  leaves the excerpt selectable. Supply `preview`, the admitted full text and localized `moreLabel` and `lessLabel`.
- Reserve `NativeDisclosureSummary` inside `details` for a custom trigger that needs its own markup, ref or
  behavior. Supply the cue when a direct SVG child replaces the shared chevron. Only the shared primitive
  renders `summary`. `bun run lint:ui` flags bare triggers and unnamed disclosures in products and stories.

Use [ExpandableContent](https://storybook.rezics.dev/ui/?path=/story/layout-inline-disclosure--expandable-excerpt)
from `@rezics/ui/expandable-content` when the entire plain text preview opens the passage. The inline
label shares the last line. Only the trailing **Show less** control collapses the full passage.
Supply localized labels and put extra actions in `children`. They appear above **Show less** and keep
even a short preview expandable. Without them, text that fits needs no control.

When a script-driven form has its own row, use [ActionDisclosure](../src/components/action-disclosure.tsx)
from `@rezics/ui/action-disclosure`. Its button mounts the form on first open and keeps the draft on close.
Use a new key after submission to clear the form. Keep related commands together in a menu.

Omit a shared `name` on independent sections. The [Accordion](../src/shadcn/accordion.tsx) wrapper also
allows multiple open sections. Use `DisclosureLabels` in a button with `aria-expanded` when the caller owns state.
A destination uses a link. For a toolbar or Library rail popup that must stay inside its host for focus or
navigation, pass the host ref to [LocalPopoverContent](../src/components/local-popover-content.tsx) as
`container`. Use the whole row as `anchor` when a side placement could cover the adjacent destination.

### Fixed choices

For one value from a known list use [ChoiceField](../src/patterns/choice-field.tsx). See the
[edition form](https://storybook.rezics.dev/ui/?path=/story/forms-choice-field--default) and
[feed editor](../../../apps/web/src/feeds/editor.tsx). Give it one list of stable string values and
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
/>;
```

Use `label` for a complete field. With an existing label, pass its target `id`, `aria-labelledby` or an
accessible name on the trigger. Use `defaultValue` for an uncontrolled form. It defaults to the first enabled
item. Resetting that form restores the default value and its label. An explicit empty item clears to `''` and submits
that string. It fails `required` validation.
Use `wrap` when the end of a long label distinguishes two records, as in [Atlas sheets](../../../apps/web/src/atlas/studio-fields.tsx).
Use `onValueChange` for effects such as protecting an unsaved draft or clearing a previous error.
The [report editor](../../../apps/web/src/benchmarks/report-editor.tsx) passes the same callback to its
fields and the form. A choice updates `FormData` without firing a native change event on the form.
Keep a retained unavailable value in the list with its label and `disabled`. The caller owns availability,
validation, saving and the route. [Gallery](../src/components/gallery.tsx) updates its media immediately
while retaining the choice.

- For commands or destinations use a button, a link or [Menu](overlays.md#menu). For example,
  [pinning a feed](../../../apps/web/src/shell/sidebar-customizer.tsx) changes the draft on activation.
- For filtered suggestions use [Combobox](../src/shadcn/combobox.tsx). For a Subject lookup by identity
  use [EntityPicker](identity.md#entity-picker). Use [Checkbox or RadioGroup](#choice-controls) for visible options.
- Compose [Select](../src/shadcn/select.tsx) directly for grouped options, complex items or multiple values.
  Supply `items` for the closed label, label the trigger and preserve the field name and submitted values.
  The [Select patch](../patches/shadcn/select.patch) keeps scalar `data-value` available for locale-independent
  interactions. It maps the empty choice (`null` in Select) to `''` and omits objects.

An HTML `<select>` belongs only at a browser form boundary that must work without scripting.
The [search GET field](../../../apps/web/src/search/get-choice-field.tsx) preserves edits and focus across
hydration. [Library copies](../../../apps/web/src/library/copies-fallback.tsx) and
[rating](../../../apps/web/src/features/pages/rating-control-view.tsx) provide fallback forms.
For navigation without JavaScript, use links or submit buttons.

### Bounded values

Use [Slider](../src/shadcn/slider.tsx) to adjust a bounded value. Pass one array entry per thumb in `value`
or `defaultValue`. Connect a visible label with `aria-labelledby`. Show the current value beside it and
update the preview from `onValueChange`. [Zoom an avatar crop](https://storybook.rezics.dev/ui/?path=/story/forms-slider--default)
uses the same `locale` and `format` for the readout and native range. In
[Profile](https://storybook.rezics.dev/?path=/story/pages-account-settings--profile-workspace), choose a PNG or JPEG
to try position and zoom together. [ProfileAvatarCrop](../../../apps/web/src/settings/profile-avatar-crop.tsx)
owns the preview and passes changes to the draft.

Use `thumbProps` for a [custom value such as Muted](https://storybook.rezics.dev/ui/?path=/story/forms-slider--named-single).
The range input carries that text. The root labels the group. Compose
[separate Base UI thumbs](https://storybook.rezics.dev/ui/?path=/story/forms-slider--named-range) when the two
ends need distinct names. For a vote use [RatingInput](https://storybook.rezics.dev/ui/?path=/story/forms-rating--rate-with-one-control)
or the [Subject rating control](../../../apps/web/src/features/pages/rating-control-view.tsx) for its question and audience.
Both distinguish an unrated question from a value on its scale.

Ordinary inputs, grouped comboboxes and select triggers align with the default Button in a form row. Inline combobox tokens and editor tools use compact sizes. Keep pointer targets within their own control or the space reserved for it. Grouped inputs keep their shared boundary. Focus, invalid and disabled states use the shared component styles.

## Choice controls

Checkboxes and radio buttons use the shadcn `Checkbox` and `RadioGroup` inside a `Field`. A control that must work before hydration uses `NativeCheckbox`. Callers never render a bare checkbox or radio input.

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

## Check changed behavior

Check [editable controls](../tests/editable-control-composition.test.tsx),
[slider values](../tests/slider.test.tsx) and [symbol pickers](../tests/symbol-pickers.test.tsx) for the behavior
a caller can rely on.
