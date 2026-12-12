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
At the 20-condition limit, keep edit and delete available and explain how to make room. Only one editor owns
a draft. Switching condition type preserves both drafts and submits only the visible fields. Latitude and longitude
are labelled separately and serialized as longitude then latitude. The inventory supplies area IDs, so link each
ID to its Subject without adding per-row reads. Confirm deletion against the exact saved condition.

On phone and desktop, opening an editor focuses its heading and cancelling returns to its opener. Keep other
commands disabled while an editor or an uncertain write owns the condition. An account or credential mismatch
removes the inventory, drafts and confirmation.
