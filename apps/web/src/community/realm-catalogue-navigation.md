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

For a configured Realm, Complete catalogue explains the population and offers Browse all works and
Explore rating options in scoped Search. The shared top bar
opens the current Realm search with its readable name and Avatar. Both public addresses use
[contextual links](realm-page-lifetime.md#public-page-composition) to open Catalogue, Categories and
Publications. The embedded page retains in-page section links and independent shelf positions.
The publication introduction explicitly describes an editorial selection. A publication does not
establish membership of the complete catalogue; its ordering and continuation are independent of
Search ordering. Membership of a Realm does not grant management or catalogue authority. The page also mounts
the shared Search section with its actual Realm identity, released facets and a single 20-row replace window.

Browse and rating discovery open Search on the current Realm page with the current Realm resource
filter. The admitted home may supply the [standard search preset](../search/README.md#page-presets) alongside
that scope. Search owns the draft, submitted fragment, conditions, facets, rating controls and recovery.
Opening Search from a shared Catalogue fragment writes the resolved Catalogue view to the outer query before
Search replaces the fragment. Browse links and the shared Realm search both keep that view and the existing
outer parameters. A same-visit dismissal can recover the original anchor. A return from a Book has the same
Catalogue view in its address and opens the list when Search closes.
An empty scoped query opens all matching works. Native Search checks reader access when executing the
query, including for verified anonymous readers.

Decision: subject links from scoped Search carry a bounded same-locale return through the existing
Subject `via` field; browser Back retains the full visit when the return cannot be admitted.

Opening a subject from catalogue results retains the exact query, filter, facets, cursor and rating
selection in its Search return. The Subject Connections action restores the results on the same page.
Invalid, non-Realm, cross-locale, private or oversized Search URLs do not become in-page returns.

## Realm poll discovery

Polls appears with current `thread.list_polls` admission and uses the same Realm view on the Realm and canonical
Realm routes. The status and continuation use `pollStatus` and `pollCursor`. Opening a result lands at the existing
Thread poll. The Thread offers a return only when its current Board belongs to the directory Realm and the reader
retains the platform grant. That return restores the exact status and cursor. Catalogue Search uses its own return
allowlist and cursor.

## Realm discussions and categories

Both Realm home addresses offer **All discussions** when the admitted preview is incomplete, including a
sparse preview. The link opens `/realms/{id}/discussions` in the same locale. A complete, empty public home
can still suggest Categories when the Realm has a catalogue. An unavailable preview makes no claim about the list.

The discussion page waits for the browser reader. It reads the active Realm identity and
`/v1/publication-places/{id}/threads?kind=discussion` with the same credential. A signed-in request must
match the prepared session subject. A guest uses anonymous reads. Global, a different Realm, a different
kind or a mismatched opening cannot supply a row. The page checks all rows before deduplicating pins and
makes at most one additional batch request for author identities. The first page admits up to five pins
and each window admits up to twenty ordinary discussions. The route retains only the current window.

Newest is the default. Hot, Active and Oldest use native order. The
[shared discussion filters](../threads/README.md#publication-reading-and-return) apply to this Realm alone.
Changing the order or filters resets the opaque cursor. A sparse window offers the next page and an expired
cursor requires an explicit restart with the same criteria. Reader replacement, departure and locale changes
retire the old result. The Thread breadcrumb can return to the same list window and row. Browser Back restores
focus to the admitted opener or the list heading if the opener has disappeared. A reader change or a new focus
choice cancels restoration.

A configured Realm offers **Categories** from Home and its discussions. The directory at
`?view=categories` gives each category a purpose and up to three different names from the current Home
publication window. It makes no shelf reads. A missing example says nothing about how many entries
the category holds. The [native category contract](../../../../services/kernel/src/community/README.md#realm-home-publication-shelf)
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

## Realm discussion tags

The Tags URL (`?view=tags`) requires the current signed-in reader, the `realm.thread_tags` grant and
a fresh [Realm tag read](../../../../services/kernel/src/content/README.md#realm-discussion-tags).
The flat directory preserves native order across each row. It uses at most two columns, dropping to one on
a phone or beside results. Each link pairs the name with its localized minimum topic count. A window of
up to six Concepts cannot establish a ranking across the directory. A tag selects up to twelve matching
openings here. Show the selected discussions first, with the directory beside them or below on a phone.
A separate link opens the Concept itself. Signed-out visitors can sign in and return to the same view.
A reader without the grant sees neither a tag label nor any matching discussions.

Filtering names is immediate and local to this directory window. **Find more concepts** explicitly
asks for one bounded page of global suggestions and keeps only Concepts. Choosing one requests the
exact Concept in this Realm. Only a current tag selection supplies a name, follow action, Concept
destination and Copy link in the discussion pane. A suggested Concept can have no visible opening here.
Search text stays in the local input. A copied address contains only the localized Realm path, Tags view
and selected Concept. It confers no access and starts from the first page.

Choosing another `tag` preserves `tagCursor` and starts its discussions from the beginning. Directory paging
keeps the selection and `threadCursor`, even when the selected Concept leaves the visible directory.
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

The unavailable direct ranking seam is an authorized population/readiness observation for this
current RealmHome read. Until the owner supplies that observation, there is no direct “rank by this
Realm” action here. The available rating exploration link carries the same ordinary Realm filter
as Browse, and explicitly explains that availability is determined on Search. No Search helper or
native ranking path is added to simulate this missing observation.

A null Realm means absent or unreadable, without choosing between them. The region explains that
no current readable Realm is available and supplies no link or form. A malformed Realm identity,
hidden presentation, removed Realm, orphan state or refused current presentation also leaves
no destination. A protected read without
a ready signed-in reader cannot render a catalogue destination, including during server rendering.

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
and restores the overlay or the embedded results anchor without changing the preserved query bytes.
Canonical Realm address redirects carry the query and raw fragment. The overlay preserves the separate shelf
cursor on the host page. Subject returns accept canonical Realm addresses with a Realm predicate.

The focused entry and navigation tests cover parser admission, the shared header and browse links, browser return,
replacement fencing, limits and supplied 1/6/12 publication windows. Focused Realm, scoped-reader and
recovery regressions pin the committed 20-row window, concealment and reader restart; no extra stories. Connected Storybook examples use
the production page and existing recorded native sources at phone390/desktop1280 in light/dark,
plus long labels and unavailable/query states. Their play assertions are authored; browser rendering,
visual inspection and frozen acceptance belong to the integration controller under this attempt's
verification policy. No new native capture or native evidence is claimed by those stories.
