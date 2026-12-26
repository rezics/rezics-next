# REZICS kernel client

`@rezics/client` is the typed Eden client for the REZICS kernel API.

```ts
import { createKernelClient, decodeKernelFailure } from '@rezics/client';

const client = createKernelClient('https://kernel.example');
const result = await client.subjects({ id: 'subject-id' }).get();

if (result.error) {
  const failure = decodeKernelFailure(result);
  if (failure.kind === 'problem') console.error(failure.problem.code, failure.problem.request_id);
  else console.error(failure.kind, failure.status);
} else {
  console.log(result.data.subject);
}
```

Pass the entire failed call or caught request error to `decodeKernelFailure`. A `problem` has a verified
`application/problem+json` envelope matching the HTTP status and Kernel catalogue. The original document retains
its operation-specific extension members. Validate those before use. A different media type yields `http`, a
broken Problem or rejected JSON parse yields `malformed`, and a missing response yields `transport`. Eden can
synthesize 503 for a rejected fetch. Only a real response supplies HTTP status and the raw `retryAfter` header.
Use `parseRetryAfterDeadline(failure.retryAfter, Date.now())` to honor a minimum delay.

For a write, `effect_status: applied` requires reading current state without resubmitting. For `unknown` or a
missing valid reply, keep the original payload and idempotency key. A later `not_applied` refusal describes only
that attempt. For a retryable refusal use the same input and key after the delay. A `platform_closed` response
indicates platform availability. A `forbidden` response concerns authorization. The Agent exposes the typed
failure in `AgentError.cause` while CLI and MCP messages omit private details and extensions.

Each client keeps its own session token. It sends the initial `session` token, then stores and sends back any updated
token returned by the kernel. Use `onSession` to observe token changes, for example to persist the latest token.

