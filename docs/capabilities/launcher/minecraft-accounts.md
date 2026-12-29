# Minecraft Java accounts

Open **Minecraft → Accounts** to manage players before creating an instance. The same manager appears
on an instance’s **Overview**. REZICS sign-in and Minecraft authorization are independent.

## Choose a player

- **Sign in with Microsoft** starts device authorization. Approve the code on Microsoft’s page.
  Launcher checks Xbox sign-in, Minecraft Java ownership and the Java player profile. Add other
  accounts with **Add Microsoft account**. **Reconnect** requires the same Minecraft profile.
  [Minecraft preparation and sign-in](minecraft.md) covers cancellation, renewal and storage.
- **Add offline player** works while disconnected, including on the first run. Choose a distinct
  name of 3–16 ASCII letters, digits or underscores. Select a Microsoft owner or **Link later**.
  Creating an offline player gives it a local identity. Playing requires a prepared instance and
  a current authorization from the linked owner.
- **Use as default** changes the player for subsequent launches. The first offline player becomes
  the default when none is selected. A new Microsoft sign-in keeps an explicitly selected offline
  player. **Settings → Instance account** can pin a different player to a particular instance.
  Select **Default** to follow the global choice again.
- **Choose player** replaces Play on a prepared instance when Launcher confirms the player is
  missing. With no default, choose a player on Overview. If the player pinned to the instance
  was removed, choose another in **Settings → Instance account** or explicitly select **Default**.
  If no players remain, add one on Overview first. Use **Play** when ready.
- **Playing now** identifies the launched process. Changing the default leaves that session alone.
  **Edit player** changes an offline name or owner while retaining the same player ID. Removing and
  recreating a name creates a new identity. Some worlds and mods associate progress with a player
  UUID. Changing players can affect which progress appears. Worlds and [backups](saves.md) stay
  with the instance. A removed instance override needs an explicit replacement or reset.

## Prepare for disconnected play

1. While connected, sign in with the Microsoft account that owns Java Edition and prepare the
   intended Minecraft instance. The account list shows when its current authorization expires.
2. Create an offline player or choose **Edit player**. Select the verified **Microsoft owner**
   and save. Confirm the offline name on Overview before playing.
3. Launch while that authorization is current. If it expires, reconnect the same owner online.
   If it was removed, sign in again or explicitly choose another verified owner in the editor.
   The host never searches other accounts or refreshes credentials on an offline launch.

A Microsoft launch can renew an expired grant over the network. An offline launch only accepts
an unexpired Minecraft credential issued after the provider checked entitlement and the Java
profile. A saved name, a refresh grant by itself or a credential for another application cannot
qualify a player. The host rechecks eligibility when launching, independently of the displayed status.

The offline process receives a separate UUID derived from the host-generated player ID, the offline
name and a noncredential placeholder in the launch protocol. Microsoft, Xbox and Minecraft tokens
stay out of this launch. Launcher requests single-player mode with `--disableMultiplayer`.
Older versions or mods may ignore this request. The launcher does not isolate the game or mods
from the network.

The local `minecraft-offline-profiles.json` file contains player IDs, names, an optional hashed owner
reference and the offline selection. It contains no authorization data. The protected Microsoft store
or the host’s current in-memory session supplies ownership evidence. A terminal host without protected
storage loses Microsoft authorizations when it closes. Offline profiles persist.

## Protected Microsoft sign-ins

The desktop host asks [Electron safeStorage](https://github.com/electron/electron/blob/v45.5.0/docs/api/safe-storage.md)
for an OS key asynchronously when Minecraft accounts are first needed. On Linux, Launcher requires
a recognized desktop keyring and checks the actual provider before saving. Electron can select a
[POSIX fallback](https://github.com/electron/electron/blob/v45.5.0/shell/browser/browser_process_impl.cc#L475-L503)
even when a keyring is configured. Launcher rejects `basic_text`, unknown backends and the
[fixed POSIX key](https://github.com/chromium/chromium/blob/156.0.8078.109/components/os_crypt/async/browser/posix_key_provider.cc).
The accepted Linux providers are the [Freedesktop secret service](https://github.com/chromium/chromium/blob/156.0.8078.109/components/os_crypt/async/browser/freedesktop_secret_key_provider.cc)
and [Secret Portal](https://github.com/chromium/chromium/blob/156.0.8078.109/components/os_crypt/async/browser/secret_portal_key_provider.h).

If the keyring is locked or the protected file cannot be read, local players remain available.
Unlock the keyring and reopen Accounts to retry. A new Microsoft sign-in completed while the store
is inaccessible stays in memory until Launcher closes. Restart after unlocking to use the original
profiles again. Launcher preserves the unreadable file. It also keeps unsupported account records
and stores belonging to a different Microsoft application untouched. Only a version 2 store with unique
profile IDs and a matching client ID can be updated. If storage fails during a protected update
or the file has changed, the update fails and the previous account selection remains in memory.

## Recover an unreadable offline profile list

If Launcher cannot read `minecraft-offline-profiles.json`, it shows the problem in Accounts and
leaves the file untouched. The host reports `offlineError` and no active default. Microsoft sign-in,
reconnect and removal remain available. To launch with a verified account, select it explicitly in
**Settings → Instance account**. Default launches and offline profile edits remain blocked.

Restore a known-good copy of the offline file and choose **Retry**. Check the selected player before
launching. A Microsoft sign-in completed during this error does not become the default automatically.

## Host commands

Use a [running desktop or terminal host](../../../apps/launcher/host.md) with
the same data folder. Read `minecraft-accounts` for player IDs, account kinds, the default, the current
session and authorization status. The following commands use JSON files or a single JSON value on stdin.

| Command                            | Input                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------------------------- |
| `create-minecraft-offline-profile` | `{"name":"Hilltop"}` with an optional Microsoft `ownerId`                                |
| `edit-minecraft-offline-profile`   | The offline `id` and a new `name`, `ownerId` or both. Set `ownerId` to `null` to unlink. |
| `set-minecraft-settings`           | The `instanceId` and a saved `accountId`. Set `accountId` to `null` for the default.     |

`select-minecraft-account` and `forget-minecraft-account` each take one player ID as a text argument.
All account changes use the same host lock and notify open account panels.

## Reference and checks

[Prism Launcher 10.0.0](https://github.com/PrismLauncher/PrismLauncher/tree/10.0.0) (GPL-3.0-only)
checks for an owning account when [adding an offline player](https://github.com/PrismLauncher/PrismLauncher/blob/10.0.0/launcher/ui/pages/global/AccountListPage.cpp#L130-L150)
and considers saved owners during [launch selection](https://github.com/PrismLauncher/PrismLauncher/blob/10.0.0/launcher/LaunchController.cpp#L219-L235).
Its [offline identity handling](https://github.com/PrismLauncher/PrismLauncher/blob/10.0.0/launcher/minecraft/auth/MinecraftAccount.cpp#L73-L86)
keeps a local player separate from an authenticated session. REZICS permits local setup before sign-in
and requires an explicit owner link for play.

The account tests exercise simulated Microsoft, Xbox and Minecraft Services responses, expiry,
removal, restart, session changes, generated XMCL arguments, desktop and command validation and
mounted controls. They provide no evidence of live Microsoft authorization or gameplay.

```sh
bun test ./packages/launcher-core/test/minecraft-auth.test.ts ./packages/launcher-core/test/minecraft-accounts.test.ts ./apps/launcher/src/main/minecraft-secret-storage.test.ts ./apps/launcher/src/main/plugins/minecraft-accounts.test.ts ./apps/launcher/src/plugins/minecraft/account.test.tsx
```
