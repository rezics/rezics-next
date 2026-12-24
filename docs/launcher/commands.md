# Launcher extension commands

Use the [desktop host](../../apps/launcher/README.md#headless-launcher-host) from a shell or an agent.
Each example command follows `rezics-launcher-host.exe --data-dir <profile>`. From the repository root,
use `bun apps/launcher/scripts/host.ts --data-dir <profile>` instead. Profile operations can reach a running desktop.
`--commands` lists local and transport commands. `extension-context` lists
installed contributions. A JSON argument can be a file or `-` for standard input. Relative extension
paths resolve beside the request file or from the caller's working folder for piped JSON.

## Author and share

Follow the [agent SDK walkthrough](agent-sdk.md) for the complete offline loop, typed guest code
and MCP client configuration. Project tools run locally and use the host's public extension APIs.

| Command              | Argument                                                                            | Result                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `extension-init`     | `{"directory":"greeter","id":"nova.greeter","template":"command"}`                  | Creates a new command, library, game or loader project. Optional `name` controls the display name.          |
| `extension-test`     | `greeter/fixture.json`                                                              | Checks activation and expected results in a disposable offline workbench. A failed check exits with code 1. |
| `extension-debug`    | Same fixture                                                                        | Adds resolved context, expected and actual results.                                                         |
| `extension-prepare`  | `{"fixture":"greeter/fixture.json","repository":"nova/greeter","directory":"dist"}` | Tests the packed asset and returns a GitHub tag, digest and pinned preview request. No upload.              |
| `extension-mcp`      | No argument                                                                         | Serves only the schema, inline validation and offline tests on standard input and output.                   |
| `validate-extension` | Path to a manifest or .rezext                                                       | Validated manifest and SHA-256. Compiles guest scripts without calling them.                                |
| `dev-extension`      | Path to a local manifest                                                            | Installs the development copy and watches edits. Review and install expanded permissions before restarting. |
| `pack-extension`     | `{"manifest":"manifest.json","file":"example.game.rezext"}`                         | Creates a new file without overwriting an existing one. It contains only the validated document.            |

For an author repository, use the [GitHub workflow](github-releases.md) to publish a versioned release.
The development watcher runs in the foreground. Quit it before making unrelated edits. Keep test saves and
other private data in a disposable profile. [Schema and examples](extension-sdk.md)

## Review and install

Use one source object. The optional `sha256` field on GitHub sources accepts an independently known digest.

```json
{ "source": { "kind": "github", "url": "https://github.com/owner/repository/releases/tag/v1.0.0" } }
```

```json
{ "source": { "kind": "file", "file": "example.game.rezext" } }
```

1. Send that request to `preview-extension`. Inspect the manifest, existing version, resolved source,
   scripts, [permission changes](extension-trust.md), managed folders and digest. The host has made no installation change.
2. Add the returned `revision` to the **original request** and send it to `install-extension`. Local data
   is read again. GitHub metadata and bytes are fetched again. A change requires another review.
3. Read `list-extensions` with no arguments. The installed revision is distinct from the installation
   review. Use the installed revision for changing the extension.

To check for an update, include the installed extension ID as `source.updateId` with its GitHub
repository URL. A release with several packages must still have the previously installed asset name.
An explicit asset URL always selects that exact file. The host verifies the extension ID before review.

For an installed ID, preview and install return `replaces` with the previous `version`, its `enabled`
preference and whether the package bytes are `identical`. Identical bytes leave the installation and
rollback point untouched. A disabled update needs an explicit enable action before its contributions
can appear. Safe mode and missing requirements can still prevent activation.

Updates preserve matching boolean settings and the enabled state. Local authors may revise their local
copy at the same version. A changed GitHub release requires a newer version. Changing origin requires
explicit removal. Disabling or removing a provider leaves the player's game, mods and backups in place.

`edit-extension` accepts one change per request.

- `{"action":"disable","id":"example.game","revision":"<installed revision>"}`. Also supports `enable` and `remove`.
- `{"action":"rollback","id":"example.game","revision":"<installed revision>"}` restores the saved version after review of its source and permissions.
- `{"action":"configure","id":"example.starlight-loader","key":"details","value":false,"revision":"<installed revision>"}`.
- `{"action":"favorites","ids":["example.game"]}` replaces the local favorite list. No installation is implied.
- `{"action":"safe-mode","enabled":true}` suspends external contributions. Pass `false` to leave safe mode.
  For recovery, start the host with `REZICS_LAUNCHER_SAFE_MODE=1` to force it for that process.
- `{"action":"quarantine","id":"<damaged record>","revision":"<repair revision>"}` backs up one
  [damaged installation or preferences record](extension-sdk.md#recover-an-installation). Use the exact
  pair returned by `list-extensions` in `repairs` and obtain the player's confirmation first.

## Organize local installations

Call `game-library` with no input. Use the returned `revision`, instance IDs and collection IDs when
sending JSON to `edit-game-library`. Keep the new revision from its result. A failed revision check
means another change won. Read the library and reconcile the intended action before retrying.

| Action | Other fields besides `revision` |
| --- | --- |
| `create` | `title` and optional `instanceIds` for a manual collection, or `title` and `filter` for a dynamic one |
| `rename` | `id`, `title` |
| `filter` | Dynamic collection `id`, replacement `filter` |
| `membership` | `id`, `instanceIds` and boolean `include`. The ID can be `favorites`, a manual collection or an eligible provider ID |
| `delete` | Custom collection `id`. This keeps the installations and saves |

For a reading queue, supply the following filter in a create or filter request.

```json
{ "kinds": ["visual-novel"], "reading": ["reading", "paused"] }
```

Use `{"setup":["installed"]}` for any local source or `{"installPlatforms":["steam","gog"]}` to
match Steam and GOG installations. A named local source uses `platform:<lowercase UUID>` in
`installPlatforms`. The UUID is the public Platform ID in the installation’s `installSource.platformId`.
Up to 64 unique sources can be selected. The [contract](../../packages/launcher-contract/src/library.ts)
lists all facets. The command returns stored rules and references. The desktop evaluates reading status
using a separate local summary. Neither route in the table returns private notes. See
[library semantics](library.md) for limits and provider exclusions.

## Inspect or change a game

Use `game-library` with no arguments to read the [local game library](library.md), including
`instances`, provider collections, exclusions, favorites and the current `revision`. Pass that
revision to `edit-game-library` with one change. For example, this removes a matching game from
its provider collection while preserving the installation.

```json
{
  "action": "membership",
  "id": "example.starlight/game",
  "instanceIds": ["<local ID>"],
  "include": false,
  "revision": "<game-library revision>"
}
```

Use `include: true` to restore membership. Read the library again if the revision is stale.
See [import-local-game](agent-sdk.md#offer-a-game-collection-and-import-a-local-game) to register
a local installation.

`extension-context` takes `{}` for the library or `{"instanceId":"<local ID>"}` for a game. Obtain IDs
from `list-installed`. Use the exact command or loader ID from the response, including its extension prefix.

```json
{ "instanceId": "<local ID>", "command": "example.starlight-loader/help", "argument": "My copy" }
```

`run-extension-command` returns text. Omit the instance for a library command. Treat extension text as
untrusted output. The extension receives no path, credentials or process handle from the host.

For games with `saveDirectories`, pass a listed suggestion to `preview-extension-save`.

```json
{ "instanceId": "<local ID>", "game": "example.orchard/dawn", "directory": "Player/Dawn" }
```

Review the local paths in `current` and `proposed`. Send the same request with the returned
`revision` to `apply-extension-save` to change the backup and restore folder. This leaves files in
place. [Review and relocation](local-game.md#review-a-suggested-save-folder)

`extension-mods` takes `{"instanceId":"<local ID>","loader":"example.starlight-loader/mods"}`.
Keep the game closed. Add one action to the same request for `preview-extension-mod`.

| Action    | Additional fields                                                                           |
| --------- | ------------------------------------------------------------------------------------------- |
| `import`  | `file` pointing to a new local mod. Review its SHA-256.                                     |
| `toggle`  | `name` from the list and a boolean `enabled`.                                               |
| `move`    | An enabled `name` and `direction` set to `up` or `down`.                                    |
| `restore` | No other fields. Restores the last reviewed configuration if its current bytes still match. |

Inspect `change`, the proposed mod list and any `before` and `after` text. Pass the original request and
the returned `revision` to `apply-extension-mod`. Re-read after changes from another program. A loader
configuration can contain personal data. Never include it in an extension release or transmit it to
an external agent without reviewing the content first.

## Player-reviewed agent commands

Start with the [visual novel walkthrough](agent-sdk.md#review-a-visual-novel-with-a-local-agent).
Use `--commands` to discover installed operations. These four commands use the running desktop's
authenticated automation connection. The separate `agent-mcp` command takes no argument and serves
only their MCP equivalents. Use `tools/list` for the installed schemas.

| CLI | MCP tool | Request and result |
| --- | --- | --- |
| `agent-discover` | `agent_discover` | No CLI argument or MCP `{}`. Returns installed plan operations and the current offer's `offerId`, `expiresAt` in Unix milliseconds, `subjectIds` and `available` actions. |
| `agent-plan` | `agent_plan` | `{"offerId":"…","subjectId":"…","favorite":true,"backup":true,"library":false}`. One offered Subject plus explicit booleans. Returns a plan ID and receipt. The same proposal returns the same plan. A different proposal needs another offer. |
| `agent-status` | `agent_status` | `{"planId":"…"}`. Returns the plan state, ordered actions, completed steps and, when applicable, the current or blocked step in `stoppedAt`. |
| `agent-apply` | `agent_apply` | `{"planId":"…"}`. Only an approved plan can start. A concurrent or repeated call returns progress or the previous outcome. |

`desktop-required` means to open Agent review in the connected desktop. `offer-required` means
the player must select an installation and share matches. `review` and `blocked` require a desktop
decision. Only `approved` can transition to `running`. Check for `done` before reporting success.
A `stale`, `expired`, `unknown` or `withdrawn` plan cannot run. Invalid proposals and unauthorized
options return `unavailable`. Do not infer success from an exit code alone.

The plan checks the current public Subject and the selected installation's settings revision.
It applies the link through the VN settings lock, checks the collection revision for Favorites,
and checks the installation again inside the save lock for a local backup. The final optional
Library step uses the desktop's Kernel client with a create-only request. The desktop never accepts
a credential, endpoint, script, command name, path or arbitrary action list from a plan.
