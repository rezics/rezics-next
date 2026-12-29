# Applications and embedded tools

A product can run in several clients. Some applications also solve an independent task.
Use the [device entry points](../../architecture/agent-native.md#installed-clients-and-companion-hosts)
for automation and the [application release guide](../../../tools/release/applications.md) for distributed builds.
Development targets below describe where to investigate a task.

## Work across devices

| Application | What a person can return to | Boundary and implementation |
| --- | --- | --- |
| [Web](web.md) | Start at `/products`, search by task, choose a shortcut or open a shared record. | [Web routes](../../../apps/web/src/products/README.md) locate work. The receiving tool checks access. |
| [Account](../platform/accounts.md) | Sign in, recover access, review devices and decide what an app may do. | The [Auth site](../../../apps/auth/README.md) can deploy independently of Main. |
| [Desktop](desktop.md) | Keep Web workspaces in separate windows, follow a deep link or read offline on Windows, macOS or Linux. | The [Electron host](../../../apps/desktop/README.md) owns window recovery, local files and its own sign-in session. |
| [Mobile](mobile.md) | Follow a book link, sign in and reopen a downloaded chapter. | [Android](../../../apps/mobile/README.md) is a development target. An iOS client is outside current support. |
| [Reader](reader.md) | Read hosted text, revisit a bookmark or resume a Gamebook branch. | The [reader](../../../apps/web/src/books/reader/offline.md) distinguishes downloaded chapters from the current online revision. |
| [Shared editor](editor.md) | Write a chapter, reply, note or citation inside another product. | [Document operations](../../capabilities/creation/editor.md) are shared. Each host controls saving and publication. |
| [Local Editor](local-editor.md) | Open Markdown, compare external changes, recover a local draft or edit through a [headless session](local-editor.md#headless-markdown-session). | [Standalone file handling](../../capabilities/creation/editor-source-and-desktop.md#standalone-editor) stays on the device. |

## Browser and private tools

| Application | Recurring task | Boundary and implementation |
| --- | --- | --- |
| [REZICS Browser](browser.md) | Organize websites, tabs, files, remote sessions and offline notes in a Workspace. | [Browser](../../capabilities/browser.md) can work without an account or model. Check [MCP availability](../../../browser/docs/agents.md) per session. |
| [Connect](connect.md) | Clip passages, resume saved articles, compare exported chats and choose what to send. | This [Chrome extension](../../../apps/browser-extension/README.md) has its own installation and local records. |
| [Scripts](scripts.md) | Review a user script, select matching sites, inspect changes and manage updates. | The [script manager](../../../apps/browser-scripts/README.md) is a separate local extension. |
| [Vault](vault.md) | Keep credentials and passkeys, use autofill and recover on another device. | [Local custody](../../capabilities/vault.md) and [hosted beta admission](../../../services/platform/README.md) have separate requirements. |
| [Telegram bot](../../../services/bot/README.md) | Read public discussions, watch replies or publish a reviewed message from a chat. | Writers can [claim eligible posts later](../community/posts.md#claim-a-telegram-post). Publishing as a writer requires a separate grant. |

[What happens to a shared browser’s reading settings when an account changes?](../../research/product-visits/accountreading.md)

## Library on your devices

[REZICS Library](library.md) brings personal and team resources together with the files,
tools and games available on this device. Open a project component, locate its checkout
or continue into [Launcher](launcher.md) for an installation. [Bindings](../../architecture/library.md)

## Games and desktop tools

| Product or task | Recurring task | Boundary and implementation |
| --- | --- | --- |
| [Launcher](launcher.md) in Library | Manage multiple installations and start games offline on Windows x64. | [Local library](../../capabilities/launcher/library.md), [Steam import](../../capabilities/launcher/library-import.md) and [online sources](../../capabilities/launcher/library-sources.md) have independent identities. |
| [Overlay](overlay.md) | Check a panel or follow a related link without losing a running game. | The [Windows companion](../../../apps/overlay/README.md) targets supported windowed and borderless games. |
| [Minecraft Java](../../capabilities/launcher/minecraft.md) | Prepare instances, choose a loader, check mods and join a server. | [Minecraft accounts](../../capabilities/launcher/minecraft-accounts.md) and [server discovery](../../capabilities/launcher/game-servers.md) require their own checks. |
| [Visual novel library](../../capabilities/launcher/visual-novel-catalog.md) | Match a release, keep a journal and apply the correct engine preset. | [Engine support](../../capabilities/launcher/visual-novel-engines.md) varies by installation. |
| [Mods and packs](../../capabilities/launcher/game-packs.md) | Switch profiles, resolve dependencies, review manual ZIPs and return to the original game. | [Thunderstore](../../capabilities/launcher/thunderstore.md) and [mod providers](../../capabilities/launcher/mod-providers.md) set installation requirements. |
| [Save management](../../capabilities/launcher/saves.md) | Discover a save, back it up and recover the right version. | [Cloud sync](../../capabilities/launcher/cloud-sync.md) has separate access and conflict handling. |
| [Creative tools](../../capabilities/launcher/creative-tools.md) | Reopen an installed tool or a ComfyUI workflow from Work. | Check local requirements. A [creative asset shelf](../guides/creative-assets.md) remains a proposed integration. |
| [Extensions and marketplace](../../capabilities/launcher/marketplace.md) | Add support for a game or build and distribute an extension. | [SDK](../../capabilities/launcher/extension-sdk.md), [trust](../../capabilities/launcher/extension-trust.md) and [agent commands](../../capabilities/launcher/agent-sdk.md) define what can run. |

[Roblox comparison](../../research/launcher/roblox.md) examines provider-owned sessions and the limits of server discovery.

[Browser acceptance](../../areas/rezics-browser.md) · [Library acceptance](../../areas/library.md) · [Launcher acceptance](../../areas/launcher.md) ·
[Shared Web journeys](../../areas/web.md) · [Back to products](../README.md)
