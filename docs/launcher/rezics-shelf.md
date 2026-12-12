# Read a REZICS shelf on the desktop

Open **REZICS online** and use **Read a Library shelf** to look up a page of video games or visual
novels. You can open a matching installation from the results. Local play works independently of this
feature. Opening the online page or switching shelves makes no device authorization request.

## Read one page

1. Choose **Video games** or **Visual novels**, then **Request access**.
2. Choose **Open verification page** or open the displayed issuer address in a browser. Sign in there
   and enter the code you requested. Check the Launcher client, selected account, Library permission
   and reading progress permission before deciding whether to approve. Never approve someone else's code.
3. After approval, Launcher displays up to 24 entries in recent activity order. **Installed only**
   filters the current page on this device. It can hide every item on a page that has a next page.
4. Choose **Open** beside a linked installation to visit that local game. Each installation sharing
   the same REZICS Subject has its own button. Unlinked games remain available in the local library.
5. **Request next page** starts a new approval and clears the visible page. Check the account again.
   **Request first page** starts over. **Clear shelf** removes the results and continuation.

Use **Cancel request** while waiting. Changing views, going offline, signing out of the launcher or
closing the renderer also clears the current operation. Launcher cannot close an external browser tab
or undo consent the issuer already accepted. Discard a cancelled code. A later reconnect never starts a
new authorization by itself.

## Access and recovery

The [existing Launcher device grant](../accounts.md#launcher-device-authorization) requires an eligible
account, direct permission for device authorization, and the normal Library and reading progress checks.
A mock sign-in does not grant this access. Browser sign-in alone does not supply the desktop credential.

- **Code expired or denied.** Request a new code when ready. If denied again, check the selected
  account and its access with the platform administrator. A rate limit requires waiting.
- **Verification page unavailable.** While a code is active, the exact issuer address can be opened
  manually. A mismatched issuer or API configuration stops before any sign-in request.
- **Shelf changed.** Request the first page again. The cursor might no longer be valid for this
  account or shelf.
- **Missing titles.** If the full view is unavailable during semantic indexing, the reader tries
  the same page in basic view. Subject IDs and local links still work.
- **Local library unavailable.** Launcher keeps the authorized online rows and reports that it
  could not check local matches. Retry when the local library is available.

## Data boundary

The [main process](../../apps/launcher/src/main/rezics-shelf.ts) uses the same
[device client](../../apps/launcher/scripts/rezics-device-authorization.ts) and
[Library reader](../../packages/launcher-core/src/rezics-library.ts) as the headless host.
The production pair is `https://auth.rezics.com` and `https://api.rezics.com`. For development,
configure both `REZICS_AUTH_URL` and `REZICS_CATALOG_URL` as loopback HTTP endpoints.

The renderer chooses one of two shelves and supplies a fresh request ID. The main process validates
the ID, binds the active offer and controls the browser destination. The issuer must return its exact
`/device` address. Neither the user code nor the private device code travels in that URL. The browser
and issuer handle passwords and consent.

Only `library_entry:list` and `progress_session:list` are accepted. The bearer stays in main-process
memory for one page read and is dropped afterward. It expires within five minutes. The issuer may
show a Launcher session in Security until expiry. The desktop avoids automatic revocation because
[revocation can invalidate other sessions for the same account](../accounts.md#launcher-device-authorization).
There is no refresh, credential store, preferences API, shelf write, installation upload or background sync.
[Preference sync](cloud-sync.md) is a separate operation with separate permissions.

Only a validated offer, typed failure or display rows and local installation IDs cross the desktop
bridge. The next cursor stays in main memory and is usable only for the same shelf and prior request.
Local matching uses Subject IDs. The renderer checks each match against the current installation
before offering navigation. No shelf data goes to the extension runtime.

## Verification

Use the synthetic issuer and Library fixtures from the repository root.

```sh
bun test ./apps/launcher/src/main/rezics-shelf.test.ts ./apps/launcher/src/renderer/rezics-shelf.test.tsx ./apps/launcher/scripts/rezics-device-authorization.test.ts ./packages/launcher-core/test/rezics-library.test.ts
```

For a live check, use an authorized human test account with a known linked Subject. Check the issuer
origin and scopes, approve one page, open a matching installation, then request a fresh code and
cancel. Confirm that returning to the online page shows no previous shelf. Keep codes, credentials
and private titles out of logs and screenshots.
