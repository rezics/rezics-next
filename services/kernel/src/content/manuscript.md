# Private manuscript API

An author can save a Book before choosing a public audience or a chapter order. The opening and all its
chapters live on the author's account route. The opening uses the Book's `catalogueId` as its `documentId`.
Creating a chapter leaves it unplaced. To show a chapter to readers, place its exact revision and digest
and select it in a [hosted release](hosted-chapters.md#authoring-and-release).

## Read a published opening

`GET /v1/hostedCatalogues/{id}/opening` reads only the published opening of an original Book.
It accepts no query parameters. An explicit decision to publish the opening is sufficient, even
before the first chapter release. Public access uses `manuscript:read` and the live public eligibility
of the Book. Selecting a draft, a prior revision, a chapter or a Post is impossible on this route.

The response includes `catalogueId`, the same ID as `documentId`, `revisionId`, `sha256`, `title`,
`body`, `licence` and the author's `subjectIds`. These references confer no access to a Subject.
An optional public `byline` supplies the current account label or the published pen name's
`label` and `subjectId`. Never include the private claim ID or managing account in a pen credit.
The reader verifies the canonical document bytes and closes the original access observation after
reading them. A withdrawal, restriction, account closure or replaced publication withholds the response.
A private opening edit leaves the public selection and existing chapter addresses intact.
The result is private and cannot be cached. An admitted publication metadata request with
`includeTitle=1` can advertise the current opening revision in `rezics-manuscript-opening`.
The header is a navigation hint. Reading the opening always performs its own current access check.

## Find an independent opening by full title

The author can offer a separate way to find one published introduction before linking it to
the catalogue. Publication alone never enrolls it. The complete published reference list must
be empty, regardless of which references are visible to a visitor. The working title and
chapter selections have no part in this decision.

- `GET /v1/manuscripts/{catalogueId}/discovery` returns the current published revision,
  `independent`, `enabled`, the guest-readable title or null, and a decision ETag. The original
  author must act directly with both owner actions. An editor or a publication delegate cannot opt in.
- `PUT` at the same address requires `If-Match`, an idempotency key and `{ revisionId, enabled }`.
  Enabling requires the current anonymous opening check. Disabling is independent of public
  disclosure. Each accepted choice advances the validator, including an explicit off while
  already off. Read again after the receipt to see the current state.
- `GET /v1/hostedCatalogues/openings?title=…` accepts one complete title and an optional
  opaque cursor. Trim outer whitespace and compare NFC text exactly. Each item includes only
  `catalogueId`, `revisionId` and `title`. Use the Book key for the normal public opening read.
  A chapter needs independent admission. The response is private and never cached.

The decision shares the opening's writer lock. Each enable creates a fresh decision ID routed
by a keyed digest of the public title. The [effect](manuscript-discovery-index.ts) verifies
the committed ID-only event and reads the exact decision before releasing the source writer.
It touches one target partition. Retirement clears the Book and digest from that candidate.
Only its opaque decision ID and route remain to reject late delivery. A later consent has
a different ID. Replacement, withdrawal, Book erasure and removal of the published title
retire the source decision. A private save leaves it alone.

Each page seeks one exact key, checks at most four candidates and reads one more key for
continuation. A candidate supplies no authority. The [reader](manuscript-discovery.ts)
retains the live opening, closes the public and caller checks, and verifies the same decision
and empty reference set at the source. A restriction can suppress a still-consented revision.
The session includes the lookup partition and each disclosed source. Pages may be sparse
or empty. Continue only with the returned cursor for the same viewer, title and partition
epoch within fifteen minutes. The lookup reads no manuscript body and changes no Wiki entry,
search counts, ranking or catalogue pagination.

## Hand off the draft title

In Studio, choose a title editor from the original Book's row. Resolve one existing personal account or
one organization and its exact `member` or `owner` role. Check the identity and confirm. Share the
resulting editing link with that recipient. The link identifies the Book and carries no access. A role
includes future members while they hold that role. Everyone signs in as themselves. See
[original Book authority](../access/publishing-contract.md#original-book-authority) for exclusions.

The two private resources under `/v1/manuscripts/{catalogueId}` accept no query parameters.
Use a bearer token and keep the response out of caches. Use the ETag from that same GET in `If-Match`
with a fresh structured string `Idempotency-Key` on PUT.

| Resource | Who can use it | GET fields | PUT body | Receipt fields |
| --- | --- | --- | --- | --- |
| `title-editor` | Original author with author access and `manuscript:manage_editors` | `catalogueId`, `title`, `recipient` | `{ recipient }` | `catalogueId` |
| `title` | Assigned person with `manuscript:edit_title` | `catalogueId`, `title` | `{ title }` | `catalogueId`, `revisionId` |

Use `{"kind":"account","id":"…"}` or `{"kind":"organization","id":"…","role":"member"}` for a
recipient. Sending `null` removes the assignment. A title edit advances the private opening only.
Removing the editor prevents subsequent edits and receipt retrieval through the old grant. Previously
saved changes remain. Publishing and withdrawing the opening are separate author decisions.

After an uncertain result retry only the identical operation. After 412 read the resource again and review
the change. A lost membership or grant closes the old edit even if the author reassigns the same role
without changing the draft. The editor never receives the document, digest, other revisions or inventory.

## Hand off chapter order

From **Organize** on an original Book, preview the chapter labels the other person can see.
Choose one person or an exact organization role as for [title editing](#hand-off-the-draft-title).
The two assignments are independent. A new Book has neither assignment. Only the author can
replace or remove an editor. The order assignment covers eligible pairs in this Book's working
outline, including pairs added later. A Book can still be unpublished. The public selection
and any linked catalogue entries remain unchanged.

Use the same private bearer, no-store, conditional write and retry rules on these resources under
`/v1/manuscripts/{catalogueId}`.

| Path | Admission | GET | PUT | Receipt |
| --- | --- | --- | --- | --- |
| `order-editor` | Original author with author access and `manuscript:manage_editors` | Page and `recipient` | `{ recipient }` or `{ "recipient": null }` | `catalogueId` |
| `order` | Assigned person with `manuscript:reorder_chapters` | Page | `{ firstOccurrenceId, secondOccurrenceId }` in their current order | `catalogueId`, `revisionId` |

Each page gives the Book ID, working structure revision ID, `items` and nullable `nextCursor`.
Each item has `occurrenceId`, zero-based outline `ordinal`, placement `title` and `canSwapNext`.
Only a pair of adjacent chapters with the same parent and available exact sources in this original
can appear. Root chapters can be siblings. A Part, reused Post, restricted or missing chapter breaks
a run. The [private chapter title](manuscript-protection.md), text, pin, languages, opening,
document inventory and revisions are outside this read.

Read at most 20 raw slots per request. Pass only `cursor` to continue, including after an empty
page. The next window repeats the last raw slot so every pair can appear together. A cursor binds
the current viewer, duty, grant or management version, structure and partition epoch. After a swap
use `focus` with the formerly second occurrence to begin a new window there. A missing or
ineligible starting pair requires a fresh read. Compare both positions and the acknowledged
revision before reporting the new order.

Only an item marked `canSwapNext` can move behind the next displayed item. The writer resolves
both original occurrences, locks and rechecks their document pins, and derives the [single move](hosted-authoring.md#canonical-draft-initialization)
itself. An old page never selects a later structure. A still-authorized identical retry can confirm
the original receipt. Removal, reassignment or a new membership term blocks the old editor request
before receipt lookup. See [assignment cleanup](manuscript-protection.md#order-editors).

## Author operations

All paths below start with `/v1/manuscripts`. Each requires an account bearer token. Creating a Book requires
`manuscript:create` on the acting account. Other operations require current authorship and both
`manuscript:read` and `manuscript:revise` for that Book. A published opening or a public chapter release
does not admit a reader to these operations. Success and failure use `Cache-Control: private, no-store`.
On success retain the ordinary `rezics-session-token` for subsequent requests.

| Operation                    | Method and suffix                                     | Success               |
| ---------------------------- | ----------------------------------------------------- | --------------------- |
| `manuscript.create_book`     | `POST` at the collection root                         | 201, opening receipt  |
| `manuscript.create_document` | `POST /{catalogueId}/documents`                       | 201, chapter receipt  |
| `manuscript.revise_document` | `PUT /{catalogueId}/documents/{documentId}`           | 200, document receipt |
| `manuscript.set_visibility`  | `PUT /{catalogueId}/visibility`                       | 200, opening receipt  |
| `manuscript.get_document`    | `GET /{catalogueId}/documents/{documentId}`           | 200, view or review   |
| `manuscript.list_documents`  | `GET /{catalogueId}/documents`                        | 200, chapter drafts   |
| `manuscript.list_revisions`  | `GET /{catalogueId}/documents/{documentId}/revisions` | 200, revision history |

### Saving a draft

Send JSON with these four required fields for both creates and a revision.

- `title` contains 1–256 characters. A chapter's working title stays private.
- `body` is a [document snapshot](../../../../packages/document/README.md) of at most 2 MiB in canonical UTF-8.
- `licence` is an SPDX identifier or local LicenseRef of at most 128 characters.
- `subjectIds` contains up to 128 distinct routed IDs. Send an empty array for an unclassified draft.

For an opening, omit `byline` to use the account on creation or retain the saved choice
on revision. Send `byline: null` to switch to the account. For a pen name send an object
with `claimId`, `subjectId` and `label` from the owner's `agent-claims?use=byline` page.
Use the exact approved or created name, up to 256 characters. A representative claim
cannot authorize this selection. Chapter inputs reject the field. An opening read by
the owner returns the saved selection or null and, when available, `accountLabel`.

The writer checks the selected claim at save and publication. Each new chapter release
checks the published opening's claim too. If the name changes or its claim ends, select
an active name or explicitly switch back to the account before publishing again.
The existing public credit stays in place. Withdrawal remains available. A title-only
editor preserves the author's selection.

Each write needs a fresh structured string `Idempotency-Key`. Both PUT operations also require one
strong `If-Match` containing the quoted current document revision ID. Use the opening's validator for
visibility. The outline's structure revision belongs to a separate editing operation.

An opening save updates the working draft. The visibility body contains only `visibility`. Setting it to
`published` selects the observed draft for readers, including its title, byline, text, licence and Subject references.
Setting it to `draft` withdraws the opening and closes public access to the Book while keeping the working
draft. Each decision produces a fresh opening revision and validator. Neither operation changes chapter
placements or releases.

When copying an opening title from history, also send its exact `titleFromRevisionId`. To discard a
pending correction, use the `publishedRevisionId` as this source and save the four fields and exact byline from that
revision against the current working validator. The new revision keeps the title's origin and leaves
the public selection in place. If a contributor's private title has been erased, the author's view
shows an empty title and still contains the author's text. Save a fresh title with `replaceErasedTitle`
set to `true` once cleanup has reached the working revision. These fields apply only to opening revisions.

A receipt contains only `catalogueId`, `documentId`, `revisionId` and the lowercase hex `sha256` of the
canonical body. After a lost response, retry the same path, key, body and validator. Current authorization
still applies. An exact retry returns the original receipt and position even if a later save advanced the
head. Reusing a key with different input returns 422. A fresh stale write returns 412. Read the current
head before deciding whether to submit a new edit. A receipt confirms that operation only. A later edit
or visibility decision may have superseded it.

### Selecting the document

Omit the query to get the latest revision and its quoted `ETag`. Supply only `revisionId` to open one exact
revision of this document. The view includes the four input fields, the four receipt fields, `authorId`,
`headRevisionId` and `visibility`. The latter two describe the document now. An exact selection returns
its own title, body, references, licence and digest without an edit tag.

Only a currently published opening also returns `publishedRevisionId` and `openingChanged` to the author.
These describe the current public selection and whether the saved draft differs, even on a history read.
A title or Subject edit can leave the body digest unchanged. An identical save can change the working
revision ID without changing the opening. Use the flag for comparison and the working head for writes.

The author check and document selection share a native snapshot. After selection, a fresh snapshot rechecks
the author, opening and selected document versions. If the original bearer changes or expires during the
read, the server withholds the response before recording a session position. A missing source, erasure,
takedown or a hard restriction on the opening, current head or exact selection withholds the document.
The server checks the stored bytes against the digest and canonical serialization before returning them.
An unavailable author read returns 404. Missing authentication returns 401, insufficient creation scope
returns 403 and malformed fields or validators return 400.

### Rechecking an exact review

Use `view=review` with `revisionId` to check whether the author can still read an exact
save. Add `compareRevisionId` to check the other side of a comparison in the same
selection. Both IDs belong to the requested document. Each parameter may appear
once. Missing the first ID or sending the second outside review mode returns 400.

The response contains `items` in request order, one per requested ID. Each has all
the document view fields except `body`. There is no edit tag. If the head or either
selected revision is withheld, the whole request returns 404. The same author,
opening, restriction, title and final version checks apply to both selections.
[Exact selection and access](../../test/content/manuscript-http.test.ts) ·
[Restricted history](../../test/content/manuscript-protection.test.ts) ·
[Title erasure](../../test/content/manuscript-title-erasure.test.ts)

A host reviewing a previously validated snapshot must match the current author,
catalogue, document, revision and stored digest on every page. Use the current
metadata even if the body digest matches. A head check alone cannot confirm that
a historical revision is still available. Review mode never accepts a digest as
a selector or reconstructs missing content.

### Browsing drafts and history

Each query parameter, including `revisionId` on an exact read, can occur only once. Both lists take optional
`limit` (1–20, default 20) and `cursor`. Each response contains `items` and
`nextCursor`. Each item has the receipt fields plus `title` and UTC `updatedAt`. Chapter inventory excludes
the opening and orders live heads by last update and document ID, both descending. History includes the
selected document's available revisions ordered by recording time and revision ID, both descending.
Use exact history to reopen a previous save, including a previous opening.

Revision pages also carry `headRevisionId` from the authorized current document. Old pages, ties
in recorded time and withheld rows cannot identify the head by position. A reader checking a
single document can request `limit=1` and compare this ID even on an empty page. A change calls
for review of the two saves. Inventory pages omit the field. The existing keyed owner check supplies
the ID without fetching the body or another page. [Owner and history case](../../test/content/manuscript-http.test.ts)

Continue with the same account, authorization context, Book, list, document and limit. Each request
rechecks access. An encrypted cursor carries the raw boundary with microsecond precision and the
partition epoch. An invalid or expired cursor returns 400 `invalid_cursor`. Withheld entries consume
their page slots. Continue even after an empty page until `nextCursor` is null. A newly edited draft
can move ahead of the cursor. Restart inventory to refresh the newest entries.

## Cost

These bounds include the private HTTP selection. The [manuscript store](manuscript-store.md) owns the native
command transaction, authorization, media claims and receipt checks. A selected pen name
adds one keyed lookup of an active claim and its Subject. Showing the account label needs
one public identity lookup. Neither operation enumerates an account's other names.

### Create a Book

- Touches: One account, opening, initial structure and creation receipt.
- Bound: One document input plus 64 KiB of JSON envelope allowance. The initial outline is empty.
- Growth check: Compare creation and replay with more unrelated Books and longer unrelated histories.

### Create a chapter

- Touches: One authorized opening, new chapter and receipt.
- Bound: One document input with the same wire allowance. No placement enumeration.
- Growth check: Grow existing chapters and placements independently and compare the insert and replay.

### Save a document

- Touches: One opening, selected head, new revision and receipt.
- Bound: One document input and one quoted validator. No search through prior drafts.
- Growth check: Grow revision history independently of chapter count and compare success, stale and replay.

### Set opening visibility

- Touches: One opening head, copied revision and receipt.
- Bound: One visibility value, one validator and one bounded opening copy. No chapter or release traversal.
- Growth check: Compare publication, withdrawal and stale refusal across larger catalogues.

### Get a document

- The full read selects one live head and one revision under retained opening authority.
  It validates at most one 2 MiB canonical body and performs one final document version check.
- A review selects the same live head and one or two keyed revisions in one statement,
  with zero bodies. Both selections share one final document version check and at most
  two opening title checks. No list or history walk is needed.
- Compare latest, early exact, paired, missing and denied selections as history and
  unrelated drafts grow. A [Studio visit](../../../../apps/web/public/agents/skills/rezics-studio/SKILL.md#continue-a-long-review)
  loads at most two bodies and compares the pair once. Later windows need one review
  request and up to 20 blocks or change entries per page.

### List chapter drafts

- Touches: Retained opening authority, a chapter index seek and exact head metadata with restriction checks.
- Bound: At most 21 candidates including lookahead, 20 returned entries, one batch of up to 20 document version checks and zero bodies.
- Growth check: Compare first, deep, sparse and empty pages as draft count and unrelated Books grow.

### List document revisions

- Touches: Retained opening authority, one current document head and a revision index seek with restriction checks.
- Bound: At most 21 candidates including lookahead, 20 returned entries, one final document version check and zero bodies.
- Growth check: Compare the same page shapes as history and unrelated drafts grow. Repeat after owner revocation.
