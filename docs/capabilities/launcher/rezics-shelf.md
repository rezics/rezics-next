# Sign in to REZICS Library and read a shelf

Choose **Offline mode** to use the local library without contacting REZICS. Local installations, saves,
mods and settings stay available when a connection fails or the player changes REZICS accounts.
Minecraft uses [its own accounts](minecraft-accounts.md). Development sign-in uses a mock account.
Choose **Device access** from the mock session to request real access separately.

## Connect a device

1. Choose **Sign in to REZICS**. Give this computer a recognizable name without personal details or
   file paths. The name appears in REZICS Security.
2. Select the permissions needed on this computer. Only Library shelf and progress reads start selected.
   To browse projects, choose **Read personal and team resources**. To make changes, also select
   **Create, edit or delete personal and team resources**. Choose **Read account information to list
   my teams** only if you want to look up your teams. You can paste a team ID without this permission.
   Open **Collections, saves and more** for other permissions. Enabling a write permission never starts
   an upload.
3. Leave **Remember this device in protected storage** off for a session that ends when Library quits.
   Closing the window keeps Library running in the tray. Enable it to keep access across restarts.
4. Choose **Request sign-in code** and **Open verification page**. You can also open the displayed
   issuer address manually. Enter only a code you requested. Check the selected account, device name,
   permissions and duration before approving in your browser.
5. Return to **REZICS online**. Check the device account before working with private data. The Web
   Library can be signed in to a different account.

The [resource choices](../../products/applications/library.md) cover portable definitions in your
account and the teams you can access. Team membership permits reading. Only a current team owner
can change a team resource. Local folders, installations and device bindings stay on this computer.
You can use local resources without a device approval.

The browser calls the optional team lookup permission **Read account information** (`account:read`).
It covers account information beyond team names. Library loads the list when you ask for it.
Opening a team's resources still requires the resource read permission.

**Cancel sign-in** stops polling and discards the offer. Library cannot close the browser tab or undo
approval in the browser. Discard cancelled codes. If a code expires or the account lacks permission,
request another code when ready. A rate limit requires waiting. Device authorization requires the
[issuer gate and account grants](../accounts/clients.md#library-device-authorization). Each service also
checks the requested operation.

## Change or end access

- **Use offline mode** pauses access and cancels in-flight operations. Select **Sign in to REZICS**
  and **Resume session** to use a saved account again. A temporary network loss hides private views
  and cancels pending approvals. Reconnection can resume the selected device without starting a new
  approval or uploading anything.
- **Manage device** shows the selected account, approved permissions and storage status. **Switch
  account or permissions** signs out and requests revocation before a new approval. Check the account
  in your browser again. **Sign out and revoke** also removes the local sign-in.
- **Forget locally** works without a connection. The issuer can still list the grant. Revoke it in
  REZICS Security after reconnecting. Do the same if Library could not confirm revocation.
- If protected storage is unavailable, sign in without remembering the device. If a stored sign-in
  cannot be opened, unlock storage and restart or explicitly forget the saved sign-in. Check the
  REZICS Security device list before replacing an inaccessible grant.
- A rejected, expired or interrupted renewal can require fresh approval. A narrower grant in Security
  cancels active work when detected on renewal. Review the new permissions before retrying.

## Read a Library shelf

For [creative assets](library-sources.md#my-assets), choose **Assets** on a connected device.
Use Collection and Subject permissions to open saved versions and copy a local file into a project.

For games, choose **Video games** or **Visual novels** and **Read shelf**. The connected account needs
`library_entry:list` and `progress_session:list`. Results show up to 24 entries, most recent activity
first. **Video games** includes visual novels. **Visual novels** shows only games with the visual
novel genre visible to you. Your local importer and installation source do not decide shelf membership.
**Installed only** filters the current page locally. Choose **Any source** for all linked
installations or select an installation source such as Steam. An empty page can still have a continuation.
To browse owned games independently of installation, see [Games I own](library-sources.md#games-i-own).
Choose **Open** beside a linked installation to visit that local game. Each installation sharing a
Subject has its own button. **Request next page** keeps the account and uses its existing permission.
**Request first page** starts over if the shelf or cursor changed.

**Use browser only** opens the Web Library without authorizing a desktop session. In that mode or
with a development mock, **Request access** starts a separate, short-lived shelf approval for one page.
Each additional page needs its own code. The [headless host](../../../apps/library/host.md)
also keeps its own one-command credential.

**Cancel request** stops a pending read. **Clear shelf**, leaving the view, disconnecting or changing
account clears results and continuation. During semantic indexing, **Video games** can retry the page
in basic view using Subject IDs. If the genre filter is unavailable, retry **Visual novels** later.
If local matching fails, Launcher keeps the online results and explains that it could not check installations.

## Credential boundary

[Electron main](../../../apps/library/src/main/rezics-device.ts) owns polling, token rotation, renewal
and revocation. The [device client](../../../packages/client/src/device.ts) requires
the production pair `https://auth.rezics.com` and `https://api.rezics.com`. For development configure
both `REZICS_AUTH_URL` and `REZICS_CATALOG_URL` as loopback HTTP endpoints. Main opens only the exact
issuer `/device` address. Neither code travels in that URL.

An access token lasts up to five minutes and stays in memory. Each device grant has a new P-256 key.
Launcher signs a fresh [DPoP proof](../../../services/auth/device-authorization.md#device-authorization) for each issuer request
and protected API call. Only an explicitly remembered device stores its private signing key and rotating
refresh credential in the profile's `rezics-device.vault`. The whole record is protected by Electron
safeStorage and bound to the profile, issuer and API origins. Linux requires a supported protected
backend and encrypted provider bytes. Launcher never writes a plaintext fallback. Concurrent uses
share a renewal. Main consumes the saved refresh credential before exchange and commits the replacement
through a private temporary file. An uncertain response requires new approval to avoid reuse.

Preload exposes the display code and URL, device name, account ID, approved permissions, storage
status and sanitized failures. The [shelf reader](../../../apps/library/src/main/rezics-shelf.ts)
retains the cursor in main and sends display rows and local installation IDs. Credentials stay out of
renderer, CLI, automation, extension and Overlay messages. Only the selected account's active operations
receive main-process access. Losing the renderer or switching accounts invalidates their cancellation
signals. [Cloud actions](cloud-sync.md) must still check those signals before applying a response.

## Verification

Use the synthetic issuer and Library fixtures from the repository root.

```sh
bun test ./apps/library/src/main/rezics-device.test.ts ./apps/library/src/renderer/library-mode.test.tsx ./apps/library/src/main/rezics-shelf.test.ts ./apps/library/src/renderer/rezics-shelf.test.tsx ./packages/client/tests/device.test.ts ./packages/launcher-core/test/rezics-library.test.ts
```

For release qualification use two admitted test accounts and a protected Windows profile. Check temporary
and remembered sign-in across full quits, paging and cancellation, grant reduction, offline play, sign-out,
switching and revocation during a read. Confirm that the previous account's pages and queued work never
appear under the replacement account. Keep codes, credentials and private titles out of logs and screenshots.
