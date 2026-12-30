# Hosted catalogue API

An author can release a Book before anyone indexes it. A contributor can compare print editions
without a hosted copy. Keep three records independent when connecting these journeys.

| Question | Owner and identity |
| --- | --- |
| Which chapter? | The [index](../../../../docs/products/model.md#a-book-from-three-directions) identifies the Work, Edition and Chapter as Subjects. |
| Where does it appear? | A [catalogue placement](../semantic/chapter-discovery.md#native-reads) is a statement under a holder. A hosted outline has its own `occurrenceId` under a `catalogueId`. Each use has a distinct address, even when a chapter appears twice. |
| Which text can this reader open? | Content selects a publication revision, occurrence, optional body language and exact manuscript or Post revision and digest under [current access](hosted-source-access.md#private-to-public-boundary). |

For a repeated Chapter, name the placement statement with `rezics:chapterPlacement` on the
approved reading link. [The hosted lookup](chapter-discovery.ts) checks the current Subject
association, publication and source structure revision. It accepts a canonical local reader
address and verifies its occurrence, language and exact target through metadata. A matching
title, ordinal or digest alone cannot join the records. A withdrawal can remove the hosted
destination while leaving both indexed uses intact. [Finding the record for a published reading](../semantic/chapter-discovery.md#from-a-published-reading-to-its-chapter)
can use a still-readable historical release while the opening remains associated with the holder.

## Authoring and release

Start an [original manuscript](manuscript.md) with a private opening and empty outline on
the author’s route. To collect Posts, use `hosted_catalogue.create` on an existing Post.
That Post stays in its Thread. In either case the stored opening selects
[the write authority](hosted-catalogue-authorization.ts). Saving a body, changing a placement,
publishing the opening and releasing an outline are separate actions.

| Change | Start here |
| --- | --- |
| Locate an owned Book or inspect past releases | [Inventory, outline and history](hosted-authoring.md#author-inventory) |
| Add, move or revise a chapter | [Draft operations](hosted-authoring.md#canonical-draft-initialization) |
| Add a translation or declare a default | [Chapter body languages](hosted-authoring.md#chapter-body-languages) |
| Publish a branching story | [Gamebook releases](hosted-publication.md#gamebook-releases) |
| Allow a private Post in one Book | [Source consent](hosted-source-access.md#private-to-public-boundary) |
| Open a Chapter, resolve a breadcrumb or resume | [Reading](hosted-reading.md#reading) |
| Find a release through a Subject or date | [Discovery](hosted-reading.md#chapter-release-discovery) |
| Check a paid placement | [Private Work reading](hosted-source-access.md#private-work-placement-and-reading) |

The [mounted routes](hosted-chapters-routes.ts) and [closed schemas](hosted-chapters-schemas.ts)
own wire types. All catalogue responses use `private, no-store` and record native session anchors.
Every command takes `Idempotency-Key` and the original request deadline. Recheck current account,
opening and applicable container authority before returning a receipt. An authorized exact retry
returns the original result and position even after head movement. Changing the payload under
the same key conflicts. A new command against stale pointers can fail with 412.

## Book publication contract

Select the path by the change being reviewed. All create an immutable ordered publication
with its own membership, values and roots. They can share immutable paths. Readers never
follow the private draft root or a chain of changes.

| Author’s intent | Command and admission |
| --- | --- |
| Select a bounded set or withdraw the current contents | [Direct publication](hosted-publication.md#direct-publication) checks attachments. An inaccessible Post reference may remain unavailable. Originals require public opening evidence for nonempty publication. |
| Add or correct one chapter in an existing release | [Point publication](hosted-publication.md#point-publication-for-serial-books) verifies the public opening and all changed targets, including language alternatives. |
| Publish a whole outline or a larger selection | [Prepare, compare and activate](hosted-preparation.md#prepared-book-publication) builds privately, then proves current authority for the entire candidate. |

An author compares the expected draft and previous publication with current pointers.
Content commits the descriptor, selected language namespaces, pointer, receipt and
[identity events](hosted-chapters-events.ts) atomically. No private choices enter the events.
An empty release withdraws the current table of contents. Older addresses keep their selected
bytes under current access. Withdrawing the opening can block reading across releases.

## Cost and integration boundaries

Count physical SQL, authorization, locks, retained bytes, serialization and cleanup separately
from logical tree changes. [One request](contract/hosted-chapters-limits.ts) can replace 512 placements.
Larger Books use [indexed edits](hosted-authoring.md#ordered-selection-model) and
[bounded preparation](hosted-preparation.md#build-and-seal). [Reader pages](books-contract.md#bound-outline-navigation)
check up to 20 placements plus one raw lookahead. Metadata reads fetch zero bodies. Opening a readable chapter
returns one exact Document. Gamebook validation separately reads selected programs.

Use [Book acceptance](../../../../docs/areas/content/books.md) to distinguish native behavior,
growth evidence and mounted journeys. A successful command alone establishes neither continued
reader access nor the cost of a complete large release.
