# Collection discovery and member facts

[Library](README.md)

Public listing is a subject-side projection. Private membership and FULL viewer facts require current native reads.

## Partitions

Everything personal lives in the owner's partition. That includes Collections and their members, entries, progress sessions, units and history, copies, follows and published logs. A partition is `route >>> 4`. It is not a physically partitioned SQL table.

The Subject projection of public Collection membership is copied to each subject's partition, carrying only `public_collection_count` and pair rows. A pair is one `subject_collection` row: collection id, collection route and multiplicity. Private and unlisted membership never write those rows. Nothing in a follow, entry, session or copy is written on the subject's partition.

Sitemap discovery uses a partition-major walk over immutable `(route, collection_id)` keys. Resume after
the last candidate examined. [Candidate discovery](sitemap-discovery.ts) reads one caller-budgeted page
of active public identities through `sitemap-page.sql` and the partial `collection_sitemap_public_page`
index. The index includes the exact stored `updated_at`. The caller still decides anonymous disclosure.

## Projection freshness

[Listing](listing.ts) reads a stamped source. [Apply](listing-apply.sql) compares source epoch and
position before changing the pair and count. Keep public-history zero tombstones against a delayed
positive. Never create a subject-side holder for a never-public private or unlisted zero. An independent
reverse cleanup and terminal fence still protect deletion.

See the [freshness contract](listing-freshness-contract.md), [source checks](../../test/library/listing-source-native.test.ts)
and [version guards](../../test/library/listing-version-guards.test.ts).

## Sitemap feeds

Use a partition-major immutable seek. `GET /v1/sitemap/collections` accepts `cursor` and `limit` from 1 to 1000,
defaulting to 1000, and returns `{items: [{id, lastModified}], next}` as defined by the shared content schemas.
This is a bounded JSON discovery feed; downstream sitemap generation consumes it until `next` is null.
The public route uses the shared public read rate limit. Omitting `cursor` starts a walk; an empty string is invalid,
as in the content feeds. Malformed, foreign or unauthentic continuations answer `invalid_cursor`.
Before discovering candidates, the shared collections-group admission checks the anonymous reader. A closed group
returns `{items: [], next: null}` without candidate discovery or a checkpoint, including for bearer callers.
Dependency and deadline failures propagate as unavailable responses rather than empty pages or candidate denials.

Walk partitions in numeric order and seek ascending `(route, collection_id)` within each partition's sixteen-route
interval, using the active/public partial index. IDs and routes are immutable seek keys; mutable timestamps, titles
and curator fields are not traversal keys. Public candidate discovery is only a hint. Before emitting each item,
require current active/public Collection flags and affirmative live anonymous Access, including its platform gate,
even when the caller supplies a bearer. Unlisted, private, deleted and closed Collections never qualify. Profile
Collections-view settings add no veto to an otherwise anonymously readable public Collection. Do not enumerate
personal library state or members.

For requested limit `L`, fetch at most `4L` candidate identities and visit at most four discovery partition intervals
per page. These are separate budgets; fetched lookahead and any unprocessed suffix consume the candidate budget.
Process candidates in seek order, advancing the checkpoint after each processed candidate, including rejections,
and stop at `L` emitted items or a budget. Resume after that processed prefix, never after an unprocessed prefetched
suffix. A short discovery batch proves exhaustion only when every fetched candidate has been processed; a full batch
does not prove exhaustion. Retain an explicit exhausted-partition marker so empty partitions still advance without
an unbounded per-address loop or a request scanning all empty partitions. Short or empty pages can carry `next`;
only established exhaustion of the final partition returns null. Preserve the checkpoint partition's epoch,
including on exhausted markers, and validate it on resume. Partition moves and unavailable authority retain normal
availability/stale-cursor behavior rather than being treated as empty partitions.
Revalidating a resumed exhausted marker counts toward the four visited partitions. An otherwise empty catalogue
therefore makes bounded progress over several requests; a non-null cursor does not promise a remaining item.

Return `lastModified` from the current `collection.updated_at` observed with disclosure. Existing Collection and
member write paths maintain it; this contract adds neither a new write update nor a synthetic generation timestamp.
It does not claim to cover every external subject-rendering change. Traversal is live across requests: insertion or
publication behind the checkpoint may wait for a fresh walk, and cursor replay can observe different current state.

