# Identify and choose records

[UI components](../README.md)

For a supplied record, decide what the viewer may see before rendering
[AccountAvatar](../src/components/account-avatar.tsx) or [ShortIdentifier](../src/components/short-identifier.tsx).
For a search field, use [EntityPicker](../src/components/entity-picker.tsx).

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

- Use [Inline review](https://storybook.rezics.dev/ui/?path=/story/design-foundations-overview--inline-review)
  for a short explanation or to compare several records. Keep the identity above the open disclosure.
  Repeating it inside can look like the start of another row. Opening a detail moves later rows down.
- Use [Role review](https://storybook.rezics.dev/ui/?path=/story/design-foundations-overview--role-review)
  to focus on one proposed change. A dialog preserves row positions but obscures the list. Repeat the name
  and distinguishing handle in its title. Escape returns to the same trigger. Keep the default responsive
  action placement when a side button would split a long handle on a phone.

Include the distinguishing text in each trigger’s accessible name. These examples stop at review.
The product owns the available actions, confirmation and recovery.

Compare the rendered page with its shared UI components, story inputs and deployed revision.
Identical page source can still yield different results when a renderer or shared component changes.

## Identifiers

First decide [whether a reference belongs here](../../../docs/design/components.md#comparing-identifiers).
For an inline reference import `ShortIdentifier` from `@rezics/ui/short-identifier`. Web supplies
translations through [ResourceIdentifier](../../../apps/web/src/resource-identifier.tsx). Pass the exact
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
[edition example](https://storybook.rezics.dev/ui/?path=/story/design-foundations-overview--edition-identifiers)
shows how differing characters disambiguate records. Where people search by an established ID prefix,
set `prefixLength` on the button and pass the same number as the third argument of
`shortenIdentifier` in the choices. This keeps a contiguous prefix, extending it through the first
difference among visible peers. For SHA-256 releases the ordinary abbreviation compares digest
characters. Copy and exact inspection preserve the full original value, including its `sha256:` tag.

## Entity picker

`EntityPicker` chooses subjects by searching. Import it from `@rezics/ui/entity-picker`. The site passes `search(text, signal)`, which resolves `{ id, title, types, typeLabel, year?, cover }[]`, and the `src` builder `Cover` needs.

- It searches as the person types, after a pause (`debounce`, 250 ms by default), and aborts the search a newer keystroke makes stale. Results of an aborted search are never shown.
- For a compact suggestion list, supply `searchPage` or attach `page` to the search function to offer
  **Search all matches** even when suggestions are empty. Use `canSearchAll` on the picker or its provider
  to suppress that action for invalid queries and exact addresses. To start with full search directly,
  pass `search={{ page: readPage }}`. The page provider receives the trimmed query, abort signal and
  optional cursor. Return `{ items, next }`. Only `next: null` ends the search. Keep the same scope,
  locale and disclosure rules on every page. Remount when the scope changes.
- A full search follows empty continuations until choices arrive, the list ends or four reads
  finish. A remaining continuation offers the next group. Empty positions do not add Back stops.
  Repeated addresses and failed reads stop the search. Closing the field cancels the whole turn.
- Page Down and Page Up move between pages. Tab reaches the actions. A failed page can be retried
  with the same cursor. The picker retains only the current rows and up to sixteen page addresses.
  From the oldest retained address, **First page** returns to the start.
- Supply `name` for a form field and `required` when an empty selection must block submission. The form
  receives each chosen subject's full ID. Search text and display titles stay in the picker.
- Editing a single selection clears the submitted choice immediately, including when a paste replaces
  the whole name. Keep the draft query so that someone can finish searching. Escape closes the list and
  aborts pending work. A cleared field cannot submit a previously chosen subject.
- Each result shows a small cover, the title, type and year. Matching suggestions use a short reference.
  When matches span pages, show the exact reference so the last row can be distinguished from an earlier namesake.
  The option is one selection target. A single selection keeps the distinguishing facts beside the field,
  where its reference can be copied. Multiple selections compare their visible rows. Keep type labels
  free of identifiers. The cover uses `Cover` at `xs` with one frame ratio for the list.
- For a review or an editor that remounts the picker, use `entityPickerDistinctions` on the admitted
  suggestions. For a paged result use `entityPickerPageDistinction` on the chosen row, even if
  it is alone on its page. Attach the matching `distinction` to each affected suggestion. Keep only the chosen
  suggestion in the current editor. Read its `entityPickerDistinction` when showing a linked name
  in review. Preserve the distinguishing type and year, and use the returned preview when those also
  match. Keep this display context out of commands.
- Arrow keys move through the results and Enter selects, as in the shadcn `combobox` it builds on. `multiple` keeps the chosen subjects listed below the search box, each with a remove button.
- Use `inlineResults` when suggestions would cover the selection count or actions in a compact form.
  The result list scrolls inside the form. Escape dismisses the suggestions before the containing dialog.
  [Book interests](../../../apps/web/src/feeds/interest-picker.tsx) uses this layout to show a concept's
  eligible tags and genres before the reader adds an interest. Other pickers open a popup by default.
- `preserveSelectionOnSearch` keeps the single selection while the search text changes. Callers using it
  keep the committed object visible beside the query and provide a way to replace or remove it. Dismissing
  the search returns to that title. In multiple mode, the remove buttons return to the Tab order when the
  results popup closes.
- For a query that needs correction, resolve an empty list and supply a localized `validationMessage`.
  Clear it when the query changes. The input is marked invalid and describes the correction. An ordinary
  empty list reports no matches. A failed request still offers Try again. While a search is running the
  earlier results stay but cannot be chosen.
- Long result and selected titles wrap to at most two lines; type metadata clips to one line. Status text wraps,
  the popup fits the available viewport, and selected rows reserve space for their remove control. A disabled
  picker disables both its native input and removal. Display only admitted results and IDs.
  The caller's search remains authoritative. Keep exact-value import forms, Library copy selection and
  account agent selection with their respective owners.

## Check changed behavior

Review [picker examples](../src/components/entity-picker.stories.tsx),
[short reference checks](../tests/short-identifier.test.ts) and [withheld values](../tests/withheld.test.ts).
