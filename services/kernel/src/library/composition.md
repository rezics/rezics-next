# Library composition and query plans

[Library](README.md)

Trace a request from domain capabilities to native bindings before changing SQL, constructors or the growth harness.

## Module layers and measured boundary

Copy lists and disclosed curated-member presentation consume `LibraryCursorCapability`; only
`composition/library.ts` selects Platform's native opaque cursor codec. Binding parameters, original keys, epoch
checks and sparse continuations remain unchanged. Presentation identity consumes Library's `SubjectIdentityCapability`
with its work-bearing reference result, while Semantic owns the existing public `SubjectSummarySchema`,
`SubjectSummary` and complete `IdentityMapping` vocabulary. The manifest declares Library's contract dependency and
Platform's cursor entry; no replacement summary, identity reader or cursor engine is introduced.

Check cursor forwarding, native scope, tamper refusal, Semantic dispatch, historical and current meaning,
identity loss and disclosure in copy construction and domain composition.

Copy applications retain one supplied native account authority, released-definition reader, profile-source reader
and work catalog through create/read/list/update/delete/restore, inventory and condition presentation. Composition
binds the same real producers for server, worker and standalone presentation preloads. Compatibility factories
resolve that installed binding. Current profile selection uses the supplied active-release reader; historical kind,
status and condition meaning uses only each exact accepting release and profile pin. Static operation construction
consumes supplied work descriptions; statement execution shares a separate accounting frame with the original
command/client/deadline. Native locks, open-loan checks,
disposition constraints, receipt replay and subject-disclosure fences retain their authority.

Collection rule authority consumes only `CollectionRuleAuthorityCapability.readAccount`. Composition supplies the
Access-owned `createNativeCollectionRuleAccountAuthority` capability, preserving the original client and account key,
current state/fence and bigint authentication floor. The producer charges the existing command Access ledger;
Library keeps its authority predicates and imports no Account SQL. Existing rule/preparation assertions remain unchanged.

The manifest splits Library by layer. `kernel-library-contract` owns `library/contract/**`: work dimensions, actors,
Source, membership, ordering, capability ports and application result types. Access, Platform, Search, Semantic,
Content and Zones import those shapes from the contract entries, not from the Source runtime. `kernel-library-core`
owns pure route/grant, page-plan, work-ledger, Source classification, membership accounting, identity-native matching,
publication admission, Collection history plans, retention disposition and Progress-operation bound arithmetic. `kernel-library-application` owns Source
capture, owner-query, member preparation, publication admission, Collection mutations, identity-native,
Entry/progress and funded Progress-operation planning/admission; they load without Access, Search, Semantic or Content and run with fake capabilities. Native SQL catalogs and foreign Access/Search/Semantic/Content adapters live
in `library/adapters/**` and are bound only from `composition/library.ts`. `createKernelRuntimeDefaults`, the HTTP
server and the worker call `composeLibraryDomain`. The native preload also installs the same presentation slice through
`composeLibraryPresentation` in the Library binding without a placeholder Source. Facades use composition. Consumers import defining value leaves; shelf and bulk vocabulary
lives in `contract/index.ts`. Gate admission and type dictionaries load independently of maintenance execution,
which supplies the live allocation reader. Progress SQL catalogs are factory-created.

Installed capabilities, bound by ordinary process composition: `authorization` (Access command, fence, deadline and
lifecycle), `progressCatalog` (Access account and Semantic definition/identity SQL descriptors plus shelf-maintenance statement plans), `identityDisclosure` (Semantic original/terminal, active release and committed initiator), `searchPreparation` (Search scope,
owner-leaf and catalogue/owner filter leaves), `contentPublication` (private working versus activated public, plus Content cover readability), `identityNative` (core arithmetic over
the adapter SQL catalog, including Search/current basis miss slots that compose selected `emptySeeks=70`;
`identity-native-bounds.ts` is the compatibility facade) and `sourceCapture` (native Collection Source when pool and
Access are present, including the ordinary-page factory). Compatibility Source, member, publication, presentation,
command-support, session/progress and Entry/progress entries call those composed applications. Public entries:
`kernel-library-contract` `contract/work-dimensions.ts` and `contract/index.ts`; `kernel-library-core`
`core/index.ts`; `kernel-library-application` `application/index.ts`; adapter `adapters/index.ts` and
`domain-binding.ts`, `zone-collection-adapter.ts` plus the existing Library discovery and Access-capability entries.
`zone-collection-adapter.ts` is the Library host for Zone membership work and mounted Collection reads; Zones own the
port and composition binds it.

