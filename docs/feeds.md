# Feeds

## Choosing a feed on Home

REZICS Feeds gives one reader several ways to use the same account. Someone following an animation
studio can open **Following** for the studio's posts, pin **Book updates** for their reading group and
keep a separate Home tab for topics outside animation. Follow relationships, ratings and Library
entries remain account-wide. A preference about an animation post never changes the rating of the work.

On signed-in Home, **For You** starts from the mixed Home stream. **Following** uses the Following
inbox exclusively. In **Edit Home tabs**, add personal feeds, hide or reorder tabs, put any feed first
to make it the default, or restore the original tabs. A new visit uses the default. A return to a
reading uses its own selection. The two built-ins remain available in the editor when hidden.
A sidebar pin and a Home tab are independent. A source feed opens its existing timeline with its
Sources directory. A named Home feed uses the same authorized stream as its parent, with its own
preferences. Open **Feeds** to find saved feeds outside the tab strip.

### Book interests and topic feeds

Signed-in readers can **Choose book interests** in Books, Feeds or a configured Book Zone.
Books and Feeds offer a Concept picker. Choose the scheme when several are available and add
the Concept as a tag or genre. A Zone offers the terms disclosed for its current list.
The account keeps up to 16 explicit choices, newest first. Changes affect suggestions across
these surfaces. Editing interests leaves saved feeds intact. There is no click history or
learning input to this selection.

**Books for you** tries two interests separately and together, or one when only one applies.
**Other interests** moves to the next pair. [The planner](../apps/web/src/feeds/topics.ts)
takes up to five works from each first page, skips exhausted empty results and groups
substantially overlapping previews under a choice of topics. Select a topic to change
its covers, full list link and save action together. A failed query retains a recovery
state. A sparse page with a continuation remains reachable.

- Books queries the current Search catalogue for `schema:Book` and the exact Concept predicates.
  Each result set keeps its source order. **See all** opens the same condition in Search.
- A [Zone](../apps/web/src/zones/book-interests.tsx) offers suggestions after one admitted
  Book list on the unfiltered first page. Prefer the list with the most recently selected
  matching interest. Page order breaks ties. Only a paged list or a preview with a confirmed
  continuation qualifies. The current classification menu supplies the matching identities
  and names. A reader can also save one or two filters directly from a filtered list without
  changing their account-wide interests.
- [The reader](../apps/web/src/feeds/topic-read.ts) reopens the configured Zone, route, list
  and tab with those filters. It checks the admitted plan and page before displaying works.
  A suggestion also checks the host Zone revision. A saved feed follows the current revision.
  When the saved route is now an alias, the Zone must still admit that spelling. Links use
  the returned primary route. A missing list, failed refinement or loss of access never
  triggers a Global lookup.

**Save as new feed** keeps the live query and a private title. Choose a Home tab and a sidebar
pin independently. Reopening a feed reads current books and paginates in source order.
**Edit feed** can rename, pin or delete it even when the source fails. A deleted feed loses
its tab and pin. Account preferences keep the selected identifiers and short display labels.
The source sees only the requested conditions, never the feed title, the private feed ID or
the rest of the interest list. The topic feed URL carries only its ID. Opening or sharing
the full list uses an ordinary Search or Zone URL containing the chosen filters.

### Give a direction

Open **Tune feed** on Home or a personal timeline. From a Home item's menu, **See less like this**
starts a draft with its content type. Edit the phrase to narrow the request to a topic. For example,
someone who still likes animation might ask for less news about a series while keeping interviews
with its artists.

- Try **More architecture, less anime, keep production, mix it up** with **Use keywords**. The
  [local parser](../apps/web/src/feeds/tuning.ts) recognizes explicit directions and literal phrases.
  Inspect, adjust or clear the result. Phrases match normalized, case-insensitive substrings of the title,
  excerpt, or displayed kind. Personal activity also includes the current source title. Keep removes a
  matching demotion. More promotes a match. If both directions apply, Less wins unless Keep applies.
  Put a phrase in **Less until midnight** for a break that ends at the next local midnight. Saving
  syncs that instant across devices. The phrase stops affecting rank then, even if the expired rule
  remains stored until the next edit. It never changes your permanent choices.
