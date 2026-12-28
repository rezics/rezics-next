# Choose and reuse interface components

[Feature design](../feature-design.md)

Start with the [user’s decision](../feature-design.md#decide-what-the-user-needs-to-choose) and inspect an existing caller before changing a shared control.

## Choose the owner

Use the largest existing component that makes the same decisions for the user. Follow a change and a
return to see which parts belong together. A component can own a complete section of a page.

| What needs to change | Where to make the change |
| --- | --- |
| A standard control or reusable arrangement works the same with different data | Extend the installed `@rezics/ui` component. Keep markup, keyboard behavior, accessible names, focus and adaptation to available space together. Accept labels, values, links and events from the caller. |
| Several features make the same product decision | Use the shared product component. For example, [ResourceMoreActions](../../../apps/web/src/report/content-actions.tsx) combines the menu with the available commands for a disclosed resource on [feed cards](../../../apps/web/src/features/feed/thread-card-menu.tsx) and [Subject pages](../../../apps/web/src/features/pages/subject-reactions-view.tsx). |
| The interaction depends on what the records mean | Keep the composition with that feature, even when several types or pages use it. [ReviewSection](../../../apps/web/src/features/pages/review-section.tsx) owns how the public distribution, themes, summary, invitation and list fit together. A page requests one [ReviewList](../../catalogue/community.md#browse-and-narrow-reviews). |
| A change affects which data can be read, written, shared or restored | The application route selects the visit and return address. The resource owner supplies permitted reads and commands for that identity. Bind them to the component through existing providers or typed inputs. Check authority again at execution. |

For a [discussion](../../../apps/web/src/threads/reading.md#post-reading-rhythm), use the whole reading
region. A post owns one author line and one action bar. Use the same `FeedActionBar` from feed cards and
the discussion, with a destination appropriate to each. Inspect the
[populated visit](https://storybook.rezics.com/?path=/story/pages-community-thread-conversation--populated-discussion)
and a [long conversation](https://storybook.rezics.com/?path=/story/pages-community-thread-conversation--large-conversation).

For example, [EntityPicker](../../../packages/ui/src/components/entity-picker.tsx) handles accessible Subject
search, obsolete completions and selection by identity. [DiscussionSubjects](../../../apps/web/src/threads/discussion-subjects.tsx)
excludes the required Subject. [ReviewThemePicker](../../../apps/web/src/threads/review-theme-picker.tsx)
limits results to Concepts and separates the author's choices from automatically attributed themes.
Use that picker in both creation and editing. An [exact recipient lookup](../../../apps/web/src/messaging/groups.tsx)
requires a handle, confirmation and exclusions for the current account and existing recipients.
Keep that privacy decision with Messaging.

For lists, follow the controls through the results. [FeedResults](../../../apps/web/src/features/feed/feed-results.tsx)
can render a named region, its status, recovery and continuation. Use its `FeedRows` when a surrounding
section already owns those decisions. A review order changes a specific review window. Putting a
`SortSelector` above some rows leaves the caller responsible for preserving compatible filters and
returning to the same occurrence. Reuse the section when those rules match.

## Change a shared interaction

Compare the best working caller with one where the behavior differs. Explain the difference by the
user's task, the available data or permission. Fix a missing shared capability at its owner. Offer a
named placement when context changes the arrangement. Give each optional part its own condition so
withdrawing a summary leaves the available themes in place. Avoid switches for every page or type.
Keep a known sequence inside the component.

Move the affected callers together and remove the replaced path. For remaining uses, give the owner
the exact caller, replacement and any missing capability. Update the feature's contract and the example
that demonstrates it. Use the existing [shared choices](../../../scripts/storybook/component-choices.ts)
only when a contributor needs to distinguish two plausible choices. Package exports and Storybook
already provide the inventory. See the [comparison of first-party systems](../../../ref/web/component-composition.md).

Open the mounted examples at phone and desktop widths. Change the selection, open a result and return.
Check the same change through another entry point, including a missing or delayed part, a long translation
and keyboard focus after the layout settles. Distinguish what worked in a fixture from live authorization.

## Controls and placement

Use the [shared bars](../../../packages/ui/README.md#toolbars) for results, a document or a selected set.
Mixed forms, links and menus remain separate Tab stops in a labelled group. Reserve the
[toolbar keyboard pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) for composites such as the
[editor](../../../packages/editor/src/components/editor-workbench.tsx) with managed focus and arrow keys.
Keep formatting with the editor, independent of document history, preview and save.

Use the installed control in routes and Storybook.
Choose a [control role and size](../../../packages/ui/README.md#control-sizes) before composing a new interaction.
Use [Design Foundations](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--foundations)
to compare the same action in a toolbar, a list, a form and a menu. Extend the shared role when several
callers need the same geometry or state feedback. Keep layout, wrapping and explicit accessibility targets local
where they depend on available space.

Compare the resting view with the next step. Can someone still recognize the same account or work,
and predict what each press will do? Give a single command a single button. Keep occasional changes
in ordinary management and offer [shortcuts](../../../packages/ui/secondary-actions.md) to the same choices.
For a value such as a shelf state, [compare fixed choices and search](../../../packages/ui/README.md#fixed-choices).

The global or replacement header owns navigation, search and account controls. The hero introduces
the current resource. Place its toolbar in the hero, with a transparent More trigger at the upper right.
A toolbar can distribute actions across placements. A Book keeps reading, shelf and personal rating
under the cover. A Zone keeps the toolbar in the inline masthead even when compact navigation takes over.
Use the shared resource More actions control in these toolbars, feed cards and Realm and Zone catalogue cards.
Supply the exact disclosed resource identity, its admitted copy destination, current visit and optional actions.
Copy link comes first when sharing is admitted. **Save** creates a private bookmark and **Saved**
removes it. **Add to collection** opens a separate list choice with explicit audience confirmation.
When the toolbar already contains a bookmark, keep only list placement in More.
The primary Report comes last when the report target and verification are available.
Use shared icons. Context or type-specific actions belong between them.

Subject cards and detail pages report the Subject. A Subject opened inside a Zone keeps that identity and copies
the canonical Subject link. A discussion or review reports its thread, and a reply reports its exact post. A Realm
uses the same menu from its directory card and on either route to its home. Those menus report the Realm.
Zones and Collections use the shared menu with their
admitted copy destinations.

Add supplementary details to the resource's existing More menu. When details are the only action,
use a named information button that opens the same responsive dialog directly. On close, return focus
to the button that opened it. Keep identity, the primary content and visible
ratings in place. Metadata, revision identifiers and provenance belong in the dialog. Use the same pattern
on cards, detail pages and replies.

## Expanding in place

**Only a control or reading section that already owns its whole local row when closed may expand in place.**
Judge the layout people see in the card, column, sidebar, panel or page. A title, count and chevron can
form one trigger. A separate link or button on that row rules out inline expansion. A wrapper around a
button, a line wrap in one translation or a full row created only on opening does not qualify.

- For short supporting content such as a score distribution, give the [disclosure](../../../packages/ui/docs/controls.md#form-fields)
  its own row from the start. In a reading preview the paragraph or list owns the row.
- In a shared row such as [Review filters](https://storybook.rezics.com/?path=/story/book-works-ratings-and-reviews--review-questions)
  use an [anchored menu or popover](../../../packages/ui/docs/overlays.md#menu).
  Keep the trigger and its peers in place. Use a sheet, dialog or destination for longer tasks.
  In [Advanced ratings](https://storybook.rezics.com/?path=/story/book-works-ratings-and-reviews--advanced-ratings)
  keep search and navigation available while the candidates scroll. A short list fits naturally.
- At wide and narrow widths open, cancel and reopen by keyboard and touch. A peer must never move,
  disappear or take the trigger's place as it opens. On dismissal restore focus to the trigger.
  Applying a filter can change the results and their summary.

For a short list that owns its row, place **More** after the last visible item and **Less** after the final
item when expanded. Omit the control when the list fits. When the section has its own destination, link its heading
directly, with a visible directional cue and its count when useful. Avoid repeating the destination in a
second “View all” link. Keep independent actions like writing a review separate. If a long preview would
push the rest of the page away, let readers scroll inside the preview, reach every item by keyboard or
touch and open the full page from the heading. A short preview needs no extra scroll container.

## Interaction cues

Let readers predict the result before touching a target. Compare the same controls in
[Edition identifiers](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--edition-identifiers)
and [Inline review](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--inline-review).

- Underline links inside prose and help messages at rest. Keep the line clear of the glyphs.
  Use `text-destination` for linked names in structured credits. Avoid global anchor rules.
- Link a section heading with `ContentSectionTitleLink`. Its end chevron signals another destination.
  For a linked title in a table, pair weight with destination color. A selectable row uses its checkbox
  and selection state. Use the shared overlay on a whole clickable row. Keep independent actions above it.
- A menu item, button or selectable option uses the control’s own hit area, focus and state feedback.
  Apply hover to the actual target. Keep selection and keyboard focus recognizable independently.
- A summary or accordion [opens in place](#expanding-in-place). Show a changing chevron or an explicit state label and keep
  the summary stable. Leave inline links in the expanded text readable as links.

Align the most useful comparison first, such as years beside repeated titles. Set supporting facts in
quieter type and keep codes in monospace. Give repeated actions a consistent edge. When a phone cannot
fit a column, move it below the corresponding title across the list. Check the longest translated label
and the expanded state with the same records.

## Recognizing an account

Help people recognize the account before they act. Pair the shared account avatar with the display name.
Use a second, quieter line for a distinguishing detail such as the handle, or an already disclosed email in a
private sign-in chooser. With no name, promote the handle and omit any duplicate line. Keep the distinguishing
part of a long address readable. Try two people with the same display name and one missing detail. When
switching accounts, keep the current person visible beside the switch and separate sign-out from that choice.
Use the underlying identity for the action even when a label changes.

## Comparing identifiers

Decide separately whether someone needs a reference here, how much of it they need to see and how
prominent it should be. A resource can have a permanent address without displaying its internal ID.
This applies to management and authoring tools as well as reading.

- Lead with the name, the current state and the decision. Distinguish similar records with facts people
  recognize, such as an edition, date, handle or shelf location. Leave out an ID that changes no choice.
  Compare a full list on a phone. A dedicated ID row, column or copy button repeated on every item can
  displace the facts someone came for, even when each code is short.
- If someone still needs to distinguish instances or regularly copies the reference, place the
  [shared identifier](../../../packages/ui/docs/identity.md#identifiers) beside its subject. Use the shortest
  unambiguous context. Omit a repeated “Item ID” label when the item is clear. Name the references
  when several compete, such as an order and a refund.
- Put occasional references in existing details, receipts or resource actions. Keep the full value in
  view when someone needs to verify it before acting. Preserve meaningful names, handles, currency codes
  and published identifiers such as ISBNs. An abbreviated display never grants access or redacts a secret.
- Carry a selected object through a task and show what was chosen. Offer an authorized picker or search
  when a choice is open. Support pasting a link or an exact ID where useful. Recheck the target before
  committing. A failed lookup must leave a way to retry or change the choice without acting on stale data.
  Do not ask the person to move foreign keys between screens.

Apply the same judgment to revisions, enum values and storage units. A wallet entry leads with the
movement and amount. A seller selects the item, asset and price in the asset's display units. Keep
precision, permission checks, history, recovery and the original values for navigation, copying, exports
and writes. Explain unavailable data and uncertain outcomes where they affect the next action.

## Resource link previews

Help people decide whether to follow a link without losing their place. For account avatars, Realm and Zone
identities and Subject covers, use the shared [ResourcePreview](../../../packages/ui/src/components/resource-preview.tsx)
on the existing link. Show the resource name, an optional portrait or cover and a short distinguishing detail
such as a handle, byline or introduction. Use only the current page's disclosed summary. Omit withheld images
and concealed spoilers. A preview makes no additional profile or catalogue request.

Open after a short hover or keyboard focus. Let people move the pointer onto the card to read it. Escape
dismisses the card and leaves focus on the link. Keep the card read-only and leave click, Enter and touch
navigation on the original destination. Keep an avatar and its linked name in one keyboard stop. Put independent
actions beside the link and leave essential information available without hover.