Use [the agent dispatcher](../../examples/agents/README.md) through `@rezics/client/agent` to offer
a host-selected set of tools. It uses one viewer's typed Kernel client. The MCP host reads guides
from the public site sources and exposes the same schemas as the CLI. Select `topics: ['feeds']`
for [read-only curation](../../examples/agents/README.md#curate-a-feed-with-your-own-model).
The `feed_read` tool projects compact previews from one `client.feedItems.get` result. It omits
viewer actions, votes, progress sessions and parent context. Signed-in pages remain private.
`@rezics/client/conversation-agent` retains the focused Conversation entry and its own tool set.

The declarations in `src/kernel/` are generated through managed compiler placement by
`bun run --cwd services/kernel typecheck --emit-client`.

Read the signed-in owner's [account preferences](../../services/kernel/src/access/README.md#viewer-preferences)
with `client.accounts({ accountId }).preferences.get()`. Use `decodePreferencePage` to read the confirmed
version and `sidebar` together. A null layout selects the site's defaults. The same `isSidebarSettings`
validator runs on both sides. Replace the layout through the preference PATCH with `expectedVersion`, a
`sidebar` value and an idempotency key. When replacing the layout, preserve `sidebar.feeds`, `feedTabs`,
`feedMixes`, `feedTuning`, `interests` and `topicFeeds`. Preserve the layout when changing feeds.
Use `feedEventsBySource` to offer compatible sources and events.
Other preferences stay unchanged.

`client.follows.get` accepts `targetType: 'subject'` and an optional `accountKind` of `'actor'` or
`'organization'`. Use the same selector on continuation. A filtered FULL page uses the point read's live
account attribution or a null target. Keep `targetId` as the followed Subject for navigation and removal.

Use `client.atlases` for publications and `client.accounts({ accountId })['application-data'].atlas.exploration`
for the account's private journal. Both use the mounted Kernel declarations and shared document types.
See [World atlases](../../docs/atlas.md).

[Application Data](../../services/kernel/src/application-data/README.md) stores typed private Launcher records.
Use `readApplicationData(client, accountId, { kind: 'settings', id: 'default' })` for a review. Send the
reviewed `generation`, `expectedRevision`, `kind`, `id`, replacement `value` and a fresh UUID `key` to
`writeApplicationData`. A null value deletes only the selected record. Both helpers accept a final abort signal.
`listApplicationData` and `exportApplicationData` accept `{ cursor, limit, signal }` and return bounded pages.
`clearApplicationData` requires a final reviewed cursor and its own command UUID.

For [browser game saves](../../services/kernel/src/application-data/README.md#browser-game-saves), the Website
uses `readGameSave(client, accountId, gameKey, signal?)` with the lowercase UUID it derived from the registered
game and HTTPS origin. Check `writable` on the review and the player's current consent before relaying a write.
Call `writeGameSave(client, accountId, { gameKey, generation, expectedRevision, value, key }, signal?)`
with all slots or null to erase the game. The helper quotes the command UUID in the header and returns only
the generation and new revision. Keep a conflicting local save while reading the current revision.
`isGameSaveKey`, `isGameSaveValue` and `gameSaveLimits` expose the same bounds as Kernel.

`ApplicationDataError.status` reports refusals without copying private response contents. A transport failure
can leave delivery unknown. Retry the same input and key and read again for current state. The installed
package ships the same closed value validators as Kernel.

Use the mounted methods for Knowledge collaboration and restoration, Zone subject lists, Launcher publishing,
payment methods, Realm polls and tags, and personal VNDB imports. The generated `libraryImports.vndb` review
method includes Progress selection and conditional vote results. `ImportedPreview` is the 200 response of
`definitions.imports.post`. When a mounted method is missing, fix its Kernel declaration and regenerate the client.

Conversation routes share the Document snapshot schema for message bodies. Create, append and read
methods carry that type directly. Content validates the selected document profile before accepting a turn.

Decision: merge admission and poll types derive from the generated `subjects.$merge` 202 body and
`subjectIdentityOperations` read route. Callers keep authenticated transport; a synchronous 200 merge is not admission.

The mounted Copy routes carry the owner's private `platformId`, `externalItemId` and `platformAccount` on create,
update and read. `copies.get` accepts a platform UUID with the other filters and supplies a readable
`platformLabel` when available in FULL. Continue through empty windows while `next` is present.
The list supplies inventory options and the FULL detail supplies condition editing choices. The Copy-loan
types (`Loan`, `LoanPage`, `LoanMutation`, `LoanWrite`, `LoanFilter`) derive from the generated `copy-loans` route.

Decision: `GET /v1/accounts/{accountId}/verification` (`account.read_verification_request`) closes
`{ verificationRequest, viewerActions }`. e9314e51 publishes that generated closure; this Settings consumer
decodes the extra JSON field strictly and does not hand-edit declarations or emit a second client.

Decision: `RealmPublicationPreparation` and `PublicationCommand` alias the generated preparation schema emitted
from the Kernel owner. The installed `realms({realmId}).publications({subjectId}).preparation.get` method is present
in the generated route tree, and Web derives its reader contract from that callable directly.

Use `HostedPublicationActivationProgress` for Content's activation result. The mounted catalogue methods
use the same authenticated transport and session rotation as other commands.

```ts
const stage = client.hostedCatalogues({ id: catalogueId }).publicationPreparations({ stageId });
await stage.$startActivation.post({}, startOptions); // :startActivation
await stage.$advanceActivation.post({}, advanceOptions); // :advanceActivation
await stage.$activate.post({}, activateOptions); // :activate
```

Each options object carries the command's `idempotency-key` header. An unknown outcome requires retrying the same
method, catalogue/stage IDs, body and key; a new logical command uses a new key. Preserve the returned progress,
error/status unions and private/no-store response headers. `ready` still requires activation; only `activated`
confirms completion. Decimal counts remain strings and `publicationId` can be null.

Decision: client assertions follow [Content's authoring contract](../../services/kernel/src/content/README.md):
post creation accepts protected visibility; revisions accept only published or draft visibility.

Decision: the official generator copies Realm question-management and caption-history schemas as installed runtime
modules (`CLIENT_RUNTIME_ENTRIES` in `services/kernel/scripts/client.ts`). Only
`@rezics/client/question-management-schemas` loads these validators. Ordinary client calls can start without
initializing the rating schemas and Elysia. The generator follows the package's exported source entries to keep
each one's declaration dependencies. Public `QuestionManagementPage`,
`QuestionLabelHistory`, `QuestionCreateResult`, `QuestionLabelResult` and `QuestionLifecycleResult` stay derived
from the mounted callables; Web receiving uses those types and the published schemas, not a Kernel path. Create
acknowledgement reads the installed POST data union and compares the mounted 201 body; treaty optional-field and
literal widening is not a second public type.

Decision: installed declarations resolve SQL modules through `.sql.d.ts`, not `.sql` specifiers, so a consumer
Reylo mapper cannot load Kernel SQL sources. Diary page types are the installed `DiaryPage` / `DiaryOccurrence`
exports; Web must not import Kernel source for them. Web tooling scripts compile in their own Bun/Node program,
invoked by the normal Web typecheck; its explicit script roots include the recorder, check runner and seeded Content
walk without Worker ambient types.

Reviewed Person admissions expose `identityOperationLocation` and `identityOperationId` from the public Client entry.
Consumers retain the native HTTP 202 Location bound to the returned operation identity and poll through
`reviewedPersonRequests(...).operationAt`; a missing Location cannot become a reconstructed admission.

Decision: exact post point responses publish `ContributedPostEntry` and the Accounts contribution attribution types
through the official Kernel declaration emitter. The public response may omit `authorId` for explicit deletion;
native Content authorization types retain their required author. A null attribution carries no deletion assertion.

Home and Following use the same `feedItems.get` response. Content's declaration includes Library's
Collection discovery card and optional viewer actions.
