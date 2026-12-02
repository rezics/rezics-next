# Geographic subscriptions

The private `/geography/subscriptions` page opens the current account’s Geo inventory. A map entry can prefill an
administrative area with `?area=<area Subject ID>`. A fixed-radius subscription records the coordinates and
distance entered in the form. The page never invokes device geolocation.

The list includes active and paused conditions. Editing first reads the exact current item. Edit, pause, resume
and delete submit the observed revision through the native account and platform gate. A transport failure keeps the
same command and idempotency key for retry. A confirmed receipt triggers a current inventory read using the native
session witness. Current Inbox visibility and the optional area-subscription preference follow the
[Content notification contract](../../../../services/kernel/src/content/README.md#notifications).
