# Realm catalogue entry

The [Search owner](../search/README.md) retains authority over Search controls. This guide owns the community handoff implemented by
`RealmCatalogueCurrent`, `RealmCatalogueNavigation` and `realm-catalogue-entry` in the default
`RealmPage` composition used for both named and UUID Realm routes.

## A community visit

Home takes the catalogue choice from the current Realm head. A null Context leaves discussions,
membership, Realm following, About, Tags and admitted Polls available under their own rules. Neither
address mounts scoped Search, its header preset, the reading preview, Publications or Categories.
A direct catalogue link explains the missing configuration. Managers can open Settings with the
same public return address. An empty shelf alone says nothing about configuration.

Complete catalogue has one Browse all works link to Search. On Catalogue the shared top bar
opens the current Realm search with its readable name and Avatar. Both public addresses use
[contextual links](realm-page-lifetime.md#public-page-composition) to open Catalogue, Categories and
Publications. The embedded page retains in-page section links and independent shelf positions.
The publication shelf retains its own editorial order and continuation. Search owns the full catalogue
and available rating options. Its embedded view uses the current Realm identity, released facets and
a single 20-row window.

Browse opens the localized Search page with the current Realm resource filter. The admitted home may supply
the [standard search preset](../search/header.md#page-presets) alongside that scope. Search owns the draft,
submitted address, conditions, facets, rating controls and recovery. Browse and header submission leave the
original history entry intact. Browser Back restores the Realm view, shelf cursor and section anchor.
An empty scoped query opens all matching works. Native Search checks reader access when executing the
query, including for verified anonymous readers.

Subject links from scoped Search carry a bounded same-locale return through the existing
Subject `via` field. Browser Back retains the full visit when the return cannot be admitted.

Opening a subject from catalogue results retains the exact query, filter, facets, cursor and rating
selection in its Search return. The Subject Connections action restores the originating results.
Invalid, non-Realm, cross-locale, private or oversized Search URLs do not become in-page returns.

## Realm poll discovery

Polls appears with current `thread.list_polls` admission and uses the same Realm view on the Realm and canonical
Realm routes. The status and continuation use `pollStatus` and `pollCursor`. Opening a result lands at the existing
Thread poll. The Thread offers a return only when its current Board belongs to the directory Realm and the reader
retains the platform grant. That return restores the exact status and cursor. Catalogue Search uses its own return
allowlist and cursor.

## Realm discussions and categories

On Home and Categories the heading of every current discussion preview links to
`/realms/{id}/discussions` in the same locale. The adjacent order menu opens that full list in the chosen
order even when the preview fits. The preview keeps its recent snapshot and disclosed pins. A complete, empty public home
can still suggest Categories when the Realm has a catalogue. An unavailable preview makes no claim about the list.

The discussion page waits for the browser reader. It reads the active Realm identity and
`/v1/publication-places/{id}/threads?kind=discussion` with the same credential. A signed-in request must
match the prepared session subject. A guest uses anonymous reads. Global, a different Realm, a different
kind or a mismatched opening cannot supply a row. The page checks all rows before deduplicating pins and
makes at most one additional batch request for author identities. The first page admits up to five pins
and each window admits up to twenty ordinary discussions. The route retains only the current window.

Newest is the default. Hot, Active and Oldest use native order. The
[shared discussion filters](../threads/navigation.md#publication-reading-and-return) apply to this Realm alone.
Changing the order or filters resets the opaque cursor. A sparse window offers the next page and an expired
cursor requires an explicit restart with the same criteria. Reader replacement, departure and locale changes
retire the old result. The Thread breadcrumb can return to the same list window and row. Browser Back restores
focus to the admitted opener or the list heading if the opener has disappeared. A reader change or a new focus
choice cancels restoration.

A configured Realm offers **Categories** from Home and its discussions. The directory at
`?view=categories` gives each category a purpose and up to three different names from the current Home
publication window. It makes no shelf reads. A missing example says nothing about how many entries
the category holds. The [native category contract](../../../../services/kernel/src/community/docs/publications.md#realm-home-publication-shelf)
determines which published entries belong here.

- **Characters** groups fictional characters. **Works** includes books, films, games and other released
  subtypes of CreativeWork. **Concepts** groups encyclopedia entries about ideas and topics.
- Each category opens its own [shelf](realm-page-lifetime.md#selected-shelf-return). Following requires
  the identity on that category's current response. A sparse window can still offer a continuation.
  The All categories link reopens the directory. Browser Back can restore the exact category link.
- A row opens the Subject discussion in this Realm. Open entry goes to the corresponding encyclopedia page
  in the same Realm. Both returns preserve the category, the native cursor that supplied this Subject and
  the row. Cover disclosure remains independent of navigation. Selecting a Concept here does not select
  the discussion tag with the same name.
- Find an entry by its displayed title on the loaded shelf. A jump keeps the list, the next page and other
  same-name entries available. Copy link shares only the Realm path, category and heading. A visitor who
  opens the link reads the first page under their own access.

**Latest in this Realm** stays alongside the directory or the selected category and follows it on a
narrow screen. It uses the independent Home preview, including disclosed reply counts. An empty, expired
or unavailable category leaves those discussions usable. Neither list hydrates individual rows.

## Reading an entry with its community

The shelf uses the disclosed summary description to distinguish repeated titles. **Open entry**
binds the row to the current Realm ID before leaving its named address. The discussion link keeps
its own destination. Neither the place where a post appears nor the return link determines a fact.

On the Subject and in Sources, show a community name and any active address only from the
[current selected page](../../../../docs/catalogue/context.md). The current statement supplies
its selection, language and references. A suppression can name a disclosed field without showing
the hidden text. A missing statement cannot establish inheritance. **Check source** points at that
value on a fresh Sources read. If it changed, the old locator cannot select another value.
The exact synopsis and citation actions retain their separate Global admission.

From the site reading of a work, **Compare community readings** opens the existing directory of
communities that adopted this Subject. Only this visit adds a shortcut to each Works shelf.
The destination must supply its own row. The [shelf return](realm-page-lifetime.md#selected-shelf-return)
retains the first shelf independently of the new community. A denied read offers a voluntary
site visit without naming a community or asserting why access changed.

## Realm discussion tags

The Tags URL (`?view=tags`) requires the current signed-in reader, the `realm.thread_tags` grant and
a fresh [Realm tag read](../../../../services/kernel/src/content/realm-discussions-contract.md#realm-discussion-tags).
The flat directory preserves native order across each row. It uses at most two columns, dropping to one on
a phone or beside results. Each link pairs the name with its localized minimum topic count. A window of
up to six Concepts cannot establish a ranking across the directory. A tag selects up to twelve matching
openings here. Show the selected discussions first, with the directory beside them or below on a phone.
Use the supplied order or sort the admitted page by title, with missing titles last and ties in native order.
The private tag trail keeps that choice for the selected Concept. The title filter belongs to the discussion
window and clears on discussion paging. Back restores both on the exact entry under current admission.
A separate link opens the Concept itself. Signed-out visitors can sign in and return to the same view.
A reader without the grant sees neither a tag label nor any matching discussions.

The shared header searches one admitted page at a time. In the directory submit a tag name.
With an active tag submit a discussion title. The remaining tag links stay available beside the
results. **Back to tags** returns the field to tag names. Removing **This page** starts an empty
global search. Returning to the page scope restores its committed text. **Reading → Catalogue**
opens the distinct Realm catalogue search when configured. A hidden catalogue never registers
its own search over the Tags view.

The result count and any empty message apply to the loaded rows. Paging fetches the chosen
window and clears that list's filter. The private history entry keeps the submitted directory
phrase so that returning from a local tag can restore both the matching row and the phrase.
A global suggestion can fall outside this directory, so its return link opens the unfiltered
directory page. History never replays a suggestion request.

A reader can choose **Find Concepts across REZICS** after searching the directory. Only that
action sends the submitted phrase to the bounded suggestion service. Keep only Concepts and
omit matching rows already on screen. Choosing a suggestion requests the exact Concept in this
Realm. Only a current tag selection supplies a name, follow action, Concept destination and Copy
link in the discussion pane. A suggested Concept can have no visible opening here. A copied
address contains only the localized Realm path, Tags view and selected Concept. It confers no
access and starts from the first page.

With a disclosed selection, **Switch tags** names the current Concept even if it is off the directory
page. Each alternative link describes the switch alongside its minimum count. Choosing another `tag`
preserves `tagCursor` and opens its first discussion page with an empty title filter. Choosing the
current tag just focuses its discussions. Directory paging keeps the selection and `threadCursor`.
Discussion paging preserves the directory window. After Next, each list can offer its own Previous link
from a known later position. First covers the same action on page two. A direct address supplies no
predecessor. Each movement rereads the requested window under the current reader.
**Back to tags** clears the selection and its results
cursor while keeping the current directory page. Selection and paging focus the corresponding heading
through a Realm refresh or remount. The exact history entry, locale and reader must still match. A new
history entry cancels the request even at the same URL, as does a deliberate change of focus.

The producer reports cursor expiry for the combined read. Explicit restart keeps the selected Concept
and clears both cursors. An absent selection discloses no label or follow target. The Catalogue and
its Search return are independent.

## Rating meaning and unavailable seams

Decision: RealmHome provides no authorized rating choices or readiness, so rating discovery opens
scoped Search with an explanation; it does not preselect a rating population or claim a ranking is ready.

The Realm resource filter controls which works belong in the results. `ratingPopulation` independently
controls whose native ratings supply meaning, and `sort=rating` alone never adds membership. The
installed Search owner validates the chosen population and owns preparation, refusal and generation
change. This region supplies neither a numerical population nor a readiness badge. A Realm's
existence and the viewer's membership are not rating admission.

The Browse destination carries the Realm resource filter only. Search offers supported rating populations and
explains readiness at the point of selection. A Realm page makes no ranking or readiness claims.

An absent or unreadable Realm supplies no catalogue destination. The catalogue region can remain
visible without an action when an existing Realm has a malformed identity, a hidden presentation,
an orphaned owner or a withdrawn admission. A protected read without a ready signed-in reader cannot
render a catalogue destination, including during server rendering.

## Currentness and cost

The [Realm page lifetime](realm-page-lifetime.md) owns current-source admission, actual reader
origin, route aborts and query/session observations. Its private first-render and unobserved
credential-generation limitations remain unchanged. This navigation adds no authority token or
serialized private state and does not attempt to replace that host.

`RealmCatalogueCurrent` additionally gives the entry one local mount per page read, Realm reference,
pathname, locale, session tuple and availability state. Search cursor changes keep that mount and its prior row
window while the next read is pending or fails. Facets and counts require the new response's aggregate proof.
A replacement retires the old event source during
render, before successor controls appear. Unmount disconnects it. Links and the registered search actions
check that source and the host's current admission before acting. Removed or orphaned destinations release
the old scope and draft even if historical shelves remain readable. A subsequent current read may register
its own preset. Publication, claim, follow, membership and management lifetimes retain their own owners.

Local claim-read and container-restriction notifications advance a navigation revision before
scheduling their existing React state updates. Previous handlers compare that revision immediately,
so a late event is refused even before the replacement render commits. A successor render creates
a fresh entry source from the newly admitted state rather than reviving the previous draft.

The shared header accepts up to 512 UTF-8 bytes for the native Realm query. The catalogue entry port provides
the closed `{realm:{id}}` membership URL. Search applies its existing query limit and explicit scope-removal behavior.

Encoding and validation are O(Q), with Q at most 512 UTF-8 bytes, and source identity is O(1).
The navigation retains no result page and makes no page, row, background, population or command request.
It does not iterate publications. Existing twelve-publication windows and separate board limits and
native continuations remain unchanged.

The Search handoff performs no reads. Its source URL is at most 2,048 characters and is checked
against the installed Search schema and Realm scope before it is carried into a Subject link. Link
construction is bounded by the current URL length; returning reuses the existing `via` sanitizer
and restores the results anchor on the Search or embedded Catalogue page with the preserved query bytes.
Canonical Realm address redirects carry the query and raw fragment. Embedded Search uses its own cursor
beside the shelf cursor. Subject returns accept canonical Realm addresses with a Realm predicate.

The focused entry and navigation tests cover parser admission, the shared header and browse links, browser return,
replacement fencing, limits and supplied 1/6/12 publication windows. Focused Realm, scoped-reader and
recovery regressions pin the committed 20-row window, concealment and reader restart; no extra stories. Connected Storybook examples use
the production page and existing recorded native sources at phone390/desktop1280 in light/dark,
plus long labels and unavailable/query states. Their play assertions are authored; browser rendering,
visual inspection and frozen acceptance belong to the integration controller under this attempt's
verification policy. No new native capture or native evidence is claimed by those stories.
