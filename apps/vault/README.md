# REZICS Vault clients

[Vault behavior](../../docs/vault.md) · [Client API](../../packages/vault/src/client.ts) ·
[Self-host sync](../../services/vault/README.md) · [Candidate acceptance](../../docs/goals/vault.capabilities.md)

The same React manager runs in a browser, a browser extension and the Tauri shell. Each installation
keeps local storage separate for each protection choice. The interface uses English labels and the device’s date and number formats.
The source is licensed under AGPL-3.0-only.

See [website passkeys and system password providers](PROVIDERS.md) for registration, cross-device use and native setup.

## Choose protection

Hosted access requires an active Vault grant. On a new browser sign in with REZICS Account.
Complete any review requested by Account. **Personal** opens ready to save items. No separate
password, device enrollment or recovery kit is required. REZICS can restore these vaults to
the same verified account on a replacement device. The hosted service holds keys that can read
and sign for this profile. Sign out of shared computers when you leave.

- On supported phones and Macs your screen lock can unlock Vault while signed in. To keep
  that access offline after disconnecting, choose **Keep device unlock after disconnecting**
  in **Settings**. Other supported clients offer **Enable device unlock**. An offline device
  learns of a remote sign-out when it reconnects.
- Choose **Set backup password** for offline exports and local password unlock. Keep earlier
  passwords for older files. Both offline options keep account recovery enabled.
- On the installation that created Personal, choose **Save destruction code**. Store the DV1 code
  separately before clearing local storage. Account recovery and portable backups cannot replace it.
- For secrets REZICS cannot recover, choose **Open independent vaults**. Confirm your account,
  enroll a device or choose a separate master password, then save the RV1 code outside Vault.
  Enter the full code from your saved copy to finish. Create a vault and save its own destruction
  code. On a new device open independent vaults again and use the password, trusted installation
  or RV1 code. Account sign-in alone cannot unlock this profile.
- For local use choose **Use local profile**. You can work without a server or connect to your own
  [self-hosted service](../../services/vault/README.md). Local profiles use independent protection.

Each profile has its own device identity, shares and backups. Exchange profile IDs and both public
keys only with recipients using the same protection. Switching locks the current profile and
leaves unsent edits in its own storage. Return through the profile menu or **Settings**.

## Check which profile is open

After unlocking, select the profile above the sync status. Give it a nickname such as
**Personal** to tell two installations apart. You can change or remove the nickname here.
Only this installation keeps it. The full ID, paired account and sync server help you check the
destination when two profiles have the same nickname or contain vaults with the same name.

Changing REZICS accounts leaves existing data on the device. The hosted browser selects
separate storage for the newly signed-in account. If an open Vault detects a different browser
account, it locks and pauses sync. After unlocking locally, check the original paired account before
saving. Local edits can reach that account when sync resumes. Disconnecting in **Settings** locks
Vault and removes the sync connection. Your local nickname and items remain.

## Find a saved login

In REZICS Browser, open **Vault passwords** from Workspace. On other clients, choose **Logins** in Vault.
Search all readable vaults together by title, username, host, vault or folder. Combine terms such as
a host and a team name. A login groups its visible sign-in methods. Passwords, passkeys and websites can also appear
separately.
It uses local summaries and excludes secrets, notes, URL paths and query parameters.

