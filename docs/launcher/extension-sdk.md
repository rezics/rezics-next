# Launcher extension SDK v1

Start with the smallest contribution that solves the player's problem. A single `manifest.json`
is both the source and a valid local extension. The host validates, stores and activates its contents.
A `.rezext` is the same UTF-8 JSON format. No project checkout, dependency install or build is needed to
use an extension. The size limit is 256 KiB, including scripts.

## Replace the local library layout

The [shelves example](../../examples/launcher/extensions/shelves/manifest.json) provides a grid grouped
by game kind and a compact reverse-alphabetical list. Install the manifest and select a layout in the
local library. The host presents the existing installations. This contribution receives no file access
and executes no scripts.

## Try a game and a separately maintained loader

1. Use a disposable local game instance with an executable named `Starlight.exe`. The example uses a
   fictional title. Import a trusted local fixture as **Other local game** and keep the game closed.
2. Validate and install the [game manifest](../../examples/launcher/extensions/starlight/manifest.json)
   through the [host](../../apps/launcher/README.md#headless-launcher-host). Check for the game view on
   that instance. Its `example.starlight/game` registration is available to other authors.
3. Install the [loader manifest](../../examples/launcher/extensions/starlight-loader/manifest.json).
   Add two test files named `alpha.pak` and `beta.pak` to a `Mods` directory beside the executable.
   Start `Mods/loader.json` with `{"enabled":["beta.pak"],"theme":"blue"}`. No game process needs to
   run for this test.
4. Review enabling `alpha.pak`. Check that the proposed configuration includes both names and preserves
   `theme`. Apply the reviewed change, move `alpha.pak` above `beta.pak`, then try restoring the prior
   configuration. External edits require a new review.
5. Invoke `example.starlight-loader/help`. Turn off the extension's `details` setting and compare the
   response. Disable the game extension and check that the loader and command disappear. Re-enable it
   to recover both without reinstalling the loader.

## Editing with an agent

Give the agent the [JSON Schema](../../packages/launcher-contract/extension.schema.json), the
[example directory](../../examples/launcher/extensions/README.md) and a redacted fixture. The package also
exports `@rezics/launcher-contract/extension.schema.json`. For [VS Code schema association](https://code.visualstudio.com/docs/languages/json#_json-schemas-and-settings),
copy the schema beside the manifest and use workspace settings like these.

```json
{
  "json.schemas": [{ "fileMatch": ["/manifest.json"], "url": "./extension.schema.json" }]
}
```

Keep schema metadata outside the manifest. The [runtime validator](../../packages/launcher-contract/src/workbench.ts)
rejects extra fields, repeated IDs across contribution types, oversized UTF-8 documents, invalid UTF-16
lengths and overlapping state and content suffixes. Run `validate-extension` on the file and exercise
scripts in the host. The schema checks structure. Command results and loader behavior need real inputs.

Use a stable lowercase `publisher.name` ID and an `X.Y.Z` version. Each identifier part starts with a
letter and contains up to 48 lowercase letters, digits or hyphens. Every contribution has a unique local
`id` and a visible `title`. Other extensions reference it by `publisher.name/id`. Include only the
nonempty contribution lists you use, up to 32 items per list.

| Contribution | Activation and data                                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `libraries`  | Choose `grid`, `list` or `compact`, sort by `name` or `kind`, optionally set `descending` or `groupBy` to group by kind.                                               |
| `games`      | Match the executable filename on an imported game. Windows matching ignores case. A match supplies a target for other contributions.                                   |
| `views`      | Plain text for `library`, `game` or `overlay`. Library views have no game target. Other views can target one game. Overlay text fits 500 characters, other text 4,096. |
| `commands`   | Omit `game` for a library command. Supply a target for an instance command. Return text.                                                                               |
| `settings`   | A boolean `default` for each setting. Scripts get their own extension's settings by local ID.                                                                          |
| `loaders`    | Target a contributed game on a manually imported local instance. Each loader names one content directory and its file suffixes.                                        |

Views and commands can also use `rezics.local`, `rezics.visual-novel` and `rezics.minecraft`. The
[Minecraft example](../../examples/launcher/extensions/minecraft-info/manifest.json) reads the version
and loader. Built-in Minecraft mod management and managed game releases retain their own file handling.

## Work on a local extension

Point the [host](../../apps/launcher/README.md#headless-launcher-host) at one trusted manifest.
Use a separate local profile if you want to keep a released installation intact.

```sh
bun run --cwd apps/launcher host --data-dir /absolute/author-profile dev-extension /absolute/manifest.json
```

This command **installs the file immediately** and watches that file for changes. It can replace a local
extension with the same ID. A GitHub installation retains its origin. The last installed version stays in
the profile when you press Ctrl+C. The command prints one JSON event per outcome, including the current
extension ID, version and digest. `watching` confirms initial installation. `reloaded` confirms a reviewed
edit. `unchanged` means the same bytes were saved. `skipped` leaves the previous version installed after
an unreadable, invalid or stale edit. Correct the file and save it again.

Edit titles, content, scripts, settings defaults or library layouts inside the original contribution
scope. The watcher stops with `review-required` when the extension ID changes, an installed copy is
removed or replaced, or an edit expands that scope. Approval covers IDs within their original section,
game targets and executables, view placement, and each loader's strategy, folder, state file and file
suffixes. Inspect the new manifest and start a new session to adopt changed authority.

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

Set `directory` relative to the executable, using up to six folder names separated by forward slashes.
Declare lowercase dotted file suffixes in `extensions`. State files live **inside** that directory.
The host scans matching files directly inside it. Keep it separate from saves and the Launcher profile.

- `rename` toggles a `.disabled` suffix. It has no state file or ordering.
- `list` reads one enabled filename per line in load order. Other matching files stay disabled.
- `script` lets a pure function translate a different state format. The host still owns the files,
  review, writes and recovery.

See [both declarative strategies](../../examples/launcher/extensions/starlight-folders/manifest.json).
For `list` and `script`, declare a UTF-8 `stateFile` ending in `.txt`, `.cfg`, `.ini` or `.json`.
Keep output within 128 KiB. Return each matching filename exactly once on read. Preserve unrelated
settings on write. The host reads the proposed result back and checks the requested enabled order.

## Script contract

Each `script` string is a synchronous JavaScript function expression. The [QuickJS runtime](../../packages/launcher-core/src/extensions/runtime.ts)
passes JSON values into a fresh context. Scripts have no module loader, Node, filesystem, network,
process or account APIs. Keep them deterministic. A preview and its application can both call a provider.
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
