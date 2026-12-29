# Deletion and retention

[Kernel Semantic](../README.md)

[Record deletion](../deletion-contract.md) and [account erasure](../account-erasure-contract.md) have different authorities and clocks. Suppress a withdrawn result immediately while bounded cleanup continues.

The [deletion contract](../deletion-contract.md) audits first-public-scope records, native evidence, required routes,
retention adapter and independent implementation briefs against [the deletion policy](../../../../../docs/capabilities/accounts/deletion.md).
Communal subjects and immutable definition releases are not automatically private records owned by their creator.
Contribution attribution and current community Context resource ownership must establish owner deletion authority.

Implemented behavior includes community Context owner deletion and restoration below, native subject/candidate
hide, takedown and moderation restore, terminal consent-statement retraction, source-fence disclosure, immediate
derived-account-agent name clearing, and the indexed local account erasure runtime in
[account-erasure-contract.md](../account-erasure-contract.md). Agent synchronization alone remains a field clear;
the default local continuation minimizes actual located source records and preserves pending shared custody. Native takedown retains
data, but its free-text scope does not implement least-field/passage/image withholding.

Native account-authored birth writes initialize one `semantic.revision` resource per original write revision with
the `semantic.revision.author` role (`statement:delete` and `statement:restore`). Compact creation declares its
subject and revision-1 resources; proposals and ordinary term corrections declare only their exact next revision. Slot expansion keeps the
original assertion's revision anchor. Imported and agent/source writes receive no synthetic author grant, and
historic rows are not backfilled. The Global formula remains the create/propose authority; authored document
custody records the declared revision UUID while imported summary and cover custody retains the actual Global
anchor. `MAX_CREATION_RESOURCES` remains 16.

A single-original capture locks its exact route and UUID. For an ordinary declared Book birth the insert verifies
the original's account-agent restriction. Referenced items still require their own target and disclosure checks.
The initial Subject and self mapping keep the home lock and defer their canonical counters until the first label
batch verifies the same transaction's Subject, creation revision, Source fence and exact canonical name. A mismatch
settles the counters before refreshing the name. An unfinished deferral blocks commit. Each bounded Source append
inserts the ordered members together, verifies every exact key and enforces the 512-unit and two-version limits.

For a directly authored Book with public statements and at most 256 facts, one native call appends the Source
members, inserts the facts, counts the Book, opens its Page and seals the set. A verified single-label close
counts visibility in the canonical home write. Other labels keep the separate increment. Documents keep their
original provenance checks and separate Fact write. Each command uses its own transaction and receipt.
The Page checks every relation target's current visibility and redirect and probes every candidate for a Source
owner after all Fact triggers. A missing or redirected target or a retained Source requires ordinary disclosure
on the same transaction. Existing Page changes and dependencies still use their retained positions. Scoped History
verifies the seal against the actual receipt and ordered events before the separate durable commit.

[Original nomination](../subject-birth-original.ts) consumes a complete envelope validated by Events.
It keeps the Subject and all ordered IDs at one home, epoch and position, for creation followed by
at most 15 same-Subject Links and Page dependency events. [Initial Links](../initial-link-page.ts)
still requires its exact three slots. A Page change ID only proposes a transaction address. Each
receiver checks the committed source, active placement, predecessor, current dependencies and
authority independently. A missing nomination leaves ordinary processing in force.

The exact candidate lifecycle GET uses the command's original contribution locator in its Subject partition,
not candidate cursor traversal. It returns only identity, visible lifecycle, independently bounded Global selected
reading, viewer kind and current mounted operations. Selection reads only the exact compact assertion or the
bounded current Global adoption metadata; tombstones are unselected without loading any statement payload. Subject authorization, audience disclosure, current author
account and Source fences apply before disclosure and again at final validation. A concealed or unknown candidate
has the same not-found outcome; tombstones fetch no statement payload or revision history. Revision-resource
Access and original write-basis ownership constrain allowed withdrawal/restoration; restoration also requires
current Global proposal authority and the native strict retention deadline. Commands still reauthorize every replay.
Action dependency failure is explicit unavailable metadata and does not become a confirmed denial.
The read uses constant exact locator/lifecycle/disclosure/authority lookups independent of candidate order and
history. Selection adds exact slot/head probes and at most the existing 32-entry adoption metadata; it does
not fetch rejected display candidates. Source provenance is bounded to 16 KiB before hydration and fails closed
when withheld; the original revision author witness also applies before compact assertion expansion.

