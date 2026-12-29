# Rating questions and facet choices

[Kernel Search](../README.md)

Parsing a question does not authorize using it as a search predicate. Account for each selected resource and retain a current proof of each offered value.

## Review-backed question admission

The mixed request parser now recognizes the closed `{ratingQuestion:{id:UUID}}` leaf. It counts every
occurrence against the shared tree limits before deduplication. Catalogue and stored/saved definitions
reject it; clients cannot supply revisions, witnesses or authorization flags. This parser addition does
not install native mixed-query execution or the feed query parameter. The existing engine compiler rejects
the leaf explicitly until the native selected-population branch is installed, including under NOT or OR.

`rating-question-condition.ts` exports `resolveRatingQuestionConditions(deps, filter, context)`,
`assertCurrentRatingQuestionConditions(deps, conditions, context)` and
`qualifyRatingQuestionConditionWitnesses(deps, conditions, questionId, candidates, context)`.
Resolution takes the expanded admitted request, reparses a private bounded copy, and resolves every distinct
question using original Global `definitions:read` before enumeration. Boolean truth never skips a resource.
The opaque request-bound result retains the complete frozen tree and exact native
`{kind:'reviewQuestion',question,revision}` keys with canonical decimal revisions. Final assertion repeats
metadata and authority; qualification delegates to Content's existing native witness reader, at most 160
positional primary/witness pairs. A refused witness is not complete nonmembership or a complement.

Resolution adds at most 32 native question authority/metadata reads; final assertion repeats those reads.
Qualification retains Content's native disclosure cost in addition to Source work. No execution budget is
inferred from the number of leaves or raw feed candidates. Compose the documented finite native producer
bounds as constants with the retained Source bounds; no runtime price or prepaid funding protocol is needed.
The question key is currently a standalone native bridge type, not a covered Source dependency. Search request
execution still requires its own covered Source population, local baseline enrollment and reduction routing.
Home's selected-question filter is limited to its already admitted lane windows and does not install the Search
predicate or claim population coverage. The Home cursor binds the current question revision and full viewer
selection; no substitute Search Source or observation is introduced.

## Count-free facet pages

An unscoped statement facet owns an independent prepared population, even when the same properties
are eligible for [catalogue hit coverage](../../semantic/docs/baseline-serving.md). One durable value
generation must serve every allowed page size. Its direct home baselines leave room to check the
contributors, targets and terminal seal on small pages. During initial preparation a retry resumes the
same generation. Changing the page size never grants additional serving work to an in-flight page.

The approved [public facet discovery contract](../../../../../docs/capabilities/search/facets.md) is the single owner of the
count-free continuation wire, with types in `facet-discovery-contract.ts`. The public service consumes
`facet-discovery-runtime.ts`: it admits the entire request, authenticates per-property confidential cursors,
resolves immutable native captures and requests one atomic native sibling page. It never calls the sampled
`countFacets` helper. Required `next` represents eligible native lookahead or proved exhaustion; current labels
and native ascending keys are preserved. Captured observation/build/generation locators stay encrypted.

Trusted composition supplies `createSearchService({ facetProvider })`. The provider supplies the actual registered
Source definition, complete pinned meaning, Search generation and `FacetNativeOperations` from
`facet-discovery-native.ts`. `captureFacet` returns a native capture or a one-use phase for grouped statements.
`pageFacets({reads}, context)` reuses the retained consumer execution from preparation and owns
shared nonnull START/FINAL, complete retained preparation, current original/terminal/contributor/target checks and
eligible lookahead across all reads. A sibling page makes one indexed `size + 1` candidate seek; any currentness
rejection retires that value generation before another sibling seek. Its `ready` branch is native evidence, never a
callback that the HTTP caller can provide. Capture and paging share a deadline-only context. HTTP Access
callbacks stay with their owner, including when the request carries no scope. Capture must deduplicate
persisted jobs and resume the finite native frontier. The continuation runtime deliberately admits prepared snapshots only; direct execution stays closed.
Missing native composition returns `503 index_not_ready` with `Retry-After: 1`, never preview values.

