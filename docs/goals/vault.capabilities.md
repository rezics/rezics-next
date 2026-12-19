# Vault capability acceptance

[Vault](../vault.md) owns product behavior. [The goal](vault.md) owns the requested outcomes.
These checks qualify an isolated private candidate with synthetic data. They do not contact a
deployed REZICS account, a hosted storage provider or a production database.

## Reproduce the candidate

Use [the client build instructions](../../apps/vault/README.md) and the root lockfile. The browser
walks use Node 24+, Bun and Playwright Chromium. Install Playwright's Chromium or point
`VAULT_CHROMIUM` at a compatible full Chromium executable. Use a non-root Linux account with
PostgreSQL 15+ server and client tools on PATH, including `initdb`, `pg_ctl`, `psql`, `createdb`,
`pg_dump` and `pg_restore`. Use a short checkout path for Unix domain sockets. The certificate
and OpenID Connect walks use OpenSSL to generate short-lived test chains. The extension walk runs Chromium with
Python 3, Xvfb, xauth, X11 and XTest on an isolated display.

Run from the repository root, building each client once for the candidate.

```sh
bun run --cwd apps/vault build
bun run --cwd apps/vault acceptance
bun run --cwd apps/vault acceptance:oidc
bun run --cwd apps/vault acceptance:events
bun run --cwd apps/vault acceptance:resume
bun run --cwd apps/vault acceptance:transfer
bun run --cwd apps/vault acceptance:history
bun run --cwd apps/vault acceptance:files
bun run --cwd apps/vault acceptance:concurrent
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

For the Windows x64 cross-build on Linux, use the MinGW-w64 GCC, binutils, headers, CRT,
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
bun run --cwd apps/vault tauri android build --ci --apk --debug --target x86_64 aarch64
apk=apps/vault/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
adb -P "${ANDROID_ADB_SERVER_PORT:-5037}" -s "$VAULT_ANDROID_SERIAL" install "$apk"
bun run --cwd apps/vault acceptance:android
```

The private fixture uses loopback HTTP. Keep the debug APK and the synthetic data separate from
live accounts. The isolated build used Temurin 25, Android platform and build tools 37, NDK
27.3.13750724, Gradle 9.9.2 and the Android 15 default x86-64 image with WebView 124.

### Website approval

The Website and Auth integration uses the placed Auth database lane. Run
`bun apps/web/scripts/check.ts --auth-binding-host --test-name-pattern=Vault` from the root with a
configured Web check host. The Vault app exposes this selection as `acceptance:account`.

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
the same binary to run. The Windows and Android evidence below predates
the grouped uploads, new stream deadline and open editor review.

Windows source `641811094fc14` cross-built with MinGW-w64 GCC 16.2.1 and binutils 2.46.
Before the change, the linker exceeded the PE ordinal limit while building the mobile library.
The output inspection confirmed x64 PE headers and the executable's WebView2 loader import.
This evidence covers compilation and dependency inspection only.

The Android debug build used source `5391a37875de1` with the same generated icon command as
`3ece9946b6fa4`. Android's package tools verified the debug signature and both arm64-v8a and
x86_64 native libraries. The emulator ran x86_64. The walk at `953d44f10a1c4` selects the new
WebView by process ID after a cold restart. Gradle reported plugin deprecations for Gradle 10.

The isolated Compose check built the same Vault service from its Dockerfile with Bun 1.5.0 and
PostgreSQL 17, fresh volumes, synthetic configuration and an ephemeral loopback port. Both containers
became healthy. The API answered `/health`. The Compose backup command decoded the dump and both files
matched the inventory. The separate browser recovery walk below exercises an actual restore.

The [account journey](../../apps/web/tests/support/vault-account.ts) at `a1fef31619635` passed in
the remote Website host environment. It uses the Website Worker, Auth issuer, session store, Vault
service and PostgreSQL, with a synthetic Access account. HTTP requests exercise the browser redirect
and form contract. A separate Chromium check of same-origin form submission found that
`no-referrer` produced a null Origin. The approval form uses `same-origin` and the host journey
checks that header.

The [fixture](../../apps/vault/acceptance/fixture.mjs) serves the built client over loopback, starts
the real Vault service with an isolated PostgreSQL cluster and a separate journal, and uses the
approval API for ordinary sync cases. The OIDC case supplies its own issuer. Browser clients use
independent storage.
The [browser journey](../../apps/vault/acceptance/vault.mjs) follows one owner on two clients, a
pair of disconnected recovery copies and a separate recipient.

