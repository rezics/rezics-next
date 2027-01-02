# Geography in Web

[Geo](../../../../../docs/capabilities/places/geo.md) owns coordinate spaces, native disclosure, adopted versions and query meaning.
The signed-in Geography route uses the shared native exposure observation. Subject and Zone pages mount the same
Subject map entry after one exact admitted location read. The passive entry observes the shared viewer query.
It must not force polling or a mount refresh that would retire a reader’s open community window. Active maps
refresh their admission independently. The route requests a fresh page for the current viewer.
Changing viewer retires the visit. A grant denial clears the map and list and rechecks native exposure.

Each page of the result list is the overlay's data source. Native geographic windows supply the default and nearby
results. Search owns text, layer and administrative-area filtering and supplies the exact admitted location version
for each ordered result. The batch join must return that version. Zone composition supplies its own admitted cohort
for configured map views. An exact Zone Subject link also rechecks the Zone's native page admission.

A settled, admitted geographic Search can open its committed criteria in Geography. It shares Search's portable
URL fields and native request builder, preserving geographic windows, predicates, ordering and languages. The map
starts its own native continuation at the first page. Browser Back restores the original Search visit, including
its page. In this view, camera and selection leave the committed criteria in effect. Changing the query starts
an ordinary Geography visit. Device location is available from that separate visit.

At low zoom, the map can show native counts for the complete readable Search or configured Zone selection. The
settled viewport clips that selection. Zone requests carry the revision from the admitted list. The count layer
stays separate from the exact current page pins and list. Movement cancels the previous request, and unavailable,
empty or incomplete cluster replies leave the existing pins and list in use.

Map navigation writes its camera, exact selected location version and native page position to the address.
Copied map links omit the viewer-bound continuation. Retrying a failed page keeps its continuation. A separate
first-page action starts over with the same filters. A new viewport query starts
when the reader chooses **Search this area**. Subject links use normal route history, so going back reopens the
same address and reauthorizes the result. MapLibre and its same-origin Worker load inside the admitted workspace.
The background uses the installed [regional basemap](../../../../../tools/geo-basemap/README.md) with its licensed
attribution. Map movement selects a released region by viewport. An uncovered viewport can still show native
result geometry, and the list remains available when the renderer fails.

## Nearby

**Search around map center** fixes the current center, radius, applied text and layer for one local visit.
A camera change, selecting a result or editing the radius selector leaves that query intact. Another
explicit search starts at page one. **Exit nearby search** restores the underlying map visit.
See [finding the next place](../../../../../docs/research/product-visits/moreplaces.md).

Ask for up to 30 results. Only the returned continuation invites another search step. A short page
can still have one. Request one page per action and replace its pins and list together. Keep at most 32
previous positions with exact selected version IDs in memory. Read the previous page again and restore
focus to the selected row only if the same version is present and focus is still on the results heading.
**First page** reaches the start even after older positions have dropped out of the trail.

A failed read leaves the attempted position available for an explicit retry. A smaller radius starts over at the same center with the same filters.
In a sparse radius search, the [Geo reader](../../../../../services/kernel/src/geo/reader.ts) returns
verified results with an opaque continuation when it reaches the scan limit. The next page may be empty. A rejected or repeated continuation
offers a fresh first page at the same center. Denial retires the visit. Never infer a total from the
number returned or automatically fetch until a page fills.

**Use device location** asks the browser once. Device coordinates live in the POST body for that query.
Discard any continuation and keep only whether there was more, alongside the displayed page and radius.
A failed device search needs another explicit choice. Keep both kinds of Nearby visit out of the route,
copied links, browser storage, browser query cache and saved subscriptions. Ignore late fixes after a viewer
or visit change. The basemap may follow admitted results. Never send it the device fix.

Area subscriptions open their own native surface from an exact administrative area. The hosted Android
WebView uses its system location prompt after the same control. Electron uses the same map-center and
text queries under its current location policy.

## Evidence and review

Location source links use the current place record whose geometry version matches the selected placement.
The [place importer](../../../../../services/importer/src/on-demand/wikidata-place.ts) pins the item revision.
Link to that revision and keep a separate boundary citation with its dataset record. A missing match means
there is no source to show for this version. A failed read offers retry. An access denial retires the visit.
Candidate review has its own management grant. It reads an exact proposal receipt and displays the source,
recorded names/address, offered points and parent claims. Adoption pins the expected current version and keeps
the same idempotency key and selections for an explicit retry when the result is unavailable.

The shared Storybook journeys exercise the browser workspace with controlled transport. Native access, installed
basemap, and hosted desktop/mobile shell verification require separate installed fixtures.

## Finding a place and returning

