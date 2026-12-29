# Public filter consumer

Follow the [installed operations](public-filter-consumer.md) for normal queries.
Use the checks here to validate capture and serving. Then check [refill, final observation and repair](docs/filter-repair.md)
and [native growth and race evidence](docs/filter-evidence.md).

Search owns the canonical `PublicFilterQueriedObservation` in the adjacent type-only file. Semantic must import
and re-export that exact type when closing its population observation boundary. There is no second observation
type and no live/latest-ACK snapshot branch. This specification consumes only committed Source public types and
existing shared FilterDocument, parsed TextNode, SearchPlan/SearchResult, OpenSearch, Pool and KernelClock.

The authority for disclosure, narrowing and budgets remains [Filtered lists](../../../../docs/capabilities/search/filtered-lists.md).
The [Source contract](../semantic/public-filter-source-contract.md) owns native public projection, reduction append
and population observation. The [installed consumer](public-filter-consumer.md) requires the native
producer and [custody](public-filter-custody.md). An execution can disclose results only after current
owner checks and a clean, execution-bound final observation.

The Source meaning pins the exact accepted release, which must contain at least one concrete type. A release
without concrete types is a configuration refusal; an authorized empty population under a projectable release
uses ordinary exhausted-page behavior. Type restrictions belong to the captured, admitted
`filterDocument`; they are not a separate projection-meaning parameter. Every capture retains the implicit
type dependency, including an unfiltered catalogue population. Projection and membership still use each
Subject's actual released type.

## Factory and operation types

The adjacent module exports `PublicFilterQueriedObservation`, `PublicFilterConsumerContext`,
`PublicFilterConsumerCaptureInput`, `PublicFilterConsumerRefill`, `PublicFilterConsumerWindow`,
`PublicFilterConsumerJob`, `PublicFilterConsumerUnavailable`, `PublicFilterConsumerCapture`,
`PublicFilterConsumerQuery`, `PublicFilterConsumerStatus`, `PublicFilterConsumerRepair`,
`PublicFilterConsumerOperations`, `PublicDiscoveryConsumerOperations` and `PublicFilterConsumerOperationsFactory`.

The factory returns the full mixed operations view on the same native consumer. Legacy Subject consumers may
retain the original operations view without implementing mixed methods. Both views share retained execution custody.

The production module exports `createPublicFilterConsumerOperations: PublicFilterConsumerOperationsFactory`.
Its canonical configuration requires the injected `source` and `binding: PublicFilterSourceBinding`, and optionally
accepts a fixed `DiscoveryRegistry`. The [implementation](public-filter-consumer.md) describes native composition.
This is an injected implementation, not default-provider readiness or native acceptance.

### Source bootstrap and retained native custody

Source's existing binding extends to `PublicFilterSourceBootstrapBinding`: begin before native PIT/prepared
capture, adopt the committed observation against the exact original cut, recover uncertainty without recapture,
and abort only after real receiving/physical custody closure. `repairPage` uses the retained bootstrap, queried
observation, execution and frontier. Native Source receipts and own-home advancement include LOCAL and FOREIGN
work. `settle` independently validates those owner records and real Search dispatch/visibility/copy custody for
that same old cut/execution. No caller receipt, callback Boolean, fourth reader or mirror Source is introduced.

The existing Search registration/observation/execution registry owns consumer work, immutable raw windows,
uncertain native effects and visible-winner records. Source definitions import Search's canonical legacy,
mixed and suggestion capture union. Derived batch size/frontier belong to executions and cannot change the root.
Mixed `captureDiscovery`/`queryDiscovery` methods share the same factory, physical custody and required windows;
Account own-row authority never derives from a Subject projection.

An ordinary Subject request can start a new prepared capture after its materializing PIT closes. Search and
Source release the registration claim only when the closed PIT belongs to that exact unadopted serving cut,
the physical incarnation still matches, and no open prepared observation exists for the build. The next request
takes a fresh cut and runs normal disclosure. Redelivery of the retired repair can settle against the closed PIT.

### Retained consumed windows