| User outcome | Evidence reached |
| --- | --- |
| Keep working offline | After the shell is installed, create a profile, vault and login offline. Lock, reload and unlock. Reveal the original secret. Export from SQLite and recover into an empty profile with IndexedDB already selected using the recovery code. Export back to SQLite using the password. Reopen and check the secret on both copies. |
| Use an authenticator | At 390 CSS pixels, reject a mismatched issuer, import a TOTP link and observe the RFC 6238 SHA-1 example at 59 seconds without horizontal page overflow. |
| Renew a certificate | The [certificate walk](../../apps/vault/acceptance/certificate.mjs) rejects a bundle containing a private key, imports an expired DER leaf, links a key item, checks the displayed fingerprints and replaces the leaf with a PEM chain. Offline history preserves the key link and exports the original DER bytes. |
| Authorize with REZICS Account | Return from Auth to the Website approval page, check account and server, reject a missing CSRF token and a mistyped code, accept the formatted code, deliver the signed-in subject to the correct device and reject reuse. |
| Authorize with self-hosted OIDC | The [OIDC walk](../../apps/vault/acceptance/oidc.mjs) uses a loopback HTTPS issuer with a development login and in-memory adapter. Decline consent, restart, approve and publish. Interrupt the second device's first profile read. Recover the original secret with one approval and no repeated ticket exchange. |
| Notice a silent connection | The [event walk](../../apps/vault/acceptance/events.mjs) stalls the first event request while ordinary requests work. The missed edit arrived in 5.446 seconds, down from 26.538 seconds at `0bfbcf72a8514`. After reconnecting, six saves took 425–430 ms from clicking Save until the peer showed the item and the sender showed Synced. With an extra 80 ms before each REST request on both clients, another six took 922–973 ms. These are single-run loopback observations. |
| Switch networks | The [resume walk](../../apps/vault/acceptance/resume.mjs) counts one read on an unchanged sync, then holds the overview until a late hint arrives and observes the next automatic read. With another overview stalled, reconnecting replaced the stream and displayed the remote edit in 81 ms in one loopback run. |
| Return to an open editor | At 390 CSS pixels, signal suspension and verify the body and dialog are covered. A brief switch retains an edited title, remasks both secret controls and catches up. Advance the clock past five minutes and verify the locked screen before unlocking again. |
| Hold a time selection | Select the instant after an offline save, reconnect and verify that the same draft acquires a later server timestamp. The original time selection now shows the preceding commit. |
| Keep a slow download | The [transfer walk](../../apps/vault/acceptance/transfer.mjs) paces an actual changes response in three chunks across 32 seconds. A single request delivers the original secret. |
| Publish a backlog | With 80 ms added before each upload, the [history walk](../../apps/vault/acceptance/history.mjs) took 676 ms from the first upload to Synced for 66 edits in groups of 32, 32 and 2. The earlier web build took 6,724 ms in 66 requests. All commits have distinct recorded times and separate audit events. Drop a later two-edit receipt and recover both edits from history without a second upload. |
| Download large files | The [attachment walk](../../apps/vault/acceptance/files.mjs) recovers three files byte for byte on a mobile-sized page. The four pages used 1,400,625, 1,399,443, 2,797,543 and 1,311 bytes. The third page contains one oversized commit. An item-only reader gets the final login in one page smaller than 8 KiB. |
| Review incoming edits | The [three-device walk](../../apps/vault/acceptance/concurrent.mjs) holds a draft open while two other clients edit offline. One reloads offline. Check three distinct versions, keep a late version separate during a partial merge, reset a pending decision on another device and merge all remaining versions into one head. |
| Resume a transfer | The [history walk](../../apps/vault/acceptance/history.mjs) cuts the second page of 66 commits. After reload the owner requests only the page after 64. For a member whose grant narrowed while disconnected, the client reads from zero and shows only the vault name and latest item. |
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
| Sync between WebKitGTK and Chromium | The [desktop sync walk](../../apps/vault/acceptance/desktop-sync.mjs) pairs Tauri with a web-created profile, reads the original item title and saves a new item. Chromium receives it and sends a reply. Tauri receives the reply, restarts and reopens the saved item list. Two devices share four commits. |
| Return to Android and restart offline | Pair the installed APK and reveal the secret in an open editor. Press Android Home, edit on the web and resume. Observe the native pause and resume signals, the page cover, the retained draft and the remasked field. The saved draft reaches the web. Stop the process, remove the API route and save another web item. Reopen Android locked, unlock offline and verify the earlier edits. Restoring the route delivered the new item in 1.792 seconds in one emulator run. Two devices shared five commits. |

## Remaining qualification

Independent browser contexts do not establish timing or reliability on different physical devices.
Measure update latency and interrupted catch-up on actual networks, including long histories and
suspended mobile apps. Check the app-switcher snapshot and ARM64 build on an Android phone.
Exercise iOS, macOS and native Windows, platform file dialogs,
accessibility and browser-specific fallback selection. Check end-to-end approval with the target
deployment's browser, proxy, account provider and callbacks. Check production backup custody and
complete an independent security review before use with live credentials. No public release or hosted deployment is implied.
