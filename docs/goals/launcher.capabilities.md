# Launcher capability acceptance inventory

The [Launcher goal](launcher.md) covers the stock desktop and independently distributed extensions.
The [workbench contract](../launcher/workbench.md) owns behavior and the remaining platform work.
This inventory identifies the checks that a maintainer can repeat. Source fixtures are versioned with
their tests. Record the exact commit, package digest, OS and runtime alongside each run. The sample games
and provider responses here have no released-game or public-service provenance.

## Desktop jobs

Run the following selectors at the repository root after installing the locked dependencies.
The [native verification guide](../launcher/native-checks.md) describes captured evidence and limits.
Keep the two desktop commands sequential because both replace the build directory.

| User job and actor | Source fixture and observable result | Executable selector | Remaining release evidence |
| --- | --- | --- | --- |
| Start without an account, switch modes and restart as a local player | A new Electron profile shows exactly two actions. The mock expires without losing imports. The local game process reads the reviewed load order, exits successfully and plays again after the host restarts offline. | `bun run --cwd apps/launcher verify:desktop` and `bun test ./apps/launcher/src/renderer/launcher-mode.test.tsx` | Disconnect a clean installed Windows machine from first launch. Check a real game, save restore, account switch and reconnect. |
| Add a game and independently supply a new loader as two authors | The [examples](../../examples/launcher/extensions/README.md) include the Starlight executable match, independent list, rename and script loaders, a library layout and a Minecraft command. Validate the schema, reject expanded authority during live editing and transfer a packed file to a player profile. | `bun test ./packages/launcher-contract/src/workbench-examples.test.ts ./apps/launcher/src/main/extension-dev.test.ts ./apps/launcher/src/main/automation-workbench.test.ts` | Repeat from only the published SDK and packaged host. The public loader contract currently covers manually imported local games. |
| Manage a modded game as a player | Temporary mod files, Windows lists and JSON settings verify ordering, enablement, unknown settings, stale previews, broken providers, concurrent changes, restart and recovery. Safe mode returns to the stock library. | `bun test ./packages/launcher-core/test/workbench.test.ts ./apps/launcher/src/renderer/workbench.test.tsx` and `verify:desktop` | Physical file locks, interrupted writes, large collections and real loader interoperability need independent qualification. |
| Share or update support directly through GitHub | Recorded release metadata and bytes cover repository, tag, asset, digest, redirect, ambiguous selection and changed installation. The [author workflow](../../examples/launcher/github/publish-extension.yml) belongs in the author's repository. | `bun test ./packages/launcher-core/test/extension-github.test.ts` | Verify a public release and update in an authorized test repository, then disconnect. No live publication is part of the fixture. |
| Move portable preferences as an authorized owner | Two profiles, explicit preview, version and request key. A loopback service exercises caller conflict handling. The Access suite uses separate authenticated account owners and account erasure. | `bun test ./apps/launcher/src/main/automation-workbench.test.ts ./packages/client/tests/launcher-preferences.test.ts` and the Access command below | Run the database-backed route, client generation, packaged caller and two-device journey against an admitted REZICS service. No desktop grant for these writes is available yet. |
| Diagnose and edit a running window as a developer | Electron toggles docked DevTools through input events. Vite updates actual CSS and a React heading in a hidden window. A draft URL survives both edits. Unrelated HTTP clients cannot load the development source. | `bun run --cwd apps/launcher verify:desktop` and `bun run --cwd apps/launcher verify:live` | Physical key delivery, focus and a debugger attached to a packaged diagnostic build are outside these tests. |

### Access and generated contracts

```sh
bun run --cwd services/kernel check test/access/preferences.test.ts test/access/preferences-erasure.test.ts test/access/notification-preferences.test.ts test/access/growth-preferences.test.ts
bun run --cwd services/kernel typecheck --generate-only --emit-client --emit-schema=access --emit-openapi
```

Use [compiler placement](../development/compiler-check-placement.md) for SQL-backed entrypoints. A refusal
leaves the corresponding acceptance open. The [schema unit](../../services/kernel/test/access/launcher-preferences-schema.test.ts)
checks the wire shape independently. It cannot establish persisted data, self-only authorization, erasure
or replay. The [sync inventory](../launcher/cloud-sync.md) tracks each remaining data class.

## Surface coverage

| Surface | In scope | Open evidence or reason for exclusion |
| --- | --- | --- |
| Electron renderer and main | Library, Extensions, game details, IPC, first use, Overlay settings, DevTools and isolated profiles | Installed Windows package and actual OS focus remain open. |
| Host CLI and agents | Discovery, import, inspection, development watch, file review, command execution, mod changes and explicit sync | A dedicated MCP interface remains open. No agent is required for player operations. |
| Overlay | Contributed panels, existing bridge and settings | The [Windows qualification script](../../apps/overlay/tools/qualify-windows.ps1) needs a visible native window, WebView2 and real shortcuts. Hidden checks leave the sidecar off. |
| Kernel and typed client | Account preferences only for this workbench slice | Settings are private. There is no anonymous or administrator write journey. Local game operations need no Kernel route. |
| REZICS Web and mobile | Web Library handoff and the existing shared preferences wire | No new extension management or mobile UI ships here. Public discovery of external plugin releases remains open. |
| External providers | Recorded GitHub metadata and fixtures for existing game sources | Live GitHub, Microsoft, Minecraft, Modrinth and account service acceptance requires provisioned access. |

## Stock game qualification

Use `bun run --cwd apps/launcher check`, `bun run --cwd packages/launcher-core check` and
`bun run --cwd packages/launcher-contract check` for the owner suites. The desktop command does not
replace [installed Windows checks](../../apps/launcher/README.md).

- For a Minecraft player, cover Java selection, exact loader versions, import, installation, repair,
  packs, mods and worlds. Reuse `minecraft-*.test.ts`, `modrinth-*.test.ts` and `world-transfer.test.ts`
  under `packages/launcher-core/test`. Licensed sign-in, real world entry and a second launch remain open.
- For a visual novel player, use `visual-novel.test.ts`, `visual-novel-subjects.test.ts` and
  `save-management.test.ts` in the same directory. Verify one real Ren'Py installation separately.
- For an open-source publisher and player, exercise `apps/launcher/src/main/automation-open-source-release.test.ts`
  and `release-activation.test.ts`. Real reviewed publication, Web handoff and installed repair require
  a released artifact, immutable source and the admitted publisher.
