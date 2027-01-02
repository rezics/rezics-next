# Prepare, compare and activate a Book

[Hosted catalogue API](hosted-chapters.md) · [Author review](../../../../apps/web/src/studio/release.md) ·
[Mounted commands](hosted-publication-preparation-routes.ts) · [Progress types](hosted-publication-preparation-schemas.ts)

## Prepared Book publication

Prepare one immutable draft in bounded steps. A first release stays private until activation.
For a replacement, readers keep the complete prior edition through interruptions, expiry,
failed checks and cancellation.

Send `POST /v1/hostedCatalogues/{id}:prepareRelease` with a caller-generated `stageId`,
`expectedRevisionId`, nullable `expectedPublicationId`, `mode` and optional
[`gamebookEntryId`](hosted-publication.md#gamebook-releases). A 202 response identifies
the retained stage. It pins the selected draft generation and sequence, expected pointers,
mode, initiating account and authentication epoch. The stage lives 24 hours from
native command time. Use the catalogue route for stage, batch, step and revision IDs.
The initiating account may live on another route.

Use `POST /v1/hostedCatalogues/{id}/publicationPreparations/{stageId}` with the following
suffixes. Each accepted command returns 200. Send `{}` where no operand is listed.
Keep each command’s exact body and `Idempotency-Key` until acknowledged.

| Suffix | Action |
| --- | --- |
| `:appendSelectionBatch` | In `selection` mode, submit `batchId` and 1–1,024 `occurrenceIds` per batch. Include every ancestor explicitly. Supply `expectedInputCount` when adding to a reviewed selection. |
| `:freezeSelection` | Close input at the required decimal `expectedInputCount`. A deliberately frozen empty selection means withdrawal. |
| `:advance` | Submit a new `stepId` per step. Continue through source and candidate phases until `candidate.coverageComplete`. |
| `:progress` | Inspect counts, source binding and candidate. While collecting, pass up to 20 distinct `checkOccurrenceIds` to receive only the corresponding `savedOccurrenceIds`. |
| `:seal` | Finish a fully covered candidate. Check `candidateReady` before review or activation. |
| `:cancel` | End preparation without changing a publication already committed. |

`whole` mode starts directly with traversal. It needs no imported selection. There is no
aggregate batch limit. Read stage counters in [progress](hosted-publication-preparation.ts)
as decimal strings. A stage marked `sealed` can still have an unfinished candidate. Even
`candidateReady` leaves the public pointer unchanged.

The [1,024-ID batch limit](hosted-publication-staging-model.ts) bounds input persistence.
In an isolated 40-sample interleaved comparison on fresh empty selection stages, doubling
512 IDs to 1,024 increased append-through-commit P95 from 11.84 to 14.03 ms. At 2,048 it
reached 29.22 ms. These figures exclude settlement, candidate building and activation.
[Staging cases](../../test/content/hosted-publication-staging.test.ts) cover input beyond
the direct limit, rollback and source order.

A visible page can recover saved choices through bounded identity-index probes under the admitted
stage lock. Progress does not enumerate input or advance the stage. Input is append-only. A guarded
append and every freeze compare the reviewed count under that lock before new work. If the count
changed, read fresh progress and review the selection. Exact replay still returns its original receipt.

## Build and seal

1. [Staging](hosted-publication-staging.ts) reads at most 20 source rows plus bounded
   lookahead per step. Walk whole input to raw exhaustion. For a selection, settle IDs through
   indexed points. Reject duplicate or unknown inputs and verify explicit ancestor closure.
   Order by immutable source rank, independently of upload order. A repeated target under
   distinct occurrences is valid.
2. Release the read connection before checking each distinct target. Retain exact source,
   revision, digest, author and licence. Under the stage lock, compare owner, pinned source,
   phase, frontier and exact page. Commit observations, counts, changes and new frontier
   together. A redacted title or unavailable target can fail the stage.
3. Complete any [Gamebook check](hosted-gamebook-staging.ts) and the
   [language pass](hosted-publication-language-targets.ts). Every live binding belongs to
   the selected chapter. Include alternatives in the distinct target count. Ordinary
   attachment work reads metadata only.
4. Seal the source after coverage, closure, order and holds are proved. Bind owner epoch,
   input version, immutable source and expiry. [Build one private generation](hosted-version-release-candidate.ts)
   in source order, at most 20 placements per step. Densify selected sibling positions.
   Preserve exact body pins. Seal only the complete root and count commitment against that
   source. Keep indexed workspace proportional to input and total work within `O(N log N)`.
   Avoid rescanning or sorting the growing prefix.

For an original Book, each fresh [candidate page](hosted-version-release-candidate.ts)
also groups its canonical pins for the [private estimate](manuscript-store.md#published-estimates).
The progress field `candidate.chapterCount` still describes chapter placements. Ten placements
of one document add ten uses and contribute at most one chapter to the reader’s estimate.
The authority pass includes alternatives and collapses repeated targets, so it cannot recover
these use counts.

Lock an existing stage before the catalogue, including on repeated start. Serialize initial
creation at the catalogue. Fresh append, freeze, source steps and seal compare the pinned
draft and publication before changing their respective frontiers. Progress can describe an
older stage after pointer movement. It must never relabel it with a newer source.

Always check current edit authority and stage owner before receipt replay. The command receipt
returns the acknowledged response. On a miss, honor exact retained batch and step identities
before moving a frontier. A routed step ID addresses its original `result_checkpoint` even
after a phase transition. Reject a foreign step before processing any page. A genuine zero-row
step can persist a transition or failure. Emit preparation-changed for actual changes, including
a persisted expiry, once. Replayed steps, unchanged progress and repeated terminal cancellation
add no event.

## Compare before activation

Use `GET /v1/hostedCatalogues/{id}/publicationPreparations/{stageId}/comparison` with
`candidateGenerationId`, `expectedPublicationId` when a prior release exists and optional
`cursor`. [Comparison](hosted-publication-comparison.ts) checks edit authority, initiating
account epoch, live seal, generation and both pinned pointers. Stale review returns 412.

A request loads at most 100 ranked placements in preorder. Read the exact opposite ranks,
occurrences and parent parts in batches. Match by occurrence ID. The `outline` array reports
added or removed placements, renamed parts and changed parents or positions. Each visible
side carries a zero-based position including parts, a title and the parent ID and title
(null at the root). Withhold both sides when the canonical chapter target loses admission.
The separate `items` array handles chapter-language changes. A matching canonical pin and
title without language bindings can skip body comparison even on a move. Each candidate has its own [generation](hosted-version-release-candidate.ts).
Matching node IDs, counts and heights in the [sequence](versioned-outline-sequence.ts) do not establish
equality of descendant pins, titles or language bindings. Both passes still read every rank.
Examine up to 20 changed placements, other chapters and language keys combined
plus bounded lookahead. Follow `nextCursor` even on an unchanged page. The sealed checkpoint
retains the side, preorder rank and last language key for the remaining life of this preparation
(at most 24 hours). [Studio](../../../../apps/web/src/studio/release.md#prepared-book-release-activation)
can retain this opaque position on the device. The read stores no server-side progress.
Every continuation rechecks the live stage, source and previous publication.
Ordinary reader cursors still expire after 15 minutes. The candidate pass reports
additions and replacements. The previous pass finds removals. Match occurrence and language,
using null for a canonical body with no declared language. A changed target, title or default
role counts as replacement. If either side loses admission, withhold both sides and the
language. Comparison reads no bodies and proves no activation rights.

## Activate a candidate

Use the same stage path and empty POST body. Native progress carries the pass and candidate
IDs, checked and total counts, `restartRequired` and a nullable `publicationId`.

1. `:startActivation` verifies the sealed snapshot and starts or returns the retained pass.
   [Capture all 4,096 authority homes](../database/publication-authority.ts) before observing
   targets. Generations and epochs track changes in authority. The ordinary partition log
   position cannot replace them.
2. `:advanceActivation` checks up to 20 distinct targets, counting the published opening
   in the first page. Deduct any exact overlap with a selected Post. Seek by byte-ordered
   `book/<catalogueId>` or `thread/<threadId>`, document or Post, revision and digest. Use
   the first selected occurrence for each exact key. Observe outside the writer checkout,
   then validate the same pass, candidate, opening, cursor and complete page under lock.
   Record the homes reached by [current eligibility checks](hosted-publication-point-eligibility.ts).
   Continue while `checking`. A `ready` pass still needs confirmation.
3. `:activate` checks complete coverage including the catalogue home, locks proved homes in
   ascending order and then locks the catalogue. A changed draft or public pointer returns
   412. A changed authority vector with current pointers returns `restart`. Use an explicit
   `:advanceActivation` to reset the pass against a fresh vector and reuse the same candidate.
4. With matching authority, recheck the exact opening. Hold the locks through descriptor,
   language selection, pointer change, receipt, publication event and commit. The final
   transaction performs no chapter reads, candidate rebuild or foreign checkout. Only
   `activated` supplies a publication ID.
5. In that same commit, [install the original estimate](hosted-manuscript-estimate-activate.sql)
   only for the matching generation, final sequence and full canonical occurrence count.
   Missing coverage clears the previous summary. Retrying an authority pass leaves the built
   estimate private. Replaying an activation cannot reinstall a superseded estimate.

[Activation](hosted-publication-activation.ts) locks the stage before activation and candidate
work, as cleanup does. Both stage and candidate must be sealed. PostgreSQL compares the stage
deadline to native command time. Equality is expired even before collection. Cancellation
committed first prevents selection. Activation committed first survives cancellation.
An authorized exact receipt replays before lifecycle checks and cannot move the pointer again.

An absent locator or unavailable stage can return 404. Author denial can return 403.
For 412 `catalogue_not_public` or `chapter_not_eligible`, inspect opening visibility and exact
[consent](hosted-source-access.md#private-to-public-boundary) before retrying. A stale draft
or publication requires fresh review. Use a new key for changed intent. An authority pass or
restart emits activation-changed on progress. Only the first commit emits publication-activated.

## Release-candidate disposition and acceptance

Prove two different failures. Revoking a cross-home consent after seal must prevent unsafe
activation. Revoking it after activation must withhold that chapter even at an older link.
[Access invalidators](../access/publishing-contract.md#fixed-home-book-publication-authority)
include early account erasure and grants. Exact Post restriction and reversal also advance
the Post security revision and source-home epoch. A later reader refusal alone cannot prove
that the candidate qualified when committed.

Use [currentness](../../test/content/hosted-publication-activation-currentness.test.ts),
[HTTP activation](../../test/content/hosted-publication-activation-http.test.ts) and
[language selection](../../test/content/hosted-chapter-languages.test.ts) for native behavior.
The separate [large serial acceptance](../../../../docs/areas/content/books.md#release-a-large-serial)
covers growth, independent pools, interrupted pages, readback and Studio.

## Hosted publication retention

[Hourly collection](hosted-publication-retention.ts) runs up to 16 segments. Each adopts
at most 100 stage keys, examines up to 100 due keys and advances one cleanup step of at most
100 rows. The sweep can examine up to 3,200 keys during adoption and delete at most 1,600
cleanup payload rows. New stages enter the pending index transactionally.

An immutable publication revision permanently retains its candidate generation. Its insert
resolves at most one checkpoint by route, catalogue and generation, removes that stage’s
pending key and cascades to at most one issue. This commits with publication and rolls back
with any failed pointer change. Replacing a public selection preserves the old revision and
its pin. There is no unpin operation or recurring cleanup for that generation.

[Adoption](hosted-publication-retention-adopt.sql) seeks by route, catalogue and stage.
It skips completed cleanup and permanent pins. [Due work](hosted-publication-retention-due.sql)
seeks by availability, route, catalogue and stage and requires both availability and stage
expiry by the cutoff. Both pages probe at most one revision per live candidate by the indexed
route, catalogue and generation prefix. A stale pending key for a permanent pin is removed
with its issue without consuming a cleanup step. Neither path scans retained revisions.

A temporary hold or recognized cleanup conflict [defers](hosted-publication-retention-defer.sql)
a still-pending key for one hour after the sweep cutoff. An issue exists only for a pending key.
A `NOWAIT` stage lock failure (`55P03`) rolls back to the row savepoint, preserves availability
and allows later keys to proceed. Resume at the retained frontier. A DBOS retry reuses
`<workflowID>:retention:<segment>` and the owner-bound step identity.

[Unsealed cleanup](hosted-publication-staging-cleanup.ts) shares one row budget across
language rows, candidates, inputs and targets of cancelled, expired or failed stages. Retain
the full target key for replay. [Sealed reclamation](hosted-title-lifecycle.md#cancelled-sealed-book-candidate-reclamation)
requires the terminal claim and original expiry. The final generation phase drains the
candidate’s manuscript pins and private summary within the remaining row budget before
deleting the generation. Preserve published generations and namespaces,
stage records and receipts. [Retention cases](../../test/content/hosted-publication-retention.test.ts)
cover a completed prefix, pins, interruption and replay.
