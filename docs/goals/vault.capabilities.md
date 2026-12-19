# Vault capability acceptance

[Vault](../vault.md) owns product behavior. [The goal](vault.md) owns the requested outcomes.
These checks qualify an isolated private candidate with synthetic data. They do not contact a
deployed REZICS account, a hosted storage provider or a production database.

## Reproduce the candidate

Use [the client build instructions](../../apps/vault/README.md) and the root lockfile. The browser
walks use Node 24+, Bun and Playwright Chromium. Install Playwright's Chromium or point
`VAULT_CHROMIUM` at a compatible full Chromium executable. Use a non-root Linux account with
PostgreSQL 15+ server and client tools on PATH, including `initdb`, `pg_ctl`, `psql`, `createdb`,
`pg_dump` and `pg_restore`. Use a short checkout path for Unix domain sockets.

Run from the repository root, building each client once for the candidate.

```sh
bun run --cwd apps/vault build
bun run --cwd apps/vault acceptance
bun run --cwd apps/vault build:extension
bun run --cwd apps/vault acceptance:extension
cargo build --manifest-path apps/vault/src-tauri/Cargo.toml --locked --features custom-protocol
bun run --cwd apps/vault acceptance:linux
```

The Linux walk uses the Tauri debug executable with embedded frontend assets. It requires
WebKitGTK, a private D-Bus session, Xvfb with xauth, the AT-SPI registry, Python with PyGObject,
X11 and XTest. It creates a private desktop and home directory and removes them on exit.

## Boundaries and results

The web and extension artifacts and Linux executable were built from `4f79d028f8933`. The
candidate service and acceptance changes are in `c2b73a7a09201`. The client sources are unchanged
between those revisions. The following outcomes were observed locally on Linux x86-64 with
PostgreSQL 18.3 and Playwright 1.66.1 using Chromium revision 1252.

The [fixture](../../apps/vault/acceptance/fixture.mjs) serves the built client over loopback, starts
the real Vault service with an isolated PostgreSQL cluster and a separate journal, and uses the
approval API in place of the external account provider. Each client has independent browser storage.
The [browser journey](../../apps/vault/acceptance/vault.mjs) follows one owner on two clients, a
disconnected recovery copy and a separate recipient.

| User outcome | Evidence reached |
| --- | --- |
| Keep working offline | After the shell is installed, create a profile, vault and login offline. Lock, reload and unlock. Reveal the original secret. Export an encrypted backup and recover it with the recovery code in another offline context. |
| Use an authenticator | At 390 CSS pixels, save an authenticator and observe the RFC 6238 SHA-1 example at 59 seconds without horizontal page overflow. |
| Reconcile devices | Pair a second client, edit offline, reload, then race a deletion. Both clients report the conflict. A merge leaves one head referencing both parents. Dropping a successful upload response still adds only one commit. |
| Review and restore | Select the exact millisecond of the second commit, inspect its historical title and restore the vault. A new commit records its source. The second client receives it. |
| Share privately | Withhold the recipient's event stream and fetch the grant manually. The recipient sees only the current item and one historical point, has no edit control, then receives a future revision. Revocation removes that replica and leaves sync active. |
| Keep a locked client current | Observe a successful changes response while locked. Disconnect networking before unlocking and read the newly delivered item. |
| Identify and revoke a device | Name the second device, see its name on the first client and inspect the database for an encrypted label. Revoke it, approve a fresh pairing and confirm the prior ID stays revoked. |
| Separate destruction from sign-in | An ordinary password fails to erase an item. Its destruction code removes the item's ciphertext and both clients lose the live item. |
| Recover without reviving secrets | Restore a pre-erasure dump into a new database. Verify the item and grant exist before journal replay. Run recovery, restart and verify the erased payload, extra envelopes, sessions and non-owner grants are absent. |
| Check disclosure | Inspect outgoing request bodies, the portable archive and stored profile and revision rows for specific fixture plaintext markers. This check covers only those markers and surfaces. |
| Open the Chromium extension | The [extension walk](../../apps/vault/acceptance/extension.mjs) loads the unpacked extension and its worker, creates a profile offline, closes the page and unlocks a new page. |
| Open the Linux client | The [desktop walk](../../apps/vault/acceptance/desktop.sh) creates a local profile, exits, launches the executable again, unlocks and locks the profile. |

## Remaining qualification

Independent browser contexts do not establish timing or reliability on different physical devices.
Measure update latency and interrupted catch-up on actual networks, including long histories and
suspended mobile apps. Exercise Android and iOS builds, macOS and Windows, other browser storage
backends, installed extension filling with a trusted form, platform file dialogs and accessibility.
Verify website and self-hosted identity flows with their real providers. Exercise whole-vault grants,
overlapping scopes, explicit history sharing, offline edits during revocation, selected restoration,
certificate renewal and production backup custody. Complete a separate security review before use
with live credentials. No public release or hosted deployment is implied.
