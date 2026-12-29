# Debugging the desktop Launcher

Use Electron's own renderer tools and a Node debugger for the host. The automated checks use the
Playwright Electron API. They start their own instance with a temporary profile and leave the user's
keyboard, pointer and existing windows alone.

Run the following at the repository root after installing the locked dependencies. The development
scripts use the installed Node runtime with native TypeScript support.

| Command | Behavior |
| --- | --- |
| `bun run --cwd apps/launcher dev` | Debug build with source maps, local assets and a mock account. Press F12 or Ctrl+Shift+I to toggle DevTools. |
| `bun run --cwd apps/launcher dev:live` | Local Vite server, React Fast Refresh and CSS updates inside the real Electron window. |
| `bun run --cwd apps/launcher debug:live` | Same live editing, opens docked DevTools and enables the main process inspector on `127.0.0.1:9229`. |
| `bun run --cwd apps/launcher debug` | Inspect the bundled renderer, preload and main process without the Vite server. |
| `bun run --cwd apps/launcher verify:desktop` | Build and [exercise a hidden desktop](native-checks.md) with Playwright and capture evidence under `apps/launcher/.temp/desktop-checks`. |
| `bun run --cwd apps/launcher verify:live` | Apply test CSS and React edits through Vite while preserving a draft URL, app origin, HTTP isolation and preload. |

The live commands use `apps/launcher/.temp/live-profile`. Use this profile for CLI edits that should
appear in the live window. Use the tray's **Quit Launcher** action before switching builds. Build and
verification commands share an output directory. A renderer edit can preserve React state where Fast
Refresh supports it. For main or preload edits, quit and rerun the command.

## Debug a player action

1. In DevTools, inspect the UI, Console, Network and Sources. Set a breakpoint on the renderer call and
   reproduce the action. Select the isolated preload execution context to inspect the bridge. Requests
   made by main or the host CLI run outside the renderer's Network panel.
2. Start `debug:live` and attach VS Code's Node debugger to the loopback inspector. Set a breakpoint
   in [desktop RPC](../../../apps/launcher/src/main/rpc.ts) or the [extension host](../../../packages/launcher-core/src/extensions/workbench.ts).
   Use the main process to inspect file plans and provider requests. Keep authorization headers, private
   paths and save contents out of shared traces.
3. For an early startup breakpoint, run `bun run --cwd apps/launcher build --debug`. From
   `apps/launcher` run `bunx --no-install electron --inspect-brk=127.0.0.1:9229 .` and attach before resuming.

The following VS Code configuration assumes the monorepo root is open.

```json
{
  "type": "node",
  "name": "Attach to Launcher main",
  "request": "attach",
  "address": "127.0.0.1",
  "port": 9229,
  "sourceMaps": true,
  "outFiles": ["${workspaceFolder}/apps/launcher/.temp/app/**/*.mjs"]
}
```

Inspector access gives the debugger control of the application. Keep it local and close the debug
process when done. Production builds have no development server, mock account or DevTools shortcut.
The live renderer keeps `rezics-launcher://app/`, context isolation, the preload allowlist, sandbox and
sender checks. A short-lived loopback server exchanges a per-launch challenge and proof with the host.
Only development HTML receives the nonce and WebSocket endpoint for refresh.

## Choosing tools

[Electron renderer tools](https://www.electronjs.org/docs/latest/tutorial/application-debugging)
and [main process debugging](https://www.electronjs.org/docs/latest/tutorial/debugging-main-process)
cover different breakpoints. [Vite's JavaScript API](https://vite.dev/guide/api-javascript)
and [CSP support](https://vite.dev/guide/features#content-security-policy) fit the existing build.
[electron-vite](https://electron-vite.org/guide/hmr-and-hot-reloading) is an option if the project later
consolidates builds and wants automatic host restarts. The existing Bun build still serves the independent
headless command. [Playwright's Electron API](https://playwright.dev/docs/api/class-electron)
is experimental. Retest launch, IPC and clean shutdown when updating either dependency.
