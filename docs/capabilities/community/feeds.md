# Feeds

**Give each reader their own REZICS.** Feeds lets readers choose what they keep seeing,
how to read it and where to find it again. A reader can follow thirty novelists, keep their
new releases together, and put a shorter list of favorites in the sidebar. One new follow
can change several feeds. Moving a group changes only its placement.

## Product model

[Using Feeds](../../products/personal/feeds.md) walks through setting up a personal Home and sidebar.

A **feed** is a reusable selection. A **view** presents the result. A **section** places a
view on a page or in the sidebar. One selection can support several views.

| Decision | Owner | Example |
| --- | --- | --- |
| Who or what do I follow? | [Follows](../../products/community/follows.md) | Follow a novelist once. Manage that relationship in My Library. |
| Which sources or results belong together? | Feeds | Select followed authors, a Collection's members, or the results of a saved search. |
| What do I see? | Feeds | **Sources** lists the novelists. **Activity** shows releases. A live query opens its matching results directly. |
| Where can I get back to it? | Feeds | Pin a group, move a section or put a feed first on Home. |
| What belongs on the destination page? | [Zones](../zones/README.md) | Books is a Zone. Its owner chooses the routes, lists, fixed sections and places where readers can make choices. |
| Who can participate? | [Realms](../../products/community/realms.md) | A Realm admits participants and governs discussions. |

Search defines a query. A Collection groups selected objects. A feed can reuse either one.
Saving the feed preserves the selection and reads current results on each visit. Following,
joining, collecting, rating and changing a feed are independent decisions.

### Sidebar source groups

**Customize sidebar** belongs to Feeds. A group like Realms or Authors is a compact Sources
view. Expand it to visit an individual source. Its last link opens the complete list for that
selection. If the selection offers Activity, the group title opens it. A search or a named
Home feed can stand alone as a link.

| Reader | Zone group | Last link |
| --- | --- | --- |
| Guest | The site's fixed selection, starting with the Zone directory, the Realm directory and Books. All three are Zones. | None |
| Signed in | **Followed Zones**, in the reader's chosen order | **All Zones** opens that reader's complete list in My Library. |

Opening a Zone takes the reader to its pages. To follow a particular list inside it, save the
selection as a feed where offered. The Zone group itself has no combined activity stream.
**All Realms** likewise opens followed Realms. A missing private source stays unavailable.
An empty account never inherits the guest list.

