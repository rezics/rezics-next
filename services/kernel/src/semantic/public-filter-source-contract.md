# Public filter source and privacy reduction log

Follow a query from native facts to disclosure.

1. Check [selected facets and preparation](docs/filter-facets.md) and [the baseline](public-filter-coverage-baseline.md).
2. Verify [population metadata and enrolled keys](docs/filter-population.md).
3. Observe [reductions and acknowledgements](docs/filter-privacy.md) on the exact execution.
4. Check [native races and cost](docs/filter-acceptance.md) and
   [Search settlement](../search/public-filter-consumer-contract.md).

A single refreshed row, an empty blocking list read after repair or a successful consumer callback
cannot certify a whole query.

This contract owns the native Semantic Source, retained projection and privacy log, captured-window
repair verification and registration-home ACK binding. The adjacent TypeScript file defines the shared
protocol; `public-filter-source.ts`, `public-filter-source-binding.ts` and their native storage implement it.
The installed maintained population and default-root implementation remains Search-owned. Source delivery
and typing do not establish native acceptance, physical growth bounds or whole-journey readiness.

The shared authority is [Filtered lists](../../../../docs/capabilities/search/filtered-lists.md). This boundary follows complete
indexed observations, immutable accepted meaning, public disclosure now, same-statement qualifiers and the existing
pure matcher. It selects the per-home reduction log with property/order-key narrowing and all-home logical coverage. It does not revive sampled witnesses,
leaf verdicts, final replay, home certificates or an identity-basis sweep. Original `subjectSource.read/count`,
256 IDs **per native Source call**, the separate 64-envelope relay limit and Search's source-chunk repair stay intact.
No private Library predicate or fact enters this projection.

## Native evidence and authority boundaries

| Actual export/call site                                                                                                            | Relevant evidence and limitation                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `semantic/search-source.ts:subjectSource`                                                                                          | `read(partition, ids)` uses a repeatable-read snapshot and `core.partition.position`; `count` is internal population accounting. Neither is a bounded complete selected-facet stream. Its absent position fallback is not adopted here.     |
| `search-source-subjects.sql`, `search-source-position.sql`                                                                         | Subject route/id, visibility, `security_revision`, `current_release`, redirect and real bigint partition position.                                                                                                                          |
| `search-source-facts.sql`, `search-source-adoptions.sql`, `search-source-statements.sql`                                           | Current snapshot implementation folds fact history, resolves Global adoption, filters hidden/disclosure/retraction and excludes relations. These queries cannot be copied as a bounded whole-degree page.                                   |
| `semantic/slots.ts:resolveSlot/latestAdoption/currentAcceptance/slotView/expandSlot`                                               | Compact virtual selection versus expanded candidate/adoption state. `slots-read-compact.sql` joins actual revision/release; `slots-read-selection.sql` preserves selection ordinal. `resolveSlot` currently reads all compact slot history. |
| `semantic/candidates.ts:proposeStatement/decideCandidate/adoptCandidates`                                                          | Native editorial operations allocate real subject revision and immutable candidate identity; inspect exported names in this module when wiring, rather than installing a second selection interpreter.                                      |
| `semantic/subject-page-candidates.ts:pageSubjectPageCandidates`                                                                    | Native bounded `(route, subject_id)` candidate window; `size+1` sentinel is not consumed. Includes excluded subjects. Its cursor observes partition epoch/position, not public permission.                                                  |
| `semantic/candidates-read-subject-revision.sql`                                                                                    | Latest actual `semantic.revision.revision` for the original subject, not an event timestamp or transaction UUID order.                                                                                                                      |
| `semantic/statement-disclosure.ts:withPublicStatementReader/statementAudience/withStatementReader/readStatementAs`                 | AsyncLocal reader can expose private evidence. New public producer must explicitly use the public audience, including inside an editor's request context.                                                                                   |
| `semantic/statement-disclosure.ts:disclosureAccount/keepStatementPrivate/changeStatementDisclosure`                                | Native account-target consent storage and terminal retraction, including `accountAgentsForSubjects`; no account epoch/generation is invented.                                                                                               |
| `semantic/disclosure.ts:readCandidateDisclosure`, `semantic/moderation.ts:readSubjectVisibility/moderateSubject/moderateStatement` | Current candidate/subject moderation and security revision; these do not establish whole-query negative/order safety.                                                                                                                       |
| `semantic/fences.ts:sourceTuple/readAnchoredFences/enforceSourceFence/candidateSources/withoutFencedEntries`                       | Actual revision-source provenance and tuple routing; `content/source-fences.ts:readFences` accepts at most 100 tuples and groups one native partition at a time.                                                                            |
| `semantic/references.ts:readSubjectReference`, `semantic/read-item-identity-version.sql`                                           | Original identity and terminal redirect require separately released/reanchored reads. Identity-only revision is insufficient for selected-fact changes.                                                                                     |
| `search/source.ts:IndexedStatement/SubjectSource`                                                                                  | Scalar facet values and same-statement item qualifiers; no candidate/source identity and no full dependency list. Existing `number` quantity matching stays unchanged; privacy positions never convert to Number.                           |
| `search/current-leaf.ts:holdsCurrentStatements`, `search/current-filter-plan.ts:compileCurrentFilter`                              | Pure same-statement and Boolean/unknown conformance; neither observes authoritative privacy heads.                                                                                                                                          |
| `command/command.ts:runCommand/currentCommand/commandTime/mintReadTime/authoritativeTimeValue`                                     | Actual authorization-before-receipt, live transaction T, serializable attempts, event validation and partition fencing; command callbacks run before receipt/outbox, never on replay.                                                       |
| `command/fence.sql`, `partition/partition.ts:readPartition`, `route/route.ts:partitionOf/routeOf`                                  | Native home is one of 4096 partitions containing 16 routes; partition position advances at successful command fence. Ownership epoch is independent of catalogue identity epoch.                                                            |

