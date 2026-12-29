# Public facet discovery

Use a facet to choose among values that qualify for this query. Selecting a value must be
possible through the released filter grammar. Only [result kinds](#kind-count-exception)
can carry count evidence. Keep private sources under their own current authorization.

## Transport and values

[HTTP validation](../../../services/kernel/src/search/http/facets.ts) and the
[request and response types](../../../services/kernel/src/search/facet-discovery-contract.ts)
describe `POST /v1/subjects:facets`. Send one to eight distinct properties in `facets`.
Each entry is `{property, size?, cursor?}`. Size is an integer from 1 through 20, default 10.
A sibling can start while another continues. Use the same admitted `text`, `filter`, `kinds`
and ordered `languages` as the committed query. If searching credited people, preserve
`textField: 'credited_creator'` and its same-credit qualifiers.

For example, a first page of two tag choices for Books uses the following request.

```json
{
  "filter": { "type": { "in": ["schema:Book"] } },
  "facets": [{ "property": "schema:keywords", "size": 2 }]
}
```

A successful `200` response uses this shape.

```ts
{
  facets: [{ property: string, values: [{ value: string, labels: Record<string, string> }], next: string | null }],
  as_of: string
}
```

Return one facet for each requested property, in request order. `next` is required on every facet. `as_of` retains
the existing date-time freshness meaning and does not certify privacy or completeness. No `count`, `total`,
`relation` or `estimate` field, count-based ordering, zero substitute or row-length substitute is permitted.

Values enumerate the current eligible distinct values for the same effective text/filter predicate. Order by
ascending native value key across pages. Use canonical item identity under the published identity
epoch, actual code keys and actual type IDs. Never order by labels or contribution counts. No duplicate canonical
item/code/type values within or across a continuation. Labels are currently disclosed labels selected by the
existing reader language chain. Omitting `languages` keeps all languages. Each value is selectable through the
existing released statement/type filter grammar. Hidden targets or ineligible contributors cannot establish
membership. A curator's or editor's private authority cannot widen this public result.

A successful page fills the requested size or proves exhaustion. Only an exhausted first
page may be empty. `next: null` means no further eligible value at the identified observation.
A short raw window, concealed target or sampled bucket cannot prove that. Preserve already
accepted values on a retry. If a cursor repeats, stop and offer restart.

## Second-scope request and readiness

For scoped refinement send `scope: {kind: 'realm' | 'collection', id}` and the corresponding
`conditions` when applicable. [Shared admission](../../../services/kernel/src/search/scoped-facet-admission.ts)
authorizes every resource, including those under NOT or a true OR branch. Bind the reader,
source, admitted meaning, population and authorization observation before provider work.

- **Collection.** Resolve the native Library Source once for the verified reader. Carry its
  exact observation through Scope preparation, membership, disclosure and value selection.
  Use candidate windows of up to 100 against one shared work allowance.
- **Realm.** Refine [Content's discussed Subjects](sources.md#subjects-discussed-in-a-realm)
  against the complete predicate. Advance at most 16 bounded prefixes per retained step.
  Keep the entire raw position, including rejected rows and terminal seeks.
- **Web.** Include the selected type in the AND filter. Compare the submitted release with
  current Definitions. Preserve the committed request through cancellation and retry.
  See [scoped refinement](../../../apps/web/src/search/refinement/scoped-refinement.md).

Missing or unsafe native evidence returns `503 index_not_ready`. Retry that request under
the same authority. Never fill the picker from a global query when the scope is unavailable.

## Confidential continuation and privacy

Use [confidential Search cursors](conditions.md#global-consumed-frontier) independently for
each property. Bind operation, principal, full query, scope, property, order of languages,
effective size, release, identity epoch and physical observation. Authenticate the original
static request before comparing current dynamic evidence. Carry no private keys, offsets,
retained locators or reusable permissions in the public body.

- A malformed, tampered, sibling or request-mismatched token returns `400 invalid_request`
  with `invalid_format` at the affected cursor pointer.
- Authenticated expiry or changed generation, identity, scope evidence or release requires
  `409 search_restart_required`. An unsafe observation needs readiness.
- Check both contributing Subjects and the values they support. Recheck labels, order, exclusions,
  original and terminal identities and foreign dependencies through
  [final disclosure](publication.md#whole-query-disclosure-and-accounts-discovery).
  Preserve the actual execution through cursor signing.

## Released property roster

Use [`facetProperties(release, types)`](../../../packages/filter/README.md#admission-and-saved-filters)
including structural bases. Group admitted property requests in eights. The roster describes
the schema. It has no population statistics. Use item, code and type enumeration where
admitted. Preserve released range, time and quantity operators and units separately.
A short preview of fields does not define which properties the release supports.

## Kind-count exception

Select one `kindCountLeaf` directly under the outer AND. The broader count query removes only
that indexed kind clause. Keep every other predicate, including nested OR or NOT kinds. Without
a designated leaf the query is unchanged. Authorize that potentially broader population
separately and charge the work to the same page.

- `{value, exact: true}` requires complete current canonical membership. Zero requires proved
  absence. A maintained counter must follow the same population and privacy changes atomically.
- `exact: false` requires distinct current positive witnesses. Display `N+`. No zero lower
  bound is possible. Unknown or unavailable evidence stays unavailable.
- Never count occurrences, sampled buckets, raw index rows, an unverified estimate or the
  visible page length. These rules grant no counts to property values or public hit totals.

The [mixed reader](../../../services/kernel/src/search/discovery-service.ts) can provide bounded
positive evidence on an initial result. A metadata-only request supplies kinds and freshness.
The [directory](../../../services/kernel/src/search/discovery-kind-directory.ts) uses configured
order, localized labels and icons. Page size is 1–8. Unshown kinds remain eligible for hits.
A continuation must never reuse an old count as fresh evidence.

Web keeps eight initial options and one replaceable continuation window. Submit selected IDs
once even off-window. Preserve choices on a cycle, duplicate page or exhaustion and offer a
return to the accepted initial directory. Continue through every page of the
[configured directory](../../../apps/web/src/search/results.md#exact-kinds-and-metadata).
Changing the query retires prior count and cursor work.

## Implementation status and native acceptance prerequisites

The [public facet runtime](../../../services/kernel/src/search/facet-discovery-runtime.ts)
consumes count-free continuation from the configured provider. Captures retain the text,
predicate and requested property in `overflowProperties` with label dependencies for items.
For a release decision follow [the shared fixture](../../areas/search.capabilities.md#check-the-facet-against-the-result)
and the actual [released catalogue builder](../../../services/kernel/test/support/released-discovery.ts).

Use at least 21 eligible values, including at least 12 additional public Concept controls with
a real scheme, adopted assertions, labels and citations. Check sizes 2, 10 and 20 through
exhaustion and refine by each returned value. Include sibling and principal changes, stale
cursors, unavailable evidence, withdrawal before a final read and changes already repaired
while the query ran. Verify whole-request growth separately from the transport and Web visit.

## Cost

### Discover or continue requested facet values

Admit all property requests together under [shared budgets](filtered-list-cost.md#budgets).
Charge contributor and target checks, names, authorization, lookahead, retries, retained work,
rejections and currentness. A direct plan needs a bound on actual SQL and engine work.
Otherwise admit finite preparation or reject before enumeration. The
[retained reader derivation](../../../services/kernel/src/search/cost-retained-facets.md)
describes the single value seek per property. A rejected value withholds the sibling page and
invalidates its generation. Measure native currentness, retained preparation and total work as well
as the values returned.

### Initial universal kind counts and metadata

Share the [mixed-page allowance](conditions.md#cost) with normal hit work. A broader count
that cannot fit stays unavailable. Repeated hit continuations do not fund fresh per-kind
scans. Measure dominant and rare kinds, nested disjunctions, incomplete shards, current
withdrawals and zero witnesses. At [three scales](filtered-list-cost.md#three-scale-checks)
vary corpus, aliases, contributing values, configured kinds and reduction rate independently.
Capture the whole request, including rejected work and the proportion of useful pages served.
