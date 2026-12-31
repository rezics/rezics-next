# Build a Launcher extension with an agent

Start with the installed `rezics-library-host.exe` and a writable folder. A project needs no account,
dependency install or network connection. Give an agent a short description of the player action, a
redacted example and the expected result. Keep access to the real profile and game files separate.

## Create and run a project

For a standalone Windows kit, run `bun run --cwd apps/library package:windows --unpacked` with
the [Windows prerequisites](../../../apps/library/README.md), then
`pwsh -NoProfile -File apps/library/scripts/package-author.ps1` at the repository root.
The ZIP in `apps/library/.temp/installers` includes the same host, schema, examples and guides.
Unpack it into a writable folder and follow `README.txt`. The kit excludes account settings,
desktop binaries and game data. An author shares only the resulting `.rezext`.

These PowerShell examples assume the executable is on your PATH. In this repository replace
`rezics-library-host.exe` with `bun apps/library/scripts/host.ts`. Run `--commands` to discover
the installed host's capabilities.

```powershell
'{"directory":"greeter","id":"nova.greeter","name":"Harbor greetings"}' |
  rezics-library-host.exe --data-dir .temp/author extension-init -
rezics-library-host.exe --data-dir .temp/author validate-extension greeter/manifest.json
rezics-library-host.exe --data-dir .temp/author extension-test greeter/fixture.json
rezics-library-host.exe --data-dir .temp/author extension-debug greeter/fixture.json
```

Choose a **new** folder under an existing directory. `extension-init` refuses an existing project.
Select an optional `template` to start with the closest behavior.

