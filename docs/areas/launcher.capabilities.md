# Launcher capability acceptance inventory

The [Launcher brief](launcher.md) and [workbench](../capabilities/launcher/workbench.md) define the player journeys. Record
the commit, package digest, OS and runtime for every release check. Local fixtures never prove a service
or game vendor accepted a real account.

## Desktop jobs

Run `bun run --cwd apps/library <selector>` from the root after installing locked dependencies.
Run [desktop checks](../capabilities/launcher/native-checks.md) sequentially. They share a build directory.

| Actor and fixture | Selector | Remaining evidence |
| --- | --- | --- |
| A player searches visual novels by title, links another public game by ID and reviews minutes and percent on one playthrough. | Library / Installed Games / Link any game in the visual novel importer, Library / Game activity / Minutes and percent on one playthrough, [shelf](../../packages/launcher-core/test/rezics-library.test.ts) and [progress](../../apps/library/src/main/activity-cloud.test.ts) | On a connected device, change the genre. Reopen both game shelves and confirm the exact link, journal and both amounts survive. |
| A player finds a second page of indexed servers, saves an address, enables and disables an extension list and starts a prepared Java installation once. | Library / Installed Games / Servers, Packages / Game support / Server list, `packages/launcher-core/test/game-servers.test.ts` and `packages/launcher-core/test/minecraft-quick-play.test.ts` | Active catalogue release, installed Windows clipboard and real Java status, Microsoft Quick Play and ordinary relaunch against an operator-approved server. |
| A player imports a shared profile, resumes ZIP collection, selects mods for Play, switches to original and recovers an interrupted session. | Library / Mod profiles, Packages / Mod file collections, `src/main/thunderstore.test.ts` and `packages/launcher-core/test/thunderstore.test.ts` | Real Windows Unity game, ordinary and child tracking, hard links across library configurations and interrupted cleanup. |
| A player adds one installation to a chosen Steam account and handles an external shortcut edit. | Library / Installed games / Steam shortcut changed and `src/main/steam-shortcuts.test.ts` | Installed Windows host, real Steam restart and launch, backup restoration. |
| A player changes the Minecraft source, inspects a rejected file and retries after cancellation. | Minecraft Java / Instance / Download sources and `packages/launcher-core/test/minecraft-preparation.test.ts` | Real mirror and origin requests for a licensed game. |
| An author inspects provider runtime, filters local errors and copies a diagnostic. | Packages / Local extension / Provider activity and `src/main/marketplace.test.ts` | Installed native clipboard and real failing providers. |
| A creator finds a saved version beyond the first asset page, reviews a matching file and keeps a copy for offline use. | Library / Creative assets / Connected and [account and file boundaries](../../apps/library/src/main/library-cloud.test.ts) | Connected device, native picker cancellation, file replacement during copy and project return after sign-out. |
| A creator selects one of two Blender paths, pins it beside a game, and returns to a tool-only workspace. | Creative tools / Installed applications / Mixed library and `src/renderer/workspace-model.test.ts` | Restart a packaged profile, verify OS focus after the executable picker and check tool launch alongside a live game. |
| A player chooses offline or mock sign-in, launches twice with a reviewed load order and keeps the library after mock expiry. | `verify:desktop` and `src/renderer/library-mode.test.tsx` | Installed Windows game, save restore, account switch and reconnect. |
| A new user starts the unpacked production executable offline twice and opens the Minecraft add menu. | `verify:package` after `package:windows` | Installer, shortcuts, protocol registration and removal. |
| A player organizes games, detaches instances, switches layout, runs a contributed command and recovers a disabled provider. | `verify:library` | Personal library and Steam artwork cache at scale. |
| A reader imports two novels, edits routes, catalog and launch presets, backs up and restores saves. | `verify:novels` and [`verify:renpy`](../capabilities/launcher/native-checks.md#restore-a-real-renpy-checkpoint) | Patched edition, external saves and installed Windows game. |
| A player creates isolated instances, selects an account and manages local JARs, ZIPs and YSM. | `verify:minecraft` | Licensed play, packs, shader renderer and model loading in-game. |
| A developer opens docked DevTools and edits CSS and React while retaining a draft. Unrelated HTTP clients cannot load source. | `verify:desktop` and `verify:live` | Physical keys and focus on Windows. |

## Host and author jobs

Run `bun test` with the repository-relative selectors below. See the [native guide](../capabilities/launcher/native-checks.md)
for packaged CLI runs and opt-in public metadata checks.

| Task and observation | Test files | Remaining evidence |
| --- | --- | --- |
| Two authors share a game and independent loader. The player edits a real list in a second profile. Watch mode rejects unreviewed grants. | `packages/launcher-contract/src/workbench-examples.test.ts`, `apps/library/src/main/extension-dev.test.ts`, `apps/library/src/main/automation-workbench.test.ts` | Repeat on two disconnected PCs with the distributed SDK. |
| An agent generates a package and tests fixtures through scoped MCP. Required dependencies block activation and recover after installation. | `apps/library/scripts/extension-author.test.ts`, `apps/library/scripts/mcp.test.ts`, `packages/launcher-core/test/dependency-activation.test.ts` | Independent loaders beyond local games. |
| A player shares one VN match list, reviews a CLI or MCP plan and permits a local link, Favorites, backup and a missing Library entry. A partial retry preserves completed actions. | `apps/library/src/main/agent-cloud.test.ts` | Qualify with an installed host and a connected account. |
| A player orders mods, keeps unknown fields and rejects stale changes. Safe mode restores the stock library. | `packages/launcher-core/test/workbench.test.ts`, `apps/library/src/renderer/workbench.test.tsx` | Physical locks, interrupted writes and third-party loaders. |
| A publisher uses the [workflow](../../examples/launcher/github/publish-extension.yml). Recorded metadata exercises tags, repository, digest, redirects, ambiguity and changed installs. | `packages/launcher-core/test/extension-github.test.ts` | Public .rezext release, update and offline reuse. |
| A player previews a transfer between two profiles and handles a conflicting revision on loopback. | `apps/library/src/main/automation-workbench.test.ts`, `packages/client/tests/application-data.test.ts` and Application Data checks below | Database, client generation, account erasure, desktop write grant and two devices. |

### Application Data, Access and generated contracts

```sh
bun run --cwd services/kernel check test/application-data/native.test.ts test/application-data/contract.test.ts test/access/preferences.test.ts test/access/preferences-erasure.test.ts test/access/notification-preferences.test.ts test/access/growth-preferences.test.ts
bun run --cwd services/kernel typecheck --generate-only --emit-client --emit-schema=access,application_data --emit-openapi
```

Use [compiler placement](../development/compiler-check-placement.md) for SQL-backed entrypoints. A refusal
leaves the corresponding acceptance open. The [schema unit](../../services/kernel/test/application-data/contract.test.ts)
checks the wire shape independently. It cannot establish persisted data, self-only authorization, erasure
or replay. The [sync inventory](../capabilities/launcher/cloud-sync.md) tracks each remaining data class.

## Surface coverage

| Surface | In scope | Open evidence or reason for exclusion |
| --- | --- | --- |
| Electron renderer and main | Library, Extensions, game details, IPC, first use, Overlay settings, DevTools and isolated profiles | Installed Windows package and actual OS focus remain open. |
| Host CLI and agents | Discovery, import, inspection, development watch, file review, command execution, mod changes and explicit sync | Separate stdio MCP servers handle author fixtures and [player-reviewed VN plans](../capabilities/launcher/agent-sdk.md#review-a-visual-novel-with-a-local-agent). Neither can execute arbitrary host commands. |
| Overlay | Contributed panels, existing bridge and settings | The [Windows qualification script](../../apps/overlay/tools/qualify-windows.ps1) needs a visible native window, WebView2 and real shortcuts. Hidden checks leave the sidecar off. |
| Kernel and typed client | Typed private Application Data and Launcher settings | Settings are private. There is no anonymous or administrator write journey. Local game operations need no Kernel route. |
| REZICS Web and mobile | Web Library handoff and account preferences | No new extension management or mobile UI ships here. Public discovery of external plugin releases remains open. |
| External providers | Recorded fixtures and anonymous metadata probes | GitHub publication, Microsoft sign-in, gameplay and REZICS account operations require separate evidence. |

## Stock game qualification

Use `bun run --cwd apps/library check`, `bun run --cwd packages/launcher-core check` and
`bun run --cwd packages/launcher-contract check` for the owner suites. The desktop command does not
replace [installed Windows checks](../../apps/library/README.md).

- For a Minecraft player, cover Java selection, exact loader versions, import, installation, repair,
  packs, mods and worlds. Reuse `minecraft-*.test.ts`, `modrinth-*.test.ts` and `world-transfer.test.ts`
  under `packages/launcher-core/test`. Licensed sign-in, real world entry and a second launch remain open.
- For a visual novel player, use `visual-novel.test.ts`, `visual-novel-subjects.test.ts` and
  `save-management.test.ts` in the same directory. Use the separate Linux desktop job above to verify real Ren'Py save and load.
- For an open-source publisher and player, exercise `apps/library/src/main/automation-open-source-release.test.ts`,
  `release-activation.test.ts` and Library / Game downloads / Paused games. Interrupt a build larger than
  2 GiB after five minutes, reopen the profile and check the exact resumed offset, both verified copies
  and the original saves. Real reviewed publication, Web handoff and installed repair require
  a released artifact, immutable source and the admitted publisher.

## External games and private saves

- Game Web owns an admitted external destination and return. Withheld or changed evidence removes the
  link. Preserve existing install review and never grant a game access from a catalogue association.
- Launcher owns protected launch and local-game transfer. Check refusal without a supported sandbox,
  read-only program files, isolated writes, network selection, process exit and a restored independent
  branch on two PCs. Installed Windows and Linux evidence is separate from source acceptance.
- Website and Kernel own game save consent and storage. Check exact requester and account, read-only
  access, denial, disconnect, stale writes, quota, deletion and an independent second game. Keep
  deployment admission closed until configured separately. [User journey](../capabilities/launcher/player-services.md)

## Interruption and recovery

Simulated interruptions cannot establish filesystem durability under power loss or the
behavior of a real store. Qualify these separately on the target platform.

| Failure to introduce | Required observation | Source or remaining evidence |
| --- | --- | --- |
| Interrupt a loader after the first file, after the last file or during cleanup. Rename a destination externally. | Play recovers only verified files or refuses before spawning. An unrelated game remains usable. An archived owner and a missing loader cannot hide the receipt. | [Loader cases](../../packages/launcher-core/test/mod-providers.test.ts). Repeat from a Steam shortcut and a packaged host. |
| Two hosts open the same installation through different names. An outer save root overlaps a child. The owner disappears during handoff. | At most one conflicting operation proceeds. A second profile waits for original-profile recovery. Separate trees stay usable. | [Reservation cases](../../packages/launcher-core/test/installation-locks.test.ts). Repeat with NTFS junctions, a Wine prefix, PID reuse and a live Steam update. |
| Revoke an enabled provider or its saved rollback version, disconnect and reopen. Repeat with ordinary withdrawal. | The known unsafe copy cannot execute. Restore eligibility requires an acceptable artifact. Withdrawal alone leaves existing local use intact. | [Catalogue checks](../../apps/library/src/main/extension-catalogue.test.ts). Verify the installed desktop and an offline restart. |
| Supply a different archive with the same version, cancel midway or lose a generated input. | Report the missing or changed input. Resume verified files without replacing the original profile. Compare the actual reconstructed outputs. | [Manual acquisition](../../packages/launcher-core/test/manual-mod-acquisition.test.ts) and [Thunderstore](../../packages/launcher-core/test/thunderstore.test.ts). Repeat between two real devices. |
| Exhaust disk space or stop the machine between journal, file replacement, directory sync and cleanup. | Preserve unknown files and saves. Retry without repeating committed effects. Never report an unverified restoration as complete. | Record filesystem, build, failure point and before/after tree digests separately for real power loss, forced exit and a failed write. |
