# REZICS Library

[REZICS Library](../../docs/products/applications/library.md) connects personal and team resources to this computer.
[Launcher](../../docs/products/applications/launcher.md) manages local games, installed tools and backups inside Library.
The Electron window and the [terminal host](host.md) share a local profile. See [resource identity and device bindings](../../docs/architecture/library.md).

## Start locally

From the repository root run `bun install --frozen-lockfile`, then `bun run --cwd apps/library dev`.
Electron fetches its pinned runtime on first use. **Offline mode** and the development **Sign in to REZICS**
mock both use the local Library. Choose **Device access** in the mock session for real authorization.
Closing the window leaves the host in the tray. Choose **Open REZICS Library** to return or
**Quit REZICS Library** to exit.

For a connected development profile, use the [local stack instructions](../../docs/development/local-stack.md)
to register the Library client and select the matching issuer, account grants and resource permissions.

Open **Library** and choose **Find by → Folder**. Pick a checkout.
If the folder is new, use **Add to library → New resource** to name a project. Save the definition, then
review the offered folder to link it. Revisit the folder to find the project. To share
only a component of a larger project, follow the [repository guide](src/renderer/resources/README.md#create-and-share).

Choose **Play** on an installation or open its cover to manage versions, mods and saves.
Use [Clips](../../docs/capabilities/launcher/activity.md#make-a-local-clip) to edit a silent highlight on this device.
Use **Add to library → Find a game** to search private sources or the public Catalogue.
Save the exact game to your account or this device. Use **New resource** for a Roblox
experience, a custom Minecraft instance or a world. They appear on the same shelf.

To show a game to one guest, use [Watch a game on the local network](remote-play.md).
Window sharing is silent and view only.

## Find the relevant guide

| Task                                    | Desktop behavior                                                                                                 | Terminal operations                              |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Save, share and open a project or game  | [Resources and device links](src/renderer/resources/README.md) | [CLI and assistant operations](resources.md) |
| Pin a project or installed game         | [Workspaces](../../docs/capabilities/launcher/workspaces.md) | [Host](host.md) |
| Organize and run a game                 | [Local library](../../docs/capabilities/launcher/library.md), [visual novels](../../docs/capabilities/launcher/README.md#visual-novels)           | [Import, link, edit and launch](games.md)        |
| Read a REZICS shelf or sync settings    | [Online shelf](../../docs/capabilities/launcher/rezics-shelf.md), [preference sync](../../docs/capabilities/launcher/cloud-sync.md)        | [Host, credentials and device approval](host.md) |
| Install a package or extend the Overlay | [Workbench](../../docs/capabilities/launcher/workbench.md#delivery-stages), [marketplace](../../docs/capabilities/launcher/marketplace.md) | [Packages and extensions](packages.md)           |
| Manage Minecraft Java                   | [Instances and accounts](../../docs/capabilities/launcher/minecraft.md)                                                       | [Versions, mods, packs and worlds](minecraft.md) |
| Protect local saves                     | [Saves](../../docs/capabilities/launcher/saves.md)                                                                            | [Back up, inspect and restore](backups.md)       |

For desktop navigation see [workspaces](../../docs/capabilities/launcher/workspaces.md),
[installed tools](../../docs/capabilities/launcher/creative-tools.md), [command palette](../../docs/capabilities/launcher/command-palette.md)
and [Task Hub](../../docs/capabilities/launcher/tasks.md). Extension authors can start with the
[author kit](../../docs/capabilities/launcher/agent-sdk.md), [commands](../../docs/capabilities/launcher/commands.md) and
[GitHub publishing](../../docs/capabilities/launcher/github-releases.md).

## Build and check the desktop

Use [native debugging and hot reload](../../docs/capabilities/launcher/debugging.md) for the full process.

Run `bun run --cwd apps/library check` for formatting, types and tests. The
[native checks](../../docs/capabilities/launcher/native-checks.md) use separate profiles.
`bun run --cwd apps/library build` bundles Electron main, sandboxed preload and the production renderer.
It uses Node.js to render the [Library mark](../../packages/ui/brand/library.svg) for the window, tray,
Windows programs and installer. The macOS menu bar uses the [monochrome artwork](../../packages/ui/brand/library-mono.svg).
Main validates sender frames and arguments, owns file pickers and exchanges bounded JSON lines with
the Overlay. Microsoft accounts use OS-backed encryption when available.

## Storybook

From the workspace root, run `task storybook:library` or `bun run --cwd apps/library storybook`. Open
[Workstation](http://127.0.0.1:6008/?path=/story/library-home--workstation)
for the production renderer, or see the [scenario guide](src/renderer/library.mdx).
Library, Reading and Packages live in this catalogue. [Home](src/renderer/library-home.stories.tsx)
owns the shared `LibraryApp` API. Keep the [owner tag](../../docs/development/storybook/publication.md#component-api-ownership)
there when adding new renderer scenarios. The install review keeps its
`hosts-launcher-package-install-review` ID for existing links.

The preview uses the renderer styles, shared locale provider and an in-memory desktop API.
The Electron entry point, preload and host stay outside the browser. Each story starts with
fresh synthetic records. Native execution, file access and sign-in require separate
[native checks](../../docs/capabilities/launcher/native-checks.md).

`bun run --cwd apps/library build-storybook` writes `apps/library/storybook-static/`.
`bun run --cwd apps/library test:stories` runs the browser stories in Chromium at
`desktop1280`. Set `STORYBOOK_TEST_VIEWPORT=phone390` for narrow review. The native window
has a 680 px minimum width.

## Windows release qualification

For Windows x64, build the Overlay with `bun run --cwd apps/overlay build`. Keep a dynamically
linked `WebView2Loader.dll` beside any override. The Overlay needs the Edge WebView2 Runtime.
Its default shortcut is **Ctrl+Shift+Space**. Run `bun run --cwd apps/library package:windows`
for the NSIS installer in `apps/library/.temp/installers`. Append `--unpacked` to skip NSIS.
The installer creates a **REZICS Library** shortcut for `REZICS Library.exe` alongside the
[console host](host.md) `rezics-library-host.exe`. Run `bun run --cwd apps/library verify:package` before installation.

Follow the [Windows qualification procedure](windows-qualification.md) for installed builds, Overlay and real accounts.

## Runtime configuration

- `REZICS_CATALOG_URL` sets the Kernel API base, default `https://api.rezics.com`.
- `REZICS_AUTH_URL` sets the device issuer, default `https://auth.rezics.com`.
- `REZICS_WEB_URL` sets the linked game origin, default `https://rezics.com`.
- `REZICS_MINECRAFT_CLIENT_ID` takes an approved public Microsoft client ID at development startup or packaging.
- `REZICS_OVERLAY_PATH` overrides the Overlay executable in development, checks or packaging.

## Library renderer

[Sidebar](src/renderer/library/sidebar/library-sidebar.tsx) and
[shelf](src/renderer/library/shelf/library-page.tsx) share the workspace
[model](src/renderer/library/model/library-model.ts). The sidebar uses the shared
[Library rail](../../packages/ui/src/components/library-rail/index.tsx) for disclosure, thumbnail
rows and keyboard targets. One [ordered list](src/renderer/library/model/shelf.ts) combines
local installations and tools with the authorized [saved items](src/renderer/resources/README.md).
Each source keeps its own page. Game and tool actions keep their installation IDs.
[Collections](src/renderer/library/collections/collection-page.tsx),
[imports](src/renderer/library/imports/library-import.tsx) and
[online sources](src/renderer/library/sources/library-cloud.tsx) keep their own command boundaries.
See the [navigation contract](../../docs/capabilities/launcher/library.md#navigation) for return behavior.
