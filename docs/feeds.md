# Feeds

Feeds helps each reader decide **what to keep seeing and how to get back to it**. A reader
who follows thirty novelists can put five at the top of the sidebar, read all thirty authors'
new releases together and keep a separate feed for a book club. One change to a follow can
affect several feeds. Moving the book club to the top changes only the layout.

## Product model

A **feed** is a reusable selection. Read it as **Sources** to see the selected people, works,
Realms or Zones. Read **Activity** to see what those sources published. A saved search can
open directly on the matching works. Each feed offers the views its selection supports.

| Choice | Owner | Example |
| --- | --- | --- |
| What do I follow? | [Follows](products/community/follows.md) | Follow a novelist once. Library manages that relationship. |
| Which sources or results belong together? | Feeds | Select followed authors, members of a particular Collection or a live query. |
| What do I read? | Feeds | Read new releases, discussions, or a list of matching works. One selection can have several views. |
| Where can I return? | Feeds | Pin a source group, move a sidebar section, or put a feed first on Home. |
| What is inside this destination? | [Zones](zones.md) | Books is a Zone. Its pages, lists and navigation belong to that Zone. |
| Who can participate? | [Realms](products/community/realms.md) | A Realm admits participants and governs its discussions. |

### Sidebar source groups

**Customize sidebar** belongs to Feeds. A group such as Realms or Authors shows a compact
Sources view. Its heading opens Activity when available. Expand the group to open a source
directly. The last link opens the complete list for **that selection**, even if there is
only one shortcut. A link to a search or a named Home feed can stand alone.

| Reader | Zone group | Where the reader goes |
| --- | --- | --- |
| Visitor | Fixed site selection, starting with the Zone directory, Realm directory and Books | Enter a Zone directly. There is no personal directory link. |
| Signed in | Followed Zones, in the reader's chosen order | Enter a Zone or open **All Zones** in Library to manage the complete private list. |
| Reader of a saved Zone selection | A separately pinned feed | Reopen the selected list within the Zone's current access and scope. |

The Zone group supplies Sources. Each Zone owns its own content. A reader can also save an
individual selection as a feed. Opening the Zone group never merges every followed Zone's pages.
For Realms, the activity view reads discussions and **All Realms** opens the followed Realms.
An empty, hidden or unavailable private source never selects a public alternative.

Arrange the groups from Feeds, the desktop rail or the phone menu. Stars, order, visibility,
collapsed state and preview length affect presentation. Changing a pin preserves the saved feed,
its independent Home tab and the underlying follows. [The shared shell](../apps/web/src/shell/README.md#global-sidebar)
renders the layout. [Library](../apps/web/src/library/following-kind-navigation/README.md) handles
the complete follow directories. [Native feed delivery](../services/kernel/src/content/feed-delivery.md)
owns Home and Following requests, cursors and disclosure.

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

**Books for you** presents up to three available shelves. The built-in Books Zone selects current catalogue facets and can offer the complete or top-rated list. A configured Zone uses its admitted lists.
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

## Personal feeds

Open **Feeds** in the sidebar or from Library → Following. Choose a preset to read recent activity,
switch to Sources to inspect the selection, or pin a feed to keep its sources in the sidebar.
Open the title for activity. Expand the arrow for a bounded preview of Sources and the complete directory.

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
source feeds, edited presets, named Home variants, saved searches and Book topic feeds together. The compare-and-save operation preserves concurrent sidebar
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
