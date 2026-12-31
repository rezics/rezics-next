# REZICS Library command-line host

[REZICS Library](README.md)

For the command catalogue run `bun run --cwd apps/library host --commands` from the repository root.
Pick your task before opening a profile.

- [Find a project and reopen a checkout](resources.md) from the trusted CLI or a desktop-reviewed assistant.
- [Organize local games](games.md), link Subjects, start sessions and record Footprints.
- [Review REZICS packages](packages.md) for open-source games and Overlay extensions.
- [Manage Minecraft](minecraft.md) accounts, runtimes, mods, packs and worlds.
- [Back up saves](backups.md), check a destination or restore a snapshot.

## Choose a profile

The Electron desktop and `host` command use the same local host. Supply the Library data folder explicitly.
Keep this folder private to your OS account. The host holds one write lock per data folder. `list-installed`,
`search-vn`, `search-vn-batch`, `discover-vn`, `inspect-vn`, `import-vn`, `link-vn` and the [backup commands](backups.md)
connect to the running host when it owns that folder. `serve` runs the same automation service in a terminal
while the desktop is closed.
Local script execution with `run` uses an exclusive host. `read-library` and `read-library-device` can run with
a desktop or terminal host already open for the same profile.

```sh
bun run --cwd apps/library host --data-dir /absolute/library-data list-installed
bun run --cwd apps/library host --data-dir /absolute/library-data serve
bun run --cwd apps/library host --data-dir /absolute/library-data read-library /absolute/library-query.json
```

The Windows installer includes a standalone `rezics-library-host.exe` beside `REZICS Library.exe`.
Use the desktop profile to share its library or choose another folder for an independent host.

```powershell
& 'C:\Path To Library\rezics-library-host.exe' --data-dir "$env:APPDATA\REZICS Library" list-installed
```

The installed command accepts the same subcommands. For `run`, supply a JavaScript module such as `operation.mjs`.

## Inspect commands and pass input

Run the host with `--commands` to read its versioned JSON command list. It includes each command's input
form, owning bundled plugin when applicable, and whether it requires a running host. Commands with
`"stdin": "json"` accept `-` in place of the file path. Send one UTF-8 JSON value of up to 16 MiB.
Relative paths in piped JSON resolve from the host command's working directory. For file input they resolve
from the directory containing the JSON file. Direct resource commands require absolute device paths.
Both online shelf commands use a query file. Only `read-library` advertises
`"stdin": "credential"`. `--help` prints the command names for terminal use. Both options work without a profile.

```sh
printf '[{"executable":"/absolute/galgames/Story/story.exe"}]\n' |
  bun run --cwd apps/library host --data-dir /absolute/library-data inspect-vn -
```

## Run trusted local code

Use `host ... run /absolute/operation.ts` to call the typed Launcher Core and Overlay operations from a local
module. Export a default function that receives a `LibraryHost`, available from `@rezics/library/host`. This
entry uses in-memory Minecraft credentials. Another host embedding the API can supply an encrypted storage
port. Running games and showing Overlay require their normal operating-system facilities. The command writes URLs
to stderr for the caller to open where needed.

