# Geographic subscriptions

The private `/geography/subscriptions` page opens the current account’s Geo inventory. A map entry can prefill an
administrative area with `?area=<area Subject ID>`. A fixed-radius subscription records the coordinates and
distance entered in the form. The page never invokes device geolocation.

The list includes active and paused conditions. Editing first reads the exact current item. Edit, pause, resume
and delete submit the observed revision through the native account and platform gate. A transport failure keeps the
same command and idempotency key for deliberate retry. Show a separate current inventory after one check.
Keep the original action and condition with the retry even if the latest list differs. A list cannot confirm a
command. A confirmed receipt triggers a current inventory read using the native session witness. Current Inbox visibility and the optional area-subscription preference follow the
[Content notification contract](../../../../services/kernel/src/content/notifications-contract.md#notifications).

The ordinary visit starts with saved conditions. **Follow this area** moves a matching saved area to the top
so the reader can manage or resume it. For a new area, it opens the prefilled editor above the list.
Retrying the initial inventory keeps the map prefill. After saving or cancelling, **New subscription** starts blank.
Show the purpose of subscriptions during creation and on first use. Hide an empty saved list during creation.
For a ready inventory, resolve the original and saved area names together through the current reader’s
Geography placements. This optional read never blocks the form. Show a short copyable reference when a name is unavailable
or shared by different saved areas. Never infer the name from a draft or accept one in the URL.

Each saved area offers **View on map** with only that area ID. Keep the original return separate while editing
or when no saved area matches, including after saving a radius. Geography checks access on return.
Never put a radius in a link. Withhold map and Subject links during a write and until an uncertain command settles.

At the 20-condition limit, keep edit and delete available and explain how to make room. Only one editor owns
a draft. Switching condition type preserves both drafts and submits only the visible fields. Latitude and longitude
are labelled separately and serialized as longitude then latitude. Link each saved area to its
Subject by ID without adding per-row reads. Confirm deletion against the exact saved condition.

On phone and desktop, opening an editor from the inventory focuses its heading. Cancelling returns to its opener,
or to **New subscription** for a direct map entry. Cancelling deletion returns to the saved row’s delete button.
A failed item read offers retry in that row. A missing item or stale revision starts one inventory read
for the same account and visit. Keep the draft in place. Show the latest exact condition and state before
a new Save can use the newer revision. A missing row never becomes a creation. An old or unavailable
inventory leaves only a read retry and cancellation. Hide other commands while editing or resolving
an uncertain write. An account or credential mismatch removes the inventory, drafts and confirmation.

With a current Geography read grant, a blank area editor starts with name search across cities and
administrative areas. A place name, REZICS link or exact ID resolves to a map result for selection. Searching for a replacement
clears the previous selection. A link or exact ID also works without map admission. An admitted point cannot
stand in for a boundary. Offer a fixed radius for a point and copy the location only by explicit choice
into empty coordinates. The native area operation requires an AdministrativeArea Polygon or MultiPolygon.
Only the subscription operation can confirm that the boundary is approved and current. If it rejects an
area, keep the draft and offer the same radius alternative. A rejected resume identifies the saved row.
Clear obsolete validation when revising the draft without moving focus away from the changed field.

Area search uses one page for cities and one for administrative areas. Continue only layers with
a continuation. The shared picker follows up to three more pages without a usable point or boundary
before it offers **Next page**.
Changing the search restarts both layers. Keep the selected reference through confirmation so that names
repeated across pages remain distinguishable. An exact link still uses a single placement lookup.

For a fixed radius, the optional map search copies an admitted point into the editable coordinate fields.
Use the same paging controls to continue past results without points.
Do not derive a point from an area or a device. Clear the place label on manual coordinate edits. The
saved condition contains only the fixed center and distance. It does not track the place.
