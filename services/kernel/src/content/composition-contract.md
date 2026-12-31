# Compose Content reads and authorized writes

Start at [registration](register.ts). Keep public response types, Access calls, native workers and the final
transaction tied to the same request or durable operation.

## Domain composition

Contracts declare vocabulary and bounds. Core implements pure rules. Applications combine those rules with
ports. Adapters implement native effects. `ContentAmbient` supplies time, identity and fetch. Use each layer’s
[`index.ts`](index.ts) and the adapter [`adapters/bind.ts`](adapters/bind.ts) and [`adapters/ambient.ts`](adapters/ambient.ts) entries. Server, worker and preload hosts bind native
ports. [`contentDeclaration()`](register.ts) registers the domain. Keep composition free of SQL and checkouts.

Activity, review current context, exact document-media and bounded mentions use Content applications with
explicit optional outcomes. [`composition/content.ts`](../composition/content.ts) installs native Content/Access reading adapters. Access owns
active/deleted/unknown observations and native failure classification; applications import no Account data or HTTP
errors. Compatibility facades retain closed schemas and map changed-source failures to HTTP retry. Reading/history
variants and older consumers retain wire shapes, pool/deadline, exact revisions, references and historical citations.
Final native authorization follows enrichment. Partial sibling presentation preserves readable documents; failed
batches retain unavailable state and selected keys. Media observation uses the original budget, including the
producer’s expired-budget empty result.

## Worker authorization composition

Content's worker is `createContentWorkModule({ fetch, now, readIdentityMappings })`, declared through `contentDeclaration()`. Production
registers it from [`composition/work-modules.ts`](../composition/work-modules.ts) (`contentDeclaration().work(ambient)`); `startWorker` binds Content
first, then supplies `fetch`, wall-clock `now` and `id`, and shares `database.pool` between `WorkClient` and
`composeWork`. Registration observation uses that original client; native queue registration refuses a stub.
The composition root supplies `fetch`, wall-clock `now`, and the same required Semantic-backed Content identity reader used by the native Realm adapter. The worker forwards that reader to both lifecycle registration and relay effects; neither constructor defers a missing-producer failure. It consumes `WorkContext.getAuthorization()` from the shared worker registry. That port
memoizes the worker's [Realm-aware Access](../work/authorization.ts) and Auth current-consent reader for the context.
The same Access object goes to `createContentWork` and `contentNoticeEffects`; the same consent function goes to
author-erasure restoration and to edition sale reads as an explicit operand. Content keeps no pool-keyed consent
registry: `readContentConfig` builds `ContentRuntime.readConsent` from Auth configuration and the HTTP composition
passes it to content and commerce dependencies. The [native resolver](../composition/kernel-access.ts) validates
the same default action and resource declarations as HTTP. Access owns current authorization and grant construction.
Missing or invalid configuration and unavailable current consent retain the shared port's typed failures.

Author erasure keeps its native full-domain checks before and at the final step, current source, ancestry,
roles and consent, evidence no older than 1,000 ms, and known-nonce/current-operation proof. Explicit
`createContentWork({ access, readConsent, readIdentityMappings, ... })` callers retain their injected ports; exported
`createContentWorkAccess(clock, pool?)` remains available for standalone fixtures and callers.
Image processing, URL imports, collection and purge retain their committed source, state, ownership and hold
checks and existing queues, retention and page bounds. These mechanical jobs do not restore a person initiator.

### Automatic delivery and maintenance

[Automatic effects](effect-source.ts) send the consumer, source, padded position and event type to the shared worker.
The consumer receipt selects the exact event within its committed envelope. The worker checks the original and
its schema, releases the connection and completes the receipt only after the owner handler returns. Old deliveries
keep their own evidence. Uploads use the media queue. Rejections and erased objects also have a governance
delivery. Automatic processing does not enqueue a second image or purge workflow. Read the committed image
state and variants from Content after the original receipt completes.

