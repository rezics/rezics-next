# Check Collection membership, order and disclosure

[Library acceptance](../library.capabilities.md) · [Collection rules](../../capabilities/library/collections.md) ·
[Ordering and owner queries](../../capabilities/library/owner-queries.md)

## Shared curated and built-in Collections

Start with a real curator partition, a permitted reader, an anonymous visitor and another account.
Create a public, an unlisted and a private Collection. Revoke read or management authority after
review. Repeat under suspended and terminal accounts.

1. Add a work twice to a curated list with different notes. Move first, after another occurrence
   and last. Inspect every page, then delete just one. Preserve exact occurrence identity and order,
   including after canonical redirects. Check stale revisions and foreign mutations independently.
2. Open a built-in dynamic list. Compare identity, visibility, filtering and member continuation
   with the curated list. Dynamic results contain each canonical Subject once. A curated list retains
   duplicates. Keep private predicates owner-only and check final disclosure as the actual viewer.
3. Check the Collection's identity through follow, public ItemList export, permitted Zone mount
   and bulk selection. Removing a mount leaves the Collection intact. Compare anonymous, visitor
   and curator views, including hidden targets, empty results and unavailable source authority.
4. For [saved queries](../../capabilities/library/dynamic-collections.md), verify private definition ownership,
   accepted meaning, revision-guarded edits, ALL-leaf admission and explicit publication. Revoke
   source access before reopening. Follow [release scope](../../products/scope.md) for this later workflow.

Review [Collection presentation](../../capabilities/library/collection-presentation.md) with a mixed list and
with a specific released Type. Reorder an occurrence and open it from a continued page. Keep
the exact return address through editing. Change the display and inspect membership, profile
pins and disclosure again. A display choice must leave all three unchanged.

