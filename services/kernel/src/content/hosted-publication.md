# Release a hosted Book

[Publication paths](hosted-chapters.md#book-publication-contract) · [Draft edits](hosted-authoring.md) ·
[Source eligibility](hosted-source-access.md#private-to-public-boundary)

All three [immediate commands](hosted-chapters-routes.ts) use
`POST /v1/hostedCatalogues/{id}` with a method suffix, `Idempotency-Key`,
`expectedRevisionId` and `expectedPublicationId`. Success returns 200 and the catalogue
and publication revision IDs. Check the returned revision through
[reader disclosure](hosted-reading.md#reading) independently of the author’s receipt.

## Direct publication

Use `:publish` (`hosted_catalogue.publish`) to replace the contents with a reviewed set
of `occurrenceIds`. Only this immediate path allows `expectedPublicationId: null` for
a first release. [Selection](hosted-ordered-chapters.ts) resolves the expected draft
descriptor, reads only the requested placements and sorts by stored preorder. Reject
duplicates, unknown IDs and missing ancestors. Preserve the relative order and assign
dense sibling positions and preorder to the [new snapshot](hosted-direct-selection.ts).

An empty array deliberately withdraws the table of contents. It still selects the draft
descriptor and compares both pointers. It reads no occurrences. The resulting empty
publication remains a real history entry.

The array accepts up to 512 IDs. The [language pass](hosted-chapter-languages.ts) counts
selected placements and **every raw association key examined** against a combined 512.
A chapter with a declared default can consume more than one unit. Use
[preparation](hosted-preparation.md#prepared-book-publication) for greater work.

[Release evidence](hosted-chapter-release-eligibility.ts) separates an attachable source
from an eligible release. Even a nonempty selection of Parts in an original Book requires
a published opening. Every selected manuscript target, including alternatives, needs live
exact evidence. If that proof fails or its authority changes before commit, keep the previous
release. A Post catalogue cannot select manuscript documents. Direct selection can retain
an author-admitted Post reference even when public eligibility fails. Only eligible keys
receive release evidence. A reader must still pass source disclosure on each use.

## Point publication for serial Books

Begin with an existing publication ID, an exact draft `occurrenceId` and the matching `target`.
[Point selection](hosted-publication-point-selection.ts) compares both pinned versions.

- `:publishChapter` (`hosted_catalogue.publish_chapter`) inserts a chapter absent from the
  public snapshot. Supply `parentId` and `beforeOccurrenceId`. Null means root or end.
  List **every** draft-only ancestor in `selectedAncestors`, root first, with its own
  `occurrenceId` and nullable `beforeOccurrenceId`. At most 15 ancestors fit. A parent must
  be an existing public Part or explicitly selected. A non-null anchor must already be a
  public sibling. A newly selected parent cannot have a public child anchor.
- `:replacePublishedChapter` (`hosted_catalogue.replace_published_chapter`) requires the same
  chapter and source in both snapshots. The [writer](hosted-version-publication-write.ts)
  preserves the public title, parent and position. It takes the exact target, chapter role
  and body-language selection from the draft chapter. A draft rename or move cannot leak
  through the correction. Use a new whole selection to change those public coordinates.

[Preparation for a point](hosted-publication-point.ts) requires a public opening, checks the
changed chapter and all its alternatives under the same combined work limit, and confirms
current [source eligibility](hosted-publication-point-eligibility.ts) at commit. An earlier
revision can remain selected while the author saves a later private head. Both must pass
the applicable restrictions. Capture the authority vector before the eligibility checks
and lock only the dependency homes on the writer connection. A stale pointer or failed
proof leaves the previous publication untouched. If a pointer advances after receipt preflight,
the command checks current authority and the receipt again in the transaction before rejecting
a new write. A matching retry returns its original publication without emitting another event.

Change only the affected sibling, preorder and chapter paths and the reviewed ancestors.
Normal append or correction costs `O(H log N)` logical index changes for depth H and size N.
There is no whole-manifest rewrite or complete target pass. An intervening point publication
changes the expected public pointer for a [prepared release](hosted-preparation.md#activate-a-candidate).

## Gamebook releases

Studio sends the direct selection with a required `gamebookEntryId` to
`POST /v1/hostedCatalogues/{id}:reviewGamebook` (`hosted_catalogue.review_gamebook`).
This private author read needs no idempotency key. It compares the draft and publication
pointers before returning the catalogue and draft revision IDs or a source diagnostic.
Review keeps the original opening and partition epoch. Chapter work can outlast the
[permission evidence](../access/authorization-contract.md). Prepare fresh owner or Post
revision checks immediately before the closing snapshot, under the same request deadline.
An intervening authority or opening change can still withhold the result.
It creates no stage, receipt or public edition. Review and direct publication each
[resolve and check the pins](hosted-direct-publication.ts) under the same 512-item budget.
Publication independently checks authority, eligibility and both heads at write time.

Supply `gamebookEntryId` on `:publish` or `:prepareRelease` to choose the starting chapter.
Omit it for a reading-only release or withdrawal. The entry binds the command, stage and
published descriptor. Changing a staged entry needs a new preparation. Only the selected
publication description returns the entry among reader operations, including on older editions.

[Gamebook validation](hosted-gamebook.ts) opens exact canonical Documents with the author’s
current access. [Narrata](../../../../packages/narrata/src/choice.ts) checks choice placement,
rules and unique choice and option identities within each chapter. With every counter at zero,
the entry must have enough visible, enabled options to meet the first decision’s minimum.
An `empty_entry` with a decision ID points to a blocked opening. Later choices can depend on the path.
Each jump or call must resolve to a chapter occurrence in this release. Resolve distinct
destinations in batches of up to 512. Every translation must reproduce the executable choices
in order. A conditional passage keeps its identity, position between decisions, alternative IDs
and ordered conditions. Text and placement among ordinary paragraphs may differ. Reusing a source
preserves option IDs. Each occurrence can remember its own answer. Keep one canonical program and one
alternative in memory.

Direct validation checks only selected chapters. [Staging](hosted-gamebook-staging.ts)
waits for membership, advances at most 20 placements per step and checks alternatives in
the language pass before sealing. A point operation retains the existing entry and checks
the changed chapter against itself and the prior public snapshot. It cannot remove a destination.

A private 400 `invalid_request` identifies the `gamebook` reason, occurrence and applicable
destination or language. A mismatch points to a decision or variant and its option or alternative.
For a rule it includes the list (`ruleGroup`), zero-based row (`ruleRow`) and the first different
field (`rulePart`). A missing row points to its insertion position. Studio opens that field
in the authorized source. An unreadable source fails under its own admission. Neither failure
replaces the current release. Reading-only publication skips these body reads.
[Gamebook cases](../../test/content/hosted-gamebook.test.ts)