The [scheduled steps](scheduled-page.ts) return only a continuation flag or no value. Retry classification happens
before discarding query and storage details. Attempts use in-process backoff within the durable step. Exhaustion
fails the workflow. A successful replay cannot prove any historical failure or unowned SDK record.

The hourly [retention passes](retention-routes.ts) keep a fixed clock per family in Content. A full native page
keeps the witness frontier open until all rows tied on time and route have drained. A version check prevents a
late worker from replacing a newer cursor. Collection and notice deletion retain the eight-partition limit.
Hosted publication cleanup retains its separate sixteen-segment budget and per-segment idempotency keys.
After terminal account disposition the [post owner](erased-post-cleanup.ts) acknowledges a page of 100 revisions
only after every media cleanup succeeds. Recovery repeats at most the unacknowledged revision page.

Declared surfaces: `contentDeclaration()` ([`register.ts`](register.ts)) names Content's events (including locator events), operations,
permissions, effects and worker factory. `contentHttpDeclaration()` ([`http.ts`](http.ts)) is that same value plus `mount`, so HTTP
and the worker consume one declaration. `createKernel` and `startWorker` call `ensureContentApplication` /
`startContentApplication`; `stop` unbinds the process. Ambient operands are explicit: composition supplies `now`, `id`,
`clock` and `fetch`. Board cursors take `cursorNow` (the composition defaults it to the domain clock). Document reads
take the wall-clock `now` that request budgets use. HTTP request ids come from the bound identity factory. The worker
takes `fetch` and `now` and throws if they are absent at register. Edition consent is the reader that
`readContentEditionConsent` builds from Auth configuration; nothing mounts a reader onto a pool. Authored-field
transactions take the command's transaction id. Request budgets stay on wall time per the kernel clock policy.

Cost per operation: authorization composition adds one memoized context-port lookup and passes existing object
references. It adds no source SQL, pool checkout, permission allowance or per-step work; the existing Access,
consent and native operation bounds continue to apply. [`test/content/worker-authorization.test.ts`](../../test/content/worker-authorization.test.ts) covers this
composition and its dependency failures.

A `BoardView` includes `realmId`, which is the containing Realm id or `null` for a board without a Realm. The field is
output-only and comes from the board row used for disclosure.

## Viewer actions

`content.board`, `content.thread`, `content.post` and `content.edition` use their native read actions in
`POST /v1/viewerActions`. Full-key source batches retain the ordinary live head, reply-ancestry, board,
Realm lifecycle and readership. Edition sources additionally retain the pinned revision, original
subject without redirect, creator standing and erasure fence. Every formula runs on the request's client and T;
no author, moderator or role name supplies permission. A Realm ban conceals its Content references.
Draft edition metadata remains visible only to its creator under ordinary source authority, allowing the
existing publish operation to be offered; draft posts and threads remain concealed. Published editions have
no anonymous floor. Operation declarations retain their own authority anchors, scopes and platform gates.

## HTTP contracts and adapters

Content imports HTTP problem vocabulary, schemas, headers and Idempotency-Key decoding from their defining
leaves, command request digests from [`command/request.ts`](../command/request.ts), and the authentication error constructor from the Access
contract. Request-facing authorization, actor resolution and prepared read checks use Content's existing
`ContentAccessPort`; native composition forwards the original arguments, opaque evidence, return values and errors.
One prepared-work registry lives in [`request/access-check.ts`](../request/access-check.ts). Preserve constructor identity across re-exports.

The HTTP host prepares the memoized success validators for Subject discussion lists, author threads and
author posts before accepting requests. A composed page can use all three. Each call validates the actual
response, including unknown fields. Other strict schemas compile on first validation and supplied custom
validators keep their own checks. Worker catalogue composition exposes shapes without compiling validators.