`semantic/public-filter-source.ts:publicFilterSource(config)` installs the native
`readPublicFilterProjectionPage`, home `readPrivacyReductionHeads` and `readPrivacyReductionPage` readers.
`recordPrivacyReduction(tx, reduction)` appends the original privacy log and keyed pending barriers in the
actual authorized writer transaction. Its installed population reader uses maintained native coverage; repair/ACK alone cannot substitute for it.
All methods return actual counted work even on changed/unready/unavailable outcomes. Invalid shape or impossible
route/digest/limit rejects before enumeration. Missing metadata is an explicit unready/unavailable result.

Search owns the canonical `PublicFilterQueriedObservation` in
`search/public-filter-consumer-contract.ts`; Source imports and re-exports that EXACT type. Its only snapshots
are actual PIT or immutable prepared build/generation. The closed `PublicFilterConsumerOperations` and test-only
`test/search/support/public-filter-consumer.ts:createPublicFilterConsumerFixture` / `PublicFilterConsumerFixture`
are committed shared contracts. The production
`search/public-filter-consumer.ts:createPublicFilterConsumerOperations` installs the actual capture and
repair job against native custody. Source never exports the test helper from production or clones its
engine, registration, Source or ACK implementation. Missing population authority still prevents serving.

The selected native public Source binding declarations now live in
`public-filter-source-binding.ts`: `NativePublicSource`, `PublicFilterSourceDefinition`,
`PublicFilterSourceBinding` and `createPublicFilterSourceBinding(pool, routing, access)`.
`resolve({source, meaning, capture}, context)` must resolve the actual Source instance and full immutable
compiler input to a native definition. Meaning has exactly the own fields `{digest, release}` and pins the full
accepted Definitions release, with at least one compiled concrete Subject type. A release with an empty `types`
map is unprojectable and rejects before Source configuration or publication; a valid release digest alone does
not establish projectability. Full retained release bodies meet the same rule; an owner reference still resolves
the actual stored release. Candidate type membership comes from `capture.filterDocument`; each projection uses
the actual Subject type to select that release's facet declarations. Extra descriptor fields reject. Native
read-definition, projection-build and replay identity retain the release digest plus their existing Source,
Subject, capture and frame keys. Prior populated derivatives require the controlled owner drain before the
release-only schema migration; no legacy descriptor is read as the new shape.

The current release-only migration admits only an empty derivative state. It locks and checks the retained
read-definition, projection-build, replay, bootstrap, bootstrap-account, repair-step, repair-advance and
population-start relations before changing immutable identity keys. Any retained row refuses the migration;
no ID, capture, digest or row is rewritten, reconstructed or deleted. Fresh canonical schemas may proceed.

Populated operator cutover remains blocked until native retirement authority exists for every old derivative.
The bounded plan is to quiesce old definition/bootstrap/projection writers and Search consumers, finish or
close their exact original executions through their native APIs, then verify keyset-bounded custody disposition
and absence under that quiescence. Search separately owns registrations, observations, scope/prepared/facet/
suggestion derivatives, references, PITs, executions and coverage pages; Semantic absence proves none of them.
`closeObservation` and registration retirement do not remove Source definitions; bootstrap abort does not
remove its immutable graph; projection dependency retirement leaves the build header. Original repair pages
and published bootstrap custody have deletion guards. These APIs do not establish the required empty state.
There is no authorized populated-data deletion/conversion procedure in this change. Do not reset a shared
database, disable a guard, substitute another type or add an old/new runtime reader to force cutover.

`join({queried, execution?}, context)` resolves native queried observation,
covered cut and retained execution. Source-owned configuration/read-definition rows are persisted and independently
validated; matching strings or constructor identity alone never become registration or Source coverage. Existing
`PublicFilterNativeSource` and `JoinedPopulationRequest` declarations in that module remain intact. The adjacent
`subject-source-key-pages.ts` retains its existing rebuild-only `readSubjectKeyPage` compatibility port separately
from the implemented `SubjectSourceKeyPages.read` native inventory. The admitted support bridge consumes the
installed Source factory directly and does not consume the rebuild interface. Missing fixed-cut or foreign owner operations remain explicitly unavailable.

