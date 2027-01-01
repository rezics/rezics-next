# Build and run Vault clients

[Vault clients](README.md)

For a full checkout, start with [a client build](#run-a-client). For an isolated distribution
start with [the source archive](#build-from-a-source-archive). See [hosted Web](hosted-web.md) for
the dedicated Web origin, sync service and Account pairing.

## Run a client

Install Node.js and Bun, then run `bun install --frozen-lockfile` at the repository root.
The extension build and the Cargo build script render the [Vault mark](../../packages/ui/brand/vault.svg)
into the platform icon formats. Generated icons stay outside Git.

Install Rust with Cargo and run `rustup target add wasm32-unknown-unknown`.
The [Vault build](../../packages/vault/core/wasm.ts) installs the wasm-bindgen CLI locally on a cache miss.
It checks the CLI version against [Cargo.toml](../../packages/vault/core/Cargo.toml) before compiling the Rust module.
For a disconnected build, cache the dependencies and stage the trusted host executable at
`packages/vault/core/.temp/bindgen/<version>/bin/wasm-bindgen` (`.exe` on Windows).

Run these commands in `apps/vault`.

| Host               | Command                                                                                | Result                                                                             |
| ------------------ | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Web development    | `bun run dev`                                                                          | Local Vite server at `http://127.0.0.1:1470`                                       |
| Web distribution   | `bun run build`                                                                        | Static files in `dist/`                                                            |
| Chromium extension | `bun run build:extension`                                                              | Load `dist-extension/` as an unpacked extension. See [autofill](AUTOFILL.md).      |
| Desktop            | `bun run tauri dev` or `bun run tauri build`                                           | Tauri starts the frontend command and uses native Rust custody and SQLite storage. |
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

Use the [native commands](#run-a-client) from `apps/vault`. To host sync, start at the extracted root and
follow the [service guide](../../services/vault/README.md). The main website and hosted account
service require the full REZICS checkout.

## Explore Vault in Storybook

Open the [Vault guide](https://storybook.rezics.dev/vault/?path=/docs/overview--docs) or run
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

### Comparing entries in All items

Use **Items → Folders → Same login in different folders**. Two Client portal rows share
an account, host and shared folder. Their references agree for the first eight characters.
A third has a different shared folder. Choose the second row's tag button and file it in
your own North Quay Studio folder. Check the personal and shared paths independently.
Open the item and return. The [item guide](items.md#organize-a-vault) describes the visible choices.

#### What the reference interfaces show

The [KeePassXC interface guide](https://keepassxc.org/docs/KeePassXC_UserGuide#_interface_overview)
places groups, entries and a preview together. Its [entry model](https://github.com/keepassxreboot/keepassxc/blob/2.7.10/src/gui/entry/EntryModel.cpp#L134-L154)
can supply the parent group name or its full path alongside the title and username
([license](https://github.com/keepassxreboot/keepassxc/blob/2.7.10/COPYING)).
[Bitwarden's design notes](https://bitwarden.com/en-gb/blog/bitwarden-design-updating-the-web-vault-experience/)
describe showing ownership while browsing across vaults. Its [folder guide](https://bitwarden.com/help/folders/)
explains how one person can file a shared item privately. Its
[items table](https://github.com/bitwarden/clients/blob/6fdd01bf2bdcee11012e77942ebdff66062b3296/libs/vault/src/components/vault-items-table/vault-items-table.component.html#L225-L279)
has separate shared and personal folder columns with controls that filter the table
([license](https://github.com/bitwarden/clients/blob/6fdd01bf2bdcee11012e77942ebdff66062b3296/LICENSE.txt)).

#### How Vault uses these patterns

Keep the folder paths with the entry. Show the audience beside the vault in the item
details. Separate columns squeeze the account on a phone. Opening a folder from the
row would replace the results during comparison. Give personal filing its own button
and keep shared changes in details. The shortcut uses the visible summary and opens the
existing dialog without loading the full item.

Compare matching titles across the complete local result before taking each 50-row page.
A tie can span rows 50 and 51. Walk both visible folder paths for repeated titles. When
a tie remains or a query matches an item ID, compare prefixes across the result, including
other titles. Keep at least the characters the user entered through details and Organize.
For unique titles, resolve paths on the displayed page or for the selected item. This adds
no per-row item fetches. See [finding a displayed reference](../../docs/research/product-visits/finditem.md).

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
Review includes profile IDs with current write access to the vault or selected note. A change
to those editors before confirmation invalidates the review. To exercise this, choose between two
same-named snapshots with identical destinations and different editors. Check the IDs, follow one,
and import the other once. Only a revision to the followed note should replace the list on Home.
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
  [emulator walk](../../docs/areas/vault.capabilities.md#android-emulator) uses the command line.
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

## Storage and backup format

The [indexed store](../../packages/vault/src/storage.ts) and streaming JSON backups use version 3.
Use fresh client storage and a fresh service database together. An attachment version is stored
once across ordinary edits. Opening an indexed profile reads current summaries. Initial indexing
and recovery must validate the full set of delivered revisions.
