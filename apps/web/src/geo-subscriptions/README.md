# Geographic subscriptions

The private `/geography/subscriptions` page opens the current account’s Geo inventory. A map entry can prefill an
administrative area with `?area=<area Subject ID>`. A fixed-radius subscription records the coordinates and
distance entered in the form. The page never invokes device geolocation.

The list includes active and paused conditions. Editing first reads the exact current item. Edit, pause, resume
and delete submit the observed revision through the native account and platform gate. A transport failure keeps the
same command and idempotency key for retry. A confirmed receipt triggers a current inventory read using the native
session witness. Current Inbox visibility and the optional area-subscription preference follow the
[Content notification contract](../../../../services/kernel/src/content/README.md#notifications).

The ordinary visit starts with saved conditions. **Follow this area** opens the prefilled editor above them.
Retrying the initial inventory keeps the map prefill. After saving or cancelling, **New subscription** starts blank.
Show the purpose of subscriptions during creation and on first use. Hide an empty saved list during creation.
For a ready inventory, keep the original map area ID separate from the draft and identify matching saved
conditions. **View on map** opens Geography with only that validated area ID, even after changing the draft
or saving a radius. Geography checks access there. The inventory never looks up a name or puts a radius in a
link. Withhold map and Subject links during a write and until an uncertain command settles.

At the 20-condition limit, keep edit and delete available and explain how to make room. Only one editor owns
a draft. Switching condition type preserves both drafts and submits only the visible fields. Latitude and longitude
are labelled separately and serialized as longitude then latitude. The inventory supplies area IDs, so link each
ID to its Subject without adding per-row reads. Confirm deletion against the exact saved condition.

On phone and desktop, opening an editor from the inventory focuses its heading. Cancelling returns to its opener,
or to **New subscription** for a direct map entry. Cancelling deletion returns to the saved row’s delete button.
A failed item read offers retry in that row. A missing item or stale revision requires reloading the inventory
before another change. Hide other commands while editing or resolving an uncertain write. For uncertain pause,
resume and deletion, show the action and saved condition beside retry. An account or credential mismatch
removes the inventory, drafts and confirmation.