Source capture stays contract/core-only; its native capability requires the supplied Source for logical
selection and maps nonmatching private-owner observations to `dependency_unavailable` while returning the same
prepared Source and work receipt.

`account-grant.ts` remains a leaf: `grantCapable` takes account fields structurally. Owner-query Search preparation
uses the Library `searchPreparation` capability through existing dependency objects; `CollectionWorkLedger` replaces
Search `ScopeWork` subclassing. The Source adapter ABI keeps Search `ScopeWorkContext` so Search receiving type pins
stay exact; contract `CollectionSourceContext.work` stays unknown so contract/core/application load without Search.
Native source identity, ordinal page bounds and receiving-cost shapes live on the Library contract. Composition
constructs `createScopedSearchLibraryOperations` (limits and receiving costs included) and Search applications
retain that instance through nested calls; `createOrderedCollectionSourceApplication` and
`createMembersWorkDefinitionApplication` are the application facades. Fewest tests: Search's construction suite
pins the installed binding; Library domain-composition keeps its fake-capability coverage.

Composition without both native Pool and Access returns `dependency_unavailable`; member preparation emits
a page only with the producer's unchanged observation, so owner-fence admission remains unprepared.

Captured Collection scopes resolve their native identity against the caller's allowance and combine that receipt
with Search work. Source custody narrows each declared operation ceiling to the remaining original ledger after
identity reads; it never reissues capacity or creates a child allocation.

[Collection mutations](collection-mutation.md) owns mutation layers, effects and focused tests.

[`domain-composition.test.ts`](../../test/library/domain-composition.test.ts) exercises capability binding,
actor and deadline propagation, private working versions, nested admission, original and terminal disclosure,
active release, withheld covers, catalogue and owner filters, native declaration equality and unbound reads.

## Label and tile query plans

Label catalogue, assignment and parent SQL use typed input CTEs and LATERAL primary-key or reserved-source
points so generic prepared plans cannot Seq Scan an owner catalogue. Exact point lookups keep the Access
ROW fences and repeat their key as scalar equalities, because PostgreSQL did not reduce the composite bounds
to the complete index key for the FULL warmup plan. Those `ORDER BY` lists name the index
columns in index order. Point reads take a typed `MATERIALIZED` input row and LATERAL unique
`(route, account_id, label_id)` so the inner is a parameterized `personal_label_pkey` nested loop. Assignment
owner-label pages and desired-tuple seeks use the MATERIALIZED ROW-bounded `OFFSET 0` fence in
`label_assignment_owner_label` order `(route, account_id, label_id, subject_id)`; reserved-source reads use
`label_assignment_reserved_source` order `(route, account_id, subject_id, assignment_id)`. Reserved-source pages
repeat route/account/subject scalar equalities beside their row bounds, so a custom plan with constant UUIDs still
seeks the partial index. Each `ORDER BY` names its index columns in that order, so a custom plan that inlines the
UUID cannot broaden the lookup to route/account and scan unrelated subjects. The store does not `LIMIT 1` or `OR include_deleted` in SQL: `NOT MATERIALIZED` inlined the CTE and Seq Scanned a
small catalogue (FULL warmup 34/34 nodes), equality filters Seq Scan when the UUID is a constant, `LIMIT 1` lets Seq Scan stop early, and `OR` hides the unique index. The store filters
`include_deleted` on that row. They project `createdAt` as insert RETURNING does so Reylo still decodes timestamptz
text. A unique point may be one row or a one-element array; UNION ALL pages are arrays, so the store takes that row
or the first array element. They do not UNION ALL `include_deleted`. Prefix `ORDER BY` names `personal_label_live_name`

`(route, account_id, normalized_name)`. Folded FULL warmup sees 34 `personal_label` parent observations and
zero sequential scans on `personal_label`, `label_assignment`, `entry` and `progress_session`. FULL
entry tiles and active-session seeks drive one integer step from the MATERIALIZED request row that
carries the subject-id array, then a MATERIALIZED one-row point CTE inside LATERAL with the same Access
ROW-bounded `OFFSET 0` fence. The Entry point also repeats route, account and subject as scalar equalities:
the FULL HTTP growth capture showed that the tuple fence alone Seq Scanned `library.entry` at 64, while
the key equalities keep the complete primary key visible to the planner. Active-session `LIMIT 1` stays
after its fence and still names `progress_session_active`. Set, unassign, restore and rename select each named operand once in the one-row request
and read those columns in the mutation WHERE.