An unfiltered mixed Discovery PIT window can obtain its complete Subject identity anchors in one bounded native
read. The read resolves current owner rows, public Access and redirect terminals without a statement projection
build. The serving page still completes current disclosure and the independent population final over every raw row.

Retained preparation advances up to 16 contiguous Account homes per call. Search passes the native producer its
current remaining input allowance after reserving 128 inputs for capture handoff and persistence; Semantic further
caps the batch by that allowance and a conservative estimate of 96 fixed inputs plus the compiler-key closure per
home. It does not force an unaffordable home into the batch. The immutable definition and Search registration are
read once per call. Retained cursor reads remain bounded per call rather than multiplying for every home.
Every home still has its own Access enrollment receipt, independently verified baseline adoption, and Source cursor
CAS. Access contention resumes the same bootstrap at its durable cursor. Failed or incomplete enrollment never
advances a home as empty. Native accounting declares the exact number of dependency-key rows admitted by Access's
array insert. Search charges preparation dependency/row points against those actual input keys before candidates
exist, while preserving its global 1,000-key, 4 MiB, deadline and native-point limits. The retained-receipt fixture
rotates `core.partition` and `access.live_copy_domain` together in one controlled owner-migration transaction and
restores both before the distinct fence and content-mutation checks; epoch, fencing, and changed-source
invalidation remain separate evidence.

### Admitted-job support bridge

`identity-source-support.ts:createIdentitySourceSupportReader` consumes those exact definitions and existing
projection types. Its request and result are closed in `identity-source-support-contract.ts`. It independently
resolves the native Source/meaning/capture binding before traversal and again before returning a page.
It reads immutable admitted generations rather than changed mappings or returned hits, and resolves current
terminals only after complete genuine native mapping-step custody and an exact current control-job comparison. Each bounded step releases its home before
reading another home or the Source. Outer completion requires end-of-keyset reads for every admitted input and
completion of every current projection sub-frontier. A progress page cannot certify exhaustion.

The bridge owns `search-source.ts:readIdentitySourceProjection`, an internal operation using the ordinary
anonymous original eligibility, fresh native T and sticky public statement audience before the actual Source
projection. Its asynchronous identity scope admits only an already installed mapping for the exact pending
job and epoch. Existing source, owner, dirty, current redirect and control checks remain. The scope cannot
make a previous mapping, another job, cancellation or moved ownership available and never changes permission.
Ordinary reads outside that scope remain pending. Missing original or incomplete proof is unavailable/unready;
only an actual current original visibility/Access refusal yields a null projection. Full candidate, related-item,
account, source-tuple and field disclosure remain with the native projection producer.

The existing native token sealing primitive binds a bounded support cursor to job/epoch, owner, immutable input
refs, native mapping custody and exact Source definition. It retains only scalar key locators and one native
projection continuation within eight scalar keys and 2048 payload bytes, never source bodies, arrays of originals
or cached allow decisions. Input limits include
examined originals and native projection inputs; one-key steps can retain an original and spend their next step
on its projection. Missing native implementations remain unavailable. This bridge exports no engine writer registration,
drain, ACK, participant completion, publication or account-erasure operation. The few native outcomes in
`test/semantic/identity-source-support-outcomes.test.ts` remain later integration proof, without a stub pass.
`facet-population-contract.ts` owns the adopted `FacetPopulationRequest` and `FacetPopulationPage` declarations.
The sole `createFacetPopulationSource(config)` factory uses exactly the PublicFilterSourceFactory configuration.
`readFacetPopulationPage({population,frontier,inputLimit,capture})` retains native finite creation/change coverage,
immutable definition/meaning/consumer linkage and final validation; opaque observation/frontier locators are never
caller coverage. Limits remain 1..1000 under every lower native cap. Its retained native traversal is implemented;
missing binding/key-page producers still return typed unavailability, never empty completion.

Search's `service.ts:createSearchService`, `public-runtime.ts` and `public-filter-consumer.ts` retain
ordinary query, custody and repair composition; `indexer.ts:createSubjectIndexer` remains its physical writer.
Current whole-page population/finalization authority remains the sequential default-serving obligation. Actual
`semantic/list-outbound-links-by-property.sql` pages `(order_key, target_subject_id, statement_id)` and
`list-inbound-links-by-property.sql` pages `(order_key, source_subject_id, statement_id)`, with Context-over-Global
suppression. Those projected relation keysets are useful native evidence but neither a complete current descriptive
selection stream nor immediate authoritative reduction observation. Their relay positions cannot substitute for
the original native privacy log or its immutable cut.
