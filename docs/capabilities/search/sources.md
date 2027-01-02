# Filter results by a source or place

[Condition grammar](conditions.md#conditions-and-resource-meaning) · [Filtered lists](filtered-lists.md)
· [Facet admission](facets.md#second-scope-request-and-readiness)

A result kind selects **what** to list. A scope changes **which entries** qualify. Three
different requests can list a Collection, filter its members and ask for values among those
members. They use different proofs of current authority. Advertising one grants none of the others.

## Current authority and preparation

The [Search service](../../../services/kernel/src/search/service-scope.ts) creates Scope work
for the verified caller, Access instance, route key and original deadline. Bind the admitted filter,
source, viewer, release, order and current observation through preparation, continuation and
final disclosure. Authorize the complete tree before enumeration. A source reference has to
remain readable even inside a negation. Never resolve a missing source as an empty set.

The [filter types](../../../packages/filter/src/filter.ts) and the [HTTP request](../../../services/kernel/src/search/http/search-request.ts)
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

For [Event timelines](../../../services/kernel/src/search/docs/events.md) use `events-v1` and one
exact `filter.collection.id`. Keep all timeline refinements in `events` and use the returned
`next` cursor throughout preparation. The timeline owns its visit and requires no `Search-Visit` header.

For an ordinary Subject response use `POST /v1/subjects:search` and omit the representation selector.
The [request grammar](../../../packages/filter/README.md#subject-search-within-a-collection)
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

[Admission](../../../services/kernel/src/search/request.ts) charges the whole expression, including
the anchor. Require Search, advanced Search and Global Subject read. Use the verified Actor and
Access for both Library and the selected Realm. [Library](../../../services/kernel/src/library/direct-collection.ts)
owns fresh native read times and actual Collection authorization. It supplies every eligible
terminal once from a complete curated source or admitted sealed output. A duplicate,
withheld original or non-Subject still consumes work. Authorize a selected Realm before
reading members and close both authorities even for an empty result.

[Execution](../../../services/kernel/src/search/collection-search.ts) keeps the residual Boolean
expression including exact quantities, direct tags and exclusions. Check text on current
labels, aliases and descriptions with the installed analyzer. Apply every condition before
ordering the complete selection. No text defaults to name, text defaults to relevance.
Name and Global rating ties use the installed name normalizer.
[Rating](../../../services/kernel/src/search/docs/rating-order.md) keeps the standard Realm order
and Global card figures distinct. Zero ranks before an absent score. The last eligible
member can outrank every earlier one. Never slice in membership order and then rank the page.

The [cursor](../../../services/kernel/src/search/collection-order.ts) binds the viewer and exact
request, including the page size, release, source and order. Return a full page or prove
exhaustion. Keep responses private and uncached. Omit trending, supplemental recovery,
share preparation and facet previews. [Scoped facets](../../../services/kernel/src/search/scoped-facet-admission.ts)
have separate authority. A ranked page supplies no aggregate.

Choose the path for **this reader**. A page of Collections, a Collection’s Members page and
a search for Subjects inside it have [different acceptance cases](../../areas/search.capabilities.md#guest-collection-search).

| Population | If the direct read runs out |
| --- | --- |
| Curator of a stored curated list | [Owner order](#ordered-owner-results) under Library authority |
| Guest or different account on a public or unlisted curated list | [Visitor order](#ordered-visitor-results) on the current canonical source |
| Eligible reader of a sealed public output, including its author | [Visitor order](#ordered-visitor-results) on the selected complete publication |
| Private rule or missing grant | No public fallback. A visitor cannot run the curator’s private definition. |

#### Direct reads

[Library](../../../services/kernel/src/library/direct-collection-proof.ts) proves the whole population
twice, including withheld and repeated occurrences. Search repeats the selection after projection
and rebuilds it on Next. Relevance uses one keyed catalogue search per observation.

A [window](../../../services/kernel/src/search/collection-order.ts) is the most this plan can
examine. The [native cost derivation](../../../services/kernel/src/library/cost-collection-reads.md#direct-collection-search)
includes lookahead, both endpoints and rejected candidates. An eligible visitor projection can
extend it for name and rating without extra display facts. It requires complete terms or
[keyed predicates](../../../services/kernel/src/search/collection-candidates.ts). Global order reads
the score with the Subject. Realm order proves matching figures before and after display.
Additional facts, relevance or a narrower budget can require an earlier change of plan.

#### Ordered visitor results

For guest Collection search and other shared visits, send `Search-Visit` on the first
[Subject POST](../../../services/kernel/src/search/http/routes.ts), each retry and Next. Generate
32 random bytes for the visit and encode them as 64 lowercase hexadecimal characters. Keep the
value in the calling tab, out of addresses and saved criteria. It separates visits and grants
no rights. A client omitting it can still use a direct read. It cannot continue a visitor order.

For a curated Collection in name order, Search can seek a ready shared title index and
retain just the current page while preparing it. Other [visitor plans](filtered-list-cost.md#complete-collection-visits)
can retain a [temporary order](../../../services/kernel/src/search/collection-visit-store.ts)
across requests. Next must continue the same order or restart.
The [read-only Library ranges](../../../services/kernel/src/library/cost-collection-reads.md#shared-collection-ranges)
require the selected publication or a current curated head. [Source maintenance](../library/collection-source.md#preparation-and-canonical-maintenance)
runs independently. A visitor cannot enqueue curator work, fill a private Members slot or
reuse another reader’s selection. Previews, sharing, facets and background reads cannot initiate this visit.

After a committed advance, HTTP 503 `index_not_ready` with `Search-Preparation: visitor`,
`Retry-After: 0` and `Cache-Control: private, no-store` allows a further check. The
[Web controls](../../../apps/web/src/search/scoped-search-session.md#check-a-collection-in-progress)
let the reader stop or resume. They keep the same reader, query and visit. A missing binding,
changed selection or expired continuation can require a fresh opening.

#### Ordered owner results

For a stored curated Collection, the verified owner can
[prepare the order](../../../services/kernel/src/library/members-preparation-contract.md#request-driven-collection-order)
under the shared Library quota. An authorized first-page POST can wake maintenance for a
missing or obsolete head. Enqueuing the wake alone produces no result or progress marker.
A committed advance uses the same private 503 contract with `Search-Preparation: collection`
and `Retry-After: 1`. [Members GET](../library/dynamic-collections.md) has its own protocol.

#### Finishing an order

- Continue after the last consumed reference, including split groups, negatives and duplicates.
  Keep one eligible occurrence witness per matching terminal. For [relevance](../../../services/kernel/src/search/collection-relevance.ts)
  compare batches against one physical snapshot. Lost continuity restarts the order.
- [Change coverage](../../../services/kernel/src/search/collection-coverage.ts) includes both
  endpoints, negative predicates, reader eligibility and rating changes off the page. Reuse
  disjoint suffixes only with a complete proof. Other statement dependencies can require a
  quiet interval. A required historical chain with an active non-Global definition cannot
  supply a durable selection.
- Seal only on exhaustion. Seek by [exact anchor](../../../services/kernel/src/search/collection-ordered-page.ts)
  and sealed count on Next. Recheck current permission, membership, selection and rank
  even when empty. A stored witness grants no access.

Return 404 for concealment. Refuse unsupported shapes such as mixed owner operands, descendant
expansion, Geo and alternate sorts with 422. An unmarked 503 supplies no progress evidence.
[Work budgets](filtered-list-cost.md#budgets) remain release requirements. A refusal or inability
to finish under these budgets leaves a [required case open](../../areas/search.md#collection-search-at-scale).

### Preparation authority

[Library preparation](../library/owner-search.md#native-preparation-admission) needs one
positive viewer-self presence or one viewer-owned Collection covering the whole Boolean
population. Presence under OR supplies no authority over its other branch. A foreign or
anonymous request can use only the applicable [shared read paths](#search-within-one-collection).

Require native `collection:read` on the resource and source home, the verified Actor and
command identity, account fences and current eligibility. The Search grant and derived
[Everything identity](../../../services/kernel/src/library/builtin-identity.ts) supply no such
permission. Share the Members basis, quota and deduplication across presence, Everything
and explicit Members reads. Limit locators and basis to 4,096 UTF-8 JSON bytes without
raw text. Retained text requires History custody and viewer erasure. The owner's ordered path
retains a request commitment and shares quota with queued Members work. It leaves
[general owner execution](../library/owner-search.md#required-future-native-cases-and-delivery-gaps) separate.

### Agent credits and Zone pages

For an Agent, expand the credit group of the pinned release to the literal OR of its admitted
roles. Charge every leaf to admission. Keep that expansion unchanged for the continuation.
The candidate check must use one indexed existence operation across the group. For a name
search over public credits use [credited text](conditions.md#text-and-order).

[Zone membership](../zones/zone-membership.md) is the union used to read a Zone. A general request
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
A directory hit, a publication on a Realm shelf or a raw link cannot establish discussion membership.

[Content](../../../services/kernel/src/content/realm-subject-source.ts) owns population,
disclosure and maintenance. [Search](../../../services/kernel/src/search/realm-scope.ts) retains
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
before comparing addresses, preserve intent across Realm address redirects and keep shelf and work
cursors independent. During a failed or pending change, retained prior rows cannot supply
new counts or facets. Exercise revocation, a protected board and sparse continuation through
the [connected visit](../../areas/search.capabilities.md#observe-six-connected-journeys).

## Review questions

`{ratingQuestion:{id}}` binds an exact definition revision resolved by the server. Check
`definitions:read` for every distinct reference. A qualifying Subject needs a live readable
review of that Subject and an opening revision citing the question. A review must provide its
own citation and target. A reply additionally needs its own disclosure. Private votes, scores,
credits and attached reasons cannot establish membership. Accounts, Collections and ordinary
discussions have no membership.

The [native bridge](../../../services/kernel/src/search/docs/facets.md#review-backed-question-admission)
resolves the identity. [Home’s current review witnesses](../../../services/kernel/src/content/feed-reactions.md#native-review-question-witnesses)
apply only to candidates in the original bounded Discovery, Following and Continue windows.
Keep the kind and Realm predicates on that same primary. A Subject may have different
witness threads for Realm discussion and the question. Resolve the current question before
enumeration and bind its revision to the cursor. A complete negative can exclude a candidate.
Home can continue an unfinished review search at the same source window. An unresolved
refusal leaves that lane retryable. A private vote change cannot remove a
published citation. A changed opening or retirement affects the next read. These point
checks cannot supply the complete population and disclosure dependencies required for
general Search execution. Keep that predicate closed until installed.

## Geographic criteria

Catalogue Search accepts a closed `geo: {window}` operand alongside its existing filter. A window is a viewport,
radius, containing point, intersecting Earth GeoJSON region, or readable administrative Subject. Administrative
membership requires the current immediate parent adopted by the geographic directory and a disclosed location
for the result. It has independent meaning from a GeoJSON intersection. The saved rule and URL use the same
normalized operand capped at 16 KiB. [Geo query rules and coordinate limits](../places/geo.md#earth-api)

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
