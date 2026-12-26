# What establishes that a Search write is visible?

[Current contract](../../../services/kernel/src/search/README.md)

Compare an acknowledgement of receipt with the first successful query by an independently admitted reader.

## What established systems support, and what differs

### OpenSearch Security: authorization inside the searchable view

Official [DLS documentation][os-dls] describes role-specific document restrictions expressed as queries, evaluated at
Lucene level or by query rewriting. [FLS][os-fls] restricts readable fields, including subfields; fields used by DLS
must remain available to its query. Neither feature is a promise to consult REZICS's current Semantic/Content fences.

The source confirms the distinction: [`DlsFlsFilterLeafReader.DlsGetEvaluator`][os-reader] derives permitted live-doc
bits from a DLS query and intersects deletions; [`applyFilterLevelDls`][os-filter] installs the restriction into the
search query and checks special hybrid branches. These operate on the index's readable state. If the document's
indexed public flag is stale, a correct query against that flag can still allow a now-hidden source document.
Changing roles can change a query restriction, but it does not independently update stale external fact evidence.

OpenSearch's [Search API documentation][os-search] also states that `post_filter` affects hits but not aggregations.
Consequently a post-filtered hit list cannot justify returning its original aggregation counts as authorized counts.
REZICS's application disclosure has the same accounting obligation even though it runs outside OpenSearch.

**Supported:** apply the restriction on every disclosure path, and examine counts separately. **Not supported:**
using DLS/FLS, a successful engine refresh, or an indexed public flag as a substitute for current source fences.

### Sourcegraph/Zoekt integration: repository scope and a mirrored authority

The inspected Sourcegraph path resolves private repositories through the application database:
[`privateReposForActor` and `GlobalTextSearchJob.Run`][sg-search]. The repository SQL installs authorization
conditions in [`repos.go`][sg-repos]; [`ApplyPrivateFilter` and `Generate`][sg-scope] intersect the resulting repository
scope with the Zoekt query. This is evidence for application authorization constraining search. This particular
path **prefilters repository scope**; it is not evidence for a universal live post-check of every code match.

