# Launcher extension SDK v1

Start with the smallest contribution that solves the player's problem. A single `manifest.json`
is both the source and a valid local extension. The host validates and stores each package. Activation depends
on its enabled state, required extensions and safe mode. A `.rezext` is the same UTF-8 JSON format.
Players can install these files without a project checkout or build. The size limit is 256 KiB, including scripts.

## Replace the local library layout

The [shelves example](../../../examples/launcher/extensions/shelves/manifest.json) provides a grid grouped
by game kind and a compact reverse-alphabetical list. Install the manifest and select a layout in the
local library. The host presents the existing installations. This contribution receives no file access
and executes no scripts.

## Contribute a server list

Start with [Sunday servers](../../../examples/launcher/extensions/sunday/manifest.json) or the
[`servers` template](agent-sdk.md#create-and-run-a-project). Replace the example addresses with
public game servers you can share. Leave out private servers, invitation links and credentials.

Each active extension supplies one source in **Servers**. Its manifest `id` identifies the source
and `name` labels it. Put 1 to 32 entries in `contributes.servers`.

- Give each entry a unique local `id`, a `title` of up to 96 characters and an `address` of up to
  128 characters. Use a hostname, IPv4 address or bracketed IPv6 address. An optional port follows
  a colon and must be between 1 and 65535.
- Use `gameTitle` for a display name of up to 96 characters and `gameId` for a REZICS game Subject UUID.
  Optional `version` and `region` labels take up to 64 characters each.

Run `extension-context` with `{}` to inspect active addresses by contribution ID. Run
`game-server-sources` to see the complete lists as the browser receives them. Listing a server
grants no network access. Players decide when to contact a server.
To change a destination, publish an update. [Review](extension-trust.md) shows the old and new addresses.
Disabling the extension, losing a required dependency or entering safe mode hides the list.

## Compose a panel

Start with one entry in `contributes.surfaces`. This example lets a player choose a smaller Mods
view for a Minecraft installation and open its Saves tab. The full
[Minecraft field kit](../../../examples/launcher/extensions/minecraft-workspace/manifest.json) also
reorders the Overview controls and adds a reminder to Packs.

```json
{
  "id": "files",
  "title": "Local mod files",
  "game": "rezics.minecraft",
  "slot": "mods",
  "mode": "replace",
  "blocks": [
    { "kind": "widget", "id": "minecraft.mod-files" },
    { "kind": "open", "slot": "saves" }
  ]
}
```

Run `extension-context` with `{"instanceId":"<local ID>"}` to inspect `surfaceSlots`,
`surfaceWidgets` and active `surfaces`. Use `{}` for Downloads and REZICS online. An installed panel becomes
available only when its game and slot are available. Game slots are `overview`, `version`, `mods`, `packs`,
`content`, `models`, `journal`, `catalog`, `presets`, `settings`, `saves` and `logs`. Supply `game` for each of these. Both global slots, `downloads` and `online`,
reject `game`. The launcher reserves Play, stop, permission reviews and recovery navigation.

The host resolves `surfaceSources` for matching slots and targets in the same registry snapshot.
These records contain the declared name, version, view title, scoped ID, provider ID, slot, mode
and activation state. Inactive records supply attribution only. Only active `surfaces` can mount blocks.
A name or ID identifies a manifest claim and conveys no publisher verification.

The view picker shows the title, provider and exact ID. **Manage extension** opens that installed
record. Return to the original panel after resolving dependencies, enabling the package or exiting
safe mode. An unavailable choice leaves the default in place. **Find extension** looks up the saved
provider ID locally without installing anything. **Restore default** clears the saved choice.
A recovery action can request the built-in view temporarily without changing that preference.

Visual novels expose the [reading journal](visual-novel-journal.md), [catalog](visual-novel-catalog.md) and [launch presets](visual-novel-presets.md) in their matching slots. Reusing a host panel leaves private notes and launch arguments in host custody.

For Minecraft Java, `content` covers resource packs and shaders. The `models` slot covers
[mod resources](minecraft-models.md#contribute-a-data-zip-collection). A `contributes.resources` entry describes the target mod and
its ZIP resource folder. A `contributes.surfaces` entry controls how a panel is presented.
Check `surfaceSlots` before offering navigation to either panel.

- `extend` puts a section after the selected view. It can contain text, links to other game panels
  and commands. Multiple extensions can add sections.
- `replace` offers a player-selected alternative for one slot. The menu shows the title and full ID.
  **Restore default** removes the preference for that slot. An unavailable provider falls back to
  the default view. [Activation, storage and recovery](plugin-architecture.md#activation-and-recovery)

Use 1 to 12 blocks in display order. Repeat text freely. Use each other control at most once.

| Block                                               | Behavior                                                                                                  |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `{"kind":"text","text":"Back up before updating."}` | Plain text up to 2,048 characters.                                                                        |
| `{"kind":"open","slot":"logs"}`                     | Open a different game panel. An absent destination disables the button.                                   |
| `{"kind":"command","command":"release"}`            | Show the existing input and Run command controls for this extension's local command on the same target.   |
| `{"kind":"default"}`                                | Include the original panel once in a replacement.                                                         |
| `{"kind":"widget","id":"saves.history"}`            | Use a host control inside a replacement. A replacement can include widgets or the complete default panel. |

| Widget                      | Slot       | Availability                                                                     |
| --------------------------- | ---------- | -------------------------------------------------------------------------------- |
| `minecraft.installation`    | `overview` | Minecraft Java preparation, verification, cancellation and retry                 |
| `minecraft.accounts`        | `overview` | Minecraft Java account controls                                                  |
| `minecraft.mod-files`       | `mods`     | Minecraft Java mod folder and manual files, with the loader requirement enforced |
| `visual-novel.progress` | `overview` | Saved status, route counts, rating and a link to the edition journal. No notes or route names. |
| `visual-novel.installation` | `overview` | Detected visual novel metadata and save locations                                |
| `saves.history`             | `saves`    | Up to five recent local backups, read only                                       |

The [visual novel example](../../../examples/launcher/extensions/novel-workspace/manifest.json) changes
Overview and Saves independently. The [Starlight example](../../../examples/launcher/extensions/starlight-workspace/manifest.json)
uses a detachable collection and wraps the original backup controls. In Downloads, it adds a reminder
below active installations. To offer a selectable Downloads view, switch that entry to `replace` and
add a `default` block after the reminder. Review the changed permissions. Add the game and loader below to
try **Travel loadout** under **Game extensions**. The local `mods` slot exists while at least one
eligible loader is active. Other commands and views in that tab stay outside the replacement.
Managed releases omit local settings and third-party loaders. Use the reported slots for each installation.

### Customize REZICS online

Install the [Starlight travel kit](../../../examples/launcher/extensions/starlight-workspace/manifest.json).
While online, open **REZICS online** and choose **Travel shelf** in **REZICS online view**. The
extension adds a preparation checklist around the [host shelf](rezics-shelf.md). Its collection and
Downloads reminder work independently. **Restore default** clears only the online preference.

```json
{
  "id": "travel-shelf",
  "title": "Travel shelf",
  "slot": "online",
  "mode": "replace",
  "blocks": [
    { "kind": "text", "text": "Check which titles are installed before leaving." },
    { "kind": "default" },
    { "kind": "text", "text": "Test local play before switching to offline mode." }
  ]
}
```

An `online` replacement requires exactly one `default` block. Launcher keeps the browser controls
and shelf mounted there, even when a provider disappears during approval. Use `extend` with text
or a command to append a section below the selected view. Both global slots reject game navigation
and widgets. A command must belong to the same extension and omit `game`.

Extensions receive no account identity, device code, token, shelf rows, browser access or network
capability from the slot. A command runs only when requested, with the player's explicit command
input and the extension's settings. Never ask players to enter sign-in details in command fields.
REZICS Library owns sign-in, consent and the option to return offline. Leaving the page cancels a pending
shelf request.

## Declare package dependencies

A game target such as `example.starlight/game` controls the contribution that names it.
A second command with no target can still run in the library without that game provider.
When the entire package needs a compatible provider, add a top-level `dependencies` list beside
`contributes`. The [Starlight loader](../../../examples/launcher/extensions/starlight-loader/manifest.json)
uses the following requirement.

```json
[{ "id": "example.starlight", "version": "^1.0.0" }]
```

This loader needs a compatible 1.x release of `example.starlight` and a matching game. Installing
the loader first preserves the player's enabled choice while it waits. Review and install the
game provider separately. Its arrival activates the waiting package automatically. Mark a
requirement `"optional": true` only when the package can work without it. A `github` value is
an unverified `owner/repo` suggestion. Launcher never follows that hint automatically or grants
another package's permissions. See [dependency resolution](extension-dependencies.md) for version
ranges, blocker chains and the impact of changes on other extensions.

## Try a game and a separately maintained loader

1. Use a disposable local game instance with an executable named `Starlight.exe`. The example uses a
   fictional title. Import a trusted local fixture as **Other local game** and keep the game closed.
2. Validate and install the [game manifest](../../../examples/launcher/extensions/starlight/manifest.json)
   through the [host](../../../apps/library/host.md). Check for the game view on
   that instance. Its `example.starlight/game` registration is available to other authors.
3. Install the [loader manifest](../../../examples/launcher/extensions/starlight-loader/manifest.json).
   Add two test files named `alpha.pak` and `beta.pak` to a `Mods` directory beside the executable.
   Start `Mods/loader.json` with `{"enabled":["beta.pak"],"theme":"blue"}`. No game process needs to
   run for this test.
4. Review enabling `alpha.pak`. Check that the proposed configuration includes both names and preserves
   `theme`. Apply the reviewed change, move `alpha.pak` above `beta.pak`, then try restoring the prior
   configuration. External edits require a new review.
5. Invoke `example.starlight-loader/help`. Turn off the extension's `details` setting and compare the
   response. Disable the game extension and check that the loader and command disappear. Re-enable it
   to recover both without reinstalling the loader. Inspect `dependencyPlan` in `list-extensions`
   at each step. For an offline check, use the [two-file fixture](agent-sdk.md#test-a-loader-with-its-game-provider).

## Recognize an edition and suggest saves

Several games install as `Game.exe`. Declare the distinctive files for each edition in `evidence`.
Launcher checks the executable name and **all** listed files. It walks the named path segments from
the executable directory without listing other files or reading marker contents. A missing, linked
or inaccessible marker leaves that contribution inactive. This applies equally to its collection,
commands, views and dependent loaders. The same name alone still works for a distinctive executable.
Multiple valid contributions stay visible. Use separate IDs for editions with different loaders.

The [Orchard game](../../../examples/launcher/extensions/orchard/manifest.json) and
[Dawn scenery loader](../../../examples/launcher/extensions/orchard-loader/manifest.json) are independent
portable examples. Try them from the included examples in **Extensions** while offline.

1. Import a disposable local fixture named `Game.exe` with `Data/Orchard.dat`, `Data/Dawn.dat` and
   a dedicated `Player/Dawn` directory alongside it. Open **Game extensions**. Check the matched files,
   then [review the proposed save folder](local-game.md#review-a-suggested-save-folder).
2. Under **Manage mods**, import a flat ZIP with `valley.scene` and `rain.sound`. Check the two
   [destinations](mod-providers.md#route-one-batch-to-several-folders) before applying.
3. Import another fixture in a different directory with the same executable name and
   `Data/Orchard.dat`, this time with `Data/Dusk.dat` and `Player/Dusk`. Only the first installation
   should offer the Dawn loader. Removing the game provider leaves both installations playable.

`evidence` and `saveDirectories` are optional lists of one to eight distinct relative paths each.
Use up to six portable segments joined by `/` and up to 180 characters in each path. Each marker
is a regular file outside Library storage and the current save folder. Each save suggestion identifies
a possible directory, with no grant to read or change saves. Only manually imported local games can
offer these suggestions. Keep save locations separate from markers and loader folders.

For an isolated Host check use the [Orchard fixture](../../../examples/launcher/extensions/orchard/fixture.json)
with `extension-test` or `extension-debug`. The fixture's `game.evidence` creates empty marker files
in the scratch installation. The Host routes loader fixture files by suffix. Removing a required marker
should make the loader check fail. Inline MCP fixtures use the same field.

## Editing with an agent

Use the [agent walkthrough](agent-sdk.md) to scaffold, test and package an extension or run a local MCP server.
Give the agent the [JSON Schema](../../../packages/launcher-contract/extension.schema.json), the
[example directory](../../../examples/launcher/extensions/README.md) and a redacted fixture. The package also
exports `@rezics/launcher-contract/extension.schema.json`. For [VS Code schema association](https://code.visualstudio.com/docs/languages/json#_json-schemas-and-settings),
copy the schema beside the manifest and use workspace settings like these.

```json
{
  "json.schemas": [{ "fileMatch": ["/manifest.json"], "url": "./extension.schema.json" }]
}
```

Keep schema metadata outside the manifest. The [runtime validator](../../../packages/launcher-contract/src/workbench.ts)
rejects extra fields, repeated IDs across contribution types, oversized UTF-8 documents, invalid UTF-16
lengths and overlapping state and content suffixes. Run `validate-extension` on the file and exercise
scripts with a local fixture. The schema checks structure. Command results and loader behavior need real inputs.

Use a stable lowercase `publisher.name` ID and an `X.Y.Z` version. Each identifier part starts with a
letter and contains up to 48 lowercase letters, digits or hyphens. Every contribution has a unique local
`id` and a visible `title`. Other extensions reference it by `publisher.name/id`. Include only the
nonempty contribution lists you use, up to 32 items per list.

| Contribution | Activation and data                                                                                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `libraries`  | Choose `grid`, `list` or `compact`, sort by `name` or `kind`, optionally set `descending` or `groupBy` to group by kind.                                                |
| `games`      | Match a filename and optional [edition evidence](#recognize-an-edition-and-suggest-saves). Offer save suggestions or a [collection](library.md) with `collection: true`. |
| `surfaces`   | Compose a supported panel with text, navigation, commands and host controls. See [Compose a panel](#compose-a-panel).                                                   |
| `views`      | Plain text for `library`, `game` or `overlay`. Library views have no game target. Other views can target one game. Overlay text fits 500 characters, other text 4,096.  |
| `commands`   | Omit `game` for a library command. Supply a target for an instance command. Return text.                                                                                |
| `settings`   | A boolean `default` for each setting. Scripts get their own extension's settings by local ID.                                                                           |
| `resources`  | Declare a Minecraft mod's resource folder with `game: "rezics.minecraft"`, `modId`, `folder` and `format: "zip"`. See [mod resources](minecraft-models.md#contribute-a-data-zip-collection).                |
| `loaders`    | Target a contributed game on a manually imported local instance. Name a primary directory and optional [additional roots](mod-providers.md#route-one-batch-to-several-folders).                                         |

Views, commands and surfaces can also use `rezics.local`, `rezics.visual-novel` and `rezics.minecraft`. The
[Minecraft example](../../../examples/launcher/extensions/minecraft-info/manifest.json) reads the version
and loader. Built-in Minecraft mod management and managed game releases retain their own file handling.

## Work on a local extension

Point the [host](../../../apps/library/host.md) at one trusted manifest.
Use a separate local profile if you want to keep a released installation intact.

```sh
bun run --cwd apps/library host --data-dir /absolute/author-profile dev-extension /absolute/manifest.json
```

This command **installs the file immediately** and watches that file for changes. It can replace a local
extension with the same ID. A GitHub installation retains its origin. The last installed version stays in
the profile when you press Ctrl+C. The command prints one JSON event per outcome, including the current
extension ID, version and digest. `watching` confirms initial installation. `reloaded` confirms a reviewed
edit. `unchanged` means the same bytes were saved. `skipped` leaves the previous version installed after
an unreadable, invalid or stale edit. Correct the file and save it again.

Edit titles, content, scripts, settings defaults or layouts within the last accepted permission set.
The watcher stops with `review-required` for changed identity, removed or replaced installations and
[expanded permissions](extension-trust.md). Checks include the latest accepted save and the installed
copy. After removing a widget, adding it again needs review. Review and install expanded permissions
with [preview-extension and install-extension](commands.md#review-and-install) before restarting.
Changes to declared dependencies and updates that would suspend currently active dependents also
stop the watcher with `reason: "dependencies"`. Review those changes through the same commands.

## Recover an installation

If one extension record is damaged, its contributions disappear. If workbench preferences are unreadable,
safe mode suspends every downloaded extension. In **Extensions**, review the affected ID and choose
**Set aside damaged extension** or **Reset damaged preferences**. Both actions keep an exact local
`quarantine-*.bak` copy under the profile's `workbench` directory. A preferences reset clears favorites
and leaves safe mode enabled across restarts. Games, loader files and cloud data stay unchanged. Review
the original package before reinstalling, then exit safe mode when ready.

An agent can use the `id` and `revision` from `list-extensions` in the `repairs` list and supply
`{"action":"quarantine","id":"…","revision":"…"}` to `edit-extension` after confirmation.
A new edit invalidates the old confirmation. For inaccessible files, links or oversized records the
host declines automatic recovery. Quit all hosts using that profile. Back up the workbench directory,
inspect the reported record and remove the obstruction before starting again in safe mode.

## Content management

The [mod provider guide](mod-providers.md) covers file placement, ZIP imports, conflicts, ordered
lists and recovery. Set `directory` relative to the executable with up to six portable folder names
separated by forward slashes. Declare lowercase dotted file suffixes in `extensions`. Use the
[folder examples](../../../examples/launcher/extensions/starlight-folders/manifest.json) for `rename` and
`list`. For custom state translation, use `script` with a separate UTF-8 state file.

## Script contract

Use a synchronous JavaScript function expression as the `script` string or provide a
[WebAssembly module](#webassembly-providers). Both forms use the same inputs, results and permissions.
Launcher compiles a manifest's scripts in a separate process during review, installation and rollback.
Each command or loader call starts a new [worker](../../../packages/launcher-core/src/extensions/provider-child.ts).
Providers have no module loader, Node, filesystem, network, process or account APIs. Keep them
deterministic. A preview and its application can both call a provider.

Each JavaScript call gets a fresh QuickJS context, 12 MiB of memory, a 256 KiB stack and a
100 ms execution deadline, including getters and serialization. For either language, input and output
each fit in 512 KiB of JSON. The [host](../../../packages/launcher-core/src/extensions/runtime.ts)
allows four workers at a time and stops a worker after two seconds including startup. If the worker
is missing, stalls or returns a malformed response, the operation fails without running the script
inside the host. A later request starts fresh. Starting a game interrupts pending loader scripts
while the host still serializes any file publication already in progress.

The Windows desktop runs the installed `rezics-library-host.exe` beside it in worker mode. The
standalone author kit uses the same executable for its own workers. Worker mode opens no profile.
Only the host validates results, manages reviews and writes files. See
[Extension activity](extension-trust.md#extension-activity) for local diagnostics.

A command receives the following data and returns a string up to 16,384 characters.

```ts
type CommandInput = {
  argument: string;
  settings: Record<string, boolean>;
  instance?: { name: string; kind: string; minecraft?: { version: string; loader: string } };
};
```

A script loader receives the following data. With `mods` absent, return the current ordered
`ModFile[]`. With `mods` present, return the new state file text. A missing state file gives an empty
string. Throw on unknown or malformed input to stop a destructive rewrite.

```ts
type ModFile = { name: string; enabled: boolean };
type LoaderInput = {
  files: string[];
  state: string;
  settings: Record<string, boolean>;
  mods?: ModFile[];
};
```

Before sharing, test a fresh profile, missing and malformed state, duplicates, an external edit during
review, and a second offline installation. Share only the packed extension or
[publish it through GitHub Releases](github-releases.md).

Use **Source and permissions** to inspect the runtime, game target and qualified ID of each provider.
In [Extension activity](extension-trust.md#extension-activity), find the contribution by ID and expand
a failed action to check the failure category. Use a local fixture to reproduce it with your own input.

## WebAssembly providers

Use `"script": { "wasm": "<base64>" }` on a command or a loader with `"strategy": "script"`.
The [Fabric mod guide](../../../examples/launcher/extensions/fabric-check/manifest.json) includes a
[readable module](../../../examples/launcher/extensions/fabric-check/provider.wat) and an
[offline example](../../../examples/launcher/extensions/fabric-check/fixture.json). Assemble the source
with a WebAssembly text assembler supporting bulk memory and encode the binary as standard padded
base64 without line breaks. Each encoded module fits in 32,768 characters.

Export only `memory` (32 fixed 64 KiB pages) and `run(input, length, output, capacity) -> i32`.
Each parameter is an i32. The first MiB is guest workspace. Launcher places the UTF-8 JSON input at
byte 1,048,576 and reserves the final 512 KiB for UTF-8 JSON output. Write one JSON value at
`output` and return its byte count or a negative number to decline the operation. For a command the
result includes JSON string quotes. A trap, invalid result or worker timeout fails the operation.

Use scalar numeric function types with up to 32 parameters and one result. The
[worker](../../../packages/launcher-core/src/extensions/wasm-provider.ts) rejects imports, start
functions, tables, tags, recursive types and additional memories. Review never instantiates guest
code. Each invocation gets a fresh instance and the two-second worker deadline. Launcher checks
the result and owns every file change. A guest cannot download a game or start a process.
