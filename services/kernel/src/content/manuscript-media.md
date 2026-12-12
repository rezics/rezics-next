# Manuscript images

An author saves a private book before attaching its first image. The opening and all its chapters use that
book's catalogue ID as the upload destination. The first successful save of an attachment binds it permanently
to one document. An image in an earlier release can therefore remain readable while new illustrations on a
later private revision stay private.

## Upload and save

Reserve with `POST /v1/media` using `purpose: "manuscript-image"`, `containerId: catalogueId`, media type, byte
count and optional SHA-256. Keep the same reservation intent and file across an uncertain retry. The caller
needs the Media creation scope and the current owner's manuscript grants. Website completion checks the
uploader, original reservation and book again. The ordinary image processor produces the available variants.
An unclaimed upload is subject to normal collection. Its original can be previewed only by its uploader with
current book access.

Store the bare routed media UUID in the Document image's `src`. The canonical body supplies up to 32 distinct
IDs, including concealed images. Repetition within that document is allowed. On save or publication of the
opening, the command checks the inserted revision, exact list and transaction, locks matching media in ID order
and claims the entire list atomically. Each image must be available, have the dedicated purpose, match the
book and author, and be unclaimed or already bound to this document. A foreign, missing, collected, withheld
or wrongly bound image fails the save with `media_unavailable`. The transaction rolls back the head and all
claims. Withdrawing the opening copies its existing body without acquiring images, so an unavailable image
cannot prevent withdrawal.

## Selection and delivery

Pass `{ ids, manuscript }` to `POST /v1/media/presentations`. The selection always includes `catalogueId`,
`documentId`, `revisionId` and the lowercase hex `sha256` of the canonical document. Never combine this with
a Knowledge selection.

| View | Additional coordinates | Who can read derivatives |
| --- | --- | --- |
| Owner preview or history | None | Author with current access to this book and revision |
| Published opening | None, `documentId` equals `catalogueId` | Readers of the exact current published opening |
| Released chapter | `publicationId`, `occurrenceId` and the selected body `language` when present | Readers of this exact release member and language |

A release selection always goes through membership verification, including for the author. A partial selection
fails. A book opening never grants access to a chapter by itself. Claimed originals require the uploader's
exact owner view. With no selection, derivatives and claimed originals are unavailable.

For each byte request Web sends the same coordinates to `GET /v1/media/:id:authorizeDownload` alongside
`variant`, with query names `manuscriptCatalogueId`, `manuscriptDocumentId`, `manuscriptRevisionId`,
`manuscriptSha256`, `manuscriptPublicationId`, `manuscriptOccurrenceId` and `manuscriptLanguage`. The Web
loader projects only those fields from a view. Responsive images, retries and inspection keep the selection.
No title, body, storage key or permission is embedded in a public URL. Authorization precedes conditional,
range and HEAD responses. Owner decisions use `private, no-store`. Public decisions use `private, no-cache`.

The final Book snapshot verifies the live opening, selected source and any required release membership.
In that same snapshot Media checks its own Access decision, the pinned slot and security revision, permanent
claim, source digest, restrictions and inclusion of this ID in the selected revision. Each batch considers at most
32 exact keys and rechecks selected derivatives before return. A missing or changed image is omitted without
refilling or searching other documents or releases.

## Erasure

Logical erasure closes access immediately. A terminal document's cleanup follows the permanent claim index
in pages of 25, even after revision arrays have been redacted. Each newly erased image advances its security
revision and emits the existing Media erasure event for object purge. A retry only visits remaining live claims.
Account erasure can also find the uploader's objects through the ordinary upload locator. Manuscript claims
have neither a Post nor a Realm retention owner.
