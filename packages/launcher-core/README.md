# Launcher core

Import `@rezics/launcher-core` for `createLauncher`, which manages local installations, game sessions and saves.
The [package entry](src/index.ts) lists its public exports. For a local module that calls the installed host, use the
[headless Launcher guide](../../apps/launcher/host.md).

Use `launcher.steamShortcuts` to [review and append one Steam shortcut](../../docs/capabilities/launcher/steam-shortcuts.md).
Use `launcher.thunderstore` to [assemble an offline BepInEx profile](../../docs/capabilities/launcher/thunderstore.md).
Use `launcher.thunderstorePlay` to [review, apply or recover the setup for one imported game](../../docs/capabilities/launcher/thunderstore.md#use-the-host).
The trusted host owns these APIs. Workbench scripts cannot call them.

The [curated add-on planner](src/packages.ts) collects exact release requirements and uses the
[shared resolver](../distribution/SOLVER.md) to validate all incoming edges and order the preview.
Review and installation independently read the current releases. Compatibility, artifact integrity,
the installed set and the approved revision remain Launcher decisions.

Use `launcher.workbench` for the [installable extension API](src/extensions/workbench.ts).
The [registry](src/extensions/registry.ts) owns source identity, review and settings. The
[loader implementation](src/extensions/mods.ts) resolves game-relative files and applies reviewed changes.
The [script runtime](src/extensions/runtime.ts) exchanges bounded JSON with a separate
[worker](src/extensions/provider-child.ts) running QuickJS or a [WebAssembly provider](../../docs/capabilities/launcher/extension-sdk.md#webassembly-providers). [Local history](src/extensions/activity.ts)
records [extension actions](../../docs/capabilities/launcher/extension-trust.md#extension-activity) for the desktop.
The [preference client](src/preference-sync.ts) keeps account credentials in the calling process.

The [Linux directory move helper](../../apps/launcher/scripts/rename-directory.ts) imports
[`@rezics/launcher-core/directory-move`](src/directory-move.ts). The [Launcher owner contract](../../docs/capabilities/launcher/README.md#desktop-ownership)
defines the local file and game adapter boundary.
