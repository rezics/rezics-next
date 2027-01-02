# Mixed Home consumer

[Feeds](../../../../../docs/capabilities/community/feeds.md) owns the product. This guide covers the browser reading
window, its controls and the evidence needed for each card. [Native delivery](../../../../../services/kernel/src/content/feed-delivery.md)
owns membership, current disclosure and the work limits for every response.

The anonymous page starts with public discovery. Signed-in **For You** uses Explore.
**Following** reads the follow inbox. The same renderer supports Continue cards from the
native mixed stream. Book discovery and My Library also have direct resume actions.
A selected kind, Realm and rating question apply together to the same primary item.

## Reader and selection

A private Home request posts its input and CSRF binding to the Web server. The server
checks the viewer and sends the native request with the current credential. For You can
send up to eight explicit positive phrases. Keep these out of browser history, route keys
and stored reading positions. A direction fingerprint separates readings. Review each
candidate again under the original owner and current permission on return.

Changing a native selection cancels the preceding request. A late response cannot replace
a newer selection. Locale and viewer, session or CSRF changes remount the consumer.
Keep current rows outside shared caches and SSR hydration. Preserve usable independent
sources when another source is preparing. A missing grant, refusal or expired position
has its own recovery. Restart retains the explicitly chosen filters.

Name the request each retry repeats. A guest can retry Discover while the catalogue stays independent.
After a failed continuation, name the direction and keep the current rows. A retained page has its own retry.
When all requested catalogue sections share a failure, explain it once and keep each named list address
and retry delay. Mixed outcomes keep their individual sections.

