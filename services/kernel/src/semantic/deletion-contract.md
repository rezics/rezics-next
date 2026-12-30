# Semantic deletion contract

Apply [record deletion](../../../../docs/capabilities/accounts/deletion.md) and the [first public scope](../../../../docs/products/scope.md).
An owner deletion, a moderation takedown and account erasure have distinct authority and consequences.
[Account closure](account-erasure-contract.md) has no 30-day grace period. Content owns authored bodies,
media and source fences. Access owns the account barrier.

- For **delete or restore**, check [lifecycle state and authority](docs/deletion-authority.md) against
  the current principal and the original record.
- For **recovery**, use [Trash](../../../../docs/capabilities/accounts/deletion.md#personal-trash-and-platform-retention).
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
- Preserve immutable decisions, facts, revisions, authored bodies and attribution according to their
  disclosure rules. Terminal account minimization has separate authority and exact ownership evidence.

## Required observable lifecycle

Ordinary owner deletion marks the contribution or community Context deleted at domain command time T. Store
its origin and original deletion time, 30-day expiry, stable tombstone and a monotonically increasing security
state. An idempotent retry cannot restart that window. Every reader, disclosure reference, search hydration,
link page, graph, summary and live count must suppress the payload immediately, even with consumers paused.
Tombstones expose identifiers/types and permitted nonpersonal structure, never the old body or author profile.
Stored historical/aggregate counters may survive; a public count of live items must exclude unavailable items.

The withdrawal transaction registers a reference for the original contributor or current Context
owner. Restore consumes that exact reference while it is eligible. A manual clear ends eligibility
immediately. At the 720-hour boundary the item moves to platform custody even with workers stopped.
Staff return creates a fresh recovery window. Restoring a proposal requires current original-revision
authority and Global proposal authority. It cannot displace a later selection, undo an editorial verdict,
lift a source fence or expose a withheld field. Context suppression applies at selection and disclosure
without scanning every Subject.

Terminal account confirmation immediately fences owner reads and writes; account erasure is final. This fence
does not wait for payload cleanup and cannot be reversed through an individual record's thirty-day restore.
A valid suspended bearer receives `403 account_suspended`, including on otherwise public reads. Only missing,
invalid or revoked credentials receive 401 where authentication is required; suspension never falls back to
anonymous authority. These outcomes follow the existing Access and account owner contracts.

## Executable surfaces and native adapter

| Route or requirement                                         | Action and anchor                                                                                                    | Result                                                                                                                       |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `DELETE /v1/subjects/:id/candidates/:candidate`              | `statement:delete`, original write-revision resource and native author evidence                                      | 200 tombstone; stranger 403; never deletes subject                                                                           |
| `POST /v1/subjects/:id/candidates/:candidate:restoreDeleted` | `statement:restore`, original write-revision resource, native author evidence and current Global `statement:propose` | 200 availability restored or 409 expired; separate from moderation restore                                                   |
| `DELETE /v1/contexts/:id` / `POST /v1/contexts/:id:restore`  | `context:delete` / `context:restore`, current resource owner, community only                                         | 200; reads 404 during deletion; Global 403                                                                                   |
| Candidate `:takedown` and `:restore`                         | `moderation:takedown` on Global                                                                                      | Whole-candidate moderation is mounted. Field-only suppression still needs the coverage below.                                |

The private withdrawn-proposal directory and Context directory use the current ticket deadline.
Each entry rechecks the current native subject, source and owner. The account Trash also covers
compact assertions. Public selection, editorial decision history and ordinary recovery are independent.

## Ordinary owner-issued purge authority

There is no ordinary purge authority. The [authority boundary](record-purge-authority.ts) rejects
issuance, revalidation and locked retries. The Semantic scheduler and shared History worker never
select expired records for destruction. Preserve the native history custody bindings required for
terminal privacy work. A takedown or a cleared recovery ticket cannot be used to release those bindings.