Keep the complete seek position confidential through `src/tokens/list-cursor.ts` WebCrypto AES-GCM, using the shared
async API and required kernel-clock `Date`. Associated data binds `route: 'GET /v1/sitemap/collections'`,
`viewer: null` and the effective query including limit. Use the existing `KERNEL_SESSION_KEYS` rotation: the current
key issues cursors, retained keys decrypt them, and retirement invalidates cursors under that key. Anonymous
continuations are deterministic and timeless under the shared helper's `viewer: null` policy, including when
the request carries a bearer. The account-viewer lifetime does not apply to this feed. The trusted server decoder
recovers the checkpoint; confidentiality protects its representation on the wire and its associated-data binding.
Signed-only cursors and Library-local AES/HMAC wrappers do not satisfy this contract. `sitemap-position.ts` only validates and
maps the typed checkpoint through the [shared opaque list cursor](../../docs/http.md#opaque-list-cursors).

## FULL Collection member facts

`http/kernel.ts` supplies the trusted route key to `collectionRoutes`; the members route passes its admitted
request deadline to `fullMembers`. BASIC keeps its existing wire shape. FULL adds optional `facts` beside `subject`
using the existing Search Fact schema and the actual member Type, independently of a Collection presentation override.
Both views use private, no-store responses. Requested Semantic readiness failure is the standard 503 problem.

[`attachCollectionListFacts`](collection-list-facts.ts) accepts at most 100 raw original member rows,
including duplicate occurrences. It is used for [member presentation](member-presentation.ts),
[Everything](logical-everything-members.ts) and [owner-filtered reads](owner-filter-plan.ts).
[Directory previews](collection-preview.ts) have a separate caller. Any preview using member facts must
pass its entire bounded prefix once after releasing all homes and provide final native reauthorization
and a membership fence comparison. Reuse the same fact producer.

The helper consumes exactly one actual Semantic `readListPresentationFacts` batch. That owner decides current Type
configuration, native public values, original/terminal/related-item disclosure, release and source-tuple fences.
Shared `readSubjectSummaries` preserves summary language and cover handling under its independent legacy 256-ID bound;
no subject details or browser per-row requests supply facts. Commerce rechecks its native Collection/page after foreign
reads, then checks current original-to-terminal identity/epoch equality against both the returned native facts and
summary. Changed identity or source fails closed. Denied/missing entries expose neither a subject nor sibling facts;
only a complete visible no-facts result becomes `{}`. Neither permission nor source authority is cached.
FULL authenticated member pages compose `ViewerPersonalActionsReader` (the mounted
`readViewerPersonalActionsPage`) into `viewerFacts`. Each row retains its original `subjectId` and occurrence `id`
as `rowKey` (the bounded page index for native rows without IDs). Resource type comes from a current native
Subject summary for that exact original ID; missing evidence makes the page identity-unavailable. Duplicate raw
occurrences remain separate and ordered. BASIC and anonymous pages omit the overlay.
The closed wire schema `viewerPersonalActionsResponseSchema` retains Entry/vote/question facts and adds each row's
`actions`: current `allowed: [{action, operations}]`, including `[]`, or unavailable with admission/currentness/dependency.
Page unavailable reasons remain identity/currentness/response_limit with retryable. The retained callable enforces
100 raw rows, 16,384 encoded input bytes before deduplication and 65,536 response bytes without truncation.
Action advice grants no future command authority and is independent of curator controls.
After all personal-action and Subject observation finalizations, the Collection route performs a source-only reread of the exact admitted
branch and compares the ordered source page, including occurrence ID, subject, note, added time, ordering fields and
original `next` cursor. FULL finalization calls `readMembers`, not `fullMembers`, so it does not repeat the shared
Semantic fact producer. A hidden, removed or changed source returns its existing refusal (`not_found`, `forbidden`,
or `stale_cursor`); a source branch that becomes unavailable returns the typed Semantic-unavailable problem. The
optional viewer-facts unavailable value is preserved only when this final source read remains current. A finite
native source observation also compares visibility, curator, revision/generation and reader account lifetime after
the final page read; logical built-ins retain their native source version. No home is held across foreign work.

The existing `CollectionSource` work-context branch admits the native Members or Kind episode on the same live
Core work-step client before Source I/O and rereads native admission and current Source/canonical keys before
returning. Its local metadata, complete-generation seeks, structural membership probes and raw stored/ordinal
pages share the caller's Source reservation. Mechanical handles bind the exact native episode and cannot enter
the ordinary reader branch. Structural evidence grants no Subject readability: the ordinary reader still checks
current original and terminal Subjects, Source, scoped identity and the full private owner formula. Work performs
no foreign lookup while holding the home transaction. Private native capture cannot establish
public or frozen authority. Members and Kind have independent admission boundaries. Kind uses
its distinct native locator and audience/custody admission. Check Members and Kind independently.
Source integration alone cannot prove either path ready.
