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
Use `parseRetryAfterDeadline(failure.retryAfter, Date.now())` to honor a minimum delay. Both helpers are also
available from `@rezics/client/problem` without loading the transport.

For a write, `effect_status: applied` requires reading current state without resubmitting. For `unknown` or a
missing valid reply, keep the original payload and idempotency key. A later `not_applied` refusal describes only
that attempt. For a retryable refusal use the same input and key after the delay. A `platform_closed` response
indicates platform availability. A `forbidden` response concerns authorization. The Agent exposes the typed
failure in `AgentError.cause`. Use `AgentError.toJSON()` across a trust boundary. It returns
`code`, `message`, `next` and available status, delay, request ID, retry and effect fields.
The CLI and MCP expose this projection under `error`. Private details and extensions stay in the host.

Each client keeps its own session token. It sends the initial `session` token, then stores and sends back any updated
token returned by the kernel. Use `onSession` to observe token changes, for example to persist the latest token.

The [Pages and Blogs client](blog.md) uses the same viewer for a publisher’s desk, article revisions,
publication, classification, comments and subscriptions. Use an anonymous client for a public build.

Use the [Drive client](src/drive.ts) to resume an upload after verifying the local file, stream a selected
version or inspect ownership totals. [Drive commands](../../services/kernel/src/content/files/README.md)
cover storage policy, transfer, review, synchronization and guest downloads.

Invited authors and independent reviewers can use [the interactive Post client](src/interactive-post.ts)
through `@rezics/client/interactive-post`. Follow the [working example](../../examples/interactive-posts/README.md)
to package a local website, resume an upload, submit a separate readable Post, inspect the private source,
publish the approved pair and verify the exact revision.

For Studio, agents and desktop producers, the [video client](video.md) uses the Web media origin.
It supports private submission status, deliberate commands, confirmed part transfers and hosted playback selection.
The [status example](examples/video-status.ts) reads one submission under the selected account.

