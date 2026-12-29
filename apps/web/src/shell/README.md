# App shell

Every route uses `AppShell` from the root route. The root mounts Library's installed application boundary around the reader host, shell and route content, so the shell's current-reader consumer and route error or closed states use the same capabilities. Library owns this consumer composition; Session retains its installed reader and admission producers. The platform header presents global navigation, search and session actions. Account display controls use the existing theme, contrast and locale protocols; the shell keeps system preference listeners mounted while the menu is closed. The phone navigation and navigation drawer use the shared responsive Menu.

The displayed Book reader match uses a bare main landmark for chapters, published openings and
[interactive reading](../narrata/README.md#reading-and-returning).
[Book](../books/reader/reading.md#presentation) owns exit, the outline and chapter tools. Do not mount
the global header, search, navigation, sidebar shortcut or phone clearance while reading. Match the displayed
path and selection together because a new address can arrive while the previous page still owns focus.
The work, chooser and Contents use normal shell navigation. The displayed [fixed edition reader](../content-editions/README.md)
also uses the bare main during loading and reading, with its own purchase return. Creation and purchase records
use normal navigation.

The shell owns the single main landmark. Its `#main-content` receives skip links and navigation focus.
Use a plain layout container inside `AppShell`, including in preview fixtures. A workspace that also
serves as a standalone page can use [PageContent](page-content.tsx) to supply a main landmark only
when the host has none. Independent documents such as the script-free receipt own their own main.

## Product navigation

The displayed route selects one product inside the existing shell. Use [productForPath](product-navigation.ts)
with the active locale and pathname. The [entry rules](../../../../docs/products/entries.md) supply the same
ordinary addresses for links and [dedicated sites](../../docs/public-pages.md#product-addresses).
Dialogue owns Studio conversations and public transcripts. Research owns published Knowledge documents,
while private notebook documents belong to Notes. A Zone keeps its own identity regardless of its name or shortcut.
The private Lists page at `/collections/mine` never publishes public reading metadata.
Product identity conveys no permission. For installed windows see [Browser installation](../../docs/installation.md).

The localized name links to the product start. The Products menu shows [chosen shortcuts](../products/README.md#choose-shortcuts)
first, then related starts without repeats, All products and REZICS Home.
Use `ShellPathLink` for these exits so the router can apply departure guards and select the destination origin.
Start links carry no document, selection or query. The directory restores focus to the chosen link on Back.
Use `productName`, `productPaths` and [productIcons](product-icons.ts) for the same labels, links and marks elsewhere.

Use [productHead](head.ts) with the existing head context and the start route’s metadata options.
It uses the same name for the browser tab and link previews. Keep authored titles, descriptions and
disclosure checks on record routes. Preserve a visible [PageHeading](page-heading.tsx) for a section,
current document or recovery action. When the only heading would repeat the app bar, use
`<ProductHeading product="rank" />` in main. It keeps the localized heading available to screen readers
and displays it when the page renders outside the matching shell.

Product pages give the rail and phone drawer to admitted route navigation only. The page owns its main action.
The header keeps search and account access, including Inbox for members. The account menu holds admitted
Messages and guest Sign up. A scoped list keeps its editable field below the first row on phones. Product
pages omit the global phone tabs and reserve zero tab clearance. A page-owned phone bar still reports its height.

## Storybook review

In [Saved chapter](https://storybook.rezics.com/?path=/story/pages-studio-manuscript--saved-chapter),
change the title, choose Worlds from Products and stay. Confirm the edit survives reopening the chapter drawer
or rail. The Studio name uses the same departure review. In
[Browse collections](https://storybook.rezics.com/?path=/story/discover-directories-browse-collections--many),
try the list filter, open All products, choose Lists and go Back to the same product link.

Browse Site Shell → Errors and Recovery → Route Errors for [unavailable](https://storybook.rezics.com/?path=/story/pages-shell-errors--unavailable),
[closed](https://storybook.rezics.com/?path=/story/pages-shell-errors--closed) and
[missing](https://storybook.rezics.com/?path=/story/pages-shell-errors--not-found) route outcomes.
Prepared Route States has the loading layouts. Site Shell → Review Tools → Route Review opens
an application path and visitor selected in Controls with local fixtures.
[Route Review](https://storybook.rezics.com/?path=/story/route-review--application-route).

The historical [failed retry](https://storybook.rezics.com/?path=/story/pages-shell-route-recovery--failed-retry),
[closed](https://storybook.rezics.com/?path=/story/pages-shell-route-recovery--closed), and
[missing](https://storybook.rezics.com/?path=/story/pages-shell-route-recovery--missing) links remain available.
The [old CSP canvas](https://storybook.rezics.com/?path=/story/patterns-app-shell-csp-rendering--navigation)
remains available. Review current shell navigation in [App Shell](https://storybook.rezics.com/?path=/story/patterns-app-shell--signed-out).

If the browser cannot fetch a lazy module during navigation, **Try again** reloads the current document
once per click. The browser keeps the address and the previous reading entry for Back. Other failures
use the ordinary route retry with its existing session, deadline and refusal checks.

## Global sidebar

The desktop rail and phone drawer share Home, Products, Browse by type, Discussions, signed-in Feeds and Library,
More and the reader’s sections. More includes Lists, admitted Templates, Worlds,
[Benchmarks](../benchmarks/README.md) and the encyclopedia. Primary contributions default to More so
visitors can reach them without an account. Search stays in the header. Create and Inbox use the header
or the phone tabs.
A current workspace can replace global links and sections together.

[Feeds owns the source groups and sidebar customization](../../../../docs/capabilities/community/feeds.md#sidebar-source-groups).
The shell renders the same ordered sections in the desktop rail and phone drawer. Use
[the placement model](../feeds/sidebar.ts) to project each pin once. An unqualified
Realm, Subject or Collection preset can use the existing Follow preview and
[complete list](../library/following-kind-navigation/README.md). A mixed or restricted selection
uses its own Sources view. Source groups with activity link the heading to the timeline.
Their disclosure button reveals the shortcuts and the link to all sources. Collapse hides both.
The Zone heading only toggles its list. Named Home feeds, saved searches and Book selections
open directly. Private groups only appear for the current admitted reader.

The [section model](sidebar-model.ts) supports Collections and Subjects as additional subscription lists.
When the signed-in sidebar first needs both settings and previews, it requests settings once.
Only a confirmed default layout starts the Zone and Realm previews in that same private response.
The Follow query consumes them once and still owns cancellation and refresh after a Follow change.
Saved layouts select their own windows. Settings-only reads and retries request no previews.
Each enabled kind gets one private FULL window of up to 12 rows. A partial failure leaves the
other sections usable. Confirmed Follow changes refresh the acting reader’s shell. A sparse window or
no available shortcut says nothing about the complete list. Selected rows beyond these windows use
current FULL point reads for at most 24 distinct selected subscriptions, four at a time. Unavailable
targets lose their label and destination. A stored key conveys no access.

Choose **Customize sidebar** to show sections, drag them on desktop or use the move buttons.
Open a section’s options to set an initial
fold state, select a list length, or show only explicit selections. Use the star beside a shortcut
in the rail or phone menu to save it immediately. In a subscription list, stars precede manually
selected shortcuts, then the native order applies. Check **Starred** to show stars together.
Its options let you reorder or remove stars even while the section is hidden. The optional Recent
section keeps at most twelve shortcut references in memory for this viewer and locale. Recently
updated, My Zones and Your Realms each read one independent Following feed, owner or membership
window when enabled. Ownership and membership never imply that a link is currently followed.

A named section mixes follow references with personal shortcuts. Enter a name and a local path to
keep a page independently of any subscription. Query strings and fragments are excluded. Removing,
hiding, starring or rearranging links never changes subscriptions. Account preferences store the
layout, explicit links and feed definitions together. A sidebar reset takes effect on Save and preserves
feeds and their pins. If the layout or feeds change elsewhere, cancel and reopen the latest version.
Collapsing section options preserves unfinished shortcut fields until the dialog closes or the section is removed.
The desktop panel and phone menu share the current disclosure state.

The [guest selection](guest-zone-navigation.ts) uses the [Web site entries](../../../../docs/capabilities/zones/README.md#public-directory).
Show a configured Zone only with a current anonymous public Home and a readable localized name.
Use its own name, avatar and UUID address. Signing in retires this list even when the reader has no follows.

[Browse by type](../discovery/browse.tsx) opens a [catalogue Zone](../../../../docs/capabilities/zones/README.md#public-directory)
when configured. Set `DISCOVER_OCCUPATIONS` to a query string mapping any of `writers`, `video`,
`artists` and `developers` to public occupation Concept UUIDs. Each link applies the Person occupation
predicate (`wdt:P106`) or starts a localized keyword search when no binding exists.

Closing a group hides its links from focus. Collapsing the desktop
sidebar hides the whole navigation panel and releases its width apart from a 32px reopening gutter.
A 1px divider runs from the visible header to the viewport bottom in both states. The 32px round toggle sits
20px below the header on the divider. Its opaque surface hides the line even on hover, when the outline gains contrast. On phones, global and workspace navigation slide in from the left at full viewport height.
If focus was
inside the panel it returns to the toggle at the left edge.

Follow navigation reads are private and bound to the current account, locale and operation admission. Unread counts use the inbox's existing current-viewer query and blue badges. AppShell binds Inbox's shell port so the badge observes that same session query, and Settings' shell port so display, heading, subject addresses and exposure use the installed shell and kernel implementations.

Decision: followed-community navigation consumes `session/reader` directly, preserving the current viewer, locale,
operation and response guards. The root shell surrounds the Library route boundary; its default rail must render
without that boundary. The existing mounted `app-shell.test.tsx` case exercises the default rail rather than replacing
it with prepared communities, retaining its landmark and destination assertions. The test is registered at file
scope. Focused shell assertions cover compact placement, directory links, admitted destinations and empty groups.

The language picker displays each language's own name and marks the current selection. A change requests a
new document through the router and keeps the public page, query and fragment in browser history. The destination
rereads native data with translated controls. Supplied names and source text keep their original language.
One note explains a necessary fallback to the language home.

On the current work overview, carry a [shared Collection entry](../../../../docs/capabilities/library/collections.md#share-a-public-occurrence)
into the selected language only when the route accepted that exact return. Keep the Collection and occurrence IDs
and the display layout. The destination validates the return again. Opening it requires a fresh public read.
A different language cannot revive a rejected occurrence. Other return addresses keep their original spelling.

TanStack passes the current location twice to a document blocker. Guards that exempt same-page changes must
check [the active locale departure](../router-departure.ts) inside the blocker before applying that exemption.
Keep the editor's own draft, session and confirmation rules. After Stay, return focus to the surviving account
or language button and uncover the draft. After a failed switch, retry through those same guards or continue
in the current language without reloading a matching page.

[Locale Navigation](https://storybook.rezics.com/?path=/story/patterns-locale-navigation--same-reader)
exercises a linked reply, an unsent response and a failed language change in Display. The focused locale regression
covers the production rewrite and the injected reader lifetime. Seeded native browser acceptance remains required.

Decision: the root mounts the existing RecentSearchBinding around both AppShell and its route outlet. Header
search and route consumers share one QueryClient-owned host, session observer and retirement boundary. Mounting it
inside the outlet leaves the header without a host and makes ordinary `/en` SSR fail; the focused Web startup and
existing header tests retain this receiving contract.

## Public site information

Privacy contact uses the public Website handoff to Auth. Home and Realm Home place the link at the bottom of
the shared feed information sidebar. The information sidebar follows the feed at narrow widths.

## Navigation contributions

Use the [site navigation](site-navigation.ts) for shared destinations. The shell renders desktop, phone
and script-free views. Both Create menus use `NavigationEntries` with `kind="creation"`. A standalone
composition can override the complete contribution list with `AppShellProps.navigation`.

[`shell/navigation.ts`](navigation.ts) exports `NavigationContribution`,
`NavigationContext`, `NavigationOperation`, `NavigationSession`, `ResolvedNavigationEntry`, `createNavigation`,
`resolveNavigation` and `navigationPathname`. Contributions have a stable owner-namespaced `id`, `kind`, `group`,
finite `order`, plain-text `label`, unprefixed local `href`, optional icon, `match`, `signedIn` and existing
`operation`. Main links use `primary` or `personal`, and creation entries use `create`. Within a group,
order then id determines placement. Label/href functions receive only `{locale, pathname}` with the current locale
prefix removed. Returning a null href omits an unsupported context. Matching is exact by default; `prefix` includes
descendants at a path-segment boundary. Query/fragment links retain their suffix and use the path for current state.
Duplicate ids and destinations within the same kind are rejected. Snapshots copy and freeze metadata; callbacks
must be pure, route-static functions, never close over account data, credentials or request state.

[`siteNavigation`](site-navigation.ts) collects the feature destinations for the root, App Shell stories and
navigation checks. Add each contribution once here.

[`shell/navigation-view.tsx`](navigation-view.tsx) exports `defaultNavigation`,
`NavigationProvider({contributions?, children})`, `NavigationEntries({context, session, kind?, children})` (a render
function receiving `ResolvedNavigationEntry`) and `NavigationLinks({context, session, kind?, label, className?})`.
The default IDs include `shell.home`, `shell.products`, `shell.feeds`, `shell.library` and `shell.orders`.
Library and Orders retain their signed-in operation gates and descendant matching. Public static leaves render SSR anchors without JavaScript.
Signed-in entries wait for hydration and session preparation; operations use existing Exposure and its bounded,
private no-store viewer read. An offered entry grants no read or command permission. There is no user registry,
account-menu fetch, new permission engine or private data in static configuration.

Fixed Subject, Realm and provider-review entries use exact operation markers from the existing Exposure read, like Sales, because their public native routes have no gate group.

The [Subject purchase slot](../features/pages/overview.md#subject-purchase-entry-slot) owns optional purchase regions and their public/private boundaries.

See [the navigation stories](../stories/site-shell/navigation/contributions.stories.tsx) for public links, private pending
states and contextual destinations. The [Library contribution](../library/navigation.ts) shows how to
offer a creation action under its own operation.

## Current workspace navigation

Declare `ShellContextNavigation` inside the route's permission, reader and data providers. By default, the
expanded sidebar and open phone Menu place this region between global links and Following. Set `workspace`
when the task needs dedicated navigation. The admitted region then takes the full rail or drawer. Include
a way back to the source page. Product routes always give the admitted region the full rail or drawer.
Leaving the workspace, losing access or placing the contents in the document restores browse links
outside products. Keep one sidebar and the current form or editor in the main canvas.

The member menu leads with the current account and Switch account. On open, a private, uncached server read
selects only the session account. Show its active public name over the handle, or the handle alone when unnamed.
The menu keeps no email. Drop responses after dismissal or a change of session, including a response with a
different account ID. Switching stays available when this optional label is missing and carries only the existing
return address. Keep Profile, Settings, Accounts and security together below. Studio, Drafts and admitted Knowledge
appear alongside the reader’s personal destinations. Library tools groups admitted Library history, assessments,
imports and recovery. Account tools holds the remaining contributions, including moderation and creator tools.
Settings owns personal preferences. Sign-out follows display preferences.
Only an opened member menu reads its security destination. While that read is pending, the row has no link.
A settled result belongs to that menu and session. A change of reader retires it.

The declaration portals its children from the consumer's React tree; the shell stores only live owner identities
and the admitted host, never navigation elements, callbacks carrying private data or copied reader state. The
deepest mounted router match owns the region. Within one match the latest mounted declaration wins; removing it
restores the remaining owner. Path replacement retires the previous scope before layout effects, while query and
fragment changes keep the current scope. Registration cleanup removes only its exact owner instance, including
effect replay. Unmounting or retiring a reader removes its portal in the same commit without waiting for shell
registration cleanup. Labels and children update directly from consumer props and retain the consumer's contexts.

The collapsed desktop rail has no contextual tree; its existing expand control restores the region. On phones,
opening the existing navigation Menu admits its host, and closing it removes that tree. Changing viewport removes
the old host before admitting the other surface. Keep editable state and dirty-page protection in the route, above
the declaration, so drawer and collapse changes cannot discard an editor draft. Consumers use ordinary anchors or
router Links for selection, with their existing blocked-departure behavior. Menu owns dismissal and opener focus
return, including physical DOM capture for links rendered through a portal.

Use `WorkspaceSectionButton` when a phone needs a local selector, such as a manuscript outline.
The product header already opens ordinary workspace sections. The selector opens the same
navigation Menu as the header. Escape and Done return focus to the actual opener if the visit remains current.
A selection moves focus to its destination. Keep the editor outside the panel and keep the section title in
the main page hierarchy even while the selector is visible.

Decision: button consumers call `useShellContextNavigationSelection(lifetime)` only for an admitted document choice
or an existing dirty-switch review. It signals the physical Menu host through UI's `dismissMenuForNavigation`;
navigation dismissal cancels opener restoration, while Escape/Done retain ordinary return focus. An optional
consumer-owned focus resolver runs after the selection commit, fenced by route scope and reader lifetime, without
an animation frame. A standalone declaration renders the same labelled local region without Router hooks. A
hosted declaration waits for its admitted host even when the rail is collapsed or the phone Menu is closed.
Replacing or retiring the active route/reader owner dismisses its stale Menu; the shell passes the same lifetime as
Menu's `navigationScope` to cancel any queued opener return even after the physical panel has closed.
A selected destination takes focus immediately. The phone sheet retires its focus trap on selection, before
the new page can receive input. Ordinary dismissal still restores the actual opener.

Coverage: Studio's shared `open` path covers BookOrganizer chapters, Book draft inventory, Column/article inventory
and the hosted draft picker. Selecting the current document reaches its canvas; dirty, snapshot-pending or uploading
switches reveal the existing route-owned review without discarding the draft. Keep editing returns to that canvas.
A clean accepted open dismisses while the existing request and destination-focus owner continue. Refused/busy
selections do not dismiss. Workspace edits only invoke this seam; editor, creation and organization form placement
remain with their existing owners. Knowledge placement and return Links use Menu's physical link behavior and retain their
existing route/history and departure guards; a current-document placement focuses the existing main canvas without
requiring a path change. Branch disclosure, paging, More, Retry and organization controls remain in navigation.
Document rows select their canvas; publication inclusion choices belong to the central publication section.
No label or generic button implies selection.

Apply the shared [navigation and working-context rules](../../../../packages/ui/docs/overlays.md#navigation-selection-and-working-context):
current rows, independent branch disclosure and contextual actions remain distinct on desktop and phone. Native
list/disclosure semantics are sufficient for these document destinations. Preserve visible, connected current focus
targets and the consumer's subsequent manual focus; a closed or replaced navigation host cannot reclaim focus.
The central canvas owns editing and confirmation, so sidebar placement or width changes never become document,
selection or publication commands.

The consumer owns its localized label and row copy, exposure checks and private mount gates. There are no added
shell strings, I/O, persistence, navigation contributions or per-row projection. Cost is one live region and
O(rendered navigation). Focused regression source covers replacement/removal, nested owner selection, context
retention, standalone fallback and single desktop/phone placement. Contextual navigation stories cover phone
selection, dirty review and branch/More/Retry retention using the installed consumers. Menu interactions cover
portal button/link selection, ordinary close/return, rapid reopen and cancelled focus after replacement/unmount.
Execution and integrated phone/keyboard Book, Book/Column Studio and Knowledge acceptance remain verifier work.

## Phone navigation clearance

`PhoneNavigationClearance` scopes one `--bottom-nav-height` value around the shell and observes its own phone
navigation and header. It uses a 5rem SSR fallback plus the safe-area inset; the measured navigation box includes that inset,
so fixed selection surfaces use the measured value directly. The shell passes the same clearance to the portaled toast viewport, which keeps its normal gap above navigation. Resize and phone/desktop transitions update the value
only when it changes. Unmount disconnects the observer, removes media listeners and clears the inline value. Desktop
and standalone displays use zero clearance, and standalone hides phone navigation.

A page can register its fixed phone bar through `PhoneBarRef`. While registered, the shell hides navigation
and measures the replacement even in standalone mode. The bar uses `--phone-viewport-height` and
`--phone-bottom-inset` to stay inside the visual viewport as the keyboard opens or pans. Clearance includes
the obscured area. Readers at the end stay there as the bar grows. Unmounting restores normal navigation.

Create uses the primary color. A phone shows one unread indicator, attached to Inbox. Whenever Library
is unavailable, Browse opens the public directory. Visitors and readers awaiting session recovery can open
Discussions in place of Inbox. Without JavaScript the public links stay live and Inbox replaces Create.
Unknown sessions reserve account-control space with reduced-motion-aware skeletons; failed sessions show a visible
unavailable message rather than an indefinite loading placeholder.

Decision: The phone You destination is a real settings link hidden while script runs; noscript CSS reveals it so
the fallback never prints markup as text. Desktop and standalone readers reach Settings through the script-free
header while the server-rendered session is unknown.

## Session and navigation continuity

The header and phone Create menus use the same site navigation entries. The Library contribution
supplies Create collection once. Global discussion always opens the Global composer with a verified Global
list return, even inside a Realm. The local Realm composer stays with that Realm. A write session also offers
[New book](../studio/works.md#hosted-author-inventory) and the private discussion draft form.
Choose Studio to return to existing books and drafts. These links never preload a composer or submit a command.
Guests choose a creation destination before sign-in. The localized form address, including its query,
is the return target. The menu skips member-only actions and private operation checks for guests.
The phone menu shows progress during session preparation and recovery when session preparation fails. A signed-in reader sees only actions admitted for that visit.
Shell sign-in links receive the router's existing
localized public URL, including its admitted query and excluding its fragment; they do not rebuild it from pathname.
Account and unread queries retain their existing owners, private exposure and viewer retirement.

The rail and phone drawer consume the same essential leaves and followed destinations. Creation menus retain contributed creations. Long labels wrap with fixed-size icons;
page content reserves the measured phone bar height, which already includes the safe-area inset. Query and fragment
changes preserve the initiating control's focus. A new path focuses the page main without changing scroll position
when the destination has yet to place focus. An admitted Inbox return owns focus while it rereads the selected window.

The global rail, phone drawer and script-free rail share one list of resolved destinations. Home and admitted
Library in those interactive lists and the phone tabs use the application router for an ordinary same-tab
activation. Each retains its localized anchor for native navigation, including opening in a new tab and
loading without JavaScript. Opening or focusing the phone drawer does not preload destinations. After selection,
the drawer yields focus to the arriving page. Escape retains the drawer opener as its return target. Browser Back
reaches the preceding localized address and query through the same router. The existing page or route lifetime
can restore its own position and selection.

Signed-in Inbox links in the header and phone tabs share the destination and current-page policy. Followed
Zones and Realms, ordinary account-menu destinations, and path-only route contributions in
Account tools and Create use the same shell router link. The shell keeps the localized native href on each
link. Studio draft and Template creation use the router with their exact query. Sign-in, issuer security,
account switching and other contributed query or fragment addresses keep their native addresses. The no-script navigation continues to use native anchors.

Review **Site Shell → Navigation → Global Destinations** in Storybook. The Book Catalogue and Discussions
entries use prepared data in the production route tree. At phone or desktop width, use the global Home link,
then go Back. On Board Reviews, the selected Reviews purpose remains current. The installed shell browser
check exercises the same entries through the rail, drawer and bottom tabs.

### Navigation inventory

| Reader task                                  | Installed callers and mature behavior                                                                                                                                                                                 | Gap and migration priority                                                                                                                                                                      |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Move between site areas                      | `ShellContent` and `TopBar` mount the same shell around all production routes. `NavigationEntries` owns placement and admission. `ShellPathLink` owns activation for ordinary destinations across surfaces.           | App Shell and Global Destinations stories cover session states, current destinations and the routed entrances.                                                                                  |
| Resume search from the header                | `TopBar` embeds `ShellSearch`; the root installs `RecentSearchBinding` around the header and outlet. Search owns the composer, filters, results page and its return state.                                            | Keep the single header slot and shared search binding in place. Search owns migrations inside the composer or results.                                                                          |
| Browse or return within a Zone               | `ZoneShell`, mounted by the Zone routes, supplies `SecondaryNavigation` with admitted links, branch tree, branding, breadcrumb trail and the header search preset. The shell holds the compact slot and search mount. | Breadcrumb visibility defaults to off. Zone owns where an authored hierarchy should be shown and which ancestors are disclosed. Its branch and list-return stories remain the acceptance entry. |
| Switch workspace documents                   | Studio and Knowledge use `ShellContextNavigation`. The Contextual Selection stories cover keyboard selection, draft retention and consumer-owned focus.                                                               | Keep workspace selection and departure in the consumer. The shell continues to move the one admitted region between the desktop rail and phone drawer.                                          |
| Return to a specific item or recover a route | Inbox, Library, Zone, Knowledge and Board retain their own return state, admitted addresses and focus restoration. The root Pending and RouteState stories cover preparation, closed, missing and failure outcomes.   | Keep page-specific return and recovery controls at their current owners. A global Back control cannot reconstruct a page's selected window or retry permission.                                 |

Selected source comparison: experiment `7c041ee376` supplied the phone session/return behavior and path-change focus
behavior. Current Book navigation, Menu dismissal, account controls and unread ownership remain the implementation
authority. Preparing, signed-out and unavailable phone Create stories supplement the installed application tests.

## Responsive header and shared recovery

Outside [products](#product-navigation), the phone drawer button, search and admitted Messages or guest Sign in share one row.
Below 24rem a scoped list uses the labelled Sign in icon to leave space for the query, scope,
clear and submit controls. Keep the same links and tab order while typing. The bottom
tabs own Create, Inbox and You. Longer labels use space from their shorter neighbours. Preserve the
touch area and allow wrapping at large text sizes. You opens account actions, language, appearance, contrast and guest Sign up.
The compact search button names the query or scope. Show the visual shortcut only when the button
has room for a typical query alongside it. Keyboard activation and the associated description work at every width. Session failures keep a separate row with a recovery link.

Desktop and standalone windows retain account actions in the header. Outside products, members have Create, admitted
Messages, Inbox and an account menu. Guests have Create, Sign up, Sign in and an account menu. Standalone phones
place search below that row and retain the home mark even inside a workspace. Tablets use one row.

The single desktop row is at least 64px high including its divider. Search centers its 36px control in
a 40px slot and keeps that centerline when suggestions open. The adjacent actions use the same 36px height
with a 32px portrait inside the account trigger. Labels may wrap and grow the row. The [Zone header](#zone-navigation)
reserves room for both its overflow button and the compact search trigger.

Account, Create and Zone panels use [Menu rows](../../../../packages/ui/README.md#menu) for links, actions and
disclosures. Help and status messages remain separate. Sidebar destinations keep their 40px minimum and 8px
corners. Below 768px or with a coarse pointer, reserve at least 44px in both directions for each target.
Escape returns focus to the opener. Following a link hands focus to its destination.

The shell measures both header and phone navigation. `--shell-header-height` offsets heading and recovery anchors.
The desktop rail sticks to the visible header and scrolls within the remaining viewport height. The phone bar
measurement includes the safe area exactly once. Before hydration the header reserves 3.5rem on phones, 7.5rem on standalone phones and 4rem at 768px and above. Loading uses `PageHeading` like
ready pages. Route recovery stays in the page's content column with shared Empty slots and wrapping actions,
without imposing a card around route content. The destination owns authorization for each read and command.
All control copy uses the eight launch locales.

## Route recovery

Loading announces one heading and shows a bounded skeleton chosen from the route ID. A missing page
emphasizes Search. A failed visit offers its own retry, sign-in or known return when available. Home
and Search stay available once each. An uncertain submission keeps its warning and never offers replay.
Only a current visit and reader can finish a retry. If the reader moves to another control, leave focus
there. Otherwise a failed retry can return focus to the retry button.

For standalone sign-in failures, install the timed retry after the recovery links exist. A bounded
Retry-After releases the hidden link and clears the wait message without sending a request. Longer
delays leave the reader with the other destinations. Keep recovery URLs under the session owner's
pathname-only policy.

## Zone navigation

`ZoneShell` supplies `SecondaryNavigation` with an optional local trail and the disclosed route tree. A Zone can supply
an authored menu with groups and branch landing links. Both header layouts measure the controls and keep the
longest prefix that fits in order. Only the remaining entries go behind a down chevron with the menu’s accessible
name. The chevron disappears when the whole row fits. Inline branches open columns that wrap in narrow panels.
The overflow menu keeps the same groups, landing pages and current links in its desktop dropdown or phone sheet.
If resizing moves a focused control off the row, focus follows it to the chevron. If the chevron disappears,
focus moves to the first newly exposed destination.
The admitted links also provide page suggestions to the shared [header search](../search/README.md). The active
branch identifies the current page. A page-only Zone sends a selected suggestion to its own destination.
A catalogue preset hands its actual conditions and languages to the localized results page. The Zone label
stays with its originating page. Browser Back restores that page and its preset.
Breadcrumb rendering is off by default.

When an owner enables the [Zone sidebar](../../../../docs/capabilities/zones/configuration.md#give-a-catalogue-its-own-sidebar),
[ZoneSidebar](../zones/zone-sidebar.tsx) supplies the same disclosed tree to the workspace rail
and a separate phone drawer. The top return link uses the originating list when known. A branch's
landing link and disclosure are separate targets. The global menu remains available at the top.
[ZoneColumns and ZoneDrawer](zone-panels.tsx) host page contents and filters independently.
The header keeps its links until the workspace mounts. A catalogue's list owns its Next page
control. Reading guides keep their page turns. Leaving the site restores platform navigation.

The platform header appears on entry. The Zone hero groups the artwork or avatar, linked title and local
menu. Its upper end holds the Zone toolbar, where a linked count and admitted actions such as Follow and
More can wrap beneath the name. The toolbar stays mounted in the hero when the menu moves. The active Zone's avatar supplies the browser tab icon.
Native links remain available before hydration. Global exits belong to platform navigation. The only trails in
the Zone reader describe a local hierarchy.

`AppShell` uses the [saved Zone header mode](../../../../docs/capabilities/zones/README.md). In `replace`, scrolling past the
hero replaces the platform layout with one row. The REZICS home link always uses the mark alone and stays
in place. The Zone identity sits beside it. Local destinations get priority after reserving the search button
and session controls. The scoped search field takes the remaining space and becomes an icon only when the
input and scope chip no longer fit. Both presentations keep the same composer, scope and draft. Sign in for
guests, notifications for members and the account menu remain available through the header or phone tabs. Admitted messages move to the account menu. Scrolling back restores the
platform layout and the menu beneath the Zone title. Open and keyboard-focused controls hold the presentation.
In `auto-hide`, the header and hero slide out on downward scroll and return on upward scroll. Both modes
honor reduced motion.
