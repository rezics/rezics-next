# Semantic deletion contract

Apply [record deletion](../../../../docs/capabilities/accounts/deletion.md) and the [first public scope](../../../../docs/products/scope.md).
An owner deletion, a moderation takedown and account erasure have distinct authority and consequences.
[Account closure](account-erasure-contract.md) has no 30-day grace period. Content owns authored bodies,
media and source fences. Access owns the account barrier.

- For **delete or restore**, check [lifecycle state and authority](docs/deletion-authority.md) against
  the current principal and the original record.
- For **purge**, follow [owner-issued authority](#ordinary-owner-issued-purge-authority), hold
  precedence and [retention](docs/lifecycle.md).
- For **partial disclosure**, see [requirements and outstanding checks](docs/deletion-disclosure.md).
  Whole-candidate moderation cannot establish field-level suppression.

## Records and authority

| Actual record                                                                     | Ownership evidence and required disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `semantic.subject`, identity facts, definition releases and activation identities | Communal catalogue authority, not private property of the creating account. Do not grant subject/release deletion from creation attribution alone. Preserve types, IDs, nonpersonal relations and release meanings. Personal fields still require targeted minimization under legal order or applicable erasure.                                                                                                                                                                                                   |
| `semantic.candidate`, compact statement facts, proposals and their revisions      | A contribution can be account-owned. Resolve `revision.recorded_transaction_id` to `editorial.write_basis` by partition and transaction; `principal_kind/principal_id` identifies the actor. `revision.source` is provenance, not universally an owner: `accountSource` is null unless the derived account agent participates. Provider contributions have provider provenance and must retain source-fence authority. Do not infer ownership from subject creator, adopter, target, or a null source.             |
| Acceptances, adoptions, retractions, hidden-candidate and moderation decisions    | Editorial decision identities survive. Delete suppresses a candidate independently of these decisions. Restore re-evaluates the current acceptance/adoption, Context state, target consent, source fence and moderation. It never rewinds an adoption head or creates an old decision under a reused revision ID.                                                                                                                                                                                                  |
| Community Context                                                                 | `createContext` calls `initializeResourceGrants` with type `semantic.context` and the creator. The resource owner role is authoritative; creator history alone does not supersede a later grant/transfer. The existing `semantic.context.owner` role must also include `context:delete` and `context:restore`; no creator-only lifecycle role is introduced. This integration is required, not implemented by this specification. Global is seeded communal authority and cannot be deleted as a personal Context. |
| Account-agent names and links                                                     | `account_agent_subject` maps account, derived agent and verified survivor. `ensureAccountAgent(name:null)` already erases all derived labels in place and emits an ID-only identity event. This is an explicit field clear, not a new whole-record delete. Verification preserves the survivor's communal labels. Account erasure must clear personal labels and de-identify retained public attribution without erasing catalogue survivor identity.                                                              |
| Private `sourceOrConsent` assertions                                              | `statement_disclosure.account_id` and the current target account link establish consent authority. Only the target owner can disclose/retract; sourced third-party claims are not owned by their target. Private assertions and personal linkage require automatic payload cleanup, not indefinite immutable history.                                                                                                                                                                                              |
| Authored documents/media                                                          | Semantic holds IDs/digests/language, Content holds body/licence/acting account. Submit exact locators and obtain cleanup custody through Content's existing surface. Never duplicate or SQL-delete Content's store.                                                                                                                                                                                                                                                                                                |

Stable deleted account IDs may remain in de-identified attribution as Access explicitly permits. Names, handles,
profile snapshots and private target relationships may not. Unknown/current release types require classification
by stored payload and real ownership, not a whitelist of currently bundled type names. Existing software-agent
kind rejection and the special name-erasure trigger must remain unchanged.

## Current disclosure

- Subject hide/takedown/restore changes visibility/security revision, retains data and decisions, and hides
  ordinary reads. Candidate hide/takedown/restore uses `hidden_candidate` and slot recomputation. Native tests
  `visibility.test.ts` and `statement-visibility.test.ts` establish that narrower behavior, not deletion coverage.
- `validateModerationBody` accepts a free-text notice scope but does not apply a machine-addressed field mask.
  Hiding an entire candidate is insufficient when only its value is covered and its references remain publishable.
- Disclosure retraction is terminal, applies to the special consent assertion and emits a revision; it is not
  an ordinary owner's 30-day deletion/restore route. Bulk source retraction preserves provenance/references and
  removes a current source claim; it is not proof that personal payload has been purged.
- Source-fence reads already withhold imported subject/candidate/search entries at source read. Native imported
  field tests establish this; retain those guards. A projection event alone does not establish immediate revocation.
- Check current lifecycle, visibility, consent and native source fences before Content, Search or the
  [Subject page feed](http/subject-pages.ts) discloses a reference, field or label. Pausing projection
  must not expose an old candidate.
- Immutable fact/revision/moderation guards preserve history, with a narrow derived-agent-label delete exception.
  They currently also obstruct required personal-payload removal. Split immutable identity/decision from erasable
  payload; do not remove guards wholesale or preserve a deleted body in revision/provenance/notice/receipt/outbox.
- [Record retention](retention.ts) and [maintenance](retention-work.ts) minimize identified payload
  fragments. Deleting terminal workflow history by age cannot establish legal-hold or erasure coverage.

## Required observable lifecycle

Ordinary owner deletion marks the contribution or community Context deleted at domain command time T. Store
its origin and original deletion time, 30-day expiry, stable tombstone and a monotonically increasing security
state. An idempotent retry cannot restart that window. Every reader, disclosure reference, search hydration,
link page, graph, summary and live count must suppress the payload immediately, even with consumers paused.
Tombstones expose identifiers/types and permitted nonpersonal structure, never the old body or author profile.
Stored historical/aggregate counters may survive; a public count of live items must exclude unavailable items.

Within T + 30 days the current owner may restore payload availability. At exactly the deadline restoration
fails with conflict. Restore is a new operation, not reuse of the original revision. Current adoption remains
untouched; a replaced old candidate stays unselected. Current takedown, source fence, rejected acceptance,
private disclosure and deleted Context continue to withhold it. Context deletion must suppress its overlay at
selection/visibility points without scanning every subject that has ever used that Context.

Automatic work removes only personal/private fragments at expiry without platform authorization. A held key
is examined and checkpointed, never counted as purged; releasing the hold makes it eligible again. Held keys
must not disappear forever behind a forward-only checkpoint. Takedown alone creates no purge eligibility;
its retained payload can be restored after 60 days or longer. A legal order uses the separate platform purge
route, identifies its order, and records the decision without copying the covered material into the notice.
Early privacy purge also requires the platform action, and cannot destroy a taken-down field.
Only `reason: legal_order` through the platform route can remove retained takedown evidence; an active legal hold
still suspends removal, including legal-order work. An ordinary DELETE never accepts destructive semantics.

Each retention step caps source keys **before** eligibility/hold filters, then caps fragments for large histories.
Commit progress and removal atomically in one authoritative partition. Persist original deletion window,
fragment position, hold recheck state and a page receipt. Crash before commit changes nothing; replay after commit
returns the same receipt and cannot increment counts twice. A restarted adapter continues without an account-sized
transaction. Keep candidate/revision/decision identities and nonpersonal skeleton unless that skeleton is itself
private (for example an unsourced private pen-name linkage). Account tombstoning is terminal under Access;
only owned record deletion has the restoration window. Retained public contributions are de-identified; private
ones enter bounded durable purge at the injected account confirmation time, with no account grace period. No new privacy permission engine or account deletion barrier is introduced.

Terminal account confirmation immediately fences owner reads and writes; account erasure is final. This fence
does not wait for payload cleanup and cannot be reversed through an individual record's thirty-day restore.
A valid suspended bearer receives `403 account_suspended`, including on otherwise public reads. Only missing,
invalid or revoked credentials receive 401 where authentication is required; suspension never falls back to
anonymous authority. These outcomes follow the existing Access and account owner contracts.

## Executable surfaces and native adapter

The independent native test files use the migrated database, native HTTP creation/proposal/editorial commands, `createRealAccess`,
the injected domain clock, existing projection and shared `checkGrowth` capture. They do not prefill lifecycle truth
with SQL, skip scenarios, import nonexistent files, or substitute a fake job. SQL reads inspect evidence; the
existing receipt-fault trigger tests rollback and is removed in `finally`. It installs no lifecycle state.

| Route or requirement                                         | Action and anchor                                                                                                    | Result                                                                                                                       |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `DELETE /v1/subjects/:id/candidates/:candidate`              | `statement:delete`, original write-revision resource and native author evidence                                      | 200 tombstone; stranger 403; never deletes subject                                                                           |
| `POST /v1/subjects/:id/candidates/:candidate:restoreDeleted` | `statement:restore`, original write-revision resource, native author evidence and current Global `statement:propose` | 200 availability restored or 409 expired; separate from moderation restore                                                   |
| `DELETE /v1/contexts/:id` / `POST /v1/contexts/:id:restore`  | `context:delete` / `context:restore`, current resource owner, community only                                         | 200; reads 404 during deletion; Global 403                                                                                   |
| Candidate `:takedown` and `:restore`                         | `moderation:takedown` on Global                                                                                      | Whole-candidate moderation is mounted. Field-only suppression still needs the coverage below.                                |
| Required candidate `:purge` (unmounted)                      | `semantic:purge`, platform resource grant via existing Access anchoring                                              | Explicit `reason: early` (409 for taken-down data) or `reason: legal_order` with order reference; holds remain authoritative |
| Required candidate `:hold` (unmounted)                       | `semantic:hold`, platform authority                                                                                  | `{held,reason}` persists/revokes hold; never ordinary owner deletion                                                         |

`GET /v1/accounts/:accountId/catalogue/withdrawn-proposals` is a bearer-only, private account read. The caller and
route account must match. A page seeks at most 21 live locator keys under the account prefix and rechecks current
Subject read authority, original proposal authorship and exact lifecycle disclosure for at most 20. An opaque
owner-bound cursor continues from the last examined key, including when a page contains concealed records.
The directory stores proposal locators and deadlines alongside the exact native lifecycle. Restore, purge and
account erasure remove their corresponding locator. The directory provides no restore authority.

`semanticRetention(pool,{clock}).step({partition,limit,key})` is the required small native adapter surface for tests
and the maintenance scheduler, not a public HTTP worker route. It returns `{examined,purged,checkpoint,done}` from
committed evidence; counts are source keys, not total fragments or invented progress. Limit bounds examined keys;
a fragment continuation may leave a key unfinished. Repeating the key after recreating the adapter must return
the committed result. [Retention maintenance](retention-work.ts) calls the native adapter.
[Account work](account-erasure-contract.md) consumes `com.rezics.access.account-tombstoned.v1` and
requires exact account-to-owned-key locators.

Use existing `SUBJECT_REVISED`, security/link events and Context-created authority where applicable; add
`com.rezics.semantic.record.deleted.v1`, `.restored.v1`, `.purged.v1` and `.hold-changed.v1` only for lifecycle
identities, times and decisions. No body in their payloads. Search and Content disclosure must consult current
availability regardless of delivery. Shared receipt/outbox cleanup needs exact native custody locators and
owner retention hooks, not broad JSON scans in production. Test-wide JSON evidence scans are not a job design.

## Ordinary owner-issued purge authority

Native `record-purge-authority.ts` binds `RecordPurgeReference` to `subjectId`, `candidateId`, original `revision`, optional exact `documentId` and `deletionGeneration`. `NativeRecordPurgeReference` adds exactly `{kind:'context',contextId,deletionGeneration}` or `{kind:'zone',zoneId,deletionGeneration}` for native rows/versions; resource links, including Realm/Space removal, confer no Context lifecycle or purge authority. Opaque authority stays in a private identity registry, never JSON or workflow payloads.

`prepareRecordPurgeAuthority({pool,clock?},reference,{deadline})` verifies committed ordinary deletion; `readRecordPurgeAuthoritySource` revalidates after source-home release; `lockRecordPurgeAuthoritySource(tx,authority)` locks current source in the consuming command. Reads return source version, deletion transaction/time and expiry; only stale/ineligible lifecycle returns null. Missing commit or changed/unavailable home errors. Hold, restore, generation and takedown serialize before removal. No early, legal-order or account-erasure authority applies. The [Zones contract](../../../../docs/capabilities/zones/lifecycle.md#deletion-restoration-withholding-and-durable-cleanup) owns its branch operand/CAS; Content order scope, Access grants and History closure remain pending.

Content alone implements `purgeAuthoredFieldForDeletedRecord(tx,authority)` and exact body/binding validation.
Accounts owns preparation and minimization in the [History purge adapter](../history/adapters/record-purge.ts)
and actual receiving and consumer closure. Resource
retention supplies the same native authority to that port after releasing the source checkout. Accounts' native
resource history mapping remains its dependency; an unsupported adapter cannot certify shared completion.

`record-purge-custody.ts` implements source-owned durable holds and receiving roots. Preparation commits a
hold while locking native source eligibility, releases the checkout, rereads committed source provenance, then
accepts immutable custody at the target home. Source hold, restore, takedown, generation and native payload
writers serialize on that source gate until actual receiver completion. There is no lease or timeout release.
Receiver lock revalidates its committed accepted binding and current epoch in the effect transaction; completion
uses the native command callback and a deferred same-command basis/position proof. Release verifies that exact
committed target completion before changing the source hold. Restart retains native locators and reissues handles.
A Source-owned trigger on the native partition incarnation fields refuses source-home fencing/movement while
any durable receiving hold is outstanding. Ordinary command position updates remain available. Moved/unproven
receiving homes remain errors or pending; transfer cannot discard holds or change source eligibility. Receiving transfer is not inferred from absence.

Original Context creation/lifecycle/extension and Zone commands declare only their actual resource roots once,
before history serialization, through `declareCommandRecordSources`, under its existing maximum of 16. Source
birth has no deletion generation. Their source-owned command enrollment records native committed positions.
The bounded inventory cut covers those finite writer references and the exact source generation/version and
owner epoch only. A new owner epoch restarts enumeration and invalidates the old cut.
Older unconverted births/writers stay pending; current roles, known artifact EOF and JSON scans cannot seal them.
This cut supplies no historical artifact completeness, consumer closure, account-family proof or erasure ACK.
Custody and inventory use retained progress under the existing WorkModule and deadlines, with at most four
command references examined per page and no additional scheduling or native resource allowance.
Local progress is distinct from completion and missing implementations explicitly fail unavailable. These seams do
not replace the original native physical absence, exact custody, growth or rollback outcomes above.
