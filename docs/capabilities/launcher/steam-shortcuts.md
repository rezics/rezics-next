# Start an installed game from Steam

In REZICS Library for Windows, add a game to one Steam account as a non-Steam shortcut.
The installed host can start local games and visual novels with Library closed. For Minecraft,
install the instance first and keep Library open with a signed-in Minecraft account, or sign in
on a running [terminal host](../../../apps/library/games.md#start-and-stop-a-game).

For a [BepInEx game](thunderstore.md#choose-what-play-loads), the shortcut follows the setup
currently approved for the installation. First choose [child tracking or manual confirmation](local-game.md#when-another-program-starts-the-game)
on the game page and press **Play** if another program starts the game. The shortcut follows the saved choice.

## Add a shortcut

1. In **Library**, right-click an installed game or open its **…** menu and select **Add to Steam**.
   For keyboard access, Tab to the game’s options button, press Enter and select the action with
   the arrow keys. Compare the edition labels or short references when titles match.
2. Choose the Steam account on this PC. Launcher checks the default Windows Steam folder for
   local display names and numeric account folders. If Steam is elsewhere, choose **Browse** and
   select the Steam folder, its `userdata` folder or one account’s `userdata\<number>\config`.
   Accounts sharing a name or missing a name show their numbers. If no account appears, sign in
   to the Steam client on this PC first.
3. Set the title to show in Steam and choose **Review shortcut**. Compare the account number with
   the destination folder. **Launch command and backup** shows the installed host, working directory,
   launch options and any backup path. **Edit** returns to the account and title without writing.
4. In Steam, choose **Steam → Exit**. Close other shortcut editors. Confirm they are closed and
   choose **Add to Steam**. Keep them closed until Launcher confirms the addition.
5. Start Steam with the selected account and play the new title from its Library. The shortcut
   records the Library profile path and installation ID. Your game files and the name in
   REZICS Library stay unchanged. The shortcut copies no game arguments, account credentials or tokens.

If the file or installation changes, review the updated destination and backup before confirming again.
For a conflicting app ID, choose a different shortcut title. If this account already has the same
installation, use its existing shortcut or select another account. To replace an old shortcut, remove
it from Steam, exit Steam and review the new one in REZICS Library.

## Add from a terminal

The [local host module](../../../examples/launcher/steam-shortcuts.mjs) also supports a terminal review.

1. Find your installation with `list-installed`. In PowerShell, set the path to your installed host
   and the profile you use to play.

   ```powershell
   $libraryHost = 'C:\Path To Library\rezics-library-host.exe'
   $profileDir = "$env:APPDATA\REZICS Library"
   & $libraryHost --data-dir $profileDir list-installed
   ```

2. Exit Steam completely. Choose **Quit REZICS Library** in the tray and close any terminal host using this profile.
   The [run command](../../../apps/library/host.md) needs exclusive access.
   Set the instance ID from step 1 and choose the existing config folder for the Steam account you want.
   Run the following from the repository root, replacing both example values.

   ```powershell
   $env:REZICS_INSTANCE_ID = 'game-01234567-89ab-4cde-8012-3456789abcde'
   $env:REZICS_STEAM_CONFIG = 'C:\Program Files (x86)\Steam\userdata\12345678\config'
   & $libraryHost --data-dir $profileDir run .\examples\launcher\steam-shortcuts.mjs
   ```

3. Review the title, installation, executable, launch options, destination and backup path.
   Type `ADD` only if Steam is closed and you approve the write. Any other response cancels.
   Redirecting input or output only prints the preview. If two installations have the same name, set
   `$env:REZICS_STEAM_TITLE` to a distinct title and review again.
4. Start Steam and choose the new game in your Library. The shortcut stores the profile path
   and instance ID. No game arguments, account data or tokens are copied.

## Who runs the game

The shortcut calls `steam-play <instance-id>` on the installed host with the reviewed `--data-dir`.
If REZICS Library or `serve` owns the profile, the command sends `start-game` to that host and returns.
Steam may then show the shortcut as closed while Launcher is still tracking the game.

With the profile free, the command opens a temporary terminal host, starts the same game
session and schedules the host to quit. Leave the terminal open while playing. You can inspect
`game-status` or send `stop-game` for the exact session ID. The host keeps the profile until the
game, launch report, automatic backup and Overlay shutdown finish. A tracked session can wait for
manual confirmation. In that case, close the game and all helpers, check `game-status` for a waiting
session with PID zero, then run `confirm-game-closed <session-id>` with the exact ID. Never automate
confirmation based on the starting program exiting. The temporary host has no access
to desktop credentials. Minecraft sign-in and entitlement checks still apply.

## Review and recovery

The desktop reads only local account folders and uses
[the local display name](https://steamcommunity.com/sharedfiles/filedetails/?id=628406428)
from `UserLocalConfigStore → friends → PersonaName` in `config/localconfig.vdf` when available.
Linked, oversized or unreadable metadata leaves the number available. It never uses a friend’s nested
name or reads Steam login files. The desktop passes a one-use review ticket back to Main. Main keeps the
selected folder and derives `rezics-library-host.exe` from the installed Library executable.

Trusted local modules can list local choices with `host.core.steamShortcuts.accounts(folder)` and
use `host.core.steamShortcuts.preview(request)` with a
[`SteamShortcutRequest`](../../../packages/launcher-core/src/steam-shortcuts.ts). Use the installed
host's `process.execPath` for `hostExecutable`. After approval, call
`host.core.steamShortcuts.apply(request, { revision: preview.revision, confirmWrite: true, steamStopped: true })`.
Launcher derives the command from the active installation. A changed review requires a fresh preview.
Keep Steam and other shortcut editors closed until the command finishes. They do not share
Launcher's lock.

The operation appends one entry, preserving existing entries byte for byte. It rejects duplicate
installations, conflicting app IDs, linked files, unsupported binary fields and files over 8 MiB.
When replacing an existing file, it saves a copy beside it named `shortcuts.vdf.rezics-backup-<sha256>`.
Keep backups private. They can contain other programs' launch options. To undo just one addition,
remove the shortcut in Steam. Restoring a whole backup with Steam closed also reverts every later edit.

If a write is interrupted, check the destination and backup before retrying. Once all writers are
closed, check for a leftover `.rezics-shortcuts.lock` directory. If it contains only a staged copy,
remove that copy, remove the empty lock directory and review again.