Entry-tile and active-session Maps preserve first-seen request order after matching point-probe rows. Entry
growth binds each sort to its captured statement and relation subtree: request-key sorts use requested subjects,
Library entry/session point sorts use requested/present subjects, catalog-only sorts use their declared catalog
statement classification under the catalog statement-count allowance, and other non-catalog sorts retain their
page-work bound. Every statement remains costed. Active-shelf growth owns its seed and analysis connections, records
bounded phase/backend evidence, bulk-loads valid synthetic rows with user triggers disabled while constraints and
indexes remain active, and runs `ANALYZE` only on
`library.progress_session`. The 1/48 page requests, owner separation, three history populations and 64/512/4096
scales remain unchanged.

Source capture, member preparation, owner-query preparation, publication, presentation, Entry/progress and funded Progress-operation planning/admission use
one fake-capability application suite; ordinary composition binds the real Access, Semantic, Search and Content
implementations. Progress planning consumes Access account and Semantic definition/identity descriptors and shelf-maintenance's public statement plans; `session-operation-bounds.ts` is the compatibility facade for SQL runners and work consumption. No guessed allowances, refund, hidden work or reauthorization fallback. Search filter-leaf classification is a composition port. Publication-staging takes population from the stored Source: a catalogue Source requires catalogue leaves and stages Search's public population; an owner Source evaluates every leaf through Search's owner scope and pins the public catalogue observation when catalogue leaves are present. Content `media.ts` is a public cover-download entry. Native SQL declarations stay unchanged, so the new seam adds no query or statement. Missing identity disclosure defers to the native subject resolver. A composed collection-read
without a bound Access adapter is unbound and also defers; an explicit deny still refuses. Journal date preparation stays
before the owner transaction and does not admit a session id as a Collection.

Bounded FULL presentation, subject anchoring and logical built-in member orchestration use Library-owned
capabilities and applications. Semantic's real adapter supplies current Identity mappings, separately prepared original
and terminal reference authorization, and the existing summary observation. Access supplies current account eligibility,
public account projection and immutable contribution attribution. Community supplies current Realm disclosure.
`views.ts` and `transport-contract.ts` consume disclosed schemas from producer contracts; HTTP owns no application
policy. Missing/pending identity stays absent, unavailable identity keeps its reason, and only an explicit Access
tombstone produces an id-free deletion label. Attribution remains keyed by the immutable original account.

FULL keeps ordered related-key deduplication, at most 100 subject IDs, four settled workers and one summary batch.
Original and terminal references retain native checks. Final summary disclosure checks both mapping terminal and exact
epoch after related reads; a same-terminal epoch change is unavailable. Follow and published-log views withhold a
changed summary while retaining their private edge or public snapshot; ordinary FULL refuses. BASIC preserves object
identity and performs no reads. Current account, contribution and Realm observations are checked again before
embedding. Realm follow projections retain Community's existing native callback.

