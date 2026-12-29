# Native Electron checks

Run the desktop check from the repository root after `bun install --frozen-lockfile`. Use the workspace Bun,
Node with built-in TypeScript support (verified with Node 26.5), and the Electron runtime pinned in the
[Launcher package](../../../apps/launcher/package.json).

```sh
bun run --cwd apps/launcher verify:desktop
```

The command builds the complete debug app and runs [the Playwright script](../../../apps/launcher/scripts/verify-desktop.ts).
The script uses the installed Electron package's binary. If a linked checkout shares an existing runtime,
point `REZICS_TEST_ELECTRON` at the matching Electron executable before running the command.

```powershell
$env:REZICS_TEST_ELECTRON = 'C:\path\to\electron.exe'
bun run --cwd apps/launcher verify:desktop
```

If Electron stops with **Socket path too long** in a Unix worktree, set
`REZICS_TEST_TMPDIR` to a short, disposable directory created for this run under the primary
checkout’s `.temp/`. Remove it after Electron exits. The profile and home stay inside the
fixture sandbox.

To rerun the same build, use `node scripts/verify-desktop.ts` in `apps/launcher`. It checks for the debug marker
and built renderer before launch. Run builds and [live development checks](debugging.md) sequentially.
Each replaces the same `.temp/app` directory.

## What runs

The native checks drive a real Electron browser window through the Playwright protocol. A disposable profile
and the debug marker are mandatory for the hidden test mode. The host denies external requests and the scripts
record renderer requests, exceptions and screenshots. The game checks supply file picker answers pointing at
local fixtures. Their IPC handlers, permissions, stores and file operations are the application code.

Run the following from the repository root, one build at a time.

```sh
bun run --cwd apps/launcher verify:library
bun run --cwd apps/launcher verify:library-scale
bun run --cwd apps/launcher verify:novels
bun run --cwd apps/launcher verify:minecraft
bun run --cwd apps/launcher verify:live
```

- [Library](../../../apps/launcher/scripts/verify-library.ts) imports synthetic Steam and Prism folders, edits
  games, detaches and reattaches a Minecraft instance, creates manual and dynamic groups, changes covers
  and appearance, and checks two window sizes. Game support shows the installed Starlight collection
  and keeps the built-in games available when the extension is disabled. It tests a missing dependency, reviewed installation,
  disable impact, recovery, a game command and replacement views. Simulated connectivity exercises the
  mock account's online surface. All outbound requests remain blocked.
- [Visual novels](../../../apps/launcher/scripts/verify-novels.ts) imports Ren'Py and TyranoScript fixtures,
  keeps two journals separate, checks language and patch labels through review and reload, tests
  catalog and restore, and checks a saved reading query
  across reload and archive recovery.
- [Minecraft](../../../apps/launcher/scripts/verify-minecraft.ts) creates two Fabric instances, selects local
  players and changes a single instance's content. It disables a manual JAR, switches instances and
  returns to review the current Fabric requirement before undo. It checks the filename and original
  bytes on both sides of confirmation, a missing Fabric ID in JAR review and after reload, toggling, model
  resources, resource and shader ZIPs, wrong-instance isolation and persistence. The files are synthetic.
  No Java game client, Microsoft identity or licensed model is required or validated.
- [Live mode](debugging.md) exercises the loopback development server, renderer isolation and state
  preservation through CSS and React edits.

To reuse one complete debug build, run `node scripts/verify-library.ts`, `node scripts/verify-novels.ts`
and `node scripts/verify-minecraft.ts` from `apps/launcher`. Capture files are scoped to the individual run.

