# Product areas and acceptance

These briefs describe outcomes, owners, dependencies and acceptance criteria. A capabilities
file records the cases used by a particular area. Some are consumed directly by the release tools.
[Public scope](../products/scope.md) determines availability. See [how products fit together](../products/model.md)
for journeys that use several areas.

For any operation over growing data, use the [complete operation](../architecture/scale.md#bounded-operations)
as the unit of acceptance. Include the caller who loses the fast path. Link the owner's cost and
record any unserved case here in the relevant brief. [Performance](performance.md#large-data-acceptance)
owns deployment evidence.

- [Accounts and platform gates](accounts.md)
- [Vault](vault.md)
- [Semantic catalogue and Zones](semantic.md)
- [Benchmarks](benchmarks.md)
- [Openings](openings.md) — private requests, venue planning and confirmed bookings
- [Search and composition](search.md)
- [Geo](geo.md) — closed by default behind individual account grants
- [Content and communities](content.md)
- [Site Messaging](messaging.md)
- [Subject-connected knowledge workspaces](knowledge-workspaces.md) — Content owns the coordinating contract
- [Commerce](commerce.md) — closed; inactive by default
- [Economy](economy.md) — later private capability
- [Library and Collections](library.md) · [REZICS Library across devices](library.md#cross-device-acceptance)
- [Imports](imports.md)
- [Browser clients](browser.md)
- [REZICS Browser](rezics-browser.md)
- [Web and Auth interfaces](web.md)
- [Complete editor product](editor.md) — shared editor, reading, preferences and host integration
- [Performance outcomes and workloads](performance.md)
- [Launcher in REZICS Library](launcher.md) · [Capability acceptance](launcher.capabilities.md)

## Maintaining a brief

Keep the user outcome, the smallest decisive observation and links to the current owner contracts.
Identify independent owners and any access or external condition. Update a linked capability
inventory when its observable outcome changes. Keep live tasks and session state out of these files.

[Development workflow](../development/README.md) · [Open outcomes](../development/tasks/README.md) ·
[Verification](../development/verification.md)
