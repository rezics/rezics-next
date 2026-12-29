# Global rating order

[Kernel Search](../README.md)

Use the [Rating](../../rating/README.md) owner’s published score and thresholds. Only the Global public figure enters the shared Subject document.

Omitting `population` selects the public aggregate for the Global population and standard question.
Selected Realm rating order admits `population: {realm: ContextId}` for `sort: "rating"` only; all Realm
ordering, including public Realms, stays native. Private Realm figures never enter the public Search index.
[Rating](../../rating/README.md) owns the score formula, disclosure thresholds and privacy rules.
Search uses the published score and does not recompute or reinterpret that policy.

For a [required Collection](../../../../../docs/capabilities/search/sources.md#search-within-one-collection),
[Search](../collection-search.ts) obtains exact figure evidence before slicing. Global uses
the rated Subject snapshot and current public view. A selected Realm uses its keyed native
proof and Semantic canonical name ties. Both include zero before unscored Subjects.
Direct reads repeat the complete order after projection, including empty input. An ordered
owner result proves each slice twice, tracks [off-page changes](../collection-coverage.ts)
and serves only the sealed order. Fresh page proofs, authority and coverage must still agree
at delivery. The [finite Rating scope](../../rating/docs/realm-order.md#exact-subject-sets)
never lends permission across requests. Catalogue-wide traversal applies outside a Collection.

The public figure's `asOf` adapter keeps its RFC3339 grammar and exact original string, capped at 64 characters:
four-digit years, `T`/`t`, `Z`/`z` or numeric offsets, and optional fractional seconds. Time, offset and UTC-minute
leap-second checks belong to [rating-source.ts](../rating-source.ts). Gregorian component validity, including year zero,
belongs to the pure `isCalendarDate` rule at the public `@rezics/filter` entry; Search supplies privately parsed
year/month/day numbers without converting or normalizing the timestamp.

## Selected Realm population

`RealmRatingSource` in [realm-rating-order.ts](../realm-rating-order.ts) is the minimal native Content seam.
Its `observe` checks current Context read/ban authority for the bound principal, standard question and same-population
frozen prior. Its authority identity changes on relevant access transitions; its revision covers the complete
canonical population, native figure revisions, prior eligibility history and predicate meaning. `read` must seek
the complete text/filter predicate in scored-descending then unscored order with the existing name/ID ties,
using equivalent catalogue analysis or complete bounded retained evaluation. A returned page cannot establish
its own population or rank. At most three native seeks and the existing candidate ceilings apply; exhausted
allowances return readiness. [The server](../../server-host.ts) installs
[the native Realm reader](../realm-rating-native.md) with the same Subject source used for Search. HTTP passes
its live Access and Actor. A standalone composition needs equivalent current authority. A denied or missing
observation cannot imply an empty population. Require both scored and unscored phases, with the same canonical
name and ID ties. A scored-only page from Rating cannot establish that order or its complement.
Predicates without a matching native recheck adapter, including owner predicates, remain `index_not_ready`.

The separate native adapter validates population, standard question, prior epoch, disclosure threshold and strict
tuples. Figure and canonical Subject snapshots keep independent home positions; Search validates each source's own
snapshot and does not compare positions across homes. Both phases
use the same eligible-epoch conjunction as Global: a proven stale/missing score or known null prior belongs
to unscored, while failed or denied evidence fails the response. Both phases and the sealed continuation
bind the authority and population revision within the existing eight-value cursor envelope and expiry limits;
changes restart. Authority is checked again after hydration and final response work, including empty results.
Realm ordering adds no public fields, totals or shared caches. Returned hit figures remain Global; the HTTP
response is private/no-store. Mixed-kind discovery and kind-page continuations do not admit this selector.
`normalizePublicRatingFigure` retains its Global-only contract. The compact outcome suite is
`test/search/second-scope-realm-rating.test.ts`; injected native evidence does not claim production readiness.

## Global eligibility and score publication

The rating source is the current public figure for a subject, read with that subject from the same anchor partition
and the same repeatable-read `core.partition.position`. A missing figure means unscored only after a complete,
successful source read. Source failure is unavailable evidence and fails closed. The current figure proof must also
confirm that the figure remains publicly eligible and that its score/revision still matches the indexed candidate;
an indexed score or matching epoch alone cannot prove current eligibility. Verify these checks at publication,
query and final disclosure against the same native figure.

The eligible Global prior has one frozen epoch identity. Below its 50-vote eligibility threshold the native state is
known ineligible and the selected epoch is null; an unavailable native read is an error, not null. Eligible epoch
identities are never reused after invalidation. The index publishes the epoch and score together from one public
figure. It accepts only one positive safe-integer epoch and one finite scalar score from 0 through 10; the mapping
uses a `long` epoch and a `double` score without coercion. Field existence is not a scalar-data validator, so the
source/document boundary enforces these invariants. Unscored state is absent/null; no numeric sentinel or
`null_value` substitutes for it.

## Score and name phases

For the common admitted search predicate `F`, let `P` mean that the selected epoch is non-null, the indexed figure
epoch equals it and `rating_score` exists. Phase A searches `F AND P`, ordered by score descending, normalized
`name_sort` ascending with missing last, then unique `id` ascending. Phase B searches `F AND NOT P`, where the
entire conjunction `P` is one complement clause, ordered by `name_sort` ascending with missing last, then `id`
ascending. A known null epoch makes A empty and B all of F. A real score of zero belongs to A; stale scores and
missing/null epochs or scores belong to B. The common query remains identical in both phases. This native order is
equivalent to scored-first ordering only for a fixed indexed state and the validated scalar-field invariants; it
uses no per-match rating script or fetched-prefix reranking. See the pinned OpenSearch 3.10.1
[field sort implementation](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/search/sort/FieldSortBuilder.java#L410-L449).

Resolve and pin one concrete physical generation before either phase and use it for both phases, count-only searches
and every refill, including searches returning zero hits. Read the selected native epoch before discovery, keep it
fixed throughout the response and read it again before returning. An observed epoch or active-generation change
restarts with HTTP 409; unavailable evidence fails closed. A null epoch at both ends proves only that the current
ordering rule is unscored at both reads: it does not prove that no eligible interval occurred between them. No
transition-history field is introduced.

The existing phase implementation below retains its native request quotas; these do not admit a complete list
plan or replace Performance allowances. Each refill round uses at most two native searches, including any count-only search. A shared raw-hit budget
`q = min(200, 2 * remaining_page_slots + 1)` applies across A and B; the page uses at most three rounds and 600
raw hits. Search advances from the last consumed native hit, including stale or rejected hits, and leaves an
acceptable lookahead unconsumed. Do not advance through an unconsumed A hit, strip the score from an A tuple to
make a B tuple, or synthesize a sort sentinel. A's raw tuple is `[score, name_sort|null, id]`; B's is
`[name_sort|null, id]`. Preserve the engine's null exactly. An engine short or empty response proves exhaustion only for that phase after its tuple; the API must still fill the requested page, establish final exhaustion or return preparation/readiness; timeouts, failed shards, partial responses or early termination do not prove
order or exhaustion. OpenSearch checks tuple arity against the selected sort and preserves returned null sort values
([`SearchAfterBuilder`](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/search/searchafter/SearchAfterBuilder.java#L124-L149),
[`SearchSortValues`](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/search/SearchSortValues.java#L70-L110)).

Current-source rejection consumes and drops an unsafe hit; Search never exposes its old score, relabels it as
unscored in place or reranks it. This phase behavior alone does not establish query-level privacy or complete
current-native order; the required safety observation and acknowledgement govern disclosure. This existing phase implementation does not prove current top-N or complete canonical traversal. Adopted lists require canonical cross-page uniqueness and epoch restart, with preparation where the direct plan cannot establish useful pages. A/B phase totals are internal indexed observations under a
fixed-state theorem only. The initial public response has no rating total, including `lower_bound`; neither live
phase counts nor a disclosed-hit row-length fallback supplies a safe aggregate. A future separately proved safe
aggregate contract may admit counts. A subject can move between phases between searches even when epoch and
generation are unchanged.

Keep released `subjects-search-v2` source and ID unchanged. Reuse it if the fixed server-built phase filters, sorts,
physical target and zero-size count request fit its existing template contract; introduce a new template version
only if the stored source must change.
