# Mixed Home consumer

Home is one bounded mixed stream of public discovery, Following and Continue with one renderer. Exact kind, Realm
and rating-question Context select candidates conjunctively on the same primary item; they do not create separate
sections. [Native feed delivery](../../../../../services/kernel/src/content/feed-delivery.md) owns the wire, producer semantics, disclosure,
lifecycle, candidate/frontier bounds and native membership witnesses. The existing Web Home consumer owns its
launch-locale, phone and keyboard states. Search owns retained Source coverage, scoped Search and the Realm journey;
Content owns feed admission, current review witnesses and question-choice admission. Home does not duplicate the
Source, producer, directory or renderer, or derive another membership rule from choice metadata.

## Default-path acceptance

Signed-in Home acceptance follows a real seeded card to its Subject's Entry and vote controls, reads back each
write, and returns through credential renewal, member A → B → A replacement and sign-out. Focused Home composition,
Realm and Auth configuration checks supplement that journey; they do not establish its completion. Preserve kind
and actual Realm delivery independently of question Context delivery.

Before a dependent consumer promises completion, preflight the complete positive DEFAULT call graph:

- The retained native Source, all three default public-filter readers and privacy reduction, current candidate
  coverage, current eligibility and lifecycle/refusal behavior, including carried Realm and Zone authority. A
  factory, point read, declared dependency or safe unavailable response alone does not establish positive membership.
- The installed native request literal and current feed/review-witness/question-choice admission, retaining native
  candidate and examined-frontier bounds. Browser filtering of a downloaded page cannot supply admission.
- Bounded real choices under current definitions authority: `definitions:read` before question enumeration, current
  metadata and signed choice keysets. A downloaded-first-page directory or selectable placeholder supplies no choice
  or membership capability.
- Cursor binding to the exact selection, revision and current viewer/credential authority, plus real default
  composition and normally generated client wiring through the existing Home consumer. An injected adapter or helper
  alone does not complete that path.

Consumer implementation against settled owner interfaces may proceed independently of producer installation and
positive proof. Source presence, generated receiving, integration, authored regression, native/default proof, visual
review, public delivery and promoted-source acceptance remain separate facts. The mounted generated question
directory and point methods establish those receiving surfaces, not a successful selected feed. Actual native
refusal/unavailable responses remain visible until the owning producer supplies the required positive path.

The [integrated quality review](../../../../../docs/research/terra-period-quality-review.md) supports retaining useful
mixed-feed work, safe refusals and corrected UI, including edition admission, optional naming, qualified credits,
phone controls and typography. It is limited source evidence, not a causal model benchmark. This guide establishes
neither native/browser proof nor the contents of a current deployment; original Goal acceptance and promotion
obligations remain intact. The [core-page audit](../../../../../docs/research/page-needs-api-render-audit.md) likewise
supports the adopted requirements without establishing native, rendered, accessibility or publication success.

## Selection and request lifetime

The consumer sends optional singular `realmId` and `ratingQuestionId` beside kind through the existing public and
prepared private server functions, preserving each through continuation, retry and restart. It sends no Realm or
address lookup receipt. A new selection, observed metadata revision, kind, Realm or stream retires the previous
rows and feed cursor. Selection changes synchronously abort and fence old work; late responses cannot restore a
previous selection or viewer's content. Locale and viewer/session/CSRF replacement remount the route consumer.
Selected metadata and private rows stay outside shared caches, SSR hydration, URLs and persistent storage. The
initial anonymous preload remains unselected.

Preserve usable independent ready sources, current disclosure, private no-store reads and honest preparation or
unavailable states. Missing authority stays fail closed; it never becomes known empty, an all-candidate fallback or
browser qualification. Whole-request denial, unavailability, expired-page recovery, sparse continuation, unknown
progress and genuine empty results retain their truthful distinctions. Restart keeps current filters; an
unavailable selection stays selected until explicitly refreshed or cleared.

## Feed browsing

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

Home and Following use one ordered list. Downward travel near its end reads one more response in native
order. Keep the displayed cards interactive and in place during that read. The same control works by
keyboard and touch. A failed continuation leaves the original rows and offers retry at the reading edge.
An expired or repeated frontier offers Start again with the same filters. An authority refusal retires
the reading. Selection and reader changes cancel outstanding work and reject late responses.

Use the shared `useContinuousList` hook. After each read require fresh movement toward the next
edge. Scrolling up to an evicted batch reads only its known input address. Stop automatic movement on
a sparse or duplicate-only response, partial sources, an open filter panel, active interactions or a
failed read. Leave the controls available for keyboard and touch at both edges. Offer a restart if
the earlier address is unknown or expired.

Keep at most four responses of twenty cards each. Before automatically releasing the opposite
response, check again that all outgoing cards are outside the viewport and have no focus. Hold the
first visible surviving card at the same offset. Automatic continuation leaves focus alone.
Explicit continuation focuses the first new row and Tab reaches its primary link without first
covering its neighbors with a preview.