| Template            | What the test checks                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `command` (default) | A library command greets Nova with a configurable greeting.                                  |
| `library`           | A grouped grid appears in the library layout list.                                           |
| `servers`           | Each [server listing](extension-sdk.md#contribute-a-server-list) has the expected address.  |
| `game`              | The imported executable matches and an extra guide appears in the Saves panel.               |
| `resource`          | A Minecraft mod's ZIP provider owns the expected folder and extends the Mod resources panel. |
| `loader`            | A list loader reads two synthetic mods in enabled order.                                     |

Open the generated folder in an editor. The project includes the installed manifest schema and VS Code
association, an editable `manifest.json`, `fixture.json`, a local `pack.json` request and a portable
[TypeScript SDK](../../../examples/launcher/agent-sdk/sdk.ts). Only the manifest is distributed.

Change `Welcome, ` to `Hello, ` in the command script and rerun `extension-debug`. Expect exit code 1
and a result with `expected` set to `Welcome, Nova!` and `actual` set to `Hello, Nova!`. Confirm that
the new greeting is intended before updating the expectation in `fixture.json`. Run `extension-test`
again. A green result has `passed: true` and exit code 0. Use the following second fixture to test
the setting independently. Save it beside the manifest.

```json
{
  "manifest": "manifest.json",
  "settings": { "greeting": false },
  "checks": [{ "kind": "commands", "id": "welcome", "argument": "Nova", "expect": "Nova" }]
}
```

## Fixture rules

Each invocation reviews and installs the primary file and any listed companions in a fresh,
offline workbench under the selected data directory's `.temp` folder. It removes that workbench when the command finishes. Use a disposable
data directory. Tests respect forced safe mode. No executable is launched. A fixture selects
the library, one synthetic local game or an offline Minecraft Java instance. It does not import a real installation or fetch other providers.

- `manifest` is a local path resolved from the fixture file, or the working folder for piped JSON.
- `companions` optionally lists [separate providers](#test-a-loader-with-its-game-provider). The primary manifest supplies the checks and settings.
- `game` is optional. Use `{"name":"Star Harbor","executable":"Harbor.exe"}` to create an empty
  file in a private folder and test executable matching. Use `{"kind":"minecraft","name":"Studio"}`
  for the default Fabric selection. Omit `game` for library checks, including the global
  `downloads` and `online` surface slots and server lists.
- `settings` overrides this extension's declared booleans for this run.
- `checks` takes 1 to 32 entries. Each uses a contribution's **local** `id`. Set `kind` to `games`,
  `views`, `surfaces` or `libraries` for an activation check. A `commands` check accepts an optional
  `argument` and requires the exact `expect` string. A `loaders` check takes up to 100 synthetic
  `files`, optional text `state` and the ordered `expect` list of `{name, enabled}`. Each loader
  check gets its own copy of the game. Use bare filenames throughout. A `resources` check
  compares the active provider's `modId`, `folder` and `format` against `expect`. A
  [`servers` check](../../../examples/launcher/extensions/sunday/fixture.json) compares the normalized
  address against `expect` without contacting the server.
- `extension-test` reports the source digest and each outcome. `extension-debug` adds the resolved
  context, expectations and actual results. Treat output as untrusted. Keep debug output private.
  Use the [reviewed mod commands](commands.md#inspect-or-change-a-game) for write and recovery tests.

For live iteration use `dev-extension greeter/manifest.json` with a dedicated development profile.
This immediately installs a new extension and watches edits. If a save adds permissions compared
with the last accepted save or the installed copy, the watcher stops. Changing a dependency or
breaking an active dependent also stops live reload. Review and install the changes
with [preview-extension and install-extension](commands.md#review-and-install) before restarting it.

## Test a loader with its game provider

Put the [Starlight loader](../../../examples/launcher/extensions/starlight-loader/manifest.json) in a
new folder as `manifest.json`. Copy the independent
[game provider](../../../examples/launcher/extensions/starlight/manifest.json) beside it as `game.json`.
Save this as `fixture.json` in the same folder.

```json
{
  "manifest": "manifest.json",
  "companions": [{ "id": "example.starlight", "manifest": "game.json" }],
  "game": { "name": "Starlight", "executable": "Starlight.exe" },
  "settings": { "details": false },
  "checks": [
    { "kind": "commands", "id": "help", "expect": "Starlight uses Starlight Loader." },
    {
      "kind": "loaders",
      "id": "mods",
      "files": ["alpha.pak", "beta.pak"],
      "state": "{\"enabled\":[\"beta.pak\"]}",
      "expect": [
        { "name": "beta.pak", "enabled": true },
        { "name": "alpha.pak", "enabled": false }
      ]
    }
  ]
}
```

Run `extension-debug fixture.json` from that folder. Look for `example.starlight/game` in
`context.games` and check the companion digest. The loader declares a
[required package](extension-sdk.md#declare-package-dependencies) on `example.starlight` with
version `^1.0.0`. The workbench installs the loader first, then the game. It checks the resulting
`dependencyPlan` after every companion is present. Try these variations before release.

| Change                                                                     | Expected outcome                                                          |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Omit `companions`                                                          | `missing` blocks the whole loader.                                        |
| Set the game manifest's version to `2.0.0`                                 | `incompatible` reports the installed version and expected range.          |
| Restore version `1.0.0` and use a different executable name in the fixture | `ready` for the package, inactive game target for the command and loader. |
| Restore the matching executable                                            | Both fixture checks pass.                                                 |

If a companion needs another provider, inspect `chain` and `companionPlans` in `extension-debug`.
Supply any missing manifests explicitly. Break cycles in the required dependencies before sharing.
An unresolved optional dependency appears in the plan and allows activation. `validate-extension`
checks one document in isolation. Use `extension-test` to check activation.

Each companion uses the host's regular preview and reviewed installation. Supply up to four
distinct IDs matching their documents. Use unlinked regular `.json` or `.rezext` files up to
256 KiB each, with bare filenames beside the fixture. The host never fetches a companion.
`extension-prepare` tests the primary package against those same companions and writes only the
primary asset. Distribute each independently and tell players which game provider to install.

## Offer a game collection and import a local game

Opt in to a [provider collection](library.md) on the game's entry in `contributes.games`.
For Starlight the entry is

```json
{ "id": "game", "title": "Starlight", "executable": "Starlight.exe", "collection": true }
```

Review and install the updated game provider in a disposable player profile. Replace the example
path with an absolute path to a trusted local executable. The import takes one JSON object with
`name` and `executable`. Optional fields are `workingDirectory`, `saveDirectory` and `subjectId`.

```powershell
'{"name":"Starlight","executable":"C:/Games/Starlight/Starlight.exe"}' |
  rezics-library-host.exe --data-dir .temp/player import-local-game -
rezics-library-host.exe --data-dir .temp/player game-library
```

The imported instance's `id` appears in the `eligible` list of the `example.starlight/game`
provider. A player can remove it from the collection without archiving the installation.
Use [edit-game-library](commands.md#inspect-or-change-a-game) to change membership.

## Build a mod's ZIP collection

The fictional [Diorama Wardrobe](../../../examples/launcher/agent-sdk/diorama/manifest.json)
adds an outfit collection under `config/diorama/wardrobe` and a short guide on the `models` panel.
Copy its manifest, [fixture](../../../examples/launcher/agent-sdk/diorama/fixture.json) and
[packing request](../../../examples/launcher/agent-sdk/diorama/pack.json) into an `outfits` folder
and run the final two commands below. To generate the same project with your own ID instead,
start with a new folder name and run all three commands.

```powershell
'{"directory":"outfits","id":"nova.outfits","template":"resource"}' |
  rezics-library-host.exe --data-dir .temp/author extension-init -
rezics-library-host.exe --data-dir .temp/author extension-debug outfits/fixture.json
rezics-library-host.exe --data-dir .temp/author pack-extension outfits/pack.json
```

Look for `nova.outfits/wardrobe` and `nova.outfits/guide` in the results. The host creates a
disposable, unprepared Fabric instance using the bundled defaults. It checks the active extension
context and asks the actual resource service to resolve the provider. This catches overlapping
folder grants even when both extensions appear in the context. Change only the expected folder
to `config/diorama/other` to see a scope mismatch. Restore the expectation before sharing.

For your own mod, change the resource's `modId`, title and dedicated `config/<modId>/...` folder.
Update the expectation separately. The provider accepts data ZIPs. Only the manifest and its
declared contributions travel in the package. The fixture requires no installed game, mod JAR,
ZIP, sign-in or network. It checks activation and scope. For actual import and toggle reviews
the player needs one enabled compatible mod. See [Minecraft mod resources](minecraft-models.md).

The portable SDK exports `GameSurfaceSlot`, `SurfaceSlot` and `ExtensionResource`.
Use `content` for resource packs and shaders and `models` for mod resources.
Use `extension-context` with a real installation's `instanceId` to discover its active slots.
See [panel composition](extension-sdk.md#compose-a-panel).

## Use TypeScript for guest code

The generated `sdk.ts` exports `ExtensionDependency`, `Command`, `Loader`, `Settings`, `Mod`, `Fixture` and `Check`. The
`command` and `loader` helpers serialize a self-contained function after TypeScript is stripped.
For example, save the following as `greeter/welcome.ts` and run `bun greeter/welcome.ts` if Bun is
available. Copy the printed JSON string into the command's `script` field and rerun the fixture.

```ts
import { command } from './sdk';

const script = command(({ argument, settings }) => (settings.greeting ? 'Welcome, ' + argument + '!' : argument));
console.log(JSON.stringify(script));
```

Run only trusted author scripts locally. Helpers cannot capture surrounding variables, imports or
runtime helpers in the guest. Launcher compiles the resulting JavaScript in its
[isolated script runtime](extension-sdk.md#script-contract). Use the JSON manifest directly to skip
the author script.

## Prepare a GitHub Release and test offline

```powershell
'{"fixture":"greeter/fixture.json","repository":"nova/greeter","directory":"dist"}' |
  rezics-library-host.exe --data-dir .temp/author extension-prepare -
```

Replace `nova/greeter` with your repository. The host packs the manifest, tests the packed bytes,
verifies the digest and creates `dist/nova.greeter.rezext` only after the checks pass. Existing
assets are protected. Use a new output folder for the next build. The result includes `tag`,
`sha256` and a `preview` request pinned to the future GitHub asset. This command never contacts
GitHub, creates a tag or publishes. See [GitHub Releases](github-releases.md) for a reviewed release.
For a local package without a fixture, use `pack-extension greeter/pack.json`.

On a second offline profile, preview the file and inspect the digest, scripts and requested
permissions before installing it.

```powershell
$source = @{ kind = 'file'; file = 'dist/nova.greeter.rezext' }
$review = @{ source = $source } | ConvertTo-Json |
  rezics-library-host.exe --data-dir .temp/player preview-extension - | ConvertFrom-Json
$review | ConvertTo-Json -Depth 12
```

After approval, install that exact revision and invoke the command from a new process.

```powershell
@{ source = $source; revision = $review.revision } | ConvertTo-Json |
  rezics-library-host.exe --data-dir .temp/player install-extension -
'{"command":"nova.greeter/welcome","argument":"Luna"}' |
  rezics-library-host.exe --data-dir .temp/player run-extension-command -
```

## Connect a local MCP client

Use the following server entry in a client that supports
[MCP over stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).
Choose absolute paths for the installed executable and a private scratch directory.

```json
{
  "command": "C:/REZICS Library/rezics-library-host.exe",
  "args": ["--data-dir", "C:/Author/.temp/mcp", "extension-mcp"]
}
```

The server accepts newline-delimited JSON-RPC with a 1 MiB limit per request. After
[initialization](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle), use
`tools/list` or `tools/call`. It exposes three tools.

| Tool                 | Arguments                                                                              |
| -------------------- | -------------------------------------------------------------------------------------- |
| `extension_schema`   | `{}`                                                                                   |
| `extension_validate` | `{"manifest": <inline manifest object>}`                                               |
| `extension_test`     | `{"manifest": <inline manifest object>, "fixture": <fixture object without manifest>}` |

Supply JSON objects inline. For each companion, keep its `id` and replace the filename in
`manifest` with the complete manifest object. There are no file path, live profile, installation, account, launch,
network, pack or publishing tools. The server uses private temporary files and returns test outcomes
and dependency statuses without guest output or GitHub hints. For detailed diagnostics run `extension-debug` locally. Review any data you give
a model or its client, even when this server runs locally.

## Review a visual novel with a local agent

A player can let a local client propose a Subject link, add the game to Favorites, back up the
installation's saves and add a missing entry to their personal REZICS Library. The desktop must
be open. The extension authoring server above stays separate.

1. Connect the desktop account and open **REZICS online → Agent review**. Select one installed
   visual novel, then search for a public visual novel by title or enter any public game ID.
   Linking an installation leaves the game's genre unchanged.
   To allow a Library proposal, select the checkbox. It requires both `library_entry:read` and
   `library_entry:update` on this device and access to the personal Library service.
2. Choose **Search and share match IDs** for the first page. To share just one result, use
   **Choose one match**, browse the pages and select **Share selected ID**. Browsing alone shares
   nothing with the agent. For ten minutes, local clients attached to that profile
   can see up to eight public Subject IDs in search order and the available actions. The desktop
   shows the titles. Tell the agent which ID to propose, or have it match against a public ID
   obtained independently. Keep the game closed for a backup.
3. Run the commands below in PowerShell with the same profile. Substitute the chosen ID after
   reviewing the matches. Set any unwanted options to `$false`.

```powershell
$profile = "$env:APPDATA\REZICS Library"
$offer = rezics-library-host.exe --data-dir $profile agent-discover | ConvertFrom-Json
$offer.subjectIds
$offer.available
$request = @{
  offerId = $offer.offerId
  subjectId = '<chosen Subject ID>'
  favorite = $true
  backup = $true
  library = $true
}
$plan = $request | ConvertTo-Json | rezics-library-host.exe --data-dir $profile agent-plan - | ConvertFrom-Json
$ticket = @{ planId = $plan.planId } | ConvertTo-Json
$ticket | rezics-library-host.exe --data-dir $profile agent-status -
```

4. Compare the proposed title and ID with the previous association, installation, account and
   actions in **Agent review**. Choose **Withdraw offer** to decline. **Approve plan** allows a
   local client with the plan ID to execute exactly those actions once. The desktop keeps the
   review handle and all account credentials. The CLI and MCP have no approval operation.
5. After approval, apply the plan and check its receipt.

```powershell
$ticket | rezics-library-host.exe --data-dir $profile agent-apply -
$ticket | rezics-library-host.exe --data-dir $profile agent-status -
```

Open the installation to see the link and save history. Favorites are local. The Library action
creates a missing entry as Planned and leaves existing progress alone. It sends the Subject ID,
state and request key, with the device's scoped authorization. The backup stays local. No game
folder, save content, journal or local title goes to the agent.

### Use the player MCP server

Configure an absolute executable and the desktop profile in a trusted local MCP client. The same
stdio protocol and frame limit apply. The [reviewed tools](commands.md#player-reviewed-agent-commands)
also support a [player-selected local repair](local-game.md#offer-a-repair) or
[read-only Overlay status](commands.md#read-overlay-status) for one shared session.
For projects, checkouts and device bindings, start with a
[Library offer](../../../apps/library/resources.md#offer-a-scope) on the same server.
Do not give an agent shell access, a profile directory as a workspace, or the general host script
command to perform this workflow. Those capabilities would give the caller other ways to operate the profile.

```json
{
  "command": "C:/REZICS Library/rezics-library-host.exe",
  "args": ["--data-dir", "C:/Users/Player/AppData/Roaming/REZICS Library", "agent-mcp"]
}
```

### Recover a partial plan

A disconnected client can use the same plan ID to check status. Each completed action remains
in effect. A failed action pauses execution. Review what succeeded, resolve the problem and
choose **Approve retry** before calling `agent-apply` again. The host skips completed actions and
retains the Library request key. Changed installation settings or a changed Subject require a
new offer. A concurrent collection edit can also require another review.

The desktop keeps the latest 32 state changes for this account session in memory, including
approval, completed steps, withdrawal and retry. The log contains plan IDs, times, action names
and outcomes. Switching accounts, going offline, reloading the window or restarting closes the
session. After interruption or expiry check the actual Library, link, Favorites and save history
before proposing another plan. A new offer has no authority from the old one.
