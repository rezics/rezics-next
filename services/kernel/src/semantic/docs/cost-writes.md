# Document, bulk and source-fence costs

[Kernel Semantic](../README.md)

Use the [shared notation and operation bounds](cost-model.md) when composing these costs.

## Authored documents

Single-subject creation and statement proposals accept document values as
`{ document, licence, language }`: a Text or Blocks snapshot, an SPDX licence or
`LicenseRef-` identifier, and a BCP 47 language tag. Validation happens before the
command. Media values remain `unsupported`, including qualifiers and references.
The bulk `summary` field group accepts every `document` property with source
evidence and rights, including how-to instructions. Text and Blocks snapshots
share the existing content append path. Document validation and exact quantity
bounds add no SQL statements.

The containing statement allocates the candidate and revision before content's
`appendAuthoredField` runs in the same transaction. Creation uses its compact
statement ID at revision 1. Semantic stores only `{ language, document: id, digest }`;
content keeps the body, licence and command's acting account. Each append emits
`com.rezics.content.authored-field.created.v1`. Qualifier and reference documents
share their containing candidate. Disclosure follows that candidate's visibility.
Install hooks return replacement values and facts are written from copies, so a
later identity-terminal drain retry cannot replace a request snapshot with a stored
document ID. Subject create is one identity-terminal attempt: SQL serialization
contention is unavailable rather than an executor retry. A failed append or later
write rolls back the entire command.

The append adds one exact insert per document with at most 2 MiB of canonical
bytes; there is no history scan or cleanup command. The API and retry checks are
in `test/semantic/authored-documents.test.ts`.

## Sourced bulk write

- Proposal install hooks return replacement values and never mutate command input.
- Touches: One `readFences` statement per source-tuple partition (at most 100 tuples) before the receipt and before deduplication; one anchored media reference probe per cover; each command then pays its single-request cost plus one document insert or one media claim by key. Same-partition fence reads run inside the command. Grow N; fix the command count at the batch cap.
- Bound: O(A × log N) for A executed command attempts at a fixed batch of at most 100 commands. `runCommand` retries contention with fresh admission until the original request deadline; it has no fixed attempt-count ceiling. The fixed native fixture derives its successful work from 48 changes, 48 fresh-key noEffect duplicates and four replays, then conditionally charges up to 23 data statements for each retained failed statement (admission, receipt, changed body, one document insert or media claim, and fence). Inclusive measured rows, blocks and statements retain aborted work and the failed-statement ledger; the series rule checks established growth of whole batches without subtracting retries. Native plans assert full route-and-subject index conditions and bounded link rows. No path grows with N, U×t or M beyond index depth.
- Growth check: `test/semantic/growth-sourced-writes.test.ts`: `a sourced bulk write at a fixed batch has constant rows and statements as subjects, documents and fences grow`, scales `[1, 4, 16]`; fixed-fixture checks in `test/semantic/imported-fields.test.ts`: `a cover proposal claims an available cover media object in its own transaction` and `an unchanged summary refresh appends no document`; facts Core retry `test/semantic/bulk-no-effect.test.ts`: `a facts proposal retries native contention and lands once under the original key`; RFC9457 pin `test/semantic/batch-write-diagnostics.test.ts`.