FULL groups [Resource](../../../../docs/architecture/scale.md#resource-identity) targets by family and ID.
A Zone, Subject, Realm and Collection can use the same UUID without sharing a title or destination.
Follow keeps one original family in each account and target-ID slot. A typed command must match that
family, including removal. Implied follows preserve any existing slot. An explicit removal by ID can
still clear the recorded follow after the viewer loses access to the source.

Built-in descriptors and membership remain maintained native truth. The native adapter retains the original private
account/scopes/authentication fence, state reference and index readiness checks, one canonical Source page and opaque
sparse continuation. Only a native empty proof admits an empty first page; no directory miss or unavailable mapping
is an empty result. Original-input capture releases the owner home before the producer's batched mapping read.
No mapping, index, writer, scan, browser inference or availability fallback is introduced. Collection policy/mutations,
Progress and Performance shelf/index writers retain ownership.

Presentation cost includes initial/final owner observations: two public-account points per distinct account, two
attribution batches over the same ordered IDs (chunks of at most 100), and two native target reads/checks per distinct
Collection or ordinary Realm target. The single Semantic summary observation and its final fences, two bounded
original/terminal resolution rounds, existing Source page, lookahead and private facts are additional. Four workers
bound concurrent native reads. Charge each read separately.

Check ordered batches, concurrency, exact epoch changes, final authority, unavailable versus absent and
opaque continuation through the consumer capabilities. Exercise native built-ins, FULL private attribution,
redirected identity and current authority separately.

## Native producers

Native planner projections use Reylo's named compiled `sql` exports and refuse changed projection shapes; root boot registers the supported loader after database creation and before entry or support imports, matching persona/seed.
The shelf-score preparation route uses operation ID `library_shelf_score.prepare`, naming score as the resource and prepare as the verb in the repository's required `<resource>.<verb>` form.
Library outcome children decorate `startWorker`'s live `createKernelWorkModules` list so Content ambient and Semantic domain reach score and progress registrations; `KERNEL_WORK_MODULES` is a registration-name pin.

Library consumes native Access behaviour through `access-port.ts`; the existing domain binding holds that
consumer-owned port and `composition/library.ts` installs Access's native adapter. Shared refusal constructors,
erasure participant lists and work/policy vocabulary belong to Access contract leaves; compatibility entries re-export
those same identities. SQL descriptors stay on their defining Access leaves.

Collection directory/list/order authorization consumes Library `AuthorizationCapability.specializeCollectionList` and Access's funded collection-update preparation bound. Access adapters own the catalogue residual, permission SQL and inverse membership limit (1000); Library directory SQL binds only the admitted curator/public parameter map. Collection mutation and Progress descriptors stay independent.

Native Collection preparation consumes Library's `PreparationWorkCapability` and `ScopeWorkCapability`.
`adapters/preparation-work.ts` specializes them to the original native transaction, locator and ledger. Default
`composition/library.ts` binds Search's `adapters/library-preparation.ts`: it borrows the already registered worker
Search runtime at dispatch and preserves Search's definition meter, Source receipts, ordered prefix and reduction.
Library retains episode admission, before/after Source/Scope/owner checks, checkpoint persistence and conditional apply.
The exact fixed upper frontier, contiguous ACK, captured-prefix recovery, retained cursor, terminal fences, parent,
absolute deadline, Pool and complete inclusive work vector remain the original native contracts.

`members-preparation-source-declaration.ts` owns the complete Library Source composite, including the original
Search execution ceiling and producer-owned path multiplicities from `search/contract`. Search's former declaration
entry preserves its callable path getter over that same schedule. The single Search contract manifest entry owns both
execution operands and preparation vocabulary; default composition retains the native follow-count runtime. Saved-probe and closure limits are declaration leaves; publication bounds load neither
the native Source reader nor closure acquisition. Retention SQL/control execution lives in
`collection-retention-execution.ts`; its descriptor consumes Semantic's effect-free SQL reduction declaration and
Shelf's statement descriptor. Both native producers use those same plans. Source client deadline wrapping uses the
already composed Access capability. No additional Source registry, work plan, publisher or cost is introduced.

Members Source paths use one memoized callable declaration, and Shelf maintenance reads statement-bound values through memoized accessors during use; these preserve path and cost identity without load-time cross-module reads.

Library installs one Members preparation application with explicit owner-filter native and durable reservation capabilities; ordinary planning, prepared reads, worker execution and scoped Source getters use that instance, while compatibility calls delegate to it.

Check default composed admission and the missing worker runtime separately from public Search
settlement, discovery and native growth.

`collection-native-work.ts` is the mechanical NativeCollectionWork leaf (ProblemError from `http/problem-error.ts`). Access `access-capabilities.ts` re-exports that leaf and Kind input work/types only. Kind raw resolution stays on `collection-kind-input.ts`; composition binds it into Access native ports. Canonical Source sweep/repair stays on `collection-source-work.ts`.

AniList/MAL list-import vote types consume Rating `VoteObservation` from `rating/index.ts`. Progress adoption imports Access refusal constructors from `contract/errors.ts` and uses the defining `unavailable.ts` classifier leaf, keeping those error identities. Follow count composition supplies Access `public-identity.ts` through the account producer; public identity no longer value-imports Semantic `subject.ts` or `link-keys.ts`.

Ordinary filtered Collection pages consume one immutable finite page plan; Library's native admission, SQL observation, receipts and refusal remain authoritative. Canonical generation repair uses one closed 9-axis plan.

An activated public Collection output is retained through its original native command using one closed Library descriptor. `native-public-output-bounds.ts` owns the nine-axis SQL plans, bind/projection maxima and journey sums; the adapter executes those same named statements. `engineRequests` is zero at this SQL adapter, and older eight-axis receipts are an explicit translation. Observed row count cannot replace the plan-node bound. A changed source, publication or receiving epoch refuses current admission without an empty page or erasing a committed hold. Transfer consumes the original only from the existing native successor receipt; a fabricated successor is unavailable. Search receiving checks stay independent of these Source cost declarations. Fewest tests: four causal Library cases in the existing suites plus descriptor refusals; Search's five receiving checks stay unchanged.

The ordinary page formula is `c = min(600, 6L + 3)`: a fixed 64-row/16-point/16-witness/3-seek/12-statement/80-KiB term plus `c` repetitions of 16 rows, 8 points, 8 witnesses and 5,120 bytes. The fixed term includes initial/final Source preparation and currentness, identity and authority checks, and transaction controls; the per-candidate term includes canonical membership and negative/order work. The existing plan caps pages at three prefix rounds, 100 groups per prefix, 100 aliases per canonical group and six Source drivers. FULL adds at most 100 repetitions of its 32-row/2-identity-row/8-point/12-statement/64-KiB facts term. `engineRequests` is zero for this SQL-only Library plan; the adapter rejects a nonzero value rather than folding it into the older eight-axis SQL observer. `owner-filter-growth.test.ts` is the named growth oracle; this declaration does not claim native acceptance.

## Fixtures and growth

For entry growth at 64, 512 and 4096, seed one retained entry per fresh account and one live owner
entry per unique Subject. Seed historical Semantic inputs before native identity installation. Keep all
Library mutations on native commands. Refresh actors after bootstrap and every 16 units, reuse the baseline
entry and give each command its own 30-second HTTP request context. Bootstrap can outlast Access freshness.
Use `assertGrowthAccessPaths` with all four guarded relations. A sequential scan requires the measured
relation footprint to exceed eight pages before it establishes a growth-path regression.

The profile entry fixture composes its native Library domain once when lazy Access is ready, preserving its
Pool, route key and selected clock for entry, session and growth commands through startup.

Retention fixtures pass the same caller-owned Pool object to `createWorkClient` and `composeWork` in each
process; growth keeps one fresh Auth actor per owner, pairs only adjacent-partition actors, and commits archive and
replacement work before capture while reporting the current phase and bounded pool counts.

Progress HTTP fixtures build Access through Kernel's post-catalogue factory, preserving mounted Subject resource declarations and native composition ports; Subject creation requires both bearer scope and an ordinary identity grant on Global Context.

Progress HTTP mode coverage compiles a separate `ex:ProgressHttpSubject` with `fixture.progress-http` admitting scalar `minute`, `chapter` and `volume` with optional totals, cursor `page`, and completed units `volume`, `chapter` and `episode`; mounted Subject creation verifies native initialization, stored session pins identify that release/profile/type, and Book and Edition retain [their released scalar measures](../../../../docs/capabilities/library/progress-measures.md#listening-and-percent).

`shelf-contract.ts` re-exports the callable `createShelfReads` and `admitShelfRead`. The default kernel installs
`createDefaultShelfReads`: six fixed native date orders, one selected-page active-session batch, exact owner-private
root/trie type lookup, maintained counter-key summary and byte-budgeted dictionary facets, using the existing opaque
cursor codec. Reads check current owner Access and account/authentication state; list additionally admits
`progress_session:list` and the current `reading_progress` gate. Cursor bindings include the normalized predicate,
effective size, current partition epoch, maintenance epoch and active generation. FULL uses the existing subject batch.

The maintenance producer implements `ShelfMaintenanceOps.initialize` and generation-keyed `shelf_count` storage.
Native read activation uses the same-RR gate/readiness/current-generation adapter (`ShelfReadGenerationReader`)
and the summary/facet readers' binding to that storage. A ready gate with an active generation serves that last-complete
pointer even while `mode=rebuilding` for counter-only work. Field backfill clears `ready` at drain, so page, summary,
facet and FULL by-label assignment reads return retryable `dependency_unavailable` until publication. The original
Label create/assign/rename and Shelf summary then return the published generation. Missing/incomplete evidence never
becomes ready zero counts. The consumer aliases the published maintenance types rather than inventing its gate table.
Served HTTP in the native maintenance journey uses the owner's token, own-account `library_entry` admission, and
the open `personal_library` group. Shelf reads admit that owner as listEntries does. Label routes declare the same
own-account anchor and bundled Definition `x-authority-resource-types` as other personal Library writes. Empty-owner
and purge cases stay on the shared erasure fixture. Native shelf-maintenance journeys in
`test/library/shelf-maintenance.test.ts` run serially; the source-change case uses `orgOwner`.
