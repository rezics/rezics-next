# Filter results by a source or place

[Condition grammar](conditions.md#conditions-and-resource-meaning) · [Filtered lists](../filtered-lists.md)
· [Facet admission](facets.md#second-scope-request-and-readiness)

A result kind selects **what** to list. A scope changes **which entries** qualify. Three
different requests can list a Collection, filter its members and ask for values among those
members. They use different proofs of current authority. Advertising one grants none of the others.

## Current authority and preparation

The [Search service](../../services/kernel/src/search/service-scope.ts) creates Scope work
for the verified caller, Access instance, route key and original deadline. Bind the admitted filter,
source, viewer, release, order and current observation through preparation, continuation and
final disclosure. Authorize the complete tree before enumeration. A source reference has to
remain readable even inside a negation. Never resolve a missing source as an empty set.

The [filter types](../../packages/filter/src/filter.ts) and the [HTTP request](../../services/kernel/src/search/http/search-request.ts)
determine the available operands. Discovery adds `kind`, `realm` and `ratingQuestion`.
Subject catalogue requests can require one Collection. Keep resource references out of
saved and dynamic rules.

### Personal Library and Collection members

- `owner.presence` refers only to the reader’s own [qualifying Library facts](../library/owner-queries.md#presence).
  It cannot select another account. A curated occurrence alone can qualify for the Collection
  without supporting Library presence.
- Use [native Collection membership](../library/collection-source.md). A manual match needs one
  eligible occurrence of the canonical Subject. Keep duplicate occurrences editable at the
  source. Read an owner's authorized dynamic definition against current private facts and pins.
  For a different reader use only the complete, currently disclosed published result.

### Search within one Collection

Use `POST /v1/subjects:search` with the ordinary Subject response and no representation selector.
The [request grammar](../../packages/filter/README.md#subject-search-within-a-collection)
requires one positive Collection by itself or along an AND path. For example, a reader can
request 50 Books ordered by one Realm's standard rating.

```json
{
  "filter": {
    "and": [
      { "collection": { "id": "018f0000-0000-7000-8000-00a000000001" } },
      { "type": { "in": ["schema:Book"] } }
    ]
  },
  "sort": "rating",
  "population": { "realm": "018f0000-0000-7000-8000-00b000000002" },
  "limit": 50
}
```

[Admission](../../services/kernel/src/search/request.ts) charges the whole expression, including
the anchor. Require Search, advanced Search and Global Subject read. Use the verified Actor and
Access for both Library and the selected Realm. [Library](../../services/kernel/src/library/direct-collection.ts)
owns fresh native read times and actual Collection authorization. It supplies every eligible
terminal once from a complete curated source or admitted sealed output. A duplicate,
withheld original or non-Subject still consumes work. Authorize a selected Realm before
reading members and close both authorities even for an empty result.

[Execution](../../services/kernel/src/search/collection-search.ts) keeps the residual Boolean
expression including exact quantities, direct tags and exclusions. Check text on current
labels, aliases and descriptions with the installed analyzer. Apply every condition before
ordering the complete selection. No text defaults to name, text defaults to relevance.
Relevance reads the entire matching ID set in one keyed catalogue query. Name and Global
rating ties use the installed name normalizer. [Rating](../../services/kernel/src/search/docs/rating-order.md)
keeps the standard Realm order and Global card figures distinct. Require complete evidence
for both scored and unscored rows.

The [page](../../services/kernel/src/search/collection-order.ts) binds the viewer, exact request
including limit, source supports, release, participating index, predicate outcomes, order
and last tuple. Recompute on Next and repeat proof after projection. Return a full page or
prove exhaustion. Keep responses private and uncached. Omit trending, supplemental recovery,
share preparation and facet previews. [Scoped facets](../../services/kernel/src/search/scoped-facet-admission.ts)
have separate authority. A ranked page supplies no aggregate.

Concealed source returns 404. Unsupported shapes and proven source overflows return 422.
This includes private rule evaluation, owner or mixed operands, descendant expansion, Geo
and alternate sorts. Changed cuts require restart. Inconclusive evidence withholds the page
with 503. No broader query, temporary owner results or saved grants are created.

For `s` requested slots (1–100, default 20), each source seek reserves `B` keys including one
exhaustion key, bounded by Library's 100 keys and `2s + 1`. Two source observations share
`c = min(600, 6s + 3)` candidates. Relevance also reserves two complete keyed reads,
so `2B + 2(B − 1) ≤ c`. At 50 slots that admits up to 75 placements for relevance and
99 for other orders. Requesting 100 slots still admits at most 99 placements. These are
candidate ceilings only. All [physical budgets](filtered-list-cost.md#budgets)
remain release requirements. In particular the selected Realm's authority reads still exceed
the one-backend statement target. Larger owner results need independent preparation admission.

### Preparation authority

[Library preparation admission](../library/owner-search.md#native-preparation-admission)
allows at most one positive viewer-self presence or one viewer-owned Collection. The entire
Boolean population must qualify. Presence under OR gives no authority over the other branch.
A foreign Collection, negative presence, multiple owner scopes or anonymous request cannot
write derived owner data. Use an admitted direct plan or refuse before enumeration.

Require native `collection:read` on the actual resource and source home, the real verified
Actor and command identity, account fences and current source eligibility. The Search grant
and derived [Everything identity](../../services/kernel/src/library/builtin-identity.ts)
supply no such permission. Share the Members basis, quota and deduplication across presence,
Everything and explicit Members reads. Keep locators and basis within 4,096 UTF-8 JSON
bytes, without raw text. Retained text requires History custody and viewer erasure.
A verified reader reaching the Scope adapter alone cannot demonstrate operational authorization
or [complete owner execution](../library/owner-search.md#required-future-native-cases-and-delivery-gaps).

### Agent credits and Zone pages

For an Agent, expand the credit group of the pinned release to the literal OR of its admitted
roles. Charge every leaf to admission. Keep that expansion unchanged for the continuation.
The candidate check must use one indexed existence operation across the group. For a name
search over public credits use [credited text](conditions.md#text-and-order).

[Zone membership](../zone-membership.md) is the union used to read a Zone. A general request
to filter by its configured **page lists** would need a different producer. Require the exact
readable lists from the current head and release. A TypeList supplies its actual type predicate.
A SubjectList needs the bound inverse links predicate, including a null page subject where
applicable. A starter, mount or displayed sample cannot stand in for a list definition.
Reject unrepresentable unions before reading candidates. A direct plan must fit a head and up to
16 compiled page rows inside the shared fixed allowance. No generic `{zone:{id}}` clause is
published by the current filter types.

## Subjects discussed in a Realm

Use `{realm:{id}}` in the admitted request grammar. Require current Realm read access and a
ban check for each reference. Include linked discussions and reviews whose thread, opening
post, board, place and Subject reference remain readable. Protected board access stays native.
A Realm metadata hit, a Space publication or a raw link cannot establish membership.

[Content](../../services/kernel/src/content/realm-subject-source.ts) owns population,
disclosure and maintenance. [Search](../../services/kernel/src/search/realm-scope.ts) retains
the opaque observation for this caller. A source prefix enumerates candidates. A match
distinguishes discussed, complete absence, withheld and unknown. Retain the exact native
observation through revalidation. A locator copied from it cannot authorize a later read.

One covering child can anchor AND. Every OR branch needs coverage. An unanchored complement
requires a complete catalogue source. Evaluate up to 100 candidates in native batches of at
most 32 on one shared allowance. Advance actual 1–32-row prefixes, including rejected rows.
Bound a scoped facet step to 16 such prefixes. Retain progress across sparse windows and
check current release, identity, Realm, catalogue predicate and ordered tuple again before use.
Unreadable or incomplete evidence cannot close an exclusion. A raw prefix or prepared
population alone is never a delivered result page.

Realm-filtered catalogue rows use canonical name order. Unsupported orders need their own
retained tuples. The mounted Realm visit replaces one 20-row window. Bind the actual Realm
before comparing addresses, preserve intent across Space redirects and keep shelf and work
cursors independent. During a failed or pending change, retained prior rows cannot supply
new counts or facets. Exercise revocation, a protected board and sparse continuation through
the [connected visit](../areas/search.capabilities.md#observe-six-connected-journeys).

## Review questions

`{ratingQuestion:{id}}` binds an exact definition revision resolved by the server. Check
`definitions:read` for every distinct reference. A qualifying Subject needs a live readable
review of that Subject and an opening revision citing the question. A review must provide its
own citation and target. A reply additionally needs its own disclosure. Private votes, scores,
credits and attached reasons cannot establish membership. Accounts, Collections and ordinary
discussions have no membership.

The [native bridge](../../services/kernel/src/search/docs/facets.md#review-backed-question-admission)
resolves the identity. [Home’s current review witnesses](../../services/kernel/src/content/feed-reactions.md#native-review-question-witnesses)
apply only to candidates in the original bounded Discovery, Following and Continue windows.
Keep the kind and Space predicates on that same primary. A Subject may have different
witness threads for Realm discussion and the question. Resolve the current question before
enumeration and bind its revision to the cursor. A complete negative can exclude a candidate.
Overflow or refusal keeps the affected lane retryable. A private vote change cannot remove a
published citation. A changed opening or retirement affects the next read. These point
checks cannot supply the complete population and disclosure dependencies required for
general Search execution. Keep that predicate closed until installed.

## Geographic criteria

Catalogue Search accepts a closed `geo: {window}` operand alongside its existing filter. A window is a viewport,
radius, containing point, intersecting Earth GeoJSON region, or readable administrative Subject. Administrative
membership requires the current immediate parent adopted by the geographic directory and a disclosed location
for the result. It has independent meaning from a GeoJSON intersection. The saved rule and URL use the same
normalized operand capped at 16 KiB. [Geo query rules and coordinate limits](../geo.md#earth-api)

Geo admission requires the current direct `geo_read` platform grant and the caller's normal Search, Zone, or
Collection and Subject authority. Search can apply a completely proved small geographic cohort in the native
ranked query. For a larger or unknown population, it matches exact geography within the native rank's current
admitted Subject batches. Explicit `distance` requires a radius and uses exact native distance and Subject ID.
Search evaluates its other conditions and resource disclosure against each bounded prefix before forming a page.

Continuations bind the normalized request, reader, native rank or source cut and the geographic projection.
The native result rechecks Subject and Geo disclosure before exposure. Each Geo-qualified hit carries the admitted
location version. A map can batch-read only those Subjects and display only the matching immutable versions.
If a bounded geographic turn cannot prove a useful page or its end, it checkpoints the native raw position and
already selected Subject locators in existing Scope preparation and returns readiness. A retry with the same
request and current reader resumes that position. A configured Zone sends its existing private 202 continuation
after a checkpoint commits. A successful page rehydrates the selected Subjects and
rechecks the native Search and Geo cuts. Geo-bearing saved Collection rules remain private while Geo
requires a direct platform grant. Configured Zone lists keep their pinned source predicate and Zone revalidation.

Each preparation turn consumes at most three ranked or geographic windows. A geographic window seeks at most
two raw prefixes of up to 100 points or geometries. A completed turn may rehydrate up to 100 retained Subject
locators. Preparation expires after 15 minutes. A reader can hold up to 32 unfinished page records. Retried
requests reobserve the covered physical Search cut, the effective Geo validity cut, and the reader's current
Subject authorization. Current geometry disclosure and the explicit Geo grant still apply at output.
The Geo basis includes the latest effective location validity boundary. Passage of time can change eligible
locations without a projection write. Ranked cursors and retained checkpoints start a new cut after that change.

### Scoped map clusters

Search and configured Zone pages opt in with `geoClusters: {viewport, zoom, limit?, cursor?}` on their
existing POST routes. Search sends the same Geo operand and catalogue predicates. Zone sends its authored
route and the strong `If-Match` revision from the displayed Zone page. The render viewport clips the
proved member selection after its native geographic and catalogue conditions have run. Use the cluster
cursor only with the same reader, selection, render window, and exact current cut.

The first supported cut proves the native selection exhausted with at most 100 disclosed Subjects. As
needed, prepare it in bounded Search turns and retry `503 index_not_ready` with the same request. A proved
101st current readable Subject returns the terminal `422 geo_cohort_limit` for that cut. The map can keep its
independently admitted list and exact pins. The problem body exposes no membership, totals, or cursor.
A successful private response contains only cells and their continuation. Aggregation uses admitted
immutable location versions and rechecks current authority before publication.

### Evidence for retained cluster preparation

A Search Scope checkpoint binds the normalized member request, selected release and Zone, physical Search
coverage, Semantic identity basis, current reader, and Geo projection validity. A command that changes
Gazetteer adoption, source fences, or Subject disclosure advances the native outbox in the same commit.
A home can become unavailable with its outbox position unchanged. Reobserve the Semantic identity basis
before saving progress and before disclosing an aggregate or a terminal limit. Check current native pins,
including source and Subject authority, even while Core still contains the retired geometry. Search
coverage does not identify the Core relay's applied position. An adoption whose immutable geometry
version has yet to reach Core requires a separate projection acknowledgement to prove inclusion.

Keep CAS progress and its covered frontier on the existing Search Scope writer. A later capacity profile
must show that earlier admitted and excluded windows remain valid under one current owner cut, or replay
those windows with bounded private evidence before claiming exhaustion. A positive locator remains subject
to current disclosure. A denied or unresolved candidate provides no reusable decision. A changed cut
restarts from the original query. A signed cell continuation on an obsolete cut requires a restart.

Before increasing capacity, exercise a saved frontier across an earlier positive withdrawal, an earlier
negative becoming readable, and a source or Subject home changing ownership without incrementing its
outbox position. Hold the Geo relay across a native retirement and check the old projection with current
native authority. Race two same-cut completion attempts against the same CAS revision and require complete
membership or readiness. Keep the current cap until the cases establish both completeness and bounded work.

## Cost

Use [the complete list budgets](filtered-list-cost.md#budgets). Charge resource heads, Access,
expansion, release, ban checks and source authority inside the 16 fixed points and 64 fixed rows.
At 32 admitted leaves and 33 refused, check rejection before candidate work. A direct first
round can examine at most 201 candidates across all homes and kinds combined. Realm disclosure
must fit inside the candidate's eight points, including at most four thread checks. An adapter's
per-call limit does not enlarge the page allowance.

Page affected links after protection, move, edit, withdrawal or erasure. Update privacy heads in
the authoritative transaction. Keep bans local to the caller's checks. Discover affected
definitions by index. Include unfinished generations, positions, storage, retries and cleanup.
Use [fixed-output growth checks](filtered-list-cost.md#three-scale-checks) across unrelated
history, homes, linked discussions, owner records and repeated candidates. Require real
owner credentials, cross-home reads, no derived writes for unauthorized shapes and useful
completion without rescanning previously settled work.
