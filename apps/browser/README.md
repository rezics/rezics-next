# REZICS Browser interface

[Build the browser](../../browser/README.md) · [Workspace](../../browser/docs/workspace.md) ·
[Agents](../../browser/docs/agents.md) · [Remote tabs](../../browser/docs/remote.md)

The new tab page, side panel and resource tabs use the same [shared UI](../../packages/ui/README.md)
as the other REZICS tools. Web and Browser use the same [header, search placement and navigation
styles](../../packages/ui/src/components/platform-bar.tsx). Supply local actions in those slots.
Keep Web routes, account cookies and server dependencies out of the component. Use the shared menu,
responsive dialog, form controls and lists for new actions. Limit local styles to layout and content
such as the file viewer, excerpts and terminal.

Start with the [interactive research workspace](https://storybook.rezics.com/browser/?path=/story/workspace-new-tab--research-desk).
The [Browser catalogue](../browser-extension/README.md#storybook) mounts these components inside an offline
window with sample files, sites and connections. [Reference decisions](../../ref/browser/workspace.md)
map each journey to its sources and remaining platform checks.

The [worker](src/agent/worker.js) handles browser events without the page UI. Vault runs in its own
[component](../vault/development.md#rezics-browser). They exchange approved destinations through the
[workspace contract](../../packages/browser-contract/src/workspace.ts). Native bridges, packaging
and Chromium patches live in [browser](../../browser). Keep permissions and identity separate
when sharing interface code.

Run these commands from the repository root to work on the interface alone.

```sh
bun install --frozen-lockfile --filter @rezics/browser-workspace
bun run --cwd apps/browser typecheck
bun run --cwd apps/browser build
```

Inspect the bundled component in a disposable profile. At desktop and phone widths, select a tab
under **More**, choose **Ask about this tab** and check the displayed address before previewing.
Check that a draft survives switching between a dialog and a bottom sheet. Review the shared header
in Web with and without a compact Zone header when changing its slots.
