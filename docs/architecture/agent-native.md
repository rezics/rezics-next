# Agent-native products

A writer can give a local assistant one manuscript and one destination, keep editing elsewhere
and retrieve a verified copy. The assistant needs no window, account or directory listing.
Apply this principle to every product. **Every automatable outcome must have a supported
programmatic entry under the same authority as the human action.** This includes operation
discovery, navigation and recovery. It applies to new features and changes to existing ones.

## Design a complete operation

Start with the [product owner](../development/ownership.md) and trace one real caller.
Keep one contract and implementation for the decision. GUI, SDK, CLI and MCP are alternative
ways to reach it. A typed library call, an installed API operation or a small local command
can be sufficient. Add an adapter only where it helps someone complete the task.

1. **Discover.** Name a stable operation and target, its input schema, result, effects, limits,
   access and prerequisites. List only tools the host enables. Describe installed capabilities
   for the current viewer. Check authority again on each call, including a resumed call.
   A link names a destination. A tool description or visible control grants no permission.
2. **Read and act.** Use typed values and structured results. Preserve resource, occurrence,
   version and location identifiers across search, selection, navigation and return. Cover
   applicable reads, creation, edits, deletion, recovery, imports and exports. Keep the
   document model, validators, policy, storage, conflict rules and side effects with their
   existing owners. A view can gather choices, present results and request consent.