The contribution lifecycle authority is the existing retention-owned `semantic.record_lifecycle`, keyed by
`(route, subject, candidate)`. Both current readers and ordinary commands use that same row; `purging` is
withheld and projects as deleted through the unchanged lifecycle evidence shape. The obsolete
`contribution_lifecycle` schema definition is retained without a runtime reader or writer; no historic data is
backfilled or silently reinterpreted. Delete retains the payload through
its original strict 720-hour restore window, makes normal current slot, disclosure, summary, relation and Source
reads withhold it, and allows candidate pages to return only `{id, deleted:true}` after existing audience privacy
and source-fence checks. Restore retains the first deletion window and does not change adoption, moderation,
subject visibility or source custody. Both routes authorize the original write-revision resource at fresh native T;
restore also prepares current Global `statement:propose` on its own released connection for every attempt and replay.
The native publication producer records the affected public selected slot before and after the mutation at the
original command T. The subject security revision and existing bounded link-delta producer invalidate current
Source/graph evidence; Search recognizes the registered candidate lifecycle events as reindexing hints.
Repeated deletion uses the native no-effect result without a duplicate domain event or a new deadline.

`revisionResource` and `initializeRevisionAuthorship` retain their selected exported signatures. Initialization
validates the actual same-command revision and principal, then calls the existing role initializer and native
Semantic producer-role/Source-commit hooks. For a declared Subject birth, Source enrollment proves the exact
Subject and first creation revision were written by the current command. Both manifest validators reuse that
proof during the two grant initializations. Each grant keeps its own manifest state and native write. Replays
enter through the receipt, and later revisions still validate their own native row. History completeness belongs
to the History owner. Proposal preflight
reads the indexed latest revision and declares exactly its successor. A stale body restarts the whole manifest
and authorization within the original deadline. Trusted legacy callback writes retain their ungranted behavior.

Writer audit: `subject.ts:writeSubject` and `candidates.ts:writeProposal` initialize native account-authored
creation/proposal revisions when their manifest declares the anchor. Physical slot expansion retains the original
revision; accept/reject/adopt revisions are editorial decisions. Source/import/agent bulk writers get no synthetic
human grant. `subject.ts:updateSubjectIdentity` writes communal label and Type revisions. It requires a verified Account
actor, a stable idempotency key and native `subject:create` authorization on Global or the exact Subject.
The current visibility, redirect and derived-agent guards run before receipt lookup. A committed update
publishes its Subject Page changes and the revised Subject event. A label or Type change also emits both
Link key invalidation directions. The same transaction seals the actual old and current physical label
versions and binds the receipt and every emitted event to that Semantic Source set. The term head's
support transaction still governs public label disclosure. The communal revision carries no author grant.
`terms.ts:correctTerms` initializes the actual new `terms` revision after insertion in its native transaction.
Its current terms, field/language explanation, receipt and canonical publication commit together. There is no backfill.