[Playwright launches Electron](https://playwright.dev/docs/api/class-electron) with
`REZICS_LAUNCHER_TEST_HEADLESS=1` and a fresh `--user-data-dir`. The debug app suppresses its window and tray.
The script verifies the profile path, hidden window and `rezics-launcher://app/` origin. It points REZICS services
at a loopback fixture, blocks renderer HTTP requests and refuses host provider fetches and external links.
An unexpected request or renderer error fails the check. This is application-level isolation. Release
qualification still needs a network-disconnected machine.

- A clean profile offers sign-in and offline mode. The renderer goes offline, opens the empty library and
  keeps the choice across a page reload. After local imports, mock sign-in and expiry leave the games accessible.
- Separate Host CLI processes pack, review and install the [Starlight, Starlight Loader and Shelves samples](../../../examples/launcher/extensions/README.md).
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
launches, follow the [Launcher acceptance checks](../../../apps/launcher/README.md). This run needs no REZICS
account, game installation or GitHub publication.

## Restore a real Ren'Py checkpoint

On Linux x64 with X11 or a private Xvfb display, put the
[8.6.2 SDK tarball](https://www.renpy.org/dl/8.6.2/renpy-8.6.2-sdk.tar.bz2) under `.temp/`.
The [desktop driver](../../../apps/launcher/scripts/verify-renpy.ts) checks the
[published SHA-256](https://www.renpy.org/dl/8.6.2/checksums.txt) before extracting the Linux runtime
with GNU tar and bzip2. It uses the [original short scene](../../../examples/launcher/renpy/) in a disposable
home. Keep the SDK and generated game out of Git.

```sh
REZICS_TEST_RENPY="$PWD/.temp/renpy-8.6.2-sdk.tar.bz2" bun run --cwd apps/launcher verify:renpy
```

The first offline session imports two editions sharing one Ren'Py profile, plays the first and waits
for the automatic backup after exit.
With Electron closed, the driver removes both synthetic save directories. A second session checks that **Saves** names the affected edition and blocks restoration until
the player acknowledges it. It restores both slots, compares the bytes and launches the game again.
Only Ren'Py's `after_load` label can report the saved story variable. Inspect `saved.png`,
`destinations.png` and `returned.png` in the printed directory. This run covers the Linux runtime
with a local save profile. Check patched releases and installed Windows builds separately.

## Large libraries

The [scale check](../../../apps/launcher/scripts/verify-library-scale.ts) seeds 937 local games in an
isolated profile, including 93 linked to Subjects. It checks the initial 60 cards, all names after
expansion, the last game, filters, keyboard navigation, view persistence and focus when returning
to the last batch. The receipt includes measured times for that machine. No timing threshold is
required to establish functional coverage.

## Standalone Windows command

After building the Windows x64 Overlay, run the bundled CLI tests against an unpacked candidate on
Windows. The first run through a game and its loader exercises author validation, packing, IPC with
a test host, the local script engine and recovery after the host closes. The second uses a loopback
fixture and two profiles for settings sync. Neither needs an installer, public service or desktop input.

```powershell
bun run --cwd apps/launcher package:windows --unpacked
$env:REZICS_TEST_PACKAGED_HOST = '1'
try {
  bun test ./apps/launcher/src/main/automation-workbench.test.ts ./apps/launcher/scripts/extension-author.test.ts ./apps/launcher/scripts/mcp.test.ts
} finally {
  Remove-Item Env:REZICS_TEST_PACKAGED_HOST
}
```

The package step uses the current workspace Bun directly on Windows x64, including a pinned canary.
The [Bun CPU requirements](https://bun.com/docs/installation#cpu-requirements) describe the single
x64 runtime and runtime selection of instruction sets. Cross-builds still target Windows x64.
The installer step runs electron-builder on Node so that its Windows icon converter runs on the same runtime.

## Packaged Windows desktop

Run `bun run --cwd apps/launcher verify:package` after either Windows packaging command. The
[release check](../../../apps/launcher/scripts/verify-package.ts) starts the actual unpacked executable
in a disposable profile. Two short-lived windows appear. Playwright verifies `app.isPackaged`, the
application archive, production sign-in behavior across connectivity changes, both default collections and
the remembered offline choice on restart. It opens the Minecraft menu and checks both actions.
The test simulates connectivity changes while intercepting HTTP requests and never opens the browser.
When OS-backed encryption is available it recovers a synthetic probe after restart. No real credential
is read. The receipt distinguishes a completed round trip from unavailable storage.
The release check never enables the hidden debug path or installs the application. Installed shortcuts,
protocol registration and licensed gameplay require separate checks.

## Optional public provider checks

The [provider probe](../../../apps/launcher/scripts/verify-providers.ts) requires explicit network opt-in.
Run it from the repository root. It accepts a list of groups. Without a list it checks every group.

```sh
bun --no-env-file --no-install apps/launcher/scripts/verify-providers.ts --live minecraft modrinth github-search
bun --no-env-file --no-install apps/launcher/scripts/verify-providers.ts --live github-release
```

The probe makes bounded anonymous metadata requests. A Forge recommendation is optional. An empty public
topic can be a successful response. GitHub release lookup uses a public project with no Launcher asset as
a negative control. A quota failure leaves this check open. No command here publishes a listing, installs a
remote artifact, obtains credentials or verifies gameplay.

## Evidence

Each run prints its own `apps/launcher/.temp/desktop-checks/run-*` directory. Inspect `result.json` for
viewport measurements, switch dimensions and errors. Full-page PNGs capture only the app renderer.
A failure after tracing starts also saves a [Playwright trace](https://playwright.dev/docs/api/class-tracing)
as `trace.zip` and, when the renderer is available, `failure.png`. The script closes Electron and removes
its private profile, mock games and local packages on exit. Keep traces local because they can contain file paths.