Use **Incomplete logins** to look for missing details. A passwordless login with a visible
passkey needs no password. Check the username and HTTPS address on the account and on its
password. Use **Edit** on the relevant item or choose **Add method** for a new credential.
Changing an account never redirects its existing credentials to another site. See
[Complete a saved login](AUTOFILL.md#complete-a-saved-login).

Open a result to check its vault and readers. Editing stays in that vault. Read-only items have no edit
action. Use **Back to logins** to keep your search or **All items** to browse that vault.
**New item** starts with Login selected. Review where the new item will be stored and who can read it.
Locking or restarting clears the search and any unsaved draft. Nothing from the list is sent to a site.
Open **Sign-in methods** to review an account's passwords, passkeys, authenticator and other
credentials. Each has its own readers and history. Sharing the Login alone shares its account
details, including any notes and files. To share a single password, select that password in
Access. If you have several passwords, open one before choosing **Update password**
to change only its saved password. For a personal login, **Review undo** is available after saving.
Later, choose **Recover password** on the item to review recent versions by date and restore just
the password. This also works offline after a restart.
See [Update a saved login](AUTOFILL.md#update-a-saved-login) for recovery limits and
[Fill a saved login in Chromium](AUTOFILL.md) for explicit website requests.
In REZICS Browser, search for `site blocked` in **Logins** to find logins affected by a
[site exception](AUTOFILL.md#block-logins-for-a-site). You can change that local preference
from a saved login without visiting the website.

When [creating an account](AUTOFILL.md#create-an-account-on-a-website), save the login and
review the separate sign-up action before filling the new password and confirmation.

## Organize a vault

Choose **All items** and narrow the list by type. A login can have several credentials. Search,
folder and tag results keep matching credentials accessible individually. **Files** includes
items with attached files. Choose **Save filter** to keep the search and optionally require
a personal tag, a favorite or a login without a visible passkey. Results reflect current access
in this vault. An absent passkey says nothing about the site’s support for passkeys.

Open any readable item and choose **Organize** to mark it as a favorite, assign a personal
folder or apply several tags. This works with read-only shares and offline. **Folders** and
**Tags** open your personal lists first. To change a label for the team, choose **Shared**.
Choose **Organize for everyone** on an item to change its shared folder or tags. Only
vault-wide editors can publish these changes. A label never grants access.
If two tags or folder paths have the same name, compare the short IDs in the list and
the chooser. Paste the ID into **Search tags** or **Search folders** to find it again.

Each profile keeps its personal organization in a separate, owner-only encrypted log. Personal
changes sync with that profile and remain outside the shared vault’s history. Adding a tag
never updates the password or uploads an attachment. Concurrent moves can produce a
**Location conflict**. In **Conflicts**, open the item or folder, choose **Repair** or
**Repair location**, then choose an available parent or **No folder**.

Editing a tag changes its name everywhere in that list. Deleting the tag keeps the items.
A saved filter referencing a deleted tag stays empty until you change its criteria.
To permanently erase a label’s earlier versions too, select that option when deleting it.
For personal labels, save the **Personal organization destruction code** from **Settings**
on the installation that created the private log. If two devices organize offline before the
first sync, only the first published log’s code applies after sync. Keep a separate copy.
Shared labels require the vault owner’s destruction code. Earlier exports may retain the old names.

## Open Authenticator

Choose **Authenticator** or bookmark the web app with `#authenticator` appended to its address.
Unlock once to see standalone codes and codes attached to logins and other items in your vaults.
Search by account, site, vault or folder. Select the digits to copy the current code. Open the
account name to edit its source item. **Back to Authenticator** keeps the search and filters.

Choose **Folders** to browse or move a folder. Its Authenticator shortcut includes subfolders.
From Authenticator, select a vault and use **New folder** to create a folder under the current
filter. **Add code** starts in the selected folder. To link a code to an existing login, choose
**Authenticator** in **Sign-in methods**, then **Add method**. Check its own placement
and readers. A code embedded in another type of item stays with that item.

Review the vault name and how many other profiles have access beside **Save**. If sharing changes while
you edit, check the new audience before saving. When adding a code, you can choose another writable vault
without retyping the setup key. Pick the folder and any related items again in the new vault.
After saving, the account appears in Authenticator and **All items** opens the chosen vault.

By default a setup key follows its item through sync, sharing and encrypted backups. Anyone
with the key can generate codes. Choose **Keep setup key only on this device** when adding
or editing a code to exclude the key from all three. The login, password, code settings and
other fields still travel with the item. On other installations, including a restored backup,
the account appears without a usable code. Clearing browser or app data, removing the local
profile or losing the device loses the local key. Save the provider’s recovery codes separately.

Turning this option off requires entering a setup key again. Earlier shared copies, history and
backups can still hold a key you previously synced. Replace it at the provider if it must stay local.

## Development data format

The indexed local store and streaming JSON backups use version 3. Use fresh client storage and
a fresh service database together. Keep any earlier pre-release data with its matching software.
An attachment version is stored once across ordinary edits. Opening an indexed profile reads
current summaries. Initial indexing and recovery must validate the full set of delivered revisions.

## Build from a source archive

From a REZICS checkout, create `.temp/` and run `apps/vault/scripts/source.sh HEAD > .temp/vault.tar`. Replace `HEAD`
with a commit to reproduce an earlier revision. The archive includes the Vault clients, shared UI,
Rust core, sync service, build inputs and license. Other workspaces contribute their manifests
for Bun dependency resolution. Generated apps, local profiles and signing material stay outside
the archive. Dependencies and platform toolchains are separate downloads.

Install Node.js for rendering extension and native icons. Extract into a new directory and run the
following inside the extracted `vault/` directory.

```sh
bun install --frozen-lockfile --filter @rezics/vault-app --filter @rezics/vault-server
rustup target add wasm32-unknown-unknown
bun run --cwd apps/vault build
bun run --cwd apps/vault build:extension
```

Use the native commands below from `apps/vault`. To host sync, start at the extracted root and
follow the [service guide](../../services/vault/README.md). The main website and hosted account
service require the full REZICS checkout.

## Explore Vault in Storybook

Open the [Vault guide](https://storybook.rezics.com/vault/?path=/docs/overview--docs) or run
`task storybook:vault` in a full checkout. Each publication of the shared Storybook includes
the same catalogue at `/vault/`. Web links directly to Vault stories with the `vault_` prefix.

From an extracted source archive or a checkout, start the independent catalogue at
`http://127.0.0.1:6009/` with Bun alone.

```sh
bun install --frozen-lockfile --filter @rezics/vault-app
bun run --cwd apps/vault storybook
```

Run `bun run --cwd apps/vault build-storybook` for static files under
`apps/vault/.temp/storybook-static/`. Serve that directory over HTTP.

Use fictional input only. Each story runs the actual manager against an in-memory client.
Compare two offline edits, resolve competing versions or restore the login at commit 8.
Switching stories or reloading resets changes. The copy buttons use your clipboard.
The stories never open the Vault database, install its offline shell or contact a sync service.
The automatic backup previews use a fictional folder in memory. They never open a file picker or write files.

## Run a client

Install Node.js and Bun, then run `bun install --frozen-lockfile` at the repository root.
The extension build and the Cargo build script render the [Vault mark](../../packages/ui/brand/vault.svg)
into the platform icon formats. Generated icons stay outside Git.
Install Rust with Cargo and run `rustup target add wasm32-unknown-unknown`. The first frontend build
compiles the Rust module and installs the matching wasm-bindgen CLI under the core package's temporary
directory. Run these commands in `apps/vault`.

| Host               | Command                                                        | Result                                                                             |
| ------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Web development    | `bun run dev`                                                  | Local Vite server at `http://127.0.0.1:1470`                                       |
| Web distribution   | `bun run build`                                                | Static files in `dist/`                                                            |
| Chromium extension | `bun run build:extension`                                      | Load `dist-extension/` as an unpacked extension. See [autofill](AUTOFILL.md).      |
| Desktop            | `bun run tauri dev` or `bun run tauri build`                   | Tauri starts the frontend command and uses native Rust custody and SQLite storage. |
| Android            | `bun run tauri android init`, `bun run mobile:icons`, then `bun run tauri android dev` | Generate the Android project with the Android SDK and NDK installed.               |
| iOS                | `bun run tauri ios init`, `bun run mobile:icons`, then `bun run tauri ios dev`         | Generate the iOS project on macOS with Xcode installed.                            |

Native builds need the system libraries and toolchain for the target. Configure device access to the
development server or use a packaged build. Signing and installation are platform-specific.

Standalone native Vault checks the [application release service](../../tools/release/applications.md)
when the manager is unlocked. Choose **Settings → About & updates** for manual checks and channel selection.
The Vault bundled in REZICS Browser updates with the browser.

Serve the web distribution from a dedicated HTTPS origin, including the worker scripts and WASM assets.
Use `application/wasm` for WASM. Allow same-origin workers and WebAssembly in the script policy.
After an online first load, the production service worker caches the static interface for offline use.
On first use Vault selects browser-local SQLite when it can open the browser file system.
Otherwise it can use IndexedDB. It keeps that choice on restart. If a database becomes
unavailable, reopen the same browser profile and check storage permissions and free space.
Private windows can discard their data when closed. Clearing site data or removing the extension
can also delete local data. Keep an encrypted backup outside the browser.

## REZICS Browser

Build the bundled client with `VITE_REZICS_BROWSER=true bun run build:extension` in a dedicated checkout.
The browser packages the resulting assets with a fixed extension identity and grants network access to
`https://vault-api.rezics.com`, `https://vault.rezics.com` and the account issuer `https://auth.rezics.com`. The standalone extension keeps its own device identity and server selection.

Open `index.html#account` from the browser profile menu to review the current REZICS Account, sign in
or manage account sessions. Use **Open Vault and sync settings** to reach device pairing.
For every hosted pairing, including recovery, the approving account must match the browser
session at the start and again after approval, before a profile read or upload. For delegated
access the approving account identifies the emergency contact.
The bundled client can use the signed-in browser session to establish a matching Web session
and submit its own fresh code. An explicit Web sign-out stops automatic sign-in.
If prompted, approve the displayed code on `https://vault.rezics.com/auth/vault` using REZICS Account. Verify the paired
account in Settings. Disconnect there to stop sync on this device. Hosted sync still requires a current
Vault grant. The Workspace and agent bridge never receive the Vault password or device session.
The bundled Vault rechecks the paired browser subject before each sync request, event subscription
and explicit remote command, including after a restart. A different account or a signed-out browser
locks Vault and pauses sync. Unlock explicitly to keep editing offline. In Settings, open REZICS Account, sign in with the
original account and return to Vault to retry. A revoked pairing requires fresh approval.
Disconnect remains available during a pause. Losing connectivity alone leaves the pairing intact.
[Workspace snapshots](../../browser/docs/workspace.md#optional-vault-snapshots) support one-time transfers and
optional read-only lists. Following a snapshot authorizes future destination changes on the same paired device.
Only a visible unlocked manager sends updates after sync. Stop following on Workspace Home to clear cached links.

Opening REZICS Account from the browser leaves the Vault document and locks an open vault in that tab.
Choose **Open Vault and sync settings** to enter Vault again. To diagnose same-tab routing in an
unpacked development browser, run `node apps/vault/acceptance/browser-account.mjs /absolute/path/to/chrome`
from the repository root. It follows the browser's Settings command into Account and back through
history with a temporary offline profile.

## Run on a phone

Follow [Tauri’s mobile prerequisites](https://v2.tauri.app/start/prerequisites/) for the target.
Run the matching initialization command above once per checkout. Tauri keeps generated projects under
`src-tauri/gen/` outside Git. Run `bun run mobile:icons` after initialization to apply the
[Vault mark](../../packages/ui/brand/vault.svg) to the generated projects. Android also uses the
[monochrome artwork](../../packages/ui/brand/vault-mono.svg) for themed icons. The Rust shell packages the built
frontend, runs custody locally and stores encrypted records in `vault.sqlite3` under the app’s private
data directory.

- **Android** needs a JDK, Android SDK tools, a side-by-side NDK, `JAVA_HOME`, `ANDROID_HOME` and
  `NDK_HOME`. Install Android SDK platforms 36 and 37 and build tools 36 and 37. The app compiles against
  37 and its current Tauri plugins compile against 36. Install the Android Rust targets with
  `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`.
  Use a current Android System WebView. Package with `bun run tauri android build` and configure
  [Android signing](https://v2.tauri.app/distribute/sign/android/) for release installs. The
  [emulator walk](../../docs/goals/vault.capabilities.md#android-emulator) uses the command line.
- **iOS** needs macOS, Xcode, CocoaPods and
  `rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios`.
  Set `APPLE_DEVELOPMENT_TEAM` for device signing and configure provisioning in Xcode.
  Package with `bun run tauri ios build`.

For [development on a physical phone](https://v2.tauri.app/develop/), use a trusted network and
`bun run tauri android dev --host` or `bun run tauri ios dev --host`. Allow local network access on iOS.
Vite listens on the address Tauri selects through `TAURI_DEV_HOST` and uses TCP port 1470 for the app and
live updates. Use synthetic data during development.

Check a packaged installation with the development server stopped. Create a sample vault offline, quit,
reopen and unlock it. Export an encrypted backup through the system file picker to a destination outside
the app and import it on an empty installation. Check the saved item and its history.

When changing Android phones, sync first or take an encrypted export and keep the master password
or recovery code. Vault excludes the paired installation from Android backup and phone transfer.
Connect a fresh installation to the server or import the export on the new phone. Verify your
latest edits before removing the original copy. Each device requires its own approval to sync.

For pairing, use a trusted HTTPS sync endpoint reachable from the phone. Include the app’s exact origin
in the server’s `VAULT_ORIGINS` list (`http://tauri.localhost` on Android and `tauri://localhost` on iOS).
Copy the code from Vault, check the approval site in the system browser, enter the code and approve the
device. Switch back to Vault to finish pairing. The app checks again when it becomes visible or gets
back online. **Start again** keeps the chosen server if the code expires or you cancel at the provider.

On a short app switch Vault covers the screen and hides revealed passwords when the host signals
suspension. An open editor keeps its draft while the app remains unlocked and running. Locking or
closing the app discards unsaved changes. Save before switching apps. Vault also covers the Android
window when it loses focus. On Android 13 and later it asks the system to use a placeholder for
saved Overview previews. You can still take a screenshot manually. Other platforms may capture
the screen before Vault receives the suspension signal.

## When an edit is interrupted

After four idle minutes, the editor warns that Vault is about to lock. Keep editing or
save before the five-minute limit. Locking clears the draft. Unlock the same profile
and check the saved item before starting again, especially if you already changed a
password on a website. For a browser login, open Vault again from the original site.
A new request and confirmation are required. The warning does not extend website access.

## Device lock

For independent protection choose **Use my device lock** to create a profile without a master password. Complete the
platform prompts to create the local key and verify it can reopen the same profile. Keep the
**RV1-** code outside Vault. You need it to restore a device-only export. Local unlock, editing,
backup and recovery work without a network or an account.

| Installation | Device lock requirements |
| --- | --- |
| Web | A secure origin, platform user verification, [WebAuthn PRF](https://www.w3.org/TR/webauthn-3/#prf-extension) and a separate nonexportable key stored in IndexedDB. The Vault credential is separate from Account sign-in. |
| Android | Android 11 or later, a secure lock and hardware-backed Keystore with [authentication on each use](https://developer.android.com/identity/sign-in/biometric-auth#auth-per-use-keys). |
| iOS | A device passcode and a device-only Keychain item gated by user presence. |
| macOS | A signed app with access to its [data protection Keychain](https://developer.apple.com/documentation/technotes/tn3137-on-mac-keychains) and system user verification. |
| Windows | Windows 11, an MSVC build with the desktop [Windows Hello interface](https://learn.microsoft.com/windows/win32/api/userconsentverifierinterop/nn-userconsentverifierinterop-iuserconsentverifierinterop), configured Hello and the TPM Platform Crypto Provider. Vault checks Hello before each use. The TPM encrypts the local key. |
| Linux | Connect one biometric FIDO2 authenticator with built-in verification, credential protection and hmac-secret. Enroll a fingerprint first. Install fido2-tools and secret-tool under /usr/bin and run Secret Service. Touch the sensor for each verification. |

If the platform cannot protect and reopen the key, choose **Use a separate master password**.
Removing local browser data, resetting a device passcode, removing the Vault credential or losing
the Linux authenticator can prevent device unlock. A copied login passkey cannot replace this key.

When the paired browser opens under the same signed-in account it can start local verification
immediately. Explicit lock and idle timeout require a new unlock action. In the browser, both manual lock
buttons lock every open Vault tab in that browser profile, cancel pending login reviews and
discard unsaved edits. Each tab unlocks separately. Closing a tab or reaching its idle deadline
leaves other tabs alone. A browser may hide a page
without identifying whether the device locked, so Vault locks a device-protected profile on hide.
Native clients also listen for system lock events. On Linux this requires dbus-monitor and a
desktop exposing the freedesktop or GNOME screen saver signal. Lock manually before stepping away
when your host does not report screen lock.

## Use and recover a vault

1. For local or independent protection, create a profile. Save the **RV1-** recovery code away from this device and your backups.
   Confirm the full code for account setup or the last four characters for local setup. Use **Show code again** if you need to
   correct the copy. After confirmation you cannot display the code again. If account setup fails
   after this check, retry or keep the local copy and reconnect from Settings. A mismatch must
   be corrected before either option becomes available.
   Create a vault. Check its name before storing the separate **DV1-** destruction code.
   This code authorizes permanent erasure of that vault and cannot unlock it.
   Lock from the header when leaving. Vault also locks after five minutes without interaction.
2. Add items. Use [folders and tags](#organize-a-vault) or link related items. For an authenticator, enter the Base32
   key manually or choose **Import setup link** and paste an `otpauth://totp/` link. Review the account,
   issuer, algorithm, digits and period locally before saving. Treat the link like a password. Store
   recovery codes one per line and mark each used code. The count tracks the codes you have
   marked in Vault. Request replacements from the service when you run out.
   For an **Attachment**, choose a file below the title. On another item, use **Attach file**.
   Review the full filename and size. Canceling the picker keeps your selection. **Undo replacement**
   returns to the saved file. An attachment item needs a file, while other items let you remove
   the file and keep the item. Changes take effect on **Save**.
   Keep private keys separate from certificate chains. Exported attachments and copied values are plaintext.
   **Save decrypted file** creates a copy that remains readable after Vault locks. In REZICS Browser,
   choose a private destination and use a new name to keep an existing file. Vault checks the saved
   bytes when the system save picker is available. If verification fails, check for a partial file
   before retrying. With a browser download, check the download list for the result.
3. Open **Settings** to export an encrypted backup containing history. Choose a destination in the
   file picker or find the JSON file in browser downloads if the picker is unavailable. Keep it outside
   the app for [offline recovery](#recover-access). **Remove local copy** deletes unsynced work on this installation.
4. For hosted independent protection, open **Independent vaults** and check the signed-in
   account before connecting. On a new device pair that same profile and unlock locally.
   On other clients, enter the trusted API origin under **Settings**. Open the approval site and
   enter the 12 characters shown on your device before the displayed expiry time. Check the server
   and account before approving. Never approve someone else's code. To pair another empty installation,
   choose **Connect to a server** on the opening screen, then unlock locally. Interrupted uploads retry automatically. Downloads resume from
   the last saved page after you reopen and unlock. Choose **Resume sync** to retry a failed first sync
   immediately. Changes in access can restart a download. The header shows pending changes, transfer
   progress for the current vault and manual sync. The API must admit the client origin.
   In **Settings** name each device, then check the name, ID and last connection before revoking access.
   Encrypted names are visible to your unlocked clients and in the history device filter. A revoked device
   can keep its offline copy. To reconnect it, approve a new pairing.
5. Open **Access and activity** (**Access** on narrow screens). Pick a previous recipient by the
   item they can access, or choose **Use recipient** on an existing share. Selecting a recipient
   clears the scope and permissions. For someone new, ask for their profile ID from **Settings**
   under **Profile and verification keys** on the same server. Choose **Use another profile**
   if you already have recipients.
   Choose one item or the entire vault and set the permissions. For similar items, check the site,
   username and folder. If those details also match, compare the reference with **Version details**
   in **All items**. Hover or focus for the full value, or press to copy it.
   Choose **Review access** and compare the profile and both public keys with the recipient over
   a separate channel. Editing and earlier versions are independent choices. If the item changes during
   review, close and review it again. Check the result under **People with access**. Verify the
   recipient before revoking a share. Revocation stops future delivery for that share.
   A separate share can still provide access.
   When a grant changes, unrelated edits continue syncing. Choose **Recover unpublished edits**
   to copy blocked edits and their dependent drafts into a new private vault.
6. Under **Conflicts**, review each version and merge from a selected version or keep a deletion.
   If another edit arrives while you type, review the versions below your draft. **Keep new versions
   separate** saves your draft alongside later changes. **Merge all current versions** replaces the
   reviewed versions with your draft. A further edit asks you to choose again. **History**
   filters commits by item, author and device. Choose a commit or local time. The time stays fixed as
   offline edits get their server timestamps. Compare the complete vault at
   that point with the current state, including trash. Choose **Restore individual fields** to
   keep a newer title while bringing back earlier notes or a file. Review the proposed changes
   and current recipients before restoring items or a whole vault. Newly added readers can
   receive an old value. Whole-vault restore keeps newer items unless you include them.
   **Undo** applies to a single operation and preserves later changes. Both create new history.
7. When moving a login to Trash, review the listed methods. You can return methods moved in
   the same operation along with the login. A removed passkey needs a new registration.
   Recovery codes already marked used stay used. Vault cannot roll back changes at a website.
   Permanent erasure of a superseded version, item or vault needs the owner's destruction code.
   Other copies and exports can survive.
   See the server guide for backup custody and recovery.

## Recover access

For account vaults sign in to your original REZICS Account and choose **Open account vaults**.
Recover the account first if needed. Use the backup password to restore an encrypted export offline.

**Lost all devices with independent protection?** On an empty installation, choose **Recover synced Vault**.
Enter your original Vault server URL. Follow **Continue in browser** and approve this device
with the same REZICS Account you used for sync. If you cannot sign in, recover your original
account first. Return to the approval page and check the account and server. If the approval code expired, choose **Start again** in Vault. Self-hosted deployments
use their configured sign-in provider.

Only enter the 12-character device verification code on the approval page. Email recovery cannot unlock independent profiles. Return to the Vault app, enter your saved **RV1-** recovery
code and choose a new device lock or separate master password. Vault checks the code locally and downloads the latest synced
items. If interrupted, choose **Resume sync**. Check your items and revoke lost devices in **Settings**.
Changes that never reached the server require a local copy or backup containing them.

**Still have the locked profile?** Choose **Use a recovery code** on the lock screen, enter the
**RV1-** code and set up a new device lock or separate master password. This works offline. A connected profile publishes
the change on sync. Your recovery code stays the same.

**Have an encrypted backup?** Choose **Import backup** on an empty installation and select the file.
Vault first checks the file format. If it looks incomplete, let the download finish or select another
copy. Changing files clears the unlock fields. Only the full import verifies and restores the contents.
For independent protection choose **Use a recovery code** and set up a device lock or separate password for the restored
copy. An archive made with a password can also be opened using the password from that export.
Both paths work offline. The original file is unchanged. Reconnect in **Settings** to resume sync.

Without a working device, an applicable password, an independent recovery code or an authorized
recovery contact, independent vault contents cannot be recovered.

## Trusted devices

1. On a synced installation you control, open **Settings → Trusted recovery devices → Trust this device**.
   Confirm with the device lock. For a password-only installation, confirm the master password
   and set a separate approval passphrase of at least 12 characters. The original publisher may
   enroll. Another device needs explicit permission during transfer or proof from the RV1 code.
2. On a new or locked device, choose **Ask a trusted device** and approve the original account
   in the browser. Keep the Vault screen showing the **Comparison code** open. That code belongs
   in the other Vault app, never on a website or in a message.
3. On the enrolled device open **Review recovery request**. If locked, you can use **Unlock with
   this trusted device**, approve your original account again and enter its approval passphrase.
   Check the requesting installation and expiry. Expand the device name to compare exact device IDs
   when the name is unknown or ambiguous. Type the comparison code directly from that
   screen and confirm locally. To let the recipient enroll as an approver, explicitly select that
   permission. Leave it off for a reader. Deny unfamiliar requests.
4. Within ten minutes choose device unlock or open until Vault locks. The second choice retains
   encrypted data but no reusable key. Password reset requests require a new master password. If delivery was interrupted
   during the reset, try the new password before starting again. Check the synced data and local edits.
   Remove lost devices in **Settings**. **Remove trust** turns off recovery authority for one installation.

If you chose an [emergency contact](EMERGENCY.md), they can request the access you previously confirmed.
Keep checking notices in Vault during the waiting period. No one can provision these paths after all
your keys and usable copies have been lost.

## Make and check an offline backup

1. Unlock Vault and choose **Settings** → **Backups**. Check the profile. **Export backup** covers
   every local vault, attachments, history and unsent edits. Device-only setup keys, the local
   nickname, site exceptions and device pairing stay behind. Arrange another sign-in method for
   accounts with device-only codes.
2. Save the suggested JSON file outside the device. Keep older copies until the new one is checked.
   Keep the independent RV1 code separately. A backup created with a password can be opened
   with the password used when making it.
3. Choose **Check backup**, select the saved file and choose **Check file**. The open profile checks
   the file offline without importing it. Review the vault count, any isolated edits and the
   available recovery method. If the file belongs to a different profile, open that profile.
   If verification fails, keep the original, try another copy or export again to a new file.
4. The check cannot tell you whether recent changes are missing or whether your unlock method works.
   Before removing the only working installation, try **Import backup** on a fresh one. Check the
   restored items, lock Vault and confirm that you can reopen it. Reconnect sync and schedule
   backups separately if needed.

## Automatic encrypted backups

Under **Settings** choose an hourly, six-hour, daily or weekly **Backup interval**. Daily is the default.
Select **Choose folder and enable** to save the first copy. Use a private folder outside Vault,
including a mounted NAS or a folder maintained by a sync provider. Keep the password or recovery
code separately. Each copy contains all locally available vaults and history, including unpublished
edits. As with **Export backup**, restore the JSON file with **Import backup** on an empty installation.

This schedule starts off on each installation. It runs independently of Vault sync while the
manager is open, visible and unlocked. An overdue backup runs once on return or unlock.
**Back up now** starts a new interval. **Turn off automatic backups** removes the local schedule.
If another window changes the schedule or saves a copy while you choose a folder, Vault
shows the current settings and skips the stale request. Review them before choosing again.
Canceling or failing to open the picker leaves the existing schedule in place.

After you select a different folder, Vault stops writing to the previous one. If the first
save fails, the schedule shows the last confirmed time before the change. Keep that earlier
file, check access to the selected folder and retry. A failed selection offers another folder
choice. A failed write offers a retry in the selected folder.

Earlier files remain in the folder, including after password changes or permanent erasure.
Manage retention and free space there. Periodically test an import on an empty installation.

- The desktop app stores the selected folder and schedule locally. It flushes a temporary file
  in that directory and publishes a new dated JSON file without replacing an earlier version.
- Browsers and extension pages with a directory picker, IndexedDB and Web Locks can remember a
  directory handle. Vault closes the write and reads it back before reporting success. An
  interrupted browser write can leave an empty file. Choose a completed copy for recovery.
- On Android, select a directory in the [system file picker](https://developer.android.com/training/data-storage/shared/documents-files)
  and allow access. Vault retains a grant for this folder. The provider must let Vault create,
  read back and rename a file. A private subfolder in Documents is a good starting point.
- On iOS, select a folder outside Vault in Files. Vault saves a
  [directory bookmark](https://developer.apple.com/documentation/uikit/providing-access-to-directories)
  and opens it only while saving. Choose a provider that supports writing and moving files.

Both phone apps use the same foreground schedule as desktop. For manual and automatic exports,
leave room on the computer or phone for a temporary encrypted copy in addition to the destination file.
On interruption, ignore unfinished `.part` files in the chosen folder.
If the device, browser or provider cannot retain access or publish a completed copy, choose
another destination or use **Export backup** each time.

**Review automatic backups** opens the schedule after a failure. Check the last successful save,
reconnect an unavailable drive or free space, then retry. Vault checks again after five minutes
while active. If folder access expires, use **Choose folder again**. Scheduled
work never opens a picker. A successful local save cannot confirm that a separate sync provider
uploaded the file or that a network drive will retain it.

## Switch protection methods

Use **Settings → Remove master password** and confirm the password and your saved RV1 code.
Complete both local verification steps before leaving Vault. The change keeps the profile,
recovery code, history and pending edits. A connected profile publishes it conditionally. If
another installation still needs its password, use **Review Vault protection** there to enroll a
device key before adopting the change. Older exports retain their original unlock methods.

Choose **Add a separate master password** to add password access while retaining this installation’s
device unlock. A change made concurrently elsewhere requires a new review before publication.

## Change a master password

Choose **Settings** and **Change master password**. The new password works here immediately.
Other devices switch when they sync. Keep the password used for each older backup or its recovery code.

- **Changed it elsewhere?** An offline device can still use its last password. After a cold start,
  choose **Changed your password on another device?** on the lock screen to use the new one.
  Approve this device again using your original account, then enter the synced password. Canceling
  leaves the local copy intact. If you have a pending password change here, unlock with this
  device's password or use your recovery code first.
- **Changed it on two devices?** Items can still sync. Choose **Review master password** while
  connected. Enter the synced password to use it here. To use this device's password everywhere,
  confirm the synced password or recovery code, then enter this device's password. If either
  version changes during review, choose again.

## Hosted Web

Build the same Web app and run `bun apps/vault/host/server.ts` behind an HTTPS proxy on a dedicated
origin. Forward only this host to port 8080. Exclude query strings, request bodies, authorization and
cookies from logs. Limit login, callback and pairing traffic. Keep one instance for the closed beta.
A restart loses short browser sessions and pending browser sign-ins. It preserves paired devices.

Set the bare HTTPS origins `VAULT_ORIGIN` (this app), `AUTH_ISSUER` and `VAULT_SYNC_ORIGIN`.
Register `rezics-vault-web` with Account using the public key corresponding to `VAULT_CLIENT_KEY`
(a private P-256 JWK with kid). Use the exact callback `/auth/callback`. Configure
`VAULT_ACCESS_ORIGIN` and `VAULT_SESSION_ORIGIN` on the private network. Set three different random
32-byte base64url values. Share `VAULT_ACCESS_SECRET` with Platform and Sync, `VAULT_SESSION_SECRET`
with Account and Sync and `VAULT_PAIRING_SECRET` only with Sync. Use this app's origin as Sync's
`VAULT_WEBSITE` and include it in `VAULT_ORIGINS`. See [hosted pairing](../../services/vault/identity.md#rezics-account)
for the private addresses, deployment order and revocation behavior.

Choose **Manage or switch REZICS account** from the lock screen, pairing page or sync settings.
Switching or signing out of Vault ends hosted sync for devices connected through that Account
login. Signing out leaves other products signed in. For 30 days this browser waits for an explicit
sign-in before starting SSO again. Use **Manage sessions and devices** to revoke a different login
or sign out everywhere. Switching accounts does not unlock an existing local profile.

Every online shell and approval checks the current grant and native Account session. The approval form posts
the device code to the same origin. The service worker only falls back to a previously installed shell
on a network failure. Revocation cannot withdraw an offline copy. Keep local export available.