- For a more nuanced request, use [your own AI](../apps/web/src/feeds/model-assist.md). A browser
  model or a model in another app can judge the meaning of individual items and propose rules.
  The review includes up to 20 items from one batch. The exact order is temporary and applies only
  to that selection. Editing phrases discards the proposed order. Later batches use the edited rules.
  A local agent can also [read Home or Following](../examples/agents/README.md#curate-a-feed-with-your-own-model)
  using the existing CLI or MCP host, without giving the model account credentials.
- **Mix topics and sources** reduces repeated titles and source groups. **Try for this session**
  changes only this feed in this browser session. Undo the trial to recover the stored rules. **Save**
  syncs the editable rules and learning choice through private account preferences. On For You,
  Following or a named variant, **Save as new feed** stores a separate tab. The original stays intact.
  Use the pin beside its name in **Feeds** to put it in the sidebar too.
  A new tab copies the base stream and tuning. Current list filters and cursors remain reading controls.
- Under **Learning and sharing**, copy a rule set into another feed, share it with someone else,
  or import a [recipe from your own agent](../apps/web/public/agents/skills/rezics-feeds/SKILL.md#suggest-reusable-rules).
  Check the phrases for private information first. Importing produces an editable preview. No follows,
  private collections, grants, model prompts, temporary breaks, item IDs or learned interests travel with the recipe.

### How ranking works today

The browser works on the existing, admitted responses. It suppresses duplicates first, then orders
items **within each batch**. Earlier and later batches do not trade places. A rule cannot add an
item, remove an item, change disclosure, or refill a sparse page. Less moves a match later. Explicit
date or title sorting takes precedence until Default is selected or tuning is applied again.
If every item is about the same subject, sorting cannot supply another subject. Switch sources or
change the native selection. A topic phrase alone cannot retrieve unseen catalogue items.

Learning starts off. With **Only this feed**, opening an item contributes only to that feed.
**Across feeds that opt in** uses a separate shared history for participating feeds. Only the primary
link contributes. The browser counts a small number of title terms and source groups, retaining at
most 96 counters per history during the current signed-in session. Explicit more and less directions
outweigh learned interest. Clear a history in the same panel. Reloading or changing reader ends the
session. No click stream goes to a recommendation service. No automatic model calls occur.

### Direction for larger libraries and stronger local models

The most useful next step for readers tired of one topic is finding **different candidates**.
A reader starting from an animated film could follow a composer credit to a recording, then a
location reference to railway architecture. Start with a small, bounded set of existing public reads.
Show the actual connection and verify access again before displaying a result. Give the reader a
choice of nearby interests or more distant topics. Never add unfollowed sources to Following.

An opt-in local model could rerank each new batch, infer which part of a work mattered from examples
and build longer-lived, inspectable on-device interests. Require a device budget, a clear way to stop
and erase it, and a useful path on unsupported hardware. Evaluate whether a reader can spend an
evening in one interest and still find something surprising in another the next day. Compare topic
concentration, successful corrections, missed exceptions and cross-feed leakage. Extra clicks alone
are poor evidence of success.

A public directory of curated feeds could let readers subscribe to or remix a versioned recipe.
Share the curator's editorial choices separately from the reader's private activity. A directory
would need publication, withdrawal, provenance and moderation controls. The current text exchange
does not publish a feed or grant access to another person's sources.

## Personal feeds

Open **Feeds** in the sidebar or from Library → Following. Choose a preset to read recent activity,
switch to Sources to inspect the selection, or pin a feed to keep its sources in the sidebar.
Open a pinned title for the timeline and expand the arrow to see up to six shortcuts.
The [shared shell](../apps/web/src/shell/README.md#global-sidebar) keeps Zones and Realms directories accessible.

Follow records who or what a reader follows. A feed selects sources and the activity to read from them.
The same Subject can supply several feeds. For example, a reader can see a publisher's posts in Channels
and see its game releases separately, without following every game in advance. Each activity links to its
own destination. A reader can open a reply at the exact post or resume a chapter at its released occurrence.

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

Choose **New feed** or duplicate an existing feed. Select sources and activities, name it and save.
Each selected source has to supply at least one selected activity. Channels starts pinned. Edited presets
can be restored. Deleting a custom feed leaves its follows, Collections and their members alone.
Changing a feed never subscribes the reader to a new object or grants access to it.

### Select particular authors

Duplicate Book updates, add Authors under Sources, then select only Authors under **Use collection members**.
Choose a curated or dynamic Collection and save. All followed books remain in scope. Only the authors
in that Collection supply author releases, including authors the reader does not follow. The next read
uses current members and skips duplicate occurrences. The same rule works for a Collection of game
publishers, works or channels. Each feed can use one Collection for any subset of its Subject sources.
A missing or inaccessible Collection never widens that selection to everyone the reader follows.

### Reading and saving

The [definition](../apps/web/src/feeds/model.ts) stores selectors and a pin. The private
[account preferences](../services/kernel/src/access/README.md#viewer-preferences) store up to 32
source feeds, edited presets, named Home variants and Book topic feeds together. The compare-and-save operation preserves concurrent sidebar
edits and unrelated account preferences. Personal feed URLs contain only the preset name or a private
feed UUID and an optional `?view=sources`. An address selects a definition from the current viewer's
own settings. Activity uses the shared Continuous scrolling or Pagination preference. Changing it in
another tab preserves the order and the batch containing the visible reading position. Prefer a
focused row while it is on screen. Switching modes keeps the current read and its original timestamp.
Retry a failed continuation in the selected mode. A refused read stays refused until a fresh read
succeeds.

Sources is a directory with its own page controls. Switching tabs replaces the query and preserves
the order and both reading positions. Number pages by successful forward steps from the beginning.
Readers can return to the beginning, revisit recent positions or advance to the next available page.
Keep source cursors, events, page numbers and account identities out of the URL and browser history.

On a normal in-app return, reread the bounded group that supplied the opened link. A viewport across
a group boundary can also recover the adjacent group. Restore the surviving link and its viewport
position only while the reader has not moved focus or scrolled. Keep one visit per router in memory,
scoped to the history entry, definition, locale and reader admission. Keep only positions, order and
opener identity for return. Discard private rows on exit.

The [reader](../apps/web/src/feeds/read.ts) combines bounded current source pages. Channels advances actor
and organization cursors independently. Other feeds use the narrowest common Follow target type and a
separate Collection member cursor when selected. One activity read considers up to eight follows, or four
when resolving works, and the same limit of selected members. Two sources resolve concurrently. An expanded
sidebar or Sources view reads up to twelve candidates per population without loading activity.
A sparse read can advance over two additional empty pages. Refresh rereads the current selection.
On a transport error while moving, keep the displayed selection and offer retry. A withdrawn
population during continuation retires earlier private results. An initial read can still show
an independently admitted population with a partial result notice. Expired cursors offer a fresh start.

Activity starts newest first. Newest, Oldest and Title apply within each page or batch. Later
sources may contribute newer releases. In continuous mode, advance on downward travel near the
end, keep an explicit keyboard action and stop automatic movement for sparse, failed, partial or
repeated results. Keep up to four batches and eight earlier positions per trail. A release found
through multiple sources keeps its first position and distinct paths while those batches are
present. Retiring the original batch cannot move an overlapping copy down the timeline.

The timeline combines recent observations and does not provide a complete event archive.
Authored and discussion reads request five rows per selected list.
Released work evidence uses the current public catalogue, bounded inverse links, exact day precision
and [Hosted chapter selection](../services/kernel/src/content/hosted-catalogue-subject.md). An edit
timestamp cannot stand in for a release date. Distinguish Following from selected Collection membership.
Show author, developer and publisher roles only for a confirmed credit or the author's own Hosted publication.
An empty source page with more candidates offers continuation. A quiet set of sources leads to Sources.
A partial or failed read keeps its own recovery. Current account attribution determines authorship. A mention alone cannot put a post in Channels.

### Reading Book updates

Follow a book to see its direct editions, or a series to see its direct volumes. A single edition
stays on that edition. A book selected through a Collection follows the same rule. The chapter link
names the volume or publication when it differs from the source and shows the body language when
known. It opens the exact publication, occurrence, language and body revision with its digest.
The timestamp is the occurrence's first release. The reader checks access again on open.

With Updates selected, each activity read takes one page of up to two current direct relationships
per book. Check the source itself once and each child on its own page. For each target, ask for up to
two public catalogues and the latest eligible chapter that Content found in each. Use **Load more** or
the next numbered page to continue, including after a page with no eligible chapters. Finish the
remaining catalogues for those targets before moving to the next relationships. Other Follow or
Collection populations can advance independently. Sources and sidebar shortcuts do no chapter reads.

Keep the original source page and relationship position with unfinished catalogue cursors in the
private reading position. Reread both selections before using those cursors. An expired or repeated
cursor, a missing source or a lost association with a pending publication requires a fresh start.
A temporary failure while advancing leaves the last batch in place for retry. Refresh and return
reread current evidence. A publication without a disclosed chapter supplies no substitute text.
The [Book updates story](../apps/web/src/stories/library/following/book-updates.stories.tsx)
follows four volumes, including a later publication of the third volume.

## Home and Following streams

`GET /v1/feedItems` returns one mixed page. `stream` is `home` (default) or `following`,
`limit` is 1–20 (default 20), and `cursor` is an opaque continuation. `Accept-Language`
selects native summary languages. The response is `{feedItems,next,asOf,sources}`.
The exported closed `FeedItemSchema` and `FeedPageSchema` define the client-inferred wire.

## Public discovery variants

The [adopted second scope](research/content-second-scope-plan.md#adopted-decisions) includes public
Collection, review and Realm cards in this same discovery lane. Search owns the mixed key/summary union,
population, ranking, current owner hydration and final eligibility; Commerce owns selected-public-output
Collection eligibility, Content owns review populations, and Community owns Realm populations. Feed composition consumes those native
summaries without point-read enrichment, private membership or Collection query contents as fallback data.
Following Collection activity retains its existing meaning and does not establish discovery eligibility.

The installed `FeedItemSchema` admits public discovery Subject, Account, Collection, review and Realm rows,
plus Following thread, post and Collection rows. Web consumes the generated union through its existing
ContentItem adapter and canonical locale-aware owner destinations. Public previews show nonempty descriptions and available details.
A Collection can identify its curator and preview members. A Realm can show its address and summary.
Preserve absent, empty, withheld and unavailable states in the response. Render a status when it changes
the reader's next action. Membership and grants remain independent of following.

Home public-owner cards keep exact owner navigation usable. Discovery Collection curator, presentation,
cover and preview come from the installed Library card. Following Collection activity carries the admitted
Library cover and presentation fields, plus a public curator observation for that exact occurrence.

The native Discovery Collection summary carries `id`, `title`, nullable `description` and Search's complete closed `card`,
including admitted curator, cover, presentation and preview completeness; Home shares its schema through Search's
public schema-only entry. Web receives it from the installed client. The Realm summary carries its own `id`,
`title`, nullable `address` and optional `summary`. Collection card context retains its native curator and preview states.

Following prepares at most one public Accounts batch for the selected Collection occurrences (at most 20 rows).
The feed keeps the Library owner operand private and reopens the selected activity, follow support and public
Collection after that batch. An owner or cover change blocks the old row and rewinds its Following cursor.
An absent, hidden or unavailable curator observation preserves the admitted Collection and carries the
appropriate deidentified, withheld or unavailable state. Preview enumeration belongs to Discovery.

Authenticated pages with eligible Collection or Realm cards carry `viewerFollows` for at most the 20 returned
targets. Library checks current account and directional create/remove admission and reads only the viewer's edges
in two bounded account-home snapshots. The page carries either the complete batch or unavailable. Public pages
omit it. A failed batch leaves card navigation and the feed frontier usable.

Home binds Library's FollowControl and writers to the displayed page, selector, locale and viewer credential.
A successful write supplies the confirmed edge. A lost reply leaves the edge unavailable and retains the original
key for retry. Conflict review reads the same bounded page again. Removal uses the Library's stored-edge path
and survives a change in target disclosure while the admitted card is still mounted.
Unknown or mismatched summaries make discovery unavailable instead of becoming fallback
Account cards.
`feed-discovery.ts` dispatches exhaustively on Search's summary discriminator and requires the exact owner,
kind and summary identity. A rejected mapping retains the incoming lane position for retry. Search-omitted
removed or unauthorized candidates retain Search's native examined frontier, including empty pages with `next`.

Web continues to receive, for example, `{source:'discovery', key:{owner:'semantic',kind:'schema:Book',route:0,id},
summary:subjectSummary, destination:{kind:'subject',id,title:null}, occurredAt:null,
id:'discovery:semantic:'+id}` or the corresponding `accounts/account` key, Account summary and
`{kind:'account',id,title}` destination. Collection destinations carry their exact ID; Realm destinations
carry the exact ID and an admitted canonical address when assigned. Their installed mappings retain exact kind/selection
cursor binding, `6D+3` discovery work, B=160 and one bounded mixed round.

## Selection and native summaries

Optional singular `kind` is the exact native kind ID, for example
`GET /v1/feedItems?stream=home&limit=20&kind=schema%3ABook`. With no selector, Following and
Continue retain all their eligible kinds.
The native `kind.in` literal grammar permits a nonempty string of at most 256 UTF-8
bytes without control characters; IDs are neither trimmed nor case folded. Empty,
malformed, oversized or repeated `kind` parameters return RFC 9457 validation problems.
No arbitrary JSON filter is accepted. Exact Realm and Context parameters follow the
Home dimension contract below.

Selection applies to the freshly disclosed primary `FeedItem.key.kind` across all
three sources. A thread about a Book remains kind `thread`, a reply remains `post`,
and a Collection containing Books remains `collection`. An attached Subject or follow
reason does not change the primary kind or grant disclosure. Following and Continue
retain all their original current owner, body, parent, container and erasure checks.
Home sends an exact `kind.in` population to the existing native Discovery provider
before it enumerates candidates. Without a kind selector the discovery lane uses Book,
Book Series and Edition. An exact selection of one of these kinds narrows that public
population. Other exact kinds require the existing Search gate. The selector still applies
to all three lanes while the default bibliographic population applies only to Discovery.
Native release/input refusal, including
`unsupported_query` (422), is returned as its actual problem rather than an unavailable
lane or an all-kind fallback. Genuine dependency/preparation failures retain their
existing source states.

With Search closed, the Home picker reads the three exact public catalogue identities from the
released Type directory as one bounded choice page. It uses the same bibliographic classification
as native Home and Book Catalogue Search. Admitted Search still supplies its native paginated
kind choices. A cursor from that directory requires a restart if the gate closes.

Each item has a stable native `id`, `source`, canonical `key`, nullable `occurredAt`,
currently disclosed native `summary`, and typed `destination`. Destinations contain IDs
and titles, never external URLs. A post preserves both `threadId` and `postId` for the
consumer's canonical thread route and post fragment. Continue also carries the original
native Continue subject, state and session. Thread/post summaries use native current
read fields. Their optional `author` carries only the currently disclosed Accounts display name, handle and avatar;
optional `excerpt` contains native document plain text, with whitespace collapsed, capped at 160 Unicode code points
and cut before a grapheme would cross the cap. Empty or withheld bodies omit the excerpt; missing identities omit
the author, with no identifier fallback. No row ratings are added. Collection summaries contain its current ID, title and description.

Each response carries at most 20 rows. [Continuous Home reading](../apps/web/src/features/feed/home.md#feed-browsing)
retains at most four responses in one mounted list. The rating-question directory returns at most 20 choices.
Realm restoration uses one current Realm point read. The wire has no aggregate disclosed-summary byte cap,
and its Following Collection description has no `maxLength`. Public Collection, review and Realm summary
bounds remain producer-owned and Web does not enrich the supplied rows.
Response row counts do not establish native indexed scan work.

Web Back/Forward and owner-destination return keep a versioned descriptor in the current same-origin Home
history entry. It contains only the stream, exact selector IDs and current opaque request frontier; it has no feed
rows, private summaries or credentials, and selection is never added to the URL. The Web reader validates the
descriptor's version, origin, localized Home path, selector grammar and 32,768-character cursor bound before
restoring it. A frontier above that bound is omitted and returns as explicit restart with the same selectors.
Realm and rating-question identities are revalidated through their existing point readers. A changed or expired
native frontier shows explicit restart, which keeps the same selectors and removes the cursor. A replacement
request cancels its predecessor. Session or viewer changes discard the previous private page immediately.
Following is restored only while the current viewer is signed in.
Decision: Home return state is a bounded same-origin history descriptor, never URL filters or retained feed bodies.
Decision: Global Home refuses a directory page containing any Realm-scoped or retired question, never filters or refills it locally, and treats active Realm points as denied and retired points as lost while retaining the selected ID for recovery or clear.
The [Home question lifetime](../apps/web/src/features/pages/home-question-lifetime.md) defines the current metadata, retry and selected identity boundaries.

Anonymous home invokes only the existing public DiscoverySearch producer. Following and
Continue are `not_requested`. Authenticated responses are `private, no-store`; session
preparation belongs to the consumer. Current actor-home lifecycle and credential floor,
`follow:list`, and the personal Library gate admit Following. Home additionally requires
`library_entry:list`, `progress_session:list`, the personal Library gate with the original
Library action, and the reading-progress gate. The bibliographic discovery population is
public with both Search groups closed. Refusal and closed gates remain RFC 9457 problems. Admission is never converted
into an empty or unavailable lane.

The existing `KernelDependencies.discovery` supplies DiscoverySearch unchanged, including
its owner hydration, final disclosure and selected ordering. The feed does not create a
second Search factory. Discovery's default is native name order, not recent activity or
a personalized recommendation. Continue calls the existing owner reader with `limit:6`
and `view:'FULL'`, its native Access, pool, route key, tokens and optional Search service.
A missing canonical owner Source remains preparing/unavailable. No state/session is
manufactured. Every requested source independently reports `ready`, `preparing` or
`unavailable`; only ready empty means known empty. One failed source leaves the others
usable. Raw dependency errors, reason counts and hidden references are not returned.

### Work recommendations

Discovery and Following can present a selected creative work as a post on Home. The work supplies the title,
the credited authors and the cover. The selected Global About Post supplies the body. A reader opens the
official revision in place using the ordinary post disclosure above the picture. Links on names open their
Subjects. The title, image, votes, discussion and Library actions keep the original work destination. Continue
keeps its reading state. These choices leave membership, deduplication, rank and cursor positions unchanged.

The optional `summary.authors` lists up to three disclosed `schema:author` items in credit order. The optional
`summary.about` contains the selected language and an opening paragraph of up to 160 Unicode code points,
with marked spoilers withheld and grapheme boundaries intact. A complete plain paragraph needs no further
request. Longer or rich documents carry the exact Post and revision IDs. A Post with images or concealed
content alone can still open without preview text. Opening one reads that revision with the native article
reader. The public work description supplies an independent localized fallback when the
opening is missing. Web can still show the title without any of these fields.

Composition runs on at most 20 selected rows, shared by work ID. One Subject summary observation requests
a 16:9 cover in the cover role. A second bounded Semantic observation selects author credits and one About
placement per work. The publisher closes both observations before returning their fields. Content uses the
same two exact publication observations as rules, with up to 32 parents for each selected Post. It reads body
bytes in a final authorized revision batch and verifies their digest and work association. A changed or denied
placement cannot supply text. No candidate expansion or per-card browser lookup is needed.

## Page positions and cost

The merge is deterministic round-robin in Continue, Following, discovery order, with
the next turn persisted. Each lane preserves its native order. Following uses descending
`(occurred_at,activity_id)`. Canonical object deduplication prefers Continue, then Following,
then discovery for this page. Duplicate and rejected candidates consume their source
positions. No all-follow, all-kind or partition scan runs in a request; no profile lookup
is performed per row; Following resolves at most F distinct disclosed authors in one Accounts summary batch.

One bounded mixed round fetches Continue's six, discovery width
`max(1,floor((P-6)/2))`, and Following width `max(1,P-6-discoveryWidth)`.
Following alone reads P; anonymous home gives discovery P. The feed reserves the actual
native owners' raw-work upper bounds: discovery `6D+3`, Continue 39 and inbox F. At P=20
the mixed candidate bound is 91, anonymous 123, Following 20; all are below B=160. There is no
additional refill round. `feed.ts` records the producer constants and derives this ceiling.
The author batch adds at most F identities (F≤20, below Accounts’ 100-key batch cap), each with at most
one avatar and one verified-agent Subject, retaining the native initial/final Account and handle checks.
This adds no feed candidates and no per-row reads. The composed candidate-plus-author-key ceiling (including those two optional references per identity) is
112 for mixed Home, 123 anonymous and 80 Following, still within 160. Original owner readers retain their maximum three native
continuation rounds and stricter native operation budgets. Owner point probes and
batched semantic summary/reference reads are bounded by these candidates; merge work
is O(B log B), and native indexed owner probes are O(B log R).

Realm-selected Following adds initial and final current Realm reads
and at most F distinct current board reads, cached only for this request. It adds no
feed candidates or refill. The conservative candidate/author/Realm key reservation is
123 for mixed Home and 104 for Following at P=20, below B=160. The native board and
Realm readers retain their own container, presentation and final disclosure work.

Discovery/inbox pages wider than one fit completely in the response budget. Small pages
may partially consume Continue's native six: the cursor retains the original owner
cursor, the last examined native activity key and the page's key fingerprint. The next
read rehydrates that same native page and resumes after that key. A changed owner page
requires a stale-cursor restart instead of skipping data or caching private progress.
Sparse pages, including empty pages with `next`, are valid. Kind rejections consume
the original raw budget and advance actual examined source positions before merge,
deduplication and output. No refill or additional candidate read runs for a selection.
The server never derives a frontier from visible output count.

The composite cursor binds the exact viewer/credential authority inputs, stream, page
size, languages, exact optional kind, Discovery population, format, fixed boundary, next turn
and source positions.
A cursor from all kinds or one selected kind cannot replay under another selection.
Bounded parts use the existing native encrypted list-cursor envelopes with a common authenticated
digest and part/count bindings. Total cursor size is capped at 32 KiB and expires after
15 minutes. Following's initial keyset boundary is fixed by that page sequence.
Native discovery membership/freshness remains owned by its retained cursor. `asOf` is
the private page boundary or anonymous discovery's native freshness timestamp.

### Published order for anonymous default Home

With `KERNEL_SEARCH_HOME_ORDERED_VIEW=1`, the Search worker can publish one fixed Discovery order for anonymous Home without kind, Realm, or rating-question
selectors. The view covers the ordinary Book, Series and Edition population in native name order. It uses the same
physical generation, Source registration, and PIT retirement as other Discovery observations. The short-lived Search
frontier binds the exact publication and last consumed native sort tuple. A missing publication leaves the ordinary
first-page path available. An expired or retired publication requires restart for its continuations. The view expires
45 seconds after capture, including when an enclosing Feed cursor is still valid. The anonymous `asOf` on this path is
the published capture time.

The reader consumes rejected raw rows and keeps the rank of surviving rows from that view. Current Subject
disclosure and the independent check after Content enrichment still own the returned cards and cursor. Expiry and
erasure fence new engine reads and drain admitted database holders before deleting the native PIT. Search checks the
native coordinating and shard tasks tagged to that view before settling retirement, including after a lost local
connection. Each raw window holds one read-only PostgreSQL checkout for the engine request. Card disclosure and signing
follow after releasing it. Measure the checkout hold time and the worker's publication cost alongside serving WAL.
The windows fetch only identity, source position, security revision and native name-order evidence. One Search allowance
charges those windows, current Source and Access work, and the closing proof. Exceeding it withholds the page and cursor.

### Cost: Home and Subject conversation activity assembly

- **Touches:** compose selected Home/Subject references, both activity snapshots, all page hydration and final
  source/place/Realm/viewer disclosure. Charge existing native batch helpers, Semantic, Accounts, Access, media,
  citation and reaction callees, every participating pool/control/runner phase, full-body reads and serialized bytes.
- **Bound:** derive from selected T <= 20 native thread keys, up to T thread and T policy homes, fixed page budgets
  and the [native activity batch](../services/kernel/src/content/README.md#cost-selected-batch-and-native-confirmation).
  Selection and confirmation each use a separate snapshot with at most six statements on the current database.
  Preserve physical-prefix bounds for initial/final observations. Include duplicate keys,
  known-zero/lower-bound/withheld, sparse, guest/private, dependency-failure and exact retry branches. Output length
  alone cannot bound authority/history work.
- **Growth check:** independently grow unrelated threads and posts, selected contribution history, account
  authority history, source repair backlog, signed-in watch history and other follow records at 256/1024/4096.
  Keep T, H, page limits and admitted bytes fixed.
  Measure the complete consumer operation, including strict indexed plans, actual examined rows/blocks, SQL/control
  work, retained/materialized/serialized UTF-8 bytes and all owner phases. Keep producer repair measurements with
  its original owner. This journey measures how page consumers call it.
  The [native growth fixture](../services/kernel/test/content/conversation-card-growth.test.ts) follows discussions
  about a Character. It measures Home's seven Following slots, a full twenty-item Following page and twenty
  Subject discussions. It holds 1,024 completed policy frontiers on an adjacent route while growing pending
  frontiers on the selected policy route. The setup consumes native source events outside the measured reads.
  The database pass charges each plan and retains the index evidence for activity, support, watch and Subject queries.
  An equivalent second pass counts application JSON operations and bytes without the database diagnostic notices.
  The two passes must return the same keys and payload sizes. The fixture also charges the first visit to
  each page and six visits at a fixed population before scaling. Commands use native database time.
  The setup verifies that the selected resources have no future-dated grants and each fixed visit checks
  the same indexed role-grant work. Across all scales, 4,096 other readers
  watch the same selected discussion. Another reader's 4,096 follow records and a neighboring resource's
  4,096 expired role assignments also stay fixed. The page must retain identical application statements, control counts,
  selected query byte sizes, selected relation rows and complete application payload sizes. Total examined
  rows and blocks may rise by at most 24 and 36 respectively. All protocol bytes, including live timestamps,
  statement preparation and schema refresh, remain subject to native constant-byte and catalogue checks.
  Absolute ceilings on the three-request fixture include 4,096 queries, 65,536 examined rows and blocks
  each, 4 MiB of database requests and 1 MiB of database results. The application pass also caps JSON work
  at 16,384 serializations totaling 16 MiB and 1,024 parses totaling 512 KiB.

## Activity, delivery and current authority

The default Content registration adds committed thread/review/reply creation, discussion opening publication,
Realm subject adoption, and currently public Collection listing/member/update effects to the same shared effects
runtime. Subject and Realm category reasons for a discussion come from the opening's first published revision. A catalogue-valid event must match its exact outbox event,
partition, epoch, position and actual event index. Subject references retain the native
maximum of 128. Realm content carries its native Realm as a follow target. Activities contain
only source/target/object locators and time, never bodies, titles, grants or permission
flags. Semantic publication locators retain Realm and publication IDs so a withdrawal
or replacement cannot revive an old event. Following Collection events remain activity only; the adopted
public Collection discovery variant uses Search's independently eligible public metadata source.

`createFeedActivityStore({pool,clock?,tokens})` exports
`pageTargetActivity(target,{cursor?,limit?},deadline)` returning `{activities,next}`, and
`applyFollowingActivity({accountId,reasonTarget,activity},deadline)`. Limits are 1–128.
The additive `tokens` dependency is the actual composition's native ring, not a new
environment secret. Internal inventory/inbox cursors use native sealing; durable work
positions have no HTTP-session expiry. Their current retention and source identity are
still rechecked. The HTTP composite cursor supplies the viewer/session lifetime.

`createFollowActivitySource({pool,clock?,tokens,workClient,activityStore})` exports
`pageRecipients(target,{cursor?,limit?},deadline)` returning `{recipients:[{accountId}],next}`,
and `checkCurrentFollowSupport(actor,{targets},deadline)` returning
`[{target,status:'following'|'not_following'|'unavailable'}]`. A request containing only Realm
targets accepts up to twenty. All other requests retain the three-target limit.
Subject, Collection, Realm and Realm category are supported. A category subscription belongs to one configured
Realm. Its first-publication activity requires an exact opening reference to a current adoption in that Realm.
Community defines [category membership](../services/kernel/src/community/realm-categories.ts). Characters require
`wd:Q95074`, Concepts require `skos:Concept`, and Works include `schema:CreativeWork` and types whose released
bases include it. A discussion can reach all three subscriptions. Multiple members of one category supply one
reason. Following still presents the discussion once.

For one published opening, Content intersects at most 128 distinct references with current adoption heads by
Realm and Subject key. An empty intersection skips Semantic. Otherwise one active release observation supplies
the type vocabulary. Each participating Subject home reads the referenced states and visible, nonredirected
types in one snapshot. The same pass matches all categories, followed by at most three exact Community identity
reads. This yields at most 131 inventory writes and fanout starts per opening publication event, including
the original 128 Subject reasons. Replies and later edits create no category activity.

At disclosure, Content checks the stored category identity against the opening's place. Reasons for the same
opening share one membership observation within a single hydration or final check. Each observation reopens
Realm authority, intersects the exact keys, reads at most two Semantic batches of up to 100 originals each,
verifies their current disclosure, then rechecks matching heads and the Realm revision. Only a still-adopted,
readable original can support its own category. Final checks also reopen the exact opening revision and renew
follow support. Losing one reason leaves independently valid reasons eligible. The [native publication journey](../services/kernel/test/content/feed-subject-publication.test.ts)
covers mixed categories, cross-Realm exclusions, delivery and withdrawal.

Recipient keysets advance on examined inverse candidates, including stale/ineligible accounts. The indexed positive inverse
and its current terminal/epoch/readiness are candidate support only. Every positive
disclosure independently reads current actor-home follows, explicit negatives, lifecycle
and identity. Redirected support is positive only with a complete bounded native witness;
unknown or oversized support is unavailable. No truncated authority page grants access.
The native identity reader accepts 100 originals; an alias witness exceeding that bound
is unavailable rather than truncated. A recipient cursor whose current terminal/epoch
changed restarts its bounded inverse walk; idempotent inbox writes absorb repeated candidates.

Each fanout step reads at most 128 inverse candidates, releases the source home, and
delivers to one viewer home per transaction. Work is O(targets × recipients) overall,
O(128 log R) per step. Inventory commit and durable fanout enqueue both precede effect
success. Idempotent source-derived IDs make retries safe. When Follow coverage is temporarily unavailable
during cold startup or an inverse change, only the fanout and backfill page steps add that failure to the
normal command retry policy. Both repeat the same page under the existing eight-attempt limit and
exponential backoff. Exhaustion remains a visible failure. A missing target, a moved home or an invalid
cursor cannot be reclassified as pending coverage. [Cold delivery, independent fanout completion and
withdrawal](../services/kernel/test/content/realm-follow-journey.test.ts) exercise the native worker.
Library registers follow-change
backfill beside its existing work. Before reading recent inventory it delivers the
existing native follow-count replacement and confirms candidate coverage, closing the
race between new-follow backfill and concurrent activity fanout. Backfill delivers at
most 2000 references from the same 30-day inventory. It examines at most 2048 references
in sixteen resumable pages of 128; the final page delivers only the remaining allowance.
The inventory key remains the followed native original reason, including after a redirect;
the inverse destination is resolved independently and never substitutes that inventory key.

Following is a candidate inbox. Before returning each item, the feed checks genuine
current follow support, calls the original native current owner read, checks current
references/container chain, and checks follow support again. Thread keys are grouped
by the existing native disclosure executor's backend/container
snapshots rather than individually probing every thread. Reply reads retain their exact
native thread/post anchor. Thread/opening post/reply, board/Realm, publication head,
Collection visibility, and owner body/reference
authorization remain with their original readers. Removed, erased, hidden or revoked
objects are omitted according to that current authority. No projection supplies an allow.
One retained reference supplies one checked reason; multiple reasons deduplicate by
canonical object and no reason count or hidden target is exposed.

### Cost of checking current follows

The native feed adapter groups exact subscription reasons by their original type and ID within **one** observation.
For a page of Realm reasons, Library checks up to twenty distinct IDs in one viewer-home snapshot. Each
query binds the exact viewer route, account ID and a bounded array of target IDs on the follow primary key.
All other groups retain at most three reasons per query. The adapter verifies each returned identity before use.
An unavailable or mismatched batch withholds Following at its input frontier. A negative result removes only the
affected activities. The adapter neither substitutes a redirected ID nor retains an allow across observations.

Each page load checks support before opening candidate sources and again after reading authors.
A reason already withdrawn when the page opens consumes its original position without opening the thread or
Subject. The selected activities get a fresh check after enrichment and current category checks. Loss of
support at this later check removes the affected items and rewinds Following to its exact input position. Reopening selected keys for Home or a Collection
curator repeats the two load observations. The final context check also renews the selected Realm and
Realm-category reasons. Each observation with R distinct reasons from P candidates runs
one initial owner snapshot for a nonempty Realm-only page and at most ceil(R / 3) otherwise, with R ≤ P ≤ 20.
Each snapshot checks the partition and active account
and reads the bounded follow keys. Subject identity, alias and final actor-home checks remain additional Library
work per distinct Subject. The empty-target admission runs once. The complete page still pays for every raw candidate,
supported native disclosure and conversation observation.

[Realm Following checks](../services/kernel/test/content/feed-realm.test.ts) exercise a full twenty-thread page on
one subscription, four distinct subscriptions on continuation, withdrawal during enrichment and failures in each
reaction query. Set `REZICS_DISCUSSION_TIMING=1` on the admitted Kernel command to record HTTP-handler timings
including response consumption. Setup, SQL tracing and correctness assertions stay outside the repeated Following
timing window. Each of six rounds replays the same feed and first discussion concurrently three times per case.
The second actor remains idle, votes on the displayed thread, or votes on one of six other threads on the page.
Votes cycle through set, change and clear with aggregate delivery held back. This closed-loop comparison measures
foreground interaction only. The registered relay has its own convergence and recovery checks.
The native delivery check remains in [Realm follow](../services/kernel/test/content/realm-follow-journey.test.ts).

The [board distribution check](../services/kernel/test/content/feed-board-distribution.test.ts) compares
twenty openings from one board with twenty openings from separate boards. Both requests use the same reader,
author, page width and cursor shape. An earlier page and an older item keep both measured intervals in the
middle of the feed. The repeated reads alternate their order. The pressure run then loads the same followed
interval and checks every reply of one full discussion page during all three vote patterns. Withdrawing one
of the twenty subscriptions during enrichment must leave exactly nineteen items. The next request must replay
those nineteen. Its continuation and the stable original interval must reach the same older item.

## Retention and recovery

Each viewer retains only the newest 2000 references and only the last 30 days, whichever
is stricter. Delivery serializes per viewer and trims the overflow immediately; reads
always apply the age cutoff. The default hourly retention schedule uses the existing
shared schedule provisioner and bounded indexed deletion of 128 inventory and 128 inbox
rows per step, with durable partition/segment continuations. Target inventory is also
age bounded. No request performs cleanup or archive backfill. Destinations lead to the
owner's full history.

The existing Content account-erasure authored phase drains at most 128 of that account's
own private inbox rows before advancing. Terminal lifecycle fencing prevents delayed
deliveries from recreating them. These rows contribute only to Content's existing
outcome; they never acknowledge foreign or Library erasure. Worker steps retry through
the existing runtime and resume after failure. Owner/source movement or unavailable
identity remains unavailable until native recovery; it is never declared empty.

The default-composition regression is `services/kernel/test/content/feed.test.ts`, using
real server/worker, discovery, canonical owner work, native follow changes and disclosure.
Module schema dumps are derived by the controller through the normal supported path.

## Home dimensions

The exact Realm and kind selections apply to Discovery, Continue and the Following inbox. Following threads and replies
use their disclosed native Realm placement. Adopted Subjects use the current publication in that same Realm.
The selected Realm's authority and head are checked before and after enumeration, including empty pages. Kind, Realm
and rating question apply to the same candidate.

Discovery intersects each bounded public catalogue window with the selected Realm's current publication population.
It preserves the catalogue's name order and its existing `6D+3` work ceiling. Continue applies the same Realm membership
and exact kind to the owner's eligible-progress population. Its 39-key ceiling and examined-key cursor remain in force.
Both cursors bind the selected Realm observation and kind.

`openRealmSubjectPopulation` in `content/feed-subject-scope.ts` supplies adopted publication heads for the selected Realm.
The native Subject keyset retains unconsumed lookahead. Every read binds the Realm head, partition and discovery epochs,
and publication generation. Publication-head writes advance that generation in the same transaction. Prefix and terminal
reads recheck the retained observation and current Realm authority. Unrelated Realm changes leave the observation current.
Decision: retain structural membership separately from public catalogue and eligible-progress
coverage. Discovery intersects its retained public catalogue and Continue intersects its eligible
owner progress population with this scope before selecting a page. This input alone does not
establish Subject disclosure, public Search freshness or owner progress readiness.

Home accepts exact `realmId` and `ratingQuestionId` request selections. Realm selection
uses the existing Following order and examined positions, including sparse continuation;
Discovery and Continue intersect their original complete populations before page selection.
An unknown or unreadable selected Realm returns `not_found`. Question selection still
resolves the current native question before enumeration, then qualifies each candidate in
the existing bounded Discovery, Following and Continue windows with an immutable readable
review witness for that exact Subject, review, thread or post. Kind, Realm and question
membership are conjunctive on the same primary candidate. The encrypted cursor binds the
question's current revision, the complete selection and current viewer authority; a revised
or unreadable selection cannot resume the old page. Qualification consumes no votes or
aggregates and never widens a lane's candidate or frontier budget. Failed source lanes
remain omitted. A ready lane with a native frontier enables continuation. Retry may
retry a failed lane. The available default sources are bibliographic discovery, recent Following and Continue.
Public Collection, review and Realm discovery use the native producers above.

Home Realm choice reads retain the resolved Realm identity on point-read failure so a failed
revalidation disables that selection; platform closure remains distinct from access denial.

Selecting an already active stream at its first page leaves the feed and history untouched. While switching
between Home and Following or filtering by type, keep the applied stream, filter labels,
rows, personal facts, sort and outline together. Retained rows and outline are inert when they belong to a
different request. The reader can switch back before a response arrives. Only the latest request can install
its page. A timeout or temporary dependency failure keeps the page and offers a retry of the requested selection.
A changed Realm, question, locale, account or disclosure decision retires the affected content and actions.

Home holds a [bounded reading window](../apps/web/src/features/feed/home.md#feed-browsing) per mounted
reader. TanStack Query runs cancellable reads outside the reusable public page cache and hydration payload.
Concurrent continuations share one completion. An accepted continuation replaces the current descriptor
without adding a Back step. Explicit continuation moves focus to the first new row. Automatic continuation
preserves the viewport and focus. An in-app return reads the opener's current source again.

## Content reaction summaries

Only selected, currently disclosed Content thread/post cards receive `summary.reactionTarget` and `summary.reactions`.
The target uses the installed command spelling: `{targetKind:'thread',targetId:<thread id>}` for a thread and
`{targetKind:'post',targetId:<post id>}` for a post. The feed verifies target, key and destination identities before
projecting; an ambiguous identity makes Following unavailable rather than redirecting a reaction to a parent.
Counts come from `withReactionCounts` and use all seven native `REACTION_KINDS`. Sparse `reactions` is the native
positive-count map; `{}` is a successful empty map. `reactionsAsOf` is an optional page field with the helper's oldest
count-row watermark, not feed `asOf`. A successful read with no count rows returns `reactionsAsOf:null`; it does not
claim a converged source. The count source remains unavailable if the batch fails.

The exported feed types are `FeedReactionTarget = { targetKind: 'thread' | 'post'; targetId: string }`,
`FeedReactionCounts = Partial<Record<ViewerReactionKind, number>>`, and
`FeedContentSummary` adds optional `reactionTarget`, `reactions`, and `viewerReaction: ViewerReactionKind | null`.
`FeedPage.reactionsAsOf` is `ReactionCountFreshness | null` when present. The generated closed schema accepts only the
installed seven reaction kinds, positive sparse counts, a current native target and the native freshness fields.

`@rezics/client` exports `FeedPage` from the mounted `feedItems.get` response, `FeedItem`, and its Content-only
`FeedContentItem` union. Consumers use these exports instead of declaring another feed DTO. The native factory exports
`FeedReadQuery` and `FeedReads`; its `list` method returns the same closed `FeedPage`.
The controller's `derivedFiles` rules generate the declaration closure and OpenAPI from `services/kernel/**`
with `bun run --cwd services/kernel derived`; declaration emission can also share the Kernel compiler database
through `bun run --cwd services/kernel typecheck --emit-client`.

Decision: public feed types alias the mounted response so the Kernel generator remains their transport authority.
FeedItemSchema and FeedPageSchema stamp the Content contract page types, so GET /v1/feedItems stays a closed route.

Home experience acceptance requires its existing card owner to consume the installed response and review populated,
concealed-parent, signed-out, retry and account-switch states. Transport compilation and native HTTP assertions
alone do not close that acceptance gap. Home cards and the shared FeedActionBar own presentation and request retirement.

Decision: review context exposes current permitted work and question meaning with the exact recorded vote units and
vote revision; absent and concealed context stay distinct, while dependency failure rewinds the owning source for retry.
Home renders supplied native review context on following posts as well as review threads, independently of summary
kind, alongside immediate-parent context. Only review rows without native context use the discovery Subject metadata
fallback; native absent or withheld fields never fall back to that metadata.

An authenticated request also gets `summary.viewerReaction`, including explicit `null` after a successful slot read.
When both a vote and a Like exist, this field presents the vote. The Like control reads its own
audience on demand through [Content](../services/kernel/src/content/README.md#likes-and-votes).
Anonymous requests omit this private field. It is read in one batch for the current actor and is never cached across
requests. `GET /v1/feedItems?stream=following&limit=20&kind=thread` can return:

```json
{
  "feedItems": [
    {
      "id": "feed-event-id",
      "source": "following",
      "key": { "owner": "content", "kind": "thread", "route": 12, "id": "00000000-0000-7000-8000-000c00000000" },
      "occurredAt": null,
      "summary": {
        "id": "00000000-0000-7000-8000-000c00000000",
        "kind": "discussion",
        "title": "A disclosed thread",
        "createdAt": "2026-11-03T10:00:00.000Z",
        "reactionTarget": { "targetKind": "thread", "targetId": "00000000-0000-7000-8000-000c00000000" },
        "reactions": { "like": 3 },
        "viewerReaction": null
      },
      "destination": { "kind": "thread", "id": "00000000-0000-7000-8000-000c00000000", "title": "A disclosed thread" }
    }
  ],
  "next": null,
  "asOf": "2026-11-03T10:01:00.000Z",
  "reactionsAsOf": { "epoch": 4, "position": "812" },
  "sources": { "discovery": "not_requested", "following": "ready", "continue": "not_requested" }
}
```

When either native batch fails, the response marks Following unavailable (or retains the native `preparing` state),
omits all Following items, and does not advance its input frontier; repeating the same request retries that page. It
never returns a partial count/slot summary. Existing admission refusals remain their native problem response.
Decision: keep reaction-summary failure lane-local and retryable by withholding the whole Following page, so mixed
source positions cannot skip a content card or expose partial viewer state.

The [native discussion and vote journey](../services/kernel/test/content/discussion-vote-journey.test.ts)
opens the exact edited reply, visits its off-page parent and returns with the same cursor. It records a successful
write acknowledgement separately from the first subsequent reader response that contains the acknowledged revision.
A stalled count or viewer query must let another reader finish. A refused exact post read remains retryable.
With the same failure the reading page retains its text and cursor, marks reactions unavailable and omits private
reaction state.

For two accounts, the journey sets, changes and clears votes on one reply, then on two different posts. It retries
each original key and checks the actor slot, receipt and committed event before allowing aggregate delivery.
Under `REZICS_DISCUSSION_TIMING=1`, personal visibility runs from the vote acknowledgement through the actor's
next read. Public visibility starts at the first vote acknowledgement for each target, includes deliberate relay lag
and retry checks, and ends when the guest observes the correct total. Recovery runs from relay resume through both
workflow results and source checkpoints. These elapsed times include handler dispatch, polling and process messaging.
A second comparison holds 32 accepted changes from the same two actors on one reply or on four replies.
Before release, a delayed retry of the oldest command must leave the most recent slot intact. After release, each
workflow and source checkpoint must finish. Guest reads must show exactly two downvotes on every selected reply,
even after an old event is redelivered. The measured drain includes workflow polling in groups of four.
A separate restart probe clears one actor's choice while paused. A new worker must deliver the queued clear,
retain the other actor's downvote and keep both private slots out of the guest result.
Neither backlog establishes an arrival-rate or throughput limit.

The publication handler adds the board candidate before acknowledging a new discussion. The same journey
keeps the worker running and immediately requests the Realm's newest discussions as another eligible reader.
The interval from acknowledgement through that first response includes a single board read. The check matches
the opening ID, revision and body, retries the original publication key and verifies the guest board independently.
The write acknowledgement never waits for projection or notification delivery.

### Cost: Content reaction summaries

Let `P` be emitted rows (at most 20), `T` the distinct eligible Content target IDs among those rows, `B` the existing raw candidate reservation (160), and `K=7` the installed `REACTION_KINDS` count.
The merge and existing selection keep their original `B` meaning and candidate/author/Realm reservation (123 for mixed
Home and 104 for Following at `P=20`); reaction projection adds no candidate, refill, identity, Realm or authority read.
`T≤P≤20`; the existing helper cap remains 100 and targets are deduplicated before calling it.

`withReactionCounts` runs one `reaction-count-page.sql` statement for a nonempty page. Each requested `(route,target_id)` performs an
ordered `reaction_total` primary-key seek on `(route,target_id,kind)` and reads at most `K` kind rows: at most `T×K`
physical count rows and `O(T×K)` result memory, independent of total reaction history. The SQL uses an unnested finite
target array and does not scan other partitions. A successful empty result has zero rows and null `reactionsAsOf`;
freshness is the minimum stored `(source_epoch,source_position)` among rows actually read and adds no statement.

For an account actor with `T>0`, `withViewerReactions` runs one current account-home statement, with one
`reaction` primary-key seek on `(route,actor_account_id,target_id,is_vote DESC)` per target and at most `T` physical slot rows.
Anonymous actors run no viewer statement and receive no viewer field. The projector uses one count-pool checkout for a nonempty page plus
one viewer checkout when authenticated, no transaction-control
statements, and linear map/serialization work bounded by `T×K`; no SQL, checkout or result memory grows with global
reaction rows. A dependency failure discards the page's Content summaries as described above.

The added call chain is the feed-local projector, `withReactionCounts` → one connection/query for the selected targets, then (for an account) `withViewerReactions` → one connection/query on the current actor home. It performs no
new Access preparation or final authority check; existing Following support, Content disclosure and selected Realm
revalidation still run for the entire output before return. The native reaction command, relay and source watermark
remain their existing authorities.

## Selected Subject reaction composition

`prepareFeedSubjectReactions(dependencies: ContentReadDependencies, actor: Actor, items: readonly FeedItem[],
deadline: number): Promise<FeedSubjectReactionComposition>` prepares at most 20 displayed rows. Its `finish()`
returns `Promise<readonly FeedItem[]>` after rechecking exact native Subject identity and the prepared Access/account
observations. The bounded mixed Home composer installs it after foreign hydration for selected discovery, Following
and Continue rows, repeats source and selected Realm witnesses, and rewinds every represented lane to its exact input
frontier on dependency failure. It does not replace `projectFeedReactions` or its thread/post/review fields.

Only the three feed-local Semantic summary variants admit optional `subjectReactions: FeedSubjectReactions`.
Semantic's `SubjectSummarySchema` and shared public summaries remain unchanged. `target` uses the native
`{targetKind:'subject',targetId}` operand. `counts` is `{state:'available',values,asOf}` or `{state:'unavailable'}`;
`values` admits positive vote and retained reaction counts. A covered zero is an available empty map.
`asOf` uses the native target's oldest count-row watermark and admits null without claiming source convergence.
Missing aggregate coverage carries no values or watermark. A successful authenticated `viewer` is
`{state:'available',kind:<native kind or null>}`; unavailable slots use `{state:'unavailable'}`. Anonymous reads omit
`viewer` entirely. Guests receive `sign_in`. Members need a current viewer slot and the Global Context
`reaction:set` grant to set or clear a vote. A first vote can be cast before aggregate coverage exists.
The score remains unknown until totals arrive. Subject ratings remain independent.

Decision: an exact selected Subject ID that redirects, changes type or loses readability is withheld without refill;
its reaction slot is never rebound to a survivor card.

The composition deduplicates selected IDs before count/slot reads, groups identity checks by represented home and
uses the installed native coverage and viewer readers. It copies selected Subject cards before preparation and
never mutates the source summary. A preparation is single-use and retires if its reader operands change; retries
prepare again at the same source frontier. Counts and slots are loaded inside finish after foreign hydration,
then current identity and Access are rechecked before disclosure. Initial and final identity checks include visibility, latest redirect, current
type and security revision. Native reaction aggregation and merge reconciliation retain their existing owners.
Dependency failure propagates to the page owner rather than returning a guessed count or authenticated null slot.

### Cost: selected Subject reaction preparation and confirmation

A nonempty page holds `S <= 20` distinct selected Subjects in `H <= S` logical partitions. The native batch
prepares one `subject:read` Access handle and captures visible Subject security revisions in one keyed query.
Access preparation releases its connections before the page snapshots. Include its time, grant, account, role, operator and client work under the
[native Access work contract](../services/kernel/src/access/README.md#native-work-admission).

The initial and final repeatable-read snapshots each bind the represented partitions in one read, then seek
all selected Subject identities and latest redirects in one query. Each snapshot evaluates one Subject
permission page. Accounts add partition zero and one Global Context reaction permission check per
snapshot, shared across the selected Subjects. Public eligibility requires a matching preparation revision. Each snapshot includes its own checkout, transaction control and authoritative decision
reads. Adapters that expose point authorization prepare and verify per Subject. Every identity query seeks at
most one Subject and one latest redirect per selected key, independent of merge history.

Between snapshots, one count query seeks every selected `(route,target_id)` pair, examining at most seven native
kind rows and returning the admitted votes and historical kinds. An account adds one viewer-slot query on its own partition.
Final disclosure requires the original identity and revision. Concealed or redirected rows consume their slots.
Copies of selected summaries, identities, watermarks, viewer slots and sparse seven-kind results stay bounded
by the displayed page. A same-input retry repeats the reads and confirmation.

- **Growth check:** the mounted-page acceptance must hold S, H, limits and admitted bytes fixed while
  independently growing unrelated reactions, selected identity/merge history and account/authority history at
  256/1024/4096. Capture actual plans, examined rows/blocks, SQL/control work, all native pool/runner phases and
  materialized/serialized bytes for covered zero, unavailable, stale, denied and same-input retry. The composition's
  focused native scenarios do not establish those growth bounds or mounted delivery.

## Native review question witnesses

Content's [native witness reader](../services/kernel/src/content/README.md#review-backed-question-witnesses)
checks exact primary/review pairs against current question authority, opening citations and disclosure.
Private vote changes preserve published citations. Opening edits and retirement affect the next witness
read. These point reads supply no population coverage. Home applies them only to candidates in its original bounded
Discovery, Following and Continue windows; it does not activate the Search request predicate.

Home's selected-question path selects one exact native rating-question
identity. A Subject qualifies when at least one live currently readable review of that
exact Subject has a currently readable opening revision whose immutable citation names
the selected question. A review thread requires its own current opening citation and a
readable reviewed Subject; a reply/post requires that qualifying review thread and its
own current disclosure. Catalogue Agents follow Subject membership. Native Accounts,
Collections and ordinary discussions have no membership in this version. A Subject's
Realm witness and question-review witness may be different threads; membership does not
claim that the cited review was posted in the selected Realm.

Private votes, aggregates, question applicability/grain, editorial Contexts and Realm
populations are not membership witnesses. The separate future request-only `ratingQuestion.id`
predicate shape remains uninstalled; it is not a stored-reference predicate, permission or rating threshold.
The Home reader resolves `definitions:read` before enumeration and binds the current question revision to its
existing signed cursor. For Subject cards, it reads an evenly divided bounded prefix of review identity
dependencies and admits only an exact readable witness; an exhausted prefix with no match is absent, while
overflow or a refused witness keeps that lane retryable. This does not read votes or increase the existing
candidate/frontier budgets. Full Search population coverage and Context membership remain separate work.

Decision: Home admits a selected-question card only through a current native question and an immutable readable
review witness for its exact primary candidate; cursors bind the current revision, complete selection and viewer authority.

## Home review and immediate-parent receiving

The mounted method is `KernelClient.feedItems.get` (`GET /v1/feedItems`). Its response is
`FeedPageSchema`; `FeedItemSchema` embeds the closed `FeedReviewContextSchema` and, for posts,
`FeedParentContextSchema`. `@rezics/client` exports `FeedPage`, `FeedItem` and `FeedContentItem`
from that mounted response. `createFeedReads(deps: FeedDependencies): FeedReads` exposes
`list(actor: Actor, query: FeedReadQuery, deadline: number, languages: readonly string[]): Promise<FeedPage>`.
Decision: that factory is the transport-facing native adapter. Construction and read orchestration live in the
Content feed application; Library Continue and Semantic public summaries bind once at ordinary composition.
Decision: Kernel composition imports feed enrichment ports, Content context preparation and viewer personal actions
through `content/adapters/index.ts`; the process root still assembles the mixed feed.
Missing producer authority is unavailable. Wire shapes, page 20, candidate 160, one renderer and sparse
frontiers are unchanged. Destination kinds remain distinct; disclosed summary and Continue page schemas stay
composable TypeBox objects. The mounted schemas stamp those Content contract page types.
`prepareFeedContentContext(dependencies: FeedContentContextDependencies, references: readonly FeedContentContextReference[],
context: ReadContext, languages: readonly string[] = [], options: { observeThreads?: FeedThreadObserver } = {})`
returns a single-use `FeedContentContextComposition.finish(): Promise<FeedContentContextFinished>`.
`FeedContentContextDependencies` adds the required trusted service `routeKey` to `ContentReadDependencies`;
both native Home and Subject-thread callers carry it into Semantic and Accounts summary reads.

The composition admits at most 20 selected references, 20 Subject keys, 20 question keys and 60 author keys.
Posts and their immediate parents use distinct `(threadId, postId)` keys; parent previews are capped at
160 characters and 640 UTF-8 bytes. It does not emit an ancestor list. These output limits do not bound
the native post reader's internal ancestry, revision or authority work.

Repeated keys are deduplicated separately in each selected-post, immediate-parent and author batch; a post selected
in both Content batches can be read twice in a pass. Conflicting
initial observations are rejected before reads; a final observer returning a different thread, post or physical
home fails the source as unavailable. Unavailable/erased post payloads supply no public author projection.
An erased immediate parent contributes only its admitted ID and removed state. A taken-down ancestor may
withhold the selected child under the ordinary native reader; context hydration does not bypass ancestry.

Without initial observations, each of the two composition passes can read 20 selected threads, 20 posts and
20 immediate parents. Supplied initial thread/post observations skip their initial Content lookup, but not
the final disclosure or either owner pass. Each `readPost` observes the selected post and at most 32 ancestors,
including the terminal root, under its own initial/final source and Access checks. These limits do not establish
bounded grant-history work or replace measurement of nested rows, statements and bytes.

Decision: Home uses the current native review target and question/vote revisions. Reply cards show only the exact
immediate parent and its disclosed author, language and spoiler fields. Absent, withheld or unavailable context does
not fall back to hidden bodies, citations or identities. Ratings keep their recorded units, and spoiler text requires
an explicit reveal that retires with the page, target or account.

The existing consumers are `apps/web/src/features/feed/home-feed-item.tsx` and
`HomeFeedActions` / `FeedActionBar` in `apps/web/src/features/feed/action-bar.tsx`, mounted by
`apps/web/src/features/pages/home-feed.tsx`. The current native review context is the sole authority for its
reviewed work and citation; absent, concealed or unavailable context never falls back to discovery metadata.

Home puts the native review context in metadata and the immediate parent in the preview. Attribution identifies
the author, account and creation time. [Image credits](development/feature-design.md#image-credits) belong at the destination. Work progress
and a known personal score belong beside the title. The action row pairs commands with their own counts.
Shared `PublicReviewDetails` and
`PublicReplyParent` keep their other callers.
Native absent citation copy describes an uncited post, independently of private rating storage; concealed citations
keep their own status. Available citations retain supplied units, question/vote revisions and the recorded scale,
even when the reviewed Subject is absent or concealed. Reveal a parent spoiler once in the current reading.
Replacement resets disclosure and retires earlier callbacks.

An available parent carries both the current exact post destination and an exact revision destination. Removed and
withheld parents disclose only their respective admitted fields.

Kernel generation owns declarations and OpenAPI. `tools/goal/defaults.json` already lists
`packages/client/src/kernel/**` and `contracts/openapi.json` as promotion outputs of
`bun run --cwd services/kernel derived`, with `services/kernel/**` as inputs. Home receives the generated response
directly; no Web DTO is added.

Home receiving now renders the current review target and citation, including question and question revision,
recorded units and vote revision. It renders only a disclosed immediate parent, its current author and exact post and
revision destinations; concealed and removed parent states reveal no body or identity. Spoiler-marked excerpts require
an explicit reveal tied to the current page origin. Reaction receiving uses the exact native target, totals,
viewer selection and page watermark through the existing shared action bar.

Experience acceptance remains open until the existing Home owner reviews populated review/reply, concealed
and removed parent, guest, denied/unavailable/successful advice, retry, language/spoiler and account-switch states
against native responses.
Native lifecycle and three-scale acceptance, and the Performance review of complete nested source observations
(rows, statements, body/serialization bytes, physical homes, transaction/pool/runner phases and retry),
remain required. In particular, two Content/owner passes plus the selected post/parent readers are not
a constant physical-row cost claim. The current native fixed-size regression remains in place.

OpenAPI publishes these closed native context shapes. Home receiving is wired to the mounted response without a
Web DTO, but Kernel declaration generation still stops on retained Kernel type errors. Prepared Web cards and focused
receiving tests do not establish native lifecycle, growth or full experience acceptance.

## Current Home personal facts

Authenticated Home adds optional `viewerPersonalActions` with the exact native
`ViewerPersonalActionsPage` shape. `FeedViewerPersonalActionsSchema` extends the native
facts schema with the mounted action state and is reachable through `FeedPageSchema` and
`feed_item.list` OpenAPI. The installed client carries it on `FeedPage`. Web maps that one page into the Home
work-library seam by original occurrence and Subject, keeps it only for the feed window that delivered it, and retires
it on replacement, sign-out or reader change. Missing or unavailable native facts stay unavailable; writers remain
with their existing owners.

Thread, post and review rows receive `summary.reactionAdvice`. A current `allowed` list enables exactly the
returned vote kinds (`upvote` and `downvote`),
`[]` denies every write, and `sign_in` or `unavailable` keep their native meaning. Absent advice stays unavailable and
never falls back to counts or viewer slots.

Decision: Home attaches one native page result keyed by original occurrence IDs, and
withholds changed source occurrences without refill, retaining their original retry frontier.
Only disclosed creative-work Subjects and explicit original review targets are candidates;
replies, Collections and generic Subjects supply no inferred work operand. A fresh Semantic
observation confirms exact identity, type and creative-work status. Repeated work references
retain separate row keys, original Subjects and public citations.

Each authenticated Home request calls the installed `viewerPersonalActions` reader once,
including empty pages. Its native 100 raw-row, 16384 input-byte and 65536 response-byte bounds
are independent; rows are not deduplicated before that reader. Three loaded pages prepare,
read and finalize independently. Home then repeats selected source queries with the original
cursor operands, original content contexts and selected Realm/population admission. Changed
or missing occurrences are withheld; changed Semantic observations make private facts unavailable.
Neither successful facts nor mounted advice prove continued source disclosure.

Entry present, absent and scope-unavailable, vote present (including zero), absent and
unavailable, and actions current (including `allowed: []`) or unavailable retain native meaning.
Only the standard question `00000000-0000-7000-8000-000000000001`, revision 1, scale 0..20 step 1
can supply the current counted score. Missing owner identity authority remains unavailable;
citations and historical votes do not supply scores. Entry absence does not deny creation.
The helper preserves original writers and `atomic_guard_unavailable` for conditional adoption.
Authenticated responses remain private/no-store and use the existing actor/client/credential cursor binding.

### Cost: Home personal composition

Every page charges full native facts preparation/read/currentness, mounted action initial/final
preparation and evaluation, Auth and every represented pool, even on empty, denied and failed
branches. Content adds one bounded Semantic summary observation/currentness cohort (at most
20 occurrence references), a second exact selected-lane load at the original native widths,
and a second selected content-context batch plus Realm/population final admission. These
loads include all native candidate, disclosure, account, Realm, Access, checkout and transaction
costs of their owners, not merely successful facts reads. No refill or pooled multi-page batch
is introduced. All work remains bounded by each page's existing lane widths and deadline;
no operation scales with total Library or vote history.
