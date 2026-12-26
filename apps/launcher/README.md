# REZICS Launcher

Run `bun install --frozen-lockfile` at the monorepo root. Start with `bun run --cwd apps/launcher dev`.
Choose **Sign in to REZICS** (mock in development) or **Offline mode**. Both use the local Library. Use **Device access** in the mock session for real authorization.
Electron fetches its pinned runtime on first use. Closing the window leaves the host in the tray.
[Native debugging and hot reload](../../docs/launcher/debugging.md) ·
[Agent and extension commands](../../docs/launcher/commands.md) · [Publish on GitHub](../../docs/launcher/github-releases.md)

[Workspaces](../../docs/launcher/workspaces.md) · [Installed tools](../../docs/launcher/creative-tools.md) ·
[Local library](../../docs/launcher/library.md) · [Visual novels](../../docs/launcher.md#visual-novels) ·
[Minecraft Java](../../docs/launcher/minecraft.md) · [Command palette](../../docs/launcher/command-palette.md) ·
[Workbench](../../docs/launcher/workbench.md#delivery-stages) · [Marketplace](../../docs/launcher/marketplace.md) ·
[Author kit](../../docs/launcher/agent-sdk.md) · [Task Hub](../../docs/launcher/tasks.md)

Run `bun run --cwd apps/launcher check` for formatting, types and tests. The
[native checks](../../docs/launcher/native-checks.md) use separate profiles.
`bun run --cwd apps/launcher build` bundles Electron main, sandboxed preload and the production renderer.
It uses Node.js to render the [Launcher mark](../../packages/ui/brand/launcher.svg) for the window, tray,
Windows programs and installer. The macOS menu bar uses the [monochrome artwork](../../packages/ui/brand/launcher-mono.svg).
Main validates sender frames and arguments, owns file pickers and exchanges bounded JSON lines with
the Overlay. Microsoft accounts use OS-backed encryption when available.

For Windows x64, build the Overlay with `bun run --cwd apps/overlay build`. Keep a dynamically
linked `WebView2Loader.dll` beside any override. The Overlay needs the Edge WebView2 Runtime.
Its default shortcut is **Ctrl+Shift+Space**. Run `bun run --cwd apps/launcher package:windows`
for the NSIS installer in `apps/launcher/.temp/installers`. Append `--unpacked` to skip NSIS.
Run `bun run --cwd apps/launcher verify:package` before installation.

- `REZICS_CATALOG_URL` sets the Kernel API base, default `https://api.rezics.com`.
- `REZICS_AUTH_URL` sets the device issuer, default `https://auth.rezics.com`.
- `REZICS_WEB_URL` sets the linked game origin, default `https://rezics.com`.
- `REZICS_MINECRAFT_CLIENT_ID` takes an approved public Microsoft client ID at development startup or packaging.
- `REZICS_OVERLAY_PATH` overrides the Overlay executable in development, checks or packaging.

Import novels from **Visual novels → +**. Review scan suggestions or choose one executable.
Settings can link an installation to a REZICS Subject.

## Storybook

Run `bun run --cwd apps/launcher storybook` from the workspace root. Open
[Returning player](http://127.0.0.1:6008/?path=/story/library-installed-games--returning-player)
for the production renderer, or see the [scenario guide](src/renderer/launcher.mdx).
Library, Reading and Packages live in this catalogue. [Installed Games](src/renderer/installed-games.stories.tsx)
owns the shared `LauncherApp` API. Keep the [owner tag](../../docs/development/storybook/publication.md#component-api-ownership)
there when adding new renderer scenarios. The install review keeps its
`hosts-launcher-package-install-review` ID for existing links.

The preview uses the renderer styles, shared locale provider and an in-memory desktop API.
The Electron entry point, preload and host stay outside the browser. Each story starts with
fresh synthetic records. Native execution, file access and sign-in require separate
[native checks](../../docs/launcher/native-checks.md).

`bun run --cwd apps/launcher build-storybook` writes `apps/launcher/storybook-static/`.
`bun run --cwd apps/launcher test:stories` runs the browser stories in Chromium at
`desktop1280`. Set `STORYBOOK_TEST_VIEWPORT=phone390` for narrow review. The native window
has a 680 px minimum width.

## Headless Launcher host

The Electron desktop and `host` command use the same local host. Supply the Launcher data folder explicitly.
Keep this folder private to your OS account. The host holds one write lock per data folder. `list-installed`,
`search-vn`, `search-vn-batch`, `discover-vn`, `inspect-vn`, `import-vn`, `link-vn` and the [backup commands](#backups-without-a-window)
connect to the running host when it owns that folder. `serve` runs the same automation service in a terminal
while the desktop is closed.
Local script execution with `run` uses an exclusive host. `read-library` and `read-library-device` can run with
a desktop or terminal host already open for the same profile.

```sh
bun run --cwd apps/launcher host --data-dir /absolute/launcher-data list-installed
bun run --cwd apps/launcher host --data-dir /absolute/launcher-data serve
bun run --cwd apps/launcher host --data-dir /absolute/launcher-data read-library /absolute/library-query.json
```

The Windows installer includes a standalone `rezics-launcher-host.exe` beside `REZICS Launcher.exe`.
Use the desktop profile to share its library or choose another folder for an independent host.

```powershell
& 'C:\Path To Launcher\rezics-launcher-host.exe' --data-dir "$env:APPDATA\REZICS Launcher" list-installed
```

The installed command accepts the same subcommands. For `run`, supply a JavaScript module such as `operation.mjs`.
Run the host with `--commands` to read its versioned JSON command list. It includes each command's input
form, owning bundled plugin when applicable, and whether it requires a running host. Commands with
`"stdin": "json"` accept `-` in place of the file path. Send one UTF-8 JSON value of up to 16 MiB.
Relative paths in piped JSON resolve from the host command's working directory. For file input they resolve
from the directory containing the JSON file. Both Library commands use a query file. Only `read-library` advertises
`"stdin": "credential"`. `--help` prints the command names for terminal use. Both options work without a profile.

```sh
printf '[{"executable":"/absolute/galgames/Story/story.exe"}]\n' |
  bun run --cwd apps/launcher host --data-dir /absolute/launcher-data inspect-vn -
```

`discover-vn` scans a chosen folder for candidate `.exe`, `.sh` and `.py` files. It skips linked paths and
the Launcher data folder. It skips the known engine content and runtime folders of a recognized game
and continues into sibling folders where other installations may be stored. Results group candidates by
directory and indicate when there is one recognized entry, several, none, or an inspection error. Review
the candidates before importing. `platformMatch` checks the executable type and, for scripts, execute
permission on the current OS. `launchEvidence` describes a matched Ren'Py bootstrap or embedded KiriKiri archive.
When the Host can identify a single suggested choice, it returns `recommendedExecutable` for review.
Discovery reports matching local instances. Archived candidates include `archived: true`.

Use a JSON array with an `executable` per game for `inspect-vn` and `import-vn`. Discovery candidates have
the executable and working folder needed for this array. Paths may be absolute or relative to that file. Each row can
set `name`, `workingDirectory`, `saveDirectory`, `renpySaveName`, `subjectId` and [`installSource`](../../packages/launcher-contract/src/install-source.ts). Inspection reports engine,
title and save folders when available. Review the results before importing the selected rows. Import returns the
existing instance for a matching executable and working folder. An archived match returns `status: "archived"`
with its existing instance. Restore it to bring it back into Installed. Import leaves the matched instance's
current settings and link in place. Row failures are reported alongside successes and set exit status `2`.

Use `link-vn` for existing installations. Each row supplies `instanceId`, `expectedSubjectId` from
`list-installed` or discovery, and the confirmed `subjectId` from REZICS. Use `null` for an absent or
removed association. The host compares the expected ID before writing, reports conflicts with the current
instance, and treats an already applied association as unchanged. Conflicts and row errors set exit status
`2`. The operation updates the local link and leaves the online Library to REZICS.

Use `host ... run /absolute/operation.ts` to call the typed Launcher Core and Overlay operations from a local
module. Export a default function that receives a `LauncherHost`, available from `@rezics/launcher/host`. This
entry uses in-memory Minecraft credentials. Another host embedding the API can supply an encrypted storage
port. Running games and showing Overlay require their normal operating-system facilities. The command writes URLs
to stderr for the caller to open where needed.

Use trusted modules with `run`. They have the host process's local access. The
[Steam shortcut guide](../../docs/launcher/steam-shortcuts.md) covers creating a shortcut with the
installed Windows host. The [Thunderstore guide](../../docs/launcher/thunderstore.md) covers reviewing
local packages, preparing a BepInEx profile, and confirming a separate Play selection.
For a distributed extension, use the [isolated provider API](../../docs/launcher/extension-sdk.md#script-contract).

The desktop opens local games with or without a Subject link. In **REZICS online**, use a
[named device session](../../docs/launcher/rezics-shelf.md) or open the Web Library. Protected sign-in
storage is optional. The command line never reads the desktop credential.
An agent can use available, authorized REZICS CLI or MCP operations for online work and pass selected Subject
IDs to the local host. Those REZICS clients are provisioned independently of Launcher.
With a connected desktop, [Agent review](../../docs/launcher/agent-sdk.md#review-a-visual-novel-with-a-local-agent)
offers a single installation to the scoped CLI and `agent-mcp` server. Players approve each plan in Launcher.
For a local batch, start with `discover-vn` or `list-installed`. Query REZICS for ambiguous titles or records,
review the Subject IDs, and use `link-vn` to apply the confirmed associations to existing installations.
Use `search-vn-batch` with a JSON array of up to 100 strings, such as
`["The Question", "018943aa-abcd-4abc-9abc-0123456789ab"]`. A result with `status: "ready"` includes
the query and its `matches` array, which can be empty. A row error includes a message and sets exit status
`2`. Every result includes the input index. Use the IDs from reviewed matches in `link-vn`.

The Library query file takes `kind` as `visual-novels` or `video-games`, an optional `cursor`, and
an optional `installedOnly` boolean. An optional `installPlatform` such as `steam`, `standalone` or `unknown`
requires a linked installation from that source. Both filters run locally. Kernel must expose Personal
Library and Reading Progress for the caller.
`read-library-device` displays an issuer URL and a short code on standard error. Open that address in a browser,
sign in, enter the code and verify the displayed account and permissions before deciding whether to approve.
The account needs a platform grant for Launcher device authorization. The command keeps its short-lived access token
and per-approval DPoP signing key in memory for the read and handles cancellation with Ctrl+C. When you need to revoke the session through Auth,
append `--revoke` after the query file. This revokes the session for that read. Other devices retain their access.
For the development stack, set `REZICS_AUTH_URL` and `REZICS_CATALOG_URL` to the issuer and Kernel loopback HTTP origins.

For `read-library`, supply an independent non-Launcher bearer credential with `library_entry:list` and `progress_session:list`
through standard input. Embedders can provide `readRezicsLibraryToken` on the host options. Each command reads
one Kernel page in its own process. For a page with entries, it queries the running host for the local
installation list or opens the profile if it is free. It joins by Subject and applies the Installed filter
locally. Continue with `next` even when a filtered page is empty. An unavailable profile returns
`installations-unavailable` for an Installed read. For an unfiltered read, the same failure keeps the authorized
page and sets `installationsUnavailable: true`. In that case, empty `installations` arrays mean the local matches
could not be read.
When Kernel reports `semantic_not_ready` for the full shelf view, the command retries that page in the basic
view. The response keeps the Subject IDs, cursor and local matches, with null titles and `metadataUnavailable: true`.
Both commands keep credentials in their own process memory.
[REZICS account clients and consent](../../docs/accounts/clients.md#launcher-device-authorization)

### Native preference sync

`sync-preferences request.json --device` requests a browser approval for one command. Check that the
account matches the request. The process keeps credentials in memory and requests revocation when it
finishes. If sign-out fails or the process is killed, remove **Launcher settings CLI** in Security.
The command always uses device approval, including when `--device` is omitted. Preview and pull need
`app_data:read`. Push and clear also need `app_data:write`. The command only touches the
[Application Data settings record](../../services/kernel/src/application-data/README.md). Begin with
`{"accountId":"<UUID>","action":"preview"}`. Add the returned `revision` for `pull-overlay` or
`pull-favorites`. For `push` or `clear` also include a fresh UUID in `key`.
[Scope, conflict and retry behavior](../../docs/launcher/cloud-sync.md)

### Organize local installations without a window

`import-local-game` takes a JSON object with `name`, an absolute `executable`, and optional absolute
`workingDirectory` and `saveDirectory` paths. An optional `subjectId` links the instance to REZICS.
Supply `"installSource": {"platform":"gog"}` to classify a local installation. Only Steam accepts an
optional numeric string `steamAppId`. See [installation sources](../../packages/launcher-contract/src/install-source.ts).
Use `import-vn` for visual novels.

Use `list-installed` to select instances, `archive-local-games` to move them to Archived instances, and
`list-archived-local-games` to find them there. Use `restore-archived-local-games` to bring them back.
Both change commands take a JSON array of objects with an `instanceId`. Each result includes its input
index and reports `archived`, `restored`, `unchanged`, or `error`. A row error sets exit status `2`
and allows the other rows to finish. Close a running game before archiving it.
Restoring keeps the same instance ID, REZICS link, and save history. The executable and actual saves
stay in their current folders. These commands apply to imported games.

### Game Footprints without a window

Use `footprint-status` to read whether local capture is enabled and whether capture failed. To opt in or
out, pass a JSON file with an explicit `enabled` boolean to `set-footprint-recording`. The setting applies
to games started after the change. Capture is off by default and records completed runs of games linked
to a REZICS Subject.

Pass a JSON file with `file` set to a new absolute `.jsonl` path to `export-footprints`. The host exports
the same local format as the desktop, keeps existing destination files and returns the exported path.
The user can import it from Footprints on the REZICS website.

### Visual novel settings without a window

Pass a JSON array of rows such as `[{"instanceId":"game-…"}]` to `read-vn-settings`. Each valid row returns
local settings, detected engine metadata when available and a settings `revision`. The ID comes from
`list-installed`, discovery or import.

Pass a JSON array to `edit-vn`. Each row contains `instanceId`, the reviewed `revision` and a `patch`.
The patch accepts `name`, `executable`, `workingDirectory`, `saveDirectory` and `renpySaveName`. Paths can
be absolute or relative to the request file. Use `null` for the working folder, save folder or Ren’Py save
name to return to its default. Use `link-vn` to update the REZICS association.

Close a running game before editing its settings. Each row returns `changed`, `unchanged`, `conflict` or
`error`. Conflicts and errors set exit status `2` while other rows keep their results. For a conflict, read
the current settings and review your changes again. An already applied edit returns `unchanged`. The same
instance ID and backup history remain available when repairing paths after moving a game.

### Select an installed mod profile

Use [Mod profiles](../../docs/launcher/thunderstore.md#use-the-host) or the same local host commands.
`list-thunderstore-profiles` and `read-thunderstore-profile` inspect the local store. Review the
selected pins or original game with `preview-thunderstore-play`, then supply the review revision
to `select-thunderstore-profile`. After interrupted play, close the game and its children before
`recover-thunderstore`. The approved selection applies to both `start-game` and `steam-play`.

### Game sessions without a window

For a [Steam shortcut](../../docs/launcher/steam-shortcuts.md), `steam-play <instance-id>` uses the
running host when available. With a free profile it owns one direct session through shutdown and
after-exit work. Keep a signed-in host open for Minecraft.

For `start-game`, open Launcher or start `serve` for the profile. In terminal mode, wait for the `{"status":"ready"}` line,
then send commands to that same profile from another terminal. The running host owns the game process,
the Overlay and work after game exit. Terminal launches use direct play.

A [desktop launch with child tracking](../../docs/launcher/local-game.md#when-another-program-starts-the-game)
has a `session.lifetime` in `game-status`. These sessions reject `stop-game`. A `job` PID belongs to the
observer. A `manual` PID belongs to the starting program. Zero means no verified attachment remains.
Use the desktop to confirm game closure when prompted. An interrupted session can coexist with idle
host work after a restart. Close the terminal host and open that profile in desktop to clear it.

| Command                   | Argument and result                                                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start-game`              | Instance ID from `list-installed`. Returns the new session after the game process starts. A Minecraft instance needs the usual installation and account preparation. |
| `quit-host`               | No argument. Schedules a terminal host started by `serve` to exit after its game, after-exit work and preparation. Returns `{"status":"quitting"}`.                  |
| `game-status`             | No argument. Returns the current `session` or `null`, host `work` state and `overlay` status.                                                                        |
| `launch-report`           | Instance ID. Returns the last launch state, exit code, signal and optional issue kind and recovery action, or `null` before the first launch.                        |
| `launch-log`              | Instance ID. Returns the same filtered text as **Copy diagnostics**, or `null` before the first launch.                                                              |
| `stop-game`               | The exact live direct session ID. Force-stops its process. Wait for `game-status` to report `idle` before assuming that after-exit work has finished.                      |
| `restart-overlay`         | The exact live session ID. Requests a restart and returns the current Overlay status.                                                                                |
| `overlay-preferences`     | No argument. Returns whether Overlay starts with games and the saved shortcut. Works while the profile is idle.                                                      |
| `set-overlay-preferences` | JSON file with boolean `enabled`, `shortcut`, or both. Returns the saved preferences and applies them to the current game.                                           |
| `set-overlay-shortcut`    | JSON file with the live `sessionId` and `shortcut`. Use `ctrl-shift-space`, `ctrl-shift-f9` or `ctrl-shift-f10`.                                                     |

An unavailable Overlay reports its startup or attachment failure in `game-status` while the game continues.
Use `quit-host` from another terminal to request shutdown of the Host process across platforms. While it
waits, `game-status` includes `quitPending: true`, and `stop-game` still accepts the current session ID.
The installed list, save history and launch diagnostics remain readable until the host closes the profile.
Use the Minecraft preparation commands to inspect or cancel an accepted preparation by attempt ID.
When Minecraft writes a new crash report, `launch-report` includes a `crashReport.truncated` flag.
Use `launch-log` for the filtered crash excerpt and process output.
Use the current session ID when correcting a hotkey conflict or restarting its Overlay.
Open **Extensions** and **Overlay settings** to choose the same preferences in the desktop. A game
running with Overlay turned off reports `overlay.state: "disabled"`. Re-enabling starts it for that
same game. The shortcut can be set while Overlay is off or while no game is open.

### Open-source games without a window

Use the Host command convention above with an existing profile. Discover games with
`search-rezics-packages` and JSON `{"kind":"native-game"}`. Use `rezics-package-releases` with the selected
`packageId` to list exact versions and platforms. `review-open-source-release` accepts a JSON `packageId` and
`releaseId` and returns the source declaration, compatible artifact and review revision. Add its `revision`
to that input and submit it to `install-open-source-release`. Use the returned instance ID with `start-game`
on the running Host. If `launch-report` points to game repair, run `repair-open-source-game <instance-id>`
and start the same instance again.

## REZICS packages and Overlay extensions without a window

Pass a JSON file with `kind` of `overlay-panel` or `minecraft-mod` and optional `query` and `cursor` to
`search-rezics-packages`. Use `rezics-package-releases` with `packageId` and an optional `cursor` to list
published releases.

Pass the exact `packageId` and `releaseId` to `preview-rezics-package`. Include `instanceId` for a curated
Fabric mod. The preview lists the requested release and its dependencies, their planned changes and
artifact hashes. Pass the preview JSON to `install-rezics-package`. Installation rechecks the reviewed
plan and verifies each downloaded artifact. Refresh the preview after a catalogue or local package change.
On desktop, use **Versions** on an installed extension or managed online mod to review another release
without searching again. The review lists dependencies and any disabled release that the replacement
will enable.

When Modrinth rate limits a request, the desktop and Host CLI report how long to wait. Mod and pack commands
share that interval for the affected Modrinth service. Retry the command after the delay. A temporary service
outage or a missing release has a separate message.

`list-overlay-extensions` lists installed panels in display order, including each panel's `revision`,
any `fileIssue`, and whether the panel appears in Overlay. Pass the exact `packageId` and current `revision`
to `repair-overlay-extension`, `set-overlay-extension-enabled` with a boolean `enabled`, or
`uninstall-overlay-extension`. Repair uses the installed release and keeps its enablement and position.
The desktop offers **Repair extension** for a missing or damaged panel.
Use the up and down buttons to change display order, or pass `packageIds` in the desired order and the
shared `orderRevision` from `list-overlay-extensions` to `reorder-overlay-extensions`. Include every
installed extension exactly once, including disabled ones. If the order or membership changed, list
the extensions again before retrying.
Disable or remove any enabled dependents before disabling or removing their required extension. The desktop
Extensions list and the active Overlay update after a successful change.

### Minecraft without a window

The profile uses official sources by default. Choose [optional BMCLAPI downloads](../../docs/launcher/minecraft.md#use-bmclapi-for-minecraft-downloads)
in the desktop or through the Host CLI. Each queued preparation keeps its original choice.

Start `serve` to keep authorization, preparation and launch in the same host. These commands also work
against the running desktop. For selection, use the exact game and loader releases returned by the catalogue.

| Command                                                | Argument and result                                                                                                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `minecraft-versions`                                   | No argument. Lists stable game releases and marks the latest.                                                                                                 |
| `minecraft-loaders`                                    | JSON file with game `version` and `loader`. Returns the available Fabric, Forge or NeoForge releases for that game release.                                   |
| `create-minecraft`                                     | JSON file with `name`, `loader`, optional `version`, and the matching `fabricVersion`, `forgeVersion` or `neoForgeVersion` if selected. Returns the instance. |
| `set-minecraft-settings`                               | JSON file with `instanceId` and any of `maxMemoryMiB`, `accountId` and `useManagedJava`. Returns the updated instance.                                        |
| `set-minecraft-java`                                   | JSON file with `instanceId` and an absolute Java `executable` path. Saves the path after checking compatibility with the instance's release.                  |
| `check-minecraft-java`                                 | Instance ID. Checks the selected runtime and returns its compatibility, preparation requirement or repair action.                                             |
| `minecraft-download-source`                            | No argument. Returns the current profile's preference, `official` or `bmclapi`.                                                                               |
| `set-minecraft-download-source`                        | Pass `official` or `bmclapi`. Saves and returns the choice for new installs, repairs and version changes across all Minecraft instances in this profile.      |
| `prepare-minecraft`                                    | JSON file with `instanceId` and `mode` of `install` or `repair`. Returns the tracked attempt.                                                                 |
| `minecraft-preparation`                                | Instance ID. Returns the attempt, including its current phase and progress, or `null`.                                                                        |
| `cancel-minecraft-preparation`                         | JSON file with `instanceId` and the active `attemptId`. Returns the current attempt after requesting cancellation.                                            |
| `start-minecraft-sign-in`                              | JSON file with `{}` for a new sign-in or an `accountId` to reconnect. Returns the current authorization state.                                                |
| `minecraft-sign-in-status`                             | No argument. Returns the live state. A failed sign-in returns a JSON error state and exit code 2.                                                             |
| `cancel-minecraft-sign-in`                             | No argument. Cancels the pending authorization before the profile is saved.                                                                                   |
| `minecraft-accounts`                                   | No argument. Lists public profile details and the active account.                                                                                             |
| `select-minecraft-account`, `forget-minecraft-account` | Exact account ID. Returns the resulting profile list and default.                                                                                             |

The preparation's `downloads` reports the choice in `preferred`. For files with published checksums,
`cached`, `bmclapi`, `official` and `mavenCentral` count verified files by source, excluding metadata.
`mirrorAttempts` counts files requested from BMCLAPI, `mirrorMismatches` counts files for which a mirror
response failed checksum or size verification, and `mirrorFallbacks` counts files retried at the original
source. These counts can overlap. Only the verified counts describe files available for reuse.

Checking Java uses the installed release's recorded Java requirement. For a new instance, it reads the exact
release's metadata. The check returns `ready`, `needs-preparation` or `invalid`. The `invalid` state
includes a recovery action and exits with status `2`. Close Minecraft before checking a managed runtime.

In the waiting state, the account holder visits the displayed Microsoft address and approves the displayed user code.
Account and entitlement checks use the approved Microsoft client ID configured for the host. The terminal host
keeps credentials in memory for its lifetime. Credentials held by the desktop use its existing protected store
when available. When preparation reports `ready` and sign-in has completed, use `start-game` for the instance.

### Minecraft instance management without a window

Use `list-installed` to get instance IDs. Close Minecraft before managing an active instance.

| Command                      | Argument and result                                                                                                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rename-minecraft`           | JSON file with `instanceId` and `name`. Returns the renamed instance with its original ID.                                                                                                    |
| `duplicate-minecraft`        | JSON file with `instanceId`, `name` and explicit `copyWorlds` set to `true` or `false`. Returns the new independent instance with its own ID.                                                 |
| `archive-minecraft`          | Active instance ID. Moves the instance, worlds and backups into the archive and returns `status: "archived"`.                                                                                 |
| `list-archived-minecraft`    | No argument. Returns archived instances with their current `revision`.                                                                                                                        |
| `restore-archived-minecraft` | Archived instance ID. Moves the same instance, worlds and backups back into Installed.                                                                                                        |
| `delete-archived-minecraft`  | JSON file with the reviewed `instanceId`, its current `revision` and `confirmInstanceId` matching the selected ID. Permanently removes the archived instance and returns `status: "deleted"`. |

Duplicating keeps the original instance and makes independent settings and mod files. World copies are opt-in.
The new instance starts with its own backup history. Review the current archive row before permanent
deletion. Restoring and archiving the same instance again gives it a new archive revision.

### Minecraft version changes without a window

Pass a JSON file to `preview-minecraft-version-change` with `instanceId`, exact `selection`, and a `mode` of
`in-place` or `copy`. Use `{"version":"1.21.1","loader":"vanilla"}` for Vanilla. Include the exact
`fabricVersion`, `forgeVersion` or `neoForgeVersion` when selecting that loader.

For a copy, supply `worldIds` from `list-worlds`. Use `[]` for a clean instance or omit the field to resolve all
available worlds at preview time. The preview returns the exact IDs it will copy. To override the instance's
Java policy, pass `{"kind":"managed"}` or `{"kind":"custom","executable":"/absolute/path/to/java"}` as `java`.

The preview returns the source and destination release, Java policy, any `inPlaceBlocker` or
`worldVersionRisk`, and a review `revision`. If a blocker is present, preview a separate copy. After reviewing
a world version warning, add its value as `worldVersionConfirmation`. Pass the reviewed JSON to
`start-minecraft-version-change` against `serve` or the running desktop. Both modes require the game to be closed.

`minecraft-preparations` lists active and interrupted work across instances. Use `minecraft-preparation`
with the source instance ID for progress or `cancel-minecraft-preparation` with the exact attempt ID to cancel.
A successful version change reports `resultInstanceId`, which identifies the new instance for a copy.

### Minecraft mods without a window

Use the instance ID from `list-installed`. Search and version listing use the instance's game release
and loader. Close the game before changing its mods.

| Command                         | Argument and result                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `minecraft-mods`                | Instance ID. Lists managed mods, exact online release IDs, enablement and any file issues.                           |
| `search-minecraft-mods`         | JSON file with `instanceId` and `query`. Finds compatible Modrinth projects.                                         |
| `minecraft-mod-versions`        | JSON file with `instanceId` and `projectId`. Lists compatible Modrinth releases.                                     |
| `preview-minecraft-mod-install` | JSON file with `instanceId` and `versionId`. Returns the exact release and dependency changes with their `revision`. |
| `install-minecraft-mod`         | Same fields plus the reviewed `revision`. Installs that plan and returns `status: "installed"`.                      |
| `preview-minecraft-mod-state`   | JSON file with `instanceId`, `packageId` and boolean `enabled`. Returns the affected managed mods and a `revision`.  |
| `apply-minecraft-mod-state`     | Same fields plus the reviewed `revision`. Applies the group and returns the requested state.                         |
| `import-minecraft-mod`          | JSON file with `instanceId` and an absolute JAR `file` path. Adds a managed local mod.                               |
| `repair-minecraft-mod`          | JSON file with `instanceId` and `packageId`. Supply an absolute JAR `file` for local or offline repair.              |
| `remove-minecraft-mod`          | JSON file with `instanceId` and `packageId`. The host checks whether another enabled mod requires it.                |

Review the new plan if the provider release or installed state changes. Use the distinct managed
`packageId` from `minecraft-mods` for state changes, repair and removal.
For a provider mod, omit `file` to download the installed release again. With `file` the host stays
offline and requires an exact match against the saved size and digest. Local imports always require `file`.
Press Ctrl+C during `install-minecraft-mod` or `install-rezics-package` to cancel staging. If the host
has started publication, it finishes or recovers the transaction. Read the installed list after an
interrupt to see the committed release. On desktop, **Cancel installation** keeps the review available for retry.

Use `minecraft-mod-folder <instance-id>` to inspect the actual JARs and repeated IDs in a modded
instance. Identified Fabric v1 files can include `fabric.provides`, `fabric.requires` (declared versions and
an optional top-level ID match) and `fabric.requiredBy`. See [scan limits](../../docs/launcher/minecraft-mods.md#trace-a-local-fabric-requirement).
For manual files with a `revision`, pass a JSON file to `set-minecraft-mod-file` with
`instanceId`, the exact current `name`, boolean `enabled` and that `revision`. The reply contains the
resulting file name and state. Rescan after an external change. If `minecraft-mod-folder` returns
`lastChange`, match its revision to a manual file and review its current dependencies. To reverse that
change, use the same command with the file's current name and revision, the opposite enabled state and
`"undo": true`. The host rechecks the last revision and consumes the action. A successful file change with
`undoUnavailable: true` means the host could not save its history. Do not retry the rename.

### Minecraft packs without a window

`search-minecraft-packs` reads a JSON file with `query` and optional `cursor`.
`minecraft-pack-versions` takes `projectId` and optional `cursor`. Both return a page and its next cursor.

Pass a JSON file to `preview-minecraft-pack` with a `source` and `target`. A local source is
`{"kind":"file","file":"/absolute/path/pack.mrpack"}`. An online source is
`{"kind":"modrinth","projectId":"…","versionId":"…"}`. Choose one target.

- `{"kind":"new"}` creates a separate instance.
- `{"kind":"existing","instanceId":"…"}` applies a pack to a closed instance on the same exact game and loader versions.
- `{"kind":"copy-worlds","instanceId":"…","worldIds":["…"]}` installs into a separate instance and copies only
  the selected worlds from the closed source. Get world IDs with `list-worlds`.

New instances use managed Java by default. Include an absolute `javaExecutable` in the request to select
custom Java for a new or copied instance. The preview returns the pack, its selection and files, the target,
and the review `revision`. Pass the reviewed output as the JSON input to `install-minecraft-pack`.
If the copy preview includes `worldVersionRisk`, add that value as `worldVersionConfirmation` after approval.
Install checks the same archive and choices again. An online install fetches and verifies the selected archive
again so the preview can release its staging files.

`minecraft-pack <instance-id>` reads the installed pack. `repair-minecraft-pack <instance-id>` verifies and
repairs its files. `export-minecraft-pack` takes a JSON file with `instanceId` and an absolute `.mrpack` `file` path.
The export contains the pack references and original overrides. Ctrl+C interrupts install or repair before
publication. Once publication starts, the host finishes the transaction and the installed pack reports its outcome.

### Minecraft worlds without a window

Pass a JSON file to `preview-minecraft-world` with `instanceId` and either
`"source":{"kind":"folder","path":"/absolute/path/to/world"}` or
`"source":{"kind":"zip","path":"/absolute/path/to/world.zip"}`. Add `name` to choose the destination
folder name. Without a name, the preview suggests an available folder name for the source. The preview
returns the name being reviewed, the exact destination release, the world details and a review
`revision`. Close the game that owns the source folder and the game that will receive the copy.

Pass the preview JSON to `import-minecraft-world`. If it contains a `versionRisk`, review the two releases
and pass that value as `worldVersionConfirmation` to proceed. The host checks the source and the destination
release again and requires an available world folder name. Changes to the reviewed choices require a fresh
preview.

Use `list-worlds` to get an exact world ID. Pass `instanceId`, `worldId` and an absolute ZIP `path` to
`export-minecraft-world`. The parent folder must exist and the ZIP destination must be available. Use the
resulting ZIP as the source for a preview in a different instance.
Press Ctrl+C to interrupt preview, import or export before publication. The host clears staged files.
Once it submits the final file operation, check `list-worlds` or the ZIP destination for the outcome.

### Backups without a window

Use the instance ID from `list-installed`. These commands print JSON and work with a desktop or terminal
host that already owns the profile. The game must be closed to create or restore a backup.

| Command                  | Argument and result                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `list-backups`           | Instance ID. Returns the readable snapshot records.                                                                               |
| `backup-history`         | Instance ID. Returns `snapshots` and `issues`. Issues set exit status `2`.                                                        |
| `read-automatic-backups` | JSON array of objects with `instanceId`. Returns each instance's current automatic backup state or a row error.                   |
| `retry-automatic-backup` | Instance ID. Runs the automatic backup with the game closed and returns the resulting checkpoint.                                 |
| `list-worlds`            | Minecraft instance ID. Returns the selectable world IDs.                                                                          |
| `create-backup`          | JSON file with `instanceId`, optional `label` and optional `selection`. Returns the created snapshot.                             |
| `set-backup-pinned`      | JSON file with `instanceId`, `snapshotId` and boolean `pinned`. Returns the requested pin state.                                  |
| `delete-backup`          | JSON file with `instanceId` and `snapshotId`. Deletes an unpinned backup and returns `status: "deleted"`.                         |
| `export-backup`          | JSON file with `instanceId`, `snapshotId` and `folder`. Returns the exported bundle's `path`.                                     |
| `import-backup`          | JSON file with `instanceId` and `folder`. Returns the imported snapshot.                                                          |
| `preview-restore`        | JSON file with `instanceId` and `snapshotId`. Returns destinations, any version warning and a review when the selection is ready. |
| `restore-backup`         | JSON file with `instanceId`, `snapshotId` and the approved preview's `review`. Returns `status: "restored"` after completion.     |

History reads snapshot metadata and leaves both backup files and the live restore journal in place.
An `invalid-metadata` issue means the record could be read but failed validation. An `unavailable` issue
means the folder or its record could not be read.

To back up one world, pass `"selection": {"kind": "world", "id": "Exact world ID"}`. Omit it to back up the
instance. To choose visual novel destinations, pass the preview's `visualNovel.choices` with the intended values
as `choices` in another preview request. A local source with `changedLocation: true` has no default
choice because its configured path changed. Check `visualNovel.destinations` and add a choice for
that source, such as `{"sourceId":"selected","targetId":"selected"}` to use the current selected folder.
A `null` target leaves that source in the backup. Review the new
`targets` before applying. If the approved preview contains `minecraftVersionRisk`, pass that object as
`confirmation` when restoring. If any target has `sharedWith`, review the other installations and
overlapping paths with the player. Only after explicit approval add `"confirmShared": true` to
`review` in the restore request. A changed target or sharing relationship requires a fresh preview.

For an export, supply an existing parent folder. Launcher creates a new bundle inside it. For an import,
supply the bundle folder itself. A relative `folder` is resolved from the request file's directory. Import
adds to the receiving instance's history. Use `preview-restore` and `restore-backup` to apply the backup to its saves.

Use `read-automatic-backups` to inspect a batch without reading each snapshot history. A successful row has
`status: "ready"` and a `backup.state` of `idle`, `running` or `failed`. Failed backups provide a message.
A row error sets exit status `2` and leaves the other rows available. After resolving the failure, use
`retry-automatic-backup` for the selected instance. A retry can reuse the latest valid unchanged automatic
checkpoint.
Game exit with no save folder creates no checkpoint and reports `idle` unless an earlier automatic backup
failure is still recorded. An explicit retry reports the missing folder to the caller.

## Windows release qualification

Follow the [Windows qualification procedure](windows-qualification.md) for installed builds, Overlay and real accounts.
