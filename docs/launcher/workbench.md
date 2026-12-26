# The local application workbench

[Workspaces](workspaces.md) combine game installations and [desktop tools](creative-tools.md).
The workbench projects these entries into a shared search and navigation surface. The host still
resolves each typed reference through the corresponding game provider or reviewed tool registry.

Players should be able to bring a new game to Launcher, describe a missing feature to their agent and
share the resulting improvement. A second player should be able to use it without installing a compiler,
opening the REZICS source tree or running an AI model.

[Visual novels](../launcher.md#visual-novels) and [Minecraft Java](minecraft.md) are the first supported
game families. The reader cares about editions, routes, language patches and save locations. A modded
installation needs a precise runtime, loader, content and ownership chain. The [library](library.md)
knows which installation the player chose. Its provider decides what the player can do with it.

Minecraft Java is our most demanding reference journey. It combines authenticated play, multiple runtimes,
multiple loaders, version compatibility, long downloads, dependent content, isolated instances, world
safety and recovery. The [Minecraft contract](minecraft.md) owns those rules.
A standalone executable can use the same library, session manager and backup service without carrying any
of that game's assumptions. An author can add a loader after the game has already been imported.

## Startup and identity

On first use, choose **Sign in to REZICS** or **Offline mode**. Installed builds ask for a
[device name and permissions](rezics-shelf.md) and let the player approve the request in a browser.
The Web Library has a separate browser session. Development opens a labeled mock with **Device access**
available separately. Offline mode opens the local library without registration or a catalogue lookup.

| Event | Local outcome | Connected services |
| --- | --- | --- |
| First import without connectivity | Pick an executable, name it and optionally select saves. The installation gets a local ID. | No Subject or remote record required. |
| Restart | Reuse the remembered mode and library. A read-only preference store can use a temporary choice. | The mode alone carries no token. Remembering a device requires separate consent and protected storage. |
| Sign out or revoke a device | Continue playing with local settings and saves. | Close its private views and cancel its work. Other devices keep their own grants. |
| Mock sign-out or simulated expiry | Continue in the same local library with settings and files intact. | The mock has no Kernel authority. |
| Disconnect and reconnect | Keep using installed games, extensions, backups and prepared assets. | While disconnected, review cached edits under the original device account. Reconnection alone authorizes no transfer. |
| Select an online operation in offline mode | An explicit GitHub, catalogue, repair or Web action can request the network. | No background account requirement. Show what needs connectivity. |
| Launch a game with its own account | The game provider decides whether prepared assets and authorization are sufficient. | REZICS sign-in never grants Minecraft ownership or replaces Microsoft authorization. |

The profile belongs to the local OS user. Do not copy files on sign-in or replace installations from a
remote shelf. A Subject can associate multiple installations with one work. Unlinking it leaves the game,
mods and saves intact. [Account data and device boundaries](cloud-sync.md)

On a narrow workspace, scroll the game tabs or open **All game sections** at the end of the row.
The menu lists the same available sections as the tabs, including active game contributions.
Changing sections keeps the selected tab visible.

## Extension ownership

The desktop should ship as a useful default collection of features. A player can change one surface or
one game's management rules independently. A reset or disabled provider must leave the host able to
start, inspect installations and recover the profile.

| Owner | Responsibility |
| --- | --- |
| Host | Local IDs, file selection, process and session ownership, install review, scoped file changes, backup and recovery, credentials, permissions and compatibility enforcement. |
| Workbench | Navigation, commands, view selection, status, accessible controls and a safe default when an extension goes away. |
| Game provider | Recognition, supported versions, preparation, launch requirements, settings and save conventions for its game. |
| Loader provider | Its own way to list, import, enable, disable, order and validate content. Several can target one game. |
| Content provider | Search, release metadata, compatibility, integrity and retrieval. Different providers can supply the same kind of content. |
| REZICS | Native identity, portable private data, Subject associations, community discovery and governance. |
| GitHub | Primary public source and release location for player-authored extensions. An author can share a direct link without an entry in a REZICS catalogue. |

The workbench uses stable extension and contribution IDs. [Versioned package dependencies](extension-dependencies.md)
are independent of contribution targets. A missing required package blocks activation across the workbench,
including library groups and resource managers. Optional integrations can be absent. A game declared by one extension
becomes a target for another. A missing target leaves the dependent features dormant. Resolving targets
precedes selecting a provider, so installation order has no effect. Keep distinct providers visible and
let the player select one. On disk, `local`, `visual-novel` and `minecraft` still describe storage and
launch behavior. New overlay views, game matches and loader rules require no additions to that union.

Version 1 supports declarative controls and [isolated JavaScript and WebAssembly providers](extension-sdk.md#script-contract).
The host projects display data,
validates results and owns side effects. A script receives only its declared operation's inputs. The
[existing compiled plugins](../launcher.md#bundled-plugins) still include privileged React and native code.
A compiled integration must gain a tested public equivalent before its private implementation can be removed.
Do not give downloaded extensions a main-process module loader, raw Electron bridge or ambient OS access.

The approach uses [VS Code's manifest model](https://code.visualstudio.com/api/references/extension-manifest)
and [portable distribution](https://code.visualstudio.com/api/working-with-extensions/publishing-extension).
[VS Code documents its runtime permissions](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security).
The desktop keeps guest scripts separate from those OS privileges. The distinction between game recognition
and a mod installer also follows [Vortex's public API](https://github.com/Nexus-Mods/Vortex/blob/master/packages/vortex-api/README.md).
A game mod itself can contain executable code. A successful manifest or hash check says nothing about whether
the player should trust that mod.

## From a local fix to a shared extension

1. Inspect the installed capabilities with `extension-context`. Reuse a game target or define one.
2. Prefer an existing directory or list strategy where it fits. For a distinct loader protocol, write a
   function that reads a redacted fixture and proposes the next state. Include a separate test for unknown
   fields and malformed input. [Extension SDK](extension-sdk.md)
3. Use `dev-extension` on a local copy, exercise a failed edit, then preview and apply a small real change.
   Check recovery and inspect the files outside the changed folder. [Agent commands](commands.md)
4. Validate and pack only the reviewed manifest. Inspect scripts and examples for personal data. Publish
   the same file as a [GitHub Release](github-releases.md) or hand it directly to another player.
5. On a second profile, review the publisher claim, actual repository, digest, targets, scripts and file
   effects. Missing game support should be fixable by installing that game provider separately.

## Delivery stages

Each row identifies a player or author action and its owning contract. The stages build on one local
profile. Completing a later desktop feature never implies release approval or live service availability.

| Stage | What to try | Contract and evidence |
| --- | --- | --- |
| 1. Start locally | Choose offline or the development mock, import games, organize collections, restart and play. | [Library](library.md) and [native checks](native-checks.md) |
| 2. Change the workbench | Install an extension, inspect permissions and requirements, change a surface and disable its provider. | [SDK](extension-sdk.md), [trust](extension-trust.md) and [dependency plans](extension-dependencies.md) |
| 3. Use game providers | Open Visual novels to import an edition or Minecraft to create an instance. Move either out and keep playing. | [Compiled contributions](../launcher.md#bundled-plugins) and [game providers](plugin-architecture.md#choose-game-support) |
| 4. Add independent game support | Let one extension recognize a game and another manage its mods. Inspect the proposed file change before applying it. | [Loader operations](mod-providers.md) and [mod-owned resources](minecraft-models.md) |
| 5. Author and share | Generate a project, test on fixtures, debug, package, and review it in a second offline profile. | [Agent SDK](agent-sdk.md), [commands](commands.md) and [live debugging](debugging.md) |
| 6. Find and distribute | Search installed packages, GitHub or REZICS. Review a signed release or exchange a file. | [Marketplace](marketplace.md) and [GitHub Releases](github-releases.md). |

## Capabilities and gaps

This inventory distinguishes source capability from release qualification. The [acceptance matrix](../goals/launcher.capabilities.md)
records executable coverage. The [sync inventory](cloud-sync.md#coverage-and-remaining-work) owns cloud data
classes, including saves, conflict handling and retention.

| Player or author outcome | Available | Missing capability and decisive next check |
| --- | --- | --- |
| Play offline after a clean install | Local startup, mode persistence, import, sessions, diagnostics, archiving, backups and local extension files. | Qualify the packaged Windows build with network blocked from first launch, including a real game restart and restore. |
| Sign in inside the application | Named devices, optional protected renewal, per-device permission review and revocation. | Run two real accounts through offline startup, renewal, a lost reply, switching users and revocation. |
| Replace a workbench surface | Library layouts, setting and command contributions, game and Overlay views, composed game and download panels with an explicit default. | Stock widgets stay host-owned. Prove independently authored complex workflows and restoration after a provider disappears during a long operation. |
| Add a game | Steam and folder import, provider evidence, edition matching, reviewed save folders and scoped loader rules. | Check ambiguous executables across two patched editions with the same Subject. |
| Read a visual novel | [Engine inspection](visual-novel-engines.md), Subject links, launch presets, journals, portable saves, optional Windows process tracking and manual finish. | Verify a patched release and external save location. Check a launcher that exits before the game, a detached process and lost tracking. |
| Add a loader | Independent providers, reviewed files and ZIPs, renames, ordered lists and scripted configuration across approved roots. | Check interrupted updates on a moved installation. Native third-party tools need a distinct trust model. |
| Reuse Minecraft capabilities | Scoped Microsoft and offline player selection, Java, Vanilla, Fabric, Forge, NeoForge, versioned mods, packs, worlds, local resource ZIPs and mod-owned data. | Qualify licensed play and real model compatibility. Runtime and loader installers remain compiled adapters. Prove a new loader installation through a public provider contract. |
| Author with an agent | Typed SDK, schema, examples, local project generation, CLI and scoped MCP, fixture debugging and package preparation. | A second local profile exercises transfer. Repeat with the installed CLI on a separate disconnected computer. |
| Install and update independently | Local files, GitHub Releases and signed REZICS listings, repository identity, reviewed permissions, rollback and safe mode. | Verify repository transfer, key custody and retirement on an installed build. Private repositories are outside the public catalogue. |
| Discover support in REZICS | [Authorized shelves](rezics-shelf.md), Subject links, Web handoff, [publisher review and release history](marketplace.md#rezics-catalogue-boundary), reporting, withdrawal and revocation. | Check an already installed release after revocation and an independent file update while offline. |
| Extend privileged behavior safely | Isolated QuickJS and WebAssembly execution, bounded activity history, reviewed file operations, cancellation and interruption for play. | Verify a hung provider cannot block play on packaged Windows. Keep additional native privileges out of guest scripts. |
| Move a game to a second computer | [Data and sync](cloud-sync.md), selected Library sources, linked installations, private save branches and reviewed Activity. | Complete the two-computer journey after a conflict, a clear, an interrupted transfer and a lost acknowledgement. |
| Review background work | [Task Hub](tasks.md) collects Host work and local recovery choices. Agents request a reviewed plan for a selected installation. | Interrupt a backup and resume from the installed desktop with the network disconnected. |
| Operate across platforms | Windows x64 is the release target. Local development fixtures cover additional environments. | Independent Linux and macOS packaging, path, shortcut, account-storage and Overlay evidence before claiming support. |
