# Install REZICS packages and Overlay extensions

[REZICS Library](README.md)

Use the [terminal host](host.md) with the profile that will own the installation.
Keep the package, release and review revision together. Reopen the review when the selected release changes.

## Open-source games

Discover games with
`search-rezics-packages` and JSON `{"kind":"native-game"}`. Use `rezics-package-releases` with the selected
`packageId` to list exact versions and platforms. `review-open-source-release` accepts a JSON `packageId` and
`releaseId` and returns the source declaration, compatible artifact and review revision. Add its `revision`
to that input and submit it to `install-open-source-release`. Use the returned instance ID with `start-game`
on the running Host. If `launch-report` points to game repair, run `repair-open-source-game <instance-id>`
and start the same instance again.

## REZICS packages and Overlay extensions

Pass a JSON file with `kind` of `overlay-panel` or `minecraft-mod` and optional `query` and `cursor` to
`search-rezics-packages`. Use `rezics-package-releases` with `packageId` and an optional `cursor` to list
published releases.

Pass the exact `packageId` and `releaseId` to `preview-rezics-package`. Include `instanceId` for a curated
Fabric mod. The preview lists the requested release and its dependencies, their planned changes and
artifact hashes. Pass the preview JSON to `install-rezics-package`. Installation rechecks the reviewed
plan and verifies each downloaded artifact. Refresh the preview after a catalogue or local package change.
On desktop, use **Versions** on an installed extension or managed online mod to review another release
without searching again. The review lists dependencies and any disabled release that the replacement
will enable.

When Modrinth rate limits a request, the desktop and Host CLI report how long to wait. Mod and pack commands
share that interval for the affected Modrinth service. Retry the command after the delay. A temporary service
outage or a missing release has a separate message.

`list-overlay-extensions` lists installed panels in display order, including each panel's `revision`,
any `fileIssue`, and whether the panel appears in Overlay. Pass the exact `packageId` and current `revision`
to `repair-overlay-extension`, `set-overlay-extension-enabled` with a boolean `enabled`, or
`uninstall-overlay-extension`. Repair uses the installed release and keeps its enablement and position.
The desktop offers **Repair extension** for a missing or damaged panel.
Use the up and down buttons to change display order, or pass `packageIds` in the desired order and the
shared `orderRevision` from `list-overlay-extensions` to `reorder-overlay-extensions`. Include every
installed extension exactly once, including disabled ones. If the order or membership changed, list
the extensions again before retrying.
Disable or remove any enabled dependents before disabling or removing their required extension. The desktop
Extensions list and the active Overlay update after a successful change.

## Develop an extension

Start with [extension commands](../../docs/capabilities/launcher/commands.md).
`extension-init` creates a project. Check a fixture with `extension-test` and inspect a mismatch with
`extension-debug`. `extension-prepare` tests a packed asset and prepares a local release for review.
It does not upload the result. `dev-extension` watches a local manifest. Review any expanded permissions
before restarting. `extension-mcp` serves schema, validation and offline fixtures over standard I/O.
Use the separate `agent-mcp` server for [player-reviewed operations](../../docs/capabilities/launcher/commands.md#player-reviewed-agent-commands).