Use [Library and dynamic outcomes](../library.capabilities.md#native-acceptance-register).
For [routed sites](../web.capabilities.md#zones-as-routed-sites) use the actual Zone reader under
the permitted fixture. Verify `test/zones/membership-contract.test.ts` and
`test/zones/page-continuation-contract.test.ts` alongside the served mounted member and filter
cases. A constructed preview cannot establish native export or membership.

### Review a bulk change

Use [filtered selection](../../capabilities/library/bulk.md) and its
[native execution contract](../../../services/kernel/src/library/bulk-contract.md).
Choose an explicit source Collection, canonical Members filter and order. Check captured source
operands, current viewer authority and stable source revision through the last native page.

- Enforce 64 KiB per request, up to 100 pages of 100 raw candidates, at most 10,000 candidates,
  1,000 distinct Subjects and 1,000 effects. Expand **all** selected occurrences before sealing
  removal. Refuse over-limit selections instead of truncating. Keep 202 preparation and 503 source
  unavailability distinct. Retry a preparing preview with the same body and key.
- Review and confirm an immutable manifest. Test source drift and a same-key retry. Recheck each
  target revision or occurrence at execution. A changed target conflicts without discarding the
  other outcomes. Use the actual status, add-to-Collection, occurrence removal and personal
  Library removal writers.
- For remote effects keep the target-home receipt until the source has verified and acknowledged
  the result. Recover uncertainty using the original operands and key. Resolve late commits before
  cancellation closes remaining items. Check bounded result pages and state groups without rewriting
  the manifest. Exercise expiry cleanup.
- Require independent account-home location and late-disposition evidence before claiming erasure
  of remote `bulk_effect` rows. A reconciled response alone cannot establish terminal cleanup.

```sh
bun run --cwd services/kernel check test/library/collection-bulk-capture.test.ts \
  test/library/collection-bulk-operation.test.ts
```

## Everything, Liked, Continue, filtering and bounded owner queries

- Create [independent records](records.md#independent-personal-facts-and-library-presence).
  Read Everything immediately after each write. Exercise label-only, annotation-only,
  provenance-only, retained session and holding sources. Exclude a follow-only or curated-only
  work. [Liked](../../capabilities/library/liked.md) requires the actual reaction source.
- Verify tab ordering and ties, current state filters, common shelf mode and [Continue](../../capabilities/library/continue.md).
  Check unavailable and absent destinations separately. Compare exact members across Library,
  selected-state, curated and mounted views. Check canonical ordering and owner-write visibility
  against the native store across pages.
- Exercise the same [filters](../../capabilities/search/filtered-lists.md) over public, private and unlisted sources.
  Include a hidden candidate, unsupported and private predicates, revoked public source,
  unavailable source, another owner, anonymous visitor, token issued before suspension and terminal account.
  A changed source invalidates its old cursor. Check owner, caller, expiry and tampering.
- Verify sparse matching and finite preparation with the [Source contract](../../capabilities/library/collection-source.md).
  Preserve the Members bounds of 16 body statements, 464 History registrations and 429 receive
  or readback units. Include Core, Access, transfer, execution, retries and cleanup. Verify complete
  child declaration, native SQL, closure, currentness, custody and final physical authority separately.
  Retain three-scale page-work measurements and shelf order and progress bounds.

### Read a full page

Use one bounded Semantic presentation batch for the Type facts of full personal shelves and static
curated lists. The selected Type and active release decide keys independently of presentation
overrides. Preserve language, cover and duplicate occurrence order. Exclude lookahead from Semantic
and viewer authority. After foreign reads reauthorize the exact native page. A disclosed Subject
with no keys returns `{}`. Withhold a denied or changed row.

Use [viewer facts](../../capabilities/library/viewer-facts.md) and their
[native cases](../../../services/kernel/test/library/viewer-facts.test.ts) with real vote and merge
commands and the worker, including late selected-row changes. Prepare before checkout, read in
the caller snapshot and finish after release. Preserve duplicate request correlations, exact Entry
precedence, standard-question counted targets and redirected identities.

Keep a present score of zero, a cleared vote, an absent row and unavailable meaning distinct.
Clearing presents as absent but retains private revision evidence. A nonstandard question yields
`unavailable/question`. Identity, currentness or response-size failure can withhold the whole page
without values. Preserve Search's final disclosure. Include caller seeks, repeated observations,
encoding and failure work when measuring. The earlier fixture stopped during schema comparison
before any result. A blocked generator likewise cannot establish typed-client delivery.

## Personal-score shelf order

[Score ordering](../../capabilities/library/personal-score-order.md) uses the owner's current counted vote.
Test `orderBy=personalScore` in both directions after bounded installation. Prepare at most
100 entries per call. Verify rated-first order, zero, ties, unrated entries, both supported
filters, write, clear, counted-target changes, Entry identity and removal. Reject invalid and
expired cursors. Keep the date-order controls.

[Content currentness](../../../services/kernel/src/library/shelf-score.ts) checks question,
identity work and voter standing independently of the visible row batch. Distinguish an
unfinished installation from pending identity repair and ineligible standing. The latter two
remain 503. Check atomic Entry and counted-vote maintenance. After a real vote refresh Library,
Liked and own-vote reads, including the owner's actual units.

```sh
bun run --cwd services/kernel check test/library/shelf-score.test.ts
bun apps/web/scripts/check.ts --host tests/native/library-personal-score.host.test.ts
```

## Following, private counts, History and public disclosure

### Choose the audience of one record

Use [public and private records](../../capabilities/library/visibility.md) and the full Library view. Give one
owner both audiences in a single built-in list. Compare All, Public and Private, including a
selected state. A state transition inherits the previous choice unless explicitly changed.
An audience-only edit preserves identity without recording another transition or repeating
a follow. Test concurrent writes, withdrawal, preference defaults and profile suppression.

Change a Like, Rating, Follow and Favorite independently. Check each producer's public projection
and an anonymous profile visit. Personal notes, labels, dates, exact progress, holdings and
individual upvotes or downvotes stay private. A private record contributes neither a public count
nor a public page boundary. On an exact Subject, test public statuses, current profile visibility
and followed people separately from the visitor's own Follow visibility.

Read a published log as an immutable selection with owner controls. A linked public Collection
or publication requires its own decision. Verify that private edits, imports, payment and
unpublished History never leak through public discovery, sitemaps or notifications.

### Follow and read back authority

Use [private counts](../../capabilities/library/private-follow-counts.md) and the
[native full views](../../../services/kernel/test/library/full-views.test.ts). Verify Subject,
Collection and Realm destinations together. Cover a destination with and without an address,
a changed Realm address and caller-current actions. A follow cannot grant membership.
An explicit unfollow survives later automatic transitions.

- Check the follower's own outgoing count, current target manager and delegated manager.
  Try a stranger, revoked manager, concealed target, anonymous visitor, token issued before suspension and
  caller without scope. Check 401 for anonymous, 401 `invalid_credentials` for suspension,
  403 for missing scope, concealed 404 and unavailable 503.
- Unready projection or unavailable Access cannot report zero. Check signed owner cursors,
  exact identity resolution, receipt replay, duplicate effects, suspension and terminal
  cleanup. Public selection of a Follow cannot publish a private count or expose the owner's
  other edges in full-text indexes or public responses.

### Publish a Collection for discovery

Through the [discovery summary cases](../../../services/kernel/test/library/collection-discovery-summaries.test.ts),
check `publicCollectionDiscoverySource` and the final current
`readPublicCollectionDiscoverySummaries` batch. The mixed Search reader admits 200 identities
in routed 100-key batches. Test exactly 100 and inspect Content's current summary and canonical
destination. Withdraw publication, cross a lifecycle change and remove selected-output authority.

De-identified curated public headers require their retained native authority. A missing dynamic
witness or unavailable population census cannot establish a public result. Measure retained
handles at 64, 512 and 4,096 independently from the mounted Search and Home visits.

## Personal feeds

In [personal feeds](../../capabilities/community/feeds.md#personal-feeds) duplicate Book updates, add authors from one
Collection and pin the copy. Retain followed books, exclude other authors and leave both original
selections unchanged. Verify the signed-in Book Club example and
[mixed source reader](../../../apps/web/src/feeds/read.test.ts) on desktop and phone.
Accounts owns preference conflicts and resets. Content owns authorship, release selection
and exact chapter destinations.
