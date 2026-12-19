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
bun run --cwd apps/vault acceptance:history
bun run --cwd apps/vault acceptance:team
bun run --cwd apps/vault acceptance:certificate
bun run --cwd apps/vault build:extension
bun run --cwd apps/vault acceptance:extension
cargo build --manifest-path apps/vault/src-tauri/Cargo.toml --locked --features custom-protocol
bun run --cwd apps/vault acceptance:linux
bun run --cwd apps/vault acceptance:desktop-sync
```

The Linux walk uses the Tauri debug executable with embedded frontend assets. It requires
WebKitGTK, a private D-Bus session, Xvfb with xauth, the AT-SPI registry, Python with PyGObject,
X11 and XTest. It creates a private desktop and home directory and removes them on exit.

The Website and Auth integration uses the placed Auth database lane. Run
`bun apps/web/scripts/check.ts --auth-binding-host --test-name-pattern=Vault` from the root with a
configured Web check host. The Vault app exposes this selection as `acceptance:account`.

## Boundaries and results

Web, extension, Linux and Vault service source `e16cda2659353` completed the isolated journeys on
Linux x86-64 with PostgreSQL 18.3 and Playwright 1.66.1 using Chromium revision 1252. The
cross-client desktop walk used the same embedded executable and browser assets with the acceptance
driver at `338e923c9f5d9`. The isolated desktop reported accessibility socket path and desktop portal
warnings. File dialogs and external browser launch are outside these desktop walks.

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
| Notice a silent connection | The [event walk](../../apps/vault/acceptance/events.mjs) stalls the second browser's first event request while ordinary requests still work. It missed the update for 40 seconds before the change. With the heartbeat deadline it caught up after 26.568 seconds. Six further saves took 420–461 ms from clicking Save until the peer showed the item and the sender showed Synced. These are single-run loopback observations. |
| Resume a transfer | The [history walk](../../apps/vault/acceptance/history.mjs) cuts the second page of 66 commits. After reload the owner requests only the page after 64. For a member whose grant narrowed while disconnected, the client reads from zero and shows only the vault name and latest item. |
| Reconcile devices | Pair a second client, edit offline, reload, then race a deletion. Both clients report the conflict. A merge leaves one head referencing both parents. Dropping a successful upload response still adds only one commit. |
| Review and restore | Select the exact millisecond of the second commit, inspect its historical title and restore the vault. A new commit records its source. The second client receives it. |
| Restore a selection | The [team walk](../../apps/vault/acceptance/team.mjs) grants editing with full history. The recipient compares a related item before and after deletion, restores just the linked login and leaves the related item in trash. |
| Keep an offline edit private | The owner revokes a whole-vault grant while the recipient edits offline. An overlapping item grant retains one read-only version. Recover the edit to the recipient’s own vault and check the original vault head and recipient list. |
| Share privately | Withhold the recipient's event stream and fetch the grant manually. The recipient sees only the current item and one historical point, has no edit control, then receives a future revision. Revocation removes that replica and leaves sync active. |
| Keep a locked client current | Observe a successful changes response while locked. Disconnect networking before unlocking and read the newly delivered item. |
| Identify and revoke a device | Name the second device, see its name on the first client and inspect the database for an encrypted label. Revoke it, approve a fresh pairing and confirm the prior ID stays revoked. |
| Separate destruction from sign-in | An ordinary password fails to erase an item. Its destruction code removes the item's ciphertext and both clients lose the live item. |
| Recover without reviving secrets | Restore a pre-erasure dump into a new database. Verify the item and grant exist before journal replay. Run recovery, restart and verify the erased payload, extra envelopes, sessions and non-owner grants are absent. |
| Check disclosure | Inspect outgoing request bodies, the portable archive and stored profile and revision rows for specific fixture plaintext markers. This check covers only those markers and surfaces. |
| Open the Chromium extension | The [extension walk](../../apps/vault/acceptance/extension.mjs) loads the unpacked extension and its worker, creates a profile offline and reopens it. With synthetic HTTPS forms served in memory, the keyboard shortcut excludes another origin. Reloading cancels confirmation. A fresh confirmation fills the chosen login without submitting. |
| Open the Linux client | The [desktop walk](../../apps/vault/acceptance/desktop.sh) creates a local profile, exits, launches the executable again, unlocks and locks the profile. |
| Sync between WebKitGTK and Chromium | The [desktop sync walk](../../apps/vault/acceptance/desktop-sync.mjs) pairs Tauri with a web-created profile, reads the original item title and saves a new item. Chromium receives it and sends a reply. Tauri receives the reply, restarts and reopens the saved item list. Two devices share four commits. |

## Remaining qualification

Independent browser contexts do not establish timing or reliability on different physical devices.
Measure update latency and interrupted catch-up on actual networks, including long histories and
suspended mobile apps. Exercise Android and iOS builds, macOS and Windows, platform file dialogs,
accessibility and browser-specific fallback selection. Check end-to-end approval with the target
deployment's browser, proxy, account provider and callbacks. Check production backup custody and
complete an independent security review before use with live credentials. No public release or hosted deployment is implied.
