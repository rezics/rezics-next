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
The reader verifies the canonical document bytes and closes the original access observation after
reading them. A withdrawal, restriction, account closure or replaced publication withholds the response.
A private opening edit leaves the public selection and existing chapter addresses intact.
The result is private and cannot be cached. An admitted publication metadata request with
`includeTitle=1` can advertise the current opening revision in `rezics-manuscript-opening`.
The header is a navigation hint. Reading the opening always performs its own current access check.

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
| `manuscript.get_document`    | `GET /{catalogueId}/documents/{documentId}`           | 200, document view    |
| `manuscript.list_documents`  | `GET /{catalogueId}/documents`                        | 200, chapter drafts   |
| `manuscript.list_revisions`  | `GET /{catalogueId}/documents/{documentId}/revisions` | 200, revision history |

### Saving a draft

Send JSON with exactly four required fields for both creates and a revision.

- `title` contains 1–256 characters. A chapter's working title stays private.
- `body` is a [document snapshot](../../../../packages/document/README.md) of at most 2 MiB in canonical UTF-8.
- `licence` is an SPDX identifier or local LicenseRef of at most 128 characters.
- `subjectIds` contains up to 128 distinct routed IDs. Send an empty array for an unclassified draft.

Each write needs a fresh structured string `Idempotency-Key`. Both PUT operations also require one
strong `If-Match` containing the quoted current document revision ID. Use the opening's validator for
visibility. The outline's structure revision belongs to a separate editing operation.

An opening save updates the working draft. The visibility body contains only `visibility`. Setting it to
`published` selects the observed draft for readers, including its title, text, licence and Subject references.
Setting it to `draft` withdraws the opening and closes public access to the Book while keeping the working
draft. Each decision produces a fresh opening revision and validator. Neither operation changes chapter
placements or releases.

To discard a pending correction, read the exact `publishedRevisionId` and save its four input fields against
the current working validator. This creates a private history entry and leaves the public selection in place.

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

### Browsing drafts and history

Each query parameter, including `revisionId` on an exact read, can occur only once. Both lists take optional
`limit` (1–20, default 20) and `cursor`. Each response contains `items` and
`nextCursor`. Each item has the receipt fields plus `title` and UTC `updatedAt`. Chapter inventory excludes
the opening and orders live heads by last update and document ID, both descending. History includes the
selected document's available revisions ordered by recording time and revision ID, both descending.
Use exact history to reopen a previous save, including a previous opening.

Continue with the same account, authorization context, Book, list, document and limit. Each request
rechecks access. An encrypted cursor carries the raw boundary with microsecond precision and the
partition epoch. An invalid or expired cursor returns 400 `invalid_cursor`. Withheld entries consume
their page slots. Continue even after an empty page until `nextCursor` is null. A newly edited draft
can move ahead of the cursor. Restart inventory to refresh the newest entries.

## Cost

These bounds include the private HTTP selection. The [manuscript store](manuscript-store.md) owns the native
command transaction, authorization, media claims and receipt checks.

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

- Touches: Retained opening authority, one live document head and one selected revision with current restrictions.
- Bound: Keyed lookups including one final document version check and at most one 2 MiB body for digest and canonical validation.
- Growth check: Compare latest, early exact, missing and denied selections as history and unrelated drafts grow.

### List chapter drafts

- Touches: Retained opening authority, a chapter index seek and exact head metadata with restriction checks.
- Bound: At most 21 candidates including lookahead, 20 returned entries, one batch of up to 20 document version checks and zero bodies.
- Growth check: Compare first, deep, sparse and empty pages as draft count and unrelated Books grow.

### List document revisions

- Touches: Retained opening authority, one current document head and a revision index seek with restriction checks.
- Bound: At most 21 candidates including lookahead, 20 returned entries, one final document version check and zero bodies.
- Growth check: Compare the same page shapes as history and unrelated drafts grow. Repeat after owner revocation.