Use trusted modules with `run`. They have the host process's local access. The
[Steam shortcut guide](../../docs/capabilities/launcher/steam-shortcuts.md) covers creating a shortcut with the
installed Windows host. The [Thunderstore guide](../../docs/capabilities/launcher/thunderstore.md) covers reviewing
local packages, preparing a BepInEx profile, and confirming a separate Play selection.
For a distributed extension, use the [isolated provider API](../../docs/capabilities/launcher/extension-sdk.md#script-contract).

## Read the online Library

The desktop opens local games with or without a Subject link. In **REZICS online**, use a
[named device session](../../docs/capabilities/launcher/rezics-shelf.md) or open the Web Library. Protected sign-in
storage is optional. The command line never reads the desktop credential.
An agent can use available, authorized REZICS CLI or MCP operations for online work and pass selected Subject
IDs to the local host. Those REZICS clients are provisioned independently of REZICS Library.
With a connected desktop, [Agent review](../../docs/capabilities/launcher/commands.md#player-reviewed-agent-commands)
offers a visual novel match, a player-selected local repair or read-only Overlay status for a single
session to the scoped CLI and `agent-mcp` server. Players approve each write plan in REZICS Library.

The Library query file takes `kind` as `visual-novels` or `video-games`, an optional `cursor`, and
an optional `installedOnly` boolean. An optional `installPlatform` such as `steam`, `standalone` or `unknown`
requires a linked installation from that source. Both filters run locally. Kernel must expose Personal
Library and Reading Progress for the caller. Both shelves read games. The `visual-novels` shelf
resolves the public genre ID without credentials, then requests games with that visible genre.
`read-library-device` displays an issuer URL and a short code on standard error. Open that address in a browser,
sign in, enter the code and verify the displayed account and permissions before deciding whether to approve.
The account needs a platform grant for Library device authorization. The command keeps its short-lived access token
and per-approval DPoP signing key in memory for the read and handles cancellation with Ctrl+C. When you need to revoke the session through Auth,
append `--revoke` after the query file. This revokes the session for that read. Other devices retain their access.
For the development stack, set `REZICS_AUTH_URL` and `REZICS_CATALOG_URL` to the issuer and Kernel loopback HTTP origins.

For `read-library`, supply an independent bearer credential from another client with `library_entry:list` and `progress_session:list`
through standard input. Embedders can provide `readRezicsLibraryToken` on the host options. Each command reads
one Kernel page in its own process. For a page with entries, it queries the running host for the local
installation list or opens the profile if it is free. It joins by Subject and applies the Installed filter
locally. Continue with `next` even when a filtered page is empty. An unavailable profile returns
`installations-unavailable` for an Installed read. For an unfiltered read, the same failure keeps the authorized
page and sets `installationsUnavailable: true`. In that case, empty `installations` arrays mean the local matches
could not be read.
When Kernel reports `semantic_not_ready` for `video-games`, the command retries that page in basic view.
The response keeps the IDs, cursor and local matches, with null titles and `metadataUnavailable: true`.
The `visual-novels` shelf returns `unavailable` if the genre or filtered view cannot be resolved.
Both commands keep credentials in their own process memory.
[REZICS account clients and consent](../../docs/capabilities/accounts/clients.md#library-device-authorization)

## Native preference sync

Read local values with `read-portable-preferences` (no argument). It returns `overlay` and
`favoriteExtensions`. `apply-portable-preference` takes JSON with `patch` and `expected`
for one of those settings. A changed local value requires a fresh preview. For the separate
online settings record, use the device-approved command below.

`sync-preferences request.json --device` requests a browser approval for one command. Check that the
account matches the request. The process keeps credentials in memory and requests revocation when it
finishes. If sign-out fails or the process is killed, remove **Library settings CLI** in Security.
The command always uses device approval, including when `--device` is omitted. Preview and pull need
`app_data:read`. Push and clear also need `app_data:write`. The command only touches the
[Application Data settings record](../../services/kernel/src/application-data/README.md). Begin with
`{"accountId":"<UUID>","action":"preview"}`. Add the returned `revision` for `pull-overlay` or
`pull-favorites`. For `push` or `clear` also include a fresh UUID in `key`.
[Scope, conflict and retry behavior](../../docs/capabilities/launcher/cloud-sync.md)

## Trace a command

[`scripts/host.ts`](scripts/host.ts) combines local commands and [automation declarations](src/main/automation-commands.ts).
The [local transport](src/main/automation-transport.ts) owns framing. Inspect `schemaVersion: 1`,
`input`, `argument`, `stdin` and `runningHost` before passing a new command through automation.
The `read-library` credential has a separate 16,384-byte limit. Keep it off the command line.