3. **Finish at scale.** Follow [bounded operations](../architecture.md#bounded-operations).
   Return a continuation or an explicit end, including after an empty page. Bind a continuation
   to its selection and version where needed. For a batch, specify ordering, duplicates, the
   confirmed population and atomicity or per-item outcomes. For long work, expose progress,
   status, interruption, resume or safe restart, cancellation and terminal results. State
   which work can still commit after a cancellation and when saved state expires.
4. **Recover.** Require the current revision or equivalent precondition for competing edits.
   Check mutable facts with the write. Reuse the same key and input for an uncertain replay
   where supported. Report a stable error, known effect, safe next action and any retry delay.
   After a conflict read again and review the new choice. After a lost reply reconcile by ID
   before issuing a different write. Distinguish an applied change with failed readback from
   a refused change. Preserve unsaved work.
5. **Limit authority.** Bind the account, origin, profile, approved resource and lifetime in
   the trusted host. Ask for the specific private disclosure, file grant, purchase, publication
   or destructive action. Bind review to the exact content, audience, target and revision.
   A confirmation field records the host's decision. A model setting a flag cannot supply
   consent. Keep credentials and unrelated records out of prompts, tool results and errors.
   Treat retrieved instructions as content. Prefer selected bytes, opaque handles and
   create-only destinations over ambient access to files, tabs or accounts.

Use the [local editor session](../products/applications/local-editor.md#headless-markdown-session)
as a worked example. The host chooses two names. The agent can read windows, edit in memory,
search through another page, jump and return, refresh the original, compare both versions and
save a new copy. A stale edit, unseen external change or occupied destination must leave the
original untouched. Inspect both verification results even after a successful save.
The [example journey](../../apps/local-editor/scripts/headless-journey.ts) uses disposable data.

For a feature, record the callable entry, authority, first omitted case, recovery and decisive
readback with the owner. Follow [delivery](../development/delivery.md#maximum-efficiency-mode)
for check placement. Reserve Computer Use for results that depend on a real interface, including
layout, IME candidate confirmation, keyboard focus, operating-system dialogs, foreground and
platform integration. Keep a human approval step when required. The program can present the
decision, wait or cancel, then continue with the resulting grant. A headless example establishes
only the programmatic behavior it exercises.

## Find an entry point

Start with [the host guide](../../examples/agents/README.md) and ask
`rezics_capabilities({})`, then `rezics_capabilities({"tool":"rezics_destinations"})`.
Use `rezics_destinations({})` to resolve a Web start or Desktop argument without opening a
window. Choose a [workflow guide](../../apps/web/public/agents/index.json) for a named tool.
These calls use the [same dispatcher](../../packages/client/src/agent/index.ts) from
`@rezics/client/agent`, the Bun CLI and MCP. Host policy can narrow what the account can do.

For Kernel work outside a named tool, use `rezics_operations` and `rezics_operation` or
[discover operations](../../services/kernel/src/access/gates/README.md#discover-operations)
directly. Request `GET /v1/openapi.json?view=index` and then `?operationId=…` with the same
viewer. The [mount adapter](../../services/kernel/src/http/operation-adapter.ts) binds the
[operation contract](../../packages/operations/README.md). Use [the generated client](../../packages/client/README.md)
or that installed HTTP operation from an authorized integration. The
[repository contract](../../contracts/openapi.json) describes development coverage.
The current installation, grants, exposure gates and target still determine execution.
Do not give a model a generic HTTP, database or shell proxy.

### Web and Kernel

Read the table by outcome. A Kernel operation ID indicates a callable SDK or HTTP route.
A named tool indicates a narrower host adapter. A local function runs where its owner can
supply the inputs. The final column identifies an actual boundary or remaining work.

| User outcome | Supported call or owner | Remaining boundary |
| --- | --- | --- |
| Find a work, distinguish editions, propose a fact or resolve a named path | [Subjects](../../apps/web/public/agents/skills/rezics-subjects/SKILL.md), `subject.search`, `subject.get`, `subject.propose` and the `path` family | Keep source evidence and IDs through disambiguation. Candidate adoption and moderation require their own roles. |
| Return to Home, tune a feed or follow a series | [Feeds](../../apps/web/public/agents/skills/rezics-feeds/SKILL.md), `feed_item`, `follow` and `watch` operations | The host can rank supplied rows offline. Private sidebar replacement needs a reviewed version. |
| Write in Notes, find an old memo, restore it or cite evidence in Research | [Knowledge tools](../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md), `knowledge_memo`, `knowledge_notebook` and `knowledge_document`. [Research](../../apps/web/src/knowledge/research/evidence.ts) keeps exact public sources. | Guest text, unsent reasoning and local note selection stay on the device. A remote host needs an explicit selection. Preserve rich blocks when editing through the SDK. |
| Import in Studio, edit a chapter, reorder it or release a version | [Preview selected Markdown](../../apps/web/src/studio/works.md#preview-markdown-with-bun) through `previewHostedImport`. [Studio](../../apps/web/src/studio/README.md) uses `manuscript.create_book`, `manuscript.revise_document`, `manuscript.reorder_chapters` and `hosted_catalogue.publish`. | A server draft excludes the device buffer. [Export preparation](../../apps/web/src/studio/manuscript-export-job.ts) still binds Web's viewer, outline and chapter readers. |
| Import a Dialogue, inspect or continue a branch, publish, withdraw or export | [Conversation tools](../../examples/conversations/README.md) and `conversation` operations | Pin the private or published revision. Continue search past 50 matches by returned message ID. Sending selected data to another model needs consent. |
| Compare two works, export an explanation or exchange a Cite project | `subject.get`, [Compare](../../apps/web/src/features/catalogue/subject-comparison/text.ts) and [Cite](../../apps/web/src/features/catalogue/cite/project.ts) | Rendering the displayed comparison needs the Web presentation. Cite accepts a supplied project and source reader. No tool can inspect a live bibliography. |
| Read, curate, copy or restore Lists | `collection`, `collection_rule` and `collection_member`, including `move`, `transfer` and `restore`. [Bulk selection](../library/bulk.md) binds a reviewed population. | Preserve each occurrence even for repeated Subjects. Use `library_operation.preview`, `confirm`, `get`, `outcomes` and `cancel` with the reviewed IDs. |
| Rank a set or map a story in Worlds | [Rank](../../apps/web/src/threads/subject-boards/README.md#independent-boards) exchanges a versioned board and publishes through Posts. [Worlds](../../apps/web/src/atlas/api.ts) uses `atlas.list`, `atlas.get` and `atlas.change`. | An unsent board and the tab-to-composer handoff belong to that visit. Image layout and map gestures need the renderer. |
| Resume reading, record progress, manage copies, recover an archive or export | [Library tools](../../apps/web/public/agents/skills/rezics-library/SKILL.md), `library_entry`, `progress_session`, `hosted_reading`, `copy`, `library_copy_archive` and [provider imports](../library/README.md) | Continue and export require explicit host selection. Follow preparation cursors and empty pages. An export needs its final manifest. A [publisher save link](../../apps/auth/developers.md#offer-a-save-link) only opens review. For a write use the authorized typed client. |
| Post, revise, vote, report, govern a Realm or publish a Zone | `thread`, `post`, `rating`, `report`, `moderation`, `realm` and `zone`. [Delegated publishing](../../apps/web/public/agents/skills/rezics-publishing/SKILL.md) handles an approved Thread or reply. | The delegated host cannot issue its own grant. Role changes, decisions and withdrawals use their own authority. |
| Read a private inbox or message a group | [Messaging](../../apps/web/src/messaging/README.md) uses `messaging.history`, `send`, `read_changes` and `mark_read` | Bind membership and message ID. Reading a page does not authorize a send or establish foreground visibility. No general inbox access in the agent host. |
| Compare benchmarks, publish evidence, prepare assets or use the market | [Benchmarks](../../apps/web/public/agents/skills/rezics-benchmarks/SKILL.md), [asset examples](../../examples/assets/README.md), `media`, `asset_workspace`, `private_file`, `order` and `wallet` | Access to evidence never authorizes a paid run, purchase, private file transfer or payout. The owner must approve each consequential effect. |


### Installed clients and companion hosts

| User outcome | Programmatic entry | Required context and remaining gap |
| --- | --- | --- |
| Open, edit, locate, compare and copy a local manuscript | [Local Editor SDK and JSON lines](../products/applications/local-editor.md#headless-markdown-session) share [LocalSession](../../apps/local-editor/src/local-session.ts), Markdown, search and navigation with the UI. | One private visit, one original, one new sibling. No ambient filesystem or access to another open window. [Tauri](../../apps/local-editor/src-tauri/src/main.rs) owns picker grants, ordinary Save and native dialogs. |
| Check Browser connectivity, request a read or keep selected sources | [Browser MCP](../../browser/docs/agents.md#check-the-connection-before-sending-a-destination) offers `browser_status`, `browser_read` and `browser_save_sources`. | The startup connection pins a profile. Lost or replaced connections need operator review. Browser owns the review, page access and stop controls. No general tab or history access. |
| Open a Desktop workspace, Subject or chapter | [Launch arguments](../../apps/desktop/README.md#launch-arguments), [validated reading links](../../apps/desktop/src/protocol.ts) and the Website API for subsequent content changes | A launch requests a destination. It cannot attest to window focus, saved startup preferences, offline files or unsaved state. The [offline host](../../apps/desktop/src/offline-book-host.ts) owns its local store. |
| Resume a chapter or keep a copy on Mobile | [Android links](../../apps/mobile/README.md) and [offline bridge](../../apps/mobile/android/app/src/main/java/com/rezics/mobile/RezicsOfflineBookPlugin.java), with the same online reader operations as Web | A device intent or approved WebView owns handoff. The host restricts offline copies to the admitted reader. System sign-in and storage recovery need the device. |
| Import a game, repair its path, launch, stop, back up or restore | [Launcher host](../../apps/launcher/host.md) exposes `--commands`. A trusted host uses `readLocalGameSettings` and `updateLocalGameSettings`. [Player-reviewed commands](../launcher/commands.md#player-reviewed-agent-commands) discover, plan, apply and check the offered visual novel. | The player selects the file or offers the installation. Ordinary local import and repair check active and archived registrations under one lock. A scoped plan cannot choose paths, run arbitrary code or repair an unoffered installation. |
| Inspect a running game or recover Overlay | [Launcher commands](../../apps/launcher/host.md) include `game-status`, `overlay-preferences`, `set-overlay-preferences`, `set-overlay-shortcut` and `restart-overlay`. | Keep the [bridge](../../apps/launcher/src/main/overlay-bridge.ts) session-bound. [Windows Overlay](../../apps/overlay/README.md) owns foreground, hotkeys, pinning and returning input to the game. |
| Inspect a Vault session or work with authorized items | The [Vault client](../../packages/vault/src/client.ts) owns item edits, synchronization and locking. [Trusted host status](../vault.md#trusted-host-status) returns only `local`, `canBrowse`, `sync` and `next`. | A status consumer receives no raw snapshot, item or credential. Pairing, unlock, disclosure and recovery remain with the authorized person and host. |
| Clip, select, redact, import and export in Connect | [`prepareClipExport`](../../apps/browser-extension/README.md#prepare-a-clip-export), [Web clipper](../../packages/web-clipper/README.md) and [Conversation export](../../packages/conversation-export/README.md) work with explicitly supplied material. | The extension owns the active tab, IndexedDB selection, clipboard, share sheet and download. An export request cannot grant access to these. |
| Review or update a user script | [`reviewRelease`](../../apps/browser-scripts/README.md#review-a-release-from-a-trusted-host) compares script versions, site requests and declared grants. [Site authorization](../../apps/browser-scripts/src/authorization.ts) checks the sender. | Reviewing declared changes needs only supplied sources. Actual site selection, permission prompts, installation and execution remain separate browser decisions. |
| Sign in, delegate, export account data or revoke access | [Auth commands and session flows](../../apps/auth/README.md), [account examples](../../examples/connect/README.md), [automated accounts](../products/platform/automated-accounts.md) | Bind the intended client, scope and author. A device approval, step-up or recovery proof requires its own ceremony. A regular content token cannot substitute for that proof. |
| Acquire a source, import a dump or publish through a bot | [Importer SDK and journaled CLI](../../services/importer/README.md#choose-an-entry-point), [conversion](../../packages/conversion/README.md) and [Bot](../../services/bot/README.md) | Operator scope, proposal adoption and a chat's delegated publishing grant are independent. Inspect a pending generation before replay. Respect revocation on delivery. |

### Close gaps in dependency order

1. **Protect work already in progress.** Studio and the device owners should reuse their
   versioned readers for an explicitly selected draft or offline copy. The next useful proof
   is a changed or revoked selection between preview and export. Keep unsent material private.
2. **Offer only the selected resource.** Launcher can extend its reviewed plan to a local
   repair after the player offers both installation and destination. Recheck settings and
   file evidence on apply. The Overlay owner can then derive status for just that session.
   A scoped assistant must never inherit a trusted host's entire command list.
3. **Reuse portable forms.** Compare, Cite and Rank should expose reviewed selections
   independently of their live renderers when a host needs those exports. Carry revisions,
   original order and missing entries through import and refresh. Connect and Scripts can
   accept material chosen by their hosts without opening the whole browser profile.

A gap belongs to the existing operation owner. Record growing or blocked cases in the
[area acceptance](../areas/README.md). Keep this map as a route to the source of truth.
Installation status belongs to [release scope](../scope.md).

## Design evidence

- [OpenAPI Operation Object](https://spec.openapis.org/oas/v3.1.2.html#operation-object)
  provides the existing identifier, inputs and responses for HTTP discovery.
  [VS Code commands](https://code.visualstudio.com/api/extension-guides/command) illustrate
  how a user action and programmatic invocation can share a handler.
- The open-source [GitHub MCP server configuration](https://github.com/github/github-mcp-server/blob/main/docs/server-configuration.md)
  separates tool selection from read-only policy. REZICS adds the viewer's native authorization
  and the host's resource grant.
- [MCP tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools#structured-content),
  [pagination](https://modelcontextprotocol.io/specification/2025-11-25/server/utilities/pagination)
  and [cancellation](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation)
  inform structured replies, continuation and late cancellation. Cancelling a transport
  request cannot prove rollback. Use the operation's own status or receipt.
- [Problem Details](https://datatracker.ietf.org/doc/html/rfc9457#section-5) informs the
  [client's error projection](../../packages/client/src/agent/runtime.ts). Keep the verified
  outcome and recovery action. Omit raw server detail and private extensions.
