# Choose and reuse interface components

[Feature design](README.md)

Start with the [user’s decision](README.md#decide-what-the-user-needs-to-choose) and inspect an existing caller before changing a shared control.

## Choose the owner

Follow the change and return. Reuse the largest component that makes the same decisions, up to a full section.

- Extend `@rezics/ui` for the same control or layout with different data. Keep markup, keyboard behavior,
  accessible names, focus and responsive layout together. Callers supply labels, values, links and events.
- Share a product decision across features. [ResourceMoreActions](../../apps/web/src/report/content-actions.tsx)
  combines a disclosed resource’s menu and commands on [feed cards](../../apps/web/src/features/feed/thread-card-menu.tsx)
  and [Subject pages](../../apps/web/src/features/pages/subject-reactions-view.tsx).
- Keep record-specific decisions in the feature across pages and types.
  [ReviewSection](../../apps/web/src/features/pages/review-section.tsx) combines the public distribution,
  themes, summary, invitation and list. A page requests one [ReviewList](../capabilities/catalogue/community.md#browse-and-narrow-reviews).
- The route selects the visit and return address. The resource owner provides permitted reads, writes,
  sharing and recovery for that identity via existing providers or typed inputs. Recheck authority on execution.

For a [discussion](../../apps/web/src/threads/reading.md#post-reading-rhythm), use the whole reading
region. A post owns one author line and one action bar. Use the same `FeedActionBar` from feed cards and
the discussion, with a destination appropriate to each. Inspect the
[populated visit](https://storybook.rezics.com/?path=/story/pages-community-thread-conversation--populated-discussion)
and a [long conversation](https://storybook.rezics.com/?path=/story/pages-community-thread-conversation--large-conversation).

For example, [EntityPicker](../../packages/ui/src/components/entity-picker.tsx) handles accessible Subject
search, obsolete completions and selection by identity. [DiscussionSubjects](../../apps/web/src/threads/discussion-subjects.tsx)
excludes the required Subject. [ReviewThemePicker](../../apps/web/src/threads/review-theme-picker.tsx)
limits results to Concepts and separates the author's choices from automatically attributed themes.
Use that picker in both creation and editing. An [exact recipient lookup](../../apps/web/src/messaging/groups.tsx)
requires a handle, confirmation and exclusions for the current account and existing recipients.
Keep that privacy decision with Messaging.

For lists, follow the controls through the results. [FeedResults](../../apps/web/src/features/feed/feed-results.tsx)
can render a named region, its status, recovery and continuation. Use its `FeedRows` when a surrounding
section already owns those decisions. A review order changes a specific review window. Putting a
`SortSelector` above some rows leaves the caller responsible for preserving compatible filters and
returning to the same occurrence. Reuse the section when those rules match.

## Change a shared interaction

Compare callers by task, data and permission. Fix gaps at the shared owner. Name placements by context
and keep ordering inside the component. Avoid switches per page or type. Give optional parts independent
conditions so withdrawing a summary leaves available themes in place.

Move affected callers together, remove the old path and update the contract and example. For remaining
uses, give the owner the caller, replacement and missing capability. Exports and Storybook list components.
Use [shared choices](../../scripts/storybook/component-choices.ts) to distinguish plausible alternatives.
See the [comparison of first-party systems](../../ref/web/component-composition.md).

On phone and desktop, change a selection, open a result and return. Repeat from another entry with
missing or delayed data and a long translation. Check focus after layout settles. Record fixture
behavior separately from live authorization.

## Controls and placement

Use the [shared bars](../../packages/ui/README.md#toolbars) for results, a document or a selected set.
Use the [reading controls](lists.md#reading-controls) to decide which choices stay in the row,
which open a menu or panel and which belong in Settings. Mixed forms, links and menus remain separate Tab stops in a labelled group. Reserve the
[toolbar keyboard pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) for composites such as the
[editor](../../packages/editor/src/components/editor-workbench.tsx) with managed focus and arrow keys.
Keep formatting with the editor, independent of document history, preview and save.

Use the same installed [control role and size](../../packages/ui/README.md#control-sizes) in routes and
Storybook. Compare toolbar, list, form and menu in [Design Foundations](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--foundations).
Share geometry and state feedback across callers. Keep space-dependent layout, wrapping and accessibility targets local.

Keep the account or work recognizable through the next step. Make actions predictable. Give each command
one button. Keep occasional changes in management with [shortcuts](../../packages/ui/secondary-actions.md)
to the same choices. For shelf state, [compare fixed choices and search](../../packages/ui/README.md#fixed-choices).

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
Use shared icons. Context or type-specific actions belong between them. For example, an Edition row offers
**Keep for comparison** and **View sources** from the same trigger as a feed item. Keep these commands
independent of reading availability. See [list selection](lists.md#search-and-order).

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

**Keep the reading order intact.** Leave short facts, primary content, errors and frequent actions visible.
Use a heading and body when people need both. A generic “More” row makes readers guess what is missing
and pushes the next target away when opened. Group commands in a menu and give longer tasks room in a
sheet, dialog or page. Keep playback choices and chapter navigation in the player, including in fullscreen.

**Expand in place only if the closed section owns its full local row.** Ignore wrappers and incidental wrapping.
An independent command such as Pin rules out inline expansion. Use the [shared controls](../../packages/ui/docs/controls.md#expanding-in-place)
for a titled section with a useful hint, a compact supporting detail or a selectable excerpt. Never ship a bare
browser disclosure or a local copy of its marker. Let the surface own separators and spacing between groups.

**Let people open and close each section independently.** Opening a second group keeps the first
one open, with its filters and place in the list intact. Allow every group to be closed. Keep
focus on the toggle for a simple reveal. If a task moves focus inside, return to its own
control on close. Load details on demand. To check, open two groups and close the first
with the keyboard.

Treat a selection, a shared inspector or a temporary popover according to its purpose. A single
active destination does not limit how many inline groups someone can read.

- A navigation group’s name, count and arrow can own one row. In [REZICS Library](../capabilities/launcher/library.md#navigation),
  the name opens the collection. Its arrow shows or hides games below it.
- Give a [disclosure](../../packages/ui/docs/controls.md#expanding-in-place) such as a score distribution its own row.
- Use a [menu or popover](../../packages/ui/docs/overlays.md#menu) for
  [Review filters](https://storybook.rezics.com/?path=/story/book-works-ratings-and-reviews--review-questions).
  Use a sheet, dialog or page for longer tasks. In
  [Advanced ratings](https://storybook.rezics.com/?path=/story/book-works-ratings-and-reviews--advanced-ratings),
  scroll only long results while keeping search and paging available.
- Open, cancel and reopen on phone and desktop by keyboard and touch. Keep shared controls stationary.
  Return focus on dismissal. Filters may change results and their summary.

A paragraph or short list can own the row. Put **More** after the preview and **Less** after the last
item. Omit both if everything fits. Let readers scroll long previews by keyboard or touch. Link the
heading to the full page when available, with a directional cue and a count when useful. Omit duplicate “View all” links.
Keep independent actions such as writing a review separate.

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
- A disclosure [opens in place](#expanding-in-place). Show a changing chevron or an explicit state label and keep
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
  [shared identifier](../../packages/ui/docs/identity.md#identifiers) beside its subject. Use the shortest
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
identities and Subject covers, use the shared [ResourcePreview](../../packages/ui/src/components/resource-preview.tsx)
on the existing link. Show the resource name, an optional portrait or cover and a short distinguishing detail
such as a handle, byline or introduction. Use only the current page's disclosed summary. Omit withheld images
and concealed spoilers. A preview makes no additional profile or catalogue request.

Open after a short hover or keyboard focus. Let people move the pointer onto the card to read it. Escape
dismisses the card and leaves focus on the link. Keep the card read-only and leave click, Enter and touch
navigation on the original destination. Keep an avatar and its linked name in one keyboard stop. Put independent
actions beside the link and leave essential information available without hover.
