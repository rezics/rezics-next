# Edit a hosted Book

[Hosted catalogue API](hosted-chapters.md) · [Manuscript storage](manuscript-store.md) ·
[Author grants](../access/publishing-contract.md#original-book-authority)

Use the opening for authority and each chapter’s own source for its text. An original author
needs `manuscript:read` and `manuscript:revise`. A Post catalogue uses the Post author,
current container admission and `post:revise`. A saved body survives a failed placement.

## Canonical draft initialization

[Create and revise](hosted-chapters-commands.ts) initialize the ordered draft directly.
An original starts with [its manuscript](manuscript.md). A Post author sends
`POST /v1/hostedCatalogues` with `threadId`, `postId` and `placements`. The Post ID identifies
the catalogue. Create returns 201. Further writes use `POST /v1/hostedCatalogues/{id}` with a
method suffix and `expectedRevisionId`. Success returns 200 with `catalogueId` and `revisionId`.

| Method | Additional operands and effect |
| --- | --- |
| `:revise` | Replace the whole tree with `placements`. Existing chapters keep their language associations. |
| `:insertDraftPoint` | Fresh `occurrenceId`, `parentId`, `beforeOccurrenceId`, `title` and `placement` containing kind and any chapter target and role. |
| `:moveDraftPoint` | Move `occurrenceId` and its subtree to `parentId` before `beforeOccurrenceId`. |
| `:removeDraftPoint` | Detach the subtree at `occurrenceId`. Historical roots retain it. |
| `:updateDraftPoint` | Supply `occurrenceId`, `title` and explicit `target`, null for a Part. A chapter can select another revision of the same source. |

Use null for a root parent or the end of a sibling list. A move or insertion names a live
sibling anchor in the expected version. Reject self, deleted or foreign anchors, cycles and
excess depth. Full input uses zero-based contiguous sibling positions instead of anchors.
It may contain zero to 512 placements, at most 16 levels and titles of 1–256 characters.
A Part can be empty. Only Parts can parent children. Every occurrence needs a unique ID on
the catalogue route. Its kind and canonical source remain fixed across removal. Whole
replacement can restore an earlier identity with the same kind and source. Restoration starts
a fresh set of draft language bindings. Moves and repins of a live chapter retain its bindings.
Previous releases keep their frozen translations. Point insertion
[requires a fresh ID](hosted-title-lifecycle.md#ordered-drafts-and-retained-sources).

A chapter pins `revisionId` and lowercase SHA-256 hex in `sha256`. Use either `catalogueId`
and `documentId` for a chapter document in this Book, or `threadId` and `postId` for an
included Post. The opening manuscript and another Book’s documents cannot serve as chapters.
Repeated uses need distinct occurrence IDs. The optional `chapterRole` is `main` or `bonus`.
The authenticated author outline returns this field on available chapters that have a role.
Carry it forward by occurrence on a full replacement, including when changing the version
or moving the chapter. Two uses of one saved document can have different roles.
Parts and unavailable slots never include it. The reader page wire is unchanged.
Omission means unknown at creation or full replacement. An update retains an omitted role
and clears it on null. This declaration affects [serial starts](hosted-reading.md#chapter-release-discovery).

## Bounded root append

`:appendRootChapter` takes `occurrenceId`, `title`, `target` and optional `chapterRole` with the
expected draft revision. It uses the [point writer](hosted-version-draft-points.ts) at the
end of the root list. Check the returned revision through the outline. The public pointer
and other chapters remain unchanged. Use [point publication](hosted-publication.md#point-publication-for-serial-books)
to release the addition separately.

## Ordered selection model

The [ordered forest](../../../../docs/capabilities/knowledge/outline.md#shared-versioned-outline-primitive)
supplies the index algorithms. Content owns occurrence identity, target values and authority.
Every revision must commit with a [descriptor](hosted-version-revision.ts) for the exact
route, catalogue, generation, kind and sequence. Structure revisions select draft snapshots.
Published revisions select candidate snapshots. An older descriptor still serves point,
children, preorder, rank and chapter navigation after moves and removals.

[Initialization](hosted-direct-selection.ts) builds balanced sibling, preorder and chapter
indexes with subtree size, chapter count and depth summaries in linear work and space over
the submitted placements. A point edit changes keyed values, index paths and ancestor
summaries. Moving a large subtree must leave descendants intact. The
[page reader](hosted-version-read-pages.ts) proves root membership, intersects the requested
rank window and batches the required occurrence and distinct-parent roots. Keep bigint ranks
until projecting wire positions. Limit physical node batches to 512. See
[navigation bounds](books-contract.md#bound-outline-navigation).

## Chapter body languages

Use `POST /v1/hostedCatalogues/{id}/occurrences/{occurrenceId}:bindLanguage` with
`expectedRevisionId`, canonical `language`, `title`, exact `target` and optional `makeDefault`.
[The command](hosted-chapter-language-commands.ts) uses the same attachment checks and
expected-head comparison as a chapter update. A default must match the entire canonical
target. Repinning moves that default with the chapter. Other alternatives keep independent
pins. Declaring a new default freezes the preceding choice as its own alternative.

Send `target: null` to clear an association. The schema still requires a title. Do not request
`makeDefault` when clearing. Clearing the declared default leaves a canonical body without a
language label. A removal differs from [terminal redaction](hosted-title-lifecycle.md#private-title-pages).

Selecting a chapter for release includes its canonical body and every live language binding
at the pinned draft. Clear an unwanted binding before preparing a new selection. Each alternative
retains its own source, title, licence and current disclosure. Release freezes the
[namespace](hosted-chapter-language-namespace.ts) before selecting it atomically with the public
descriptor. A candidate or guessed namespace ID gives no reader membership. A point release
may retain an unchanged public namespace. Older published namespaces survive private title
erasure and ordinary cleanup. [Reader selection](hosted-reading.md#choose-or-pin-a-language)
uses that snapshot.

## Author inventory

Use `GET /v1/accounts/{accountId}/hostedCatalogues` to list, or add `/{id}` for one owned
catalogue in its own home. [Both reads](hosted-chapters-owner.ts) require the matching acting
account, including an organization actor. Check active status, delegation, consent, authentication
epoch and erasure before selection and again before closing the source observations. A chapter
author, editor or reader alone cannot claim ownership.

Return `viewer`, `scope` and either `item` or `items` with `nextCursor`. Each catalogue has its
source creation time, ID, structure head and nullable publication ID. For manuscripts add
`threadId: null`, visibility and the working opening's `documentRevisionId` and title. A published
original also supplies [`publishedRevisionId` and `openingChanged`](manuscript.md#selecting-the-document).
For Posts add Thread, Post revision and visibility. Only a Thread opening can supply a title,
capped at 512 characters.
Withhold all identifiers for a changed, concealed, erased or uneditable source. Exact lookup
returns 404. Dependency errors propagate.

- The default `scope=same-home` reads local openings and Post catalogues directly. It reports
  `crossHome=unavailable`. `all-homes` adds only projected foreign Post keys. Report `complete`
  only if both coverage checks prove a complete census with no pending author projection.
  Otherwise report `partial`. A pending foreign Post remains selectable by exact ID. Restart
  to include newly projected rows ahead of an old boundary.
- Merge the local opening and Post prefixes and the foreign locator prefix from the author
  snapshot. Each contributes at most `limit+1`. Order by creation time descending at UTC
  microsecond precision, then catalogue ID ascending. Hydrate at most `limit` sources.
  Use the last raw key for the encrypted cursor, even on an empty page. Bind scope, limit,
  viewer, client, delegation, authentication epoch, scope ceiling and author partition epoch.
- Close each original metadata observation with source epoch, creator, revision, title,
  visibility, creation time and both pointers intact. Neither inventory nor history loads bodies.

Creating a Post catalogue or restoring its source leaves a pending locator. Local reads
keep both pending and acknowledged anchors. Each [own-drafts maintenance step](hosted-chapters-index.ts)
repairs up to 20 pending keys and 20 census keys. Release the
source connection before projecting under the account erasure fence. Advance the watermark
with current draft metadata. Acknowledge only a committed projection of an unchanged head,
security revision and source epoch. A failure retains pending work or the census frontier.

## Author outline

`GET /v1/hostedCatalogues/{id}/outline` pages one immutable preorder including nested and empty
Parts. Require current edit authority for structures **and** publications, on every page and
at final disclosure. Use [reader selection and paging](hosted-reading.md#reading), with no
parent or direction. Specify `kind=structure` for the working draft. Preserve parent and sibling
positions. An unavailable chapter still consumes its place. A paged outline may exceed the
whole-replacement request limit.

### Chapter windows

`GET /v1/hostedCatalogues/{id}/outline/chapters` reads a private structure at an exact
`revisionId`. The same edit and target checks apply through final disclosure. An opening,
a publication or a Part cannot be a chapter anchor. Send at most one of these selectors.

- `around` takes an occurrence ID. The window includes up to ten earlier chapters and fills
  from the available side near the start or end.
- `fromChapter` starts at the given one-based chapter number and moves forward. Omitting
  the selector starts at the beginning.
- `throughChapter` ends at the given chapter number and reads backward.

Each response gives `chapterCount`, the inclusive range `firstChapter` to `lastChapter` and up
to 20 available chapters in ascending order. Each item carries a stable occurrence, number,
title, outer-to-inner Part titles and exact target. A reused chapter has a separate number at
each occurrence. Unavailable chapters retain their numbers. An empty structure has three zero
counts. The chapter sequence index supplies ranks on this revision without reading earlier
pages or document bodies.

Add `search` to either numerical direction to match title or Part path text, normalized with
NFKC and lowercased. Each search covers at most 80 consecutive chapter slots. Continue using
`lastChapter + 1` or `firstChapter - 1` until reaching the corresponding boundary. Empty or
partially full results can have more matches beyond the returned interval. Keep the same
revision and query throughout.

## Author history

`GET /v1/hostedCatalogues/{id}/history` takes only `limit` and `cursor`. As in inventory and
outline the default and maximum limit is 20. [History](hosted-chapters-history.ts) requires
the opening author and current edit authority, independently of inventory projection.
Repeat the retained manuscript or Post checks and verify source and partition epoch at close.

Seek `created_at DESC, revision_id DESC` at native microsecond precision. Fetch at most
`limit+1` records and return revision identities, kind, nullable source structure ID, creation
time and current draft/release flags only. A withdrawal remains a current release. Refresh
the flags at final authorization on each page. New saves ahead of the boundary do not repeat
earlier rows. Reopen an entry by exact revision. The [encrypted cursor](hosted-chapters-history-cursor.ts)
binds catalogue, limit, acting session and partition epoch for 15 minutes from the first page.
After admission an invalid binding, expiry or replaced epoch returns 400.
