# Search, navigate and update a list

[Feature design](README.md)

Keep the result and the way back to it identifiable as the query, order or page changes.

## Presentation surfaces

Use typography, spacing and alignment for ordinary content, flat rows for feeds and a shared surface color
for standalone previews. Leave presentation cards unoutlined. Keep meaningful section and row dividers,
input and control boundaries, selection and focus indicators and table borders.

Review mounted phone and desktop layouts. Align text, spacing and hit targets to shared control sizes.
Match the reference viewport when comparing control order and geometry.

### Search result rows

Use [FeedCard](../../packages/ui/docs/lists.md#feed-cards) for one ranked destination. Help readers
recognize the record, see what matched and tell similar results apart. Keep the title, linked credits,
resource menu and destination consistent with Feed. Leave stream reactions, reply counts and
recommendation explanations to the feed. A missing value needs no placeholder.

Choose the smallest set of facts that distinguishes the result. For people keep the name, aliases and
identity. For releases keep the date, platform or version. For a Book put the portrait beside the title,
author, two-line synopsis and a final line of genre, length and visible topic badges. Preserve
translation and publication facts for editions. Show a verified matching passage in place of an
unrelated opening. Keep facts attached to their actual source and destination.
[Web examples and disclosure rules](../../apps/web/src/search/results.md#distinguish-same-name-results)

## Reading controls

Give a reading feed one row directly below the shell. Start with the stream switcher, end with
controls for the current results and put the first item against the divider. Let long tab strips
scroll sideways and reveal the active tab. Keep the controls in reach without wrapping the row.
A directory link, persistent preference or duplicate page heading costs the reader a line on every visit.

| Reader decision               | Placement and behavior                                                                                                                                                                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Switch streams                | Keep the current name, weight and underline visible. Offer full names and a way to distinguish duplicates. Put adding a saved feed beside the tabs on a wide screen.                                                                                            |
| Change one order              | Show the actual choice and one chevron. Open a nearby menu, mark the active choice and close on selection. Use **Best** for ranked recommendations and **Newest** for a chronological stream.                                                                   |
| Narrow results                | Use one labelled sliders icon. Count applied conditions only. Open a panel for multiple fields, sections, recovery or an explicit Apply step. Keep the selections, individual removal and clear action together.                                                |
| Combine phone actions         | In a feed with several controls, give the tab strip one adjacent trigger and one sheet. Open on **Filters**, then offer **Sort** and **Add feed** when available. Render sort choices directly in the tab. Keep the tab strip still while long contents scroll. |
| Change future recommendations | Use **Settings → Feeds → Recommendation preferences** for editing, preview and saving. Keep explanations and recovery available where an item appears or is hidden.                                                                                             |

Opening the panel or changing its tab must preserve the result and any unfinished inputs. Fetch a
directory when the reader opens that specific field. When a filter acts immediately, **View results**
only closes the panel. Restore focus to the opener on dismissal, including when a sparse result opened it.
A single sort never needs a separate phone sheet.

Keep request boundaries, placeholder defaults and internal ordering labels off the reading surface.
Use language that describes the available result. A complete ranking needs an order applied before
paging. When later sources can add earlier items, preserve the reading position and describe the
limitation where it changes a decision. Keep access failures, incomplete coverage and recovery visible.

At the top of a touch feed, pull down and release to refresh. Show the threshold and progress
during the gesture. Leave horizontal drags, nested scrollers, cancellation and ordinary scrolling
alone. Provide the same action on reselecting the active stream or via a keyboard command. Keep
the reader's place on refresh. A retry belongs with the failure. Keep explicit sync or recalculation
actions when they perform a different operation.

Review a populated phone and desktop side by side with the [shared controls](../../packages/ui/docs/lists.md#order-and-view).
Check the first visible item, long names, one and many active criteria, empty results, a keyboard return
and switching tabs during a pending read. Keep touch targets at least 44 px on phones.

## Search and order

On a page with one main searchable list, the [header search](../../apps/web/src/search/header.md#page-presets)
starts on that list. Name the scope before typing, including in the compact trigger. On a book’s Reviews page
search the reviews for that book. On its overview a search has several plausible targets. Use the wider
scope there, and reserve local inputs for distinct jobs such as choosing one exact work to add to a list.
Keep one composer for each job. Make leaving the scope for a site search deliberate. Keep private queries,
suggestions and history within their admitted context.

Search the complete matching set. Retain compatible filters and order, restart pagination on change and
restore the committed search on return. Retire stale requests when the list, identity or permission changes.
An in-page find over loaded items must say what it covers. Never apply a hidden page filter to
a complete result or restore it when a complete search clears.

Give each editable criterion one home. Use the [shared groups](../../packages/ui/src/components/filter-panel.tsx)
for a collapsible right rail with longer lists and short choices above results. On a narrow surface,
compose those groups in one panel following [reading controls](#reading-controls). In a search workspace,
summarize only hidden criteria with removable names, Clear and a route to the full set.
Editing a draft never changes results until Apply. The owner decides whether dismissal discards the draft
or retains an unfinished search. Clearing filters, clearing text and clearing a selection are separate actions.

Use the [Feed card](../../packages/ui/docs/lists.md#feed-cards) wherever the same resource appears
in a stream or a result set. Keep the item menu in the upper right and the immediate task below the
summary. Keep **Add to comparison** and **Remove from comparison** in the same menu position, mark
only the chosen items, and mount one [selection bar](../../packages/ui/docs/lists.md#order-and-view) beside the list. Each product owns
identity, limits, actions and return behavior. Preserve eligible choices through paging, empty results and
compatible filter changes. Recheck membership before using a retained choice.

Show the current order and its control where readers start scanning a feed. Offer orders that answer a
real reading question, such as finding newly published reviews versus returning to an active discussion.
Apply order before pagination, with a stable tie-breaker. Keep the order on return. A short preview may
open the full feed with the selected order. Preserve a fixed sequence when reordering would change its
meaning, such as a reply chain or a curated reading order.

Use the [order and view controls](../../packages/ui/docs/lists.md#order-and-view) for immediate choices,
links, sortable columns and forms with an Apply step. Compare [other products](../../ref/web/toolbars.md)
when deciding whether an order can be reversed, a group is complete or an action includes later pages.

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

For explicit paging, use [numbered destinations](../../packages/ui/src/components/page-navigation.tsx).
Put them by the results and repeat them at the end of a long page. Show `1 2 3 … 677` at the start
and `1 … 337 338 339 … 677` around page 338 when all those pages are directly reachable. At every width
keep one focusable target per destination in each group. Mark the current number with `aria-current`.
Avoid a standalone previous / current / next strip.

Each ellipsis opens one focused page field. Enter or submit goes directly to a valid number.
Keep invalid input editable and explain the served range. Escape returns focus to that ellipsis.
Hide the field at rest. Never draw an ellipsis over an unreachable gap. Check this from the visible
trigger on both phone and desktop, including the middle of a long list with two gaps.

- [IndexedPageNavigation](../../packages/ui/src/components/page-navigation.tsx) owns the numbers and jump.
  [CataloguePageNavigation](../../apps/web/src/search/catalogue-page-navigation.tsx) binds Web addresses.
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
Prefetch and automatic background refresh do not show the top bar. Web and REZICS Library share this indicator.

Use a skeleton for a region that has no usable data yet. If the previous rows or count stay visible during a
filter change, keep them associated with the applied filter until the replacement arrives. A failed optional
refresh can leave the last successful read in place with local recovery. Waiting for a response leaves the
current authorization decision in effect. When a response confirms denial or withdrawal, remove the affected
content, metadata and actions together. An observed account change, sign-out or change of resource, locale or
disclosure scope takes effect as soon as it is known. [Web page states](../areas/web.capabilities.md#page-states)

In TanStack Query, render an accepted result through a same-key refetch. Reserve the initial loading
surface for an empty read. Choose freshness by resource and limit retention to the reader's disclosure
scope. Pass the query signal to the transport. For compatible page keys use
`placeholderData: keepPreviousData` and gate actions on `isPlaceholderData` and current admission.
Reselecting a tab does no work unless it explicitly offers the [feed refresh action](#reading-controls).

Exercise the pending state with an intentionally delayed response. Check that already visible content and focus
survive, the bar is visible without a covering loading surface, and the latest request owns the final result.
Verify the initial load and a change of reading scope separately. Capture the transition as well as the
settled view. Switch to another browser tab and back, then revisit a local panel. Check scroll, visible
controls and the positions of adjacent sections in the intervening frames.

[React Suspense and already revealed content](https://react.dev/reference/react/Suspense#preventing-already-revealed-content-from-hiding) ·
[TanStack Query on retaining the previous result](https://tanstack.com/query/latest/docs/framework/react/guides/paginated-queries) ·
[TanStack Query on background fetching](https://tanstack.com/query/latest/docs/framework/react/guides/background-fetching-indicators) ·
[TanStack Router on stale loader data](https://tanstack.com/router/latest/docs/guide/data-loading#choosing-background-vs-blocking-stale-reloads)
