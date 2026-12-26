# Public Collection listing freshness

[Library](README.md)

A subject’s public count measures distinct active public Collections. Duplicate occurrences change
a pair’s multiplicity. They do not add to that count. Follow [discovery](discovery.md) for disclosure
and [operation costs](cost-discovery.md) for growth.

## Source truth and public history

[`syncSubjectListing`](listing.ts) starts with the [source observer](listing-source-observer.ts).
It validates both routed IDs, reads the live-copy domain and current partition, and obtains
[Collection and member truth](listing-source-observation.sql) in the same read transaction.
A moved, fenced or unavailable owner cannot provide a successful zero. Release the source client
before entering the Subject command.

- The source partition follows the immutable Collection route. Compare epoch, then bigint position.
  Preserve position as a canonical nonnegative decimal at JSON boundaries. Never use UUIDs,
  timestamps, delivery order or receipt IDs to decide freshness.
- Current active public truth, retained `listing_ever_public` evidence and an existing public pair
  can justify retention. The [schema](../../db/library/schema.sql) guards Collection transitions and
  keeps learned public history in `collection_listing_history` after physical removal. Read-only
  observation cannot fill in unknown history.
- A never-public private or unlisted zero must leave no new pair, version, Collection fence,
  aggregate, public event or holder hint. Keep private activity, member notes and curator identity
  out of Subject-side projection rows and public events.

## Apply an observation

A released observation is a locator. [`applySubjectListing`](listing.ts) checks equal-stamp
conflicts against current truth and synchronizes from the source again. An old positive arriving
after withdrawal must never restore the pair by replaying its payload.

| Path | Required behavior |
| --- | --- |
| Positive | Admit a live copy. `recoverSubjectListing` checks the copy state, roles, source epoch, Collection transaction and revision, multiplicity and visibility. Recheck admission at the receiver. Retire, cancel or consume invalid copies through their owning gate. |
| Ordinary zero | Remove only eligible existing pairs and decrement the count once. Advance an existing version to zero at or before the observed cut. The negative cleanup path creates no new holder when both pair and version are absent. |
| Terminal zero | After terminal source evidence, delete the eligible version. Never touch a later replacement. Retain the terminal rejection against delayed positive delivery. |
| Stamp only | Advance ordering through operational work, without a public revision, count or event. A public change requires the native command. |

[Apply SQL](listing-apply.sql) uses `subject_collection_version` for the route, Subject and Collection
key. A newer source epoch and position can supersede the stored stamp. A lower stamp is stale.
Equal stamps with changed payload or a changed source binding must fail. The schema’s
`guard_listing_order` protects versions and Collection fences. A terminal or newer target-partition
Collection fence bars a positive.

For changed multiplicity compute `positive(new) - positive(previous)`. Pair, count, revision,
transaction metadata and outbox succeed or roll back together. A multiplicity change between two
positive values advances the public revision without changing the count. The event
`com.rezics.library.subject.listed.v1` has the Subject ID as subject and only `{subjectId}` in data.

## Bound cleanup and delivery

Read public pairs through the Subject-leading keyset. For reverse cleanup, seek
`(collection_route, collection_id, route, subject_id)` in both `subject_collection_reverse` and
`subject_collection_version_reverse`. Use partition-bounded pages of at most 100 raw keys. Include
obsolete versions and outstanding first positives that have no pair yet.

Keep each page’s effects, checkpoint, acknowledgement and continuation atomic. Require terminal
source rejection or a proved replay horizon before discarding a fence. Age cannot establish that.
Keep [account erasure](erasure-participant.md) distinct from ordinary visibility changes. Retaining
a completed public output and erasing a private Collection have different source obligations.

## Verify native behavior

- [Pure comparisons](../../../../specs/library-listing-freshness-contract.test.ts) check
  [stamp ordering and retention](listing-freshness-contract.ts). [Source reads](../../test/library/listing-source-native.test.ts)
  cover routed identities, observation failure, current truth and history.
- [Version guards](../../test/library/listing-version-guards.test.ts) check exact keys, reverse
  indexes, rebinding and regression. [Publication cases](../../test/library/collection-publication-growth.test.ts)
  exercise delayed observations, duplicate delivery, visibility cycles, deletion and growth.
  Also test [live-copy recovery](../../test/access/live-copy.test.ts).
- The [outcome suite](../../../../specs/library-listing-freshness-outcomes.test.ts) needs
  `LIBRARY_LISTING_FRESHNESS_DRIVER` set to an absolute path or file URL exporting
  [`createLibraryListingFreshnessDriver`](../../../../specs/library-listing-freshness-driver.ts).
  Use real commands and positions. Pause after releasing the observation and before target apply.
  Inspect actual rows, counts, receipts, guards and outbox.

The driver’s first-withdrawal cases expect a zero version for a previously public pair that never
reached the target. Native negative cleanup updates an existing version only. Revalidate stale positive
admission and this difference separately. The schema also permits a completely unstamped pair.
A passing order comparison alone cannot establish the driver’s prepared-writer rejection requirement.
