# Private Fic records

See [Fic in Lists](../../../apps/web/src/library/fic/README.md) for browser storage, transfer and the
reader's return to a [protected discussion](../../../services/kernel/src/content/fic-post.md).

A reader can keep a recommendation with a personal label before they know the title, link or catalogue
match. The record belongs to one account and represents one chosen version. A translation, print edition
or alternate ending can have its own record. To remember two recommendations for the same version,
keep both Post IDs on one record. Equal links, titles or Subject IDs never merge records automatically.

## What stays private

The reader chooses each field. They can supply their own wording for the label, reason, notes, author,
fandom, characters, relationship and tags. A saved source is an independently chosen HTTPS work link
accepted by the [source validator](../../../packages/operations/src/fic-source.ts). Saving it makes no
network request. An omitted warnings list means unknown. An explicit empty list records a deliberate
choice of none.

The private rating runs from 1 to 5. The work's ongoing or complete status is independent of each reading.
Each reading has a start date, a state, optional progress and a short note. A finished reading can include
its finish date. Keep earlier reads when adding a reread. The optional waiting and canon points each name
a version, a unit, a number and an optional Subject. An omitted point leaves that boundary unknown.

Post references store IDs alone. The caller must consult Content with current access before showing who
recommended a work, their words or any shared destination. A previously visible recommendation may be
unavailable now. The reader keeps their own record and can remove or replace individual references.
A reference to an existing Subject, character or fandom is a personal annotation. The operation creates
no catalogue item, public signal, Subject session, Collection placement, favorite or rating vote.

## Account operations

The [shared schemas and guards](../../../packages/operations/src/fic.ts) define the closed wire format.
The [native routes](../../../services/kernel/src/library/fic-routes.ts) require the current bearer owner
acting for that account, the reading progress gate, and the corresponding progress scope. Responses
are private and uncached. A request never supplies another account as its destination.

| Operation | Request | Success |
| --- | --- | --- |
| `fic.list` | `GET /v1/libraryFic` with optional `postId`, `cursor` and `limit` | A page of complete items and nullable `next` |
| `fic.get` | `GET /v1/libraryFic/{id}` | One `item`, or 404 if absent from this shelf |
| `fic.create` | `POST /v1/libraryFic` with a `FicDraft` | 201 with `id` and `revision` starting at 1 |
| `fic.update` | `PUT /v1/libraryFic/{id}` with the replacement draft and current `revision` | Same `id` and incremented `revision` |
| `fic.delete` | `DELETE /v1/libraryFic/{id}?revision=…` | 204 after moving the record and its references to [Trash](lifecycle.md) |

Reads use `progress_session:list`. Writes use `progress_session:update` and a fresh structured
`Idempotency-Key` for each decision. Retry the identical intent and key after an uncertain response.
Reusing a key with changed input fails with 422. Read the item by ID for current state after a receipt.
A missing or superseded write target returns 409. Reconcile edits before making a new decision.
Restore preserves the draft and its Post IDs under a new revision. Current access still controls each linked Post.
Replacement removes omitted fields. A single serialized draft is limited to 32 KiB, 32 distinct
Post IDs and 64 readings. Oversized inputs fail together without truncation.

Pages use descending creation IDs and a default and maximum size of 20. Preserve the Post filter,
owner, credential scope and page size while following `next` until null. An edit preserves the record ID.
Changing a filter or seeing a stale cursor requires a fresh visit. New records or filter changes during
a visit may require a refresh. Use [personal export](export.md#private-fic-records) for a fenced capture.

[Costs](../../../services/kernel/src/library/cost-progress.md#private-fic-records) and
[erasure](../../../services/kernel/src/library/retention-inventory.md#retention-inventory) cover private
records, reverse references and source fences.
