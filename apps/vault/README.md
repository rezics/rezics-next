# REZICS Vault clients

[Vault behavior](../../docs/vault.md) · [Client API](../../packages/vault/src/client.ts) ·
[Self-host sync](../../services/vault/README.md) · [Candidate acceptance](../../docs/goals/vault.capabilities.md)

The same React manager runs in a browser, a browser extension and the Tauri shell. Each installation
has its own local profile and storage. The interface uses English labels and the device’s date and number formats.
The source is licensed under AGPL-3.0-only.

## Run a client

Install Bun workspace dependencies at the repository root with `bun install --frozen-lockfile`.
Install Rust with Cargo and run `rustup target add wasm32-unknown-unknown`. The first frontend build
compiles the Rust module and installs the matching wasm-bindgen CLI under the core package's temporary
directory. Run these commands in `apps/vault`.

| Host               | Command                                                        | Result                                                                             |
| ------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Web development    | `bun run dev`                                                  | Local Vite server at `http://127.0.0.1:1470`                                       |
| Web distribution   | `bun run build`                                                | Static files in `dist/`                                                            |
| Chromium extension | `bun run build:extension`                                      | Load `dist-extension/` as an unpacked extension. See [autofill](AUTOFILL.md).      |
| Desktop            | `bun run tauri dev` or `bun run tauri build`                   | Tauri starts the frontend command and uses native Rust custody and SQLite storage. |
| Android            | `bun run tauri android init`, then `bun run tauri android dev` | Generate the Android project with the Android SDK and NDK installed.               |
| iOS                | `bun run tauri ios init`, then `bun run tauri ios dev`         | Generate the iOS project on macOS with Xcode installed.                            |

Native builds need the system libraries and toolchain for the target. Configure device access to the
development server or use a packaged build. Signing and installation are platform-specific.

Serve the web distribution from a dedicated HTTPS origin, including the worker scripts and WASM assets.
Use `application/wasm` for WASM. Allow same-origin workers and WebAssembly in the script policy.
After an online first load, the production service worker caches the static interface for offline use.
Web clients use browser-local SQLite when available and IndexedDB on hosts without the required storage APIs.
Clearing site data or removing the extension can delete local data. Keep an encrypted backup elsewhere.

## Use and recover a vault

1. Create a local profile and store the recovery code separately. Create a vault and save its independent
   destruction code. Each code appears once. Lock from the header when leaving. Vault also locks after
   five minutes without interaction.
2. Add items. Use folders, tag records and related items to organize them. An authenticator takes a Base32
   setup key, algorithm, digit count and period. Store recovery codes one per line and mark each used code.
   Keep private keys separate from certificate chains. Exported attachments and copied values are plaintext.
3. Open **Settings** to export an encrypted backup containing history. On an empty installation choose
   **Import backup** with the password used at export or the recovery code. Use **Reset master password**
   on a locked profile to recover access. **Remove local copy** deletes unsynced work on this installation.
4. For optional sync, enter the trusted API origin under **Settings**. Compare the sign-in code in the browser
   before approving the device. To pair another empty installation, choose **Connect to a server** on the
   opening screen, then unlock locally. Automatic sync retries interrupted uploads. The header shows pending
   changes, transfer progress for the current vault and manual sync. The API must admit the client origin.
   In **Settings** name each device, then check the name, ID and last connection before revoking access.
   Encrypted names are visible to your unlocked clients and in the history device filter. A revoked device
   can keep its offline copy. To reconnect it, approve a new pairing.
5. Under **Access and activity**, enter the recipient's profile ID, choose one item or the vault, and compare
   both public keys with the recipient's **Settings** over a separate channel. Editing and earlier versions are
   independent choices. Revocation stops future delivery for the selected grant. A separate grant can still
   provide access. Recover unpublished edits after an access change into a new private vault.
6. Under **Conflicts**, review each version and merge from a selected version or keep a deletion. **History**
   filters commits by item, author and device. Choose a commit or local time. Compare the complete vault at
   that point with the current state, including trash. Restore selected items or the whole vault in a new commit.
   This cannot reactivate expired credentials or undo use of a recovery code.
7. Moving an item to trash is reversible. To permanently erase a superseded version, item or vault, the owner
   must confirm the target and supply the vault's destruction code. Other copies and exports can survive.
   See the server guide for backup custody and recovery.
