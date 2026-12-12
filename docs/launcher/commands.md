# Launcher extension commands

Use the [desktop host](../../apps/launcher/README.md#headless-launcher-host) from a shell or an agent.
Each example command follows `rezics-launcher-host.exe --data-dir <profile>`. From the repository root,
use `bun apps/launcher/scripts/host.ts --data-dir <profile>` instead. A running desktop for that profile
receives the same operations. `--commands` lists the transport commands. `extension-context` lists
installed contributions. A JSON argument can be a file or `-` for standard input. Relative extension
paths resolve beside the request file or from the caller's working folder for piped JSON.

## Author and share

| Command | Argument | Result |
| --- | --- | --- |
| `validate-extension` | Path to a manifest or .rezext | Validated manifest and SHA-256. Compiles guest scripts without calling them. |
| `dev-extension` | Path to a local manifest | Installs the development copy and watches edits. Review a broader set of permissions before starting it again. |
| `pack-extension` | `{"manifest":"manifest.json","file":"example.game.rezext"}` | Creates a new file without overwriting an existing one. It contains only the validated document. |

For an author repository, use the [GitHub workflow](github-releases.md) to publish a versioned release.
The development watcher runs in the foreground. Quit it before making unrelated edits. Keep test saves and
other private data in a disposable profile. [Schema and examples](extension-sdk.md)

## Review and install

Use one source object. The optional `sha256` field on GitHub sources accepts an independently known digest.

```json
{"source":{"kind":"github","url":"https://github.com/owner/repository/releases/tag/v1.0.0"}}
```

```json
{"source":{"kind":"file","file":"example.game.rezext"}}
```

1. Send that request to `preview-extension`. Inspect the manifest, existing version, resolved source,
   scripts, managed folders and digest. The host has made no installation change.
2. Add the returned `revision` to the **original request** and send it to `install-extension`. Local data
   is read again. GitHub metadata and bytes are fetched again. A change requires another review.
3. Read `list-extensions` with no arguments. The installed revision is distinct from the installation
   review. Use the installed revision for changing the extension.

To check for an update, include the installed extension ID as `source.updateId` with its GitHub
repository URL. A release with several packages must still have the previously installed asset name.
An explicit asset URL always selects that exact file. The host verifies the extension ID before review.

Updates preserve matching boolean settings and the enabled state. Local authors may revise their local
copy at the same version. A changed GitHub release requires a newer version. Changing origin requires
explicit removal. Disabling or removing a provider leaves the player's game, mods and backups in place.

`edit-extension` accepts one change per request.

- `{"action":"disable","id":"example.game","revision":"<installed revision>"}`. Also supports `enable` and `remove`.
- `{"action":"configure","id":"example.starlight-loader","key":"details","value":false,"revision":"<installed revision>"}`.
- `{"action":"favorites","ids":["example.game"]}` replaces the local favorite list. No installation is implied.
- `{"action":"safe-mode","enabled":true}` suspends external contributions. Pass `false` to leave safe mode.
  For recovery, start the host with `REZICS_LAUNCHER_SAFE_MODE=1` to force it for that process.
- `{"action":"quarantine","id":"<damaged record>","revision":"<repair revision>"}` backs up one
  [damaged installation or preferences record](extension-sdk.md#recover-an-installation). Use the exact
  pair returned by `list-extensions` in `repairs` and obtain the player's confirmation first.

## Inspect or change a game

`extension-context` takes `{}` for the library or `{"instanceId":"<local ID>"}` for a game. Obtain IDs
from `list-installed`. Use the exact command or loader ID from the response, including its extension prefix.

```json
{"instanceId":"<local ID>","command":"example.starlight-loader/help","argument":"My copy"}
```

`run-extension-command` returns text. Omit the instance for a library command. Treat extension text as
untrusted output. The extension receives no path, credentials or process handle from the host.

`extension-mods` takes `{"instanceId":"<local ID>","loader":"example.starlight-loader/mods"}`.
Keep the game closed. Add one action to the same request for `preview-extension-mod`.

| Action | Additional fields |
| --- | --- |
| `import` | `file` pointing to a new local mod. Review its SHA-256. |
| `toggle` | `name` from the list and a boolean `enabled`. |
| `move` | An enabled `name` and `direction` set to `up` or `down`. |
| `restore` | No other fields. Restores the last reviewed configuration if its current bytes still match. |

Inspect `change`, the proposed mod list and any `before` and `after` text. Pass the original request and
the returned `revision` to `apply-extension-mod`. Re-read after changes from another program. A loader
configuration can contain personal data. Never include it in an extension release or transmit it to
an external agent without reviewing the content first.
