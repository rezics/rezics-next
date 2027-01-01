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
3. **Finish at scale.** Follow [bounded operations](scale.md#bounded-operations).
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
viewer. [Route metadata](../../services/kernel/src/http/route-metadata.ts) binds the
[operation contract](../../packages/operations/README.md).
The [mount adapter](../../services/kernel/src/http/operation-adapter.ts) builds the installed catalogue.
Use [the generated client](../../packages/client/README.md)
or that installed HTTP operation from an authorized integration. The
[repository contract](../../contracts/openapi.json) describes development coverage.
Tools declare their operations in the dispatcher. The installed catalogue links a
visible operation to workflows enabled on that host. Check each named tool's input schema for
the supported subset. The [contract check](../../packages/client/tests/agent-subject-discovery.test.ts)
guards the declared IDs and visibility. The current installation, grants, exposure gates and target
still determine execution.
Do not give a model a generic HTTP, database or shell proxy.

### Access and continuity

Start with the [offline coverage report](../../examples/agents/audit.md). Follow a tool into
its actual branch, including reads needed to verify a result. A visible contract describes a
possible operation. The current account, host and exact object decide what is executable.
Use `rezics_meaning` for cross-product evidence and the released Definitions for a specific claim.
Keep [personal connection scopes](../../examples/agents/personal.md) and [host approval](../../examples/agents/approval.md)
separate. The [interactive reviewer](../../examples/agents/live-review.md) can narrow a paired
session call by call. Keep its answers outside the tool transport.
Use a [selection handoff](../products/platform/agent-handoff.md) when the assistant
needs only an excerpt. Send the smallest projection, validate the answer as a proposal and let
the original owner check currentness and authorization before executing the native command.

Return [native results](../../examples/agents/views.md). Keep private records and checkpoints out
of links. A [continuing task](../../examples/agents/continuity.md) retains reviewed business state
in the owner's host. A [watch](../../examples/agents/watch.md) keeps completed and pending
positions distinct. Reuse these contracts across hosts without storing model reasoning.
[Platform inference](../capabilities/knowledge/ai.md) requires separate reader admission,
disclosure and settlement. The [operator's citation review](../../services/kernel/scripts/catalogue-agent/README.md)
uses its own installation and identities. Neither obtains the authority of a personal connection.

### Web and Kernel

Read the table by outcome. A Kernel operation ID indicates a callable SDK or HTTP route.
A named tool indicates a narrower host adapter. A local function runs where its owner can
supply the inputs. The final column identifies the permission or runtime boundary.

| User outcome | Supported call or owner | Required context |
| --- | --- | --- |
| Manage a Page and publish a Blog | [Blog tools](../../apps/web/public/agents/skills/rezics-blog/SKILL.md), `page.read`, `page.change` and [Library follows](../../packages/client/blog.md) | Use current team roles and the selected revision. [CLI pairing](../../packages/blog-cli/README.md) separates read, draft, publish and management permissions. |
| Find a work, distinguish editions, propose a fact or resolve a named path | [Subjects](../../apps/web/public/agents/skills/rezics-subjects/SKILL.md), `subject.search`, `subject.get`, `subject.propose` and the `path` family | Keep source evidence and IDs through disambiguation. Candidate adoption and moderation require their own roles. |
| Pick a book and explain the choice | [Reading](../../apps/web/public/agents/skills/rezics-reading/SKILL.md) exposes the plan, ordered windows and optional private taste summaries. | A personal model needs no hosted inference access. Only a trusted host can authorize a separate [Wallet quote](../capabilities/knowledge/ai.md). |
| Return to Home, tune a feed or follow a series | [Feeds](../../apps/web/public/agents/skills/rezics-feeds/SKILL.md), `feed_item`, `follow` and `watch` operations | The host can rank supplied rows offline. Private sidebar replacement needs a reviewed version. |
| Write in Notes, find a memo or restore it | [Knowledge tools](../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md), `knowledge_memo`, `knowledge_notebook` and `knowledge_document`. [Saved memo export](../../apps/web/src/knowledge/memo-export.ts) reads selected heads. [`prepareVisitorMemoExport`](../../apps/web/src/knowledge/memo-portability.md#keep-a-visitors-note) checks a selected guest note. | Keep the guest visit local. Review concealed text before disclosure. Use the document SDK to preserve rich blocks. |
| Turn a Research claim into a private draft | [`researchDraft`](../../apps/web/src/knowledge/public-reading.md#prepare-a-private-research-draft-from-a-trusted-host) binds the selected findings to exact public citations. | The host supplies the researcher's own writing and admitted sources. Keep block references and `requireUnshared` on first save. |
| Import, edit, reorder or release a Book in Studio | [`previewHostedImport`](../../apps/web/src/studio/works.md#preview-markdown-with-bun) checks selected Markdown. [Studio](../../apps/web/src/studio/README.md) uses `manuscript.create_book`, `manuscript.revise_document`, `manuscript.reorder_chapters` and `hosted_catalogue.publish`. | The server knows saved revisions. A release requires the author's review of the intended publication. |
| Play an exact cut or submit, review and release a video | [Video operations](../../services/kernel/src/content/video/operations.md) start with `video.resolve` for a viewer and `video.capabilities` for Studio. | Preserve the work, timeline and occurrence. Upload, review, publication, viewing, moderation and master recovery have separate grants. |
| Inspect storage or change the payer | [Display limits and calculation](../../services/kernel/src/content/files/capacity.md) use `drive.subject_capacity`, `drive.charge_rule` and [bounded previews](../../services/kernel/src/content/files/repricing.md). | Read the effective limits under current access. Confirm the exact revision and scope. Recheck the approved impact on every retry. |
| Export an original manuscript or a device draft | [`createManuscriptExport`](../../apps/web/src/studio/manuscript-export.md) walks a pinned outline, prepares a selection and delivers the approved text. [`exportStudioDeviceDraft`](../../apps/web/src/studio/drafts.md#export-one-device-draft) exports one unlocked copy. | Scope the original and device copy independently. Stop after a change of author, grant or reviewed version. The host owns the destination. |
| Import a Dialogue, inspect or continue a branch, publish, withdraw or export | [Conversation tools](../../examples/conversations/README.md) and `conversation` operations | Pin the private or published revision. Continue search past 50 matches by returned message ID. Sending selected data to another model needs consent. |
| Compare two works or exchange a Cite project | [`exportComparison`](../../apps/web/src/features/catalogue/README.md#export-a-comparison) rereads an ordered pair. [`createCiteReader` and `prepareCiteExport`](../../apps/web/src/features/catalogue/cite/README.md#export-a-selection-from-a-trusted-host) refresh selected sources before returning a bibliography and CSL-JSON. | Use anonymous Global readings. A Realm comparison stays in its own context. The host selects the project and reviews changed or missing sources. |
| Read, curate, copy or restore Lists | `collection`, `collection_rule` and `collection_member`, including `move`, `transfer` and `restore`. [Bulk selection](../capabilities/library/bulk.md) binds a reviewed population. | Preserve each occurrence even for repeated Subjects. Use `library_operation.preview`, `confirm`, `get`, `outcomes` and `cancel` with the reviewed IDs. |
| Rank a set or map a story in Worlds | [`exportSelectedRank` and `exportSavedRank`](../../apps/web/src/threads/subject-boards/README.md#export-a-selected-board) return the editable board or a template. [Worlds](../../apps/web/src/atlas/api.ts) uses `atlas.list`, `atlas.get` and `atlas.change`. | Check the selected board ID and version. The host owns unsent work. Publishing through Posts requires separate approval. Image layout and map gestures need the renderer. |
| Resume reading, record progress, manage copies, recover an archive or export | [Library tools](../../apps/web/public/agents/skills/rezics-library/SKILL.md), `library_entry`, `progress_session`, `hosted_reading`, `copy`, `library_copy_archive` and [provider imports](../capabilities/library/README.md) | Continue and export require explicit host selection. Follow preparation cursors and empty pages. An export needs its final manifest. A [publisher save link](../../apps/auth/developers.md#offer-a-save-link) only opens review. For a write use the authorized typed client. |
| Find or join a private Realm | [Read its introduction](../../services/kernel/src/community/docs/discovery.md), then use [your admission or the manager queue](../../services/kernel/src/community/docs/admissions.md). | Use the caller's account. An invitation is personal. Check the exact decision ID and current membership before presenting private discussions. |
| Compare rating evidence or record a private criterion | [Rating tools](../../apps/web/public/agents/skills/rezics-ratings/SKILL.md) read questions, populations, aggregates and your own votes. | A personal connection can edit personal questions and answers. Shared votes need a separate account decision even when hidden. |
| Post, revise, vote, report, govern a Realm or publish a Zone | `thread`, `post`, `rating`, `report`, `moderation`, `realm` and `zone`. [Delegated publishing](../../apps/web/public/agents/skills/rezics-publishing/SKILL.md) handles an approved Thread or reply. | The delegated host cannot issue its own grant. Role changes, decisions and withdrawals use their own authority. |
| Read a private inbox or message a group | [Messaging](../../apps/web/src/messaging/README.md) uses `messaging.history`, `send`, `read_changes` and `mark_read` | Bind membership and message ID. Reading a page does not authorize a send or establish foreground visibility. No general inbox access in the agent host. |
| Request an activity, answer a time poll or plan a venue | [Openings](../../apps/web/public/agents/skills/rezics-openings/SKILL.md) exposes `opening.read` and `opening.change`. Use [the local planner and calendar](../../packages/openings/README.md) for estimates. | The account needs direct access. `opening_prepare` previews a participant change. Only the host-selected change can be submitted. Check the new request or reply. Confirmation and booking require separate authority. |
| Compare benchmarks, publish evidence, prepare assets or use the market | [Benchmarks](../../apps/web/public/agents/skills/rezics-benchmarks/SKILL.md), [asset examples](../../examples/assets/README.md), `media`, `asset_workspace`, `private_file`, `order` and `wallet` | Access to evidence never authorizes a paid run, purchase, private file transfer or payout. The owner must approve each consequential effect. |


### Installed clients and companion hosts

| User outcome | Programmatic entry | Required context |
| --- | --- | --- |
| Open, edit, locate, compare and copy a local manuscript | [Local Editor SDK and JSON lines](../products/applications/local-editor.md#headless-markdown-session) share [LocalSession](../../apps/local-editor/src/local-session.ts), Markdown, search and navigation with the UI. | One private visit, one original, one new sibling. No ambient filesystem or access to another open window. [Tauri](../../apps/local-editor/src-tauri/src/main.rs) owns picker grants, ordinary Save and native dialogs. |
| Check Browser connectivity, request a read or keep selected sources | [Browser MCP](../../browser/docs/agents.md#check-the-connection-before-sending-a-destination) offers `browser_status`, `browser_read` and `browser_save_sources`. | The startup connection pins a profile. Lost or replaced connections need operator review. Browser owns the review, page access and stop controls. No general tab or history access. |
| Open a Desktop workspace, Subject or chapter | [Launch arguments](../../apps/desktop/README.md#launch-arguments), [validated reading links](../../apps/desktop/src/protocol.ts) and [workspace state](../../apps/desktop/src/workspace-restore.ts) | A launch requests a destination. A trusted host owns the startup preference. Window focus and the open visit remain local. |
| Find a project, identify a folder or reopen a selected checkout | [Library commands](../../apps/library/resources.md) and the [folder example](../../examples/library/folder.mjs) use the installed host. | Direct callers control a private profile. A model needs a desktop offer, reviewed locations and separate approval for changes and opening. |
| Resume a chapter on Mobile | [Android links](../../apps/mobile/README.md) and [offline bridge](../../apps/mobile/android/app/src/main/java/com/rezics/mobile/RezicsOfflineBookPlugin.java), with the same online reader operations as Web | The device owns system sign-in, storage recovery and the active WebView. |
| Share a download reference on Desktop or Android | [`exportDownloadedChapterInfo`](../../apps/web/src/books/reader/offline.md#share-one-download-reference) uses the [Desktop](../../apps/desktop/README.md#share-one-download-reference) or [Android](../../apps/mobile/README.md#preview-and-export-one-download) port. | The host approves the titles and exact link. Recheck the retained copy and visit before delivery. Open the body only through the admitted reader. |
| Import a game, repair its path, launch, stop, back up or restore | [Library host](../../apps/library/host.md) exposes `--commands`. A trusted host uses `readLocalGameSettings` and `updateLocalGameSettings`. [Player-reviewed commands](../capabilities/launcher/commands.md#player-reviewed-agent-commands) support a visual novel or [local repair](../capabilities/launcher/commands.md#local-repair). | For repair, the player picks the installation and replacement program. Plan and apply by offered ID and approved plan. The desktop rechecks file evidence. Ordinary import and repair check active and archived registrations under one lock. |
| Inspect a running game or recover Overlay | [`agent_overlay`](../capabilities/launcher/commands.md#read-overlay-status) returns state and recovery advice for one offered live session. [Trusted host commands](../../apps/library/host.md) include `game-status`, `overlay-preferences`, `set-overlay-preferences`, `set-overlay-shortcut` and `restart-overlay`. | A new session needs a new offer. [Windows Overlay](../../apps/overlay/README.md) owns foreground, hotkeys, pinning and returning input to the game. |
| Inspect a Vault session or work with authorized items | The [Vault client](../../packages/vault/src/client.ts) owns item edits, synchronization and locking. [Trusted host status](../capabilities/vault.md#trusted-host-status) returns only `local`, `canBrowse`, `sync` and `next`. | A status consumer receives no raw snapshot, item or credential. Pairing, unlock, disclosure and recovery remain with the authorized person and host. |
| Clip, select, redact, import and export in Connect | [`prepareClipExport`](../../apps/browser-extension/README.md#prepare-a-clip-export), [Web clipper](../../packages/web-clipper/README.md) and [Conversation export](../../packages/conversation-export/README.md) work with explicitly supplied material. | The extension owns the active tab, IndexedDB selection, clipboard, share sheet and download. An export request cannot grant access to these. |
| Review or update a user script | [`reviewRelease`](../../apps/browser-scripts/README.md#review-a-release-from-a-trusted-host) compares script versions, site requests and declared grants. [Site authorization](../../apps/browser-scripts/src/authorization.ts) checks the sender. | Reviewing declared changes needs only supplied sources. Actual site selection, permission prompts, installation and execution remain separate browser decisions. |
| Sign in, delegate, export account data or revoke access | [Auth commands and session flows](../../apps/auth/README.md), [account examples](../../examples/connect/README.md), [automated accounts](../products/platform/automated-accounts.md) | Bind the intended client, scope and author. A device approval, step-up or recovery proof requires its own ceremony. A regular content token cannot substitute for that proof. |
| Acquire a source, import a dump or publish through a bot | [Importer SDK and journaled CLI](../../services/importer/README.md#choose-an-entry-point), [conversion](../../packages/conversion/README.md) and [Bot](../../services/bot/README.md) | Operator scope, proposal adoption and a chat's delegated publishing grant are independent. Inspect a pending generation before replay. Respect revocation on delivery. |

### Maintain this map

Link each new outcome to its callable entry and its owner. Distinguish missing functionality
from a choice reserved to the user and from behavior that has yet to be exercised. Record a
concrete missing operation with the existing owner in [area acceptance](../areas/README.md).
Keep verification evidence with the journey and installation status in [release scope](../products/scope.md).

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
