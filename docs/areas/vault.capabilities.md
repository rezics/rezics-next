# Vault capability acceptance

Use [Vault’s acceptance criteria](vault.md) and [product contract](../capabilities/vault.md).
For release checks, use the [source archive](../../apps/vault/scripts/source.sh) for the candidate revision.
For an isolated candidate, use synthetic credentials, a fresh database and v3 clients.
Keep live accounts, provider storage and production databases outside local walks.
[Hosted approval](#hosted-approval) and [device qualification](#remaining-qualification)
require separate evidence.

## Account access and independent protection

1. Open hosted Web with a current grant. Save to Personal without another credential. On
   another installation recover the same profile through Account. Exercise simultaneous first
   opens, an interrupted key release, a replay, a different browser subject, a denied Account
   review and sign-out with multiple devices.
2. Under the same account create an independent profile. Verify that account recovery alone,
   managed recipient keys and an export from the other domain cannot open it. Test the
   independent recovery code, cold offline reopen, isolated queues, switching and revocation.
3. On supported native devices disconnect with and without explicit offline enrollment.
   Observe the temporary screen-lock option disappear only in the first case. Check revocation
   after reconnect and verify that an unavailable hardware store leaves sign-in working.
4. [Qualify website credentials](../../apps/vault/PROVIDERS.md#qualification) with signed
   clients and two devices. Check the relying party’s result independently of the picker.

## Credential history and organization

Save a login with a password and authenticator, add a passkey, then share only the password.
Inspect the recipient's directory, history and exported copy for accidental sibling access.
Organize a read-only share privately. Change two unrelated tags offline and create a competing
move. Repair the location without losing either membership or generating a password revision.

Rotate the password and change the account notes many times. The prior password should be one
step away. Preview a notes-only restore, add a new recipient before submission, then add one
while a second restore is offline. Inspect blocked edits, re-review recipients and confirm the
new notes revision retained the current file, password and passkey. Compare a date between
commits, undo one operation and recover a group from Trash. No method deleted in a different
operation, retired passkey, consumed code or erased file may reappear.

## Independent device access

Check first creation, returning autofill, offline relaunch, explicit lock, sign-out and account switch.
Approve one laptop for Account alone and one for Vault. Verify no self-promotion, no transfer after
denial or expiry and no sync with a copied session alone. Exercise interrupted protection changes,
stale offline writers, recovery with RV1, takeover, local-only codes and loss of all decryption paths.
Check native platform protection separately from Web PRF and unsupported-client behavior.

## Indexed storage and Authenticator

- In [Storybook](../../apps/vault/src/stories/overview.mdx) open Studio tools and follow its code
  count to Authenticator. Review nested folders, shared read-only accounts, competing setups, the
  empty page and pagination. Check both embedded and standalone accounts in the
  [offline browser walk](../../apps/vault/acceptance/vault.mjs).
- Save device-only codes both on a login and as a standalone item. Edit the login from another
  installation and confirm the first installation can still generate codes. After sync, sharing,
  device transfer and [portable restore](../../packages/vault/tests/local-otp.test.ts), confirm
  the account and code settings appear without a usable setup key. Check that switching off
  device-only storage requires fresh entry and warns about prior synced copies.
- The [projection case](../../packages/vault/tests/projection.test.ts) records reads on reopen,
  history paging and detail access. The [storage cases](../../packages/vault/tests/storage.test.ts)
  cover interruption and a competing editor. Measure first indexing and warm unlock separately.
  Hold the active set fixed when varying history size. Record peak and steady memory separately.
- Exercise an [interrupted object transfer](../../apps/vault/acceptance/transfer.mjs), an empty
  attachment and the last partial chunk in the [offline file walk](../../apps/vault/acceptance/files.mjs).
  Confirm isolated grants, erasure and recovery from a portable archive on the target host.
  Browser downloads without a writable file handle can require a full browser-managed Blob.

## Reproduce the candidate

The independent [Vault Storybook](../../apps/vault/development.md#explore-vault-in-storybook)
shows the manager with synthetic device, conflict, sharing and history states. It exercises
UI choices in memory. Device sync and persistence evidence comes from the client walks below.

Use [the client build instructions](../../apps/vault/README.md) and the root lockfile. The browser
walks use Node 24+, Bun and Playwright Chromium. Install Playwright's Chromium or point
`VAULT_CHROMIUM` at a compatible full Chromium executable. Use a non-root Linux account with
PostgreSQL 15+ server and client tools on PATH, including `initdb`, `pg_ctl`, `psql`, `createdb`,
`pg_dump` and `pg_restore`. Use a short checkout path for Unix domain sockets. The certificate
and OpenID Connect walks use OpenSSL to generate short-lived test chains. The extension walk runs Chromium with
Python 3, Xvfb, xauth, X11 and XTest on an isolated display.
For the [cross-browser walk](../../apps/vault/acceptance/browsers.mjs) install the Firefox
and WebKit builds for the locked Playwright version. Run
`node apps/vault/node_modules/playwright/cli.js install firefox webkit` from the root.
The walk changes a Firefox preference only inside its disposable profile.

Build once from the repository root with `bun run --cwd apps/vault build`.
Run `bun run --cwd apps/vault <script>` for each affected
[client script](../../apps/vault/package.json).

| Area | Scripts |
| --- | --- |
| Local storage, browser engines and certificates | `acceptance`, `acceptance:browsers`, `acceptance:certificate` |
| Device approval and hosted Web | `acceptance:oidc`, `acceptance:account`, `acceptance:hosted` |
| Live delivery, reconnect and concurrency | `acceptance:events`, `acceptance:resume`, `acceptance:concurrent` |
| Files, history and sharing | `acceptance:transfer`, `acceptance:files`, `acceptance:history`, `acceptance:team` |
| Recovery and independent copies | `acceptance:password`, `acceptance:recovery`, `acceptance:emergency`, `acceptance:backups` |
| Chromium extension | `build:extension`, then `acceptance:extension` and `acceptance:extension-sync` |

The [fixture](../../apps/vault/acceptance/fixture.mjs) serves the built client over loopback, starts
the real Vault service with an isolated PostgreSQL cluster and a separate journal, and uses the
approval API for ordinary sync cases. The OIDC case supplies its own issuer. Browser clients use
independent storage.

### Desktop clients

```sh
cargo build --manifest-path apps/vault/src-tauri/Cargo.toml --locked --features custom-protocol
bun run --cwd apps/vault acceptance:linux
bun run --cwd apps/vault acceptance:desktop-sync
```

The Linux walk uses the Tauri debug executable with embedded frontend assets. It requires
WebKitGTK, a private D-Bus session, Xvfb with xauth, the AT-SPI registry, Python with PyGObject,
X11 and XTest. It creates a private desktop and home directory and removes them on exit.
The desktop sync walk stops and starts only the fixture's HTTP service. PostgreSQL keeps
the same disposable database throughout the outage.

To check native backup, create a vault and edit both the title and secret of one login.
Use **Export backup** and the GTK Save File dialog. Open another installation with an empty home
and choose **Import backup** through Select File. Check all three history points and compare
the two login versions. Remove the fixture's export, restart the second installation and
unlock it again. Keep the two installations on separate SQLite files.

For the Windows x64 cross-build on Linux, use the MinGW-w64 GCC with its C preprocessor, binutils, headers, CRT,
libgcc and winpthreads packages. Add the Rust target with `rustup target add x86_64-pc-windows-gnu`.
After the web build, run the following from the root.

```sh
CARGO_PROFILE_DEV_DEBUG=0 cargo build --manifest-path apps/vault/src-tauri/Cargo.toml \
  --locked --features custom-protocol --target x86_64-pc-windows-gnu --bin rezics-vault
```

The target's `debug` directory contains `rezics-vault.exe`. Place the matching
`build/webview2-com-sys-*/out/x64/WebView2Loader.dll` beside it and use a Windows system
with the WebView2 runtime installed.

### Android emulator

Use a disposable x86-64 emulator with an up-to-date Android System WebView and a fresh Vault
installation. The [Android walk](../../apps/vault/acceptance/android.mjs) checks the emulator
serial and the Android emulator property before starting the app. It uses a temporary reverse
port to the private fixture and a debuggable WebView. It leaves the synthetic profile in the
emulator. Delete the disposable emulator after the walk.

With the [mobile prerequisites](../../apps/vault/development.md#run-on-a-phone) and the emulator
running, set `VAULT_ANDROID_SERIAL` to its exact `emulator-N` serial. Use the port of its
ADB server for `ANDROID_ADB_SERVER_PORT` (default 5037). Run the following from the root.

```sh
rustup target add x86_64-linux-android aarch64-linux-android
bun run --cwd apps/vault tauri android init --ci --skip-targets-install
bun run --cwd apps/vault mobile:icons
CARGO_PROFILE_DEV_DEBUG=0 bun run --cwd apps/vault tauri android build --ci --apk --debug --target x86_64 aarch64
apk=apps/vault/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
adb -P "${ANDROID_ADB_SERVER_PORT:-5037}" -s "$VAULT_ANDROID_SERIAL" install "$apk"
bun run --cwd apps/vault acceptance:android
```

The fixture uses loopback HTTP. Keep the debug APK and synthetic data separate from live
accounts. Check that the manifest disables backup and that cloud and device transfer exclude
private data. Inspect both the live activity in Overview and the stored task snapshot.
Suspend with an editor open. Verify that secrets are covered, a brief switch preserves
the draft and the app can reopen offline after a cold start.

For the [phone transfer](../../apps/vault/acceptance/android-transfer.mjs), start two disposable
Android 15 emulators with English DocumentsUI and empty Downloads. Install the APK on both with
fresh app storage. Use the same private ADB server. Set `VAULT_ANDROID_SERIAL` to the first
serial and `VAULT_ANDROID_PEER` to the second. Run
`bun run --cwd apps/vault acceptance:android-transfer` from the root. The walk uses the Android
file pickers, copies the exported archive between the emulators via the fixture directory,
and leaves the test archive in both Downloads folders. Retire both emulators afterwards.

### Hosted approval

Build Vault Web and run `bun run --cwd apps/vault acceptance:account` for the [dedicated host](../../apps/vault/host/server.ts).
The [host case](../../apps/vault/acceptance/account.ts) uses synthetic issuer, Access and approval responses.
Run `bun run --cwd apps/vault acceptance:hosted` for [generation changes and writer handover](../../apps/vault/acceptance/hosted.mjs).
On the release candidate, use the real Account host with Main stopped. Exercise an uninvited account, switch
to an invited account, approve a real device, revoke access and retry the original session after regrant.
Verify that online navigation honors refusal and that an offline local profile remains exportable.

For Account approval, check the account and server after the Auth redirect. Reject a missing
CSRF token, an incorrect code and reuse of a successful code. Verify which device receives the
signed-in subject. With [self-hosted OIDC](../../apps/vault/acceptance/oidc.mjs), decline consent,
restart and approve. Interrupt the next device’s initial profile read. It should recover
the original secret without repeating ticket exchange.

## Boundaries and results

### Offline access

For a cold start, install the Web shell on a dedicated loopback origin with a persistent
browser profile. Wait for service worker activation, save a login, lock and exit the
whole browser. Stop the server. Reopen the same profile and origin offline, unlock and
reveal the original secret. A private window can lose its profile on close. Check the
installed extension and the desktop client independently, including edits in both
directions with the Web client.

At phone width, import a TOTP link, reject an issuer mismatch and check a known time
vector without page overflow. For [certificates](../../apps/vault/acceptance/certificate.mjs),
reject a bundle containing a private key, renew a DER leaf with a PEM chain and compare
fingerprints. Verify offline access to the linked key and original exported DER bytes.

### Synchronization, grants and deletion

- Stall the [event stream](../../apps/vault/acceptance/events.mjs) while requests still work.
  Confirm delivery of missed edits. [Reconnect](../../apps/vault/acceptance/resume.mjs) during
  a stalled read and check for a late hint during an unchanged read. Confirm a locked device
  can fetch changes and open them after disconnecting.
- [Race a write](../../apps/vault/acceptance/concurrent.mjs) against a paused upload and
  a deletion. Keep both heads until a merge references both. Drop a successful response,
  narrow a grant and retry. A rejected group leaves the server sequence unchanged.
  Recover blocked drafts privately, skip descendants of refused writes and deliver independent edits.
- Interrupt [history paging](../../apps/vault/acceptance/history.mjs). Resume from the committed
  cursor, deduplicate overlapping grants and advance across pages with no visible revisions.
  For a sparse grant inspect the query plan against visible positions in `vault_delivery`.
  Measure client behavior separately. Recheck a selected instant after an offline draft
  receives its server timestamp.
- [Revoke team access](../../apps/vault/acceptance/team.mjs) during an offline edit. A remaining
  read-only grant should disclose only its permitted revisions. Verify device labels are
  encrypted and a revoked client can no longer sync.
- Reject an ordinary password for destruction. Erase with the destruction code, restore a
  pre-erasure dump into a fresh database and verify the item exists before journal replay.
  Recover and restart. Check for residual payloads, envelopes, sessions and non-owner grants.
  Searching requests, stored rows and portable archives for fixture plaintext tests only
  the selected markers on those surfaces.

## Private recovery qualification

- [Recover a synced profile](../../apps/vault/acceptance/password.mjs) on a fresh installation
  with the original account approval and the saved code. Reject wrong credentials. Race a
  password change with an offline edit. After cancellation, check that the old password
  still opens the local copy. Exercise both choices of password and verify a cold reopen
  on peers. Separately recover an encrypted export offline using the code and a new password.
- [Approve a device and exercise takeover](../../apps/vault/acceptance/recovery.mjs).
  Reject incorrect comparison codes and passphrases, deny a request, approve another and
  revoke enrollment. Verify the contact uses a separate identity and that withdrawal stops sync.
  Restore a database from the waiting period. Before serving traffic, invalidate restored
  contact access, queued alerts, pending transfers and device enrollment.
- For [read-only emergency access](../../apps/vault/acceptance/emergency.mjs), check notices,
  premature claims, denial, cancellation, later edits and withdrawal alongside an ordinary
  share. Verify the actual interval separately. Advancing a fixture deadline only exercises
  release, and a loopback relay cannot establish provider mail delivery.
- [Automatic backup](../../apps/vault/acceptance/backups.mjs) substitutes a disposable browser
  directory at the picker. Verify readback, failed writes, permission loss, catch-up after
  restart, disabling and import of an unsynced edit. On signed mobile builds check picker
  cancellation, retained permission, withdrawal and an independent second copy. Confirm
  provider replication and retention separately.

## Remaining qualification

Independent browser contexts do not establish timing or reliability on different physical devices.
Measure update latency and interrupted catch-up on actual networks, including long histories and
suspended mobile apps. Check Overview, file pickers and manufacturer phone transfer on physical
ARM64 Android devices. Exercise iOS, macOS and native Windows, including their file dialogs.
Check screen readers and mobile Safari on physical devices. Check end-to-end approval with the target
deployment's browser, proxy, account provider and callbacks. Check production backup custody and
complete an independent security review before use with live credentials. These checks authorize
no public release or hosted deployment.
