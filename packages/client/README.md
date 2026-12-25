# REZICS kernel client

`@rezics/client` is the typed Eden client for the REZICS kernel API.

```ts
import { createKernelClient } from '@rezics/client';

const client = createKernelClient('https://kernel.example');
const { data, error } = await client.subjects({ id: 'subject-id' }).get();

if (error) {
  console.error(error.value);
} else {
  console.log(data.subject);
}
```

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

Knowledge portability uses the mounted notebook and account methods. The client type binding fills the exact
paths while declarations are pending and prefers the generated methods after publication.

Decision: `POST /v1/definitions/imports` (`definitions.import`) is admitted by the generated
`definitions.imports` route. Callers keep authenticated transport and do not hand-edit declarations.
ClientApp SharedRoutes yields to that generated method when emission includes it and otherwise
keeps the mounted import request and the producer ImportedPreview (kind, identity, diagnostics,
comparison, types, current, reconciliation, operations, document). Fewest tests pin that installed
route and typed readback of those admitted fields. Runtime schemas and SQL declarations stay on
the generated kernel client; this package does not re-declare them.

The Zone subject-list route type is the emitted `kernel/zones/subjects` declaration, including the
installed subject summary (English label language, types, cover). The publisher records the importing
public declaration and specifier when that file is absent from emit output. A SubjectRoutes alias is
not a substitute for that emission.

Decision: until whole-Kernel declaration emission succeeds, the personal VNDB binding mirrors the mounted
Progress selection/result and conditional-vote additions in `services/kernel/src/library/list-import-vndb-routes.ts`.
It preserves the generated methods and authenticated transport and yields to the generated Progress review union
when that union is present on the installed `libraryImports.vndb` method.

Decision: merge admission and poll types derive from the generated `subjects.$merge` 202 body and
`subjectIdentityOperations` read route. Callers keep authenticated transport; a synchronous 200 merge is not admission.

Decision: until declaration emission succeeds, the Copy list compatibility seam mirrors the mounted native
kind/status query and filterOptions schema; Web derives its wire types only from this official client.
The seam automatically yields to the generated method when its filterOptions envelope is published.

The Copy binding also publishes private `platformId`, `externalItemId` and `platformAccount` on create, update and
read. `copies.get` accepts a platform UUID with the usual filters and supplies a readable `platformLabel` when
available in FULL. Continue through empty windows while `next` is present. The binding yields to generated
declarations when the platform query is emitted.

Decision: the Copy write and condition display types derive from the generated copy-condition declarations. The FULL
presentation editing choices and inventory options remain a mirror until a generated declaration publishes them.
Decision: the Copy-loan types (`Loan`, `LoanPage`, `LoanMutation`, `LoanWrite`, `LoanFilter`) derive from the published
generated `copy-loans` route, so Web shares its union. No loan mirror remains. Callers keep authenticated transport
and the mounted list, create, extend and return paths. Loan product semantics stay with Commerce; this package only publishes the installed contract.

Decision: `GET /v1/accounts/{accountId}/verification` (`account.read_verification_request`) closes
`{ verificationRequest, viewerActions }`. e9314e51 publishes that generated closure; this Settings consumer
decodes the extra JSON field strictly and does not hand-edit declarations or emit a second client.

Decision: `RealmPublicationPreparation` and `PublicationCommand` alias the generated preparation schema emitted
from the Kernel owner. The installed `realms({realmId}).publications({subjectId}).preparation.get` method is present
in the generated route tree, and Web derives its reader contract from that callable directly.

Decision: `HostedPublicationActivationProgress` aliases Content's emitted
`HostedPublicationActivationProgressSchema`. The hosted catalogue group fills missing preparation/activation
methods from the emitted `hostedPublicationActivationRoutes` factory; every existing mounted method takes
precedence through `SharedRoutes`. The ordinary Client transport supplies authentication, session rotation and
custom-method suffixes:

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

These imports require `src/kernel/content/hosted-publication-preparation-routes.d.ts` and
`src/kernel/content/hosted-publication-preparation-schemas.d.ts` plus their emitted declaration closure. The normal
generator follows both type-only imports from this public entry; no additional runtime module is needed. Editing
this source does not emit or install those declarations. Publication remains with the managed generator above.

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

Decision: the public feed client keeps Search's `id`/`title`/`description` Collection summary and fills only an
unknown nested `card` with Library's `PublicCollectionDiscoverySummary` card type. It fills an unknown
`viewerPersonalActions` field with Library's `ViewerPersonalActionsPage`. Concrete mounted Content declarations
take precedence in both cases; these are type-only owner aliases, not parallel DTOs or transport methods.
