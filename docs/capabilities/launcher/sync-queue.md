# Desktop sync queue

Open **REZICS online → Data and sync** for the selected account. The heading identifies the API origin
and account. Launcher reads the queue from this device. Opening the panel, signing in, switching accounts,
starting a game and restoring connectivity never send queue entries.

## Move preferences

1. On the first device, choose **Compare with cloud**. Check the local and remote Overlay shortcut,
   enabled state and ordered extension favorites. Read access requires the Launcher device grant and
   application data access. A missing record represents an empty cloud copy.
2. Queue both fields or just one. A single-field update retains the other cloud field. If connectivity
   drops while the account is selected, **Use offline copy** works after an earlier read. A queued
   action captures the exact reviewed values, even if the device settings change again.
3. Compare the queued request with the cloud copy. Choose **Send** with write permission. A conflict
   leaves both copies available. A successful receipt confirms that request. Another device may have
   written a later revision.
4. On the second device, compare again. Apply either field separately. Launcher rereads cloud and
   local settings before applying a pull. Missing fields leave local settings untouched. Favorites
   contain package IDs only. Pulling a missing favorite never fetches, installs or enables code,
   registers a source or grants extension permissions.
5. To save a private JSON copy, choose **Export cloud preferences** after a live comparison. To
   remove these two fields from the account, queue preference deletion and send the reviewed deletion.
   Both actions leave games, local settings and other cloud records intact.

When connectivity drops, open **Settings** to review queued changes under the current device account.
Explicitly switching to offline mode or signing out hides account tools and cancels outstanding requests.
Local play continues. Reopen the same account on the same origin to inspect pending requests. If an
action was interrupted after dispatch, check the current cloud copy before making a replacement.

## Retry and resolve

The [client queue](../../../packages/client/src/offline-queue.ts) accepts a typed payload validator and a
durable store per application and command family. The [Launcher adapter](../../../apps/launcher/src/main/sync-queue.ts)
shares the application data queue with game profiles, collections, journals, mod lists and Library
source selections. Activity and private save files have separate policies. Each device keeps the following
state in its Launcher data directory.

- The local queue holds up to 64 reviewed commands per origin and account, with one pending change per
  record. A write includes a UUID, generation, base revision, record key and complete replacement or
  deletion. It never reads a credential from a queued command. The current device session authorizes
  each network operation.
- Before transport, Launcher persists the attempt. A retry uses the same request and UUID after a
  delay of 2, 4, 8 or 16 seconds. A conflict, permanent rejection or fifth failed attempt requires
  another decision. Comparison reveals the submitted and current values, including private notes
  only when the player opens that journal comparison. Discard removes the pending command. It cannot
  reverse a write already accepted by REZICS. To keep the queued copy after a conflict, review the
  entire replacement, queue it against the current revision with a fresh UUID, then send separately.
- **Check for changes** reads up to 50 records from the saved cursor. A page and its next cursor
  are saved together. Tombstones retain the deletion revision. A replayed receipt cannot move the
  cached revision backward. An invalid cursor restarts the listing. A new generation drops previous
  cached records and fences old requests. Downloaded records never change installed games or local
  settings by themselves.
- The [local store](../../../apps/launcher/src/main/sync-store.ts) checks the API origin, account ID and
  command family on read. Cache and queue files are each bounded to 16 MiB and replaced atomically
  under the exclusive Launcher host lock. They contain private plaintext records and no session token.
  Protect the local operating system account. Use **Clear offline copy** to discard cached records
  and the cursor. Discard each outstanding change separately.

## Export and clear

**Review all cloud data** reads a complete [application data](../../../services/kernel/src/application-data/README.md)
snapshot over bounded pages. Launcher displays counts by kind. Export writes the reviewed snapshot to
a new private JSON file selected in the native dialog. It may contain private journal notes. Clearing
requires write permission, an empty application data queue, explicit confirmation and the reviewed
final cursor. A concurrent write invalidates that decision. A successful clear advances the generation,
so another device can inspect and discard an earlier upload but cannot retry or reuse it. A fresh
upload starts at its original review screen. A changed journal also requires a new field selection
in Game profiles to preserve private fields excluded from the transfer.
Clearing cloud records preserves local games, settings, save history, activity and separately stored
private files.

## Behavior evidence

[Queue fixtures](../../../packages/client/tests/offline-queue.test.ts) cover interruption, backoff,
bounded attempts and independent changes. [Desktop fixtures](../../../apps/launcher/src/main/sync-cloud.test.ts)
exercise restart, account and origin isolation, generation changes, field-specific transfers and
the export cursor. [Renderer fixtures](../../../apps/launcher/src/renderer/sync-cloud.test.tsx) exercise
reconnection and private comparison. Packaged acceptance still needs two admitted devices, revocation,
a concurrent edit, an interrupted write and a native export dialog.