Hosted preparation and exact-disclosure schemas memoize shared IDs, targets and staging limits when requested.
Route parameters and rate metadata are built at mount, and candidate cleanup resolves its phase SQL
table on first use, preserving the published bounds and HTTP contracts. Activation response construction is a
memoized getter used by the unmounted activation route factory, so importing its route module defers the imported
progress and problem schema calls while retaining response and schema identity.

Feed's mounted list operation consumes the shared immutable declaration catalogue through the
Kernel transport adapter. Content retains the Feed query/result schemas and current disclosure
composition; this route adds no publisher or generated-tree writer.

Content owns boards, threads, posts, immutable documents, media state and publication, and content governance operations.

`nativeRealmEvidenceHost` keeps its stable host object and forwards `snapshot` at use, so Content imports do not read the native snapshot binding during module initialization.

The supported [`document-public.ts`](document-public.ts) entry owns `PublicDocumentView`, `publicDocument` and the strict public schema shared
by the native Document route and Semantic's Character preview. [`document-routes.ts`](document-routes.ts) retains the route compatibility
exports; GET and DELETE behavior, document authority, disclosure and erasure remain in their existing owners.
[`adapters/subject-document.ts`](adapters/subject-document.ts) exposes the current native document read through the public adapter index for Semantic's
injected Subject reading port; it retains Content's disclosure, deadline, body and source-fence behavior.

## Atomic content commands

Thread and post creation validate the complete document before inserting either the thread or post.
Validation stays inside the authorized command body, after receipt lookup, so replay retains its committed
identities without revalidating a later head. Thread, opening post, revision, author grants, media claims,
receipt and events share the native transaction; revision insertion and head advancement share it too.
A failed validation or transaction leaves no content or author grant from that attempt. Retrying a rejected
request with the same key may succeed because rejection stores no receipt.

Mounted thread/post create and post revise commands evaluate the requested action again on the live
serializable command transaction before receipt lookup; released preparation checks remain useful for parent and
container evidence but do not replace this current command-connection check.

### Publishing for another account

`thread.create` and `post.create` accept an optional `publishingAs` object containing `accountId` and
`grantId`. Omit it to publish directly. These identifiers select a publishing grant. Access checks the
authenticated executor, the named account, their current authority and the live grant for the requested
action, publication place and any thread restriction. The executor retains their own credential, client
scope, rate limit and receipt namespace. Both identities must be eligible to publish. A Realm requires
current read and participation authority for each.

Delegated creation supports published text discussions in Global or a public Realm. Content resolves a
reply's place from its thread and checks the current discussion policy. The opening and every selected
ancestor must be public, available and unrestricted. Fresh replies respect the thread's reply lock.
Reviews, questions, polls, drafts, protected content, explicit Subject claims and uploads are outside the
grant. A reply inherits its discussion's Subjects as usual. Content walks the validated document, including
concealed blocks and embedded previews, to reject media even when the attachment list is empty.

The selector participates in the command digest. Every retry requires current authority before receipt
lookup, so revocation stops further creation and receipt replay. The named account remains the author
and receives the ordinary resource owner roles. It can still edit and delete the work. Grant recipients
gain no edit or deletion rights. Thread and Post creation events use the author for contribution lists,
notifications, watches and account erasure. Their original transaction links the private command basis
and receipt to the executor. The authorized grant reference stays in the private basis.

Each Thread and Post retains its own immutable creation marker. Public author views expose
`publishedByDelegate: true` only for delegated publication, including after an author edit or grant
revocation. A direct reply to a delegated opening remains direct. Erased placeholders omit authorship.
See [delegated publication coverage](../../test/content/delegated-publication.test.ts).

## Post revision provenance

An ordinary discussion author can change the opening title in the existing `post.revise` command for a saved
draft or a published discussion. A title-bearing discussion revision requires the exact current opening
revision (`If-Match` over HTTP). The normal Post author and current Access checks apply. A reply cannot change
the Thread title. The opening revision and title commit together on the same Thread ID, including when the
same command publishes a draft. The ordinary revision event supplies downstream current-state readback.
The Website derives the canonical slug from the current title and resolves incoming links by Thread ID.

