# Start an installed game from Steam

Use the [local host module](../../examples/launcher/steam-shortcuts.mjs) to add a non-Steam shortcut for
an existing Launcher installation. The packaged Windows host can start a local game or visual novel
with Launcher closed. For Minecraft, prepare the instance and keep Launcher open with a signed-in
account, or sign in on a running [terminal host](../../apps/launcher/README.md#game-sessions-without-a-window).

## Add a shortcut

1. Find your installation with `list-installed`. In PowerShell, set the path to your installed host
   and the profile you use to play.

   ```powershell
   $launcher = 'C:\Path To Launcher\rezics-launcher-host.exe'
   $profileDir = "$env:APPDATA\REZICS Launcher"
   & $launcher --data-dir $profileDir list-installed
   ```

2. Exit Steam completely. Quit Launcher from the tray and close any terminal host using this profile.
   The [run command](../../apps/launcher/README.md#headless-launcher-host) needs exclusive access.
   Set the instance ID from step 1 and choose the existing config folder for the Steam account you want.
   Run the following from the repository root, replacing both example values.

   ```powershell
   $env:REZICS_INSTANCE_ID = 'game-01234567-89ab-4cde-8012-3456789abcde'
   $env:REZICS_STEAM_CONFIG = 'C:\Program Files (x86)\Steam\userdata\12345678\config'
   & $launcher --data-dir $profileDir run .\examples\launcher\steam-shortcuts.mjs
   ```

3. Review the title, installation, executable, launch options, destination and backup path.
   Type `ADD` only if Steam is closed and you approve the write. Any other response cancels.
   Redirecting input or output only prints the preview. If two installations have the same name, set
   `$env:REZICS_STEAM_TITLE` to a distinct title and review again.
4. Start Steam and choose the new game in your Library. The shortcut stores the profile path
   and instance ID. No game arguments, account data or tokens are copied.

## Who runs the game

The shortcut calls `steam-play <instance-id>` on the installed host with the reviewed `--data-dir`.
If Launcher or `serve` owns the profile, the command sends `start-game` to that host and returns.
Steam may then show the shortcut as closed while Launcher is still tracking the game.

With the profile free, the command opens a temporary terminal host, starts the same direct play
session and schedules the host to quit. Leave the terminal open while playing. You can inspect
`game-status` or send `stop-game` for the exact session ID. The host keeps the profile until the
game, launch report, automatic backup and Overlay shutdown finish. The temporary host has no access
to desktop credentials. Minecraft sign-in and entitlement checks still apply.

## Review and recovery

Trusted local modules can use `host.core.steamShortcuts.preview(request)` with a
[`SteamShortcutRequest`](../../packages/launcher-core/src/steam-shortcuts.ts). Use the installed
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