The authority is also different. [Sourcegraph's permission-sync documentation][sg-sync] describes periodically
mirrored code-host permissions, on-demand jobs, bounded scheduling/concurrency and rate limits. Revocations can lag
until a complete sync cycle, and initial permissions can gradually add search results. Thus a check against its
local permissions database is not an instantaneous check against its upstream code host. That documented consistency
tradeoff does not justify accepting stale evidence under REZICS's next-read fence contract.

[`permission_sync_jobs.go`][sg-jobs] persists jobs and transactionally suppresses duplicate queued user/repository
jobs, replacing lower-priority work where necessary. This supports durable coalesced asynchronous refresh as a real
practice. It does not prove REZICS's in-flight generation rules, bounded witness traversal, source dependency routing
or eventual recovery of every filtered candidate. Those need local verification.

### OpenFGA: search then check, and explicit consistency choices

The closest direct evidence is [OpenFGA's search integration guide][fga-search]. It separates metadata filtering and
sorting from authorization, recommends batch-checking search results, and explicitly describes building a local
index from tuple changes followed by a final check to remove revoked permissions that have not reached that index.
That is strong support for REZICS's candidate-index/current-check separation. It is not evidence for a fixed witness
fallback count or a promise that checking candidates can recover objects absent from that index.

The inspected [`ListObjectsQuery.evaluate` fallback][fga-list] sends reverse-expansion candidates requiring residual
evaluation to Check and emits them only when allowed. It bounds concurrent work, results and elapsed time; it waits
for in-flight checks and handles deadlines. This file also has a newer optimized pipeline path. The cited fallback
demonstrates candidate verification, not a universal SQL-row bound, a paginated exact-total contract, or REZICS-style
unknown-and-repair semantics. A result/deadline limit alone cannot prove complete enumeration.

[OpenFGA consistency documentation][fga-consistency] says the default can use cached results while higher consistency
skips caches and reads the database. A cached allow after tuple revocation is not equivalent to REZICS checking its
current fences. [Read Changes][fga-changes] supplies ordered tuple additions/removals but excludes authorization-model
changes. Its [implementation][fga-changes-code] accepts page size and continuation state and retains the input token
when no new changes are found. These support incremental repair inputs, not automatic completeness of every derived
projection: model/release changes and dependency invalidation still require explicit coverage.

### SpiceDB: bounded batches are not bounded graph proofs

Authzed's [list-endpoint guide][spice-list] recommends fetching candidate pages, checking them in bulk, and using a
cursor. Its example continues until the output page fills; that loop has no fixed candidate-work ceiling. REZICS's
three-round stop is a stricter local budget that trades page fullness for bounded foreground work. It is not an
externally recommended number. The guide also recommends a common permissions revision across bulk calls.

Source [`lookupresources2.go`][spice-lookup] uses seek cursors and dispatch chunks, then performs residual checks for
intersections/exclusions. Crucially those checks carry the **same revision** as the lookup. Its check hints concern
known graph subproblems at that revision, not an old imported-statement identity that must be validated against
independent current fences. Caveated membership with missing context is also distinct from REZICS exhausting a
witness budget. Superficial similarity in the word “hint” does not establish equivalent authority or uncertainty.

[SpiceDB consistency documentation][spice-consistency] explains freshness tokens and the New Enemy Problem, and warns
that latency-oriented reads can be stale. Revision selection gives explicit temporal semantics; even fully consistent
reads use a snapshot selected at request start, not every later concurrent write. This supports stating a precise
read boundary. It does not require REZICS to introduce a token/proof cache, a publication barrier or graph storage.

[fga-changes]: https://openfga.dev/docs/interacting/read-tuple-changes
[fga-changes-code]: https://github.com/openfga/openfga/blob/57b39bc3dcc12f92270602bc01eb933ca4accfbe/pkg/server/commands/read_changes.go#L71-L142
[fga-consistency]: https://openfga.dev/docs/interacting/consistency
[fga-list]: https://github.com/openfga/openfga/blob/57b39bc3dcc12f92270602bc01eb933ca4accfbe/pkg/server/commands/list_objects.go#L306-L700
[fga-search]: https://openfga.dev/docs/interacting/search-with-permissions
[os-dls]: https://docs.opensearch.org/latest/security/access-control/document-level-security/
[os-filter]: https://github.com/opensearch-project/security/blob/f199729d604987b537336ab870b9d575c756e4ab/src/main/java/org/opensearch/security/configuration/DlsFilterLevelActionHandler.java#L299-L363
[os-fls]: https://docs.opensearch.org/latest/security/access-control/field-level-security/
[os-reader]: https://github.com/opensearch-project/security/blob/f199729d604987b537336ab870b9d575c756e4ab/src/main/java/org/opensearch/security/configuration/DlsFlsFilterLeafReader.java#L145-L188
[os-search]: https://docs.opensearch.org/latest/api-reference/search-apis/search/
[sg-jobs]: https://github.com/sourcegraph/sourcegraph-public-snapshot/blob/c864f15af264f0f456a6d8a83290b5c940715349/internal/database/permission_sync_jobs.go#L301-L406
[sg-repos]: https://github.com/sourcegraph/sourcegraph-public-snapshot/blob/c864f15af264f0f456a6d8a83290b5c940715349/internal/database/repos.go#L1278-L1289
[sg-scope]: https://github.com/sourcegraph/sourcegraph-public-snapshot/blob/c864f15af264f0f456a6d8a83290b5c940715349/internal/search/zoekt/zoekt_global.go#L68-L87
[sg-search]: https://github.com/sourcegraph/sourcegraph-public-snapshot/blob/c864f15af264f0f456a6d8a83290b5c940715349/internal/search/zoekt/indexed_search.go#L656-L725
[sg-sync]: https://sourcegraph.com/docs/admin/permissions/syncing
[spice-consistency]: https://authzed.com/docs/spicedb/concepts/consistency
[spice-list]: https://authzed.com/docs/spicedb/modeling/protecting-a-list-endpoint
[spice-lookup]: https://github.com/authzed/spicedb/blob/7e7420c3f541648971b70642691ef86cac00a6cc/internal/graph/lookupresources2.go#L340-L660