[Term corrections](../terms-advance.sql) advance the [editorial revision](cost-model.md#editorial-revision-head)
and bounded count together.
For a label change the same write supplies the proposed canonical name. The label trigger verifies the
transaction, holder and final name against the active heads before sharing that write. When the count is
unchanged this supplies one label's witnesses once across both arms of a mixed upsert. With a count
change the trigger still supplies every label's witnesses. Edits without a label retain the counter
write because aliases also affect credited names and may publish no Page component.
[One statement](../terms-write-heads.sql) replaces each changed
field and language once alongside its asserted facts. A deletion has an inactive head and no assertion.
The Fact trigger verifies the native correction revision and the exact active slots before omitting recapture.
Mixed inserts and replacements preserve each label's witnesses while writing the final canonical name once.
The existing head supplies the original Source even on restoration. The Source set takes each original/current
pair once per language and field, including a whole alias array as one unit.

When the normalized default name changes, the same transaction emits one holder
and one target key change at the new revision and current security revision.
Each existing relay walk pages the corresponding projection by 100 rows.
The write never enumerates links. Alias and description edits, unchanged sort
keys, no-ops and receipt replays add no key work. The [term correction test](../../../test/semantic/ordinary-term-correction.test.ts)
checks both name orders and the independent credit position.

| Operation                       | Touches                                                                                                                                                                                                                                     | Bound                                                                                                                                                                                                                                                                                                                                                                                                    | Growth check                                                                                                                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Revision author initialization  | One exact new revision anchor and, for native subject birth only, its exact subject resource; existing creation manifest and role initializer.                                                                                              | One resource and grant per account-authored write revision; compact facts do not multiply grants and 512 facts retain the existing 16-entry manifest cap.                                                                                                                                                                                                                                                | `test/semantic/contribution-authorship.test.ts` and `test/semantic/contribution-lifecycle.test.ts` inspect native creation/grant rows; 64/512/4096 full growth evidence remains post-integration.                                             |
| Owned contribution availability | One indexed original-candidate locator, one retention lifecycle PK mutation and security revision update, current author Access and (restore only) fresh Global proposal Access; before/after native slot/publication and link-delta reads. | Each selected/expanded slot retains its existing 32-entry cap. Relation maintenance uses the existing exact affected-slot Context registry (C entries) and at most 32 selected facts per Context, O((1 + C) × 32), independent of unrelated subject history/population. No new Context cap, history walk, subject-degree scan or live aggregate recount. Payload purge and account cleanup are separate. | `test/semantic/contribution-authorship.test.ts` adds collision, rollback, replay, window, Content and single-connection cases. Existing `contribution-lifecycle.test.ts` and all 64/512/4096 growth acceptance remain post-integration proof. |

The live ESM Semantic source-set module binds itself into History's producer slot after it
finishes evaluating, so History locates the same command maps that `writeSubject` began. A CJS require
of that path is a second instance and is only the fallback when the owner module never loaded.

Local custody cannot prove shared-copy coverage. Verify platform early and legal purge, legal holds,
minimal payload purge and account de-identification separately. Account confirmation
is final in first scope: private cleanup starts at the same native T by bounded durable work, without a 30-day
account grace. The 30-day restore window applies to individually deleted records. Only platform legal-order
purge can remove retained takedown fields, subject to legal holds. Content owns source fences. Account cleanup uses the bounded local runtime described in the account-erasure contract; individual record
retention and legal-order purge remain separate work. Its pages cap raw keys before filtering, commit native
checkpoints with owning mutations, and retain only eligible communal/progress skeletons. Takedown alone never
creates its deadline. Workflow-history retention does not establish semantic erasure. Public aggregate disclosure follows
[aggregate-disclosure.md](../aggregate-disclosure.md) and its separately owned backend in `links.ts`, `subject.ts` and
`graph.ts`: omit an unproved number while retaining internal counters. The deletion audit asserts empty inverse
links and absent count after source revocation with consumers paused.

The shared state and attribution boundary is the read-only `readSemanticLifecycle(client,{target,accountId,nativeT})`
state and owner-evidence reader defined in the contract. Native author/write-basis and current Context owner
grants establish evidence, while Access remains authoritative for actions; provenance grants no ownership or role.
Its fresh-state/locator acceptance runs independently of missing lifecycle HTTP routes.

## Native Context historical-party enrollment

`enrollContextRoleProvenance(tx,{route,occurrence})` in `context-role-provenance.ts` is the Source sink for
the exact readonly Access occurrence. Access calls it through Semantic `access-capabilities.ts`. Source commit
goes through the bound Access port, not an erasure-producer import. Its SQL ABI is
`semantic.enroll_context_role_provenance(integer,bigint,uuid,uuid,uuid,text,text,text,uuid,uuid)`, with arguments
`route, occurrence, resourceId, originalCreator, accountId, grantRole, valid, side, grantTransaction,
sourceTransaction`, returning `(state text, context_key bigint)`. Both bigint identities stay canonical decimal
strings in TypeScript. Access validates and locks its genuine occurrence and binds its original deferred trigger
and pending redrive to this entrypoint; the sink neither reads nor mutates Access grants or provenance.

The sink locks the exact Context erasure key in its active home and enrolls the original creator as `author`
and the actual new or former owner as `owner` in the existing locator inventory. Creator-only occurrences use
`author`; a former occurrence needs no current grant. Unknown roles, missing/purged keys and unavailable native
command provenance remain pending. Only the actual Global Context row's native no-personal-payload policy yields
`not-applicable`. A deferred constraint binds every new occurrence receipt to the real same-home write basis,
epoch and position; a setting or supplied transaction UUID cannot establish enrollment.

Occurrence receipts retain native technical coordinates, side and separate grant/source/receiving transactions,
without another party payload. Their Context foreign key joins the existing erasure inventory and cascades on
physical Context removal. An identical occurrence does not dirty its locator again. A distinct late occurrence
reopens that exact Source seal/home and records the current native delivery generation. The existing durable
locator relay registers the account-home late item, invalidates both Source page cursors and restarts local work
under the account fence. Pending redrive must emit the existing locator-scheduled event for its actual enrollment
position. The TypeScript port uses the current command with no additional checkout; another Context home stays
pending and requires a real durable receiver. Enrollment changes no Context payload, lifecycle or ownership and
establishes no history receiving, account, family or participant completion.

Focused acceptance is `test/semantic/context-role-provenance.test.ts`; native execution follows integration.

## Community Context lifecycle

Lifecycle commands go through `createContextApplication` and the Semantic-owned Access port bound at composition.
`DELETE /v1/contexts/:id` and `POST /v1/contexts/:id:restore` use the native command executor, request digest,
receipt and Session component. DELETE accepts no body or a closed empty object; restore requires a closed empty
object. Neither route has an If-Match contract. Successful responses contain only
`{context:{id,state:'deleted'|'active'}}`. A replay returns the original receipt after fresh authorization;
a fresh request already in the requested state is a genuine noEffect and emits no event.

The existing `semantic.context.owner` role includes `context:delete` and `context:restore` alongside
`context:accept`, `context:adopt` and `access:grant`. The moderator role remains acceptance-only. Both lifecycle
actions require real Access authorization on the stable Context anchor and the exact direct current owner grant,
read through the shared lifecycle reader on the same prepared client at native command T. Creation history and
individual action grants do not establish ownership. Transferred owners can act; revoked owners cannot execute
or replay receipts. Global has no personal lifecycle and both actions return 403.

The existing Context row stores `active`, `deleted` or the reserved terminal `purged` state, a monotonic
`security_revision`, and an independent `held` flag. Each actual active-to-deleted transition installs its deletion
time and strict 720-hour deadline at command T. Retries and fresh deleted no-ops preserve that original window.
Restore succeeds only before the deadline; exactly thirty days returns 409. Restore retains the completed window
for evidence; a later actual deletion starts a new window. SQL compares exact native timestamptz values without
rounding through JavaScript dates. The internal evidence renders canonical UTC timestamps with microsecond precision.

Deletion immediately excludes the Context from normal point reads and public eligibility, editorial anchors,
settings/default selection, subject overlays, candidates, relations, links and current extensions. Extension caches
are consulted only after a current Context point check; a direct Context definition read checks current identity
even for an explicit read grant. Retained source Context extension heads remain trusted immutable term-birth
evidence for Global adoption validation; that evidence grants no current Context read or write eligibility. Extension publication/activation checks the active native anchor before receipt
lookup. Immutable release meanings and adopted Global definitions remain intact for retained historical facts;
private extension/composed digests do not become public release routes. Restore keeps the same ID, labels, settings,
defaults, current extension head and adoption history, and respects current subject visibility and candidate moderation.

Only real transitions emit the registered `com.rezics.semantic.record.deleted.v1` or `.restored.v1` identity event,
with Context kind, ID and monotonic version. Receipts, basis and outbox commit atomically; no subject revision or
counter is rewound. Ordinary DELETE retains native rows and payload. Ordinary retention below removes local personal/private fragments at the original expiry; it creates no
account erasure acknowledgement, legal-hold service or destructive takedown deadline.

The bounded lifecycle derivation and evidence qualifications are recorded in the Context discovery,
lifecycle and current disclosure row of the [Cost table](../README.md#cost).

Sourced bulk creation, proposals and retractions all declare their actual response/event history scopes, including
no-effect resolution. Their permanent command codecs preserve native record-source-set custody; batch dispatch
does not substitute for the individual command's history declaration.

## Ordinary record retention

`semanticRetention(pool,{clock}).step({partition,limit,key})` is the native ordinary-record adapter.
A page accepts a limit through 100 and selects at most `min(limit, 4)` raw source keys (the scheduler uses two), then removes at most four physical
payload fragments. Its rotating partition cursor revisits held and future-due keys. The original native
720-hour window survives restart, and restoration remains exclusive at that deadline. Payload mutation,
fragment progress and the exact page result share a native transaction. Reusing a page key with another
limit is refused. Native Content and shared-history closure are required before a key counts as purged.

`record-purge-authority.ts` owns the unchanged contribution `RecordPurgeReference`, the closed
`NativeRecordPurgeReference` union with Context/Zone keys, `RecordPurgeSource`, and the original opaque
`RecordPurgeAuthority` prepare/read/lock exports. Native resource deletion records its actual generation,
transaction and original 720-hour deadline with deferred same-command commit provenance. Issuance and effect
locks verify current native versions, home epoch, hold and restore disposition. Zone withholding prevents
ordinary purge. No resource becomes a candidate, revision or authored document.

Context creation/lifecycle/extension and Zone commands declare actual source roots before history serialization.
Mounted/referenced resources acquire no ownership association. Source enrollment records original command
positions without a deletion generation at birth; historical unconverted writers keep inventory pending.
`record-purge-custody.ts` implements durable source holds, committed released-home receiving acceptance,
receiver locks and native callback completion, and bounded source inventory cuts. Its opaque handles are lookup
hints; native retained rows provide the proof. Source eligibility writers serialize against outstanding holds,
and release requires exact committed target completion. See the [deletion contract](../deletion-contract.md#ordinary-owner-issued-purge-authority).

Resource retention now uses the same issuer and Accounts history prepare/minimize port as contributions,
releasing checkouts between homes. Content's authored-field hook remains contribution-only. Accounts owns
native resource history storage/mapping and its copy minimizers; unsupported integration remains unavailable,
with no shared completion from local payload cleanup or a source inventory cut. Verify physical absence,
custody, growth and rollback against each owner.

- Touches: only selected native source identities, their exact indexed fragments, owning source locks,
  partition cursor and page result. Shared physical minimizers retain their existing immutable field guards.
- Bound: source-key limits apply before eligibility/hold filtering; four payload rows per page, fixed store
  prefixes and the existing command deadline. Discovery seeks by partition/key, and fragment lookup seeks
  by source prefix/physical key. No unrelated revision, account, payload or outbox scan.
- Growth check: the original `growth-deletion.test.ts` retains its 64/512/4096 native proof after integration.
  Focused source/body, held revisit, rollback and restart cases are in `record-retention.test.ts` and
  `test/zones/record-retention.test.ts`.

## Native command record sources

`record-source-set.ts` issues one opaque set on the original native command transaction, before any
Content, work or history serializer. The native writers append exact compact/candidate snapshots,
old and current selections, actual term field/language revisions, and document identities returned
by Content. Reading a copied document uses Content's native original-source helper; missing metadata
is unavailable, never source absence. Terms use their real field/language keys, without candidate IDs.

The set belongs to one home and command transaction UUID. The native insert trigger assigns a fresh
UUIDv4 incarnation and refuses a supplied one. A repeat of the same home and transaction after rollback
gets a new incarnation. Append, seal, read and verification match all three values, even when the member
digest agrees. The incarnation has no ordering or routing meaning. Member revisions remain the actual
Subject versions. Reverse lookup orders by transaction UUID and returns the stored incarnation for each
match. Restore the native row, [History associations](../../access/history-contract.md#bind-the-semantic-source-set)
and purge inventory together, preserving those UUIDs. Reissuing an incarnation invalidates outstanding
references. Erasure still addresses the set and each member by their own retained record keys.

The original 512 submitted-fact, current-fact, term, byte and snak bounds remain binding. A set has at
most 512 actual source units. Old/current versions share a unit only when
that unit is the same actual contribution/document reference or term field/language. Distinct
document references count separately; the existing snak bounds do not raise the source-member cap. Append rejects a genuinely larger
set. There is no repeated declaration, truncated vector or raised sixteen-reference history limit.
Native membership is relational and indexed in both set and member directions. Seal validates exact
native revisions and computes the canonical digest in PostgreSQL; the executor callback and deferred
commit constraint reject an unsealed, mismatched or incomplete native writer attempt. That callback is
registered work, so a command that begins a set emits a domain event rather than `noEffect`. Committed
heads and members are immutable. Rollback exposes no set.

Append groups by the full unit key for the 512-unit and two-version limits. Only the full Source key
needs a stored hash, for collision-checked membership and inverse lookup. Seal reads this command’s
members once and groups them by original version. For each contribution the exact candidate precedes
the asserted compact Fact at that revision. Every supplied document must belong to that body, including
qualifiers and reference parts. A whole contribution must also contain every such document. A point
alone claims only the referenced document. Term versions require a native Fact from the matching
field, language and revision. The digest still covers every stored Source key in byte order. The deferred
Fact and candidate checks independently reject omitted sources.

On the native rollback comparison `mxnzh0ua-0c8d72f3`, both orders reduced median append WAL for a
three-member Book from 22 records to 19 (2,934 to 2,475 bytes). The compact512 shape used 3,133–3,136
records versus 3,661–3,662, and seal used 4,027 shared-buffer hits versus 5,547–5,549. The ordered
comparisons reused the same persisted native versions and checked the exact digest and membership after
each seal. The three-member Book’s combined append and seal times changed direction on reversal. These
measurements cover SQL work inside a transaction. They establish no reduction in request latency or
serialization retries.

Accounts owns the mutually exclusive `declareCommandRecordSourceSet(tx,set)` declaration and its
association with each real generated HistoryLocator. The Source producer provides the transaction-local
building locator before seal; Accounts must defer sealed digest verification until the native command
commits. The producer calls the actual Accounts declaration port directly. Source owns no history SQL
or serializer initializer. Context and Zone keep the existing small port.

Indexed member lookup pages only known native sets. Its end frontier says nothing about prior producer
coverage, permissions, purge eligibility, historical completeness or a final acknowledgement. Reads use
one live native home and release it before any foreign history read. Set metadata enters the existing
Semantic all-role erasure inventory and minimizer; only the immutable technical keys needed to resolve
ownership survive, with no account attribution or copied content body in the native set stores.

## Native lifecycle evidence

`readSemanticLifecycle(client,{target,accountId,nativeT})` is trusted internal metadata, never a permission
proof or an HTTP surface. The caller owns authorization, branded authoritative time and its RR or command
snapshot. The reader opens no connection or transaction, performs no writes, follows no redirects and hydrates
no payload. See [the deletion contract](deletion-authority.md#lifecycle-state-and-attribution)
for its closed shapes and exact pre-IO rejection behavior. Candidate identity reads the native ordinary-record lifecycle when present and otherwise retains its active default. Context evidence
reads its actual state, original deletion window and independent held flag from the native Context identity;
unknown or mismatched locators return null. This metadata still supplies no Access allow decision.

Proposals use the exact revision transaction and partitioned write basis. Compact identity uses its assertion
fact transaction before and after expansion, with ambiguous/missing author evidence yielding null owner.
Community Context ownership uses Access's direct `semantic.context.owner` grant at the original branded T
on the same client; Global has no personal owner. Creator, adopter, provenance and action grants are not owners.

- Touches: candidate PK, exact revision PK for a proposal, and exact `(partition_no,transaction_id)` write basis;
  compact candidates instead use `fact_compact_candidate` with at most two assertion rows from the finite compact
  log (33 entries maximum per slot), sufficient to detect ambiguity. Context uses its PK and, for a community,
  one direct temporal role-grant probe. No subject proposal/revision history scan or property inference.
- Bound: two statements for a candidate (including its lifecycle point), one for Global, two for a community Context; constant point rows and
  statements, logarithmic B-tree blocks in actual history/population. No cost depends on unrelated revisions.
- Growth check: `test/semantic/growth-lifecycle-state.test.ts` measures the native reader at 64/512/4096 actual
  unrelated proposals on the same subject with constant rows/statements and logarithmic blocks. Native
  `lifecycle-state.test.ts` covers original authors, mismatched subject and current owner revocation;
  `lifecycle-input.test.ts` covers only negative pre-IO validation. Access's native `resource-role-held.test.ts`
  separately covers microsecond validity, branded T, direct grants and anchored RR after revocation.
