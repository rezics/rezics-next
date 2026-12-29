# REZICS Browser

A person can browse normally without an account or model, organize resources in workspaces,
sign in with REZICS Account, manage logins with Vault and delegate approved tasks to an agent.
The browser owns the [Chromium integration](../../browser/README.md). Account owns authentication.
[Vault](../capabilities/vault.md) owns encrypted storage, recovery, grants and sync. Existing
[browser clients](browser.md) remain independent.

## Product boundaries

- Use Chromium, Blink and V8 for Linux, Windows, macOS and Android phones and tablets. Defer Apple
  mobile distribution until upstream and platform rules support that engine. Keep the browser profile
  distinct from stock Chromium. Preserve site sign-in, extension support and ordinary browser controls.
- Build the [Browser interface](../../apps/browser/README.md) with the shared REZICS components, mark, typography
  and navigation. Offer AI actions where people already work with a page, search or tab. Keep ordinary
  browsing and tab management usable without opening an assistant.
- A [workspace](../../browser/docs/workspace.md) brings together live tabs, websites, local files,
  servers, research notes and agent workflows. Let a person switch projects, find a resource,
  read and write side by side, save an answer after review and reopen a chosen set of destinations.
  Persist resource descriptions and local notes. Keep live tab membership scoped to the browser session.
  Reopening a tab cannot reconnect a server or silently transfer a file. Keep protocol adapters separate.
  A shared workspace does not share an account session, file grant or unlocked vault.
- The browser profile opens REZICS Account. The user can check identity and manage sessions without a
  hosted Vault grant. Encrypted sync requires device approval for the same account and a current grant.
  Keep offline use, local unlock and disconnect available. Vault is the password manager. A website only
  receives a login through a user-confirmed, document-bound fill.
- Built-in and external agents must use the same authorization boundary. The owner can identify the
  destination, review what will be shared, stop a task, take over and resume. Keep secrets, authorization
  screens, privileged tabs and input values outside recordings. Separate read access from writes.
- Track upstream Stable releases automatically. Raise a single actionable issue when an update
  cannot proceed. Require a human integration decision before replacing the pin or publishing a release.

## Acceptance and open work

Qualify a pinned binary on every target, including upgrade from the prior profile, branded installation
and removal, signed updates, crash recovery, permissions and ordinary browsing. Check platform-specific
extension behavior on phones and tablets. Confirm a real granted account can pair, sync, disconnect and
use a protected backup offline. Exercise a mismatched account and a revoked device with fictional records.
Check remote host trust, loss of connection and interrupted transfers with a controlled server.
Check agent approval, cancellation and cross-profile isolation in the installed application.

A component build, a clean patch replay or an unpacked development profile proves only that layer.
Native distribution, account-connected workspace sync, team sharing, complete agent workflows and
protocol coverage require separate evidence. Do not describe a development build as a qualified release.