A [reviewed game alias](../reviewed-game-claim.ts) uses the same unique tuple index as
ordinary imports. The primary row owns the local Subject foreign key. Only the secondary row
stores the cross-home game UUID and peer key. The command writes one tuple on its own home,
then emits an import-bound event without creating another Subject. A fresh binding requires
`subject:merge` and `subject_identity` admission. The ordinary direct claim path performs no
peer lookup. Secondary reads check one primary tuple, both source fences, partition coverage,
one visible unreplaced game and two exact Global identifier slots in one transaction. Up to
32 selected candidates per slot are inspected. Missing, concealed, conflicting or withdrawn
evidence stops new resolution. No title scan or catalogue-wide identifier search is needed.
See [operator steps](../../../../importer/docs/graph.md#bind-two-reviewed-game-identifiers).

A serializable `40001` at the native `external_claim` insert is an imported identity-claim race. `batchCommand` create uses `runIdentityTerminalCommand` because `writeSubject` admits identity-terminal capture; a unique, lock, or serialization conflict at that exact insert rolls back and makes at most one fresh terminal command attempt with the same receipt identity, current authorization and original deadline. The retry re-reads the claim and resolves through the normal no-effect path when another command won. Propose and retract use `runCommand`, which retries contention until the original request deadline with the same actor, capabilities and receipt key. Candidate, revision and receipt uniqueness races become 40001 for that Core retry. Other create contention remains unavailable; executor retry policy is unchanged. Bulk create, propose and retract settle a lost commit reply from the original authorized receipt while their request deadline permits. A COMMIT deadline leaves the effect unknown and returns a retryable per-command 503. Exact replay reauthorizes and reads the durable receipt before any new domain work. `http/batch.ts` constructs per-command RFC9457 problems with code, `request_id`, operation, partition and dominant transaction phase; the mounted `http/bulk.ts` route returns them without bodies or credentials. `transaction_retry_exhausted` remains a retryable bulk 503 classification for native one-attempt contention.

A fresh duplicate source resolution returns `noEffect({ status: 200, value })` through `runCommand`. It retains source-fence preparation and current authorization, including finalization, and pays the fixed receipt/fence cost of one receipt lookup and one no-effect partition fence with one receipt insert. It does not advance position or write an outbox or write-basis row. Replay authorizes before looking up the receipt and skips the body and fence.

The [retraction lookup](../bulk-read-proposed-source.sql) returns the candidate's slot, property and
release with its origin. It replaces a separate locator read and probes the first retraction by
route, Subject and candidate. A fresh citation can append history again. Only the first retraction
of a retained relation invokes [withdrawal](../candidate-visibility-publication.ts). It uses the
original release for relation addresses, resolving that release only when the active digest differs.
The same command records the exact candidate, Global Page diff and any withdrawal work before sealing
the source set. Receipt replay skips this work.

An adoption existence probe and a last registered Context seek bound the writer independently of
registration count. A slot with no adoption needs no publication. Otherwise the new Subject revision
and current security revision order one candidate's absence, including a Context-only pin. For D
addresses including filters and C registrations through the captured key, allow D Global and C × D
Context addresses per direction before redirects and retries. [Delivery](../links.ts) pages the
Context work and checks both mirrors. Only live Global transitions change counts. A later retraction
can supersede pending positive work for its own candidate through the committed publication proof.
The [chapter case](../../../test/semantic/bulk-relation-retraction.test.ts) covers stale reads,
independent support, suppressions, both counts, replay and a pending Global adoption.

## Source-fence disclosure

- Read exact tuple keys for candidates the caller could show. [Shared snapshots](../fences.ts) batch up to 100 across verified homes on the same database. Single-home observers keep their own batches.
- Count T probes and `ceil(T / 100)` statements per independently observed group, plus home metadata and transaction controls. No term depends on unrelated Subjects or prior revisions.
- Growth check: `test/semantic/growth-sourced-writes.test.ts`: `source-fence disclosure on a subject view has constant rows and statements as subjects, fences and the subject's history grow`, scales `[1, 4, 16]`; fixed-fixture check in `test/semantic/imported-fields.test.ts`: `a fenced source tuple refuses new contributions and hides existing ones at read`.

Structural value limits bound subject payload blocks B by F for accepted inputs; shared-block growth checks keep payload size fixed.
Default authorization has separately anchored but uncapped evidence fan-out; its costs cannot be proved bounded using subject and definition counts alone.
All writes serialize on their own `core.partition.position` counter, with definitions sharing partition 0; this is a partition-local lock/counter, not a global counter across all subject partitions.
Fact/subject and activation/release joins and foreign keys stay on the same route, while related-label and Access evidence reads cross partitions as separate reads without a cross-partition join or transaction; the in-process release cache affects constants, not the cold lookup bound.
The global Context is inserted once by migration; native Context reads and discovery use that same fixed row.