The [OpenStreetMap browsing guide](https://wiki.openstreetmap.org/wiki/Browsing#Browsing_node/way/relation)
distinguishes object links from history and individual versions. Its
[search controller](https://github.com/openstreetmap/openstreetmap-website/blob/bec6dd7e8ff0e0be13e4ee7cda5f220289602c08/app/assets/javascripts/index_modules/search.js)
routes a marker through its result link and pans to the first result from the first provider. The
[feature query](https://github.com/openstreetmap/openstreetmap-website/blob/bec6dd7e8ff0e0be13e4ee7cda5f220289602c08/app/assets/javascripts/index_modules/query.js)
requests nearby and enclosing objects separately and links each by type and ID.

In Geography, keep one selection for a marker and its row. A first match is a poor default for namesakes.
Frame the page and let the reader choose. Show the selected address and sources before the list of recorded
areas. Use the admitted relation summaries to distinguish equal names and keep each reference with its action.
Keep the chosen abbreviation in the area heading while resolving the name again.
These are catalogue relationships. Inferring them from overlapping polygons would change the claim.

**Open subject map** binds the Subject and selected location version, retaining any Zone. Nearby opens the
Subject alone to keep its selection local. The first selection beyond page one can disappear when a shared
map omits its cursor. On later pages with a selection,
**Copy location link** uses that same Subject map address. Back keeps the original filters, camera and
continuation. Neither operation replays earlier pages. On return, a moved place may be listed again, but the
new version needs an explicit selection. The page and selected detail use the existing reads, with no lookup
per namesake. Compare only the current result page and the selected Subject's current window of up to
20 relations. Start with the first window. A reader can advance the recorded administrative areas even
when none of the current relationships names an area. Replace the rows in place, leaving the selected
location and map results alone. Every step rechecks the viewer, Zone and location version. Keep the
relation position in this selection only. Retry a failed read at that position or restart an expired visit.
Keep the exact reference beside a paged choice and in the area heading after selection.

The map and current page share a desktop row. On a phone the map leaves room for the list. Keyboard users
can skip straight to results. A pin focuses its row.
On return, focus and reveal the exact selected placement once the current page admits it. Leave focus alone
when the reader has already interacted or the selected version no longer appears.
Draw point names from that same page as soon as the style is ready, independently of tile and font downloads.
Prefer the selected point when labels compete for space. A label selects its pin. The list keeps the full
names and keyboard actions even when labels do not fit or the map cannot render.
Choosing a row frames its admitted geometry. Device coordinates never drive that camera.

The admitted map registers its text search with the [page header](../../search/header.md#page-presets).
Use the inline field only until that composer mounts. The list and pins share a single query. Camera moves
and pin selections preserve an unfinished draft. Changes to the search, window or reader retire that draft.
Clearing the text keeps the layer and location filters. Choosing a layer suggestion applies it together
with the typed text. Keep the layer selector beside the map for browsing without typing. A fixed Subject
search only checks the disclosed label of that Subject. Leave the scoped search with a blank site draft.

On entry from Search, show the source query with its results and keep the complete imported criteria
unchanged. Clearing those filters leaves this visit and opens ordinary map search at the current camera.

During an ordinary filter or page change, retain the last page and pins with the applied query until the new
page resolves. Retire them on a change of Subject, area, Zone,
committed Search, locale or viewer. Nearby results stay inside their visit. A fixed Zone Subject offers no
operation that would widen its query to an area. Source disclosure and retry belong to the selected row.

The tools menu opens separate [area subscriptions](../../geo-subscriptions/README.md) and
[spatial annotations](../../../../../docs/capabilities/places/geo-spatial-annotations.md). Only a manager sees the candidate
review entry. Each destination repeats its own admission. Its Geography link opens a fresh map. Browser Back
returns to the original address and rechecks the visit. No task requires loading another task's inventory.

A manager can paste the native proposal receipt, a Web review link or the exact proposal reference with a
selected catalogue place. An explicit place must match the receipt. A boundary receipt stays in that same
place and uses its own exact read. Show a proposal only after both references match the native response.
Always identify its name as proposed data. Keep its cited revision and supplied address beside the choices on
desktop and above them on a phone. Use the exact Subject reading route without a proposed slug. Reviewing
another candidate keeps only the place.

Present coordinates in longitude and latitude order including zero and unknown accuracy. Distinguish equal
offers with a short claim reference. Select parents and any transfer by name from admitted previews. An
unfinished search cannot commit a partial adoption. Confirm the coordinates, parent matches and transfer
by name. Verification details carry the exact place, candidate, observed version, selected claims and
corresponding Subject references. Cancelling restores the draft. An uncertain result retries only the frozen
decision and key. Focus the recorded result or failure before the next action. A previous observation cannot
represent the current version after a decision. Denial removes the proposal, selections and commands together.

A venue's administrative areas offer two separate routes. Open the area to browse it, or follow the named
area directly while retaining the venue's exact map address in browser history. The subscription link carries
only the administrative Subject ID. In an area visit keep the single follow action beside the current area.
Transient nearby selections and fixed Zone visits do not offer this shortcut.

A new unbounded place name frames its admitted page, even when the reader panned away first. Keep
an explicit search window, fixed scope or manually restored camera. Frame only admitted geometry.
