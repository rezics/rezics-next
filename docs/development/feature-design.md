# Feature design

[Discuss open outcomes](delivery.md#before-assigning-work) before briefing an interface. Map the
user's task to the graph, definitions and shared capabilities. Review relevant products and standards.
Identify the choice a pattern helps users make and where the analogy stops. A launcher can manage creative tools
alongside games while still opening on Games. Separate [release scope](../scope.md#what-a-release-promises)
from future uses. Adopt behaviour and acceptance in the owner document.

For a complete product structure, use the [reference-led design guide](reference-audit.md) and the
[reference library](../../ref/README.md).

For work and catalogue journeys, apply the [work check](../README.md#a-simple-check-for-every-work)
before choosing the first action. Walk through the empty-content case, a later publication, and loss
of access. Verify where the reader can still contribute and where earlier references lead.
Select a real title from the ordinary page. Follow it in both directions, including a second appearance
of the same work, then return to that exact entry. Check that a contributor can create a missing target
from there with a source in hand and no external URL. Separate access actions from the title. If the
identity is unknown, preserve the clue with its evidence and avoid asserting an equivalence.

## Advanced customization

Every REZICS product should work well on first use and give people full control over recurring
choices. Some readers set a few preferences themselves. Others describe the result to an agent
that can combine many options. Complexity alone is a poor reason to remove a useful choice.

Represent each choice once. Give it an explicit scope, a useful default, a typed value and a way to
inspect, preview, change and undo the result. Show common decisions at the point of use. Put detailed
conditions and formulas behind the same action. Expose the same operations to authorized agents.
Enforce the same permission, resource bounds, conflict handling and data disclosure on every path.
Someone should be able to review what an agent changed and adjust it in the ordinary interface.

For example, [Feeds](../feeds.md) uses the same selection to open a source directory, read activity
and arrange a sidebar group. Removing the group should preserve the underlying relationships.

## Complete a capability

What should still be true on the next visit? Start at the ordinary entry point. Follow the operation to
the stored result and the next read. Check the [release scope](../scope.md#public-systems) and
[reuse prior decisions](delivery.md#reuse-a-decision). Prioritize lost work, unintended disclosure and
tasks people cannot finish or correct. Distinguish a missing capability from an unreachable one or a
deliberate restriction.

A reader can save a book privately, update progress and remove it from a curated Collection without losing
that progress. A visitor to the Collection must never see the private status. The work needs a way into
these choices. Library owns ongoing management. Home needs no extra controls for this outcome.

## Decide what the user needs to choose

Start with a decision that changes the outcome. Carry the selected work, account, application or saved
record into the next step. When several records look alike, show the difference that matters before the
action and keep it through confirmation and return. A reader editing one occurrence in a list needs its position or curator note.
The title can be the same for several occurrences.

Infer reversible defaults from the current task. Keep the ordinary way to inspect or change them available
alongside shortcuts. Opening a page can supply a search scope. Only a deliberate search belongs in history.
Preserve an existing record's audience when editing it. Ask when a choice changes who can see something,
which source is published or who can change it later.

Keep decisions with the resource that owns them. A reader's language choice can apply wherever the same
Post appears. A publication that promises particular words must preserve the chosen revision. Before adding
a setting to each placement, check whether another placement needs the same behavior and whether the shared
resource can supply it.

For a shared control, describe what changes and what stays in place. Try a case where the groups diverge.
A Realm member can rate a work and publish a review elsewhere. A reader who filters reviews by author should
still know whose votes the score counts. Label each population and keep independently available sections
usable when another is missing.

## Shared interface components

Start with the whole interaction. A reader wants to compare reviews, narrow them and come back to the
same result. Run `bun run guide reviews` or use the [Storybook guide](storybook.md#agent-access).
Follow the working example to its source and a second caller. Search by the action, route and visible
label as well as the export name. A story can illustrate a control that the application never uses.

Ask what changes when the person activates an option. For instance, a feed limit retains a value,
pinning a feed runs a command and finding a Subject needs a search. These can all look like a dropdown.
[Compare their contracts](../../packages/ui/README.md#fixed-choices) before borrowing a nearby control.
Keep the ordinary path easy to copy. If an example needs an exception, show why at its owning boundary.

### Choose the owner

Use the largest existing component that makes the same decisions for the user. Follow a change and a
return to see which parts belong together. A component can own a complete section of a page.

| What needs to change | Where to make the change |
| --- | --- |
| A standard control or reusable arrangement works the same with different data | Extend the installed `@rezics/ui` component. Keep markup, keyboard behavior, accessible names, focus and adaptation to available space together. Accept labels, values, links and events from the caller. |
| Several features make the same product decision | Use the shared product component. For example, [ResourceMoreActions](../../apps/web/src/report/content-actions.tsx) combines the menu with the available commands for a disclosed resource on [feed cards](../../apps/web/src/features/feed/thread-card-menu.tsx) and [Subject pages](../../apps/web/src/features/pages/subject-reactions-view.tsx). |
| The interaction depends on what the records mean | Keep the composition with that feature, even when several types or pages use it. [ReviewSection](../../apps/web/src/features/pages/review-section.tsx) owns how the public distribution, themes, summary, invitation and list fit together. A page requests one [ReviewList](../subject-pages.md#browse-and-narrow-reviews). |
| A change affects which data can be read, written, shared or restored | The application route selects the visit and return address. The resource owner supplies permitted reads and commands for that identity. Bind them to the component through existing providers or typed inputs. Check authority again at execution. |

For a [discussion](../../apps/web/src/threads/README.md#post-reading-rhythm), use the whole reading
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

### Change a shared interaction

Compare the best working caller with one where the behavior differs. Explain the difference by the
user's task, the available data or permission. Fix a missing shared capability at its owner. Offer a
named placement when context changes the arrangement. Give each optional part its own condition so
withdrawing a summary leaves the available themes in place. Avoid switches for every page or type.
Keep a known sequence inside the component.

Move the affected callers together and remove the replaced path. For remaining uses, give the owner
the exact caller, replacement and any missing capability. Update the feature's contract and the example
that demonstrates it. Use the existing [shared choices](../../scripts/storybook/component-choices.ts)
only when a contributor needs to distinguish two plausible choices. Package exports and Storybook
already provide the inventory. See the [comparison of first-party systems](../../ref/web/component-composition.md).

Open the mounted examples at phone and desktop widths. Change the selection, open a result and return.
Check the same change through another entry point, including a missing or delayed part, a long translation
and keyboard focus after the layout settles. Distinguish what worked in a fixture from live authorization.

### Controls and placement

Use the installed control in routes and Storybook.
Choose a [control role and size](../../packages/ui/README.md#control-sizes) before composing a new interaction.
Use [Design Foundations](https://storybook.rezics.com/ui/?path=/story/design-foundations-overview--foundations)
to compare the same action in a toolbar, a list, a form and a menu. Extend the shared role when several
callers need the same geometry or state feedback. Keep layout, wrapping and explicit accessibility targets local
where they depend on available space.

Compare the resting view with the next step. Can someone still recognize the same account or work,
and predict what each press will do? Give a single command a single button. Keep occasional changes
in ordinary management and offer [shortcuts](../../packages/ui/secondary-actions.md) to the same choices.
Use a selector where picking a value is itself the task, such as choosing a shelf state.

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

Use the [shared disclosure controls](../../packages/ui/README.md#form-fields) for content that opens in place.
Place **More** after the last visible item in a short list. Expand in place and keep **Less** after the final
item. Omit the control when the list fits. When the section has its own destination, link its heading
directly, with a visible directional cue and its count when useful. Avoid repeating the destination in a
second “View all” link. Keep independent actions like writing a review separate. If a long preview would
push the rest of the page away, let readers scroll inside the preview, reach every item by keyboard or
touch and open the full page from the heading. A short preview needs no extra scroll container.

### Interaction cues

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
- A summary or accordion opens in place. Show a changing chevron or an explicit state label and keep
  the summary stable. Leave inline links in the expanded text readable as links.

Align the most useful comparison first, such as years beside repeated titles. Set supporting facts in
quieter type and keep codes in monospace. Give repeated actions a consistent edge. When a phone cannot
fit a column, move it below the corresponding title across the list. Check the longest translated label
and the expanded state with the same records.

### Recognizing an account

Help people recognize the account before they act. Pair the shared account avatar with the display name.
Use a second, quieter line for a distinguishing detail such as the handle, or an already disclosed email in a
private sign-in chooser. With no name, promote the handle and omit any duplicate line. Keep the distinguishing
part of a long address readable. Try two people with the same display name and one missing detail. When
switching accounts, keep the current person visible beside the switch and separate sign-out from that choice.
Use the underlying identity for the action even when a label changes.

### Comparing identifiers

Decide separately whether someone needs a reference here, how much of it they need to see and how
prominent it should be. A resource can have a permanent address without displaying its internal ID.
This applies to management and authoring tools as well as reading.

- Lead with the name, the current state and the decision. Distinguish similar records with facts people
  recognize, such as an edition, date, handle or shelf location. Leave out an ID that changes no choice.
  Compare a full list on a phone. A dedicated ID row, column or copy button repeated on every item can
  displace the facts someone came for, even when each code is short.
- If someone still needs to distinguish instances or regularly copies the reference, place the
  [shared identifier](../../packages/ui/README.md#identifiers) beside its subject. Use the shortest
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

### Resource link previews

Help people decide whether to follow a link without losing their place. For account avatars, Realm and Zone
identities and Subject covers, use the shared [ResourcePreview](../../packages/ui/src/components/resource-preview.tsx)
on the existing link. Show the resource name, an optional portrait or cover and a short distinguishing detail
such as a handle, byline or introduction. Use only the current page's disclosed summary. Omit withheld images
and concealed spoilers. A preview makes no additional profile or catalogue request.

Open after a short hover or keyboard focus. Let people move the pointer onto the card to read it. Escape
dismisses the card and leaves focus on the link. Keep the card read-only and leave click, Enter and touch
navigation on the original destination. Keep an avatar and its linked name in one keyboard stop. Put independent
actions beside the link and leave essential information available without hover.

## Presentation surfaces

Use typography, spacing and alignment for ordinary content, flat rows for feeds and a shared surface color
for standalone previews. Leave presentation cards unoutlined. Keep meaningful section and row dividers,
input and control boundaries, selection and focus indicators and table borders.

Review mounted phone and desktop layouts. Align text, spacing and hit targets to shared control sizes.
Match the reference viewport when comparing control order and geometry.

## Search and order

On a page with one main searchable list, the [header search](../../apps/web/src/search/README.md#page-presets)
starts on that list. Name the scope before typing, including in the compact trigger. On a book’s Reviews page
search the reviews for that book. On its overview a search has several plausible targets. Use the wider
scope there, and reserve local inputs for distinct jobs such as choosing one exact work to add to a list.
Keep one composer for each job. Make leaving the scope for a site search deliberate. Keep private queries,
suggestions and history within their admitted context.

Search the complete matching set. Retain compatible filters and order, restart pagination on change and
restore the committed search on return. Retire stale requests when the list, identity or permission changes.
An in-page find over loaded items must say what it covers.

Show the current order and its control where readers start scanning a feed. Offer orders that answer a
real reading question, such as finding newly published reviews versus returning to an active discussion.
Apply order before pagination, with a stable tie-breaker. Keep the order on return. A short preview may
open the full feed with the selected order. Preserve a fixed sequence when reordering would change its
meaning, such as a reply chain or a curated reading order.

## Moving through a list

Choose how people move by what they came to do. Keep a standalone **Next page** out of ordinary reading
and browsing. A cursor tells the client how to fetch another batch. It creates no requirement to show a page
boundary. Keep deliberate paging for tasks that benefit from choosing a position, comparing groups or
revisiting known results. Short previews can link directly to the full list.

- **Find or compare.** In a shelf, sorted catalogue or review queue, show the current range and a compact
  page control near the results. Keep navigation within reach after a long page. Offer nearby numbers and
  a direct jump when a chosen page can be read independently. Keep the order and filters in the address
  where it is shareable. A short list that fits has no pager.
- **Keep reading.** In feeds and discussions, bring the next items in as the reader approaches the end.
  Apply the same default when browsing reviews, notifications and search results in sequence. Keep the visible
  item in place. A change of virtual page can mark a location without interrupting scrolling. Preserve an
  explicit way to continue with the keyboard, reach the footer, retry a failed read and recognize the end.
  Bound requests and retained items. A sparse response or stationary viewport cannot trigger an endless loop.
- **Respect the read contract.** A total is useful only for the same filtered and disclosed rows. An opaque
  continuation alone supports a next read and revisiting known positions. It does not establish a page count
  or access to an arbitrary page. Use a bounded seek for a direct jump. Never fetch every intervening page.
  Keep private positions within their owner and retire them when identity or access changes.

Choose the shared implementation by the destinations the data source actually provides.

- [CataloguePageNavigation](../../apps/web/src/search/catalogue-page-navigation.tsx) supports indexed
  destinations. Expose a jump only within the range the owner can serve directly.
- [VisitedPageNavigation](../../apps/web/src/search/visited-page-navigation.tsx) offers the first page,
  known earlier positions and the supplied continuation. Use links for shareable addresses and commands
  for private state. Advance the [page trail](../../apps/web/src/search/visited-pages.ts) on success.
- [useContinuousList](../../packages/ui/src/hooks/use-continuous-list.tsx) handles document scrolling and
  row anchoring. The list owner bounds retention and rechecks the guard before retiring visible rows.

Opening a result and going Back should restore the same occurrence and reading position, even with duplicate
titles. A changed filter or server order starts at the beginning. If both modes are useful, name the choice
**Continuous scrolling** or **Pagination**. Place it in display preferences or a compact view menu. Keep
the current item in view when switching. Scope the remembered choice to the activity. A reader may page
through their Library and scroll through [feeds](../../apps/web/src/features/feed/home.md#feed-browsing).

## Keep loaded content visible during updates

For a filter, sort, pagination action or background refresh within the same reading scope, keep the last
successful render while the replacement is pending. Preserve the page frame, title, controls, focus and
unrelated data. Update the smallest affected region when fresh data arrives. Give that region its own pending
and retry states.

Show one progress bar at the top of the application while a foreground navigation, filter, sort, pagination
or manual retry is waiting. Connect it to the operation's pending state and remove it when the result settles or
the operation is superseded. Use an indeterminate indicator when progress is unknown and keep a static visible
indicator with reduced motion. A visible loading screen, skeleton or blocking loading overlay takes precedence.
Prefetch and automatic background refresh do not show the top bar. Web and Launcher share this indicator.

Use a skeleton for a region that has no usable data yet. If the previous rows or count stay visible during a
filter change, keep them associated with the applied filter until the replacement arrives. A failed optional
refresh can leave the last successful read in place with local recovery. Waiting for a response leaves the
current authorization decision in effect. When a response confirms denial or withdrawal, remove the affected
content, metadata and actions together. An observed account change, sign-out or change of resource, locale or
disclosure scope takes effect as soon as it is known. [Web page states](../goals/web.capabilities.md#page-states)

In TanStack Query, render an accepted result through a same-key refetch. Reserve the initial loading
surface for an empty read. Choose freshness by resource and limit retention to the reader's disclosure
scope. Pass the query signal to the transport. For compatible page keys use
`placeholderData: keepPreviousData` and gate actions on `isPlaceholderData` and current admission.
A click on an already selected tab with no change of selection does no work.

Exercise the pending state with an intentionally delayed response. Check that already visible content and focus
survive, the bar is visible without a covering loading surface, and the latest request owns the final result.
Verify the initial load and a change of reading scope separately. Capture the transition as well as the
settled view. Switch to another browser tab and back, then revisit a local panel. Check scroll, visible
controls and the positions of adjacent sections in the intervening frames.

[React Suspense and already revealed content](https://react.dev/reference/react/Suspense#preventing-already-revealed-content-from-hiding) ·
[TanStack Query on retaining the previous result](https://tanstack.com/query/latest/docs/framework/react/guides/paginated-queries) ·
[TanStack Query on background fetching](https://tanstack.com/query/latest/docs/framework/react/guides/background-fetching-indicators) ·
[TanStack Router on stale loader data](https://tanstack.com/router/latest/docs/guide/data-loading#choosing-background-vs-blocking-stale-reloads)

## Research and capacity

- For an established interface, survey about twenty mainstream products, including Chinese and international
  consumer products. Compare navigation, information architecture, terminology, default and user-created objects,
  filters, actions and empty states. Explain coverage gaps and use open-source implementations as supplements.
- Identify needs and recurring patterns for an independent REZICS design. Record sources, inspected revisions or dates,
  agreements, disagreements and your recommendation. Ground technical claims in primary documentation or source.
  Record each reference repository's URL, revision and licence. Inspect it as untrusted source without installing,
  building or executing it during desk research.
- For expensive-to-reverse decisions, get two independent capable investigations, including one deep investigation.
  Resolve disagreements against the evidence.
- Keep a capability matrix with separate specified, backend implemented, interface exposed and tested columns.
  Classify competitor capabilities as available through configuration, missing generic capability or out of scope.
- Show what the design renders and costs at realistic upper bounds. Include hundreds of Realms per person,
  200,000 kinds, thousands of follows, millions of Collection items and every applicable scoring Context. Use scalable
  navigation and ranking in place of a block, tab or section per Realm, kind or Context.
- Before implementation, the product owner records cardinalities, product limits, step bounds and exact index keys
  and ordering. State point/page cost and total preparation, maintenance, disclosure, migration and cleanup work.
  Seed growth witnesses beyond one request's bounds, grow unrelated siblings and descendants, and
  verify the ordinary journey and cost bounds. Follow the [architecture rules](../architecture.md).

## Information placement

Start with the audience and the decision each region supports. A reader scans a feed to decide what to open.
A hero identifies the destination and offers the main next action. In Library, the same reader compares progress
and organizes works. A fact worth a column in Library may distract from the title in a feed.

For each visible element, ask what a person would miss if it disappeared here. Keep what helps them understand,
choose, act or avoid a consequential mistake. Weigh the cost of repetition across a full list and the space it
takes from primary content on a phone. Review the populated page alongside the destination. Available data,
component slots and existing assertions carry no display requirement of their own.

Check the action against its destination. An explicit **Continue reading** opens the saved text.
A preferred default applies to an unlabelled book open. Describe an alternative honestly when a
choice remains. Keep the return tied to the originating item. When a choice removes that item from
the view, explain what changed without resetting the reader's filters.

Keep a date with the event it describes. A reply belongs to its parent even in a time-ordered list.
For elapsed activity use a compact age and make the exact time available. Preserve precise dates
where the time determines a decision, such as a deadline or a publication schedule.

Before adding a visible element, identify the decision it supports, what disappears if it is removed,
the installed component that owns that decision and when the reader needs it. Compare the resting view
with the activated view. Put editing tools behind the writing entry and occasional commands in the resource
menu. Keep the entry and its expanded editor in one interaction. A feature with its own request or permission
check can still contribute one item to another component. Avoid a second section for the same task.

Group facts with the content they describe. Place a count or state beside an action when it describes that
action, such as a reply count on a discussion link. Keep progress with the work. Distinguish personal judgments
from public totals. Keep the numeric score and its maximum in the question’s display units, including
when [stars select a work rating](../subject-pages.md#scores-on-pages).
Give supporting details a destination or disclosure only when readers need them.

Keep reading, verification and contribution distinct. Give a reader the value and the context needed to
understand it. Collect supporting material in the page’s shared [Sources section](../subject-pages.md#selected-fact-sources).
Reserve inline markers for a specific note or a citation to the displayed prose. Avoid repeating reference
counts, inspection controls or edit links on every row, including icon-only versions. Put comparison and
correction where readers examine the evidence. Offer contributions through the resource’s own tools.
Apply this division across Subject Types and reuse the shared reader when adding a new one.

Preserve absent, unknown, withheld and unavailable values in the model. An optional fact can disappear quietly
when the distinction changes no decision. Never imply a zero, a negative answer or a grant. Explain blocked
tasks, uncertain writes, consequences and recovery where the user encounters them. Keep required notices at
the relevant decision. Leave internal policy explanations in the owner document.

### Image credits

A card identifies the work and its author. Keep artwork credits out of feeds, search results and compact
lists, including thumbnails, avatars and galleries. Keep the image data intact. Show every available credit
for the current image at the foot of its destination, alongside Sources. A single quiet line can name the
image, rights holder, source and licence. Keep the licence distinct from the work and its references.

Show that same credit immediately in an open image viewer or an explicit image comparison. A placeholder or
withheld image has no public credit. Only link a valid HTTP or HTTPS source. The placement follows the
reader's task regardless of the licence or the number of obligations. Editorial tools retain the supplied
terms. Keep authors, curators, cast and citations with the content they describe.

### Page structure

A page example opens the same routed screen people use. Keep the app frame, page header, navigation
and real controls. Make the first example a representative populated visit. Group isolated component
states and editor exercises separately. Open the first example from the sidebar and from its direct link.

For a work or person, lead with the shared identity and its admitted cover or portrait. Give each
related item a recognizable visual, a linked title and enough context to choose it. Use the shared
fallback for missing artwork. Keep the choice legible without images. Compare the full view with its
compact rows and the editor. Editing should start with the same recognizable target, the changed
property and a clear way back. Put the working fields together and defer inspection of raw evidence
until requested. Check the effect on the public view after saving.

Put what almost everyone needs (roughly 90%) on the overview.
For a Book, show identity, synopsis, ratings and a few reviews. Link to the full list and a separate related works view.

**Give independent tasks their own pages.** A route, a permission or a new feature never earns a tab by itself.
Keep routable destinations separate from the list promoted in the header. Settings, management, moderation and
creator tools have their own entry points. Keep them out of public tabs, including for owners. A Realm manager
enters through Manage Realm. For complex work, use a dedicated layout with the current identity, section links
in a contextual sidebar, a phone menu and a way back to the source. Recheck access at each destination and action.

Reserve a tab strip for frequent switches between peer views of the same object, audience and task. Expect a large
majority (roughly 70%) to need the switch. Both percentages are heuristics. Omit a lone tab or a view that simply
repeats a complete preview. Use filters for one changing list and disclosure for supporting detail.
Use real links with `aria-current` for page destinations, even in a strip. Use the
[tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) with its keyboard behavior only for in-place panels.

Review the entry, direct visit and return on desktop and phone. Check the ordinary reader, a limited role and
the owner. Verify Back, focus, unsaved work and access loss. Update stories that encode the old placement.

Explain actions, outcomes and recovery. Preserve uncertainty, privacy, licensing and destructive effects.
Remove repeated headings and obvious instructions. Keep technical mechanics in owner docs and disclose useful
uncommon details inline.

On a public page render the same action component, label, icon, size and placement for a guest and
a member about to start. For example, both see Write a review. Resolve sign-in on activation through
the account dialog or sign-in route with the exact destination. Return to the intended task and
recheck access. Leave submission to the user. A private page can explain what signing in unlocks
once at the page boundary. Never expose private state in a guest preview.

Keep a few essential global sidebar destinations and a compact list of actual subscriptions. Take subscription
destinations solely from the shared native follow contract. Keep task-specific tools in their views or menus.
Future personalization should extend useful defaults. Version content declarations, including a kind's filter
conditions and presentation, so existing content continues to work as the declarations evolve.

## Review a journey

Start with the question a visitor brings to the page. Follow a real entry, the decision, its result and the
return visit. Compare the first phone screen with the desktop view. Identify what the visitor can recognize
or do before scrolling. A search should show a match, a chapter should show prose and a returning reader
should see what they can resume. Move occasional setup and bulk tools to the place people need them.

Read the [action labels](../../packages/ui/README.md#control-sizes) in context. Check what someone expects to
change against the actual command, including its scope after filtering or pagination. Keep a useful next action
when a section is empty. Check other sections before claiming the whole page is empty. Compare the populated
story with the live data path and identify which decisions rely on fixtures alone.

## Acceptance

Write user outcomes covering cost, disclosure, lifecycle, accessibility and cross-surface consistency. Name missing
properties, indexes and owner ports before claiming support. Exercise the same scenarios across curated Collections,
built-in Everything and state Collections, public/unlisted/private visibility and mounted Zones. Vary definitions and
fixture data while sharing the implementation.

For filtering, let a reader find light novels tagged harem, books over 1,000,000 words and both together in a public
Zone, a public Collection, their library and their library with their state. Require a known count above 1,000,000.
Sparse matches must yield useful pages or explicit preparation. Withheld tags must remain undisclosed through
membership, exclusion, order and counts. Product owners retain the filter, freshness and disclosure contracts.

Adopt the design and acceptance in the owning product document. Check every concrete claim about the current files,
counts and package ownership before briefing implementation. Follow the [brief preflight](delivery.md#brief-preflight).