`createFacetDiscoveryStorage` in `facet-discovery-storage.ts` implements Search's derived value preparation/storage.
Its `prepareFacetStep(plan,queried,context,meter,readTextObservation?,execution)` consumes the actual Source binding and finite
population, exhausts complete projections, folds the shared three-valued predicate, canonicalizes item targets,
stages and indexes distinct native keys, and commits effects/frontier by version CAS. Text preparation requires
the shared lifecycle's actual immutable PIT. Verify the same Source, predicate, release, dependency keys,
native version and exact Subject type. Only the prepared statement descriptor carries the property marker.
An unscoped ordinary title facet opens the PIT only when its builder evaluates text membership. A ready generation still passes the exact prepared Source execution and page START/FINAL.
One building/current generation, deadline leases, 24-hour idle expiration and
bounded retired-row cleanup survive process loss. No caller can turn these derived rows into Source coverage.

`readFacetCandidates(read,context,execution?)` returns private ordered candidates and their original/terminal
support rows. It returns no public ready verdict or continuation. The execution can reuse a statement
binding only for the original plan, observation and request context. The operation consumes that binding
once. A fresh process always joins again. The native `pageFacets` executor must retain ALL siblings in
its actual execution, share one START/FINAL and validate current contributor/target/foreign dependencies before
turning those rows into `FacetNativePageResult`. `expireFacetStep(context)` reclaims at most 999 derived rows per
step after marking the generation unavailable. These storage operations introduce no capture/bootstrap, Source
mirror, scheduler or ACK writer. Shared native consumer capture/repair remains the sole lifecycle owner.

### Statement contributors

For an unscoped statement facet, Search prepares a `facetPopulation` descriptor for exactly one released
property. Its [custody](../public-filter-custody.md) records no hit rows or claim of hit exhaustion.
The same bound consumer still enrolls, verifies and acknowledges its native Source population at all homes.
There is no need to materialize every matching hit to enumerate a different set of values. The hit reader,
catalogue publication, type enumeration and scoped membership paths retain their independent limits.

Semantic enumerates every active original for the property in route and Subject order. It includes
unindexed overflow candidates and originals that may later be excluded. A missing selection state,
pending selection work or inaccessible source withholds completion. Each step checks the same selection
revision, including inserts behind the cursor, and retains the next exact key. A terminal empty seek is
required even when the first seek returns no candidates. A complete projection and all current eligibility
checks still govern each contribution. Terminal preparation reopens that frontier and records the
exact revision of each occupied range. FINAL checks the retained generation, reset, dirty ranges,
readiness and terminal seek alongside the native execution. A change invalidates the build. A pending
proof allows a retry on the same cursor.

A current delivery verifies every contributor, redirect original and terminal, target label and lookahead
before releasing any sibling. When the observation has its own complete coverage, the support execution
can use the [direct FINAL](../../semantic/public-filter-facet-final.sql) once in the current request.
It checks the same START, capture, registration, release and current privacy controls. A borrowed
publication, subscription or hit window cannot use that path.

Default public Search composition supplies `facetProvider` from the same Access-bound runtime. Prepared facet
captures keep the admitted text/filter and add the requested property to `overflowProperties` (name order for
item labels) so Source coverage includes value membership without a second facet protocol. A preparing capture
hands its exact native repair locator to the same durable Search worker used by Subject pages.
When a statement needs its own population, one home-zero transaction reserves its original
Source bootstrap, assigns the registration's initial work and retains the due repair. Enrollment
starts in the worker. A lost HTTP reply leaves that same revision visible to the regular due sweep.
Another reader can wake the original delivery without resetting its lease or enrolling the same
homes. A host without a preparation worker can attempt one inline repair step.

A fresh batch of two or more unscoped statement facets without text or credit qualifiers first
captures each property in request order. Search then opens each available execution and verifies
its START. Pending captures and queries hand off their own repair at the point of refusal.
Only then can foreground value construction spend the remaining time. Each phase charges its
incremental work once to the same ledger. Resuming a phase retains the original per-property
step limit and request deadline. An expired request can leave an unvisited suffix even during
capture. An explicit retry reopens the durable frontiers with new executions. All requested
properties still have to pass FINAL together. Type, scoped, text and cursor requests keep the
original per-property order.

