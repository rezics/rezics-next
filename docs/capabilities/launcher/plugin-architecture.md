# Launcher plugins and workbench surfaces

A game author can describe an executable once, another author can supply mod handling, and a third can
change how a player uses that loader. Each package has its own installation, permissions and lifecycle.
Local play, launch recovery, the extension manager and file ownership stay with Launcher.

## Choose game support

Open **Extensions → Game support** or search for **Game support** in the command palette.
An empty library also offers this entry beside **Import a game**. Browse a built-in collection
or go straight to **New instance** for Minecraft Java or **Import a visual novel**. These actions
come from the compiled providers. They remain available offline and in safe mode. Creating an
instance locally does not prepare Minecraft for play.

Choose **Manage extensions** to review a local package, an included example or an online release.
Review its source, permissions and requirements before installing. **Check game support** on an
enabled game extension returns to the inventory. It shows the current library's provider collections
with their visible membership counts, including empty collections. A game provider can also recognize
a game without registering a collection.

Choose a game under **Tools for a game**, or use the puzzle button on its workspace. Pick an
**Optional layout** in its panel. Opening a panel never changes the saved layout or executes a
command. A resource provider can still require an installed mod. **Selected view** identifies
each replacement chosen for this installation. **Manage** focuses the owning package in Extensions.

Disabling hides the package's collections and active tools and preserves the game, files and collection
exclusions. Return to **Game support** for the same installation. A **Saved view** stays visible even
when its extension is disabled, paused, blocked or missing. Open the panel to use the default controls
or **Restore default** to forget the selection. Some panels need a loader before they can open.
Use **Manage** to inspect an installed package or **Find extension** to look up an unavailable provider
by ID. Check the source and permissions before reinstalling. The ID alone does not establish trust.
When the same replacement is available again in that slot, the panel uses it automatically.

## Where a capability lives

| Need                                | Public entry                                            | Authority                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Recognize an imported game          | `games`, optionally `collection: true`                  | The host compares executable basenames. The [library](library.md) owns membership and exclusions.                                               |
| Give that game a separate loader    | `loaders` targeting `publisher.name/game-id`            | The host checks the installation, closed-game lock, declared folder, competing loaders and reviewed revision. [Mod providers](mod-providers.md) |
| Change one panel                    | `surfaces` with a target, slot, mode and ordered blocks | The player chooses replacements. Built-in controls retain their own validation and confirmations.                                               |
| Add an operation                    | `commands` plus a `command` block                       | The host checks the active command in the current context on every invocation. Only plain text comes back.                                      |
| Change how all installations appear | `libraries`                                             | The renderer applies the chosen layout to the local library and search results.                                                                 |
| Share a public server list          | [`servers`](extension-sdk.md#contribute-a-server-list)   | The host lists reviewed addresses in Servers. The player controls any connection to a server.                                                  |
| Add information                     | `views` or a `text` block                               | The renderer displays plain text. Overlay entries have their own count and size limits.                                                         |

Use the [SDK and examples](extension-sdk.md#compose-a-panel) to author a package and
[GitHub Releases](github-releases.md) to distribute it. The same reviewed JSON works as a local file
offline. [Permission review and rollback](extension-trust.md) apply to individual extensions.

## Activation and recovery

1. The [registry](../../../packages/launcher-core/src/extensions/registry.ts) verifies the stored manifest.
   Safe mode suspends downloaded extensions. Disabled or damaged records do not participate.
2. The [resolver](../../../packages/launcher-core/src/extensions/workbench.ts) starts with the installed game
   kind and matches eligible executable registrations. A contributed game never matches a managed
   Minecraft instance. A file named like a game cannot change a local installation into a managed one.
3. Resolve commands and loaders against that target set, then publish the slots, eligible widget IDs and
   surfaces in `extension-context`. A missing target or loader leaves dependent contributions dormant.
   Installing a dependency later activates them. The application does not need a registration order.
4. The [renderer](../../../apps/launcher/src/renderer/surface-host.tsx) offers replacements by full ID in
   the affected panel. The saved choice belongs to the installation and slot. Downloads has one global
   choice. Equal titles are valid. The menu identifies each author and local ID. Extensions marked
   `extend` append in registry order and declaration order, including alongside a selected replacement.
5. A registry change reloads contributions. An unavailable selection shows the default panel and a
   recovery action. Re-enabling the same contribution restores the saved choice. **Restore default**
   clears that choice. If local storage cannot be written, the selection works for the mounted panel.
   A focused host recovery link opens its original controls without changing the saved choice.

## First-party providers

Minecraft Java uses `builtin:rezics.minecraft/overview` to compose its installation and account controls.
Visual novels use `builtin:rezics.visual-novel/overview` for installation inspection and settings navigation.
These [declarations](../../../packages/launcher-contract/src/workbench.ts) are validated with the public
manifest rules. The host adds the `builtin:` prefix at registration. A downloaded ID cannot contain a
colon or set the built-in flag. Bundled overviews are available while the registry loads or recovers.

The same [host widgets](../../../apps/launcher/src/renderer/surface-widgets.tsx) serve those providers
and independently authored packages. A widget renders trusted controls for the selected installation.
Scripts cannot read its data or invoke its actions. For example, a mod widget can display the active
folder and let a player toggle a manual file. The widget passes the host's own file revision and respects
session locks. The extension never receives the folder, filenames or revision from that widget.

A compiled plugin still supplies game creation, native preparation, sign-in, runtime selection, process
launch and file adapters. The v1 manifest has no way to add native code, a new executable entry point,
web content, arbitrary IPC, file selectors, authentication handlers or a new download engine. Replacing
a view leaves these adapters and all file safety rules in place. A new widget requires an explicit host
implementation, target and placement checks, permission review and focused interaction coverage.

## Cost and verification

The registry admits up to 48 packages of 256 KiB each. One manifest may declare 32 surfaces of up to
12 blocks each. Resolving a context walks the admitted contributions and a fixed widget table.
Opening a slot mounts one selected replacement and its appended contributions. Only a replacement
can place native widgets. It cannot repeat a widget or combine widgets with the complete default panel.
An extension script runs only on the player's explicit command or a supported loader operation.

Run the focused contract, offline registry and renderer probes from the repository root.

```sh
bun test ./packages/launcher-contract/src/workbench-surfaces.test.ts ./packages/launcher-core/test/workbench-surfaces.test.ts ./apps/launcher/src/renderer/surface-host.test.tsx
```

For desktop acceptance, install **Minecraft field kit**, choose **Local mod files** on one modded
instance and confirm another still shows its full mod manager. Try disabling the package, restoring
the default and re-enabling it. Verify that a game in progress locks manual file changes. Repeat with
**Visual novel checkpoints** and the **Recent checkpoints** view. Open the default Saves view to
recover a backup. In safe mode, confirm that both bundled overviews remain usable.