Capture accepts optional `pageSize` so useful-page callers can set the requested public size `s` and receive the
literal root allowance `min(600, 6s + 3)` over at most three rounds. Legacy callers without `pageSize` preserve
their existing legal size. `PublicFilterConsumerRefill` names an existing execution and an integer consumed prefix;
it never accepts engine keys or changes the retained root plan. Refill size is positive and bounded by the
remaining root allowance and the existing per-query limit.

Every queried result carries a required closed `PublicFilterConsumerWindow`. Its `positions` align with returned
hits and are strictly increasing zero-based ordinals less than `examined`. `examined` charges every raw candidate
for that execution, including canonical duplicates, rejects and any bounded lookahead. `exhausted` is true only
when a successful complete-shard, non-timeout, non-terminated native response has actual end evidence. A refill
consumes the first `consumed` raw positions of its named retained execution, derives the next native frontier from
retained raw keys, preserves unused suffix/lookahead, and persists the actual execution/start/own-row set for each
batch. Revalidation of reused rows and all reads remain charged. Refill does not reset the root allowance or alter
the captured AST/text/order/meaning/principal/physical incarnation.

The page layer can certify EOF only at `consumed === examined && window.exhausted`; otherwise the confidential
continuation retains the actual execution/consumed locator within its existing bound. Native exhaustion does not
replace final `readStatus` authorization. No raw frontier or new authority is public.

A signed Subject continuation that has spent its original allowance can start a prepared capture at its retained
keyset and rating phase. A prepared continuation with fewer remaining candidate slots than the requested page
also takes this path before dispatch. A partial read could advance the only usable execution without delivering
a page. A sufficient remainder still uses the original observation. The successor has its own observation and
allowance. Search can change the read definition and corresponding projection generation only after Source resolves
the predecessor and verifies the same source, meaning, dependencies, predicate and order. The physical target,
incarnation and consumer generation must match.

If an unpublished Subject observation has adopted its original Source cut while receiver
acknowledgments are pending, Search moves its repair work to that observation and retains the
registration's bootstrap pointer. Either snapshot kind wakes the original bootstrap job while
waiting. Only the matching snapshot kind can take the observation after joined
Source and current disclosure checks. A subsequent capture can release the exact registration
pointer once the observation closes or expires. Custody remains responsible for its prior executions.
After the registration transfer commits, closing the opening request's factory must leave the unpublished
observation available to its repair worker. An unsuccessful transfer cannot release local ownership.
The matching reader takes ownership after the registration pointer clears.

## Attached catalogue preparation

If a worker completes an attached Subject build after the opening request returns,
keep its adopted observation on the original registration. Close the materializing PIT
once the prepared rows are durable. The next matching request claims the same observation
before serving, with the ordinary Source, execution and disclosure checks. Releasing
the registration in the worker would discard progress for readers observing Retry-After.

For attached ID order [batch identities](prepared-catalogue.ts) only with a mandatory literal
tag and a positive type bound per alternative. Union mandatory tags at AND, intersect at OR.
Prefer the first direct conjunct. NOT contributes neither bound. Reject text, inverse, Concept
expansion and qualifiers anywhere. Preserve the full predicate. For `s` slots append at most one
durable segment of `min(100, 6s + 3)` raw candidates. Retain original and canonical IDs and
ordinals. Only all-Book plans overflowing the ready allowance may prune revalidated definite
absences of the tag. A full segment without end evidence still needs preparation.

For an eligible tree containing OR or NOT, use an independent ID-ordered PIT on published coverage.
Adopt its immutable definition once. START and FINAL still bind the live cut and all durable rows.
Allow three rounds and at most `min(600, 6s + 3)` examined candidates.
Bind each consumed prefix including rejected and duplicate positions. Keep the unconsumed
suffix and recheck the native predicate and identities on the same cut. A spent continuation
must meet the ordinary successor rules. Profile separately on the same PIT, comparing the entire
response including overflow and the successor PIT.

