# Protecting an original Book

Content owns the opening and every chapter at the author's account route. The opening document ID equals
the catalogue ID. A chapter can have several placements or none. A document decision applies across those
placements. A placement title belongs to the Book structure, separately from the private working title.
These rules cover original manuscript documents. Explicit Post reuse continues through the Post lifecycle.

## Report the source a reader could open

`POST /v1/reports` accepts a manuscript target with `kind` set to `manuscript`, `id` set to the document ID,
a required top-level `revisionId`, and a `manuscript` selector. Both forms require `catalogueId` and the exact
lowercase hex `sha256` in that selector.

- For the opening, supply only those two fields. The selected revision must be the published opening,
  even while the author has a newer private draft.
- For a chapter, also supply `publicationId` and `occurrenceId`, plus `language` for a language alternative.
  The exact released occurrence must bind the document, revision and digest. A different working head does
  not invalidate an otherwise readable release.

Reporting uses Global Context `report:create`, ordinary public disclosure and the existing proof requirement
for anonymous reports. The author's editing grant never qualifies a draft. A retry repeats admission and
checks the public source again on the writer before looking up the receipt. Withdrawing the opening stops
reports against current and historical publications. A report receipt gives the report ID only.

The Global reviewer queue is `GET /v1/catalogue/reports?targetKind=manuscript`. Review requires
`moderation:read_reports`. The exact case checks the original public selection for availability. It omits
the selection, document bytes, title and working head. A whole-document decision actions pending reports
against that document up to its decision time. An exact restriction covers only reports about its revision.
Late projection compares the newest applicable whole and exact decisions with two indexed seeks. A later
unrelated hold cannot take credit for the report. Resolution and reversal preserve a recorded outcome.

## Hide and review

Global `moderation:takedown` permits two commands. Both require a reason and an idempotency key and return
only `securityRevision`. The command locks the exact live document and opening before receipt lookup.

- `POST /v1/manuscript-documents/{id}:takeDown` accepts an optional `expectedRevisionId`. A stale head fails
  with 412. The decision saves the previous visibility. An opening takedown hides the Book, including
  historical chapter reads.
- `POST /v1/manuscript-documents/{id}:restrictRevision` requires `revisionId` and `mode`. A public restriction
  blocks disclosure to readers. A hard restriction also blocks author access to the protected source.
  A hold on the published opening gates public reads across releases even after a private correction.
  A hold on an unrelated historical revision follows that revision. Copying the published version back
  into the draft or withdrawing it preserves the [publication checks](manuscript-store.md#editing-and-visibility).
  A wrong-document revision fails with 404.

The author's decision notice links to `GET /v1/moderation-decisions/{id}`. It can explain the restriction
without granting source text or exposing the reviewer. The author can appeal once within 183 days through
`POST /v1/moderation-decisions/{id}:appeal`. The Global review queue at
`GET /v1/manuscript-documents/{id}/appeals` requires `moderation:read_reports`. A different moderator can
uphold or reverse via `POST /v1/moderation-appeals/{id}:resolve` with current takedown authority. A reversal
restores the saved visibility only for the current whole-document decision, or lifts the single exact hold
belonging to that decision. A prior draft stays private. Independent holds survive. The reviewer’s outcome
and statement are copied at command entry. The same values determine receipt identity and committed effects
across admission and retries.

An active author retains the decision, appeal status and mandatory outcome notice after erasing a document
or its Book. The notice opens the decision with no link to the source. A terminal decision page is author-only.
Reviewers can still resolve a pending appeal through the authorized queue. Reversing a decision on an erased
document or a child of an erased opening records the outcome alone. It leaves the source and holds untouched
and emits no restoration event, even before chapter cleanup finishes. Account erasure closes this access.
The decision and notice readers check the author's active account and credential epoch in the final source
snapshot. Revoking that session withholds the case even if the decision and appeal rows are unchanged.
A Global reviewer uses the reviewer's own current authority independently of the author's session epoch.
Before returning manuscript report evidence, appeals or a reviewer decision, the reader checks the reviewer's
active account, fence and credential epoch on the reviewer's home after the Global permission check.
A catalogue page containing manuscript reports makes this observation once for the entire page. Losing
resolution authority alone keeps a permitted review readable and removes permission to resolve it.

## Erasure and recovery

The author sends `POST /v1/manuscripts/{catalogueId}/documents/{documentId}:erase` with an empty JSON object,
an idempotency key and the quoted current head in `If-Match`. Admission checks the active author, account
fence and catalogue read, revise and erase grants. A stale head fails with 412. A takedown or hard head hold
prevents this command. The committed terminal transition immediately closes disclosure, including history.
The response contains only `securityRevision`. A still-authorized identical replay can recover that receipt.

The erasure worker verifies the exact committed request and rechecks the terminal root and author in each
transaction. A chapter request covers that document alone. An opening request includes every same-author
document in the Book, including unplaced drafts. Each transaction takes at most 25 available revisions from
one document. Revision tombstones lose title, body, digest, licence, subjects and media references.
Repeated delivery can revisit documents safely. Terminal opening disposal redacts private occurrence, index
and language titles in [bounded pages](hosted-title-lifecycle.md#private-title-pages).
Previously public placement labels retained by the structure owner remain subject to current disclosure.

Account deletion runs the manuscript phase after authored items and before Knowledge. A new page requires
the matching Access erasure obligation, closed Content fence and exact pending participant step and cursor.
It also marks documents erased earlier by their author with the account loss flag. The step receipt pins the
continuation across a lost reply and title disposal must finish before advancing past the opening. The
participant checks for documents still awaiting account disposition before acknowledgement. Partial indexes exclude
completed documents and revision payloads.

### Order editors

Swapping adjacent chapters changes only structural coordinates on the author's Book. Existing
placement labels, source identities, versions and languages stay with their occurrences. The editor
supplies no private text or attachment. As in [structural cleanup](hosted-title-lifecycle.md#private-title-pages),
the order survives removal of an account. The actor association belongs to the grant and
[shared command history](../history/adapters/manuscript-editor-consumers.ts). Account erasure
removes the deleted subject's grants and minimizes the copied associations. Terminal Book cleanup
removes both assignments. Removing an editor alone leaves the saved order intact.

### Title contributors

Before editing, a contributor reserves one Book locator on the contributor's home. The Book records just
the visited partition for inverse cleanup. Repeated reservations converge on the same keys. Each edit
rechecks Access after reservation. A reservation alone conveys no access and can cover an abandoned edit.
A new copy holds the contributor through commit. A terminal contributor immediately loses the private
title from disclosure, including history, before cleanup reaches the Book.

After the author's own documents, the manuscript step visits each located Book and clears at most 25
copies per transaction. It keeps the title of the currently published, unrestricted opening without the
contributor ID. Private copies become empty titles. The author's text, licence and references survive.
An old save cannot restore the missing title. Withdrawal can still clear the public selection. The final
Content proof requires an empty contributor locator set. A terminal Book removes the editor role and
disposes its locators after payload cleanup. Missing placement evidence leaves the work pending.

[Membership and assignment regression](../../test/content/manuscript-title.test.ts) and
[contributor erasure regression](../../test/content/manuscript-title-erasure.test.ts) cover independent
revocation and copied private titles.

[Focused regression cases](../../test/content/manuscript-protection.test.ts) cover foreign and stale requests,
exact report membership, delayed projection, private restoration, withdrawal, forged work, bounded recovery
and isolation across documents, Books and accounts.