[Pick a book](../../docs/capabilities/library/reading-choice.md) uses `@rezics/client/reading-choice`. Use
`topics: ['reading']` to let a personal model interpret the request and inspect authorized
evidence. The separate `@rezics/client/inference` client requires a host-reviewed
[quote and exact approval](../../services/kernel/src/ai/README.md#calling-sequence).
There is no model-callable spending tool.

[Connect a personal host](../../examples/agents/personal.md) with `@rezics/client/personal-agent`.
The trusted host keeps one private credential and signing key per account connection and gives its
tools only the account-bound transport. The lower-level `@rezics/client/device` entry provides separate
Library and personal clients for the [issuer protocol](../../services/auth/device-authorization.md).
Keep both entries in the trusted process. To approve calls as you work, run the
[separate local reviewer](../../examples/agents/live-review.md) or implement the
[host decision callback](../../examples/agents/approval.md#embed-a-review-in-another-client).
An active session never replaces the review of a proposed write.

For [citation review](./examples/knowledge-table.ts), pass only the selected findings to the
preparation tool. A `KnowledgeTableProposal` includes the destination and expected snapshot.
Review it before saving. Creating a new table and revising an existing table use separate
permissions. Read the saved version to verify what other clients will see.

Use [the shared Catalogue adapter](src/distribution.ts) through `@rezics/client/distribution`
for file and package reads. Web, CLI and the Subjects tools use one typed transport with the
[portable distribution library](../distribution/README.md). Only the Kernel receives requests.

Use [the agent dispatcher](../../examples/agents/README.md) through `@rezics/client/agent` to offer
a host-selected set of tools. It uses one viewer's typed Kernel client. The MCP host reads guides
from the public site sources and exposes the same schemas as the CLI.

When passing `accountId` and `token`, use an access JWT whose `sub` matches the account and whose
`exp` is still in the future. For delegated publishing, this account is the contributor. The author
belongs in `publishingAs`. Kernel verifies the signature and permissions on every request.

A token provider can renew credentials for the same account. Cache a valid token in the host.
The dispatcher asks for it before each request. Private tools also check before acting and before
delivering results. A host that reviews or logs calls adds one check before review or logging
and another after a return log callback. Local guides and schema inspection never call the provider.
On a change of reader, create a new dispatcher. If a result was withheld after a write, check
the current state before retrying with the original key and payload.

Select `topics: ['feeds']`
for [curation](../../examples/agents/README.md#curate-a-feed-with-your-own-model) and [Feed configuration](../../examples/agents/README.md#edit-private-feeds-and-sidebar-groups).
The `feed_read` tool projects compact previews from one `client.feedItems.get` result. A Subject
recommendation keeps the Subject destination and the selected Post identity, revision and language.
The preview can contain only images. The agent receives their count. The tool omits
viewer actions, votes, progress sessions and parent context. A `read` grant opens anonymous
Home. A `private` grant opens signed-in Home and Following. Only signed-in Home accepts
`mix: 'explore'` with optional, explicitly selected `focus` terms. Keep signed-in pages private.

Either grant can receive `replay` on the first page. Pass it as `cursor` with the same reader
and selection to revisit the original starting point under current access. Use `next` to
continue. Keep both tokens private.

The local `feed_tuning_preview` applies the same ranking as Web to at most 20 supplied rows.
It reports matched signals and omissions without making requests. Pass `tail` as `previous`
across pages with identical caps.
`feed_configuration_read` and `feed_configuration_preview` require a private grant.
`feed_configuration_save` requires draft access, a reviewed change, its expected version and a
fresh idempotency key. It confirms the resulting layout with a fresh owner read. The
[Feeds skill](../../apps/web/public/agents/skills/rezics-feeds/SKILL.md#edit-private-feeds-and-the-sidebar)
describes row updates, full-list replacements, removals and retry behavior.

Call `agent.call('rezics_capabilities', { tool: 'knowledge_prepare' })` to inspect one
enabled tool's schema, access and effect hints. The `api` topic includes offline navigation
through `rezics_destinations` and viewer-specific discovery through `rezics_operations` and
`rezics_operation`. Use the [API guide](../../apps/web/public/agents/skills/rezics-api/SKILL.md)
for continuations and recovery.

With `topics: ['knowledge']`, pass a `knowledge_discover` row's `documentId`, `revisionId`, `publicationId`
and `sha256` to `knowledge_get` to check that exact publication. The row digest matches `document.sourceSha256`.
The separate `document.sha256` verifies the disclosed body. Follow the
[Knowledge guide](../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md#copy-a-reviewed-publication)
for reader confirmation and recovery with the draft tool `knowledge_copy`.

For direct calls to `client.knowledge.notebooks({ id }).documents.$copy.post`, include `expectedPublicationId`
and `expectedProjectionSha256` together in the public `source`, using `publicationId` and `projectionSha256`
from the reviewed public read. Keep `expectedStructureRevisionId` and `parentPlacementId` at the top level.
Omitting both source preconditions selects a revision and can accept its republication after withdrawal.

Use `topics: ['library']` with an account and token for [Continue](../../docs/capabilities/library/continue.md) and
[Books by work and Read next](../../docs/capabilities/library/reading-shelf.md).

Use [`finishReading`](../../docs/capabilities/library/consumption-diary.md#finish-a-book) from
`@rezics/client/reading-finish` with the acting reader’s authorized client. Keep the confirmed
session, journal revision and keys across retries. The [shelf and publication audiences](../../docs/capabilities/library/visibility.md#check-a-book-or-edition)
require separate decisions.

For [private exports](../../docs/capabilities/library/export.md), additionally set `allowLibraryExport: true`
and select `draft` or `publish` access only in a host approved to receive those records.
The [Library guide](../../apps/web/public/agents/skills/rezics-library/SKILL.md) covers page recovery and cancellation.

`@rezics/client/conversation-agent` retains the focused Conversation entry and its own tool set.

The [Subject](../../apps/web/public/agents/skills/rezics-subjects/SKILL.md#check-all-credits-or-another-relationship)
and [Conversation](../../apps/web/public/agents/skills/rezics-conversations/SKILL.md#attribute-a-reply)
inspectors share [statement paging](src/agent/subject-inspection.ts). One Subject read supplies the
preview. Its offset cannot reach a thirteenth developer credit. Selecting `relation` reads one
[native page](../../services/kernel/src/semantic/docs/relation-visits.md#forward-relation-page) of
up to ten rows between two exact Subject reads. The inspectors reject a changed identity, revision
or release and preserve the native cursor and freshness even when the page is empty. Neither host
retains earlier pages or walks the prefix again.

For [tag discovery](../../apps/web/public/agents/skills/rezics-subjects/SKILL.md#find-a-subject-by-its-properties),
`subject_facets` and Web use [one page validator](src/subject-facets.ts) for the exact requested
properties, sizes and cursors. Keep the same predicate in `subject_search` when adding a returned
ID or code. Public property choices have [no counts](../../docs/capabilities/search/facets.md).
`subject_history` and `subject_revision` share the [revision summaries and exact detail checks](src/subject-revisions.ts)
with Web. A receipt remains necessary for `subject_proposal_status`.

`conversation_resolve` and `conversation_inspect` declare the Subject operations they call for
model attribution. Other tools can use Subject data indirectly. For example, `reading_choices`
resolves a [selected source](src/reading-sources.ts) and the Library shelf verifies
[book identities](src/reading-book-identity.ts). Choose those topics for their own tasks and keep
the host's account and private grants separate from public Subject discovery.

Openings is [outside the first public release](../../docs/products/scope.md#what-a-release-promises) and closed by default.
For [private requests and proposals](../../examples/agents/README.md#review-an-opening)
explicitly select `topics: ['openings']`, an origin and one account with its own token. Kernel requires
the direct `gate:openings` grant and `opening:read` on both methods, plus `opening:write` for changes.
`opening_read` forwards one `OpeningQuery` to `client.openings.get({ query })`. Reuse a non-null
`nextCursor` as `cursor` for the same viewer and selection even when the page is empty. Keep
responses private, including saved requests, invitations and organizer views.

`opening_prepare({ change })` reads the current venue for review. To authorize one request,
withdrawal or poll reply, pass the host-reviewed `openingSelection: { origin, accountId, key, change }`
and `access: 'draft'` to a new dispatcher. Import `OpeningSelection` from `@rezics/client/agent`.
`opening_apply({ change })` must match exactly. It sends the host copy to `client.openings.post`
with the quoted UUID key. Preserve the selection across uncertain retries. Read the returned
`id` to check current state. The [Openings guide](../../apps/web/public/agents/skills/rezics-openings/SKILL.md)
explains the limits on replies and the decisions left to people.

Generate `src/kernel/` and the public documents together with
`bun run --cwd services/kernel typecheck --generate-only --emit-client --emit-openapi`.
The generator walks each mounted method, its request and success types, and the data exports in
[models.ts](src/models.ts). It projects the operation's problem alternatives onto numeric Eden statuses.
Narrow `result.error.status`, then `result.error.value.code` for code-specific extensions.
Import client types through the package exports.

Use `client.accounts({ accountId })['agent-claims']` for [managed names](../../services/kernel/src/access/agent-verification-contract.md).
Use `client['public-agent-claims']` for reader-facing links. The public type omits the grant ID
and visibility revision. Recheck a private page after a visibility conflict. A public link cannot
authorize a manuscript. The same account's `['external-identities']` exposes a separate
[contribution review](../../services/kernel/src/content/composition-contract.md#claim-a-pre-registration-discussion-post).
Keep each link generation private and stop paging when it changes.

Read the signed-in owner's [account preferences](../../services/kernel/src/access/preferences-contract.md#viewer-preferences)
with `client.accounts({ accountId }).preferences.get()`. Use `decodePreferencePage` to read the confirmed
version and `sidebar` together. A null layout selects the site's defaults. The same `isSidebarSettings`
validator runs on both sides. Replace the layout through the preference PATCH with `expectedVersion`, a
`sidebar` value and an idempotency key. When replacing the layout, preserve `sidebar.feeds`, `feedTabs`,
`feedMixes`, `feedTuning`, `interests`, `hiddenBookInterests`, `searchFeeds`, `zoneFeeds`, `topicFeeds`, `authorUpdates` and
`bookShelfPins`. Preserve the layout when changing feeds.
Use `feedEventsBySource` and `sourcePreset` for compatible sources and events. Use `defaultSidebar`,
`placement` and `arrangeSources` for the displayed layout. Pin membership belongs to each feed.
Other preferences stay unchanged.

`client.follows.get` accepts `targetType: 'subject'` and an optional `accountKind` of `'actor'` or
`'organization'`. Use the same selector on continuation. A filtered FULL page uses the point read's live
account attribution or a null target. Keep `targetId` as the followed Subject for navigation and removal.

Use `client.atlases` for publications and `client.accounts({ accountId })['application-data'].atlas.exploration`
for the account's private journal. Both use the mounted Kernel declarations and shared document types.
See [World atlases](../../docs/capabilities/places/atlas.md).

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
payment methods, Realm polls, linked Subjects, discussion classifications and personal VNDB imports.
The generated `libraryImports.vndb` review method includes Progress selection and conditional vote results.
`ImportedPreview` is the 200 response of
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

Use `client.realms({ realmId }).preview.get` or `client.realmAddresses({ address }).preview.get`
for a `RealmPreview`. A preview grants no access to the full Realm. For a personal request or
invitation use `client.realms({ realmId }).admissions.me`. Managers use `.admissions` on the same
Realm. The mounted reads supply `RealmOwnAdmission` and `RealmAdmissionPage`. Keep the exact
`RealmAdmissionCommand` and its idempotency key across an uncertain retry. A `RealmAdmissionReceipt`
records a decision. [Check membership separately](../../services/kernel/src/community/docs/admissions.md#confirmation-and-recovery).

`RealmPublicationPreparation` and `PublicationCommand` derive from the response of
`realms({realmId}).publications({subjectId}).preparation.get`. Web uses that same callable.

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

Use `client['rating-questions'].work.get({ query: { prefix: 'char', limit: 20 } })` to
[find active Work questions across readable Realms](../../services/kernel/src/rating/docs/questions.md#find-a-work-question-across-realms).
Keep each question with its community ID. Continue even through an empty `rows` page while `next` is
present. For [known community keys](../../services/kernel/src/community/docs/discovery.md#resolve-known-realms)
use `client.realms.$labels.post({ ids })` in batches of at most 20. The installed types are
`WorkQuestionDirectoryQuery`, `WorkQuestionDirectory` and `RealmLabels`.

Decision: the official generator copies Realm question-management and caption-history schemas as installed runtime
modules (`CLIENT_RUNTIME_ENTRIES` in `services/kernel/scripts/client.ts`). Only
`@rezics/client/question-management-schemas` loads these validators. Ordinary client calls can start without
initializing the rating schemas and Elysia. Public `QuestionManagementPage`,
`QuestionLabelHistory`, `QuestionCreateResult`, `QuestionLabelResult` and `QuestionLifecycleResult` stay derived
from the mounted callables; Web receiving uses those types and the published schemas, not a Kernel path. Create
acknowledgement reads the installed POST data union and compares the mounted 201 body; treaty optional-field and
literal widening is not a second public type.

Installed declarations exclude SQL, database drivers and native workflow types.
Use `DiaryPage` and `DiaryOccurrence` from the client entry. Web tooling scripts compile in their own Bun/Node program,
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

## Personal and team resources

Use [`createLibraryReader`](src/library-resources.ts) with the authenticated Kernel client and
the signed-in person's account ID. Select a team through `scope`. Keep the same viewer for the
whole visit and abort the signal when that session ends.

```ts
import { createLibraryReader } from '@rezics/client';

const resources = createLibraryReader(client, accountId, signal);
const selection = { scope: 'personal', kind: 'project', query: 'Web' } as const;
const page = await resources.find(selection);
if (page.next !== null) {
  const next = await resources.find({ ...selection, cursor: page.next });
}
```

One call reads one page of up to 50 resources, with 24 by default. Continue even after an empty
page while `next` is present. A 409 during paging requires restarting the search.
`get(scope, id)` returns `null` for an authorized missing resource. Denial and service failure
reject the request. Check `LibraryRequestError.status` for the HTTP result.

Pass a reviewed [portable definition](../../docs/architecture/library.md) to `save(change)`.
Use revision zero for creation and the current revision for edits or removal. Set `draft` to
`null` for removal. Retry an uncertain delivery with the same change and command ID. Read
again to check current state after a replay or revision conflict. Keep local resources and
device bindings in the host. The [desktop adapter](../../apps/library/src/main/resource-cloud.ts)
checks the device permission for every call.

## Collection search visits

Use [`subject_search`](../../apps/web/public/agents/skills/rezics-subjects/SKILL.md#search-inside-one-collection)
with a required Collection filter in one `rezicsAgent` instance. Bind its origin and viewer
for the session. A token callback can renew credentials for that same `accountId`. Replace
the dispatcher when the viewer changes. A callback without a bound account and a host using
`dispatcherLifetime: 'call'` retain direct paging only. The single-command CLI uses that mode.
Keep a single SDK dispatcher or MCP session for private search and Studio review visits.

In session mode every opening has a fresh private [Search visit](../../docs/capabilities/search/sources.md#ordered-visitor-results).
The dispatcher holds up to 12 active positions. Each holds the request digest, visit and exact
native position. A ready page replaces its handle with `nextCursor` or closes it at null.
Preparation and manual retries reuse the current position. Follow `retryAfterSeconds` and
pass the preparation `cursor` or the serialized error's `retryCursor` as `cursor`.
Each check sends at most one POST. Stop by withholding checks. If the host reply was lost
and no live handle remains, restart from the first page. Unfinished positions expire
after five minutes idle and native cursors after 15 minutes at most. After expiry, eviction,
denial or a lost session, discard the handle. Reopen without a cursor only under current access.

## Read an event timeline

The Subjects tool `subject_search_events` and [searchEvents](src/event-search.ts) use
`subject.search` with `representation: 'events-v1'`. Pass `language` and optional `collectionId`
to the agent, or `languages` and a Collection filter to the SDK.

```ts
import { searchEvents } from '@rezics/client/event-search';

const page = await searchEvents(client, {
  languages: ['en'],
  filter: { collection: { id: collectionId } },
  events: {
    axis: 'calendar',
    range: { gte: '1993', lte: '1995-05' },
    relations: [{ property: 'wdt:P710', in: [participantId], role: authorRoleId }],
  },
});
```

Pass the same arguments and `cursor: page.next` for a continuation. A preparing page carries no
results. An empty ready page can have a continuation. Only a null position ends the visit.
Discard positions when the selection or reader changes. [Event criteria](../filter/README.md#event-timelines)
describe the separate work clock and inclusive progress gate.

## Find Subjects by About text

The Subjects agent tool `subject_search_about` and the [typed client](src/about-search.ts)
share one [Search operation](../../services/kernel/src/search/docs/documents.md#search-within-selected-about-posts).
Choose short alternatives from the reader’s request. Search matches the currently selected
public About revision in the preferred language with ordinary fallback.

```ts
import { searchSubjectAbout } from '@rezics/client/about-search';

const input = {
  text: 'harbour dusk 晚霞',
  language: 'zh-Hans',
  filter: { type: { in: ['schema:Book'] } },
  includeNames: true,
};
const page = await searchSubjectAbout(client, input, signal);
```

Repeat the same input with `cursor: page.nextCursor` while the reader wants more results.
An empty window can still have a continuation. Null ends the visit. Keep Post citations
with their exact `revisionId`. Use `matchedBy` to distinguish About, catalogue and condition
matches. Omit `includeNames` and `alternativeFilter` for About text alone. Omit text to browse
a positive filter. A failed query throws `AboutSearchError` with its HTTP status.

## Find a reply about one edition

Use the Subject ID of the edition. A work and its translations can have different
discussions. With an admitted reader, look for a phrase in the replies to questions
filed under one Realm option and linked to that edition.

```ts
import type { ManagedDiscussionSearchInput } from '@rezics/client';

const realm = client.realms({ realmId });
const request: ManagedDiscussionSearchInput = {
  selection: { subjectId: editionId, filters: optionId, questionsOnly: 'yes' },
  phrase: 'missing chapter',
};
const page = await realm.discussionSearch.post(request, { fetch: { cache: 'no-store', signal } });
```

Use `realm.publicDiscussionSearch` for a public directory visit. Keep the same reader,
place and selection. A successful [search](../../services/kernel/src/content/managed-search.md)
can return no hits and a `nextCursor`. To continue, send that value as `cursor` beside
`phrase`. Only a final page with current coverage establishes that the search finished.
An opening or reply identifies a Post revision. A title points to the live Thread.

| Reader's intent | Mounted operation |
| --- | --- |
| Search across publication places for one edition | `client.subjects({ id: editionId })['community-search'].post` with `selection: { kind: 'question' }` |
| Search a Global or Realm discussion list | `client['publication-places']({ placeId })['discussion-search'].post` with that list's filters |
| Check where answers are allowed | `client['publication-places']({ placeId })['answer-policy'].get` |
| Revisit a [private selection](../../services/kernel/src/content/discussion-views.md) | `client.accounts({ accountId })['discussion-views'].get`. Saving and subscribing are separate commands. Keep the private phrase and cursor out of both. |
| Find [duplicates or related discussions](../../services/kernel/src/content/discussion-links.md) | `realm.discussionLinks({ threadId }).get` with the displayed `openingRevisionId` |

## Automated publisher setup

A deployment needs a REZICS automated Actor with its own signing key. Its operator may be a person
or an organization. Use a separate Actor per independent operator or trust boundary. Authors grant the
Actor permission. All operators with control of that Actor can use its current grants, including from
outside the original app. Use a different Actor if two deployments must have separate authority.

1. In Auth, create an automated Actor at `/automated/new` or review the existing account at
   `/automated/open`. Choose **Publishing keys** before switching accounts. Confirm the full Actor ID
   and operator, then copy the command. Its last argument is the current operator relation version.
2. Run the command on the trusted deployment machine with the Bun workspace installed. The local
   development example below uses the primary checkout's private directory. Replace the path with a new
   owner-only secret file on a server. The generator refuses to overwrite an existing file.
3. Paste **only the public JSON output** into Publishing keys. Review and add it. Keep the key ID for
   removal. Never paste the private file, member credentials or Telegram token into REZICS or an agent.
4. Configure the automated Actor's ID, key file, Auth issuer, Kernel and Web origins at the host.
   The signing key must be a regular file readable only by its owner. Use a read-only mount when possible.
   For rotation, add a new key, switch the host and remove the old ID. An operator transfer requires new
   enrollment and new author grants.

```sh
umask 077
bun packages/client/src/publisher-key.ts .temp/.vault/publisher.jwk "$OPERATOR_VERSION"
```

A server can request short-lived tokens through the dedicated automation entry point. The provider
signs in with the bot's key, keeps its session and access tokens in process and coalesces renewal.
Restrict requests to the intended Kernel origin. Never pass credentials across an HTTP redirect.

```ts
import { createPublishingTokenProvider } from '@rezics/client/automation';
import { createKernelClient } from '@rezics/client';

const token = await createPublishingTokenProvider({
  account: process.env.REZICS_ACCOUNT_ID!,
  accountKeyPath: process.env.REZICS_ACCOUNT_KEY_FILE!,
  authOrigin: process.env.REZICS_AUTH_ORIGIN!,
});
const client = createKernelClient(process.env.REZICS_KERNEL_ORIGIN!, {
  headers: { authorization: 'Bearer ' + await token() },
  fetch: ((input, init) => fetch(input, { ...init, redirect: 'error', cache: 'no-store' })) as typeof fetch,
});
```

The example client captures one token. For a long-running worker refresh the header per request, as in
[Telegram](../../services/bot/src/kernel.ts), or pass the token provider directly to the
[agent host](../../examples/agents/README.md#publish-as-a-designated-author). The
[Telegram setup](../../services/bot/README.md) also covers container builds and group controls.

## Publish for a shared account

[Publishing access](../../docs/products/community/posts.md#publish-for-another-account) gives the
author an account, organization role or automated Actor selector. Use the contributor's own credentials.
Never exchange an invitation for a general identity token. The private reference has the form
`accountId.grantId` where `accountId` names the public author. An agent host can keep it out of model input.

```ts
import { fromPlainText } from '@rezics/document';

const publishingAs = { accountId: authorId, grantId };
const grants = client.accounts({ accountId: authorId })['publishing-grants'];
const result = await grants({ grantId }).get();
if (result.error || result.data.grant.status !== 'active' ||
    !result.data.grant.actions.includes('post:create') ||
    (result.data.grant.threadId && result.data.grant.threadId !== threadId)) {
  throw new Error('The selected invitation cannot publish this reply');
}
const body = {
  publishingAs, parentId, body: fromPlainText(approvedReply),
  licence: 'LicenseRef-rezics-terms', visibility: 'published' as const,
};
const headers = { 'idempotency-key': JSON.stringify(crypto.randomUUID()) };
// Save the exact body, key and destination before dispatch if this operation can be retried.
const response = await client.threads({ id: threadId }).posts.post(body, { headers });
if (response.error) throw new Error('Review the original publication before retrying');
```

For an opening, submit `publishingAs`, the granted `placeId`, `title`, `body`, `licence` and
`visibility: 'published'` to `client.threads.post`. The Kernel resolves the actual destination, checks
the current grant and both accounts, then assigns the Post to the author and records who executed the
command privately. Never silently retry as the contributor. Normal access and publication limits apply.

Only the author may list, create or withdraw grants. The API accepts the typed `PublishingGrantInput`.
For automated recipients, include the operator ID reviewed by the author as `expectedOperatorId`.
Optional pairing uses a fresh 32-byte random challenge encoded as unpadded base64url. The direct automated
recipient can claim that pending grant once within 15 minutes using the same challenge. Reuse the same
idempotency key and challenge on transport failure. Direct invitations omit pairing. See the
[Access contract](../../services/kernel/src/access/publishing-contract.md#publishing-grants).
