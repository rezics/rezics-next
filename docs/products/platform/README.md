# Identity and integrations

Start with the actor, the resource and the requested action. Changing an account, transferring
an organization or withdrawing consent can change what an existing link or tool may do.

| Product or task | Entry and outcome | Decision or limit |
| --- | --- | --- |
| [REZICS Account](accounts.md) | Register, sign in, recover access and review sessions, devices and connected apps. | [Auth](../../../services/auth/README.md) establishes identity. [Account access](../../capabilities/accounts/README.md) controls product operations. |
| [Settings and device sync](../../capabilities/accounts/preferences.md) | Choose languages, presentation and private preferences, then resume on another device. | [Device sync](../../capabilities/accounts/device-sync.md) handles account changes and conflicts. |
| [Public profiles](profiles.md) | Identify a contributor, follow an account and inspect public work. | [Identity](../../capabilities/accounts/identity.md) and [profile disclosure](../../capabilities/library/profile-consumers.md) decide what a visitor sees. |
| [Representation and verification](../../../apps/web/src/account-verification/README.md) | Submit a claim, inspect review status or check the represented person. | A claim needs review. [Account management](../../capabilities/accounts/management.md) controls changes. |
| [Organizations](organizations.md) | Manage a team, its apps and resources as operators change. | [Memberships](../../capabilities/accounts/memberships.md) and resource permissions are checked separately. |
| [Paths](paths.md) | Resolve a handle, name a Zone or Realm and keep earlier links usable. | [Namespaces](../../capabilities/accounts/paths.md) decide what a name identifies. |
| [Developer platform](developers.md) | Add Save to REZICS, register a client or request sign-in consent. | [Client grants](../../capabilities/accounts/clients.md) limit access. A general partner API is deferred. |
| [Agent tools](agents.md) | Discover approved actions, prepare a draft or compare evidence through the SDK, CLI or MCP. | [Host examples](../../../examples/agents/README.md) and the [operation directory](../../architecture/agent-native.md#find-an-entry-point) describe available calls. |
| [Model assistance](../../capabilities/knowledge/ai.md) | Request a reading plan, personal introduction or proposed feed order. | The reader reviews the input and decides what to apply. |
| [Automated accounts](automated-accounts.md) | Identify a bot, assign an operator and delegate a specific task. | A [Telegram deployment](../../../services/bot/README.md) needs the writer’s explicit grant for publication. |
| [Access and staff operations](../../../services/platform/README.md) | Review product exposure, staff responsibilities and specific access grants. | [Access checks](../../../services/kernel/src/access/README.md) apply even when a route exists. |
| [Deletion and restoration](../../capabilities/accounts/deletion.md) | Request closure and understand what remains recoverable. | [Erasure and recovery](../../operations/database-restore.md) cover separate operator responsibilities. |

[Account acceptance](../../areas/accounts.md) · [Vault](../applications/vault.md) · [Release scope](../scope.md)
