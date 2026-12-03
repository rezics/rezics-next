# Realm and Space catalogue entry

The [Search owner](../search/README.md) retains authority over Search controls. This guide owns the community handoff implemented by
`RealmCatalogueCurrent`, `RealmCatalogueNavigation` and `realm-catalogue-entry` in the default
`SpacePage` composition used for both Realm and Space routes.

## A community visit

The community identity and participation remain in `RealmHomeHeader`. Complete catalogue explains the
population and offers Browse all works and Explore rating options in scoped Search. The shared top bar
opens the current Realm search with its readable name and Avatar. The boards and selected publications
remain their existing native shelves. The home section navigation moves focus to the named heading of
the catalogue, boards, or publications on either route. It preserves the visit URL and independent shelf
positions. The publication introduction explicitly describes an editorial selection. A publication does not
establish membership of the complete catalogue; its ordering and continuation are independent of
Search ordering. Membership of a Realm does not grant management or catalogue authority. The page also mounts
the shared Search section with its actual Realm identity, released facets and a single 20-row replace window.

Browse and rating discovery open Search on the current Realm or Space page with the current Realm resource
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
Space routes. The status and continuation use `pollStatus` and `pollCursor`. Opening a result lands at the existing
Thread poll. The Thread offers a return only when its current Board belongs to the directory Realm and the reader
retains the platform grant. That return restores the exact status and cursor. Catalogue Search uses its own return
allowlist and cursor.

## Realm discussion tags

The existing Tags visit takes `tag`, `tagCursor` and `threadCursor`. Its native producer is scoped to the mounted
Realm and current account grant. Selecting a tag uses the native discussion filter and preserves the directory
coordinate. The native directory displays the confirmed minimum number of matching topics and orders tags by name.
The same presentation renders the Realm Storybook observation when one is supplied for that Realm. The Catalogue
and its Search return are independent.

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
hidden presentation, removed Space/Realm, orphan state or refused current presentation also leaves
no destination. A Space ID or address is never substituted for a Realm ID. A protected read without
a ready signed-in reader cannot render a catalogue destination, including during server rendering.

## Currentness and cost

The [Space page lifetime](space-page-lifetime.md) owns current-source admission, actual reader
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
Canonical Realm-to-Space redirects carry the query and raw fragment. The overlay preserves the separate shelf
cursor on the host page. Subject returns accept canonical Space addresses with a Realm predicate.

The focused entry and navigation tests cover parser admission, the shared header and browse links, browser return,
replacement fencing, limits and supplied 1/6/12 publication windows. Focused Realm, scoped-reader and
recovery regressions pin the committed 20-row window, concealment and reader restart; no extra stories. Connected Storybook examples use
the production page and existing recorded native sources at phone390/desktop1280 in light/dark,
plus long labels and unavailable/query states. Their play assertions are authored; browser rendering,
visual inspection and frozen acceptance belong to the integration controller under this attempt's
verification policy. No new native capture or native evidence is claimed by those stories.