Arrange groups from Feeds, the desktop rail or the phone menu. Stars, order, visibility,
collapsed state and preview length affect presentation. Unpinning leaves the feed, its Home
tab and underlying follows intact. [Shell](../../../apps/web/src/shell/README.md#global-sidebar)
renders the layout. [My Library](../../../apps/web/src/library/following-kind-navigation/README.md)
handles the complete follow directories and the reader's own shelves.

## Author updates

A reader wants to revisit a weekly letter without subscribing to every reply by its writer.
Open [Author updates](../../../apps/web/src/feeds/author-updates.tsx) from Feeds. Preview an exact
handle, check the name and handle together, then subscribe to that account’s original discussion
posts. Reviews and replies stay in Channels. This is a private, in-app reading choice. It creates
no Follow, delivery job, mailing list or notification. The subscription stays with the account
when its handle changes. Another account using the old name cannot inherit it.

Keep one explicit place per author. The marker identifies the opening, including after it leaves
the current page. Show posts created after that place in the author’s native order. A later edit
or reply cannot move the boundary. Never infer unread totals, completion or a new place from
scrolling. Recheck the selected author and opening before showing a saved title. If access is
lost, offer removal without restoring text from earlier visits. Unsubscribing clears only this
account’s place and subscription. [Account preferences](../../../services/kernel/src/access/preferences-contract.md#viewer-preferences)
own the versioned write. [Reader instructions](../../products/personal/feeds.md#read-author-updates)

### Catch up across authors

Open [Catch up](../../../apps/web/src/feeds/issue-inbox.tsx) to compare two subscriptions at
a time in the order they were added. Each writer supplies one next opening and a link
to the saved post when available. Without a place, start at the oldest visible opening.
With a place, walk the writer’s newest-first list to the exact saved ID. The last visible
opening before it is next, including across empty pages and timestamp ties. Never substitute
the newest post when the boundary is missing. A withdrawn list, missing place, interrupted
search, empty archive and a reader at the latest issue need distinct outcomes.

[Review a place change](../../../apps/web/src/feeds/place-change.tsx) in Catch up or the archive.
Show the handle and both openings, with distinct references for matching titles. At review
and confirmation, read the account subscription, writer, newest list page and up to two
exact openings. Require the same marker, access and comparison before the versioned write.
An unavailable old place can be explicitly cleared or replaced with a warning. Never restore
an unavailable post. [Why compare the two letters?](../../research/product-visits/placechange.md)

Offer Undo only after confirmation. Keep up to four previous IDs or empty places per writer
in this mounted view. Drop them when the subscription, current marker or session no longer
matches. A failed acknowledgement calls for a fresh read. Never replay a move from that read.

Back reopens the same group and rechecks the links.
Keep one in-memory return per router, bound to the reader, locale and history entry.
The author picker opens the full archive, including unsubscribe for an unavailable account.
[Compare this reading model with newsletters and unread queues](../../research/product-visits/issueflow.md).

### Reading queue

[Choose authors](../../../apps/web/src/feeds/choose-writers.tsx) combines current subscriptions
with paged Following accounts from Channels. Resolve handles from account IDs.
Allow selections across pages. Confirm the number of new subscriptions and add them
in one versioned preferences write within the existing limit of 16. Preserve every
unselected subscription and saved place. An existing subset needs no write. Apply
the chosen subset in subscription order before the queue merges or searches posts.

**Up next** holds up to eight exact post references in pick order across queue pages,
searches and filters. Recheck the current directory, author list and opening on each
step, including Back. Keep an unavailable step removable without displaying old text.
Opening, stepping and removing leave read marks, stars and places alone. Retain the
sequence and search position in the router return for the same reader, locale,
history entry and ordered subscriptions. Changing author groups or reloading the
page starts fresh. [Why a short list?](../../research/product-visits/lettersdesk.md)

On return, match the exact post key. If it left the results, check it independently
within the author scope and show it separately under **Last opened**. Keep it out
of page selection and cursor calculations. If access fails, offer retry without a
cached title or excerpt.

[Reading queue](../../../apps/web/src/feeds/reading-queue.tsx) combines the current subscriptions
oldest first. Open a discussion and return to the same selection. **Mark read** changes
only that post. In **Unread**, **Select page** offers up to 15 actual openings for review. Start
with unread posts checked except stars and **Up next**. Commit only the final checked keys in one
transaction after confirming the count. Leaving the page discards the selection.
Keep changed rows in place for individual reversal. Reapply the filter on the next
read. **Read** finds marked posts again for **Mark unread**. Opening a post, moving a
saved place and changing a subscription never mark anything. [Why keep both views?](../../research/product-visits/issuequeue.md)

[Read marks](../../../apps/web/src/feeds/issue-marks.ts) use one IndexedDB key per read
opening in the reader’s own range, with a fingerprint of reader, subscribed account
and thread IDs. On explicit
**Mark read** or page confirmation, store a fingerprint of that key and the admitted
opening revision ID. A boolean `true` means read without a comparable version.
Never backfill on a visit. **Mark unread** deletes the key. Compare each observed
mark in the write transaction. Abort the whole selection on a conflict and offer
to reload the page. Only a committed write changes the button. Marks survive
reloads and resubscription in this browser until site data is cleared.
A storage failure offers recovery without reporting an empty queue. No stored text,
time, credential or authority travels with a mark.

**Use a second device.** Reading queue syncs this account’s read marks
by default. Use its control to pause or resume on a device. Open the queue on the second device to pick up changes. A read mark
can also carry the reviewed version into **Changed**. **Mark unread** removes
the mark. Sync leaves stars, saved places, searches and **Up next** alone.
While paused or without access to private application data, keep using the local copy.
Clearing site data removes that copy.
[How the Web queue attributes marks](../../../apps/web/src/feeds/README.md#syncing-author-updates-marks)

**Changed** is the subset of **Read** with a different comparable opening revision.
Apply the same access, oldest-first scan and search limits. Show current visible text
only. An edit need not change that excerpt. **Mark this version read** replaces the
fingerprint or establishes a missing baseline in **Read**. It leaves stars and saved
places alone. A missing or withdrawn opening supplies no comparison or action.
[Why keep corrections separate?](../../research/product-visits/changedissue.md)

The third subscription can contain the oldest post. Recheck the directory on each move and
[merge](../../../apps/web/src/feeds/issue-queue.ts) the next matching openings across up to
16 writers, two writers at a time. One move reads at most three pages of five per writer
(48 requests and 240 opening checks, each with two local key lookups). Compare creation times at millisecond precision,
preserving each native sequence and breaking cross-author ties by subscription order.
Check stars for up to 15 output rows. When a writer still needs another page to find
a match, the last admitted creation time in this move bounds the rest of that list.
Release strictly earlier rows from other writers. Wait on a tie or an unknown bound.
A sparse move can advance without showing a result. For one author with 100 readable
openings in full pages, the first visit takes seven moves to see every title. If only the
last is unread, finding it again still costs 20 native reads over seven moves.
The device has no index of unmarked posts or authority to replay them.

Keep current cursors, eight recent cursor fingerprints per writer and the last consumed
ID within a partly used page. Use the [bounded trail](../../../apps/web/src/feeds/feed-trail.ts)
in memory. Reopen contributing pages under current access. Restart on a lost boundary,
repeated or expired cursor or a changed subscription set. Identify unavailable sources
as partial until refresh. Retry a failed read at its position. No global total or
snapshot is implied. Refresh starts over for new posts and changes in another tab.

### Starred posts

Use the star beside an opening in the queue or a subscribed author’s archive.
[Stars](../../../apps/web/src/feeds/issue-stars.ts) are independent of read status and saved
places. Unsubscribing hides that writer’s stars. Resubscribing restores them
subject to current access.
[Why review a page and keep stars separately?](../../research/product-visits/authorqueue.md)

**Keep a reading list across devices.** Select **Starred** in Reading queue or
open a subscribed author’s archive. Starred references sync by default. You
can pause stars separately from read marks. Removing a star leaves the read mark
and saved place alone.

An opening outside the latest five cannot be recovered from a fingerprint alone.
Keep the author and thread IDs and save time, without a title, name or excerpt.
Update membership and the writer’s retrieval index together. Order by save time
on the originating device, newest first, with the issue fingerprint breaking
ties.

For each of up to 16 active subscriptions, read at most six references after the
current time and fingerprint boundary in this order, merge and take five.
A sixth offers another page. Removing an earlier star cannot shift a later
one past that boundary. Refresh to include newer stars.

Refresh the directory of subscriptions on every Starred page. Reopen each
contributing writer’s newest page, two writers at once. For a
reference outside that window read its exact discussion. Each move needs at most
five list reads and five exact reads irrespective of the age of the post.
Recheck the opening, writer and read mark on return. Suppress inaccessible
titles, disclose partial results and keep retry and continuation available.

### Search subscribed posts

[Reading queue](../../../apps/web/src/feeds/reading-queue.tsx) starts a submitted phrase at
the beginning of the selected list. **All** includes both read states. **Starred** keeps
save order. The other lists keep oldest first. Changing filters reruns the applied
phrase. A draft never selects rows. [Why search here?](../../research/product-visits/feedsearch.md)

[Search options](../../../apps/web/src/feeds/issue-find.tsx) can narrow either search to
one subscription by account ID. A writer alone also works without a phrase.
Recheck the full directory for the picker, then
scope the native scan or local star lookup **before** paging. For one author,
a move reads at most three pages of five posts or checks five saved references
against one recent page and at most five exact reads. [Why scope first?](../../research/product-visits/issuefind.md)

**Title words in any order** keeps the query in the browser. Require each
whitespace-separated fragment anywhere in the admitted display title after NFC
normalization and lowercasing. Keep misses for cursor and identity checks.
When a writer repeats a title on the same displayed date, distinguish the rows
and actions on that page with short thread references. Use full IDs for marks.

The default [Web read](../../../apps/web/src/feeds/social.ts) accepts up to 96 UTF-16 units in the
existing private POST. No phrase reaches the author service. Match a literal substring
in the original title or one [visible run of opening text](../../../apps/web/src/feeds/issue-passage.ts)
after the ordinary account, discussion and first post checks. Use NFC, collapsed
whitespace and Unicode case-insensitive comparison within a run. A style change
can fall inside a match. Spoilers, block boundaries, hard breaks and embedded
objects interrupt it. Exclude footnote definitions, replies and attachment metadata.
Keep the same boundary for context and title previews in both search modes.
Retain the thread identity through cursor checks and star resolution even for a
miss. A nonmatching saved post is still accessible.
[Why a missing word changes the result](../../research/product-visits/queuecontext.md)

The first miss in a 160-unit preview can be the next word of the same opening.
Search the admitted documents already fetched for each move. The queue examines
up to 240 openings, Starred up to 25 recent openings plus five exact reads.
Count non-overlapping literal matches in each opening, in document order.
For a fixed phrase limit, work grows with the returned text. Keep one highlight
and no list of offsets. Show up to 48 UTF-16 units before the chosen hit and
64 after it. **Read more context** expands within the same run to 240 before
and 320 after, without a new read. Send just the wider slice. Include complete
edge graphemes in the highlight up to 256 units, otherwise show the literal hit
alone between omission marks. A title hit alone can show up to 160 units from
the first visible run. No global count or index is implied.

[Previous and Next match](../../../apps/web/src/feeds/issue-context.tsx) stay inside
one opening. Each step checks that writer’s directory entry and newest page,
then searches the exact discussion. A failed check removes the affected rows
from the list and bulk selection. Retain at most 16 recent thread IDs with their
opening revision IDs and match positions in the current search. Reapply them
only to admitted results. A different revision starts at the first current hit.
The discussion link opens the thread as usual.
[Why distinguish two mentions?](../../research/product-visits/allpassages.md)

A fresh search scoped to one available writer automatically crosses up to three
empty queue pages to find the first result. At that limit, offer **Continue to
first result** alongside the ordinary page controls. Each page rechecks the directory,
account, native visibility and current local marks. Stop at the first page with
results, even when it has only one. Stop on a missing or renamed writer, partial
page, failed read, cursor drift or exhaustion. When a writer is unavailable,
further star references can still exist. Offer retry without claiming that
the page has no matches. Keep the bounded trail for every completed page.

**Stop** interrupts the current page. **Try again**, Back and numbered navigation
check that page alone. Hide the tab or go offline to pause further reads. A changed
filter starts over with the submitted search. The check belongs to this visit only.

One continuation costs at most three directory reads and nine list reads (45 openings).
**Starred** checks up to 15 saved references in order, using at most three recent
pages and 15 exact reads. The first page of a sparse 300-post search, the automatic
continuation and six further batches can cover all 60 full native pages. A single page
remains available at every gap. [Why stop after three?](../../research/product-visits/sparseissue.md)

Keep the submitted phrase, selection and one prior queue position in the same
in-memory return as the result page. Each position has its own bounded trail.
Back rechecks the selected page. A missing author leaves a gap. A changed
subscription list invalidates the position. **Back to queue** leaves search and
reopens the original position. Queue refresh restarts results while keeping that
return position. Reconnect to recheck a paused read. Never persist the query,
matches or excerpts with the marks.

### Cost of catching up

The [Channels preview](../../../apps/web/src/feeds/README.md) reads five recent rows per list.
Its next page advances sources, so a sixth letter from a single author could disappear from
that journey. The [author reader](../../../apps/web/src/feeds/social.ts) advances the selected
[author cursor](../../../services/kernel/src/content/authors-contract.md#public-author-contribution-context)
instead. One batch resolves up to 16 subscriptions and one preview from Channels or Back.
A handle preview adds one exact lookup.
In the single-author archive, read at most five openings per move and one exact thread when
the saved place is outside the page.
Follow up to 32 fresh cursors through empty pages while visible and online. Expired cursors
require an explicit restart. Keep at most one
return visit per router with the [bounded trail](../../../apps/web/src/feeds/feed-trail.ts).

The sixth opening can itself be the marker. The first five then show no proof of which
comes next if hidden rows separate them from the marker. [Each inbox step](../../../apps/web/src/feeds/next-issue.ts)
reads at most three pages of five per author, with two authors in parallel. One extra exact
read per writer checks either an off-page marker or the candidate carried across a pause.
Keep the next cursor, eight recent cursors, one checkpoint for longer loops and at most one
candidate ID per writer. Automatically cross up to eight more steps while visible and online.
Stop on a result, missing marker, repeat or failure. Offer a stop and resume control. Restart an expired cursor or a lost candidate.
Never persist an excerpt or cursor in preferences.

Finding a marker on page P takes up to P native pages. Beyond the first 27 pages, each
explicit continuation checks up to 24 more.
Advancing starts that writer from the newest page again. This favors frequent visits with
a short gap. A long backlog can require repeated walks. For bulk sequential reading the
oldest-first archive advances one page at a time. Writes replace at most 16 ID pairs within
the existing 48 KiB preference budget. No background work grows with publication frequency.

## Choosing a feed on Home

**For You** combines new discoveries and activity from follows. Signed-in Home uses the
Search population available to the reader. With catalogue access alone, Home can introduce
any visible Subject with a selected About Post. **Following** reads only the follow inbox. Type and Realm
selections narrow the native request. Open a source directly for older activity.

Use **Add feed** to open a saved feed on Home. Choose **Edit Home tabs** there to hide
or reorder feeds. The first tab opens on a fresh visit. On phones the same panel contains
[filter and order choices](../../design/lists.md#reading-controls) when available.
Returning from a work restores the reading you left. Hidden built-ins remain available in
the editor. **Save as new feed** keeps a separate set of rules on the same base stream.
A named feed has its own tab, independent of any sidebar pin.

### Subject introductions

A Subject can introduce itself in Home through its selected Global About Post. This applies equally to
a work, person, organization, software application or other Subject. An introduction needs a readable
selection. A name, image, author credit and catalogue description are optional. Readers can open the
Subject from the card and inspect the exact Post and its attribution from More.

An ordinary Post about that Subject remains the writer's Post. A follow event, a saved reading session
and a catalogue search each keep their own reason to show a Subject. See [admission and publication](../../../services/kernel/src/content/feed-delivery.md#subject-introductions)
and [reading a mixed card](../../../apps/web/src/features/feed/README.md#reading-a-mixed-home-card).

### Book interests and topic feeds

Open **Books** to discover works, see updates, browse the catalogue, resume a chapter or
open your shelf. The Zone can suggest topics on a first visit. Signed-in readers can choose
up to 16 interests, hide suggestions, restore them, or try another selection. Genres and tags
remain distinct. [Books discovery](../catalogue/book-discovery.md#visiting-the-books-zone) owns the
selection of up to three live shelves.

On the built-in Books page, a reader can try one or two topics for this visit. Each phrase
opens a separate Book search with its own results and controls. Readers can also choose a
saved text search or reuse a positive Home preference. A phrase reserved for another feed
stays out of those suggestions. Trying a topic leaves saved settings alone.

Save a topic or exact catalogue search to return to it. A sidebar link, a Home tab and a
**pin on Books** are three independent choices. Two Books pins leave space for exploration.
An unavailable pin can still be removed from the interest editor. Unpinning preserves the
saved feed. An authored Zone list stays with its original Zone, route, list, tab and filters.
Losing that selection never silently broadens the search.

### Save a Zone list

Open the list inside its Zone and choose **Save list as feed**. This follows the list the
Zone owner maintains, including the original route and active tab. The Zone supplies its
current contents and order. The reader can rename, pin or remove the selection even if the
Zone later withdraws the list. Saving a list and following the entire Zone are independent.

### Give a direction

Open **Settings → Feeds → Recommendation preferences** and choose a feed. The editor opens
with that feed's own preview. Describe your interests or edit a rule directly. From an item, open
**Why this item?** to see the source and matching signals. Choose a phrase to adjust.
For example, a reader might want more architecture and music, at most 20% animation,
and an exception for behind-the-scenes interviews.

| Control | Effect |
| --- | --- |
| More of, Less of | Promote or demote matching items within each result batch. |
| Less until midnight | Apply a temporary demotion until the next local midnight. Saving shares the expiry instant across devices. |
| Only here | Favor matching items on this Home recommendation tab. Hide them on other Home recommendation tabs. |
| Exceptions | Cancel a matching demotion. Give exceptions first choice within the same percentage allowance. Hard limits and exclusions still apply. |
| Include all, Include at least one, Never show | Require every AND term and at least one supplied OR term. An exclusion always wins. |
| Maximum share | Limit up to four phrases independently. Each limit is 5–95% in steps of five. |
| Mix topics and sources | Reduce repetition of titles and source groups. |
| Scoring formula | Set a whole weight from 0 to 100 on each named signal. Inspect the resulting scores before applying. |

**Try for this session** applies a reversible change. **Save** syncs editable rules to the
account. **Learning and sharing** lets readers copy or import the rules as an editable
recipe. Review the phrases before sharing. A recipe excludes private source selections,
account IDs, reserved topics, learning history, temporary breaks, item order, prompts and credentials.

### Keep an interest separate

A phrase in **Only here** belongs to one Home recommendation tab. A copy of that tab
starts without its reservations. Each other recommendation tab skips matches, even when
the owner is hidden from the tab bar. **Following**, source feeds, Search and Zone pages
keep their own selections.

Suppose **Screen** reserves “动画” and you add “配乐” to **Music**. An item titled
“动画配乐” matches both. Screen skips it because of Music, Music skips it because of
Screen, and **For You** skips it because of both. In **Tune feed**, the warning beside
**Save** takes you to the matching phrases and their owners. The preview checks only the
current batch, respects explicit filters and marks overlaps that depend on another tab's
session trial. If the trial hides a saved reservation, **Edit feed** opens that saved
rule. Saving ends the owner's trial. Cancelling leaves it running.

Remove “配乐” from the Music draft to leave the item eligible for Screen under these
reservations. To change Screen instead, choose **Edit feed** beside its phrase. Switching
discards unsaved changes only after confirmation. You can also reach an owner from
**Reserved for other Home feeds**. **Cancel** leaves the rules unchanged. **Save** updates
the tab being edited. Its other filters and percentage limits still apply.

### How ranking works today

1. Signed-in Home can use up to eight positive phrases. It alternates items matching any of
   those phrases with discoveries outside them. Either group can fill the available space
   when the other runs short. Recent updates from follows can appear alongside them.
   Following and source feeds keep their selected sources. A saved Search or Zone query
   keeps its own predicates and order.
2. On a tunable feed, match normalized, case-insensitive phrases against the disclosed title,
   byline, kind and excerpt. Personal activity also includes the source title. Apply the required
   and excluded phrases before scoring.
3. Score the current batch. The [shared calculation](../../../packages/client/src/feed-tuning.ts)
   combines original position, positive matches and learned affinity, then subtracts
   demotion and repetition. An explicit sort preserves the relative order of the items
   that fit. A model can reorder only the exact items reviewed. Keep this page when applying
   a reviewed order. Use changed retrieval phrases on the next fresh read.
4. Apply each percentage to the first items, then to every 20 consecutive visible items
   across pages. At 20%, the first matching item can appear in fifth place. At most four
   can appear in any 20. If too few other items qualify, show fewer results and offer
   the next available page or a change of rules.

Learning starts off. **Only this feed** keeps separate counts. **Across feeds that opt in**
shares counts among those feeds. Opening a primary link contributes terms from the title and
excerpt, plus the source group. Each history has at most 96 counters. New signals affect later
batches. For up to 32 recent batches the browser remembers the counts used to order them.
Returning from a detail page rechecks access and uses those counts only for the same
selection and sequence. Clear them in the panel. Reloading or changing reader ends the
session. Learned signals stay in the browser.

Use [AI suggestions](../../../apps/web/src/feeds/model-assist.md) for requests that depend on
meaning. A browser model, a model in another app or an explicitly approved
[hosted request](../knowledge/ai.md) can review up to 20 chosen summaries. Inspect the result
before applying. REZICS runs no model automatically.

### Configure with an agent

The [Feeds skill](../../../apps/web/public/agents/skills/rezics-feeds/SKILL.md) describes the same
controls for CLI and MCP. Read the current configuration and its version, preview a change,
then save against that version. A stale version requires a fresh review. The owner write
is confirmed by reading back the stored result. A ranking preview can operate on supplied
rows without account access. [Agent examples](../../../examples/agents/README.md#curate-a-feed-with-your-own-model)
show the inputs and the access each operation needs.

## Personal feeds

Choose a preset in **Feeds**. Inspect **Sources**, read **Activity**, or duplicate and
edit the selection. Each selected source must supply at least one selected activity.
Deleting a feed preserves follows and Collection membership.

| Preset | Activity |
| --- | --- |
| Channels | Posts and reviews by followed accounts of either kind. Enable replies separately. |
| Book updates | Dated releases of books, editions and series members, plus the latest readable chapter found for each linked publication. |
| Authors | Dated books credited to an author and public Hosted publications from an associated account. |
| Game updates | Dated games, versions, replacements and add-ons. |
| Game developers and publishers | Game releases and updates carrying a direct developer or publisher credit. |
| Realms | Discussions published in followed Realms. |
| Collections | The current change time of a followed curated Collection. Dynamic membership supplies no such timestamp. |
| Subjects | Discussions associated with a followed Subject, including selected Realm discussions. |

### Select particular authors

Duplicate Book updates. Under **Sources**, leave Books on **Following** and add Authors.
Choose **Collection** for Authors, then pick a curated or dynamic Collection. Check the source
summary before saving. All followed books remain in scope. Only the authors
in that Collection supply author releases, including authors the reader does not follow. The next read
uses current members and skips duplicate occurrences. The same rule works for a Collection of game
publishers, works or channels. Each feed can use one Collection for any subset of its Subject sources.
A missing or inaccessible Collection never widens that selection to everyone the reader follows.

### Reading and saving

**Save as feed** stores a live Search query with its current conditions, languages and sort.
A new read starts from current results. An unsupported query or withdrawn source stays
unavailable until the reader changes the selection or the source becomes available again.
[Account preferences](../../../services/kernel/src/access/preferences-contract.md#viewer-preferences) hold up to
32 saved definitions across edited presets, custom source feeds, named Home mixes, Zone lists,
topic feeds and saved searches. The account also holds placement and rules. A private link uses
a preset name or feed ID. It grants no access to someone else's configuration.

New arrivals show a notice. Keep the current list and scroll position until the reader
asks to refresh. **Back to my place** returns to earlier readings one at a time, most recent
first. Dismissing one place leaves the others available. These returns survive a reload in
the same tab when local storage and the native addresses remain available.
Continuous scrolling keeps a bounded window. Scrolling back rereads older pages. Pagination
and keyboard controls offer the same return path. A revoked item cannot reappear from a
cached copy. Expired positions offer a fresh start.

[Web reading](../../../apps/web/src/features/feed/home.md#new-items-and-return) owns local
storage and movement. [Source activity](../../../apps/web/src/feeds/README.md) owns the source
and chapter readers. [Native feed delivery](../../../services/kernel/src/content/feed-delivery.md)
owns the Home and Following request, work limits and final disclosure.