A statement cursor presents its original observation after authentication. It can reopen that
descriptor only. A temporarily missing proof withholds the page. A replaced or closed descriptor
requires a restart. For an independent, adopted statement an outstanding acknowledgement alone
can mean first enrollment. Once a relevant write advances that same registration beyond the
captured generation, the old receipt cannot settle it. After Search closes the exact observation
and Source records retirement, a fresh read may release the matching delivery pointer and start
one successor within the original budget. A cursor never requests that successor.

An edit to another property on a returned Book or Concept can leave this filter current
while moving one of its witnesses. FINAL compares the existing point reads with their own
baseline. A later position under the same unfenced owner, at or below its current head,
confirms that this witness changed. Missing or inconsistent evidence only withholds the page.
A fresh public Book request can reserve the affected list after retirement. It returns no
values from either generation and shares the original deadline. Continuations never reserve work.

For the public Book catalogue, the worker also builds keyword and genre values after enrollment settles.
This applies only to the unscoped, text-free Book type filter with the single matching property in
name order. The same durable locator records the property. It carries no viewer, text, cursor or result.
Each batch reopens the original adopted observation, verifies the active generation and release, and
starts a current execution. The worker resumes the stored frontier, even after the reader leaves or a
process restarts. A stale job cannot open a replacement observation. When a concurrent reader
withdraws its descriptor, confirmed Search closure and Source retirement cancel the obsolete job.

A fresh, unscoped [asset selection](../asset-facet.ts) can request the same value builder
after the property passes its own START. The filter must select both asset types and one
model or sprite kind. It can include released values from that family's option fields,
a whole triangle range for models or all four exact grid measurements for sprites.
Search keeps every admitted selection, including format and licence on their own lists.
Text, credit, a separate result-kind restriction, Type options or a cursor exclude this path.

When a generation is missing, the reader spends its original deadline on one
[conditional insert](../public-preparation-asset-facet.sql) before acquiring a build lease.
Even an unsuccessful attempt charges the observation, registration, locator and attempted write.
The existing due sweep can deliver the original job and a property hint until the observation
expires. A conflicting delivery keeps its revision and delay. A lost reservation or pending
enrollment may require another visit. The worker reconstructs the exact capture from the
adopted Source definition, including ordered dependencies and name order for rig targets.
A new execution must match that definition and pass START before any step can commit.
Only a reader can disclose values after confirming the current contributor and any item target.

Other facet plans retain the request-driven builder. A fresh read still checks the complete
generation and every START and FINAL condition before supplying any values.

The selected resolver is Source's `PublicFilterSourceBinding.resolve/join`, never another reader. The sole Semantic finite
population factory is `createFacetPopulationSource(config: Parameters<PublicFilterSourceFactory>[0])`, with
`readFacetPopulationPage({population,frontier,inputLimit,subjectLimit,capture})` and types in `facet-population-contract.ts`.
Missing generation or meaning still returns `503 index_not_ready`.

Scoped facet preparation, execution and current-reader admission are constructed from Search's Access
observation port (`facet-access-port.ts`). `createScopedFacetApplication` owns Collection and Realm adapters plus
admission; composition `search-access.ts` maps `AccessUnavailableError` and public `ProblemError` codes onto the
existing native closed statuses (`unready`, `changed`, `unavailable`). Default public runtime and `createSearchService`
bind that adapter. `scoped-facet-source.ts` no longer imports Access or HTTP problem types.

Collection facets seed the exact native Collection Source observation through the installed Library capability with
the verified reader before normal Scope preparation. The same committed text/filter predicate is prepared against
that release and evaluated for every current member candidate; the retained source observation is rechecked before
and after each candidate and membership read. Collection preparation and later membership work share the request's
finite `ScopeWork` ledger. Each native candidate prefix is capped by the requested useful-page window and the
Library Source ceiling of 100 keys. A changed Collection observation retires continuation with
`search_restart_required`, allowing the corrected first traversal to resume.
