# The local game workbench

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

A fresh or unreadable mode preference opens exactly two choices. **Sign in to REZICS** selects a labeled
mock in development. The distribution build opens the Web Library for browser-managed sign-in and
identifies the result as Web access. **Offline mode** goes directly to the device's library. There is
no account creation, catalogue lookup or metadata prerequisite for local play. A failed or pending
browser handoff leaves the offline choice available.

| Event | Local outcome | Connected services |
| --- | --- | --- |
| First import without connectivity | Pick an executable, name it and optionally select saves. The installation gets a local ID. | No Subject or remote record required. |
| Restart | Reuse the remembered mode and library. A read-only preference store can use a temporary choice. | A remembered choice carries no token. |
| Mock sign-out or simulated expiry | Continue in the same local library with settings and files intact. | The mock has no Kernel authority. |
| Disconnect and reconnect | Keep using installed games, extensions, backups and prepared assets. | Resume available online controls. Reconnection alone authorizes no transfer. |
| Select an online operation in offline mode | An explicit GitHub, catalogue, repair or Web action can request the network. | No background account requirement. Show what needs connectivity. |
| Launch a game with its own account | The game provider decides whether prepared assets and authorization are sufficient. | REZICS sign-in never grants Minecraft ownership or replaces Microsoft authorization. |

The profile belongs to the local OS user. Do not copy files on sign-in or replace installations from a
remote shelf. A Subject can associate multiple installations with one work. Unlinking it leaves the game,
mods and saves intact. [Account data and device boundaries](cloud-sync.md)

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

Version 1 supports declarative controls and bounded JavaScript functions. The host projects display data,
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
| 3. Use game providers | Open Visual novels to import an edition or Minecraft to create an instance. Move either out and keep playing. | [Compiled contributions](../launcher.md#bundled-plugins) and [game providers](plugin-architecture.md) |
| 4. Add independent game support | Let one extension recognize a game and another manage its mods. Inspect the proposed file change before applying it. | [Loader operations](mod-providers.md) and [mod-owned resources](minecraft-models.md) |
| 5. Author and share | Generate a project, test on fixtures, debug, package, and review it in a second offline profile. | [Agent SDK](agent-sdk.md), [commands](commands.md) and [live debugging](debugging.md) |
| 6. Find and distribute | Search included packages offline, search GitHub by topic on request, install a public release or exchange a file. | [Marketplace](marketplace.md) and [GitHub Releases](github-releases.md). Native REZICS extension indexing still needs service work. |

## Capabilities and gaps

This inventory distinguishes source capability from release qualification. The [acceptance matrix](../goals/launcher.capabilities.md)
records executable coverage. The [sync inventory](cloud-sync.md#coverage-and-remaining-work) owns cloud data
classes, including saves, conflict handling and retention.

| Player or author outcome | Available | Missing capability and decisive next check |
| --- | --- | --- |
| Play offline after a clean install | Local startup, mode persistence, import, sessions, diagnostics, archiving, backups and local extension files. | Qualify the packaged Windows build with network blocked from first launch, including a real game restart and restore. |
| Sign in inside the application | Development mock, browser sign-in and a separate device grant for authorized shelf reads. | A desktop account session with secure renewal, revocation, account selection and separately consented sync scopes. Check expiry and switching users without local data loss. |
| Replace a workbench surface | Library layouts, setting and command contributions, game and Overlay views, composed game and download panels with an explicit default. | Stock widgets stay host-owned. Prove independently authored complex workflows and restoration after a provider disappears during a long operation. |
| Add a game | Local paths, Steam and folder import, executable matching, provider collections, selectable settings and scoped loader rules. | Public discovery evidence and movable save root proposals for third-party games. Check ambiguous executables across different editions. |
| Read a visual novel | [Engine inspection](visual-novel-engines.md), catalog, Subject links, reviewed direct-child launch presets, per-installation journals, backups and portable copies. | Verify a real patched release, external save location and process lifetime. Browser storage and launchers that exit before their children need separate adapters. |
| Add a loader | Independent providers, plain files, reviewed ZIPs, renames, ordered lists and script-produced configuration under the mod directory. | Multi-root transactions and custom native tools need further design. Check interrupted updates on a moved installation. |
| Reuse Minecraft capabilities | Scoped Microsoft and offline player selection, Java, Vanilla, Fabric, Forge, NeoForge, versioned mods, packs, worlds, local resource ZIPs and mod-owned data. | Qualify licensed play and real model compatibility. Runtime and loader installers remain compiled adapters. Prove a new loader installation through a public provider contract. |
| Author with an agent | Typed SDK, schema, examples, local project generation, CLI and scoped MCP, fixture debugging and package preparation. | A second local profile exercises transfer. Repeat with the installed CLI on a separate disconnected computer. |
| Install and update independently | Local files and GitHub Releases, digest review, pinned repository, reviewed permissions, dependency plans, rollback and safe mode. | Verified publishers, private repositories, signed provenance and a deeper release history. Check repository transfer and compromised releases. |
| Discover support in REZICS | [Device-authorized shelf](rezics-shelf.md), Subject links, Web game handoff and curated releases for existing package kinds. | [Extension indexing](marketplace.md#rezics-catalogue-boundary) needs service admission and withdrawal rules. Preserve installed files and alternative release sources. |
| Extend privileged behavior safely | QuickJS calls with JSON input, scoped file previews, permission changes and restricted writes by the host. | Process isolation, audit history and emergency revocation before admitting higher-privilege APIs. Verify a hung provider cannot block play. |
| Operate across platforms | Windows x64 is the release target. Local development fixtures cover additional environments. | Independent Linux and macOS packaging, path, shortcut, account-storage and Overlay evidence before claiming support. |