[The feed window](../pages/home-feed-read.ts) serializes the reads. Keep the first occurrence of each
item ID for display. [Each response](../pages/home-feed-batch.tsx) retains its own original Library,
Follow, reaction and freshness evidence. Refresh the issuing response after an action. Never join viewer
facts across responses. The native examined-candidate bound remains 160 per request.

### New items and return

[Reading continuity](../../feeds/continuity.tsx) is shared by Home tabs, personal activity and
saved topic pages. At most once a minute while visible and ready, read the current selection's
head without a continuation. Compare membership, discard the reply and offer **Show new items**
without shifting the list. On a deep visit without a known head, the first check establishes the
comparison. Dismiss acknowledges those items. A transient failure is silent. Refusal retires the
reading. Refresh and the announcement both request a fresh head and keep **Back to my place**
available across further checks and reloads.

[Tab storage](../../feeds/reading-place.ts) holds the current and prior place for each of up to
eight recently visited selections. Scope by reader, locale, tab and native selection. Persist
only opaque request positions, fingerprints, local order, viewport offset and which neighboring
pages intersected the viewport. Never store content, source names, query text, viewer advice or
credentials. Limit each trail to 160 earlier addresses and 320,000 characters. The entire store
is capped at 1 MiB of UTF-8 JSON. Discard older selections first, then shorten the trails under
quota pressure. If storage is unavailable, the mounted reader still offers a return.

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
The [native feed contract](../../../../../services/kernel/src/content/feed-delivery.md#home-dimensions) owns authorization and cursor validation.

### Cost: selected mixed-feed page

- Each continuation, Retry or Restart sends one request with the exact selection. Detail return reads
  the activated source and up to two neighbors when needed to recover the viewport.
- Hold at most 80 rows. Each request retains the twenty-row and 160-candidate limits, fixed lanes,
  deduplication and consumed frontier. Realm adds no browser population scan.
- Growth check: authored regression asserts exact selectors, page bounds and cursor retirement/retention, preserving
  existing privacy assertions. Native examined-work/growth and positive default-path proof remain separate.

## Card and filter composition

Home's Default keeps the [mixed source order](../../../../../services/kernel/src/content/feed-delivery.md#page-positions-and-cost).
Newest and Oldest compare occurrence times within each response, with undated discoveries last in either direction.
Omit time choices when all mounted items are undated. The native mix can put older items first.

Following starts with Newest first. Keep the supplied order across pages, including ties. Older activity
continues from the examined position even on a sparse page. Group Oldest and Title under This page for a single response and
Per batch for multiple responses. Show that scope for the Home sort and for local Following choices. Selecting Newest first restores native order here. To return to the
first page with the same filters, select Following again.

Offer the selector beside Filters when two or more rows are present. Title uses the current locale. Keep
ties in supplied order and match the outline to the displayed rows. Remember each stream's choice separately
while mounted and restore the activated stream's choice on detail return. Reapply page choices within each
new page without changing membership, requesting other pages or changing the signed frontier.

The [FeedResults owner](README.md) and shared
[ContentItem family](../../../../../packages/ui/src/components/content-item.md) render the ordered list with a
level-two stream heading and level-three item titles. The first displayed Discovery work receives the larger title. Let titles wrap through the distinguishing
words in both the stream and the index. Give covers a narrow column. At 32rem of row width, keep
actions under the text beside the cover. Below that, use the whole row for touch controls. Continue shows disclosed progress below the title. Open the work to read. For a completed-unit
count without a label, Library's profile for that stored mode and unit supplies the localized noun. The count
does not imply a current chapter, completion or a total. A conversation keeps
its own author, excerpt, activity and reply destination where supplied. `homeFeedTitle` and `homeFeedDestination` own those identities. The feed adds no requests, rankings or extra copies of a featured row.

The [2026-12-12 desktop review](../../../../../ref/web/reference-structure.md#outside-references) found that LINUX DO
keeps directory choices distinct from its latest conversations. Home uses that separation for Books, Collections
and Discussions alongside Browse by type. Following uses this space for Manage follows and Feeds, including on an empty page.
On phones those links form two columns above the results. On wide screens they sit beside the stream, above
a short index of the mounted page. The index skips the first row, offers up to five more admitted destinations in
order and disappears when fewer than two remain. Choosing one focuses its primary link and scrolls the row into
view. It changes neither the address nor history. Replacing the page or retiring its reader replaces the index.

[Browse by type](../../discovery/browse.tsx) pairs Works with Explore before People, Creators and Assets.
Read each group across rows in keyboard order. Keep each directory and its All link on the same row.
Use localized links so a direct visit works independently of Home. From a thread, Back restores the current
list's matching discussion and vertical position. Further Back steps focus Discussions in Browse and
the visible shortcut on Home. Keep these openers in memory for the current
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
closing the dialog. Keep a single interactive selection list in the open dialog or below the closed toolbar.
The phone sheet makes the background inert. Closing returns focus to the opener in the toolbar or the sparse result. If
that result disappears, the toolbar opener takes its place. Long choices wrap inside the selector.
A refusal stays with its selector. The public catalogue fallback applies only to unfiltered initial Discovery.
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
