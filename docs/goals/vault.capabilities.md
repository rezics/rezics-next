# Vault capability acceptance

[Vault](../vault.md) owns product behavior. [The goal](vault.md) owns the requested outcomes.
These checks qualify an isolated private candidate with synthetic data. They do not contact a
deployed REZICS account, a hosted storage provider or a production database.

## Account access and independent protection

Use a fresh database and v3 clients. All prior receipts below are specific to their named
revisions. New storage, Account release, device verification, provider and restore paths require
qualification before distributing a candidate. The synthetic Storybook scenarios demonstrate
interaction only.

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

The indexed client, chunk protocol and v3 portable archive require new qualification. Earlier
transfer sizes, timings and receipts below describe their named revisions. They do not establish
performance or compatibility for this format.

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

The independent [Vault Storybook](../../apps/vault/README.md#explore-vault-in-storybook)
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

Run from the repository root, building each client once for the candidate.

```sh
bun run --cwd apps/vault build
bun run --cwd apps/vault acceptance
bun run --cwd apps/vault acceptance:browsers
bun run --cwd apps/vault acceptance:oidc
bun run --cwd apps/vault acceptance:events
bun run --cwd apps/vault acceptance:resume
bun run --cwd apps/vault acceptance:transfer
bun run --cwd apps/vault acceptance:history
bun run --cwd apps/vault acceptance:files
bun run --cwd apps/vault acceptance:concurrent
bun run --cwd apps/vault acceptance:password
bun run --cwd apps/vault acceptance:recovery
bun run --cwd apps/vault acceptance:emergency
bun run --cwd apps/vault acceptance:backups
bun run --cwd apps/vault acceptance:team
bun run --cwd apps/vault acceptance:certificate
bun run --cwd apps/vault build:extension
bun run --cwd apps/vault acceptance:extension
bun run --cwd apps/vault acceptance:extension-sync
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

With the [mobile prerequisites](../../apps/vault/README.md#run-on-a-phone) and the emulator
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

The private fixture uses loopback HTTP. Keep the debug APK and the synthetic data separate from
live accounts. The isolated build used Temurin 25, Android platforms 36 and 37, build tools 37, NDK
27.3.13750724, Gradle 9.9.2 and the Android 15 default x86-64 image with WebView 124.
The headless emulator used KVM with `-no-window -no-snapshot -gpu off -feature -Vulkan`.
The accelerated graphics modes crashed during boot on this host.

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

## Private recovery qualification

Use disposable profiles and storage. The [password walk](../../apps/vault/acceptance/password.mjs)
at `8b916815995a0` recovered the latest sync on a fresh device with an original account approval and
the saved code, including rejection of incorrect credentials. The [offline walk](../../apps/vault/acceptance/vault.mjs)
restored an encrypted export with the code, set a new password and reopened the local copy.
Pairing uses the isolated approval fixture. Real provider mail delivery was outside this exercise.

The [device and takeover walk](../../apps/vault/acceptance/recovery.mjs) at `79a10cfbc6f16`
reopened a locked enrolled installation, rejected incorrect comparison codes and approval passphrases,
denied a request, approved another, rewrapped a synced profile and revoked enrollment. A contact then
claimed a timed takeover, reset the owner password and connected through a separate installation
using the contact's own identity. Removing the arrangement stopped subsequent sync. A loopback relay
received owner alerts. A database restore from the waiting period invalidated the restored contact,
queued alerts, pending transfer and device enrollment before serving traffic.

The [read-only walk](../../apps/vault/acceptance/emergency.mjs) at the same revision checked offline
notices, cancellation, refusal, premature claim rejection, a concurrent ordinary item share,
superseded data, later edits and withdrawal. Both emergency walks check actual interval lengths
and move the disposable deadline into the past to exercise the release transaction.

The [automatic backup walk](../../apps/vault/acceptance/backups.mjs) at `8c872cd4d3b5a` substituted
a disposable browser directory at the picker boundary. File commits, readback, permission loss,
failed writes, restart, catch-up, disabling and import of an unsynced edit used the real client.
Provider replication and retention require separate evidence. On Android and iOS, check picker
cancellation, a retained grant after restart, permission withdrawal and a second independent copy.
The Android transfer walk covers a writable DocumentsUI folder. The Android folder plugin at
`8b916815995a0` compiled against API 36 with the Tauri bindings. Rust compiled for the x86-64 Android
emulator. Gradle dependency downloads timed out before packaging, so picker and restart behavior
remain unverified. iOS requires a signed Apple build.

At `79a10cfbc6f16` the Linux Tauri build created a local profile, confirmed the saved code,
restarted and unlocked in the isolated desktop session. The driver reads WebKit's section text for
the code. Native folder dialogs and physical devices remain separate checks. The web and Chromium
extension builds completed. The operator relay used no real mailbox or external service.

## Boundaries and results

Web, extension, Linux and Vault service source `e16cda2659353` completed the isolated journeys on
Linux x86-64 with PostgreSQL 18.3 and Playwright 1.66.1 using Chromium revision 1252. The
cross-client desktop walk used the same embedded executable and browser assets with the acceptance
driver at `338e923c9f5d9`. The isolated desktop reported accessibility socket path and desktop portal
warnings. File dialogs and external browser launch are outside these desktop walks.

The next private candidate at `8f862c527793e` used the same isolated environment. Browser sync and
recovery, OIDC, events, slow transfers, resumable history, team editing, Chromium autofill, Linux
restart and bidirectional desktop sync passed. The resume and extension sync drivers at
`641f16cd68b2b` ran against those same client and service builds. The mobile-sized page uses
injected document and WebView events. Playwright kept the tab active during an attempted browser
freeze, so the walk checks cancellation and replacement of the actual HTTP stream directly.

Private candidate `b6af25da95e2d` updated the service, web, extension and Linux client in that
environment. The same web and service builds also paired and exchanged edits with the earlier
`8f862c527793e` Linux executable, including a restart. The accessibility bus failed in a nested test
directory. Moving the temporary desktop home up to the ordinary fixture location allowed
the same binary to run.

Candidate `d0e8a94ea1f4a` updated the shared Rust and TypeScript client, web app, Chromium
extension and Linux executable. The isolated host used Node 26.8.2, Bun 1.5.0, Rust 1.98.1,
PostgreSQL 18.3 and Chromium revision 1252. The Linux build set `CARGO_PROFILE_DEV_DEBUG=0`.
The Vite bundler warned about React client directives. The extension sync walk passed on this
build, including the cold offline restart and live delivery of the next web edit. The browser
journey passed from offline backup through time-based restore and post-erasure recovery.

The Windows executable from `d0e8a94ea1f4a` cross-built with Rust 1.98.1, MinGW-w64 GCC
16.2.1 and binutils 2.46. Both PE files target x64. The WebView2 loader exports both functions
imported by the executable. Each desktop executable contained all 24 compressed assets. After
Brotli decompression 23 matched the web distribution byte for byte. The HTML matched after
normalizing whitespace between tags, doctype case, empty attributes and self-closing tags.
Windows evidence covers compilation and dependency inspection only.

Service candidate `166934ddbf288` used a fresh PostgreSQL 18.3 database and the same web
distribution from `d0e8a94ea1f4a`. Browser recovery, resumable history, attachment delivery
and team editing passed, including replay of an erasure from a database backup made on this
schema. The backup walk did not use a dump from a prior schema.

Web source `2946b1a3a0a36` and the extension with identical client sources at `b63dc465f7923`
used the service above. The host ran Chromium 157.0.8103.15, Firefox 162.0.1 and WebKit 27.2
through Playwright 1.66.1 on Linux. A private WebKit context advertised file system support
but rejected the origin directory with `UnknownError` in both the page and its worker.
The previous build stopped at the storage error. On first use the new client selected IndexedDB.
With a persistent profile WebKit selected SQLite. On `d35e614effab9`, Firefox also chose IndexedDB on first use with
`dom.fs.enabled` disabled. The extension sync walk passed with the updated web distribution.

The receipt service and web client at `d87791e020554` completed the history, attachment,
three-device, team, extension sync and browser recovery walks on Chromium 1252 with PostgreSQL
18.3. The previous web distribution at `2946b1a3a0a36` completed the same attachment journey
against both services. Its writer downloaded four history pages totaling 5,598,922 bytes on
each service. The newer writer requested zero pages. The comparison counts uncompressed
history bodies only. The schema stayed the same. Upgrade the service before updating clients.

Web and extension source `03d7877f40aa5` added the upload timeout adjustment. The service
inputs were unchanged. Attachment delivery and extension sync passed again. The slow transfer
walk at `8b7fa8ca31ee6` used those builds.

The [source archive](../../apps/vault/scripts/source.sh) at `c9cab774870bf` rebuilt both
distributions byte for byte from a clean extraction with Bun 1.5.0, Rust 1.98.1 and the
matching wasm-bindgen CLI. An earlier extraction included styles from dependencies and prior
output. Vault now excludes those directories explicitly. The Compose service from the archive
at `8e269248abe42` started on loopback and passed the backup and inventory checks below.
The service and protocol sources were identical in both archives.

The native candidate used the verified web files above. All 24 compressed assets appeared
in both the Linux and Windows x64 debug executables. After Brotli decompression all 23 assets
other than HTML matched byte for byte. HTML matched after normalizing doctype case, whitespace
between tags, empty crossorigin attributes and self-closing tags. The Windows loader matched
the x64 build output and exported both imported WebView2 functions. Windows did not run here.

The same web assets matched both Android native libraries using the same comparison.
The APK used OpenJDK 25, SDK platforms 36 and 37, Build Tools 36 and 37, the NDK and the
emulator configuration above. Its v2 debug signature verified and both packaged libraries
matched the build outputs. Use an empty installation. Its ephemeral signing certificate
differs from preview `03d7877f`. Preserve unsynced work in a verified encrypted backup
before removing an older installation. The emulator ran x86-64 only.

To check a cold offline start, serve the web distribution on a dedicated loopback origin.
In a new persistent profile wait for the service worker to activate, create a vault and a login,
lock and exit the entire browser. Stop the static server. Reopen the same profile offline, navigate
to the original URL, unlock and reveal the saved value. All three engines recovered the exact
synthetic secret using SQLite. Closing a private window can delete its profile.

The Linux driver starts its private bus inside Xvfb so activated GTK services see the display.
During startup and unlock, a WebKit repaint could invalidate a child between enumeration and
lookup. The driver rescans the accessibility tree on a missing node or bus error within the
original deadline. It performs each click once. Both final runs completed without display errors.

The Android debug APK at `23e146dd8fd64` used the same client sources as `d0e8a94ea1f4a`.
The build reused that verified web distribution with
`--config '{"build":{"beforeBuildCommand":null}}'`. The APK's v2 debug
signature verified. Both the arm64-v8a and x86_64 libraries matched their respective build
outputs byte for byte. Only x86_64 ran. The generated Android code reported deprecated APIs
and the Java compiler warned about Java 8 targets.

The packaged manifest had `allowBackup=false`. Its extraction rules excluded the app root,
files, databases and shared preferences from both cloud backup and device transfer. Neither
installed package reported `ALLOW_BACKUP`. Android 15 initially retained a real task snapshot.
After disabling snapshots, Overview could still display a live activity. With focus handling at
`fa223341e93e0`, switching directly from onboarding to Overview left its card blank. The current
editor walk separately checks the live cover and the stored snapshot.

The isolated Compose check built service `d87791e020554` from the private preview's self-host
directory, using its Dockerfile, Bun 1.5.0 and PostgreSQL 17. It used fresh volumes, synthetic
configuration and an ephemeral loopback port. Both containers became healthy. The API answered
`/health` and PostgreSQL reported the new `vault_delivery` index. The Compose backup command
decoded the dump, checked table inclusion and excluded pairing and session data. The dump and
inventory passed checksum verification. The browser recovery walk exercises an actual restore.

The [fixture](../../apps/vault/acceptance/fixture.mjs) serves the built client over loopback, starts
the real Vault service with an isolated PostgreSQL cluster and a separate journal, and uses the
approval API for ordinary sync cases. The OIDC case supplies its own issuer. Browser clients use
independent storage.
The [browser journey](../../apps/vault/acceptance/vault.mjs) follows one owner on two clients, a
pair of disconnected recovery copies and a separate recipient.

| User outcome | Evidence reached |
| --- | --- |
| Sync across browser engines | The [cross-browser walk](../../apps/vault/acceptance/browsers.mjs) at `b63dc465f7923` paired WebKit with Chromium, saved an offline edit in IndexedDB, reloaded and reconnected. Firefox edited another item offline and quit. Reopening Firefox without file system access kept its SQLite binding and reported an error. With access restored, Firefox received the intervening WebKit item and sent its pending edit to both peers. The service recorded five commits across three devices. |
| Dismiss the item editor by keyboard | On the earlier web build, Escape left focus on the document body in Chromium and Firefox. The cross-browser walk opens the editor with Enter and checks that Escape returns focus to New item on desktop Chromium and narrow WebKit. A separate Chromium axe-core 4.14.1 scan reported no violations across 16 states, including the two code screens, editor, small-screen details and locked view. |
| Keep working offline | After the shell is installed, create a profile, vault and login offline. Lock, reload and unlock. Reveal the original secret. Export from SQLite and recover into an empty profile with IndexedDB already selected using the recovery code. Export back to SQLite using the password. Reopen and check the secret on both copies. |
| Use an authenticator | At 390 CSS pixels, reject a mismatched issuer, import a TOTP link and observe the RFC 6238 SHA-1 example at 59 seconds without horizontal page overflow. |
| Renew a certificate | The [certificate walk](../../apps/vault/acceptance/certificate.mjs) rejects a bundle containing a private key, imports an expired DER leaf, links a key item, checks the displayed fingerprints and replaces the leaf with a PEM chain. Offline history preserves the key link and exports the original DER bytes. |
| Authorize with REZICS Account | Return from Auth to the Website approval page, check account and server, reject a missing CSRF token and a mistyped code, accept the formatted code, deliver the signed-in subject to the correct device and reject reuse. |
| Authorize with self-hosted OIDC | The [OIDC walk](../../apps/vault/acceptance/oidc.mjs) uses a loopback HTTPS issuer with a development login and in-memory adapter. Decline consent, restart, approve and publish. Interrupt the second device's first profile read. Recover the original secret with one approval and no repeated ticket exchange. |
| Notice a silent connection | The [event walk](../../apps/vault/acceptance/events.mjs) stalls the first event request while ordinary requests work. The missed edit arrived in 5.446 seconds, down from 26.538 seconds at `0bfbcf72a8514`. After reconnecting, six saves took 425–430 ms from clicking Save until the peer showed the item and the sender showed Synced. With an extra 80 ms before each REST request on both clients, another six took 922–973 ms. These are single-run loopback observations. |
| Switch networks | The [resume walk](../../apps/vault/acceptance/resume.mjs) counts one read on an unchanged sync, then holds the overview until a late hint arrives and observes the next automatic read. With another overview stalled, reconnecting replaced the stream and displayed the remote edit in 81 ms in one loopback run. |
| Return to an open editor | At 390 CSS pixels, signal suspension and verify the body and dialog are covered. A brief switch retains an edited title, remasks both secret controls and catches up. Advance the clock past five minutes and verify the locked screen before unlocking again. |
| Hold a time selection | Select the instant after an offline save, reconnect and verify that the same draft acquires a later server timestamp. The original time selection now shows the preceding commit. |
| Keep syncing through a password conflict | The [password walk](../../apps/vault/acceptance/password.mjs) at `01efc1612d2b7` used three separate Chromium profiles. After an offline change, the export omitted the previous password wrapper. Dropping the response to a successful password change caused no duplicate write. While two passwords differed, the clients exchanged queued items. A subsequent password change reset an open review. The verified synced password reopened the mobile-sized client offline. |
| Use an updated password after a cold start | A wrong account and an outdated password both failed. After canceling, the original password still opened the offline copy and its unpublished item. Fresh approval and the synced password delivered that item without creating a fourth device. |
| Publish the device password instead | A correct recovery code and incorrect device password left the synced version intact. Confirming both let two peers restart offline with the chosen password and read the original secret. The three clients shared six commits with distinct recorded times. The fixture found none of the synthetic passwords or recovery code in the browser request bodies or URLs. |
| Keep a slow transfer | The [transfer walk](../../apps/vault/acceptance/transfer.mjs) paced a changes page and a 768 KiB attachment upload separately. The proxy forwarded each encrypted body in three parts over 32 seconds. One download recovered the secret and one upload delivered the attachment to the peer. With the same upload delay the previous web distribution sent two upload requests. |
| Publish a backlog | With 80 ms added before each upload, the [history walk](../../apps/vault/acceptance/history.mjs) took 686 ms from the first upload to Synced for 66 edits in groups of 32, 32 and 2. The writer requested no changes pages. All commits had distinct recorded times and separate audit events. Dropping a later two-edit receipt recovered both edits from history without a second upload. |
| Keep uploaded files offline | In the [attachment walk](../../apps/vault/acceptance/files.mjs) the writer reopened offline and exported five commits with an empty queue. The IDs, sequences, actors, devices and recorded times matched PostgreSQL. A mobile-sized peer recovered all three files byte for byte. Its four pages used 1,400,625, 1,399,443, 2,797,543 and 1,311 bytes. An item-only reader got the last login in one page smaller than 8 KiB. |
| Preserve an intervening write | The [three-device walk](../../apps/vault/acceptance/concurrent.mjs) paused an upload after reading commit 7. A peer wrote commit 8 before the first writer resumed. The writer received the receipt for commit 9, fetched the intervening edit and both devices displayed the other device's item. |
| Review incoming edits | The [three-device walk](../../apps/vault/acceptance/concurrent.mjs) holds a draft open while two other clients edit offline. One reloads offline. Check three distinct versions, keep a late version separate during a partial merge, reset a pending decision on another device and merge all remaining versions into one head. |
| Resume a transfer | The [history walk](../../apps/vault/acceptance/history.mjs) cuts the second page of 66 commits. After reload the owner requests only the page after 64. For a member whose grant narrowed while disconnected, the client discards the partial transfer and retrieves only the vault name and latest item, commits 1 and 66, in a single request from zero. |
| Skip hidden history | A separate PostgreSQL fixture at `166934ddbf288` populated 100,000 one-revision commits with placeholder payloads and called the service's page reader directly. A current-only reader received 1, 97,500 and 100,000 together. The query plan read three positions through `vault_delivery`. An item reader with 65 revisions spaced 1,500 apart received 64 then one. Reading from 97,500 returned an empty page that advanced to 100,000. Overlapping grants yielded 67 distinct revisions in two pages. This measures query behavior only. |
| Reconcile devices | Pair a second client, edit offline, reload, then race a deletion. Both clients report the conflict. A merge leaves one head referencing both parents. Dropping a successful upload response still adds only one commit. |
| Review and restore | Select the exact millisecond of the second commit, inspect its historical title and restore the vault. A new commit records its source. The second client receives it. |
| Restore a selection | The [team walk](../../apps/vault/acceptance/team.mjs) grants editing with full history. The recipient compares a related item before and after deletion, restores just the linked login and leaves the related item in trash. |
| Keep an offline edit private | The owner revokes a whole-vault grant while the recipient edits offline. An overlapping item grant retains one read-only version. Recover the edit to the recipient’s own vault and check the original vault head and recipient list. |
| Keep independent work moving | Drop a successful write response. Narrow the history grant after an owner edit. A later refusal rolls back the group including an earlier unrelated edit. Observe the unchanged server sequence before retrying. Verify the hidden receipt, two independent writes, one denied draft and no attempt to upload its child. Recover only the two blocked drafts privately. |
| Share privately | Withhold the recipient's event stream and fetch the grant manually. The recipient sees only the current item and one historical point, has no edit control, then receives a future revision. Revocation removes that replica and leaves sync active. |
| Keep a locked client current | Observe a successful changes response while locked. Disconnect networking before unlocking and read the newly delivered item. |
| Identify and revoke a device | Name the second device, see its name on the first client and inspect the database for an encrypted label. Revoke it, approve a fresh pairing and confirm the prior ID stays revoked. |
| Separate destruction from sign-in | An ordinary password fails to erase an item. Its destruction code removes the item's ciphertext and both clients lose the live item. |
| Recover without reviving secrets | Restore a pre-erasure dump into a new database. Verify the item and grant exist before journal replay. Run recovery, restart and verify the erased payload, extra envelopes, sessions and non-owner grants are absent. |
| Check disclosure | Inspect outgoing request bodies, the portable archive and stored profile and revision rows for specific fixture plaintext markers. This check covers only those markers and surfaces. |
| Open the Chromium extension | The [extension walk](../../apps/vault/acceptance/extension.mjs) loads the unpacked extension and its worker, creates a profile offline and reopens it. With synthetic HTTPS forms served in memory, the keyboard shortcut excludes another origin. Reloading cancels confirmation. A fresh confirmation fills the chosen login without submitting. |
| Sync the extension | The [extension sync walk](../../apps/vault/acceptance/extension-sync.mjs) reopens the installed web app offline, then exchanges a credential with the extension. Quit Chromium, change the credential on the web, reopen the extension offline and reconnect. Verify catch-up and another live edit, with one current item across two devices. |
| Open the Linux client | The [desktop walk](../../apps/vault/acceptance/desktop.sh) creates a local profile, exits, launches the executable again, unlocks and locks the profile. |
| Move a local vault between Linux installations | On `b6af25da95e2d`, GTK saved and reopened the same 4,487-byte encrypted archive. None of the fixture password, vault name, login titles or secrets appeared in plaintext. The second installation recovered three local commits and both versions. With the export removed, it restarted locked, unlocked and retained the history. Both file dialogs worked despite a document portal mount warning. |
| Sync between WebKitGTK and Chromium | The [desktop sync walk](../../apps/vault/acceptance/desktop-sync.mjs) at `51e9d10b345bb` paired Tauri, exchanged edits with Chromium and changed the password on Linux. With the service stopped, the desktop restarted, unlocked with the new password and saved two more items. Both were still pending after another restart. PostgreSQL held five commits during the outage and seven after both arrived in Chromium. Chromium then unlocked offline with the new password and displayed the original secret. |
| Return to the Android editor | The [Android walk](../../apps/vault/acceptance/android.mjs) at `23e146dd8fd64` paired a phone with a web profile. Direct Overview covered a revealed field, remasked it on return and retained the draft. After Home, Android reported `mIsRealSnapshot=false`. While the phone was away the web client changed that same item and added another. The phone retained the draft, showed the incoming revision with secrets masked and required a choice before merging. The web client received the merge and its parent was the reviewed web revision. |
| Restart Android offline | The [Android walk](../../apps/vault/acceptance/android.mjs) at `d9fa4dc92e53b` disconnected the stopped phone and saved a web item. After two offline starts and separate password changes, Android had three pending edits. Restoring the route delivered both sides' edits in 2,499 ms on loopback. The phone requested only the page after commit 5 and uploaded the three edits together. It kept syncing through password review. After another offline start the phone showed all ten commits. |
| Choose the phone's password | Confirm the synced password and phone password in the Android review. A tenth commit reached the web profile. With the web profile offline, lock and reopen it using the chosen Android password and read the third phone edit. |
| Move between Android installations | The [transfer walk](../../apps/vault/acceptance/android-transfer.mjs) using the receipt client exported through DocumentsUI, restored three commits on a second emulator offline and reopened them after restart. Fresh approval brought in a later edit without duplicating the archive. Across six alternating saves the other device showed the new item in 1,617, 2,244, 1,358, 1,506, 1,457 and 1,953 ms on loopback, measured from Save. |
| Keep the old phone's last edit | The first Android installation saved an offline change and stopped. The replacement changed the master password. After a cold start the first phone requested approval on its original server. The fixture approved its code while the app was behind the launcher. Unlocking with the new password delivered the queued edit once. The service retained the two original devices. The replacement revoked the first and published commit 12. |

## Remaining qualification

Independent browser contexts do not establish timing or reliability on different physical devices.
Measure update latency and interrupted catch-up on actual networks, including long histories and
suspended mobile apps. Check Overview, file pickers and manufacturer phone transfer on physical
ARM64 Android devices. Exercise iOS, macOS and native Windows, including their file dialogs.
Check screen readers and mobile Safari on physical devices. Check end-to-end approval with the target
deployment's browser, proxy, account provider and callbacks. Check production backup custody and
complete an independent security review before use with live credentials. No public release or hosted deployment is implied.