[Personal rules](../../../../../docs/capabilities/community/feeds.md#give-a-direction) filter and rank after
deduplication. Apply the same hard limits to manual ordering, model ordering and the
new-items check. [Limit checkpoints](../../feeds/cap-history.ts) retain up to 19 prior
membership masks per address in this tab, keyed by a digest of the reader, selection,
order and caps. Keep at most 192 addresses. No checkpoint contains an item or a phrase.

**Review rules** beside the hidden count opens the current feed's editor, including a running trial.
Preview the first affected batch even if the earlier ones had no hidden entries. Keep this action when
all entries are hidden. Cancel leaves the list and trial intact.

## Feed browsing

Use the shared [reading controls](../../../../../docs/design/lists.md#reading-controls). Keep
[Home tabs](../../feeds/navigation.tsx) on one 44 px row directly under the shell. The strip
scrolls independently and reveals the selected or focused tab. **Add feed** shows available feeds
and **All tabs** with full names, including suffixes for duplicates. Selecting an existing tab
keeps preferences unchanged. Adding a feed opens it after the sidebar save succeeds. **Edit Home
tabs** changes visibility, order and the initial feed without changing pins. Keep its Back target
separate from the story opened inside the feed.

Open [Recommendation preferences](../../feeds/recommendation-preferences.tsx) in Settings → Feeds.
A deliberate choice opens one editor on the matching Home or Activity visit, including a hidden mix.
Returning to Settings restores the selected row. Keep trials within the reader session. Ordinary returns,
reloads and other feeds must never reopen that editor from an earlier choice.

Home and Following share [one browser preference](browsing.ts) with other activity feeds. Choose
**Continuous scrolling** (the default) or **Pagination** under Settings → Display. The account menu
offers the same choice to visitors and members. Keep this preference out of stream filters and sort
options. Browser storage preserves existing opt-outs. If storage is blocked the choice lasts for this
document. Changing presentation keeps the response containing the active or visible card without an
extra read. A short page can limit how far the viewport can scroll.

### Pagination

Use [VisitedPageNavigation](../../search/visited-page-navigation.tsx) near the first result and again
after a long page. Read the chosen position into one page. Keep the last successful page visible on
a transient failure and retry the requested page. Count from the first page only when the position is
known. Offer recent addresses from the same visited trail as continuous reading. A fresh return with
an opaque cursor and no trail offers a restart and any supplied next position. Never infer totals or
walk the whole feed to satisfy a jump.

### Continuous scrolling

Home and Following use one ordered list. Downward travel near its end requests the next cards
in native order. Keep the displayed cards interactive and in place during that read. The same control works by
keyboard and touch. A failed continuation leaves the original rows and offers retry at the reading edge.
An expired or repeated frontier offers Start again with the same filters. An authority refusal retires
the reading. Selection and reader changes cancel outstanding work and reject late responses.

An empty reading with a next address follows up to three further pages at the same rank. **Stop checking**
pauses that work. Do not skip a page that the reader's own display rules hid. With cards already visible,
use `useContinuousList` and require fresh movement for each new group of cards. An append can follow
up to three empty or duplicate-only responses serially before returning the next choice to the reader.
Keep only the final address for Back and retry the exact failed request. Scrolling up to an evicted batch
reads only its known input address. Partial sources, an open filter panel, active interactions and failed
reads prevent automatic movement. Keep keyboard and touch controls at both edges. Offer a restart if the
earlier address is unknown or expired.

Keep at most four responses of twenty cards each. Before automatically releasing the opposite
response, check again that all outgoing cards are outside the viewport and have no focus. Hold the
first visible surviving card at the same offset. Automatic continuation leaves focus alone.
Explicit continuation focuses the first new row and Tab reaches its primary link without first
covering its neighbors with a preview.

[The feed window](home-feed-window.ts) serializes the reads. Keep the first occurrence of each
item ID for display. [Each response](home-feed-batch.tsx) retains its own original Library,
Follow, reaction and freshness evidence. Refresh the issuing response after an action. Never join viewer
facts across responses. The native examined-candidate bound remains 160 per request.

### New items and return

[Reading continuity](../../feeds/continuity.tsx) is shared by Home tabs, personal activity and
saved topic and Search pages. At most once a minute while visible and ready, read the current selection's
head without a continuation. Compare membership, discard the reply and offer **Show new items**
without shifting the list. On a deep visit without a known head, the first check establishes the
comparison. Dismiss acknowledges those items. A transient failure is silent. After an unavailable
response double the delay up to five minutes. Preparing sources keep the one-minute interval.
Refusal retires the reading. [Pull to refresh](pull-to-refresh.tsx), reselecting the
current tab and accepting a new-items notice all request a fresh head. A touch must start at
the document top and cross the threshold before release. Nested scrollers and horizontal gestures
retain their own input. A keyboard command appears on focus when there is no repeatable tab. **Back to my place**
returns to one previous reading at a time, newest first. Show the remaining count when several places are
available. Dismiss skips one place. Dismissing a new-items notice leaves every saved place intact.

For an empty batch with preparing sources, repeat that batch's read after one second, then two,
four and at most eight seconds between reads. Stop after eight attempts, on pause, failure or a new
selection. Never poll an unavailable batch as preparation. Suspend the head check during that work.
When a populated source is preparing or any source is unavailable, continue the usual head check. If the first page is
still empty, a complete response can fill it while the reader is at the top with no control focused.
Keep existing rows in place and offer the notice for additions. A visibility change never starts a
second catalogue read. An unresolved session can recover the public stream without reading or
writing anyone's stored place.

[Tab storage](../../feeds/reading-place.ts) holds the current place and up to eight earlier places for
each of eight recent selections. Repeated refreshes at the top preserve the deeper places. Revisiting
the same row in the same order keeps its latest position. Scope by reader, locale, tab and native selection. Persist
only opaque request positions, fingerprints, local order, viewport offset and which neighboring
pages intersected the viewport. Never store content, source names, query text, viewer advice or
credentials. Limit each trail to 160 earlier addresses and 320,000 characters. The entire store
is capped at 1 MiB of UTF-8 JSON. Under quota pressure discard older selections, shorten the trails,
then drop the oldest returns before the current place. If storage is unavailable, the mounted reader
still offers the same returns.

Reload the same history entry at its saved address. On another visit offer an explicit return.
Revalidate each read under current authority. The first page may supply a replay cursor for its
original boundary. If that cursor expires, retry once at the live head with the same selection.
For a displaced anchor in continuous mode, look at most one page further. If the card is gone,
show the current reading and explain the missing place. Never follow an unbounded cursor chain.

Back/Forward and owner-destination return use the bounded same-origin descriptor defined by the
[feed return contract](../../../../../services/kernel/src/content/feed-delivery.md#selection-and-native-summaries). It retains exact selector IDs and
the opaque request frontier, never selected metadata, private rows or credentials. The router history allocates
each entry's navigation index and key. Saving a reading entry leaves the current route mounted. An untouched
entry already represents default Home, and filters stay out of the URL. The 32,768-character frontier cap, explicit restart on an oversized or expired frontier, and current Realm and
question point revalidation remain unchanged.

A frozen signed-in Home or Following document can miss changes to votes, follows and permissions.
On a persisted page return, retire its private rows and read the visible batch again. Keep the reading
position only if the same reader, selection and card survive. An unchanged public Home selection can
reuse its page.

On Home and Following, links from the card, photos, reply count, Library, author, reviewed Subject,
parent post and recorded revision keep their exact destinations.
Within the same browser visit the Shell remembers the current history key, reader, selection, row ID and
viewport offset in memory. Each accepted continuation replaces the current descriptor without adding a
Back step. Home remembers the order and exact activated request for this one entry. Back reads that request
again. In continuous scrolling, where the viewport crossed a boundary it can also read one adjacent response on either side,
serially, after the same selector validation. The anonymous seed cannot consume a member return. The
same entry can reuse the selected public type label in memory until the directory supplies it again.
Only the surviving card can regain focus and position. Within a Collection, restore the selected member
by occurrence and Subject, or the linked curator by account. If that choice changed or disappeared,
fall back to the same Collection link. The book's own Back to collection link still targets the member
in the Collection. A changed reader, selection, removed activity or deliberate interaction during loading prevents restoration. Modified clicks,
downloads and navigation before hydration remain native links. No activity ID, offset or account is added to the
history entry or URL.

## Question choice receiving

The [question selection lifetime](../pages/home-question-lifetime.md) owns bounded generated directory/point
receiving, independently retained selection, exact-identity refresh, current-versus-historical metadata, all
launch-locale messages, refusal, continuation/retry/restart and request retirement. Its
[evidence boundary](../pages/home-question-lifetime.md#evidence-boundary) retains the authored composition cases and
illustrative PageStory qualifications. A choice directory alone cannot establish native selected-feed membership.

## Exact Realm choice

Home accepts a Realm address or a same-origin `/realms/by-address/{address}` link. The browser validates the path
before sending work. Lookup resolves the address once and reads the matched Realm once. Refresh reads the selected
Realm by ID. Confirmed metadata binds the Realm ID, title, head and current address.

A resolved Realm becomes the feed scope after explicit selection. The same `realmId` travels with kind,
rating question and the opaque frontier. Clear omits the selection. Identity and head changes retire the previous
display, cursor and pending work. A 404 reports a missing Realm. Other failures preserve the current retry path.
The [native feed contract](../../../../../services/kernel/src/content/feed-publication.md#home-dimensions) owns authorization and cursor validation.

### Cost: selected mixed-feed page

- Each continuation, Retry or Restart starts at the exact selection. An empty continuation can
  use up to four requests in total. Detail return reads
  the activated source and up to two neighbors when needed to recover the viewport.
- Hold at most 80 rows. Each request retains the twenty-row and 160-candidate limits, fixed lanes,
  deduplication and consumed frontier. Realm adds no browser population scan.
- Growth check: authored regression asserts exact selectors, page bounds and cursor retirement/retention, preserving
  existing privacy assertions. Native examined-work/growth and positive default-path proof remain separate.

## Card and filter composition

**Best** keeps the [mixed source order](../../../../../services/kernel/src/content/feed-delivery.md#page-positions-and-cost)
and any active recommendation rules. An untuned Following feed starts with **Newest**. Selecting it
restores native order, including ties. A manual date or title choice orders the items within each
response. Preserve the supplied continuation and the reader's anchor between responses. Keep the menu
flat, omit time choices for undated rows and leave undated discoveries last in both directions.

Offer the selector beside Filters when two or more rows are present. Title uses the current locale. Keep
ties in supplied order and match the outline to the displayed rows. Remember each stream's choice separately
while mounted and restore the activated stream's choice on detail return. Reapply page choices within each
new page without changing membership, requesting other pages or changing the signed frontier.

The [FeedResults owner](README.md) and shared
[ContentItem family](../../../../../packages/ui/src/components/content-item.md) render the ordered list with a
level-two stream heading and level-three item titles. Keep the same compact identity on every row.
Place a supplied thumbnail, name and byline together. A conversation can keep its heading available
to assistive technology while leading with the author and text. Use the first line of an unnamed
introduction for navigation, falling back to the localized open action for a photo alone. Only a
catalogue label may supply a Subject slug. Keep actions below the reading area. Continue shows
disclosed progress below the title. A personal book opens through the
[reader destination](../../books/reader/reading.md#chapter-contents-and-publication-selection).
For a recommended Book use the same portrait layout and [topic badges](book-card-tags.tsx) as
[Search](../../search/results.md#distinguish-same-name-results). Use the current summary's
localized topics only. The native page reserves space for authors first. Keep whole badges in
the space left after other facts and omit the rest.
Topic emphasis belongs to an explicit Search filter. Keep reactions and discussion actions in Home.
Keep the public work address for sharing and item actions. For a completed-unit
count without a label, Library's profile for that stored mode and unit supplies the localized noun. The count
does not imply a current chapter, completion or a total. A conversation keeps
its own author, excerpt, activity and reply destination where supplied. `homeFeedTitle` and `homeFeedDestination` own those identities. The feed adds no requests, rankings or extra copies of a featured row.

The [2026-12-12 desktop review](../../../../../ref/web/reference-structure.md#outside-references) found that LINUX DO
keeps directory choices distinct from its latest conversations. Keep Browse by type, Books, public
Collections and Discussions in global navigation. Keep follow management in Library and Feeds. On a
wide screen the stream can have a short index of the mounted page. The index skips the first row, offers up to five more admitted destinations in
order and disappears when fewer than two remain. Choosing one focuses its primary link and scrolls the row into
view. It changes neither the address nor history. Replacing the page or retiring its reader replaces the index.

[Browse by type](../../discovery/browse.tsx) pairs Works with Explore before People, Creators and Assets.
Read each group across rows in keyboard order. Keep each directory and its All link on the same row.
Use localized links so a direct visit works independently of Home. From a thread, Back restores the current
list's matching discussion and vertical position. The next Back step focuses Discussions in Browse before returning to Home. Keep these openers in memory for the current
router and history entry. A fresh visit starts without an opener.

Douban's book page shows how a reader can evaluate a conversation before leaving a work. Home keeps a review's
disclosed Subject beside the excerpt and links a Discovery work to public Collections filtered by its confirmed
Subject ID. The key, summary and work destination must agree and the directory must accept the ID. The Library
action opens the work's own Collections slot. Guests sign in through the shared account dialog with that exact
return target. A known personal score sits with the work, including a score of zero. The bookmark communicates
saved state. Unknown personal details add no status line. Collection and Realm links remain public when follow advice is unavailable. Follow controls use
only the existing reader, target and lifetime grants. The private read captures its request before awaiting
dependencies. Only the session and CSRF header from that request can admit the returned follow batch. A missing
or mismatched header leaves the public owner link usable and the follow state unavailable.

Home and Following share a compact toolbar. Kind, exact-address Realm and question share the existing
[selection surface](README.md#home-selection-context) and one mounted selector tree. Selected labels survive
closing the dialog. The closed trigger carries the applied count. Expose individual removals and
clear-all in the filter panel. Only unresolved selections needing an explanation or recovery appear
outside it. Open the type or question field to request its first directory page.
The [type directory](../pages/home-feed-kinds.ts) replaces one page per request. **First page** returns
from any later page without changing the selection. Repeated types or cursors require a fresh start.
The phone sheet makes the background inert. Closing returns focus to the opener in the toolbar or the sparse result. If
that result disappears, the toolbar opener takes its place. Long choices wrap inside the selector.
A refusal stays with its selector. The public catalogue fallback applies only to unfiltered initial Discovery.
When a confirmed guest exhausts that first page with no recommendations, **Book catalogue** opens
[`/{locale}/books?view=catalogue`](../../books/catalogue/README.md#discovery-and-reading) in one step.
Only opening it requests catalogue data. Back restores focus while the same empty result remains.
The Books shortcut still opens Discover and the header keeps site search.
A partial response keeps usable rows and names each affected source. Automatic continuation leaves focus alone.
After deliberate continuation, focus the first added row if the reader stayed on the control. Tab then reaches
the primary link without opening its resource preview on arrival.

The routed Home stories cover guest return, member progress and follow state, page jumps, long titles, type
selection, scrolling past a repeated card, retry, manual continuation and expired-page recovery. Their illustrative owner records exercise presentation
and interaction only. Native delivery still requires separate acceptance.

Public Collection, review and Realm registration, default discovery and the closed transport/client variants must
be received together from Content, Search and Library. Following Collections remain independently useful. A local
adapter type does not establish a real returned variant or successful discovery page. The
[current native handoffs](README.md#native-handoffs) record installed receiving and missing optional projections;
[Public Collection discovery](../../library/public-collection-discovery.md) owns the dedicated `/collections` route.
Content supplies actual bounded reaction targets, counts, viewer selection, freshness and review/parent context;
Home binds the shared action engine and card family. A Board projection does not establish Home delivery, and a
historical citation remains independent of the author's current vote. Native conversation activity reuses its
existing authority; Home remains the sole mixed-feed assembler.
