# Launcher core

Import `@rezics/launcher-core` for `createLauncher`, which manages local installations, game sessions and saves.
The [package entry](src/index.ts) lists its public exports. For a local module that calls the installed host, use the
[headless Launcher guide](../../apps/launcher/README.md#headless-launcher-host).

The [Linux directory move helper](../../apps/launcher/scripts/rename-directory.ts) imports
[`@rezics/launcher-core/directory-move`](src/directory-move.ts). The [Launcher owner contract](../../docs/launcher.md#desktop-ownership)
defines the local file and game adapter boundary.
