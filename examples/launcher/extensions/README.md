# Launcher extension examples

Each directory contains a complete v1 extension. Copy one manifest to a new directory and choose your
own `publisher.name` before sharing it. Use the [schema](../../../packages/launcher-contract/extension.schema.json)
in your editor. The [SDK](../../../docs/capabilities/launcher/extension-sdk.md) explains what the host supplies and how to
try these examples on a disposable profile.

| Start with | What the player gains | Dependencies |
| --- | --- | --- |
| [Shelves](shelves/manifest.json) | A compact list and game shelves in Library | Any local games |
| [Sunday servers](sunday/manifest.json) | Two example game servers with source labels | [Offline fixture](sunday/fixture.json) |
| [Orchard editions](orchard/manifest.json) | Distinguish two editions and review their save folders | `Game.exe` and matching edition markers |
| [Dawn scenery](orchard-loader/manifest.json) | Import scenery and sound to separate folders with one load order | Orchard at dawn, [author fixture](orchard/fixture.json) |
| [Starlight](starlight/manifest.json) | A game match, game details and an Overlay panel | An imported `Starlight.exe` fixture |
| [Starlight folders](starlight-folders/manifest.json) | Ordered packs and skins enabled by filename | Starlight |
| [Starlight loader](starlight-loader/manifest.json) | A JSON load order, a command and a setting | Starlight |
| [Fabric mod guide](fabric-check/manifest.json) | A WebAssembly command that checks the selected loader | [Guest source](fabric-check/provider.wat) and [offline fixture](fabric-check/fixture.json) |
| [Minecraft instance details](minecraft-info/manifest.json) | A command showing the selected version and loader | A built-in Minecraft instance |

Run the following from the repository root to check a manifest and watch local edits. The second command
installs the example in a disposable profile. Press Ctrl+C to stop the watcher.

```sh
bun apps/launcher/scripts/host.ts --data-dir .temp/extension-author validate-extension examples/launcher/extensions/shelves/manifest.json
bun apps/launcher/scripts/host.ts --data-dir .temp/extension-author dev-extension examples/launcher/extensions/shelves/manifest.json
```

For a player handoff, follow the [pack and review commands](../../../docs/capabilities/launcher/commands.md). For a
public release, put the [workflow](../github/publish-extension.yml) in the author's repository and use
[the GitHub release procedure](../../../docs/capabilities/launcher/github-releases.md). Never include personal game
files, account data or real save contents in an example.
