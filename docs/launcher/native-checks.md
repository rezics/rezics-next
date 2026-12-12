# Hidden Electron checks

Run the desktop check from the repository root after `bun install --frozen-lockfile`. Use the workspace Bun,
Node with built-in TypeScript support (verified with Node 26.5), and the Electron runtime pinned in the
[Launcher package](../../apps/launcher/package.json).

```sh
bun run --cwd apps/launcher verify:desktop
```

The command builds the complete debug app and runs [the Playwright script](../../apps/launcher/scripts/verify-desktop.ts).
The script uses the installed Electron package's binary. If a linked checkout shares an existing runtime,
point `REZICS_TEST_ELECTRON` at the matching Electron executable before running the command.

```powershell
$env:REZICS_TEST_ELECTRON = 'C:\path\to\electron.exe'
bun run --cwd apps/launcher verify:desktop
```

To rerun the same build, use `node scripts/verify-desktop.ts` in `apps/launcher`. It checks for the debug marker
and built renderer before launch. Run builds and [live development checks](debugging.md) sequentially.
Each replaces the same `.temp/app` directory.

## What runs

[Playwright launches Electron](https://playwright.dev/docs/api/class-electron) with
`REZICS_LAUNCHER_TEST_HEADLESS=1` and a fresh `--user-data-dir`. The debug app suppresses its window and tray.
The script verifies the profile path, hidden window and `rezics-launcher://app/` origin. It points REZICS services
at a loopback fixture, blocks renderer HTTP requests and refuses host provider fetches and external links.
An unexpected request or renderer error fails the check. This is application-level isolation. Release
qualification still needs a network-disconnected machine.

- A clean profile offers sign-in and offline mode. The renderer goes offline, opens the empty library and
  keeps the choice across a page reload. After local imports, mock sign-in and expiry leave the games accessible.
- Separate Host CLI processes pack, review and install the [Starlight, Starlight Loader and Shelves samples](../../examples/launcher/extensions/README.md).
  The open renderer must reflect each change. The check selects compact and grouped library layouts, reloads,
  runs a game command and checks the stock library in safe mode.
- The loader review must leave the fixture configuration untouched until approval. The script reads the actual
  JSON file after enabling, reordering and restoring mods, including an unrelated setting that must survive.
- The check measures horizontal overflow at 680 × 580 in light mode and 1120 × 700 in dark mode. It measures the
  Overlay switch and thumb, toggles the switch and verifies the preference through the Host CLI.
- The script emits [Electron input events](https://www.electronjs.org/docs/latest/api/web-contents#event-before-input-event)
  for F12 and the platform shortcut in the main process. It checks whether docked DevTools opens and closes
  while the window stays hidden. Physical keyboard delivery and desktop focus remain outside this check.

The check compiles a small windowless game fixture using the workspace Bun executable. It launches the
game with the renderer offline and Overlay disabled, checks its actual load order and successful exit,
then restarts Electron with the same profile and plays again in safe mode. The other game is an inert
file used only for sorting. For packaged builds, native Overlay behavior and licensed Minecraft
launches, follow the [Launcher acceptance checks](../../apps/launcher/README.md). This run needs no REZICS
account, game installation or GitHub publication.

## Standalone Windows command

After building the Windows x64 Overlay, run the bundled CLI tests against an unpacked candidate on
Windows. The first run through a game and its loader exercises author validation, packing, IPC with
a test host, the local script engine and recovery after the host closes. The second uses a loopback
fixture and two profiles for settings sync. Neither needs an installer, public service or desktop input.

```powershell
bun run --cwd apps/launcher package:windows --unpacked
$env:REZICS_TEST_PACKAGED_HOST = '1'
try {
  bun test ./apps/launcher/src/main/automation-workbench.test.ts
} finally {
  Remove-Item Env:REZICS_TEST_PACKAGED_HOST
}
```

The package step uses the current workspace Bun directly on Windows x64, including a pinned canary.
The [Bun CPU requirements](https://bun.com/docs/installation#cpu-requirements) describe the single
x64 runtime and runtime selection of instruction sets. Cross-builds still target Windows x64.

## Evidence

Each run prints its own `apps/launcher/.temp/desktop-checks/run-*` directory. Inspect `result.json` for
viewport measurements, switch dimensions and errors. Full-page PNGs capture only the app renderer.
A failure after tracing starts also saves a [Playwright trace](https://playwright.dev/docs/api/class-tracing)
as `trace.zip` and, when the renderer is available, `failure.png`. The script closes Electron and removes
its private profile, mock games and local packages on exit. Keep traces local because they can contain file paths.
