# Find, review and maintain shared components

[UI components](../README.md)

## Inventory and local review

From the repository root, run [`bun run guide select`](../../../scripts/guide.ts) to compare controls
or `bun run guide --path apps/web/src/feeds/editor.tsx` to find the owner and nearby examples.
For JSON, [`bun scripts/storybook/ui-inventory.ts`](../../../scripts/storybook/ui-inventory.ts) lists
[task choices](../../../scripts/storybook/component-choices.ts) and the modules in the
[export map](../package.json). Components, patterns, hooks and shadcn include helpers and compound
parts. Styles, assets and Editor have separate entry points.

- Module paths start at `packages/ui`. Check the public entry, named runtime exports, source and
  any matching story. A `shownIn` ID points to an example inside another component.
- A task’s `webSource` starts at `apps/web/src`. A `caller` starts at the repository root.
  To review [feed browsing](../../../apps/web/src/features/feed/home.md#feed-browsing),
  find `useContinuousList` and follow the Web example into Home.
- **Source only** means there is no indexed example by component path, companion story, linked use
  or task-linked Web example. Larger examples may still use the module.

## Review a component

In `packages/ui`, run `bun run storybook` to review components. `bun run check` checks formatting,
types, units and selected browser stories including accessibility.

For isolated local agent inspection, follow [Storybook agent access](../../../docs/development/storybook/preview.md#agent-access).
The UI dev server exposes native component documentation through `/mcp`. Use `docs-list` and `docs-show` to check
the available IDs and props. Set Web's `STORYBOOK_UI_URL` to this UI server's origin when composing both catalogues.

[UI browser checks](../tests/stories.test.ts) group shared components and shadcn primitives separately. The
[Editor selection](../../editor/tests/editor-stories.test.ts) uses the same runner in the Editor package. Each selected
file must have passing results. An isolated unnamed-button fixture must fail its accessibility check.
Add interactions to the relevant story and extend the selection when a new file owns that behavior.

Use `bun run test <file>` for one test file. The [test launcher](../scripts/isolated.ts) routes checks
through [Web check placement](../../../apps/web/scripts/check-placement.ts). On Linux it requests a private
network namespace with loopback. Check the runner warning when isolation is unavailable and the test
uses host networking. To reproduce timing failures in stories, editors and overlays,
`bun run test:stories:slow-frames` [delays animation frames](../src/test/slow-frames.ts) by 400 ms.

## shadcn components

When the package has no suitable component, check [SHADCN.md](../SHADCN.md) for the registry,
purpose and add command. The UI and Web projects share [Maia configuration](../components.json)
with Base UI and the Neutral palette. Running `bunx shadcn@latest add <name>` from either package
writes into `packages/ui`.

- The CLI owns `src/shadcn/`. Use explicit `@rezics/ui/shadcn/<name>` entries. Keep examples in
  `src/components/shadcn-<name>.stories.tsx` outside the generated directory. Browse them by use in
  the [UI Library](../../../apps/web/.storybook/README.md#ui-library).
- Add a component in `src/components/` for behavior shadcn lacks, such as a cover or reaction picker.
  Explain that need in its doc comment. Use the upstream control directly where it fits.
- Put reusable field arrangements and interactions in `src/patterns/` with their own `@rezics/ui/<name>`
  entry. Product forms own localized copy, values, validation, permissions and submission.
- [Shared styles](../src/styles.css) supply official Neutral tokens, fonts, dark mode, safe areas, scroll,
  hit targets, animation and logo identity. Keep status colors and aliases on those tokens.
  `aura-canvas` and `aura-surface` are flat surfaces. See [theme and layout](controls.md#theme).

## Update a primitive

The [daily check](../../../.github/workflows/shadcn-sync-check.yml) runs the [age check](../scripts/shadcn-sync-check.ts).
If the sync recorded in [shadcn-sync.json](../shadcn-sync.json) is more than seven days old, the check opens a
shared issue labelled `shadcn-sync`. The check only tracks the issue. Running `bun run shadcn:sync-check`
locally also requires issue access.

For a refresh, run [`bun run shadcn:sync`](../scripts/shadcn-sync.ts) in `packages/ui` with a clean view
of the files it will overwrite. It re-adds the cloned components from `shadcn@latest`, reapplies the
[local patches](../patches/shadcn), refreshes the registry and capability index, pins dependencies,
installs them and records the sync. Inspect the generated diff, especially the patched behavior and
dependency changes. Use `Closes #<issue-number>` to associate the update with its issue.

To refresh only the capability index, run [`bun scripts/shadcn-index.ts`](../scripts/shadcn-index.ts).
With `--offline`, it regenerates [SHADCN.md](../SHADCN.md) from the committed registry snapshot.