Ordinary site edits omit `licence`, allowing the native revision command to inherit the stored SPDX identifier.
New posts retain the site's default licence. This journey offers no relicensing control. Edits preserve the
canonical document and its block IDs, and a 412 retains the author's draft for recovery.

Changing the ordered Subject links on a published discussion opening requires the observed
revision in `If-Match`. The [author's reading page](thread-reading-contract.md#compose-private-reader-choices)
distinguishes a fixed primary from a list of optional links. Omit `subjectIds` on a prose-only
edit. Send the full replacement when editing the links, retaining every unedited original
including unavailable entries. An empty array clears the optional set. Content keeps the fixed
primary, if any, first and counts it toward the 128-link limit. A stale replacement gets 412.
Any new opening revision ends a [manager's approval](realm-discussions-contract.md#which-changes-are-valid).
Independent Realm choices remain on the Thread.

The post and history interfaces display each revision's own `subjectIds`, licence and eligible vote citations.
The first eligible citation is also exposed as `voteCitation` for clients of the singular interface.
Current thread references and later votes never replace these immutable values. Labels reuse the existing bounded
Semantic subject summaries: one deduplicated page-level lookup within the four-subject display bound. Every stored
reference remains visible; unresolved labels use neutral reference text and the recorded ID without a link.
History retains its 20-revision cursor page; label resolution adds no per-revision requests or history walks.

Readers see citation units, question ID and vote revision. Only the authenticated author can receive a differing
current vote through the existing own-vote GET. An absent, cleared or unavailable own-vote read adds no comparison.

## Conversation publication

[Conversations](../../../../docs/capabilities/knowledge/conversations.md) owns the portable transcript, selection, consent,
disclosure and revision rules. Content stores the private draft, the current public excerpt and
Subject role edges. [Knowledge](../../../../docs/capabilities/knowledge/README.md) and
[Favorites](private-favorites.md) recheck the publication through Content at read time.

## Claim a pre-registration discussion post

A [configured Telegram publisher](../../../bot/README.md) can submit
`externalContribution: {provider:'telegram', userId}` instead of a publishing grant on a new public discussion
opening or explicit reply. Content admits only the configured automated Actor and operator, checks ordinary
public discussion and text constraints, and records an opaque source beside the exact Post in its creation
transaction. A later request cannot attach a source to an existing Post. Neither public responses nor events
carry the Telegram ID or group. A changed revision or erasure permanently closes the source.

[External identities](../access/external-identities.ts) require a separate personal session and provider
proof. The linked account reads a private page at
`GET /v1/accounts/:accountId/external-identities/:linkId/contributions`. Pass the returned `next` as
`before` even for an empty page. One indexed seek returns six raw Post IDs, at most five exact anonymous
Post disclosures and native source checks, and a final live link check. The first omitted Post starts the
next page. No group scan or total count is needed. The private locator follows the existing durable author
projection. Pending, withdrawn and inaccessible Posts do not authorize a transfer.

`POST .../contributions/:postId/claim` with `{threadId,revisionId}` and a fresh idempotency key accepts one
reviewed contribution. The command checks the current personal account, link generation, public ancestry,
Realm participation and applicable publication permission. In one Post-home transaction it consumes the
source, changes the current author, advances the security revision and moves the exact initial owner grant.
An opening includes its Thread and both grants. A reply includes only itself. Stored creation transaction,
publisher, creation time, content, revisions and reply addresses survive. The claim event transfers the
author locator using the original creation time and existing account-erasure fence. It does not redeliver
creation notices. Each projection performs a bounded source read and at most two locator changes per home.

The original publisher and claimant IDs remain private provenance on the same retention terms as native
author IDs. Claim, author erasure, Post erasure and replacement of a pending revision clear the private
source. The corresponding projection retires its lookup row. Unlinking invalidates outstanding link versions.
Already claimed authorship and independent publishing grants are unchanged.
