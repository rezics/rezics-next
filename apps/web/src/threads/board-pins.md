# Pin discussions in a publication place

Realm Home renders pins in the order returned by the native discussion projection. Each card carries the current
discussion and its exact available opening revision. The browser presents pin or unpin controls only when the
current visit and native pin advice admit that action.

The [Realm publication controls](../community/realm-community/publication-controls.tsx) send the exact place,
discussion kind, thread and supplying pin generation to the publication-place advice and write endpoints.
Confirmation binds the selected action to the same row. A lost response retains the exact command for retry.
A stale generation requires a fresh Realm read and current advice before a new command.

When acknowledgement settles, the control refreshes the supplying Realm discussion snapshot. Realm, account,
credential or source replacement retires pending actions and late advice. Focus returns to the current row
control or, if that row is unavailable, the feed's recovery target.