The ready reader retains its two reads and `2s + 2` candidate ceiling. It checks the original and terminal
identities again, then applies the full current predicate and disclosure rules. Charge preparation and
serving to the visit, including discarded work. An attached capture alone proves no cost bound.

Keep the opening Book or Recipe owner epoch through rating enrichment and retained direct keyword
reads with text or name order. On movement the [reader](disclosure/check.ts) uses the bounded
anchor proof or rereads the entire home batch once. Require the same active epoch, exact closing
position and identical projections for every original. Charge the reread and keep header, relation,
visibility and privacy checks. Never waive pending erasure. Further movement withholds the page.

## Terminal lexical Subject reads

An intrinsic first relevance page needs no registration, observation, PIT or cursor if exhaustive.
Use the physical analyzers and native term frequencies to find a mandatory posting. Apply the
original clauses, boosts, filter and evidence in one complete shard search with lookahead.
Bind the reader and every examined row, including rejects, to a private single-use Source START.

Require the active publication, release, baseline, receiver ranges, pending inputs and original
and canonical identities before hydration and again at fresh FINAL, even for zero hits. Use retained
custody beyond the finite bound and for signed continuations.

For one term with one direct positive or negated keyword, ID or name order can use the
[withdrawal proof](../semantic/docs/baseline-serving.md#serving-from-published-catalogue-coverage).
Nominate by text alone up to page size plus one, even at zero estimated postings. Larger sets
need retained custody regardless of tag selectivity. Check either polarity live for every candidate
and repeat the comparison before FINAL. An unresolved predicate cannot justify an empty page.

After a [receiver deletion](../semantic/docs/baseline-serving.md#incremental-catalogue-withdrawal-on-a-new-store),
a receipt can select this exhaustive path on the clean generation. Recheck publication, dependencies,
literal, identities, predicate and complete window. A generation change separates new Subject captures
from earlier keys. Never revive a signed continuation. If the ACK arrives during the visit, FINAL
must reproduce the opening proof from the same home, generation, physical writer and exact receipt.
A mismatch or another reduction withholds the page. No engine retry, ACK write or borrowed cursor.

## Terminal lexical Discovery reads

An ordinary mixed relevance query can use terminal execution when its mandatory posting is bounded and every
examined native row belongs to Semantic. Search checks the sole alias target and its physical identity before and
after the engine read. Account or metadata candidates, property or credit dependencies, and hit continuations use
retained custody. The kind directory uses the full registered kind set.

Source certifies the active physical allocation, release, dependency closure and original mixed enrollment. FINAL
reopens the exact registration observed at START, checks every examined Subject identity, and compares the
native Account census against the START snapshot. A signed kind-directory continuation pins the original parent
and certified directory scope. Each use rechecks current disclosure, while existing retained directory cursors
still reopen their original consumer.

## Native identity and immutable execution

The exact consumer identity is the existing Source `PublicFilterConsumer`: actual `physicalTarget`, actual
`incarnation`, `consumerGeneration`, `projectionGeneration`, `meaningDigest` and `readDefinition`. The latter two
remain nullable only where the existing Source contract permits it; the public filtered fixture requires both.
The engine index UUID from native settings is the incarnation, never a generated UUID, alias, generation number
or physical name alone. Recreating the same name produces a new registration and cannot inherit any old ACK.
Capture must resolve native physical index metadata, persisted consumer/projection registration, definition and
accepted meaning; neither caller spelling nor equality of two strings establishes this binding.

The snapshot is exactly one of:

- `{kind: 'pit', observation, pit}`: actual engine PIT, resolved against its native retained observation record,
  exact physical incarnation, registered meaning/read definition, immutable admitted plan and covered cut.
- `{kind: 'prepared', observation, build, generation}`: an actually immutable, retained prepared build/generation
  with its native observation record and the same exact binding. A mutable result cache/vector is insufficient.

The observation locator names retained native state. It is not synthetic epoch evidence or a serialized head
vector. A copied, invented, expired, closed, mismatched or unknown locator cannot establish safety. Native PIT
renewal may change only the validated engine PIT locator; it retains the SAME observation, physical incarnation,
meaning, query and covered cut. A prepared replacement has a new immutable generation/observation. Neither kind
can borrow a newer live-target ACK. Expiry or engine loss prepares/restarts; no recapture under an old identity.
Observation and execution identities, PIT IDs, native jobs, cuts and consumer metadata stay off public transport,
including cursor-visible fields. Internal SearchResult totals do not authorize public totals or facet counts.

`capture({plan, snapshot}, context)` requires `PublicFilterConsumerCaptureInput`: the existing SearchPlan
order/size/keyset inputs plus REQUIRED `filterDocument: FilterDocument | undefined` and
`text: TextNode | undefined`. Explicit undefined means no filter/text. This is one small closed capture input,
not a second query-requirements ABI. A compiled-only object is invalid, including when passed from JavaScript.
There are no caller positive-leaf, dependency-key, read-definition or claimed-admission fields.

Expand saved filters with existing `admitFilter` against the configured accepted release before capture, retaining
the actual expanded shared tree. The native boundary revalidates that tree against the SAME factory meaning;
remaining saved references reject. Use `walkFilter` over ALL expanded nodes, including NOT and OR, to reject
OwnerLeaf before ANY native I/O. Admission of owner facts elsewhere, including a saved expansion, cannot authorize
this public consumer. Actual private-source observations remain Commerce's responsibility. No second Boolean
parser/interpreter or per-property whitelist is introduced.

The producer derives its physical plan with existing `compileFilter` (`prefix: 'f', relationOverflow: true`) and
`compileText` (`field: 'search_text', prefix: 't'`), retaining full compiler leaves rather than matched/positive
leaves. Preserve existing boost, overflow-property, functional order, size and keyset semantics. Optional inherited
SearchPlan query/filter/boost/overflowProperties/rating/generation metadata is compatibility evidence ONLY: if
supplied it must match the derived native plan and actual registered physical observation; mismatch rejects before
native I/O. Absence of compiled DSL does not omit semantic inputs. Do not recover a FilterDocument from arbitrary DSL.
Copy and retain the input trees, keyset, derived plan and factory meaning immutably before returning; later caller
mutation cannot alter them. Derive complete filter/text/name/type/id and functional-order dependency keys from
those retained shared inputs, including negative branches, same-statement qualifiers/units and tie breakers.

The Source here is precisely the public catalogue's adopted Global subject population for the configured release
and type, with native original/terminal eligibility and disclosure. It is not a Collection, mounted Zone, private
Source or evidence of those surfaces' readiness. Bind this population to the ACTUAL factory `source` object and its
pool/routing/Access configuration, native registered source/read-definition and physical observation. Caller-created
source/meaning identity strings are never evidence. Retain source identity/configuration with the expanded AST,
text, order, size and keyset in the immutable definition; validate digest against release and registration.
**Concrete runtime prerequisite:** the current `PublicFilterSource` has only projection/head/log readers; it has
no native registered public-catalogue source identity/read-definition resolution port. Source's producer must supply
that binding before this factory can run; it cannot be inferred from three reader functions or omitted from the
retained definition. This closure invents no substitute Source export. Semantic may re-export the ONE canonical
`PublicFilterQueriedObservation` unchanged, not a duplicate PublicFilterQueryRequirements type.

A read-definition identity is derived/resolved by native registration, never accepted as a caller-created string.
Any new semantic input requires another capture. Incomplete initial projection/registration returns `preparing`
with its real native repair job. No partial prepared generation can return `captured`.
Unknown coverage stays unknown under NOT.

`query` executes that retained plan through the existing native Search semantics, complete-shard checks,
source/population authorization and current disclosure machinery for that exact PIT/prepared generation. It
never reinterprets a filter or evaluates a caller list of repaired rows. Its `queried` result returns a validated
renewal when needed. The native `execution` record binds the actual immutable observation, query start cut,
supported filter/order inputs and actual returned original/terminal own-row set. Nothing caller-created replaces
that set, even when it is empty. `preparing` yields no public membership/absence/order evidence.
