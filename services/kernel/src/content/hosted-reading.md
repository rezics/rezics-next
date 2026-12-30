# Read a hosted release

[Hosted catalogue API](hosted-chapters.md) · [Source access](hosted-source-access.md) ·
[Web reader](../../../../apps/web/src/books/reader/contents.md#chapter-body-languages)

## Reading

Use `GET /v1/hostedCatalogues/{id}`. Without a selector, read the current publication.
`kind=structure` chooses the current draft, including before a first release. An exact
`revisionId` selects its own immutable version. If supplied, `kind` must agree. Expect
`catalogueId`, `revisionId`, `kind` and nullable `sourceRevisionId`. A publication points to
its source structure. A structure has no source revision.

[The reader](hosted-chapters-reads.ts) checks current opening disclosure before returning.
Structure selection requires edit authority. A public manuscript reading needs a published
opening. A Post retains its native visibility and container checks. A withheld opening or missing selection returns 404. For a description of the **current** publication,
recheck the pointer at close. A replacement, even an empty release, returns 412 after
successful disclosure. An explicit revision stays selected through later changes.

Request `includeTitle=1` for the current published opening’s title, even on an older release.
A reply, private opening or structure supplies no title. For an original, a returned title
also carries the opening revision in `rezics-manuscript-opening`. A Gamebook publication
description carries its own `gamebookEntryId`. A published Post description with explicit
`kind=publication` can bracket immutable selection with opening metadata alone. Close the
original observation before returning its title and anchor.

### Current original estimates

Request `includeEstimates=1` on the current publication description. An original can return
`estimates.chapterCount` with independently optional `estimates.characterCount` and
`estimates.wordCount`. Count each eligible manuscript document once, independent of placement
titles, repeated occurrences and alternative language bindings.
For several canonical pins of one document, the lowest eligible revision UUID wins.
Zero is an observed value. A missing measurement on any selected chapter omits only that field.
For example, a mixed Chinese and English release can still report its character count.
See [snapshot and update costs](manuscript-store.md#published-estimates).

The entire estimate is absent for an explicit revision, a draft, a Post catalogue, no eligible
chapters, a mixed canonical Post selection or a release without complete coverage. Both direct
publication and [prepared activation](hosted-preparation.md#activate-a-candidate) can establish
a complete estimate. A restriction, restoration or erasure can change the numbers at the same
publication ID. The current opening and publication must still pass the closing read. The
numbers describe this original alone and never update a referenced Subject or its manual facts.

### Open an occurrence

Append `/occurrences/{occurrenceId}` to the catalogue path. Use these GET operations.

| Suffix | Operation and result |
| --- | --- |
| None | `hosted_catalogue.resolve` reads the canonical placement with the ordinary revision and kind selector. |
| `/metadata` | `hosted_catalogue.resolve_metadata` accepts a language preference or exact pin. It returns revision metadata and the occurrence, including a selected language when applicable. It has no `document` field. |
| `/body` | `hosted_catalogue.occurrence_body` accepts the same choices and returns `selectedLanguage`, nullable, beside the occurrence and document. |
| `/languages` | `hosted_catalogue.occurrence_languages` enumerates disclosed bindings, each with language, title, exact target and default flag. |
| `/partPath` | `hosted_catalogue.part_path` requires an exact publication `revisionId`. Return the inclusive root-to-Part chain. A chapter or invalid chain supplies no titles. |
| `/navigation` | `hosted_catalogue.navigate` starts from a chapter or Part. Require `direction=next` or `previous`. |

A readable chapter supplies its placement or alternative title and exact target.
A Part supplies its title and a null target. An unavailable chapter retains only occurrence
ID, parent, sibling position, kind and availability. Withhold titles, language, target,
digest, attribution and body. A dependency error must remain an error. [Current source
checks](hosted-source-access.md#check-the-current-reader) apply on historical addresses too.

A body response for a Part or unavailable chapter has `document: null`. A successful chapter
opening returns `encoding=base64`, `canonicalBytes`, lowercase `sha256`, `authorId` and
`licence`. Decode the exact canonical UTF-8 Document including block IDs. Verify its
[digest](document.ts) and [2 MiB limit](document-limits.ts). A published original chapter’s
document also returns the saved `subjectIds` for this exact selection, up to 128 distinct
routed IDs or an empty array. Check each Subject independently. Drafts, Posts, metadata and
Library resume omit these references.

Use `authorId` as public attribution on a released body. It carries the pen name's
Subject ID when the published opening selects a pen name, otherwise the source account
ID. A manuscript body can include `byline.label` and, for a pen name, `byline.subjectId`.
Library resume and translated originals use the same public projection. The current
published opening supplies this credit even for earlier releases. Reused Posts keep
their own attribution. Obtain editing authority independently. Original Books omit
the account-specific release author stamp.

## Choose or pin a language

There are two requests with different failure behavior. The
[selector](hosted-chapter-languages.ts) uses the [frozen bindings](hosted-authoring.md#chapter-body-languages)
of the requested publication.

- When creating a destination, try `language`, then `preferredLanguages` in order, then
  the canonical body. The [preference parser](../../../../packages/definitions/src/language.ts)
  accepts a comma-separated list of up to 16 unique canonical keys. Check readability
  for each choice and report the actual selected language and title. A locale or prefix
  match cannot supply a translation. The canonical language can be undeclared.
- For a known destination, pass `targetRevisionId`, `targetSha256` and exactly one of
  `targetDocumentId` or `targetPostId`. Specify `language` for a named choice. Omission selects
  the canonical body. Reject a partial tuple. An exact mismatch leaves the occurrence
  unavailable even if another language would match. Changing languages creates a new address.

[Library resume](adapters/hosted-reading.ts) retains the owner’s saved address and checks
exact publication, occurrence, language and source through metadata first. A chapter move
or empty current release cannot redirect a checkpoint. Positions do not transfer across
alternatives. Opening the saved body rechecks access and digest.

## Page through the release

Use `/children` under the catalogue for root children or pass a Part’s `parentId`.
Navigation follows preorder, skipping Parts and the origin. Next is ascending. Previous
is descending, nearest first. For a chapter the first previous page supplies `originChapter`,
a one-based rank over all Parts. It locates the reader without claiming completion.
[Author outline](hosted-authoring.md#author-outline) uses all placements in preorder.

- Use `limit` from 1 to 20, default 20. Select at most `limit+1` raw slots and check at
  most `limit` target slots. [Index and disclosure work](books-contract.md#bound-outline-navigation)
  also includes tree paths and snapshot checks. Advance exclusively from the last consumed raw position.
  Do not refill denied slots. Keep following `nextCursor` through empty sparse pages.
- To reveal a particular child, pass its occurrence ID as `around` without `cursor`. Seek its
  sibling rank in the selected revision and return the aligned page containing it. Use `outlineWindow=1`
  to request a backward step. An absent `previousCursor` means the page is first. A null value
  requests the first page without a cursor, keeping the same explicit revision. Otherwise pass
  the returned token as `cursor` with the same parent and limit. When stepping back into a Part,
  `outlineWindow=last` without `around` or `cursor` seeks the aligned window containing its last
  raw sibling. This reads one subtree count at the selected sibling root and uses the same ranked
  seek, disclosure checks and cursor bindings. An empty Part has no previous or next window.
- [Page bindings](hosted-chapters-cursor.ts) include catalogue, original selector, mode,
  parent or origin, direction, limit, language preferences, viewer, client, delegation,
  authentication epoch and scopes. Retain the selected revision, partition epoch and
  original 15-minute lifetime. A newer release cannot move the continuation. Invalid,
  expired or rebound cursors and replaced epochs return 400. Language pages use a separate
  [confidential cursor](hosted-release-cursor.ts) over revision, first version and language.
- Group ordinary metadata by exact target. Preserve manuscript and private consent proof
  per occurrence. Use separate four-operation windows for preparation and finalization.
  A canonical-only page of 20 chapters needs at most 40 initial target preparations and
  20 finalizations. Preferences add bounded metadata probes per chapter. Language enumeration
  examines at most 21 raw keys. Neither path loads chapter bytes.
  [Disclosure cases](../../test/content/hosted-book-page-disclosure.test.ts)

## Chapter release discovery

`GET /v1/subjects/{id}/hostedCatalogues` uses [current Subject associations](hosted-catalogue-subject.md)
and nonempty current releases. `includeLatestChapter=1` requests one readable canonical
chapter per selected catalogue with a catalogue limit of one or two. A changed publication
or an exhausted raw budget can leave an entry without a latest chapter.

Change a Post catalogue’s Subject references through [Post revision](commands.ts) with
exact `If-Match`. Require the Thread opening, a draft Thread and Post, continued draft
visibility and a null publication pointer. Lock the authority home before the catalogue
pointer. Even an empty first release closes this edit window.
[Subject revision cases](../../test/content/hosted-catalogue-subject-revision.test.ts)

[Chapter release reads](hosted-chapter-releases.ts) take a complete server-admitted batch
of up to 20 Work declarations. The source owns Work eligibility and Edition-to-Work evidence.
Select one associated catalogue explicitly or require one unique result and no continuation.
Withhold conflicting declarations and shared catalogue identities. Null language requests
the canonical body. An exact language permits no fallback. For a larger population the
source must merge complete batches before applying its visible limit.

[Release times](hosted-chapter-release-store.ts) belong to catalogue, stable occurrence and
language. Direct and point commands record eligible keys. A prepared candidate obtains
new dates only on activation. Retain first release across correction, reorder, withdrawal
and restoration. A timestamp grants no disclosure.

- Latest Chapters sorts by release time, occurrence and Work descending. Updated keeps
  one disclosed occurrence per Work across pages. A withheld provisional choice cannot
  suppress an older eligible chapter. Merge at most 21 raw keys per stream and examine at
  most 20 candidates per request. Continue with the same viewer, source, limit, order,
  declarations and publications. Return `releaseRevisionId` with occurrence, selected
  language, exact source ID, target revision and digest. Reauthorize when opening bytes.
- `readHostedBookSerialStarts` returns an entry or null per Work. Require the first eligible
  explicitly `main` release and the same current main occurrence to remain readable.
  `startedAt` stays on the original clock. `startChapter` uses the current exact selection.
  A late role declaration cannot backdate an unknown role. Semantic owns serialization status.
- [Author Atom](../../../../apps/web/src/syndication/author-releases.server.ts) uses an
  anonymous window of up to five public discussion openings. Request `includeTitle=1`
  with `rezics-release-author`. Return `rezics-release-published-at` only for the matching
  author’s currently selected nonempty release with a disclosed title. Web rechecks the
  author window before emitting titles, stable release identities and exact reader links.

## Dormant stage-review preview

[The internal preview](progress-disclosure/stage-review.ts) requires a retained Content
association, a private authorization boundary and a nondelegated reader’s current Library
checkpoint. Match Edition, publication, occurrence, language, exact document and block.
Require a position at or past the passage end. Check it again after observing the review
opening. Recheck that same published review revision and reject spoiler marks before
extracting an opinion. Withhold all fields on denial. This projection has no ordinary
reading route and must keep stage opinions outside the Global aggregate.
