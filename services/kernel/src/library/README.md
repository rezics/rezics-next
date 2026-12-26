## Live Library records

[Record audiences](../../../../docs/library-and-collections.md#public-and-private-records) live with each producer.
`GET /v1/libraryRecords` selects owner entries by state and audience. Owner Everything uses the native member index
when other facts can support membership. `GET /v1/accounts/:accountId/libraryRecords` always selects public
entries. Both readers bind the selector and reader to a sealed cursor, present a bounded window, then compare
a fresh source observation before returning. Membership grants no Subject access. The profile projection omits
entry revisions, incarnations, timestamps, progress and profile pins. The existing PUT owns state audience changes
under its incarnation, revision and receipt guards. A visibility-only write leaves activity ordering unchanged.

[`GET /v1/workAudience?subjectId=…`](../../../../docs/library-and-collections.md#public-statuses-on-a-work)
uses the Collections read gate and returns a private, non-cacheable response even for an anonymous request.
Omit `role` for both totals with up to three people each. Select `active` or `planned` for pages of twenty.
A signed-in reader with personal Library access and `follow:list` can add `following=true` to a selected
role. An explicit unfollow at the current target overrides a Follow at the original account agent. Only a
current disclosed account binding supplies a Follow target. The cursor binds the work, type, role, filter,
viewer and admission epoch. Full pages order by account ID, independent of preview priority.

The partial `entry_public_work` index restricts reads to the exact Subject and accepting type. Resolve original
state roles from verified release bodies in batches of four. Count and select from the same live entries,
account eligibility, handle claims and Collections settings on the serving database. Each observation reads
the distinct release digests and computes exact totals over that work's public entries. Only the page and
one continuation witness supply account IDs to the caller. Hydrate at most twenty identities and recheck
the population, Subject and private Follow admission
before returning. The two-person preview below has a separate purpose and never supplies a total.

`GET /v1/followedLibraryRecords?subjectId=…` returns a private, non-cacheable preview of
[public states on one exact Subject](../../../../docs/library-and-collections.md#public-statuses-from-people-you-follow).
It requires `personal_library` with `follow:list` and `collections` with `collection:read`. Take at most twenty
actor edges in the caller's existing Follow order. Verify exact Subject access, current account binding,
profile visibility and public state. Probe the full Library entry primary key per person, grouped by active
owner partition. Resolve the accepted profile pin with at most four cold release bodies. Recheck disclosure,
the Follow window, owner admission and the public entry before returning up to two people with public
identity and localized state. The response carries no cursor, total, private pin, revision or dates.

Decision: Continue page and session schemas live in `contract/continue-schema.ts`, parameterized by the caller's
disclosed Subject schema. Session measure limits come from the literal-only public `@rezics/progress/limits`
contract, so schema consumers do not load progress execution. Native Continue transport composes the Semantic contract schema without importing its
reader. `transport-contract.ts` preserves the existing session entry; composition selects the native Continue,
Follow and Collection readers through the public adapter index. Existing Continue wire assertions are unchanged.

# Library

Decision: private Follow point/list reads admit the active, unfenced actor account and current authentication floor
with its active home epoch before selection; native reads recheck after selection, and mounted reads recheck the same
epoch after enrichment immediately before serialization. Account locks end before foreign target work.
Decision: private label point, catalogue and assignment selection lock the current account and read its active unmoved home from the same repeatable-read snapshot; mounted assignment responses re-admit after enrichment against the same home epoch, with initial and final admissions priced separately.

Decision: a successful revisioned write to a historical NULL-incarnation entry stamps and returns its new
incarnation before storing the receipt; the exact caller body remains the digest. A fresh entry may add one
type-preparation create receipt and one no-effect revalidation receipt; only creation and entry emit events.
Session writes resolve accepted releases by their stored digest through Library's composed identity-disclosure
capability and validate against both original and current profiles. That no-effect revalidation may issue its one
`shelf_writer_owner` `ON CONFLICT DO NOTHING` initialization statement; it does not write an entry or deletion row.
Before a stale native delete guard is checked, owner sequencing also ensures the corresponding `progress_head` with its
`ON CONFLICT DO UPDATE` statement. Its exact rejected-command inventory is these two statements; the conflict rolls
back the transaction and no live entry or retained deletion row is written.

Decision: retain the original 64/512/4096 native growth axes while seeding one retained entry per fresh account and
one live same-owner entry per unique subject. Seed the Semantic source subjects through the supported historical
import window before native identity installation, then let native bootstrap map them; retain all Library entry
mutations as native commands. Keep fresh-account entries on one shared subject, refresh fixture actors every 16 units,
refresh those actors immediately after the supported 4096-subject fixture bootstrap, reuse the fixture's already
accepted baseline Subject and live entry as the initial incarnation, give every direct fixture command, including setup
and measured commands, its own configured 30-second HTTP request context, and omit redundant refills. The bootstrap can
exceed Access's 180-second identity observation freshness window, so the first native command must reauthenticate the
fixture actors. The fixture has already created its baseline entry; the growth test reads it instead of attempting a
duplicate insert. Native command admission, authorization, SQL work and growth bounds remain unchanged; this context
supplies the per-request deadline that the HTTP layer normally establishes before invoking the command.

Decision: apply the shared measured-page path rule to those growth samples: reject sequential scans only when a guarded
relation exceeds eight pages. A scan count without its measured relation footprint cannot establish a growth-path
regression, so replace the unconditional zero-scan assertion with `assertGrowthAccessPaths`; retain the same four
guarded relations, 64/512/4096 population and fixed-work bounds.

Decision: Library consumes native Access behaviour through `access-port.ts`; the existing domain binding holds that
consumer-owned port and `composition/library.ts` installs Access's native adapter. Shared refusal constructors,
erasure participant lists and work/policy vocabulary belong to Access contract leaves; compatibility entries re-export
those same identities. SQL descriptors stay on their defining Access leaves. Acceptance remains typing only; focused
composition, forwarding and constructor-identity tests preserve existing behaviour assertions and run after landing.

Decision: the profile entry fixture composes its native Library domain once when lazy Access is ready, preserving its
Pool, route key and selected clock for entry, session and growth commands through startup.

Decision: retention fixtures pass the same caller-owned Pool object to `createWorkClient` and `composeWork` in each
process; growth keeps one fresh Auth actor per owner, pairs only adjacent-partition actors, and commits archive and
replacement work before capture while reporting the current phase and bounded pool counts.

Decision: Collection directory/list/order authorization consumes Library `AuthorizationCapability.specializeCollectionList` and Access's funded collection-update preparation bound. Access adapters own the catalogue residual, permission SQL and inverse membership limit (1000); Library directory SQL binds only the admitted curator/public parameter map. Collection mutation and Progress descriptors stay independent. Fewest tests: owner/public/unavailable list outcomes, preparation memberships, directory public-floor bytes, unchanged order/read assertions.

Decision: Progress HTTP fixtures build Access through Kernel's post-catalogue factory, preserving mounted Subject resource declarations and native composition ports; Subject creation requires both bearer scope and an ordinary identity grant on Global Context.

Decision: Progress HTTP mode coverage compiles a separate `ex:ProgressHttpSubject` with `fixture.progress-http` admitting scalar `minute`, `chapter` and `volume` with optional totals, cursor `page`, and completed units `volume`, `chapter` and `episode`; mounted Subject creation verifies native initialization, stored session pins identify that release/profile/type, and `schema:Book` remains page-only.

Hosted Book Progress starts through the ordinary private Session command. A caller may supply a single exact
hosted chapter source. Current Subject access and the Content catalogue association, release, occurrence and
target metadata are prepared before the owner transaction. The accepted source is stored with the Session,
participates in start receipt identity, and cannot be changed through record or completion. A full owner point
read checks that same association and current Content access before supplying the original chapter for reopening.
A withheld source suppresses the link while leaving the private Progress fact available. Checkpoints retain their
own position and lifetime.

Decision: mounted private progress reads require an account; anonymous session reads follow the route's 401 contract, while signed-in foreign IDs remain concealed as 404. Each progress HTTP case resets its owned session/log records before asserting exact occurrence pages.

Decision: native Collection preparation consumes Library's `PreparationWorkCapability` and `ScopeWorkCapability`.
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

Decision: Members Source paths use one memoized callable declaration, and Shelf maintenance reads statement-bound values through memoized accessors during use; these preserve path and cost identity without load-time cross-module reads.

Decision: Library installs one Members preparation application with explicit owner-filter native and durable reservation capabilities; ordinary planning, prepared reads, worker execution and scoped Source getters use that instance, while compatibility calls delegate to it.

Acceptance choice: extend the existing native Source outcome test through default composed admission, and add one
missing-worker-runtime case; preserve all existing outcome assertions. Workspace typing is worker acceptance;
native growth, public Search settlement/discovery and default-worker runtime proof remain in the owning Goal walks.

Decision: `collection-native-work.ts` is the mechanical NativeCollectionWork leaf (ProblemError from `http/problem-error.ts`). Access `access-capabilities.ts` re-exports that leaf and Kind input work/types only. Kind raw resolution stays on `collection-kind-input.ts`; composition binds it into Access native ports. Canonical Source sweep/repair stays on `collection-source-work.ts`.

Decision: AniList/MAL list-import vote types consume Rating `VoteObservation` from `rating/index.ts`. Progress adoption imports Access refusal constructors from `contract/errors.ts` and uses the defining `unavailable.ts` classifier leaf, keeping those error identities. Follow count composition supplies Access `public-identity.ts` through the account producer; public identity no longer value-imports Semantic `subject.ts` or `link-keys.ts`.

Decision: ordinary filtered Collection pages consume one immutable finite page plan; Library's native admission, SQL observation, receipts and refusal remain authoritative. Canonical generation repair uses one closed 9-axis plan.

Decision: an activated public Collection output is retained through its original native command using one closed Library descriptor. `native-public-output-bounds.ts` owns the nine-axis SQL plans, bind/projection maxima and journey sums; the adapter executes those same named statements. `engineRequests` is zero at this SQL adapter, and older eight-axis receipts are an explicit translation. Observed row count cannot replace the plan-node bound. A changed source, publication or receiving epoch refuses current admission without an empty page or erasing a committed hold. Transfer consumes the original only from the existing native successor receipt; a fabricated successor is unavailable. Search receiving checks stay independent of these Source cost declarations. Fewest tests: four causal Library cases in the existing suites plus descriptor refusals; Search's five receiving checks stay unchanged.

The ordinary page formula is `c = min(600, 6L + 3)`: a fixed 64-row/16-point/16-witness/3-seek/12-statement/80-KiB term plus `c` repetitions of 16 rows, 8 points, 8 witnesses and 5,120 bytes. The fixed term includes initial/final Source preparation and currentness, identity and authority checks, and transaction controls; the per-candidate term includes canonical membership and negative/order work. The existing plan caps pages at three prefix rounds, 100 groups per prefix, 100 aliases per canonical group and six Source drivers. FULL adds at most 100 repetitions of its 32-row/2-identity-row/8-point/12-statement/64-KiB facts term. `engineRequests` is zero for this SQL-only Library plan; the adapter rejects a nonzero value rather than folding it into the older eight-axis SQL observer. `owner-filter-growth.test.ts` is the named growth oracle; this declaration does not claim native acceptance.

Hosted Book resume uses a private `hosted_reading` checkpoint independent of Progress sessions. The owner can
save or read it at `PUT|GET /v1/libraryHostedReading` and clear it at `POST /v1/libraryHostedReading:clear`.
The checkpoint stores the catalogue, publication revision, occurrence, optional exact body language and
optional document position. Checkpoints, Progress sources and passage bookmarks all require one exact
chapter source. A manuscript carries `targetDocumentId` for a child document of this catalogue. A reused
Post carries `targetPostId` and can live on a different route. Both require `targetRevisionId` and
`targetSha256`. An opening document, both source keys or neither key are invalid. Identical UUIDs in
different source kinds refer to different chapters.

Library sends Content only the chapter coordinates, adding the Subject for association checks. The block ID,
offset and expected write revision stay in Library. Library validates the block ID and offset on input and
when reading storage, including export. Invalid input fails with `invalid_request`. A malformed stored
address fails with `dependency_unavailable` before disclosure of that chapter. Save compares the admitted
chapter with the request and stores the reader's validated input. An omitted language stays omitted even
when Content resolves a default. Progress can retain that resolved language for its own session. Passage
bookmarks verify the block locally against the admitted chapter bytes.

Content rechecks current catalogue and target access on each read. Library matches the returned manuscript
catalogue, document, revision and digest or the Post, revision and digest before returning a title or body.
Get keeps the saved address and withholds the resume when access or identity no longer matches. A new
publication never replaces a historical selection. Ordinary Entry and Progress keep Book page units.
These private facts join account erasure and grant no access.

The owner archive preserves the saved source as exactly one of `target_document_id` and `target_post_id`
alongside `target_revision_id`, `target_sha256` and optional nullable `bodyLanguage`. Export needs no live
chapter disclosure. Restoring a passage notebook requires a new exact check for the receiving reader.

Acceptance choice: focused source fixtures pin those states; native/browser acceptance stays in the
dev verifier.

Decision: `hosted_reading.list` orders checkpoints by a per-mutation activity sequence descending and Subject ID ascending, uses a sealed keyset cursor bound to the current account credentials and partition epoch, and asks Content for exact-publication metadata without chapter bodies; current Access controls metadata while the saved address remains unchanged.

Decision: checkpoint pages hydrate independent saved addresses through the shared database ordered read window, with at most four active Content metadata reads. The page limit, raw cursor, saved coordinates, item order, body-free disclosure and final owner/partition authorization stay unchanged; cancellation or dependency failure stops queued reads and propagates after active reads settle.

Decision: `GET /v1/libraryHostedReading/metadata?subjectId={id}` reads one owner-private checkpoint and returns either `{state: 'none', subjectId}` or `{state: 'saved', subjectId, revision, address, metadata}`. It reuses the exact point read and Content metadata port, preserves the saved address when current authority withholds metadata, and never resolves chapter bytes. The original `GET /v1/libraryHostedReading` remains the exact byte-bearing resume operation; Web consumes this additive response in its receiving brief.

Decision: point resume and metadata share list's locked account and active home admission before checkpoint selection and after Content, preserving the selected home epoch and exact saved address through unavailable responses.

Checkpoint save requires the selected Subject's current association with the Book and a nonempty
public release. Content checks the opening's Subject references for original Books and retains the
Thread association rules for Post catalogues. A historical selection still needs exact admission for
its supplied publication, occurrence and chapter source.

Decision: available hosted-reading occurrence positions use Content's nonnegative safe-integer read contract in point resume, point metadata and checkpoint-list responses; Library preserves the returned position exactly. Document block offsets retain their separate existing bound, and Content remains the owner of publication and full-replacement limits. The focused Library witness projects position 512 through the existing Content port over an admitted exact chapter selection because published manifests currently assign dense positions to at most 512 selected occurrences.

Decision: hosted-reading write revisions use one durable opaque fence per owner and Subject. The migration seeds each fence from any existing checkpoint revision; every successful save, update or clear advances it while holding the fence row lock. Clear deletes the saved address, and account erasure removes both checkpoint and fence rows. A later save therefore gets a revision beyond every cleared incarnation, so delayed updates and clears from an older revision conflict while exact command receipt retries replay unchanged.

Library contract owns Continue session and page vocabulary. `adapters/continue-page.ts` owns the closed Continue
HTTP schema and the native Continue adapter Content binds at composition. The page schema stays a TypeBox object
so Feed can compose `.properties`; the Continue list operation pins that object to the disclosed page. Progress session schemas remain on `transport-contract.ts`. Wire/security metadata comes from the declarations composed by createKernel; native
commands, currentness and disclosure remain Library-owned. Semantic's disclosed Subject summary is attached on
FULL views through Semantic's public summary schema, not a copied DTO.
[Session operation contracts](performance-contract.md) own journal receipt identity and the native derivation boundary.

Private [consumption statistics](../../../../docs/library-consumption-statistics.md) are mounted
at `GET /v1/libraryConsumptionSummary` through `progress-routes.ts`. The native session table
maintains owner/subject counters transactionally for completion, corrections and retirement;
the pure `consumption-statistics.ts` reader returns exact counts and explicit source coverage.
Current shelf facts and publications remain independent. This interface belongs to the
existing Web personal-statistics journey; its page and broader acceptance remain integration work.

Library is the kernel module for a person's shelves and reading state, and for the public projection of public Collection membership.
Decision: native planner projections use Reylo's named compiled `sql` exports and refuse changed projection shapes; root boot registers the supported loader after database creation and before entry or support imports, matching persona/seed.
The shelf-score preparation route uses operation ID `library_shelf_score.prepare`, naming score as the resource and prepare as the verb in the repository's required `<resource>.<verb>` form.
Library outcome children decorate `startWorker`'s live `createKernelWorkModules` list so Content ambient and Semantic domain reach score and progress registrations; `KERNEL_WORK_MODULES` is a registration-name pin.
FULL published-log views add `attribution` from Access `readContributionAttributions`: live `{id,kind,displayName}`, an id-free Deleted account/organization label, or null unknown. A live actor or organization with an id remains live when displayName is Deleted account or Deleted organization. Missing and pending identity stay unknown. The existing `account` summary remains the live handle/name overlay.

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

## Bounded viewer facts

An admitted present entry includes its own audience in the private snapshot and final currentness check.
A vote has a separate audience. Neither can supply the other. Keep unavailable and absent results value-free.

`viewer-facts.ts` composes Content's installed staged counted-own-vote factory from `rating/register.ts` for every
standard-question requested Subject, including survivors with inherited source votes. `prepareViewerFacts` runs
before the caller checkout; `readViewerFacts` uses the existing account-home repeatable-read client;
`viewerFactsCurrent` invokes the retained reader's finish after release and rechecks Library's own authority terms.
Each preparation binds one private snapshot read; retries prepare afresh so another read cannot replace its witness.
Preparations and selected rows stay instance-local; callers keep the exact actor and ordered input and must discard
provisional facts on false currentness. `readViewerFactsPage` performs that sequence for actual Library list and
Collection member consumers. Search retains admission, source witnesses, private assembly and its final guard.

`viewer-personal-actions.ts` adds the callable `readViewerPersonalActionsPage` over those same facts and the kernel's
live mounted Access action runtime. Serializable facts and action-page values live at the Library contract entry.
Its caller supplies each admitted occurrence key, original Subject ID and
disclosed resource type. It preserves duplicate row keys, deduplicates native action references only after raw row
and byte validation, distinguishes current empty actions from unavailable admission, and returns typed unavailable
action state when final action currentness is not proven. Home receives the callable as
`FeedDependencies.viewerPersonalActions`; its Content caller retains feed disclosure and rechecks source membership
after the helper's foreign work. The separate Collection continuation composes the same seam under its own fence.
Actions come from current mounted bindings for Entry update/delete, progress-session create/update, and manual score
operations. Score operations are limited to `rating.vote_put` and `rating.vote_delete` while the standard question
meaning is current. Entry and vote command writers remain unchanged.
The helper adds no HTTP route or generated client DTO; shared response publication remains with Content.

The [owning wire and complete caller cost](../../../../docs/library-and-collections.md) preserve zero and
unavailable disclosure/meaning. Native clear and true absence retain distinct private row/fingerprint evidence;
clear deliberately maps to an absent score on the unchanged wire. Requested/original/counting identities and
original/counted revisions retain their native meanings in the retained preparation/read result, while present
wire revision remains the original vote revision. Exact requested Entry precedence is unchanged. Nonstandard
questions explicitly return vote unavailable/question without rescaling. No generated wire extension is needed;
existing viewer-facts and counted-client generation remain with their existing owners. No shelf score-ordering
installation is claimed.

Selected Collection prefixes use fixed caps of 2 candidate groups for Members preparation and 16 for publication;
their state, group and seek SQL dispatch uses the declared static bounds instead of CollectionSourceLedger allowances.

`test/library/viewer-facts.test.ts` uses actual native vote and merge commands and the existing figure worker to
exercise survivor/redirected/duplicate rows, Entry precedence, zero/clear/absence, pending identity and late selected
row, account/scope and disclosure changes. The personal-action cases cover duplicate rows, allowed and denied mounted
operations, failed action dependencies, action catalogue changes, Entry/account/question/identity finalization races,
and response/input limits. Full frozen acceptance and independent native growth remain controller checks. No raw vote
slot, parallel reader, route, writer, score cache or GET repair is introduced.

## Module layers and measured boundary

Decision: Copy lists and disclosed curated-member presentation consume `LibraryCursorCapability`; only
`composition/library.ts` selects Platform's native opaque cursor codec. Binding parameters, original keys, epoch
checks and sparse continuations remain unchanged. Presentation identity consumes Library's `SubjectIdentityCapability`
with its work-bearing reference result, while Semantic owns the existing public `SubjectSummarySchema`,
`SubjectSummary` and complete `IdentityMapping` vocabulary. The manifest declares Library's contract dependency and
Platform's cursor entry; no replacement summary, identity reader or cursor engine is introduced.

Acceptance choice: extend the existing copy construction and domain composition cases for cursor forwarding, native
scope/tamper refusal and native Semantic dispatch; retain historical/current meaning, unavailable identity and
disclosure assertions.
Worker acceptance is changed-workspace typing; focused tests and original native/growth/product receiving checks run
in the dev verifier.

Copy applications retain one supplied native account authority, released-definition reader, profile-source reader
and work catalog through create/read/list/update/delete/restore, inventory and condition presentation. Composition
binds the same real producers for server, worker and standalone presentation preloads. Compatibility factories
resolve that installed binding. Current profile selection uses the supplied active-release reader; historical kind,
status and condition meaning uses only each exact accepting release and profile pin. Static operation construction
consumes supplied work descriptions; statement execution shares a separate accounting frame with the original
command/client/deadline. The pre-profile row gate loads no current-source adapter. Native locks, open-loan checks,
disposition constraints, receipt replay and subject-disclosure fences retain their authority. Focused construction
tests pin producer propagation and exact retained/current meaning; this migration's worker acceptance is typing only,
with native/browser/growth acceptance remaining in their existing Goal walks.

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
which supplies the live allocation reader. Progress SQL catalogs are factory-created. Typing and the architecture
delta accept these structural refactors; behaviour assertions stay unchanged.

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

Decision: Source capture stays contract/core-only; its native capability requires the supplied Source for logical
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

Decision: composition without both native Pool and Access returns `dependency_unavailable`; member preparation emits
a page only with the producer's unchanged observation, so owner-fence admission remains unprepared.

Captured Collection scopes resolve their native identity against the caller's allowance and combine that receipt
with Search work. Source custody narrows each declared operation ceiling to the remaining original ledger after
identity reads; it never reissues capacity or creates a child allocation.

[Collection mutations](collection-mutation.md) owns mutation layers, effects and focused tests.

Fewest tests: one `domain-composition.test.ts` suite covering fake-capability applications plus Source, member,
publication, presentation, Entry/progress and funded Progress-operation edges (actor, deadline, private working versus activated public, repeated ordered
occurrences, nested admission, original/terminal disclosure, active release, withheld cover, catalogue/owner filter leaves, exact retry operands and unknown COMMIT), independent contract/core/application load,
identity-native declaration equality, ordinary `composeLibraryDomain` adapter install, and unbound collection-read deferral.
Selected identity seal cases keep the selected bind vector; transform fixtures use routable job IDs. Existing native
identity, Source/member/publication, assignment-growth and lifecycle-growth cases keep their unchanged assertions.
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
or the first array element. They do not UNION ALL `include_deleted`. Existing Label command, HTTP and growth suites
pin this; no extra tests. Prefix `ORDER BY` names `personal_label_live_name`
`(route, account_id, normalized_name)`. Folded FULL warmup sees 34 `personal_label` parent observations and
zero sequential scans on `personal_label`, `label_assignment`, `entry` and `progress_session`. FULL
entry tiles and active-session seeks drive one integer step from the MATERIALIZED request row that
carries the subject-id array, then a MATERIALIZED one-row point CTE inside LATERAL with the same Access
ROW-bounded `OFFSET 0` fence. The Entry point also repeats route, account and subject as scalar equalities:
the FULL HTTP growth capture showed that the tuple fence alone Seq Scanned `library.entry` at 64, while
the key equalities keep the complete primary key visible to the planner. Active-session `LIMIT 1` stays
after its fence and still names `progress_session_active`. Set, unassign, restore and rename select each named operand once in the one-row request
and read those columns in the mutation WHERE.

Decision: Entry-tile and active-session Maps preserve first-seen request order after matching point-probe rows. Entry
growth binds each sort to its captured statement and relation subtree: request-key sorts use requested subjects,
Library entry/session point sorts use requested/present subjects, catalog-only sorts use their declared catalog
statement classification under the catalog statement-count allowance, and other non-catalog sorts retain their
page-work bound. Every statement remains costed. Active-shelf growth owns its seed and analysis connections, records
bounded phase/backend evidence, bulk-loads valid synthetic rows with user triggers disabled while constraints and
indexes remain active, and runs `ANALYZE` only on
`library.progress_session`. The 1/48 page requests, owner separation, three history populations and 64/512/4096
scales remain unchanged.

Decision: Source capture, member preparation, owner-query preparation, publication, presentation, Entry/progress and funded Progress-operation planning/admission use
one fake-capability application suite; ordinary composition binds the real Access, Semantic, Search and Content
implementations. Progress planning consumes Access account and Semantic definition/identity descriptors and shelf-maintenance's public statement plans; `session-operation-bounds.ts` is the compatibility facade for SQL runners and work consumption. No guessed allowances, refund, hidden work or reauthorization fallback. Search filter-leaf classification is a composition port. Publication-staging takes population from the stored Source: a catalogue Source requires catalogue leaves and stages Search's public population; an owner Source evaluates every leaf through Search's owner scope and pins the public catalogue observation when catalogue leaves are present. Content `media.ts` is a public cover-download entry. Native SQL declarations stay unchanged, so the new seam adds no query or statement. Missing identity disclosure defers to the native subject resolver. A composed collection-read
without a bound Access adapter is unbound and also defers; an explicit deny still refuses. Journal date preparation stays
before the owner transaction and does not admit a session id as a Collection.

Architecture counters for this composition are recorded with the architecture check in
[docs/architecture/README.md](../../../../docs/architecture/README.md); the Library rule 2/3, edge and cycle figures there
are measured against integrated base `a0c2a25650`.

Decision: bounded FULL presentation, subject anchoring and logical built-in member orchestration use Library-owned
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

FULL groups [Resource](../../../../docs/architecture.md#resource-identity) targets by family and ID.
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
bound concurrent native reads, not their summed cost. Performance receives these runtime paths; its declaration walk
is not an alternate implementation or new native proof.

Acceptance choice: preserve native built-in, FULL/private attribution, redirected identity and current-authority
assertions; use the focused capability suite for ordered batches, concurrency, exact epoch changes, final authority,
unavailable/absent distinctions and opaque continuation. The withholding suite uses consumer capabilities instead of
global implementation mocks. Worker acceptance is workspace typing; the Financial and Web walks retain native,
browser, currentness and growth acceptance.

## Scope and implementation boundary

[Library and Collections](../../../../docs/library-and-collections.md) owns the capability. This README adopts its
required behavior and inventories native code; requirements below do not establish shipped runtime. The shared
[dynamic](../../../../docs/dynamic-collections.md), [Collection source](../../../../docs/collection-source.md),
[filtered-list](../../../../docs/filtered-lists.md), [label](../../../../docs/library-labels.md) and
[profile-consumer](../../../../docs/library-profile-consumers.md) contracts own their respective seams. Indexed
observations and shared source-scoped concurrent identity currentness supersede their older per-page proof/replay,
whole-selected-slot, universal-key-budget and identity-basis protocols. Shared owners revise their ABIs; Library
adds no alternate mode or budget. The saved dynamic rule editor is adopted by the
[Collection editor](../../../../docs/collection-presentation.md). [Platform references on Copies](#platform-references-on-copies)
support the private `owner.holding.platformId` predicate. Runtime compatibility in `schema:gamePlatform` remains
a separate catalogue fact.

Native curated Collections store ordered occurrences, including repeated subjects, notes and order. Entries, copies,
progress sessions/units/history, follows and published logs have production commands/readers. The public subject
listing stores public Collection pairs and counts; it is not personal membership truth.

Personal AniList evidence/reviews in `list_import_anilist` are private and account-leading; the appended owned-graph
phase erases 100 keys per page, including wrappers and all review/command operands. See [the source contract](../../../../docs/library-import-anilist.md).

Current implementation evidence is narrower than the capability:

- `createCollectionPublicationFinalCommand` and `createCollectionPublicationFinalActivation` in
  `collection-publication-final.ts` use the actual Library operation/source/creation-receipt reader, the same
  worker pool and mounted Access/current consent reader, and ordinary `runCommand`. Every attempt restores the
  original initiator inside authorization preparation, compares its full native tuple and delegates ordinary
  Collection authorization at that attempt's time before receipt lookup. The body rechecks the actual staging
  seal, episode, pinned rule, selected output inventory and current owner/source fences before invoking the
  native output hook. That hook switches target visibility and selects B in the same transaction, then writes
  output provenance from the actual Core callback. The returned result is reread from the committed episode and
  contains only its locator and selected output reference. Private working inputs and public/unlisted outputs
  remain separate. Whole-query staging takes population from the stored Source: a catalogue Source requires catalogue
  leaves and stages Search's public population; an owner Source evaluates every leaf through Search's owner scope and
  pins the public catalogue observation at seal and activation when catalogue leaves are present. Empty complete
  generations remain explicit complete output. No copied proof or fallback authority is supplied.
- `collection-reads.ts` reads stored headers and ordinal curated occurrence pages. Dynamic headers omit curated
  counts/timestamps. Private saved members use the sole owner-filter binding and Source reader; public/unlisted
  members use only the Source's activated explicit COMPLETE output, including current original/terminal disclosure.
  BASIC and FULL share those boundaries. Missing bindings or incomplete canonical output remain unavailable.
- `collection-rules.ts` supplies `parseCollectionRule`, `admitCollectionRule`, `collectionRuleActions`,
  `prepareCollectionRuleAuthority`, `authorizeCollectionRule`, `readSavedCollectionRule`, `insertSavedCollection`
  and `updateSavedCollectionRule`. Definition admission uses shared parse/release expansion and the Search native
  Boolean compiler, with the common preparation declaration's supported `id` order. Saving a private definition
  requires current parent/account and every expanded private-family scope/gate/Access, including before replay;
  it requires no newly created Source or result/preparation receipt. The ordinary single-partition insert/CAS,
  rule revision, digest, receipt and event paths remain authoritative. Public creation still requires an unavailable
  whole-query publication producer; explicit selected-set publication below has its separate consent and meaning.
  Rule ASTs have one private row copy, are absent from receipts/events/public projections, and are cleared by the
  existing account retention path. Editing a rule changes its Source generation and invalidates the old selection.
  Existing built-in identities/rules remain immutable and private.
- `admitSavedCollectionMemberQuery` shares the common owner-family admission/compiler with ad-hoc member queries,
  reads the stored accepted release and preserves expanded saved meaning across activation. An additional filter
  is a bounded shared conjunction under that accepted release. The exact curator must be current before the rule
  is loaded. `bindOwnerFilterRead` and `readBoundOwnerFilterPage` retain native scoped binding, Source execution,
  complete-original closure and genuine preparation behavior; their unavailable producers are not bypassed.
- `readCollectionSourceMembers` generalizes the existing canonical member caller to an explicit Source scope;
  `readOwnerMembers` retains its private built-in wrapper. The public branch accepts only `activated_output`,
  no private query, and uses the same signed keyset, work ledger and fresh Source/subject revalidation. FULL facts
  revalidate that Source after foreign reads. Sitemap dynamic timestamps come from currently authorized stored
  metadata only after the ordinary explicit-output reader succeeds; no dynamic DTO gains times or counts.
- `GET /v1/collections/:collectionId/rule` returns only `{rule: SavedCollectionRule}` to the exact current
  curator with current `collection:update` and every private-family action/gate from the stored expanded rule.
  It reuses `prepareCollectionRuleAuthority` and `collectionRuleActions`, performs final native account/floor,
  Collection/source-generation and partition-epoch checks, and never re-admits old meaning against a new release.
  Unknown, foreign, curated and built-in targets are concealed. Public metadata contains no criteria. Web serves
  `/library/rules/new` and `/collections/{id}/rule`, uses the shared structured filter composer, native choices,
  private create, stable write intents and explicit conflict reload preserving the draft. Existing dynamic member
  reads retain honest preparing/unavailable states. Source typing is not native/privacy/whole/main or visual proof.
- `collection-source-native.ts` supplies metered stored-header metadata, native authorization, raw fact/member ranges
  and original-subject probes. The output driver reads only a selected explicit COMPLETE membership generation
  at the current Collection source fence; it never reads live private facts. Missing/pending output and headerless
  references remain unavailable. These helpers do not implement the shared members service or the adopted complete
  indexed filter/identity plan.
- `native-public-output-custody.ts` is the original-command consumer of that activated public output. Composition
  supplies the Library metadata observer and Semantic persisted-disposition lock, builds the SQL custody operation,
  and installs it as the Library application. Observation, lock, bind-and-hold, retained revalidation, successor
  transfer and exact release share one descriptor with the SQL adapter; Semantic capture receives that application
  directly. The `collection-source-native.ts` functions remain compatibility facades over the installed application.
  Current, retained, transferred, released and unavailable outcomes use the existing contract types.
  Revalidation cannot create a missing hold. Partition node projection requires a same-snapshot size admission.
  Identity-plan, selected-publication, whole-query and account `active_explicit_output` capture keep their own
  scopes. Disposition ports that are not installed stay unavailable. Retirement hooks remain additive: exact owner
  lock, partition share lock and collection/output hold blockers.
- `builtin-identity.ts` deterministically derives Everything/state IDs. `builtin-reference-store.ts` binds exact
  entry witnesses; it does not prove copy/session-only whole-state-set support, all siblings or writer coverage.
  These helpers implement neither Liked identity nor its Content reaction integration.
- Pin/kind columns, retained-entry/due storage, labels/reservations, source-head hooks and canonical tables exist.
  `entry-store.ts` accepts private pins for entry insert/update and pin/kind for copy insert/update, with
  `readEntryFact`/`readCopyFact` native readers. `progress-store.ts` accepts session pins and exposes `readSessionFact`.
  NULL-pin readers use the temporary owner-gated fixed contract. Current pinned facts remain readable without a job.
  The explicit migration runtime below supplies live-fact cutover; native integration proof is still pending.
  Label DAOs provide
  metadata lifecycle and reservation admission, not HTTP commands, complete assignment undo/pages or automatic purge.
- The native [owner sequence allocator/schema](owner-write-sequence.md) and
  [owner fact invalidation ABI](owner-fact-version.md), including full changed-row UPDATE coverage, are integrated.
  `entries.ts` allocates and persists owner write order for entry set, retained clear and exact Undo.
  These primitives establish neither complete owner-query coverage nor dynamic/canonical runtime readiness.
- Shared `FilterDocument`/`OwnerLeaf` and `parseFilter`/`admitFilter`/`walkFilter` deliver structural owner grammar,
  including saved expansion. `owner: true` is not authorization or a native owner plan.
- The common members route now accepts the adopted JSON `filter` and `sort=id` inputs through
  `owner-filter.ts`. It uses strict JSON and shared release admission, expands saved filters before private-family
  admission, binds owner facts to the authenticated viewer, and checks each family's native list scopes and gates.
  BASIC and FULL requests both reach that admission. `readBoundOwnerFilterPage` composes the current native Source,
  complete original/fact closure, bounded refill rounds, final whole-Source disclosure revalidation and optional
  FULL facts attachment. An incomplete prefix still enters the existing preparing path; missing or changed native
  evidence remains unavailable. Admission consumes the actual `compileCurrentOwnerFilter` exports, which share
  Search's Boolean interpreter with catalogue-only compilation. No raw ordinal window is returned as a filtered
  page. Native receiving acceptance remains controller-owned.
- A stored `source: catalogue` rule now enters the registered Search scope with its retained release digest and
  read-only preparation, then uses the same live Search prefix/currentness path as catalogue queries. Its cursor binds
  the exact Collection, rule, source generation, query basis and account lifetime. Saved `source: owner` rules still
  use the private Library Source and owner-fact closure above; catalogue membership does not require a curator entry.
- Admission now also returns `owner: OwnerFilterLeafProvider | null`. Its full-key native entry, live-parent label,
  retained session and retained copy points are bound to that admitted viewer and private family set, with the
  original request deadline. The caller must use its source-authorized snapshot and the same `NativeCollectionWork`
  ledger as the Source read. Every SQL point reserves rows, points, keys, statements, bytes and misses before dispatch;
  pin/text hydration requires a same-snapshot size point and a sufficient reservation first. `readPresence` reads only
  fixed-width current native support and does not depend on profile/pin readiness.
  `matchOwnerFilterSupport` checks a profiled supporter against its immutable accepted release, including actual session
  mode/unit and same-copy kind/status. `ownerFilterStateWinner` selects live-state/clear native sequence order before
  `matchOwnerFilterState` tests profile/set/state. Missing accepted meaning or sequence stays `not_proven`.
  `matchOwnerFilterCatalogue` consumes the actual shared Semantic leaf evidence and pure matchers; incomplete or
  changed-basis negative evidence stays unknown. `evaluateOwnerFilterLeaves` requires all deduplicated observations
  before invoking the shared compiler. Admission also supplies the expanded query/release digest for cursor and
  preparation binding. `prepareCollectionMemberFilter` composes admission with the actual Source ABI and its caller's
  reserved allowance, returning only the real producer's opaque Source handle. These exports do not discover
  candidates, prove complete canonical absence, authorize originals/terminals, allocate another budget or implement
  the unavailable native Source/support execution.
- `owner-filter-plan.ts` supplies the common caller, bounded native candidate matching, shared Source reservation
  composition, selective identity revalidation, confidential current-basis cursors and useful-page enforcement.
  It gathers the current live-state/clear winner before matching state; label, session and holding branches retain
  independent native support. FULL attaches the existing shared summary/facts batch and revalidates afterwards.
  A sparse admitted read delegates durable reservation and enqueue to `MembersPreparation`; only an actual
  preparing episode can produce the existing 202 body. BASIC and FULL share the same native admission path.
  `bindOwnerFilterRead` delegates to `bindNativeOwnerFilterRead`: native admission provenance, authenticated actor,
  current Collection incarnation/generation, actual Source preparation and its committed scoped capture are checked
  at the real read time or exact registered command attempt. `withOwnerFilterNativeRead` transfers Search's existing
  time and reservation without changing the binder's arguments. Binding and closure spend that same reservation.
  `readOwnerFilterCandidateClosure` delegates to `readNativeOwnerFilterClosure`: complete indexed canonical groups,
  independent native entry/label/session/copy locators, ordinary original and terminal guards, immutable accepted
  releases and shared Semantic catalogue evidence. Source-local snapshots close before foreign evidence. Final
  owner-fact, account, Source and scoped identity checks include excluded and nonmatching originals. Missing groups,
  full bounded windows and changed evidence remain unproved; no successful empty closure is returned.
  Private saved collections use the existing whole private raw drivers and custody capture rather than rejecting
  their null built-in kind. State Sources now prepare all independent native entry/label/session/copy ranges in the
  existing canonical generation, through `owner-index.ts:readOwnerNativeFactPage`. Its label range uses the actual
  assignment primary key, including retained and unidentified originals; no assignment witness is manufactured.
  Every private generation commits `originalCoverage: 'owner-facts-v2'`, including clear-only originals; older
  entry-only or live-fact-only generations cannot establish that closure. Closure consumes the same bounded canonical group continuation, then current full-key private facts;
  the existing matcher chooses native state sequence before testing accepted profile/set/state. Unidentified live
  labels, incomplete groups, changed owner/source/scoped fences and denied originals remain unproved under NOT.
  The original per-call raw/physical allowances and retained preparation authority are unchanged. No request-time
  owner/alias scan, public/Everything permission or new positive receipt supplies coverage. The native cases in
  `test/library/owner-filter-native-closure.test.ts` await controller-owned execution; typing is not journey proof.
  The Semantic scope/public-capture modules retain their producer qualifications; source typing does not certify
  combined native journey or physical-bound acceptance. The actual curator can bind that private working Source after selected
  public activation. `owner-filter-working-source.ts` carries the immutable native query admission, actor, actual
  time/attempt and transferred ledger through all ordinary Source and closure calls. Working metadata uses the
  current native curator/incarnation/epoch/source/rule/fact fences, with no public output generation or receipt.
  Saved working meaning uses its stored accepted rule release; it does not acquire a built-in release or a public
  output proof. Final Source comparison includes the current curator and rule revision/release alongside capture.
  The existing canonical capture/repair producer and native custody retain a distinct `private_builtin` identity
  for the working facts; public output never certifies that capture. Private working reads require an explicit
  owner filter on the existing members route; the ordinary unfiltered public/unlisted request continues to read
  selected COMPLETE output. Current Collection/account and every expanded family scope/gate/Access are still
  checked before and after work. The direct ordinary page reservation composes Access's existing Collection
  authorization preparation bound for five fixed preparations (seven for FULL), two per refill round and three per
  candidate. This pays repeated native authorization independently of the existing Source work allowance; the
  canonical raw/group limits and inherited Search/selected-command reservations retain their original bounds.
  Neither working reads nor preparation update the public head, output members or
  its cursor basis. Publication B uses the existing native atomic output hooks and observed Collection revision;
  failed/refused B retains A, and a third retained allocation still refuses without actual disposition.
  Whole-query publication now consumes this distinct private working Source through its own current native
  admission. The Semantic scope/public-capture modules retain their own producer qualifications. Complete public
  disclosure, public/frozen input support, retained preparation/default worker integration and physical bounds still
  require combined native verification; source typing does not certify those outcomes.
- Members preparation's private [C3 parent composition](members-preparation-contract.md#cost-and-required-native-evidence)
  retains its documented History, Core, Access and cleanup terms. History opens its original through the Work
  execution port and keeps the same three-attempt limit. `MEMBERS_PREPARATION_SOURCE_DECLARATION` adds the selected
  Source phase: Library's metadata prefix, the existing bounded Search step ceiling, up to eight Collection source
  state checks, and transaction commit/rollback. Static declarations permit known dispatch; native source, owner,
  scope and identity checks establish currentness. Decision: Collection state reads use literal statement caps;
  Search's existing bounded work remains responsible for its nested filter evidence.
- `command/operational.ts` and [Core's frozen contract](../command/README.md#operational-transactions) now provide
  the Accounts-owned additive event-free fenced transaction and same-client DBOS intent in source. Library's
  consumer/preparation/native custody implementation remains required pending; this is no readiness receipt.
- `createCollectionSource` composes current native authorization, scoped observations and indexed canonical
  generations. `canonical-source-bounds.ts` is the closed nine-axis repair/publication/readback plan the store
  dispatches, Work consumes for the step ceiling, and receiving getters reuse. Missing Semantic scope/public
  capture remains typed unavailability. The installed Semantic scoped-observation factory reads retained native
  scope state and revalidates the exact capture, committed revision and source; public-output observations use
  the native public-output capture contract. Missing or stale evidence does not become current/ready-empty.
- `collection-kind.ts` projects mixed defaults or stored explicit choices without member observations.
  Owner overrides bypass observation access. Metadata reads do not enqueue work. Raw-original input is one
  nine-axis Library plan (`COLLECTION_KIND_INPUT_DECLARATION`): admission, two collision reads, one predecessor
  retirement, Source size-point/range, INSERT fence and native adapter invocation; `engineRequests` stays 0 at
  NativeCollectionWork. A raw original is not a Type vote. Missing scoped Type/disclosure stays typed unavailable
  and cannot certify a winner. Account-fenced operational transactions retain work with its owning account; the
  existing Library erasure inventory includes all four local kind stores. `collectionKindSourceBindings` installs
  the Semantic scoped-observation factory. `collection-kind-work-admission.ts` resolves the retained native
  definition through `collection-kind-definition.ts` and Semantic's committed receipt producer. Audience closures
  and Type evidence consume that definition; they are not prerequisites for constructing it.
- `work-module.ts` registers Collection listing effects and ordinary entry, label and copy retention. `account-fact-purge.ts` exports
  `purgeAccountFactsPage` for entry/copy/follow, without a terminal whole-graph worker. It still omits most of that graph.
- Decision: due-command and default-worker retention growth at 256/1024/4096 uses complete `cost-folded` captures,
  preserving foreground/background occurrence ownership, failures, relation identity and row/block/cost attribution
  within the existing budget; retain raw plans only when a test asserts plan documents.
- Semantic's `identity-epoch-store.ts:identityEpochStore`, admission/receiving custody, native birth mappings and
  bootstrap are implemented. Mapping maintenance, fixed participants, final coordinator and whole-query Source2a
  remain missing runtime producers. Existing point Access/disclosure, `subjectSource` and projection checkpoints
  do not close them.
  Content reaction commands exist, but inspected worktree/dev has no `readLiked`/`readLikedVersion` implementation;
  obtain actual raw/version and DDL receipts rather than inferring delivery from an earlier receipt description.
- `work-module.ts` registers Collection listing and the [terminal participant boundary](erasure-participant.md).
  It runs the integrated entry/copy/follow purge pages, records explicit pending evidence and never mistakes those
  pages for a complete graph or no-data proof. Full graph cleanup and shared custody remain incomplete.

### Kind original controls

The additive `collection_kind_audience_origin` control is owned alongside the current Kind observation. It records
one exact original/expiry/formula/Source generation and immutable request deadline per Collection/audience, without
an Actor or permission verdict. The original Access factory captures it only after the installed evaluator allows
the current Collection. Native admission joins that control to the exact consent consumer and current observation;
a consumer alone cannot admit an original. Preparation generations are opaque producer UUIDs, unlike routed
Collection and Account IDs. The forward migration removes only the obsolete generation route check.

Consent changes cancel originals in the same home. Observation deletion cascades the bounded original control;
existing migrations and ordinary Collection tables are unchanged. The full callable declarations and remaining raw
interval/foreign receipt operands are documented in [Access](../access/README.md#retained-kind-audience-contract).
Source checkpoints are post-vote progress, not committed pre-Type raw input. Decision: Kind raw-original input
is one nine-axis Library plan with explicit zero engineRequests at NativeCollectionWork; native Type stays
unavailable. The admitted definition now resolves the genuine committed identity receipt independently of the
five audience closures. Neither that receipt nor consent/custody supplies those closures or a Kind winner.

`readCollectionKindWorkDefinition` retains the enrolled catalogue release and exact original audience, current
Source identity/observation, scoped capture/revision and native custody. The Source observation preserves its
own accepted meaning and includes the retained Kind release pin; a catalogue pin never becomes a receipt.
The definition lookup uses the exact scope registration and finish association at the current revision (the
preceding revision after ready advancement), its completion and one bounded native receiving locator. Initial
registration goes through Semantic's capture/ready association checks; repaired registration uses its actual
job, attempt and receiving keys. Missing historical associations stay unavailable without backfill.

The getter calls `resolveCommittedIdentityScopeReceipt` and `holdCommittedIdentityScopeReceipt` with the installed
`collection-kind` context. Each call directly charges the same admitted `NativeCollectionWork`; returned work is
cumulative and is never added again. The Library lookup prepays eight native rows/points, one statement, its
literal/bind bytes and bounded metadata/attempt projection. Every use holds the real receipt on that same live
Source transaction. Return from and release the home before foreign preparation, then bind/admit the same original
with its unchanged Pool, owner, partition, preparation and deadline for final adoption. Repeated admission preserves
current consent, original expiry, Source fences and custody; a copied definition cannot carry a live hold.

Accounts still owns fresh original authorization and all five native audience closures. Its current
`kind-audience-original.ts` prepare/verify bodies must consume this actual definition instead of treating the
committed receipt producer as missing. Semantic still owns original and terminal Type/disclosure evidence from
the committed raw interval. Neither downstream result is fabricated here. Initial/repaired positive definitions,
final transaction currentness, accounting and unchanged permission behavior require deferred native acceptance.

### Native whole-query episode storage

`collection-publication-episodes.ts` exports `createCollectionPublicationEpisodes({pool,access,clock?})`.
Its `begin(actor,{collectionId,revision,visibility},requestKey)` is also the Collection command factory's
`beginCollectionPublication`. It uses ordinary current owner `collection:update`, every expanded private-family
read/list check and gate, pinned accepted rule bytes, the native private working Source identity, and the actual
command's account/fact fences. Admission runs before receipt replay. One command allocates routable operation,
immutable source and building output references, captures the original admitted initiator, holds the current
Collection revision CAS, and commits their commitment in the exact native creation receipt. An existing header is
locked without rewriting its native Source fence, preserving selected A's original publication proof. The Collection retains the sole query
AST. Desired visibility stays in the immutable target until activation; pending B does not select public membership
or replace A. Unknown whole-query cardinality stays NULL, with no complete receipt; explicit selected-output hooks
refuse such builds.

`readCollectionPublicationInitiator` independently verifies original native source bytes, digest, target, transaction,
write basis and exact creation receipt PK/commitment. Accounts' native restorer repeats its independent checks.
`readCollectionPublicationEpisode`, `readCollectionPublicationRule` and `readCollectionPublicationEpisodeVersion`
return private domain data on the supplied client. Missing/collected evidence has no reconstruction path. Current
rule use compares incarnation, Collection/rule revision, source generation, accepted release and canonical rule digest.
`advanceCollectionPublicationEpisodePhase` delegates mechanical admission to the existing live Core work-step port
and performs version CAS; it cannot complete output. `collection-publication-service.ts` binds begin and owner-private
status to those readers, while `collection-publication-work.ts` registers staging and delegates activation to the
single restored-initiator body in `collection-publication-final.ts`. `builtin-materialization.ts` uses the existing parent-creation capability and native
and performs version CAS; it cannot complete output. The final human command and output-selection body are exported;
the owning work-admission/getter, bounded query staging and default receiving composition remain independent
dependencies. Their unavailable implementations are not successful empty results. `builtin-materialization.ts` uses the existing parent-creation capability and native
grant initializer for the first owner write (logical revision 0 to native revision 1), keeping Everything/state IDs
stable and accepted meaning pinned in the native header. Its storage title defaults to `Everything` or the accepted
state identifier until an owner changes it; no query AST is retained there. Liked refuses. The existing canonical
Source producer shares its identity allocator with original commands: it allocates an actual native scope only,
without claiming capture, observation, repair or custody completion. No public/frozen/full-query completion proof is claimed.

The work-admission/getter independently reread this committed episode and its original initiator receipt, current
pinned rule/release, private working identity, complete canonical Source generation, scoped identity observation,
current native receipt/custody, and unknown-size B on that same Core client. Missing current Source or scoped
prerequisites remain unavailable. Bounded query staging is implemented; final human command and default receiving
composition remain independent dependencies. Their unavailable outcomes are not successful empty results.

The existing terminal participant invokes `purgeCollectionPublicationEpisodes` in bounded owner-indexed pages,
removing private source/operation/initiator snapshots even when completed public A is retained. The three families
join its native probe inventory. Current account fences prevent late creation. Foreign principal/operator custody,
shared Core history and receiving/SDK minimization remain explicit pending obligations; local exhaustion cannot ACK.
The focused episode suite adds original native creation, replay/current authority, changed rule and receipt-retention
and built-in first-write assertions. These native assertions have not been executed here.

### Explicit membership Publication hooks

`collection-source-output.ts` exports `beginCollectionSourceOutput`, `appendCollectionSourceOutput`,
`completeCollectionSourceOutput`, `cancelCollectionSourceOutput` and `readCollectionSourceOutputInventory`.
The first four use the actual caller-owned Core command transaction with current `collection:update` authority
bound to that Collection; they hold its curator's native `shareAccount` fence through commit. The caller supplies
an explicitly selected membership set through ordinary Source/subject admission and emits its ordinary Collection
update event. These hooks do not implement query evaluation, another command runner or grants. The ordinary
selected-set HTTP consumer is `collection-publication.ts`, described below.
The native output test calls them through real Access-authorized Core commands. The production native source
reader consumes their selected COMPLETE facts; no private-query producer or test inserts ready output.
Decision: native output byte admission measures returned row projections (empty PostgreSQL command results cost zero projection bytes), the read snapshot rolls back any dispatched BEGIN rejected during result admission, and the runtime fixture composes Library before creating and exposing saved-dynamic Collections through the owner API.

Append admits at most 100 strictly ordered subject UUIDs and a 4096-byte checkpoint/input, checks the exact prior
frontier and source fence, and commits rows with its checkpoint. Native member insert/update/delete hooks independently maintain actual row counts and tuple writer fences.
COMPLETE requires both that inventory and its append checkpoint to equal the declared exact number of
members, including genuine empty output, and selects the generation atomically with advancing the Collection
source fence. A pending B never replaces selected A. Any visibility transition changes that native fence, so an old
selection cannot be resurrected by a later visibility change. Private or deleted Collections are not output.
A known unlisted Collection remains governed by ordinary known-ID Access, never public discovery.
`NativeCollectionMetadata.outputGeneration` is the selected native generation; `authority='activated_output'`
selects only the output driver. The native raw-page and original-probe functions are its current consumers;
canonical factory integration still awaits the shared producers below. `outputPublication` carries the exact native
`CollectionOutputPublication` locator described in [native capture](../../../../docs/collection-source.md#existing-owner-native-capture-and-custody).
The active saved-output identity uses the distinct `active_explicit_output` scope with selected `outputGeneration`,
`publicationTransactionId` and positive `publicationPosition`, retaining the real curator and existing owner/
receiving/source binding. Native output hooks stage an immutable receipt under the live Core command callback;
a deferred constraint requires its actual same-transaction Core write basis, native xid and source/head/member
fences at commit. The lower native capture scans that COMPLETE generation only, checks exact raw exhaustion/count
and holds the final writer fences. This is structural custody and supplies no original/terminal subject or viewer
authority. Pending B leaves A selected; subsequent activation, source changes, rekey/delete and account fences
invalidate fresh A use. Existing held A can still be revalidated/released without new read authority.
Frozen ownership after account T/curator minimization, destination disposition and full native/main proof remain
pending. No Account is invented from a Collection ID and no public catalogue capture is reused.

`collection-source-order.ts` publishes the shared raw ordinal data types and the CollectionSource
`readRawOrdinalPrefix` call. `readNativeCollectionRawOrdinalPage` uses the all-state
`collection_member_raw_ordinal` index with a strict `(ordinal_key,member_id)` seek and raw limit 1–100.
Retained deletion episodes advance its frontier and consume work; they provide no disclosed membership or
canonical completeness. The projection excludes notes and other retained payload, and its statements, rows,
points, keys and bytes use the existing native Source work ledger. Native observation and current source fences
are checked on each page. The selected Members path consumes one raw occurrence per existing preparation
invocation; Search advances deleted and duplicate occurrences on that raw frontier and establishes canonical,
disclosed output before continuing its ordered page. An exactly full window requires a later actual exhaustion read.
Unsupported or unbound source/work contexts remain unavailable. Decision: keep selected ordinal dispatch at its
declared one-row limit and preserve the existing finite preparation and page continuation schedule.

Source storage retains at most two generations, including cancelled, abandoned and superseded copies. With no
actual destination-disposition producer, a third allocation returns `dependency_unavailable`; it never reuses a
lease, infers NoData or deletes a source copy. Source-local inventory returns the exact retained generation keys
and member counts in one indexed bounded range. It does not certify receiving/control/reader cleanup or terminal
account erasure. Terminal public freeze and the actual shared disposition binding remain pending.

### Whole-query publication staging

`collection-publication-staging.ts` is the sole bounded staging producer. Its literal entry point is
`stageCollectionPublicationStep(tx: OperationalTransaction, locator: CollectionPublicationLocator,
options: CollectionPublicationStagingOptions)`. The original module also exports
`readCollectionPublicationStagingCheckpoint` and `readCollectionPublicationStagingSeal`. The first takes the genuine
operational transaction and shared `NativeCollectionWork`; the second freshly reads native committed state on either
an admitted work transaction or the actual authorized final Collection command. Returned references are not grants.

The episode's ordinary begin command allocates a `whole_query` generation in the existing native output namespace.
`expected_members` remains NULL while B builds; zero is reserved for a genuinely known empty selection or
an exhausted whole query at final activation. The original two-retained-generation limit, curator/SDK/epoch writer
guards and destination disposition requirements remain. B never changes the selected head A. Selected-list append
hooks refuse whole-query generations. Final activation uses the ordinary `completeCollectionSourceOutput` hook with
its same shared work ledger and exact episode locator/version/phase/selected-A snapshot. The hook independently
rereads the native staging seal, rechecks local episode/rule/owner fences, and switches visibility and B atomically.

Each step admits and reads the whole current publication definition on the same Core client before Source/Type work. It
uses the shared Source, id order, compiler and evaluator, transferring one allowance in every dimension. A private
bounded frontier retains at most one unfinished canonical subject and native leaf progress. Unused suffix/lookahead
is charged and sought again after the last settled key. Positive and excluded subjects retain their native evidence
references; complete original/terminal, raw, negative and order dependencies remain in the native Source capture and
scoped observation. Neither a raw-source exhausted bit nor a first canonical page seals the query. Canonical native
capture exhaustion, all query decisions, final current custody/identity/source fences and whole-definition equality
are required. Rows, evidence, checkpoint CAS and native exhaustion receipt commit together. The fresh seal reader
checks the exact receipt/header native transaction, version, member/evidence fences, native canonical generation and
current custody/identity/source, including the actual owner fact-source fence, before returning a count. A caller
cannot supply a count, completion flag or proof. The retained definition digest excludes only the scheduling phase;
each step still compares the whole getter result before and after foreign work. Moving a sealed episode to
`awaiting_activation` therefore does not reinterpret its pinned meaning or invalidate its unchanged native seal.

The delivered Search work-context union has a distinct `collection-publication` branch. Its admission rejects a
locator without the live Core work-step and exact owner namespace, then independently rereads the immutable episode
and exact original creation receipt before checking current Source evidence. The getter returns only the complete
current pinned definition and native references; it does not issue Source acknowledgements, complete-cut proofs,
viewer permission or activation authority. Source capture and repair remain with the existing bounded canonical and
scoped-observation producers. Catalogue leaf sealing remains unavailable until Search exposes its actual current
public Source/index proof in addition to the private owner capture. No index dependency is invented for a pure owner
query. The original public DYNAMIC whole-query/lifecycle/C5 outcomes remain unproved. The focused output-mode
assertions exercise real native interrupted/replayed allocation, unknown versus empty cardinality, ordinary-hook
refusal, changed fences, selected-A preservation and the third-copy limit; they are not a whole-query pass.

Retention/custody inventory: `collection_publication_staging` is keyed by `(route,collection_id,generation)`, with
exact publication and account indexes; it retains only immutable rule/native source/custody references, digests,
scope basis and a bounded frontier, never another private AST or Actor. `collection_publication_staging_evidence`
adds the exact canonical subject key, including excluded decisions. `collection_publication_staging_seal` retains
the native version/fences/commit position. All three are noncascading FK descendants of the existing retained output
and join its positive account-erasure inventory, including after source curator minimization. Account/receiving and
native admission fences reject late writers. Disposition must remove evidence/seal before staging and output; there
is no new cleanup participant, reclaim, lease ACK, public Search payload, work payload mirror or terminal completion.

### Whole-query publication transport declarations

`collection-publication-http.ts` exports `collectionPublishQueryRequestSchema`,
`collectionPublicationStatusSchema`, their static DTO types and `collectionPublicationStatus(episode)`.
The selected routes are `POST customMethod('/v1/collections/:collectionId', 'publish')`
(`POST /v1/collections/{collectionId}:publish`, operation `collection.publish_query`) and
`GET /v1/collectionPublications/:id` (operation `collection_publication.get`). Both require current
`collection:update` and the existing `gate:collections`; status is owner-private and `private, no-store`.
The endpoints are mounted through the ordinary gated native API and use the existing `collection:update` action.

The closed request is `{revision,visibility:'public'|'unlisted'}` with ordinary Idempotency-Key. Revision zero
allows an actual logical built-in's first materialization by the owning command. Requests supply neither an
owner nor a selected set, private query, pins or evidence. The closed status is
`{id,collectionId,visibility,phase:'staging'|'awaiting_activation'|'refused'}` or
`{id,collectionId,visibility,phase:'complete',publication:{generation}}`. The complete generation comes from the
actual native output publication receipt. Other phases never expose B's working generation or selected A as B's
result. The projector is used only after native current authority; it does not read, admit or complete work.
Internal creation retains its required `durableInitiator` commitment unchanged.

The actual native episode types live in `collection-publication-episode-contract.ts`; the distinct mechanical
role's locator and admission/getter declarations live in `collection-publication-work-admission.ts`. Their body
validates current native episode and private Source evidence on the same Core client before returning pinned work
data. The mounted service uses the real begin/status/initiator readers; the single existing Library WorkModule
registers locator-only staging and final activation. After activation, the worker binds the selected COMPLETE output
of both saved rules and built-ins to Semantic's public capture. It resumes the stored eight-key continuation
until the output is sealed. The public members reader uses that
selected seal, checks live original and terminal disclosure, and binds cursors to the generation and manifest.
Whole-query staging stores the native positive Source original beside each canonical output key (the winning
state original for a state built-in, or the exact catalogue Subject for a catalogue-only candidate). Membership
and seek order stay keyed by the canonical output key. The read joins each sealed key to its immutable member
row and checks the retained Source original and the sealed terminal. Explicit selected sets continue to use
their stored output keys. Earlier whole-query rows that lack the original are unavailable when examined:
the canonical key alone cannot establish the missing Source operand. Empty generations still read normally.
A pending capture keeps members unavailable, including when a publication declares zero members. The existing
Source sweep resumes COMPLETE saved-rule and built-in publications with missing seals. It checks the active
curator, current public or unlisted head, staging generation and original episode. A saved rule grants no
authority to capture a private source or an explicit selection. For built-ins the sweep advances cancellation
of a superseded capture from the newer monotone Collection source generation and preserves the generation selected for terminal
public retention. Cancellation releases the exact hold only after the persisted gate and retained cuts close. The sweep reclaims
the obsolete output in 100-key pages only after it rereads the matching committed native and Semantic cancellation,
the newer source generation, and the absence of other retained references. The selected or frozen generation and
the immutable disposition remain available.
Once terminal retention selects a public built-in generation, the ordinary reader uses its exact retained
publication and still-held seal. Library account erasure advances the exact frozen output when cleanup encounters
its hold. Semantic transfers the hold through its original applied disposition with the same generation and seal.
Once the successor is committed, Semantic retires the exact private Collection Source registration and releases
its hold through native custody. Each committed step returns the erasure workflow to the same Collection.
Terminal cleanup detaches the curator and original account publication row once the required custody has cleared.
The Source sweep can resume these steps after interruption. Once attribution is cleared, each member seek reads
the committed successor, account-free retained generation, current identity scope and seal in one read-only
snapshot. The final seek rechecks that generation and seal after disclosure. Other held or uncertain copies keep
de-identification pending. The same sweep can capture a retained built-in output whose original capture was
missing or unfinished at T. It reads only the immutable frozen set under its actual activation, and resumes
the original capture if one exists. A terminal freeze now retains the verified activation coordinates before
History can minimize the original write basis. Older frozen rows without those coordinates require the matching
original basis or an already committed native binding that retained the same activation.
`collection-publication-http.test.ts` retains the unmet real API/default-worker acceptance and focused closed
grammar/privacy assertions. It uses the existing native fixture and actual output rows/receipt, with no replacement
worker or domain backend. Schema availability and local typing do not establish that native acceptance.

Decision: retain the 100-key and 262,144-row staging ceilings; do not raise either cap or reduce a useful producer limit while the complete first-subject plan exceeds them. The derivation and remaining plan work are recorded in [Whole-query Collection publication cost](#whole-query-collection-publication).

The current public-catalogue input branch is refused before Search scope preparation because its current public Source/index proof is unavailable. Accepted staging plans therefore have `engineRequests = 0`; the service-local eight-axis Work receipt adapter states this zero explicitly. A private owner plan cannot use a public catalogue hit, selected output A, a returned phase or a copied checkpoint to complete B.

### Explicit selected-set publication

The distinct whole-query seam in `collection-publication-work-admission.ts` rejects clients without
the original live Core work-step, exact fenced owner namespace and native attempt time before IO. Its published
locator and result declarations remain unchanged. It consumes the real episode, operation/source, creation receipt,
current rule and native Source readers. A current pinned definition is returned only while the private working Source,
identity observation, repair receipt, custody and unknown-size B still match the exact episode. Selected-set output
rows cannot supply that authority. This admission does not establish whole-query completion, disclosure support or
activation, and the original public DYNAMIC whole-query/lifecycle/C5 outcomes remain unproved.

`POST /v1/collections/{collectionId}:publishSelected` takes the closed body `{revision,subjectIds}` and ordinary
Idempotency-Key. `subjectIds` is an explicit selection of 0–100 distinct raw native Subject IDs. Calling this
method consents to publishing the current title/description/presentation metadata and changing visibility to
`public`, together with **only that verified selected set**. An explicit `[]` requests an empty publication; an
omitted array is invalid. This is not publication of an entire saved-query snapshot. Complete saved-query result
publication remains a separate producer and outcome; neither a first page nor a query-wide count fulfills it.

Saved `source.kind` selects the population: `owner` uses Library facts, while `catalogue` includes matching
catalogue Subjects without requiring curator facts. Omitted source retains owner compatibility; built-ins remain
independent. Publication admits the stored expanded rule and accepted release, rather than reinterpreting it against
current activation. Native saved admission carries population to the execution seam. The catalogue Source producer
is not installed there yet, so that branch remains unavailable; owner capture and discovery listings cannot replace it.

The target is an active saved-dynamic Collection owned by the caller. Curated Collections, built-ins and another
curator's private rules remain concealed. Current `collection:update`, expanded private leaf scopes/gates/Access,
account share fencing and native header CAS apply.
All of those checks also precede Core receipt replay. Selected original and terminal identity/disclosure and actual
Source membership are prepared after releasing the parent home. Every raw reference and every complete-original
private fact reference consumes current original/terminal disclosure before fact hydration and canonical
deduplication; an unobserved original cannot borrow a positive from a different alias. Saved predicates use the
existing owner-filter interpreter and native complete-original closure, never a publisher evaluator or raw-point
self fallback. A selected nonmember is concealed, and an unproved selection returns `503 dependency_unavailable`
without a write. No whole-source scan, result truncation, query count, Actor or permission payload is published.

Preparation uses `bindOwnerFilterRead`, `CollectionSource`, complete native closure and scoped observations.
One nine-axis plan sums binding, Source/scope/private authority, canonical deduplication, each
positive/negative selected branch, pre-receipt reauthorization and output transaction. Each branch pays the native
100-key group, full 32-label probe and accepted Members Source bound. Closure independently caps 100 references
and 50 originals; every original pays disclosure even after deduplication. Empty selection still pays live Source,
capture and command work. Three bounded attempts repeat the maximum operation. Compatibility translation refuses
nonzero `engineRequests`; zero in the SQL-only declaration does not price an uninstalled catalogue route or establish
receiving. Incorporation must derive reached catalogue costs from producer SQL/binds, escaped projections,
currentness, disclosure and existing attempts, retaining all nine axes.

The consumer transfers the plan through `NativeCollectionWork`. It holds the full
actual-size output, activation, History/events, receipt, serialization and rollback price before verification,
then dispatches the bounded Source, disclosure and private fact callers from named plan terms. The Work binding's
per-operation ceilings and measurement capture limits remain independent and unchanged; the selected plan does not
raise a producer's own closure, query or result cap. Missing Source/capture/original-reference evidence remains
unavailable. The final owning transaction compares the complete native header/rule, authorizes every private leaf,
and revalidates scope before receipt lookup. No foreign home is opened while the parent is held. Relevant changes
roll back the entire command and leave the prior selected output active.

Decision: retain the first prepared header/rule as this request's comparison across Core serialization retries.
Each attempt reacquires current owner/private authority; a changed definition returns conflict before requesting
its replacement Source. A new request and an authorized exact receipt replay still prepare from current evidence.
The existing real source-fence race pins rollback and conflict; the replay/replacement cases retain their assertions.
The replacement read walks ordinary one-key cursors because the shared fixture retains earlier owner facts, and
the accepted-release case reads its already prepared Source without starting an unrelated preparation worker.

Decision: reuse the selected publisher with saved population and accepted meaning; incorporate the catalogue
producer at the existing binding, never through another adapter. One causal regression covers release changes,
fresh publication and currently authorized exact replay. Catalogue membership/properties must affect fresh private B;
last-complete public A changes only on explicit activation. Timeout retains the original uncertain intent and only
its receipt confirms it. Selected IDs and explicit empty sets never prove whole-query exhaustion.

One authorized Core command changes public visibility/header revision, calls begin/append/complete on the existing
output hooks, and emits the ordinary Collection updated/listing events and receipt. Only COMPLETE advances the
source fence and selects the generation. Complete A stays selected until verified complete B commits; no building
generation or partial set is returned. The existing two-retained-generation refusal and uncertain destination
disposition stay unchanged: no timeout deletion, NoData inference, cleanup ACK, new participant or worker is added.
Account erasure/minimization retains its existing ownership and pending native proof.

The closed response is `{collection,publication:{generation,state:'complete',itemCount}}`. `collection` is the
saved-dynamic metadata DTO, without predicates, pins, curated counts/times/order or member notes; `itemCount` is
the exact verified canonical selection size, privately returned to the current curator, not a public query count.
No pending or unavailable response can masquerade as a complete empty result. `collection-publication.test.ts`
adds ordinary native empty/nonempty, exact-selection, membership denial, CAS/source race, replay/current authority,
two-generation refusal and closed-input cases using the existing fixture. Those cases require the actual pending
Source producers; source typing is not native, privacy, whole-command, protected-use, visual or promoted-main proof.

The independent canonical runtime cannot be completed by substituting `identityEpochStore.readMappings` for the
shared whole-source observation. That real API observes at most 100 specified originals; it does not register or
observe complete excluded/order/population dependencies, retain a scoped reader revision, or fence first apply
into the fixed Library participant. The current canonical ABI still requires the superseded whole-identity
`basis.identity.digest`; `readIdentityBasis` and `readSealedSubjectIdentity` named in its old handoff have no
current native exports, and the owner contract forbids reinstating their global home sweeps. The adopted scoped
register/arm/finish/revalidate factory is callable but its native producer returns unavailable in this checkout. Its binding must come
from Semantic; this slice supplies neither a replacement identity protocol nor a third participant.
`semantic/identity-epoch-mapping.ts:stepIdentityEpochMapping`, the fixed Library participant's concrete export,
`semantic/public-filter-source.ts:publicFilterSource` is callable but unavailable; the shared destination-disposition producer also remains
unavailable here. Core's real `runOperationalTransaction` and `enqueueIntent` exist; a default canonical worker
must bind them to the actual shared scoped Source/admission producer before it can publish or expose readiness.
The added runtime/growth suites require successful real store/factory behavior; they intentionally do not turn
missing coverage into successful empty or preparing assertions. They have not been run in minimal mode.

### Default owner-query composition

The kernel passes its registered Search service, real Access, pool, clock and trusted route key through the
Collection and Continue factories. `builtin-runtime-query.ts` opens the actual native Collection Source with a
Core-minted read time and one transferred direct-owner reservation. Everything, state and Liked members consume
that Source's canonical prefixes and current membership; reaction-only Liked uses the Content source version,
independently of Library's fact head. Empty native Everything/Liked and Continue unions remain pure logical reads.
Raw metadata and retained scope identity discovery never execute a built-in members query recursively.
Each built-in descriptor, directory listing, proof of an empty member page, and source version observation uses one
bounded repeatable-read snapshot with its original deadline. The retained original-input primitive keeps its
no-deadline contract.

Admitted built-in filters use `createSearchScopeForService`, native id/source order, `sourcePrefix` and current
`evaluate` on that same service. Search's additive `work(result)` returns the actual preparation/evaluation receipt
without changing its existing opaque result shapes. The read-only option requires an already published scope and
never retains a definition, prepares a scope or saves evaluation progress. All refill, negative, lookahead and final-disclosure work shares
one reservation. Final reads mint a fresh native time and compare source, identity and exact source-version fences.
Continue consumes native chronological original seeks and complete Source groups, completes timestamp ties before
canonical ordering, and evaluates the existing accepted-state/session supports after releasing the owner snapshot.
It creates no preparation, persistent source header or grant, touch, receipt or work intent.

Continue HTTP SQL observation attaches once to each physical client on the Pool's `connect` event and captures its current
query implementation. Preserve real Pool/client identities and method replacement: native work accounting wraps
`connect` and `query` in place. A forwarding proxy that dispatches through the mutable target method recursively
reenters the installed wrapper. The focused HTTP suite checks the process lifetime RSS peak against 1.5 GB.

Decision: Continue owner snapshots use a local deadline-bound checkout and query client for the same repeatable-read
owner proof and result. The original deadline covers checkout, `BEGIN`, every statement, `COMMIT` and cleanup; a late
checkout starts no SQL, and unresolved or uncertain native I/O discards its client without queuing rollback behind it.
Snapshot failures retain their original error, and owner connections are released before native Source or other foreign
preparation begins.

The existing Continue GET also accepts optional `view=BASIC|FULL`. An omitted view and `BASIC` preserve the original
closed response exactly. `FULL` adds nullable `subject` using the native `SubjectSummarySchema`; `continue-query.ts`
calls the existing `readSubjectSummaries` once with only the shown canonical IDs (at most 100), the request Actor,
current Access binding, deadline, trusted route key and `Accept-Language` ranges. The summary reader retains its
per-partition anchored batches and 256-ID ceiling. Unknown or currently withheld summaries remain `null`. The existing
final owner, complete Source, disclosure and version comparisons run after this batch; a changed source returns the
existing unavailable response without delivering either the page or its headers. The cursor binding, activity order,
readiness, and BASIC shape are unchanged.

For revision-zero private Everything, the owner's current shelf count can admit an ID-ordered direct read of up
to two requested pages of explicit Entries. Indexed probes must establish that Entries cover the whole
population. Each original must map to itself and the bounded Entry seeks must reach EOF at the admitted count.
The reader can apply one released statement range using Semantic's complete public selection and the shared Search
matcher. The signed continuation binds the owner fact version, partition epoch and evidence for the complete
population, including exclusions. FULL presentation and viewer overlays retain their final currentness checks.
The shared owner directory retains annotations and reviewed observations under the unpinned entry family after
a state clear. Its worker repairs earlier personal rows and deleted-label child ranges in pages of 100 under the
fact writer lock. When the only physical assignments belong to deleted parents, a completed directory with no
pending parent repair and no support can establish an empty Everything in the same owner snapshot.

Outside the entry-only plan, a nonempty logical Everything needs its published canonical generation and
complete original groups. The [canonical Source](#required-built-ins-and-personal-space) owns that publication.
The [reservation contract](members-preparation-contract.md#local-api-and-authority) still requires an active
curated header. A read-only Search preparation uses the published scope and the admitted query and release.

For an admitted catalogue-plus-owner request, Search passes its retained filter, public binding, queried observation and execution to Library's native owner reader;
Library revalidates that execution and its privacy-reduction closure. Owner-only and mixed predicates use the
same captured Library Source and same caller reservation for native identity, preparation, candidate work and
final disclosure. A catalogue-source owner filter without that actual Search query remains unavailable; a
Library capture never substitutes for the public Catalogue population. Missing readiness or insufficient
complete work still cannot become a successful partial page. No synthetic actor, private Boolean evaluator,
replacement index, global identity sweep or shared custody completion is supplied here. Native user cases and
the added current-source-unavailable case remain integration evidence to run; local typing does not establish
those outcomes.

Search obtains owner fact locators and the owner-fact fence through installed Library native ports backed by the
public `owner-filter-native-closure.ts` and `owner-filter-native-binding.ts` entries. Library owns the fact SQL,
fence query and locator mapping; Search charges each bounded read to the existing member-work reservation before
dispatch. Search does not import Library owner SQL or reimplement its native fact mapping.

### Scoped subject-search status

[Owner consumer requirements](../../../../docs/library-owner-queries.md#scoped-subject-search-consumption-required-runtime-pending)
adopt existing `subject.search` with Library/Collection scope plus all owner/catalogue/text conditions.
Search's sole `docs/subject-search-conditions.md` contract is pending adoption here; Semantic's one pure request
grammar producer follows its freeze. Verified request/logical-owner authorization bridges, native owner text
index/analyzer/ranking, complete Source2a/privacy/identity and runtime remain pending. The linked owner section
owns exact one-Library-scope preparation, Everything basis reuse, Cost and future native evidence requirements.

### Required built-ins and personal space

Use one Collection members service/surface for curated, Everything, state and Liked. Native personal facts remain
truth. The [native owner plan](../../../../docs/library-owner-queries.md#native-candidate-support-and-complete-observations)
owns the ONE private OWNER candidate/support directory, native indexed truth and complete selective dependency/
repair design, shared by Everything/state/Continue/Liked and admitted owner queries. No per-built-in membership
cache or copied exact-fact-witness store. Every qualifying producer must insert discovery coverage atomically or establish
readiness through bounded durable preparation. Missing coverage returns preparing, never false empty. Stale positive
candidates lose membership/disclosure immediately under current native checks. Logical Library/Collection list and
detail reads are pure: no repair, header/grant creation, receipt or domain event. The common members GET and the
precisely admitted subject-search consumer above may start the SAME bounded idempotent derived preparation and
work intent, keyed by actual viewer, Collection, validated
filter/sort and accepted release/meaning, under [Dynamic Collections](../../../../docs/dynamic-collections.md#model-and-identity).
It writes no domain state, header, grant, event or receipt. Members GET preparation returns `202 application/json`,
exactly `{preparing:true}`, `Retry-After` and owner-private `no-store`; retry the same validated URL and cursor.
No members, next, operation ID or partial data accompanies `202`. Genuine exhaustion stays
`200 {members:[],next:null}`; unavailable runtime/work stays `503`. Zone POST remains unchanged.
[Continue GET](../../../../docs/library-continue.md#http-contract) starts no work; the members exception does not apply.
The Accounts operational producer uses SERIALIZABLE/current deadline/contention retry, existing command gate,
request-mode actual Access/current-T finalization and actor-free work-step partition/up-to-two active/unfenced
account FOR SHARE fences. Atomic intent uses pinned DBOS `enqueueInTransaction` on the SAME pg client as derived
rows, no separate intent table/relay/new queue/second connection. Consumer uniqueness enqueues only newly created
preparation with deterministic workflowID, no deduplicationID, locators-only inputs and shared-history custody.
No receipt/event/write basis/position advance; existing DBOS recovers it and expires only terminal workflows.
Consume the actual Core API; ordinary `runCommand`/`noEffect` or enqueue after commit is not this transaction.

Everything is the unique subjects with live explicit state, nonempty private annotation, at least one reviewed source
observation, effective live label assignment, retained session/history or retained holding. Empty/cleared annotation
shells, trash, follows, curated occurrences, ratings and published-log snapshots alone contribute nothing. Clearing
state leaves other facts intact; removing the last qualifying fact removes presence. Source privacy adds no public
disclosure path.
Labels need no profile lookup or binding. Only live entry and retained copy/session facts with actual accepted pins
support an in-use state set and all sibling state views, even empty siblings. Labels and soft-deleted snapshots support
none. Do not infer a historical/current type. Accepted pins keep immutable meaning; support data is derived, never a
second source of authority.

For presentation and labels only, an unmaterialized PRIVATE state view selects the lexicographically smallest
currently supported accepted release digest containing that state. Discovery unions all supported sibling identities,
including empty states; each native fact retains its own accepted pin and meaning. Digest order expresses neither
chronology nor semantic compatibility. A materialized header keeps its accepted meaning, a completed public generation
keeps its own meaning, and an explicit owner rename wins. Public DTOs expose no private pins, predicates or digests.
[Dynamic Collections](../../../../docs/dynamic-collections.md) owns the detailed contract. Native selection requires
its own indexed support access path and later performance proof, never a scan over an owner's releases; that path
is not implemented.

Built-ins have stable deterministic identities and private defaults. Empty logical Everything and owner state
reference discovery need no stored header or write scope. Dynamic DTOs omit curated count, creation/update times,
order epoch and occurrence fields; no fake zeros. Every account also has a stable logical Liked that is always private, including
empty `200`; the native builtin identity and members reader expose its current reaction-backed membership without
materializing a Collection header or changing Library state facts. First authorized
materialization moves revision 0 to 1 atomically with native Collection resource grants and `shareAccount`, without a read-grant override. Denied writes create nothing.

For nonmaterialized Everything, the canonical Source sweep visits the owner's deterministic ID through
`owner_index_control`. Its native Source requires complete personal coverage, settled label repair, an active
account and the current fact generation. A stored Collection at that ID takes precedence. The worker captures
and registers native dependencies, maps the bounded original windows and commits the exact identity capture ID
and revision with the exhausted id-ordered generation. Search can use that published population for a read-only
id-order filter. It still binds the viewer, expanded predicate, release and required public evidence to the query.
The worker reuses a current committed registration when advancing the canonical generation. The reader spends
the remaining page allowance across refills and compares the full query basis, including native bigint positions.
The mounted statement-range reader selects the current generation and its ordered original, terminal, driver and
fact keys in a bounded suffix. Each key retains its live support decision. A trailing incomplete group supplies
ordering evidence only. Semantic discloses the directed pairs in batches of up to 100 on the owner page ledger.
Mounted FULL reads obtain viewer actions for the selected IDs before projecting their current Subject and list facts.
The reader compares the ordered filter decisions and evidence, the Source, the owner fact head and the original
mounted viewer after projection, then revalidates every disclosure batch at fresh native time on the same page
ledger.

When the owner's index and pins reach readiness, that transaction hands the nonempty logical Source to the
existing canonical worker. After its bounded turns, a committed Semantic capture or enrollment step can identify
one successor for that same owner and Collection. A pending registration without such progress waits for recovery.
An authorized first-page range read returns `202 {preparing:true}` while the worker publishes the current nonempty
owner generation. The route sends the existing private cache and retry headers.

For an exhausted generation consisting entirely of explicit self-mapped entries, the worker's references supply
the complete ordered population. The ordinary reader checks the current fact generation, active owner home,
ready and unfenced Semantic scope, exact committed capture and revision, Collections gate and definition head
before selection and after FULL projection. The owner statement also binds the exact mounted account row.
After viewer actions and list facts, its final read compares those heads without enumerating references again.
A general reader captures its original mounted Source before reading its page if this plan declines.
Each batch of up to 100 repeats current Subject disclosure and one-key scalar selection at fresh native time.
This plan requires the active recording definition and retains rejected originals in the cursor basis.
At limit 100 with 102 originals and an open gate, the Source window, time and scalar operations declare eight
statements, 9,602 native rows, 3,963 points including checkouts, and zero identity metadata rows. These terms
cover the prepared range reader. Mounted admission, viewer actions and list-fact projection retain their own
currentness requirements. Closed-gate Access work must fit the remaining allowance.

The released-discovery fixture composes the native Library once with Kernel's pool, Access, route key, Search service
and clock; it advances current owner-index and pin metadata through the registered `library.ownerIndex` workflow.
Continue fixtures open `personal_library` and `reading_progress` through the ordinary platform gates. Empty eligible
state siblings use the common owner-authorized header reader and remain unmaterialized.

Library contains Continue, Everything, Liked, pins and All Collections; Following and History are separate
destinations. State is a tile chip in the profile's wording and a filter; state Collections can be pinned, never
mandatory navigation tabs. Continue is a bounded native read using active-session/profile-active-state eligibility,
ranked by session activity, never full-library browser sorting. Liked uses current SUBJECT like/love reactions;
clearing or another kind removes membership. Thread/post reactions never qualify; reactions alone add neither
Everything nor explicit state. Content owns the owner-scoped reaction adapter, and the native members reader checks
its current source version and disclosure before returning private Liked results. There is no following feed or public
follower total. An interim entry-only page is named tracked entries, never Everything.

Stored personal subject IDs and curated occurrences are immutable; new writes target the terminal. Canonical views
reduce live states and original-keyed private clear registers by highest `owner_write_seq` among merged originals.
A winning clear means absent entry state; it grants no presence. Views show conflicts, retain every original
fact/reference/pin, union labels and preserve separate copies/sessions. Browsing emits
one canonical card; the editor retains every occurrence/note/order. Canonical-ID indexes establish browsing order
and uniqueness. Identity observation, publication and cursor currentness cover the actual source and complete query
dependencies, including excluded and order originals. Relevant pending work prepares; changed relevant basis restarts
the signed cursor. Continuous disjoint jobs cannot stall a finite unchanged owner source. No global active marker,
universal page gate, per-page identity-home sweep or identity-basis protocol. Original withheld support never becomes
public through terminal visibility; current original/terminal authorization remains required.
The SAME fixed `library-private-follow-counts` epoch participant covers EVERY Library canonical record, including
OWNER candidate/support directory and concurrent first-apply rekey custody. Its ACK binds exact native
transactionId AND component/job/epoch/version/scope and every prior removal/addition/fence, current terminal/
account/source admission and stale destination rejection. Follow-only completion is insufficient; no third
participant or independent ACK. Consume the semantic scoped concurrent closure through the
[owner plan](../../../../docs/library-owner-queries.md#shared-operational-identity-and-disclosure-producers);
actual native participant, whole-query Source2a and custody proofs remain required pending.

### Working Source generation replacement

Decision: keep the stable `collection-source` scope. The canonical producer names its retained predecessor's
identity and committed capture, when available, when registering a successor. Semantic retires only that predecessor registration,
under the successor's complete current native capture fence, through its existing bounded attempt, directory-ticket
and native-hold release protocol. Registration waits for retirement; neither a different scope key nor overwriting
an active registration supplies custody. Old canonical rows and completed public output remain retained under their
existing capacity and disposition rules.

Output activation advances the working Source fence. Finite publication fixtures explicitly complete the existing
Source worker before replay or another publication that needs the new working generation. Replay still performs
current authorization before returning its receipt. `collection-publication.test.ts` retains the exact replay and
refusal assertions and covers actual old-hold release plus a delayed predecessor retirement after replacement.

### Native identity participant prerequisites

The [Semantic contract](../semantic/identity-epoch-contract.md#complete-library-canonical-coverage-under-the-fixed-participant)
owns the fixed participant protocol. The following inventory identifies existing native seams and their missing
custody; it defines no replacement writer or completion interface.

| Existing producer                                                                       | Native boundary still required                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collection-source-native.ts:readNativeCollectionRawPage`                               | Member, entry, label, session, copy and selected explicit COMPLETE output ranges exist. Built-in public and frozen reads use the sealed capture above. Structural identity mutation still requires owner-qualified receiving for affected scopes.                                                                                 |
| `canonical-source-bounds.ts` closed plan consumed by store, Work and receiving getters  | Indexed generation/reference/head storage supports bounded repair and publication under source fences and committed scoped observations. The default worker captures complete native dependencies; absent Semantic scope/public capture remains unavailable. Table absence or emptiness cannot establish coverage.                |
| `follow-store.ts:applyFollow`, `readFollow`, `pageFollows`                              | `follow-identity.ts` now has bounded original-to-follower discovery and owner-local pair/support/total/outgoing/fence mutations; `follow_count_source_identity` indexes negative and positive source rows by target. Semantic still must drive saved changes, route owner/target handoffs and reconcile a closed follow receipt.  |
| `owner-fact-version.ts:readOwnerFactVersion` and native entry/copy/session/label stores | `owner_identity_candidate_support` and `owner_identity_candidate` now retain structural source/fact locators and bounded candidate pages recompute live state with highest `owner_write_seq`. Birth/late-writer enrollment and integration into canonical generation rebuild/readback still belong to Source and the owner query. |

Semantic's installed `identity-receiving-effects.ts` now supplies the distinct receiving family. The original-home
structural gate and ordinary published follow-count gate retain their existing meanings. Independent owner effects
use `prepareIdentityReceivingEffect`, `lookupIdentityReceivingEffect`, same-transaction `admitHomeEffect` and
`recordIdentityReceivingEffect`, followed by released-home `reconcileIdentityReceivingEffect`. These APIs are used
by the receiver below; they do not replace native Source capture/hold or the independent control receipt.

`identity-epoch-participant.ts:stepLibraryIdentityEpoch` retains the exact fixed step ABI. Unknown, PREPARING,
cancelling and cancelled jobs are refused before Library effects. Complete receipt replay releases the read home
before Store reconciliation. `createLibraryIdentityEpochReceiver({pool})` is the exact default binding for the
Source owner: `advanceScope(key, after, context)` reads one prepaid sealed-manifest page at limit 1 and enrolls only
operations reread from that manifest; `step(job, context)` applies at most one queued receiver effect and returns
an explicit pending proof state. An unexhausted scope, unresolved owner handoff or missing follow closure keeps
completion pending.
The empty-directory path requires the committed first-and-final pre-arm page for every input generation and a
16-route check for building plans, affected members and selected, held or frozen outputs in the completion
command. A lost completion response recovers the same native step after rechecking the locked admission cut. Nonempty scopes require
Semantic to compose and independently reconcile the Source, owner, follow and six-driver receipts.

The Source owner can call `prepareLibraryIdentitySourceInvalidation(pool, selection)` using the existing
`IdentityReceivingSelection`, or recover a retained receiving locator with
`registerLibraryIdentitySourceInvalidation(pool, effect)`. It can call the fixed receiver's `advanceScope` for a
sealed six-driver plan. The Source must persist/retry either handoff: a crash between Semantic preparation and
local queue registration leaves the already registered expected effect pending.
The owned scope namespace is `library.identity.source.<role>.invalidate`, with roles member, entry, label,
session, copy and output. These scopes mean only basis invalidation; they do not acknowledge OLD withdrawal,
NEW addition, first-apply closure, whole-role rebuild, target fences or completed public output. The Source reader
must resolve each exact scope/disposition/effect key from its committed manifest, not infer it from selection JSON.
Its immutable source ID is the actual Collection ID for this handler. An absent canonical state is unavailable.

In the same admitted native receiving transaction, the handler locks the actual source and active owner account,
retains both working/ready generation bases, clears both ready/build pointers and checkpoints, marks mapping pending,
and registers structural `(original,source,incarnation,role)` existence. A sealed native role operation also applies
an idempotent owner candidate support delta, keyed by source incarnation and native fact. Each private role checks
the exact original fact before adding support. For a new logical Everything plan, the raw Label cursor and
manifest keep the label ID, and serving references and candidate support use the native assignment ID.
An exact deleted assignment with no occurrence ID has a separate generation-owned negative witness.
It participates in the bounded owner fold and never supplies candidate support. An unidentified live assignment
keeps the plan pending for the Label owner's bounded reservation cutover. Pre-cutover held seals retain their
receiving custody and are ineligible for publication staging. Admission cancellation applies while the job is
PREPARING. A sealed PENDING plan requires a Semantic control disposition of its existing effects and hold before
a fresh plan can take custody. Only an identified
assignment with its own live parent supplies support. Ordered Entry clears retain
their reduction evidence. Candidate reads recheck live original truth and the current
`owner_write_seq` winner. Facts, original IDs, pins, sessions, copies, values and
write sequences remain untouched. The receiving effect/frontier and these local changes commit atomically. Replays
resolve that receipt before mutation, so a lost response cannot invalidate a newer build. Source/receiving/control
custody precedes queue completion. The partial pending index selects one raw work key without scanning completed
history, including lower-key registrations arriving behind previous work.

The installed `native-source-custody.ts:createNativeLibrarySourceCustody` supplies bounded `capturePage`,
`finishCapture`, same-CommandTransaction/native-T `readAndHold` and `releaseHold`. Semantic's receiving record
retains the capture identity/receipt and exact hold. The Library queue accepts only same-home account/source/
receiving/control work, under the actual account barrier; foreign homes are retained as precise owner handoffs and
public/frozen outputs remain owner-qualified work. The Source adapter must invoke the receiver inside its existing
live maintenance frame and carry its opaque prepaid context through all pages. Ordinary destination disposition is
separate from identity hold release. Library receives that live frame as an injected `LibrarySourceFrame` accessor
(`libraryWork(pool, token, deadline)`) in `createLibraryIdentityEpochReceiver` and `createLibraryIdentityNativePlanner`;
the participant never imports the frame module, so the adapter index keeps only type re-exports and adds no value cycle.

Custody uses the live caller frame for SQL reservations and holds COMMIT and ROLLBACK before checkout.
Closed statement counts and literal maxima enforce the static operation bound. Explicit-output custody fixtures
grant the OWNER presence reads: `library_entry:read`, `progress_session:read` and `copy:read`.

Stage order inside one frame call (`stepLibraryIdentityEpochWithSource`): native receiving effects, then source
scopes, then one follow page, then ordinary logical owner readback, then one canonical store call, then handoff and
closure reporting. A follow
obligation rides on the FIRST native OLD, NEW or first-apply row per (job, original, disposition); its cursor is the
row's `follow_partition`/`follow_after`, and it reads its terminals from `identity_scope_effect.operation.change`.
Each canonical store call receives the lesser of the frame's remaining allowance and its declared per-call ceiling,
then settles the usage the store returns. The ordinary Source writer checks blocking identity plan custody while it
locks the affected generation for reuse, repair, replacement or publication. The step reports `closed` only when
every stage closes; a foreign follower is recorded as an
owner handoff with its target in the locator, and it never blocks supported account-backed follows.

For logical Everything, ordinary maintenance advances one `(canonical, original)` from the sealed generation
per call. The existing Source scope row retains the current group's highest ordered entry or clear and a digest of
completed groups. The Source, admitted job and committed seal are checked in the transaction that advances the
cursor. Unsequenced state, a live winner without a pin and a lost Source fence leave the cursor pending. A second
bounded pass over the exact sealed references checks each original through `readOwnerOriginalTruth`, including
current label parents, and recomputes the ordered winner digest with `currentOwnerState`. It records a match under
the same working generation and native seal. A folded nonempty generation still holds canonical publication for
that Collection until completeness, receiving custody, and publication proof close. Other eligible Collections
can continue their canonical repairs while the fixed participant remains pending.

After a match, ordinary maintenance can stage the logical generation's exact publication basis once Semantic's
committed scope finish and current ready capture resolve through its native receipt reader. It locks that receipt
and compares the exact generation seal. The same command independently proves the copied job-home pre-arm page for
the finished Source ticket and saves its input generation, directory sequence and copy transaction. A later turn
repeats those native checks and reads the stage through the committed Core transaction before recording readback.
This evidence stays attached
to the held scope. It supplies the generation and capture basis for publication, while the serving head and the fixed
participant still require complete all-role coverage.

The existing canonical Source sweep offers this operation to the exact logical Collection at its saved cursor,
including clear-only owners with an active stage. Selection starts at the unique working generation and checks
its exact sealed plan and pending job reservation. Retained terminal and superseded plans remain available for
custody. When staging makes no progress, the sweep runs ordinary repair for that Collection before advancing.

For a nonempty admission, the ordinary receiver validates one copied sequence
per turn in the existing Library step's `more` state. The committed cursor binds the admitted input generations,
checks contiguous pages and the exact final empty receipt for each input, and folds their immutable native copy
receipts into a digest. Each checkpoint also names the same copy locator as the individual Source stage by digest.
For a job with foreign input homes, the receiver releases the job home before reading one input's claimed native
directory and page. The input read refuses moved, released or mismatched custody. The receiver then returns to
the job home, compares the selected cursor and admission seal, and checks the exact copied disposition and Source
receipts before committing. The checkpoint retains what the input owner proved at observation time.
At the last mixed-home page, the receiver reopens the exact terminal receipt of each admitted input and
compares their job-home copies in the same closing turn. The final checkpoint retains an ordered confirmation
digest. Earlier seven-field checkpoints remain valid inventory, including those with no closing confirmation.
The final cursor represents directory inventory. For a foreign logical Everything Source, scheduled scoped repair
can separately resolve its active unsafe preparation, the pending job's exact committed copy, and the original
directory owner's claimed ticket. It releases each snapshot, rereads the job copy, then holds the Source preparation
again in the Library planner's owner command alongside the complete current RAW capture, account and Collection
fences. The Source progress row retains the digest and native transaction of that exact pending claim. The
planner can then build one private RAW key per turn in the normal working generation. It checks the original at each
admitted input generation, including the old generation retained by Mapping after header turnover, and reads the
native Mapping transaction for an affected original. For an unaffected original, it repeats the released Source
and published control observations and applies Semantic's normal mapping classifier. The Source owner rechecks
the copied job claim, complete capture, generation and exact plan frontier before committing that key and its
mapping evidence digest. The working generation stays held by the exact local Source attempt. After RAW
exhaustion, an independent bounded traversal starts again from the original retained OLD and RAW sources.
It compares each remapped key and its exact expected effects and reference or Label absence, then matches the
complete frontier. The Source home commits the matching readback, manifest seal and native transaction together.
The native page reader rechecks the pending claim and reads only the exact committed matching seal.
For a foreign Source, each receiving binding retains a digest of that seal. Source progress keeps the original
prepared claim and its native transaction even as the per-effect cursor advances. A Source turn checks the exact
applied receipt, its job-home custody and the live Source seal before advancing, including after the effect's
individual capture hold has been released. The finished Source keeps the exact private generation under native
custody. Job-home queue completion, serving and the fixed participant still require their own native role proofs.

Semantic's prepaid Source schedule must reserve inclusive `WorkDimensions` for each planner, discovery,
verification and transitive operation, including retry, rollback and receiving/control custody. Each follow page
must fit the installed statement ceiling; refuse an original partition that cannot be fully funded before I/O.
Drive saved changes through first-apply and late-birth closure. The coordinator reconciles the fixed Library receipt
only after all six roles, canonical publication/readback, owner proof, follow partitions, and receiving/control
custody independently close. Empty queues and owner handoffs do not establish completion. Published undo also
requires the existing Mapping, Search and coordinator composition.

Retention inventory: `identity_epoch_participant_work` stores exact receiving locators at the account/control home;
`identity_epoch_participant_scope` stores source-plan cursor/exhaustion; `identity_epoch_participant_handoff` stores
unresolved owner locators; `identity_epoch_source_basis` retains detached source bases; `owner_identity_candidate*`
stores structural fact locators; and `owner_identity_scope` stores structural existence. Each has a bounded
partition-leading index; `follow_count_source_identity` leads by target and includes negative rows. Receiving native effect/frontier and control
custody remain in the existing Semantic ledgers, with their existing erasure-role/receipt obligations. Events contain
job locators only; no new DBOS payload, worker or workflow output is created. These private links and bases survive
uncertainty until actual irreversible Source/receiving/control closure, never timeout or local count exhaustion.
Library's erasure probe now names all three stores, and its missing-custody inventory prevents an ACK while their
minimizer/late-item handoff is absent. Inherited job subject/operator-role locators for these Library copies also remain unbound;
the owner-prefix probes do not certify absence for those other roles. Neither local invalidation nor Semantic
reference exhaustion proves erasure.

Cost: one exact registered work key, native source/account/gate/receipt points, one source-state mutation and one
structural directory point per step; zero original fact enumeration, engine calls or history scans. Existing
command/callback/Source hold/control ACK/replay work and all retained copies remain charged to shared limits.
Frozen refusal, positive reversal, and six-driver custody and growth acceptance remain required.

### Native owner state-write sequencing

[Owner state-write order](../../../../docs/library-and-collections.md#owner-state-write-order) owns the rule. Entry
create/update, physical clear and Undo restore must increment one per-account counter in the owner's partition,
using `UPDATE ... SET seq=seq+1 RETURNING seq` in the same authorized transaction as the fact, receipt, source hooks
and outbox. Initialization is part of the first authorized write, never GET. Live entries store the result as private
`owner_write_seq`; clear stores its new sequence in `entry_clear` in the same transaction as physical deletion,
archive retention and receipt. All of an owner's state writes share that partition and total order, with contention only among that
owner's state writes. Do not derive this order from a global coordinator, clock/UUID sorting, max of unrelated
per-slot revisions or an executor hook.

Native receipt replay skips allocation. Failed/denied/CAS-stale/expired/occupied operations roll back counter changes
with the fact; branded `noEffect` cannot persist a counter update. Successful state-setting writes allocate even if
their value equals another row. Use native bigint for counter and stored sequence, no Number truncation, reset,
wrap or client-selected value; overflow explicitly aborts the write. Physical payload purge and derived repair
allocate nothing. Epoch maintenance consumes `owner_write_seq` and re-keys only derived indexes, never originals.
The counter is private ordering data, never permission, an account lifecycle generation, a membership witness store
or a disclosed aggregate.

The delivered [`allocateOwnerWriteSeq` contract](owner-write-sequence.md) owns the live-execute, same-owner allocator,
private counter/columns and integrated native set/clear/Undo callers on that same authorized command, including the
original-keyed clear register. Null is legacy/unsequenced, with no default/backfill.
Bounded legacy NULL migration/cutover/readiness, epoch consumer and complete terminal/shared-custody cleanup remain separate producers. Existing unsequenced values must not be ordered by dates, transaction UUIDs, source-type positions or fabricated zero.
The [native cutover plan](../../../../docs/library-owner-queries.md#sequencing-cutover-bounded-cuts-and-native-proof)
requires complete authoritative native state-write evidence, exact verified locators and bounded live-write cutover,
or explicit real owner reassertion. Affected winner/NOT-state/Continue state stays unready; independent complete
original/presence/label/session/holding paths need not all wait. Fresh supported writers must set real sequences
before canonical readiness. Unknown chronology is a required producer gap, not a permanent launch exception.

The distinct delivered [`readOwnerFactVersion` ABI](owner-fact-version.md) reads one exact owner head in the caller's
native snapshot. Its bigint result is private invalidation metadata; `null` means unbuilt, never zero or ready absence.
It provides no authorization, bootstrap, identity-epoch or whole-query coverage proof. Full changed-row UPDATE hooks
are integrated for entries, copies, sessions, label assignments and label parents. Each actual row change, including
a separate sequence stamp, pays automatic trigger work; genuine no-change updates do not. Never disable coverage or
add a manual duplicate head increment. Multiple row changes can advance the head repeatedly while the state-write
allocator increments once per successful state write. Complete owner indexes/plans and canonical/source/Content
version integration remain required under [owner predicates](../../../../docs/library-owner-queries.md).

### Required filtering, actions and cross-owner dependencies

Evaluate complete identified catalogue or private owner observations. Admit filter, source and order together:
bounded direct plan, otherwise bounded prepared indexed results, otherwise `422` before enumeration. Pages are filled
or final, or preparing, never chains of successful empty pages. Use per-plan derived row/statement/buffer/byte
allowances including label parents, native authority and preparation; no universal candidate multiplier or 256-key
cap. Preserve shared grammar and pure matcher semantics, same-statement qualifiers, units and unknown under NOT.
Owner-only NOT state includes no entry; missing catalogue evidence never proves a property. Current disclosure covers
membership, exclusions, order and fields, including NOT; an index revision grants nothing. Healthy catalogue freshness
is <=60 seconds; >5 minutes behind returns readiness. Privacy reduction is immediate and owner reads see own writes.
Private facts never enter public indexes; unchecked public totals/facets are forbidden.

Follow a readable unlisted Collection through the same abstraction. ItemList export preserves permitted curated
occurrence notes/order/multiplicity and emits unique dynamic subjects without private facts. Mount through Semantic's
Collection source contract. Bulk preview/execution bind the same admitted filtered/selected population, reject stale
selection, prevent replay effects and retain inspectable partial failures. Existing stub factories satisfy none of these
runtime obligations; no new bulk/export ABI is defined here.

Use the [native persona contract](../../../../docs/library-continue.md#native-authorization-boundary): no valid
suspended bearer exists. Suspension advances the authentication floor/fences before Auth revokes sessions. The actual
pre-suspension token receives `401`, JSON `invalid_credentials`, and
`WWW-Authenticate: Bearer error="invalid_token"`. Correct-password sign-in receives `403 ACCOUNT_SUSPENDED` with no
session. Kernel's defensive `403` is not a fixture scenario; never invent SQL/token personas. Preserve missing,
invalid and revoked `401`, scope `403` with `insufficient_scope` challenge, and unknown/private concealment.
Invalid credentials never downgrade to anonymous on public/unlisted reads.

Capability acceptance uses the same scenarios across curated, Everything, state, public/unlisted/private and
mounted Zone sources, varying definitions and fixtures. Include membership, bulk, ItemList export, unlisted follow,
mount, lifecycle and actual cost, not membership alone. Real filters are harem-tagged light novels, books strictly
over 1,000,000 words (equality/absent counts excluded), both together, sparse matches and withheld harem under positive
and NOT predicates. The native runtime and cross-surface evidence remain incomplete; this adoption runs no native tests.

Unresolved producer dependencies are specific:

- **Semantic/Definitions:** immutable accepted pins and state-set meaning, current original/terminal disclosure,
  canonical mapping and source-scoped concurrent identity currentness, complete catalogue projections, and Zone composition
  through Collection source. The old digest/home-sweep ABI is superseded, not a prerequisite to reproduce.
- **Search and performance:** shared admission/preparation/freshness, per-plan measured allowances and public-safe
  disclosure dependencies; Commerce supplies owner-local indexed plans. Catalogue owns harem/light-novel concepts,
  word-count properties, mappings and fixture configuration, including manual platform filtering.
- **Content:** current owner-scoped SUBJECT like/love reaction index/read adapter, not a Library reaction mirror.
- **Accounts and shared store owners:** the terminal coordinator, account read/write fence, actual participant
  acknowledgements, minimal completion outside DBOS history, and exact receipt/outbox/work payload minimization.
  Library and financial Commerce are separate participants; payment retention stays with financial Commerce.
- **Web:** shared members rendering, preparation/restart UI, Collection navigation and bounded Continue consumption.

## Explicit legacy profile migration runtime

The callable owner binding is [Native runtime binding](../../../../docs/library-profile-consumers.md#native-runtime-binding).
`profile-migration-runtime.ts` exports `createLibraryProfileMigrationRuntime`, the closed
`LibraryProfileMigrationRuntime` / `LibraryProfileMigrationProgress` / `LibraryProfileMigrationPhase` types,
`LIBRARY_PROFILE_MIGRATION_WORKFLOW`, and `registerLibraryProfileMigrationWork`. A trusted host calls
`start({ accountId, releaseDigest })`, `resume({ accountId })`, or `readProgress({ accountId })` on the factory
result. There is no HTTP start or ordinary-read mutation. The default single Library WorkModule registers
`library.profileMigration`; it runs only after an explicit start, using existing maintenance intents and retries.

The actual published release lookup precedes owner checkout. A step shares one 100-raw-row allowance across
entry/session/copy phases, uses exact revision/NULL-pin CAS, and commits pins, the source-head frontier and
successor work atomically. Entry keys materialize before NULL filtering. Sessions use their pending index;
live copies use the new retained-excluding pending index. The final source-head lock serializes monotonic
ready with live writers. Four indexed pending probes distinguish a first current writer from historical
population without needing a migration job or counting facts. NULL-pin DTO reads use the temporary fixed
contract only before ready; this supplies no unsupported current writes. Retained NULL-pin entry/copy evidence
keeps a non-migrating owner on compatibility reads. After explicit start, exact native Undo uses the captured
legacy digest for an originally NULL-pin fact, preventing a restored NULL from entering behind cutover. Existing
accepted non-NULL restoration pins remain unchanged.

The new source-head control fields are removed by its existing last-phase terminal cleanup. No receipt-history
scan, new participant, public payload or erasure acknowledgement is added. Native integration/growth evidence
is pending controller gates. The legacy HTTP-only driver's historical-fact setup requires an acceptance-owner
amendment to use the existing historical native fixture boundary; current endpoints acquire no legacy defaults.

## Partitions

Everything personal lives in the owner's partition. That includes Collections and their members, entries, progress sessions, units and history, copies, follows and published logs. A partition is `route >>> 4`. It is not a physically partitioned SQL table.

The Subject projection of public Collection membership is copied to each subject's partition, carrying only `public_collection_count` and pair rows. A pair is one `subject_collection` row: collection id, collection route and multiplicity. Private and unlisted membership never write those rows. Nothing in a follow, entry, session or copy is written on the subject's partition.

Sitemap discovery is internal. It follows the [partitioned sitemap research](../../../../docs/research/partitioned-sitemap-feeds.md): a partition-major walk over immutable `(route, collection_id)` keys, resumed after the last candidate examined. `readSitemapCandidates` in `sitemap-discovery.ts` reads at most a caller-chosen budget of active, public Collection identities from one partition, in route then id order, with the exact stored `updated_at`, through `sitemap-page.sql` and the partial index `collection_sitemap_public_page`, which carries `updated_at` as an included column so a page needs no heap fetch and no other index is a cheaper way to read it. It adds no catalogue copy, trigger or write-path change. The result is a discovery hint, never anonymous disclosure authority: the caller still decides what an anonymous reader may see.

## Privacy

Private state never reaches public full text, counts or "who also read". Only public Collections and published logs are public. An unlisted Collection can be read by someone who knows its id, and it is not listed. A private Collection is disclosed only to a live grant-capable curator. Everyone else receives the same not-found result as an unknown id.

Events about private state use the account or Collection id as `subject`, never a subject id. Collection updated, deleted, member-changed and listing-changed events use the Collection id. Entry, follow, progress-session, copy and published-log events use the account id. A member change carries the occurrence ID and its typed resource target. Only Subject targets drive the public catalogue listing. An entry or follow payload may carry an id in `data`. The public listing event `com.rezics.library.subject.listed.v1` uses the subject id because that projection is public. Follows are never counted in public. A published log shows the subject id, the session state, the start and completion times, and the owner's note. It does not show amount, cursor or the completed-unit set.

### Deletion and restoration (first public contract)

[Shared deletion policy](../../../../docs/deletion.md) is authoritative. This section specifies its first-public
Library application; terminal account erasure starts at T, independently of ordinary-record undo. The Cost section
below describes today's implementation, including physical deletes. The
retained-entry command and HTTP Undo preserve exact original meaning with current authorization. Collection deletion
and exact restore DAOs are installed. The default due worker and existing terminal participant remove bounded
never-public local graphs; public Source/disposition binding, terminal full-graph closure and complete native
delete/restore/purge proof remain incomplete. Legal-hold support is deferred for first-public Library deletion:
this slice specifies no hold authority, route, destructive guard or release path and does not depend on one.
The adopted saved dynamic Collection editor uses the same terminal minimization policy; its unavailable
execution boundary is described above.

Delete commits a tombstone at kernel command time `deletedAt`; `restoreUntil = deletedAt + 30 * 24 hours` in UTC.
An authorized undo is allowed only while kernel time is strictly less than `restoreUntil`: day 29 succeeds, the
exact day-30 boundary fails even if purge has not run. Client clocks, workflow start times, receipt times and a
legal hold never extend that interval. The ordinary delete route never physically purges payload. No early-purge
route or parameter is currently exposed. If one is added, it must require a separate explicit platform purge
permission on the exact target; ordinary owner/delete authority is insufficient. That permission/action binding is
missing, so existing delete routes must not be reinterpreted as early purge.

Takedown is a disclosure hold, not a delete: withhold the least covered field or the record when a smaller
withholding does not satisfy the notice, retain other fields as allowed, and do not schedule purge solely because of
the notice. A legal-order purge is a distinct platform-authorized operation. The shared policy also says legal holds
suspend automatic purge without restoring disclosure or extending an ordinary record's undo deadline; first-public
Library does not implement that hold workflow.

For the rows below, entry, copy, label, assignment and published-log writes require the current owning account and
their operation scope (`library_entry:delete`, `copy:delete`, `library_entry:update`, or `published_log:delete` as
applicable). Collection and member writes require the curator's current Collection resource permission
(`collection:delete` or `collection:update`). Each command binds the actor, action, stable target identity, canonical
input and applicable target revision or generation; member restoration also checks the saved occurrence identity
and current Collection order/capacity. Current account, scope and resource authority are checked before receipt
lookup. An authorized same-key replay has one effect; current authority missing on replay conceals retained payload.
A stale revision or changed identity conflicts without overwriting a newer fact.

| Record / existing supported mutation                                             | Required concealment, reference and undo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Actual gap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Policy-window purge (specified, not implemented)                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exclusive `entry` / `DELETE /v1/libraryEntries/:subjectId?revision=…`            | The owner account hides the state fact immediately from all ordinary views. A permitted reference is only stable identity and deleted state. Undo restores the same owner/subject incarnation, exact state and accepted profile pin with a newer CAS revision. Copies, sessions, labels, follows and curated occurrences survive independently.                                                                                                                                                                                                                                        | Native clear retains the complete snapshot under its actual command transaction. HTTP Undo restores it only into an empty slot before the original deadline; current owner admission precedes receipt replay. Automatic due delivery remains separate.                                                                                                                                                                                                                                                                                                                                              | The skeleton identifies one person's reading state, so erase the entire private fact/incarnation and profile pin.                                                                                                                                                                                                                                    |
| Holding `copy` / `DELETE /v1/copies/:copyId`                                     | The owner account hides the holding and private location/source/note/dates immediately. A permitted reference is only its stable identity and deleted state. Undo preserves copy ID, values and pins with a newer revision; it does not mint another copy.                                                                                                                                                                                                                                                                                                                             | `entry-store-copy-delete.sql` physically deletes. The route pre-reads the row and has no retained tombstone, client CAS delete contract or authorized absent-row replay path.                                                                                                                                                                                                                                                                                                                                                                                                                       | The owner/subject holding is personal; erase the whole row and its private fields/pins, leaving no account-to-subject skeleton.                                                                                                                                                                                                                      |
| Curated `collection_member` / member DELETE                                      | The authorized curator hides that occurrence, note and count/multiplicity contribution immediately, preserving duplicate siblings. A permitted public reference is only occurrence identity and deleted state; private occurrence existence stays concealed. Undo uses the same member ID, target, note and original placement only if current Collection order/capacity permits it.                                                                                                                                                                                                  | `collection-store-collection-member-delete.sql` physically deletes and decrements parent count. There is no retained occurrence revision/expiry or undo.                                                                                                                                                                                                                                                                                                                                                                                                                                            | Minimize a public occurrence to its safe occurrence/parent/subject tombstone; erase a private occurrence whose skeleton is personal. The visible member count/multiplicity changes at hide, never again at purge.                                                                                                                                    |
| `collection` / Collection DELETE with revision                                   | The curator or currently authorized Collection editor hides metadata, members and every derived disclosure immediately. A permitted public reference is only Collection identity, kind and deleted state; a private Collection remains indistinguishable from an unknown ID. Undo preserves Collection ID, visibility, ordered occurrences, notes and pins, advances Collection revision/order basis, and never revives an independently deleted child.                                                                                                                                | The native DELETE now returns its committed deletion transaction ID and revision; `deletion_id` binds the immutable episode, and the authorized exact restore route consumes the existing native DAO. The original 720-hour deadline remains fixed. The default worker now removes never-public local graphs in bounded child-first pages. Public and previously-public graphs remain retained: no delivered native destination-disposition API proves that their source can be erased after withdrawal. Public pair/count withdrawal remains source-stamped through the existing listing workflow. | An ordinarily deleted public Collection is no longer an active public contribution. Erase title, description and personal attribution; retain only a safe structural tombstone and permitted relations/counts, including safe occurrence skeletons. Erase a private/unlisted Collection graph wholly, including previously-public personal remnants. |
| Label definition / label delete in the label contract                            | The owner hides the name and every assignment-derived fact immediately by current parent liveness/revision. A permitted reference exposes only allowed tombstone identity. Undo restores the same label ID/name and only still-valid assignments within the window, with a newer CAS revision.                                                                                                                                                                                                                                                                                         | `label-store.ts` provides native metadata CAS/delete/undo with original 720-hour deadlines and live-name uniqueness. Private point and catalogue reads now hold current account and active home admission through selection. Recreation uses a new ID and can conflict with historic undo.                                                                                                                                                                                                                                                                                                          | Erase the whole private definition and its personal assignments through bounded exact-episode pages; keep no permanent named tombstone or live-cap charge.                                                                                                                                                                                           |
| Label assignment / unassign in the label contract                                | The owner hides only this assignment immediately. A permitted reference exposes only allowed identity and deleted state. Undo restores the same assignment identity only if its definition is live and current name/capacity constraints permit; it never revives an unrelated definition.                                                                                                                                                                                                                                                                                             | Same-row IDs/slots and `label-assignment-store.ts` provide reservation admission and deleted-parent reclaim. Mounted bounded pages re-admit after enrichment against the current account and the selected home epoch. Restore must reacquire live capacity; reclaimed children never auto-revive.                                                                                                                                                                                                                                                                                                   | Erase the whole private assignment and its fact-index link; its owner/label/subject skeleton is personal.                                                                                                                                                                                                                                            |
| `published_log` / `DELETE /v1/publishedLogs/:logId`                              | The owner retracts the public snapshot immediately using the current revision. A public reference exposes only `{id, deleted:true}`. Undo is bound to the exact deletion id and revision, preserves the original published values/times and note, and never recopies current session state. The original 720-hour deadline is fixed across retries and restores.                                                                                                                                                                                                                       | A retained in-place episode stores the deletion id, revision and deadline while keeping the original snapshot private for exact Undo. The registered Library worker discovers due episodes through the partition-leading due index and minimizes payload in place. Account terminal purge removes all remaining log rows in bounded pages.                                                                                                                                                                                                                                                          | At ordinary expiry, remove the owner, session, note, state and personal times; keep only the public log id and deleted marker. Account terminal erasure removes the row and cannot be reversed. Retraction advances fact visibility once; purge does not repeat the visibility decrement.                                                            |
| Session, units, change history, progress head / start, record, complete, abandon | The account owner reads these through existing progress commands/pages while the account is active. Completion and abandonment are factual transitions, not deletion. Entry deletion leaves them available to the owner and a session may continue to support a subject in Everything. Unit removal is an existing progress record with history. Addressed correction and final private retirement follow [occurrence correction](../../../../docs/library-occurrence-correction.md); retired sessions are excluded by indexed live readers. There is no independent history-row Undo. | Retirement preserves private audit rows until account erasure; it does not use abandonment as deletion. Account deletion is terminal at T and must conceal the private graph; there is no account restore to reopen it. The registered account-private eraser exhausts bounded unit/history pages before each session, including retired occurrences; history remains unbounded in total.                                                                                                                                                                                                           | Under account erasure, erase private units/history before sessions and heads. A removed progress unit follows existing correction history until account erasure; do not invent a separate history-row delete API.                                                                                                                                    |
| Follow / follow, unfollow                                                        | The owner controls only their outgoing follow. Unfollow is a subscription state change, not deletion or a reason to remove another person's inbound preference. It has no deleted tombstone or undo operation. Account deletion is terminal and immediately ends the owner's access to outgoing state.                                                                                                                                                                                                                                                                                 | `follow-store-apply.sql` retains unfollowed rows; the account-private purge consumer for every state/reason is absent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Erase every outgoing private follow state/reason and account-to-target relation; do not remove another account's inbound follow preference.                                                                                                                                                                                                          |

#### Entry deletion identity and restoration

**Adopted requirements.** Keep `library.entry` as the live owner/subject slot with its existing primary key
`(route, account_id, subject_id)`. Each successful clear moves the complete typed persisted row into a separate
private `library.entry_deleted` row. Its primary key is `(route, account_id, deletion_id)`, and `deletion_id` is
the successful native delete command's `transactionId`. This is an opaque exact locator, not authority or a routed
subject/account ID: derive `route` and `account_id` from the authorized owner, never from the locator. Do not add a
live-slot foreign key or cascade, a subject uniqueness constraint, a generic trash/version-history engine, or an
archive union in ordinary reads. Every deletion occurrence remains independent; a refill creates a new live
incarnation and never changes retained rows.

The archive keeps the full pre-delete row: `route`, `account_id`, `subject_id`, `requested_subject_id`, `state`, the
source `revision`, `created_at`, `updated_at`, original `transaction_id`, `activity_at`, `finished_at`, `type_id`,
all `type_source_*` stamps, non-null `incarnation_id`, and the accepted `library_profile_pin` with its existing
`library.library_profile_pin_valid` validation and the existing pin nullability rules. The required snapshot also
retains the original `owner_write_seq`; the live state's sequence is archived unchanged, separately from clear's newly allocated register sequence.
The retained schema also has `deletion_id`,
`deleted_revision`, `deleted_at`, `restore_until`, and generated
`partition_no = route >> 4`. The due index is exactly
`(partition_no, restore_until, route, account_id, deletion_id)`. The source revision remains `r`, the deletion
revision is `r + 1`, and a successful restore inserts the saved values at `r + 2` with a fresh higher
`owner_write_seq`; reject deletion without mutation when `r > 2,147,483,644`. Restore inserts only into an empty
live slot and consumes only the selected deletion after
the insert succeeds. Occupancy or stale/expired state conflicts and leaves that archive row available. User dates,
pin, stored subject/alias and source stamps survive unchanged; lifecycle time, the restore transaction and ordering
metadata are new command facts. Undo does not copy the archive's old sequence into live state. Clear advances the
owner counter without adding a live tombstone. Its private `entry_clear` register competes in current canonical
state reduction; archive/deleted rows do not. Clear alone contributes neither live family support nor presence.
The register contains only `(route, account_id, subject_id)`, positive `owner_write_seq` and `transaction_id`, with
no live-slot/archive foreign key. Keep the latest register per original until terminal account erasure, including
after Undo payload expiry, because an older aliased state may still require suppression. Splits retain that original
ownership; set and Undo win with fresh order. Notes, labels, sessions, copies and occurrences retain their own facts.

`entry-clear-state.ts` supplies the shared sequence reducer for owner truth, filters and native state Source groups.
An unsequenced live value stays unproved; a winning clear needs no profile pin. State Source membership closes its
bounded canonical group before reducing, rather than accepting the first matching alias. All contributing originals
retain existing disclosure and Source/account/scoped currentness checks. Clear rows participate in the entry raw
family and native custody capture, while fixed-width presence reads continue to exclude them. Raw prefix limits
remain 100. Private generation coverage is versioned so older live-only generations cannot prove clear coverage. Missing
historical profiles use the actual legacy-null pin handling until the profile owner completes
the retained-row cutover; never infer a historical accepting type from today's profile or shelf observation. A corrupt
or unavailable non-null pinned release fails closed rather than guessing.

DELETE keeps status `204` and an empty body. Its minimal native command outcome supplies
`Library-Entry-Deletion-Id` and `Library-Entry-Deletion-Revision`; the latter is `r + 1`. Do not add an expiry
header unless its owner explicitly requires and documents it. A new
`POST /v1/libraryEntries/:subjectId:restore` has operation ID `library_entry.restore`, accepts only the closed
body `{ deletionId, revision }`, uses its own
`Idempotency-Key`, and returns the normal entry response. `revision` binds the deletion revision in the header.
Register it with `customMethod` as required by the [HTTP contract](../../README.md#http-contract).
Restore uses the exact stored `subject_id` and current source-read eligibility; redirects affect eligibility only and
never rewrite `subject_id` or `requested_subject_id`. Reuse existing native scopes, gates and pin validation; add no
profile, permission or cache authority. Use the existing `library_entry:update` owner authority and `shareAccount`
barrier for restore; delete keeps `library_entry:delete`. The locator is not permission. Missing or foreign handles remain concealed; occupied,
stale or expired restores return `409`. A successful restore consumes exactly that archive row. An exact authorized
restore replay is acknowledgement of its committed result, never a second insert; a fresh key cannot restore a
consumed row. There is no unauthenticated receipt endpoint, latest-deletion search or trash list.

Current authorization and account fencing precede exact receipt lookup on delete, restore and replay. Remove the
ordinary live-row pre-read from DELETE admission so a same-key request can replay after refill or restore. An exact
authorized replay returns its original deletion ID/revision metadata without touching the current slot. A receipt
created by the pre-retention physical-delete path may still acknowledge `204` with an empty body, but cannot claim
archive metadata that was never written. DELETE receipts store only the descriptor needed for replay, not the deleted
entry or pin.
The retained-point lookup for undo is exact and owner-authorized; it is not a new public state reader. A missing
current profile does not prevent clearing or undoing the identical previously accepted pinned value, while a fresh
profiled value still requires current profile validation after receipt handling.

Take `shareAccount` in the command authorization path before receipt lookup for entry create, update, delete and
restore, so both fresh writes and authorized replay serialize with terminal account deletion. Due work selects at
most 100 raw archive keys before later eligibility filters and advances after the last examined key. The destructive
transaction rechecks the exact `(route, account_id, deletion_id)`, authoritative due time or terminal account time;
an absent or consumed deletion is a no-op. Purge removes only that retained snapshot, never a live row by subject,
and never applies a second live-counter decrement. Register it through existing shared durable work; do not add a
Library-local timer. Minimize actual Library receipt, event, outbox and workflow payloads at exact locators under
their shared owners' retention protocols. Open shared-store and external inventory gaps remain explicit; no broader
physical-erasure claim follows from empty Library tables.

Default-worker acceptance composes native Access and Library through the ordinary profile Kernel before registering
the full `libraryWorkModule`. It passes the same Pool, supplied domain clock and matching base64url
`KERNEL_ROUTE_KEY`; crash children preserve their executor and clock-file identity, remove their SIGTERM listener, and
settle the work runtime, client and Pool on startup failure or graceful shutdown.

Decision: profile worker fixtures use `workerTestEnv` with deterministic workflow-reference keys and the Kernel's
dedicated receipt ring, overriding ambient route/reference/receipt credentials while preserving `DATABASE_URL`;
fixture actors are authenticated after provisioning and home catch-up so their five-minute identity is current at
first native admission, and plain Bun children install `installNativeHistoryPreload()` before Kernel/work composition.

For replacement-safe fresh writes, expose opaque `incarnationId` in entry reads and write results. A revisioned PUT
body and DELETE query carry `incarnationId` alongside `revision`; the spelling is consistent across both requests.
A fresh revisioned mutation on a current non-null incarnation requires its exact guard, immediately for both
new fills and actually stamped rows. A missing or mismatched guard returns 409 without effects even when a
replacement has the same numeric revision. A create without `revision` remains valid and allocates a real non-null
incarnation through the existing `newId` allocator; updates preserve their incarnation. Parsers keep the field
optional solely to authorize and find an exact historical receipt. Omitting the field retains the original
canonical request-input digest. Current native authority and owner fencing precede receipt replay; a receipt miss
then locks the exact live primary key and checks revision and incarnation before any business write.

A current legacy NULL row remains pre-cutover and keeps its existing omitted-guard compatibility; a supplied
mismatch never bypasses it. A real row lock serializes fresh commands with stamping, updates and replacement.
No owner/global readiness marker, feature flag, receipt rewrite or historical-input exemption supplies cutover
evidence. The bounded default repair below examines at most 100 raw live primary keys per page before
null/pending filters, with CAS on observed revision, transaction identity and `incarnation_id IS NULL`, preserving
values, revision, pins and timestamps. GET never stamps. This API slice does not certify all historical NULL rows
or retained-profile readiness as migrated.

**Current implementation.** Native fills expose and persist incarnation identity. Revisioned PUT and retained
DELETE enforce the locked current-row guard after authorized receipt lookup. DELETE atomically retains the complete
row with its original sequence and returns exact receipt metadata; Undo restores its identity and values with a new
owner sequence. Pre-retention physical-delete receipts still return empty 204 without invented headers. Automatic
purge, terminal account full-graph cleanup and shared evidence minimization remain separate lifecycle work; this
fresh-write guard slice makes no completion claim for them. First-public Library legal holds remain deferred.

**Native incarnation repair.** `entry-incarnation-cutover.ts` exports the private
`cutoverEntryIncarnationsPage({pool,clock?},{partition,after,limit})`. A partition is 0–4095 and a raw page limit is
1–100. The optional internal `client` dependency reuses the worker's existing DBOS client. Discovery checks the
current native partition and materializes at most the requested number of live primary keys in
`(route,account_id,subject_id)` order, including non-null and subsequently ineligible rows. No NULL-only index,
global count or owner enumeration is required. A full page resumes after its last raw key; an underfull page ends
that partition's snapshot traversal. Progress contains only versioned routing/key coordinates, never entry payload,
revision, transaction provenance, MVCC version, pin or user chronology, and the complete page result is below 4 KiB.
The raw seek and exact source lock live in `entry-incarnation-cutover-page.sql` and
`entry-incarnation-cutover-lock.sql`, executed through their native Reylo adapters.

The source checkout is released before separately entering Core `runOperationalTransaction` in `work-step` mode
for each legacy candidate. Current partition and account fences precede an exact PK/revision/transaction/NULL lock.
The captured transient `xmin` additionally rejects any intervening row change without copying its values. Only
after that lock succeeds does `newId(route)` allocate the opaque identity, applied through the existing
`entry-legacy-incarnation-stamp.sql`. The update changes only `incarnation_id`; native source hooks remain enabled.
It allocates no user sequence, receipt, command transaction identity, event or profile stamp. Non-null identities
stay byte-equal. Account T, absent custody and unavailable partitions remain pending under their existing owners;
repair supplies neither account revival nor a cleanup acknowledgement. An exact-source CAS loser is pending too.

The single default `libraryWorkModule` registers `library.entryIncarnationCutover.every-10-minutes` on the existing
maintenance queue, with UTC cron and no automatic backfill. Each segment performs at most 100 bounded page steps;
an unfinished routing frontier continues with deterministic root/sequence workflow IDs in existing DBOS history.
Native commit before checkpoint is replay-safe. Every new scheduled sweep starts at partition zero rather than a
permanent highwater, so moved/fenced partitions, CAS losers and behind-frontier changes can be recovered. This is
technical identity repair, not owner-sequence, profile, canonical-index or full Library readiness. New native fills
already allocate non-null IDs and updates preserve them; fresh-request guard enforcement uses the locked current
row as described above. Owner GET reads expose the actual stored guard and never stamp it.

Existing first-scope concealment, Everything support from other live facts, the 18 legacy outcome pairs, and
public/private policy stay unchanged.

A deleted fact or curated member must immediately disappear from **all** ordinary point/pages, entries, state Collections,
Everything and Continue, Search, ItemList exports, sitemap discovery/output, public membership pairs/counts and any
existing feed. Personal facts have no independent public projection. Everything keeps a subject only while another
live state, label, session or holding fact supports it; entry removal is not full erasure. Collection deletion hides
all descendants through the parent even while cleanup is queued. Export/search/web adapters must recheck source
liveness rather than trust cached positives. Deferred feeds are not new launch surfaces. Saved Collection rules
require the shared Source's current live-fact authority before their execution boundary can become available.

Only the currently authorized owner or an explicitly authorized deletion-state reader can read retained payload
for undo; ordinary owner reads also conceal it. References return at most `{id, kind, state: 'deleted'}` where the
viewer may know that identity. They never include deleted title, note, state value, label name, pins or private
fields, nor reveal a private record's existence to strangers. Unknown and hidden identities share not-found.
The shared policy's legal-hold rule does not add a first-public Library hold mechanism. Retained public reads still
apply the viewer-native `subject:read`, Collection authority and platform gates to each emitted subject.

Every delete, restore and replay checks current account state/scopes, resource authority and applicable gate
**before receipt lookup**; a cached success cannot authorize a revoked, suspended, other-account or anonymous caller.
Every ordinary page rechecks current source liveness and viewer authority. Reuse `command-support.ts`/`runCommand`,
`shareAccount` and existing Collection Access checks, not a fake positive Access or the active-only `trustedAccount`
runner as an invented account restore path. Bind the receipt to owner, target stable identity/incarnation, action,
expected record revision or generation when one exists, and canonical input. Authorized
same-key replay has one effect; stale CAS fails without mutation. Missing current authority conceals payload even
on replay. Retained deletion metadata must be reachable without the ordinary live-row pre-read.

Every new owner write must also pass `shareAccount` in its command transaction, serialized against the terminal account
barrier. After T, the barrier rejects new owner writes. Account cleanup runs as durable system work bound to the
deleted account and T; it does not impersonate an active human or invoke an active-only trusted-account command.

Undo checks uniqueness and CAS atomically. An entry replacement at the same owner/subject key, occupied member
ordinal after reorder, recreated label name, Collection integer-capacity exhaustion, or live assignment cap (32) returns conflict
without overwriting newer facts, repositioning silently or allocating another identity. It may be retried with a
fresh key/revision after the conflict is explicitly resolved within the window. Tombstones do not count as live
capacity; restore must reacquire capacity. Profile absence blocks only NEW profiled values: clearing and deletion
remain allowed, and undo of the identical old pinned fact uses its stored accepted release, not today's profile.
It grants no authority to introduce new values under a missing profile.

Cursors remain live across pages, not cross-page snapshots. Recheck source deletion/generation on every page and
invalidate changed ordered bases using the shared cursor protocol; old cursors or delayed positive observations
cannot resurrect deleted values or overwrite a restored newer generation. After account deletion, late positive
consumer deliveries must also recheck terminal account state so they cannot recreate private facts. The current
listing worker reads source then releases its connection before target apply, with no monotonic compare in
`listing-apply.sql`. A receipt digest and DBOS workflow ID do not close that race. Reuse the shared listing freshness
contract's stamps/zero tombstones and reverse cleanup; an asynchronous zero alone cannot satisfy immediate public
count concealment.

### Retained independent copies

A copy is an independent owner-local identity, even when several holdings refer to the same edition.
`copy.deletion_id`, `deleted_at` and `restore_until` retain one exact deletion episode in that existing row;
`partition_no` is generated from its route. A fresh DELETE requires its numeric revision. Its exact native receipt
keeps the existing original Copy result; HTTP remains empty `204` and derives `Library-Copy-Deletion-Id` from that
receipt's transaction ID and `Library-Copy-Deletion-Revision` from its original revision plus one. An omitted guard
can only replay an already authorized old receipt. The closed `POST /v1/copies/:copyId:restore` body is
`{ deletionId, revision }`, using `copy:update` and `personal_library`, without a new role or scope. The shared
caller problem catalogue in `http/problem.ts` defines `copy_restore_stale`, `copy_restore_occupied` and
`copy_restore_expired`. Missing/foreign identities remain concealed. DTOs expose no retained state or accepted pin.

Delete advances the revision and live fact head once. The live read/list/raw-source SQL excludes retained rows;
current profile migration excludes them too. Undo restores the same original subject, accepted pin, kind/status,
user values and creation/update times, with a higher revision and a fresh transaction ID. Current original and
terminal disclosure still apply, but an absent/retired current profile cannot reject the original accepted pinned
value. Exact authorized receipt replay precedes deferred source/profile failures and produces no new fact/receipt/event.
Native current admission and the owning account fence precede receipt lookup. Terminal account deletion cannot be undone.

`copy_retention_episode` enforces the original strict 720-hour deadline; equality is expired, and retries never renew
it. Live partial indexes lead with `(route, account_id)`; `copy_retention_due` leads with
`(partition_no, restore_until, route, copy_id)`. The existing all-state owner/created index remains authoritative for
`purgeAccountFactsPage(kind: 'copy')`, which erases both live and deleted holdings under the existing terminal barrier.
There are no copy children, a second ownership graph, retained payload table, or permanent private tombstone.

The single Library WorkModule installs `library.copyRetention` and its exact-episode durable consumer on the existing
maintenance queue. Its real ten-minute DBOS schedule starts a partition-major sweep. Discovery uses an indexed native
keyset, at most eight raw keys and 4096 serialized bytes. Each physical owning-partition transaction holds the current
native owner fence and rechecks exact copy/owner/episode/revision/original deadline against native time. Early, stale,
consumed and restored episodes do nothing. A segment performs at most eight discovery pages, then persists a deterministic
continuation with its original cutoff and raw-key cursor. SDK checkpoints/recovery provide committed progress; a crash
after physical commit safely replays to a no-op. Retained physical purge does not raise the live fact head again.

Disposition of all added state: the three episode columns, generated partition and four partial indexes disappear with
the owning copy row on ordinary due purge or earlier terminal cleanup. The existing `account-fact-purge.ts` / `account-fact-purge-copy.sql` source purger remains the
owning callsite; this adds no participant or acknowledgement. `fact_source_head` must still be erased last in complete
terminal orchestration. Shared copies include `core.receipt` results for create/update/delete/restore (original Copy
values, never pins), ID-only copy updated/deleted outbox envelopes and write basis, plus DBOS inputs/checkpoints for
partition, cutoff, exact due locators and boolean purge results. Locators for shared receipt/event/work copies and their
minimizer custody remain explicitly pending under the existing shared-history owner; no fake ACK/NoData or blanket
account-erasure claim follows from local purge. Current dev has no `erasure-participant.ts`, `erasure-copy.sql`,
`erasure-collection-member.sql` or installed terminal acknowledgement callback. The native source purger's current
terminal-owner transaction is the available local disposition; no alternate participant or guessed binding is added.
The complete copy row, including subject/owner references, all three profile pins, private values and episode metadata, is personal
in every state and is removed whole. Existing safe public Collection references contain no copy values.

Native acceptance covers independent identity, authorization, strict JSON/CAS, original pins/times, hidden-source replay,
strict expiry while parked, stale work after restore/redelete, rollback, commit-before-checkpoint recovery, the default
scheduler/queue and the terminal owner barrier. The growth fixture uses the shared capture and occurrence APIs at
64/512/4096 native unrelated live/deleted holdings and histories, including actual default worker/SDK work and bytes.

### Bounded automatic purge and shared authority gaps

For an ordinary record tombstone, personal/private payload is automatically due at `restoreUntil`, without a platform
action or a new user request. Terminal account deletion is the explicit first-scope exception: account-private Library
payload is due at T, with no 30-day wait or account restore lifecycle. Use existing shared command/effects, DBOS and
queue surfaces with owner-specific indexed page adapters. This does not request or depend on a generic deletion
engine, custody registry, lifecycle state machine or replacement of shared owner history. `work/retention.ts`
collects terminal DBOS history by age and does not erase Library records; `work.ts` registers listing effects and the pending terminal participant described below.

A native runnable intent must survive commit-before-enqueue. Source selection takes **1 <= P <= 100 indexed source
rows before later eligibility filters**, including retained/ineligible rows and lookahead candidates, or uses a
proven partial due/pending index ordered by `(dueAt, route, targetId, generation)`. Advance after the last examined
source key, including ineligible rows; retained, future-due or otherwise ineligible predecessors cannot starve later
due work. Retain separate parent and child cursors. Each writing page has
bounded bytes, at most 100 source rows/effects and a finite command deadline; effects, generation/phase/sequence,
checkpoint, receipt and continuation intent commit atomically. Workflow segments contain at most 100 pages. Crash
before commit retries; commit-before-enqueue/ack redelivery uses native receipts. No OFFSET, broad
account/principal/JSON/history scan, whole-account arrays/counts, default cascade or unbounded distinct-subject walk.
Existing maintenance session and history keyset readers are reusable surfaces, not a purge implementation. Prove
bounded actual rows, bytes, blocks and statements at the specified geometric populations; counting only changed rows
does not establish a bound.

Every destructive page rechecks the authoritative record tombstone or terminal account state/T and due time in its
writing transaction, including after a pause/retry. Ordinary record work also checks `restoreUntil` or an explicit
early-purge grant. Account-private cleanup is eligible immediately at T and needs no platform grant or synchronous
consumer wait. First-public Library legal-hold support and release handling are deferred under the shared policy;
they are not prerequisites for this slice. Exhaust session units/history before their session and head, member rows
and acknowledged remote listing cleanup before Collection parents, and producer/reservation/dictionary references
before their parents.
Shared-policy skeletons retain only permitted identifier/type/relations/counts and tombstone; a private fact whose
skeleton identifies reading/ownership must be removed entirely. Completion requires indexed exhaustion and native
receipts, not an empty ordinary read, outbox checkpoint or DBOS success.

Missing production adapters and code paths (policy timing is settled by the shared contract):

- **Accounts and Library work:** terminal account deletion at T is the first-scope behavior. Accounts publishes
  `account-tombstoned.v1`; Library registers bounded partial fact cleanup with explicit pending graph evidence. Bind each page to the terminal account row and T under the
  authoritative account lock, and enqueue bounded cleanup durably without making account deletion wait. Do not add
  account restore, an account restore window, an account-generation counter or an account-restoration event.
  Ordinary owner writes must take the `shareAccount` barrier; purge work must not impersonate an active human or
  invent a `trustedAccount` bypass.
- **Kernel lifecycle/work and command owners:** use existing `shareAccount`, `runCommand`, `registerEffects`, event
  checkpoints, DBOS and queue registration. Library and other owners supply indexed page adapters and exact-locator
  minimization for their receipt/outbox/workflow payloads under existing shared retention protocols. No generic
  deletion-contract/checkpoint/page/registry engine or legal-hold authority is an implementation dependency.
- **Search/web/listing and subject-fact owners:** live generation/disclosure witnesses, active-only counters and
  bounded reverse pair cleanup/stamps covering every apply path. Existing listing freshness and shelf/bulk
  protocols are reused; missing shared subject-fact APIs remain explicit dependencies.

### Account deletion

Account deletion is terminal at T. The account-delete result for this contract contains only `deletedAt`; there is no
account restore, account restore window, account-generation counter or account-restoration event/port. Ordinary
private/unlisted reads, exports, counts and producers must be fenced immediately at T, including workers before
any effect. Accounts owns one erasure coordinator with a fixed versioned participant list: Access, Auth, Library,
financial Commerce, content/media, community/ratings/notices, Semantic/Zones, Search, Imports, and shared history and
delivery. Library acknowledges actual complete cleanup or no applicable data, never dispatch. Minimal completion
persists in PostgreSQL outside DBOS history to prevent late resurrection. Financial Commerce acknowledges its own
retention/minimization separately. Accounts emits `account-tombstoned.v1`; Library's registered terminal consumer
purges only entries/copies/follows and never acknowledges incomplete graph evidence. Private/unlisted Collection
headers and member pages check the current curator tombstone. Complete producer fencing and publication/listing
cutover remain incomplete. Cleanup is asynchronous: no consumer wait, platform grant or 30-day delay precedes the T fence or private
cleanup. The general policy's hold rule does not imply a first-public Library hold path, which is
deferred and not a prerequisite for account cleanup here.

Account-retention and child-before-parent outcomes drain actual durable cleanup at unchanged T. They inspect native
rows and persisted work state; advancing 30 days is not part of account-erasure eligibility. Crash tests arm the
failure before account deletion, then restart against the same durable stores. Ordinary per-record tombstones retain
their independent 30-day undo deadlines and can never reopen a deleted account.

The retained Collection set is **only active PUBLIC Collections at T**. These Collections remain visible with
stable Collection/member identities and de-identified account attribution; no ownership transfer or new account
identity is created. Private, unlisted and already-deleted
Collections are withheld and their personal/private payload is erased by bounded durable cleanup from T, including
previously-public Collections whose visibility is private or unlisted at T. Already-deleted Collection graphs are
erased and produce no public output. Freeze a public dynamic
Collection's LAST COMPLETELY PUBLISHED GENERATION A; discard pending B and never evaluate a fresh query at T over
undisclosed private facts. Erase private query/source data. Curated output freezes its last published
occurrences/notes; keep stable identities and de-identified attribution, with no ownership transfer or new
publication. No unlisted Collection is retained. Published-log payloads and private source sessions are erased by
bounded cleanup from T; do not revive an unpublished or retracted snapshot. Account deletion cannot be restored;
independent record tombstones keep their original deadlines but cannot reopen a deleted account.

The existing privacy contact remains the assisted removal/data-copy channel; add no legal timetable or self-serve
export. Native completion and overall evidence custody are separate claims. The inventory below lists required
cleanup, not an implemented guarantee. Logs, caches, exports, replicas and backups lack a complete Library-specific
custody inventory and enforced erasure deadline; do not make a blanket physical-erasure claim while those boundaries
remain open.

### Ordinary label expiry

`purgeLabelRetentionPage({pool}, {partition, limit, after})` is private maintenance, called by the single
Library WorkModule's registered `library.labelRetentionSweep` UTC schedule every ten minutes. It needs no user
grant. Service clock injection follows Core's native time adapter; neither a cursor cutoff nor request time can
make a row eligible for deletion. Each actual write uses the owning Core partition fence and current account
share fence before examining the exact deletion episode. Account T wins; ordinary cleanup cannot restore or
reconstitute an account, and leaves terminal cleanup to its existing owner.

Discovery walks the sixteen routes of one physical partition, seeking the existing partial
`personal_label_purge_due` and `label_assignment_purge_due` indexes by exact route, original deadline and tuple.
There are at most thirty-two empty index seeks per page. Raw discovery plus selected child keys is bounded by
`limit` (1..100); parent/fence/CAS/absence metadata points are additional fixed indexed work. A returned cursor
uses at most 2048 bytes and the entire result at most 4096. An empty partition returns an exhausted null cursor.
Internal base64url cursors contain only version, partition/route, source kind, native cutoff, exact technical
identity/revision/deletion timestamps and child highwater. They never carry a name or public list authority.

A captured parent is rechecked and locked exclusively before its owner/label child keyset is read. Child identity,
revision, slot and deletion timestamps are exact CAS predicates. A live child of the deleted parent, or an
independently expired child, is removed; a later independently deleted episode retains its original window. The
parent remains only until indexed child absence permits its exact physical delete. A later sweep retries skipped
children; restore/redelete and admission/reclamation defeat old captured episodes. No slot is released in another
row and no retained metadata is recreated. Purging already-hidden rows does not advance `fact_source_head` again;
the delete hooks still invalidate physically deleted live facts under a live parent.

No new persistent field, row or index is introduced. A sweep segment runs at most 100 page steps and checkpoints
its small cursor in existing DBOS history; a deterministic maintenance-queue continuation carries an unfinished
frontier. Commit before checkpoint is safe to retry: all SQL predicates recheck source truth, and only a real
physical deletion emits the minimal private `label.retention-purged` event. There is no user command receipt or
new permission on this internal path. Existing catalogue/assignment command receipts remain with their producers.
Shared copies added here are owner/label IDs in the Core outbox event and exact technical cursor keys in DBOS
workflow input, output and step history. The event declares the actual shared-history personal subject contract.
Their owners must minimize these private identities through shared custody; workflow age alone is not erasure and
missing durable-work custody stays pending. No new account-erasure participant or NoData acknowledgement is added.

Incarnation cutover adds personal owner custody in the same shared DBOS stores: page step inputs and outputs carry
the private raw-key boundary (route/account/subject), continuation step input and child workflow input copy that
boundary, and segment/workflow output checkpoints may retain it. Root/sequence IDs and aggregate counters are
technical progress; they do not remove the personal status of a copied owner key. Discovery's revision,
transaction ID and `xmin` stay in memory and are never checkpointed. The cutover creates no receipt/outbox payload
and no parallel custody registry or erasure participant. Accounts' shared-history minimizer owns all actual DBOS
status/input/output/operation/message/checkpoint copies and their exact locators. Until producer coverage supplies
that custody, minimization stays pending; neither a successful sweep nor workflow age proves None or permits ACK.

Native tests cover original expiry, child pages, source/commit crash cuts, stale parent and assignment episodes,
slot reuse, account T and fixed-page growth including raw SQL, control, SDK, bytes and occurrences. These outcomes
prove ordinary local expiry; the terminal inventory below still owns all live/deleted rows and incomplete shared
custody. Generated-client and full page acceptance remain with the catalogue/assignment command slice.

#### Retention inventory

Saved Collections use the existing in-place `collection` deletion episode, CAS and exact 720-hour window;
Undo leaves `rule_filter`, `rule_sort`, `rule_release_digest` and `rule_revision` unchanged. Terminal cleanup in
`collection-retention.ts` and `saved-collection-retention.ts` clears those private columns, drains
`canonical_source_reference/head/generation/scope` and `canonical_source_fact/state`, and erases
`collection_publication_staging_evidence/seal/staging` before unselected
`collection_source_output_member/head/publication/output` generations, at most 100 child rows per page.
Publication operation/source/episode references use the participant's existing publication phase; members
preparation results/headers/owner associations use its existing appended owned-graph phases.

Only actual committed active-PUBLIC output A enters `collection_retained_output` at `(route, collection_id)`:
its generation, source generation, cardinality, member fence and original native publication proof contain no account,
rule or private fact. It preserves A's original ID and subjects; pending B never supplies membership. Frozen
headers/members/head reject writes. After native custody settles, A's output account attribution and original
private publication reference are removed, then its Collection curator is cleared. Private/unlisted/deleted and
unpublished saved views have no retained set and drain through the existing physical parent disposer. Native
capture retirement includes saved working sources under terminal fences. `identity_scope_plan/effect/seal` retain their generation/capture authority until the real control handoff.
Real capture/identity/receiving holds remain pending and keep their authority intact; local exhaustion never acknowledges shared Core/DBOS history,
receipts, work payloads or foreign Source disposition. Terminal reads hide nonpublic views and public authorship
immediately. Decision: live native custody keeps physical deidentification pending while rules and unrelated
private references drain, using only a proven selected output for the account-free retained locator.

The owner directory adds private structural records, erased after native family hooks stop and before
`fact_source_head`: `owner_index_label_repair` at `(route, account_id, label_id)` (raw100 indexed children),
`owner_index_state` at `(route, account_id, pin, collection_id)`,
`owner_member_support` at `(route, account_id, subject_id, family, pin)`, `owner_member_index` at
`(route, account_id, subject_id)`, `owner_index_pin` at `(route, account_id, pin)`,
the existing `builtin_collection_reference` at `(route, collection_id)` (owner-prefix cleanup), and
`owner_index_control` at `(route, account_id)`. The existing A5 owned graph deletes the existing references first, then these new directory records in child-before-parent order,
at most 100 exact keys per page. State labels are immutable released presentation metadata; supports retain
structural original/pin scopes without session/copy/assignment IDs, revisions, notes, timestamps or fact bodies.

`library.ownerIndex` and `library.ownerIndexSweepSegment` use the existing maintenance queue. Operational
successor intents contain only fenced account IDs and native phase/key frontiers; sweep locators contain
partition and account keysets. Each step seeks the next owner in the fact-head primary key and applies its
current home fences. The first empty seek ends the sweep. Their DBOS input/output/history is Accounts shared-history custody, not an
additional Library intent table. Current account and partition fences precede every application. No discovery
or detail GET creates progress. Source coverage does not acknowledge identity publication, whole-query
privacy, complete Library erasure, or shared-history erasure. The fixed ALL-Library epoch participant still
must incorporate these exact structural namespaces and concurrent first applies before canonical readiness.

The account-owned native rows below live on the owner's route unless stated otherwise. Account deletion has no
account-wide Library cascade. The registered default participant purges bounded local fact and owned-graph pages
from these applied tables, but it remains pending when an exact producer locator, remote disposition or custody
proof is missing. The current schema and shelf/bulk contracts also describe planned logical stores; a planned name
without an applied table or exact locator is not treated as an existing store.

The applied private `owner_write_counter` (`seq`), live/archive `owner_write_seq` and `entry_clear` registers are
also terminal inventory. The existing `entry_deleted` owned-graph phase drains archives and registers together in
indexed pages of at most 100 rows, preserving durable numeric phase identities. The worker deletes the counter
after dependent private facts; deleting entries and archives removes their embedded sequences. T fences their state writers immediately. This counter is neither an account
lifecycle generation nor a public activity total. Existing `fact_source_head` removal remains last after delete hooks.

This A5 inventory also includes every planned OWNER candidate/support directory and inverse, pin-set/sibling
support, private change positions and retained old/new/parent-range repairs, dependency registrations, bootstrap
frontiers/CAS controls, ordered prepared results, operational derived records/intents and identity first-apply/
OLD-removal/NEW-addition/fence/ACK custody. Native specifications must name each actual table/key and exact native
transactionId+component/job/epoch/version/scope and workflow/input/output locators, including all prior pages and
concurrent registrations. No invented table name or follow-only completion counts as whole-role coverage.
Fence every producer/apply at T; erase child work before parents and heads/counters after hooks cannot recreate them.
Core/DBOS intent artifacts belong to actual shared-history custody, not a Library JSON scan or extra intent store.
Missing native producer, redrive, reclamation or store-owner ACK proof stays pending; empty Library rows do not
establish shared payload erasure. Public complete A retains fixed membership/current disclosure; pending B cannot
complete from private facts. The [owner plan](../../../../docs/library-owner-queries.md#shared-operational-identity-and-disclosure-producers)
owns the design, while this inventory must gain exact native locators with each implementation cut.

| Native data                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Required cleanup and current gap                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collection`, `collection_member`, `collection_listing_history`                                                                                                                                                                                                                                                                                                                                                                                                          | Ordinary record deletion retains its exact 720-hour in-place episode. The installed Library terminal participant uses owned-graph pages; saved Collections follow the terminal disposition above, including formerly-public local history after actual custody settles. Curated public-source disposition and remote listing locators still require their native owners. No whole-account acknowledgement follows from local cleanup. |
| `entry`, `entry_deleted`, `copy`, `follow`                                                                                                                                                                                                                                                                                                                                                                                                                               | Erase live and archived entry episodes, every copy and follow state/reason. Exact archive/due selectors exist, but no complete registered terminal adapter. Entry/copy/follow removal alone is not whole-graph erasure.                                                                                                                                                                                                               |
| `progress_session`, `progress_unit`, `progress_change`, `progress_head`                                                                                                                                                                                                                                                                                                                                                                                                  | Erase active/completed/abandoned sessions, units, all history and heads, including orphan heads. Exhaust children before sessions/heads; maintenance pages alone are not purge.                                                                                                                                                                                                                                                       |
| `personal_label`, `label_assignment`                                                                                                                                                                                                                                                                                                                                                                                                                                     | Erase definitions, assignments and all live/inactive reservations, children before parent. Retained metadata and assignment-admission DAOs do not implement account cleanup.                                                                                                                                                                                                                                                          |
| `shelf_type_reservation`, `shelf_type_node`, `shelf_type_root`, `shelf_type_value`, `shelf_count`; `type_preparation_header`, `type_preparation_progress`, `type_preparation_slot`                                                                                                                                                                                                                                                                                       | Fence preparation/publication; erase all staging, partial/orphan tries, zero-use values, pins and counters. Progress/slots precede headers/values; nodes/roots precede values. No whole-graph terminal worker supplies this ordering.                                                                                                                                                                                                 |
| `builtin_collection_reference`, `builtin_state_reference_source`; candidate/support data                                                                                                                                                                                                                                                                                                                                                                                 | Fence late repair and remove source children before reference/support parents; erase private discovery data. A proposed candidate/support representation has no current complete producer/cleanup guarantee.                                                                                                                                                                                                                          |
| `canonical_source_state`, `canonical_source_fact`                                                                                                                                                                                                                                                                                                                                                                                                                        | Erase every obsolete, old, building and private generation, not only the current pointer. Keep only selected permitted published output A; pending B never survives. Tables exist but store factories throw and implement no cleanup.                                                                                                                                                                                                 |
| `collection_source_output`, `collection_source_output_head`, `collection_source_output_member`, `collection_source_output_publication`, `collection_retained_output`                                                                                                                                                                                                                                                                                                     | Exact output locators are `(route,collection_id,generation)` and member suffix `subject_id`; selected and retained heads use `(route,collection_id)`. Terminal saved-view cleanup drains unselected generations and retains only proven active-PUBLIC A through the account-free native disposition above. Live native holds preserve their source authority; foreign receiving and shared-history disposition remain pending.        |
| `subject_collection`, `subject_collection_version`, `subject_listing`, `subject_collection_source_fence`                                                                                                                                                                                                                                                                                                                                                                 | Use exact Collection reverse indexes on remote subject routes; remove/reconcile pairs, versions, counts and fences without touching other public contributions. Preserve necessary anti-replay evidence until late applies are fenced. Current listing work lacks terminal cutover.                                                                                                                                                   |
| `bulk_target`, `bulk_effect`, exact operation/selection locators                                                                                                                                                                                                                                                                                                                                                                                                         | Erase manifests, request/target/effect/outcome and receipt payload for every owned operation. `pageBulkOutcomes` needs a known operation; current tables lack an account-leading complete locator. Planned operation/selection stores also need producer locators; JSON/history scans are forbidden.                                                                                                                                  |
| `published_log`                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Erase published and retracted snapshots and personal links/payload at T; no active log contribution is retained. A nullable source pointer is not terminal erasure.                                                                                                                                                                                                                                                                   |
| Shared receipts/outbox/editorial/work artifacts and cleanup state                                                                                                                                                                                                                                                                                                                                                                                                        | Producers record exact receipt/event/workflow/payload locators; each store owner minimizes actual private payload and acknowledges completion. Remove nonminimal staging/checkpoints only after dependent phases finish; keep minimal terminal completion independently of DBOS retention. Dispatch or age-based history deletion is insufficient.                                                                                    |
| `fact_source_head`                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Remove LAST, after producer facts and derived work are fenced/exhausted: native fact-delete hooks can recreate this owner head. Its existence is not candidate completeness or permission.                                                                                                                                                                                                                                            |
| Native data                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Required cleanup and current gap                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------                                                                                                                                                                                                                                                                                       | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------                                                                                    |
| `collection`, `collection_member`, `collection_listing_history`                                                                                                                                                                                                                                                                                                                                                                                                          | Ordinary record deletion retains its exact 720-hour in-place episode. The installed Library terminal participant uses owned-graph pages; saved Collections follow the terminal disposition above, including formerly-public local history after actual custody settles. Curated public-source disposition and remote listing locators still require their native owners. No whole-account acknowledgement follows from local cleanup. |
| `entry`, `entry_deleted`, `copy`, `follow`                                                                                                                                                                                                                                                                                                                                                                                                                               | The worker removes live and archived entry episodes, copies and follows in bounded owner pages. Their shared receipts/events/work payloads and any foreign copies still require owner minimization and exact producer custody.                                                                                                                                                                                                        |
| `progress_session`, `progress_unit`, `progress_change`, `progress_head`                                                                                                                                                                                                                                                                                                                                                                                                  | The worker removes sessions, units and history before owner heads, including orphan heads. All pages use bounded owner or exact-session keys.                                                                                                                                                                                                                                                                                         |
| `personal_label`, `label_assignment`                                                                                                                                                                                                                                                                                                                                                                                                                                     | The worker removes assignments before personal labels, including deleted assignments and inactive reservations.                                                                                                                                                                                                                                                                                                                       |
| `shelf_type_reservation`, `shelf_type_node`, `shelf_type_root`, `shelf_type_value`, `shelf_count`; `type_preparation_header`, `type_preparation_progress`, `type_preparation_slot`                                                                                                                                                                                                                                                                                       | The worker removes owned staging, pins, counters and values in child-first order. Late publication and remote producer custody remain separate blockers; no whole-participant completion is claimed.                                                                                                                                                                                                                                  |
| `builtin_collection_reference`, `builtin_state_reference_source`; candidate/support data                                                                                                                                                                                                                                                                                                                                                                                 | The worker removes current source references before their parents. Candidate/support representations with no applied table or locator are not treated as existing stores. Late repair and shared custody remain blockers.                                                                                                                                                                                                             |
| `canonical_source_state`, `canonical_source_fact`                                                                                                                                                                                                                                                                                                                                                                                                                        | The shared local cleanup removes canonical facts/state in bounded pages for never-public erased graphs. It preserves public source evidence pending the actual Source and destination-disposition ports; it neither evaluates a private query at T nor certifies retained public output.                                                                                                                                              |
| `subject_collection`, `subject_collection_version`, `subject_listing`, `subject_collection_source_fence`                                                                                                                                                                                                                                                                                                                                                                 | These destination rows may be on other subject homes. The participant retains its source Collection and stays pending until actual destination withdrawal and late-first-apply custody are available; it does not scan remote routes.                                                                                                                                                                                                 |
| `bulk_target`, `bulk_effect`, exact operation/selection locators                                                                                                                                                                                                                                                                                                                                                                                                         | Erase manifests, request/target/effect/outcome and receipt payload for every owned operation. `pageBulkOutcomes` needs a known operation; current tables lack an account-leading complete locator. Planned operation/selection stores also need producer locators; JSON/history scans are forbidden.                                                                                                                                  |
| `published_log`                                                                                                                                                                                                                                                                                                                                                                                                                                                          | The worker erases published and retracted snapshots and personal links/payload at T; no active log contribution is retained. A nullable source pointer is not terminal erasure.                                                                                                                                                                                                                                                       |
| Shared receipts/outbox/editorial/work artifacts and cleanup state                                                                                                                                                                                                                                                                                                                                                                                                        | Producers record exact receipt/event/workflow/payload locators; each store owner minimizes actual private payload and acknowledges completion. Remove nonminimal staging/checkpoints only after dependent phases finish; keep minimal terminal completion independently of DBOS retention. Dispatch or age-based history deletion is insufficient.                                                                                    |
| `fact_source_head`                                                                                                                                                                                                                                                                                                                                                                                                                                                       | The worker removes the head LAST after local fact-source children; native fact-delete hooks can recreate it before then. Its existence is not candidate completeness or permission.                                                                                                                                                                                                                                                   |
| Cleanup must use bounded, indexed native phases with child-before-parent ordering and durable receipts/cursors; a Collection tombstone, terminal flag or empty account-local read is not proof that children and remote listing pairs are gone. Proposed page bounds have not been measured here. The [listing freshness contract](listing-freshness-contract.md#bounded-storage-purge-and-delivery) records the stale-positive projection race and fencing requirement. |

Entry state changes in `library.entry_state_change` are capped at 64 rows per account/subject across incarnations.
The account-leading subject/incarnation/revision index serves private pages; account-fact purge deletes those rows
with each subject and ordinary deletion expiry deletes rows for the expired archived incarnation. The terminal probe
requires that no history rows remain before account erasure can acknowledge completion.

Library cleanup does not run broad SQL over shared stores. `core.receipt` can retain command request/response payloads; `core.outbox` must keep tombstone and projection events deliverable until durable custody is established; `core.consumer_checkpoint` is a shared stream position, not per-account state. `editorial.write_basis` and DBOS status/input/output/step/event/message histories follow their owners' retention and minimization rules. Existing age-based workflow history collection does not establish Library erasure. Exact event, receipt, workflow and payload locators, account-specific cleanup and some consumer-custody acknowledgements are still missing; do not delete shared stores by broad principal or JSON scans. No claim extends beyond the demonstrated native locators. Logs, caches, exports, replicas and backups remain explicit custody gaps.

Logs, caches, exports, replicas and backups have no complete Library-specific inventory or enforced account-erasure deadline. These are explicit custody gaps. A tombstone, `state = 'deleted'`, or exhaustion of Library-native rows does not support a blanket physical-erasure claim while those gaps remain. See the [Access deletion policy](../access/README.md#account-deletion-policy) and [Access retention inventory](../access/README.md#retention-inventory) for the shared authority boundary and shared-store coverage; the detailed Library table/locator inventory remains here.

### Collection ordinary cleanup implementation

`collection-retention.ts` is registered once by `libraryWorkModule` on the existing maintenance queue
(concurrency two). Its ten-minute schedule visits the fixed 4,096 partitions by the generated `partition_no`
and `collection_retention_due` index. Each seek returns at most eight exact owner/Collection/deletion/revision/
original-deadline identifiers, with PostgreSQL timestamp precision preserved. Each durable input/result is capped
at 4,096 bytes. Segments contain at most 32 discovery or cleanup steps; continuations retain only those exact
identifiers and the indexed cursor. Inactive partitions are explicit pending observations and retried by fresh sweeps.
A deletion with outstanding custody stays due for the next sweep. The current sweep continues from that deletion's
exact index key so later eligible deletions can be processed.
The cursor is a direct index tuple lower bound, including on prepared generic plans; the initial seek starts at
negative infinity rather than filtering already-examined predecessors through a nullable-cursor disjunction.
No payload, permission claim, source readiness or foreign disposition enters a checkpoint.

Every ordinary physical page holds the native active-account share fence before locking the owning Collection.
It rechecks the current owner, deletion ID, revision, original strict 720-hour deadline at Core authoritative time,
and public/native capture custody. Restore/redelete therefore defeats an old page. A terminal/fenced account is left to the one
terminal participant. Each cleanup transaction removes at most 64 raw children from the first remaining indexed
prefix, so a commit lost before a DBOS checkpoint can safely repeat that exact episode. No live fact generation,
public count or listing decrement is emitted at physical purge. Expiry cannot extend Undo.

For never-public private/unlisted graphs, all `collection_member` rows (live and independently retained episodes,
including notes, subject support, ordinal, times and transaction metadata) precede all generations of
`canonical_source_fact` (full primary-key order), then `canonical_source_state`, then
`builtin_state_reference_source` (the existing Collection-leading support index). The built-in reference row and
the owner's bounded pin array are removed next, and the Collection head is last. Parent deletion rechecks empty
child prefixes and revision/source generation. Its title, description, visibility, presentation/cover, curator,
member/order counters, profile/built-in pins, transaction and all times disappear together. The Collection PK,
curator indexes, sitemap and due indexes follow normal row deletion. A listing-history row is public custody,
not permission to drop evidence. No cross-home transaction, global/history scan, OFFSET, JSON discovery or cascade
is used. The fixed empty probes plus one nonempty 64-key page stay below 100 raw keys per transaction.

`purgeTerminalCollectionPage` consumes the actual terminal participant's authorized command and native current
erasure scope; `erasure-owned-graph.ts` calls it through its existing receipted workflow. It rechecks the exact
current owner/head and erases independent local work without a second participant or account runtime. Its local
result never acknowledges Access erasure. Public/previously-public source evidence stays retained in both paths.
The native factory now exposes the closed [`retireCapture` owner operation](../../../../docs/collection-source.md#native-capture-retirement).
Ordinary never-public private/unlisted due cleanup calls it before its capture guard. The operation rereads the
exact capture identity, current owner/incarnation/partition and current source generation under the same live
Core command and native T. Ordinary eligibility requires the original deletion ID, revision and strict 720-hour
deadline; terminal eligibility requires the actual deleted/fenced account and current Library erasure obligation.
Active-source repair is refused. Restore/redelete and captured Undo semantics remain unchanged.

An unreleased hold blocks retirement even after source/writer generations advance. Retained revalidation and
release can use the exact deleted source or real terminal account scope without granting fresh reads or holds.
Only committed native releases with the receipt's transaction binding can be retired; a release written in this
command remains pending until a later command. One attempt examines at most 80 raw hold keys and the fixed native
account/partition/source/control/capture/receipt points (at most 100 raw keys including default discovery), deletes
released children first, then the native receipt, then the capture. A full child page leaves parents for the next
attempt. Every operation reserves actual plan bounds and returns its consumed work receipt; discovery composes
with that same fixed local allowance and absolute command deadline. Neither a locator nor an opaque capture brand
supplies authority. Non-cascading FKs and parent/control locks serialize late holding against retirement.

The existing owned-graph runner also pages the account-leading capture index, invokes the same owner operation,
and checkpoints bounded release progress through its original receipted pages and finite continuations. Blocked
captures/graphs remain pending. After the last source-writer hook and fact-source-head barrier it removes bounded
provably owned writer controls, repeating full control pages. Future Collection writes preserve the actual native
curator locator on the fence, including parent deletion; capture initialization supplies the same native owner.
After a never-public private/unlisted head is removed, ordinary cleanup also removes its exact provably owned
Collection control, after the final DELETE hook. This adds one control-key point and two indexed empty-prefix
probes; the cleanup result retains its business-graph row count. Shared active-account controls are preserved.
Account controls derive ownership from their exact native account key. Collection controls with no surviving
native provenance remain unattributed pending, never guessed from a route or globally searched/backfilled. Public,
foreign or still-referenced controls remain retained. The erasure probe inventories the capture/receipt/hold FK
family and known fence locators; capture absence proves local child absence by FK, never shared custody closure.
Output generations and immutable publication receipts have indexed actual account locators. The same positive probe
inventories their head/member FK family and publication receipt after source curator minimization. Every output
copy blocks ordinary/terminal parent/control removal until shared disposition exists, including pending/cancelled
copies. Neither output absence nor these family obligations certify global no-data or destination release.
A capture-family pending entry does not assert a receipt or hold row exists for every unfinished capture.

General Source holds and foreign destination disposition remain pending at the terminal recovery boundary.
The Source sweep resumes terminal cleanup of a frozen built-in generation after its exact committed successor
becomes current. Ordinary scheduled sweeps retry released private due captures. These
guards create no capture, permission evidence or second Source engine.
`createCollectionSource` and canonical publication functions are still unavailable implementations in this tree;
there is no ordinary destination-disposition export to bind. Current metadata/raw readers, listing stamps, DBOS
success and an empty destination page cannot replace that authority. No public skeleton or completed public purge
is claimed. Access resource/grant cleanup and Core receipt/outbox/work-payload minimization remain named foreign
custody; Library does not delete their records or fabricate an ACK. Derived OpenAPI/client regeneration and full
native/default-worker, crash, public-disposition and growth proof remain integration work.

Cost: a fixed route-led due seek and account/head points, followed by one bounded child prefix and exact deletes:
O(k log R) indexed blocks and O(k) rows for k <= 64, plus fixed account/partition/empty-prefix work. Total work
follows the removed local graph. The retained native tests cover local exact episodes, non-revival, child-first
expiry and explicit public pending; the shared growth test measures the due seek. These tests do not establish
public custody, terminal completion, default-runtime crash recovery or whole-graph growth proof.

Adding ordinary Collection Undo also requires extending the exact route inventory in `test/kernel.test.ts` with
`POST /v1/collections/:collectionId/$restore`. Its `Missing` type and exact served-route equality intentionally reject
any new route absent from that inventory. The public custom-method spelling is `:restore`, as for existing lifecycle
routes. A delivery that freezes the current inventory while requiring this new route has incompatible acceptance;
neither hiding the route from the inventory nor erasing its generated client type is a valid correction.
Measurements use 256/1024/4096 rows, actual examined source keys/SQL plans/shared blocks/statements, fixed P, and
ordinary retained/future-due/ineligible predecessor rows. Counting only returned/deleted rows is insufficient.
Native page receipts, child/parent checkpoints and stale-generation guards must remain inspectable after crash/restart.

Implementation follows the existing command/effects/DBOS surfaces with owner-specific indexed pages, never a new
Library deletion engine. The [native terminal review](../../../../docs/research/library-terminal-native-implementation-review.md)
is graph/locator evidence; its older retained-log recommendation is superseded here by published-log erasure.
Completion requires each phase and shared store-owner acknowledgement, not dispatch, empty ordinary reads or an
entry/copy/follow-only purge. The default terminal participant is registered, but full native graph pages, public A freeze and exact
shared-payload minimization remain unimplemented; see its [proof boundary](erasure-participant.md).

### Projection freshness

The [listing freshness contract](listing-freshness-contract.md) specifies monotonic source stamps and public-history
zero tombstones for the existing public Collection projection. The
[account-retention report, steps 4–5](https://github.com/rezics/rezics-next/blob/a1d0b76e4975daa2cbdbd5f172d0f72039d91252/docs/research/library-account-retention.md)
records the delayed-positive race and later purge's reverse-index/fence needs. Never-public private/unlisted zeros
must leave no subject-partition holder state. The typed ports are proposals and the native outcome suite remains red
without its real driver; this specification does not change the implementation; the account section above fixes first-public retention.

## Bulk library operations

One private durable operation prepares the admitted explicit or filtered selection, enumerates it, captures exact
native intentions, seals a complete preview, awaits explicit confirmation and executes independently receipted
targets from the same immutable `bulk_target` manifest. This covers curated and built-in/state sources and permitted
mounted use through shared Source/filter admission. Browser layout and page contents/cursors cannot redefine all
matches; admitted source/filter/order and accepted profile meanings remain bound. See the owning
[native bulk contract](bulk-contract.md) and its [research evidence](../../../../docs/research/library-bulk-bound-selection.md).

Filtered selection now captures through the installed Collection descriptor and Members readers before creating a
preview. The source ID/revision/membership/exposure, viewer authority, exact canonical filter/order and complete
selected population digest bind the captured result. A changed source during capture refuses the preview; later
entry or occurrence changes yield their individual stale outcomes, while accepted effects remain. Confirmation
never re-queries the selection or promises rollback across independent effects, and no cross-home confirmation cut
is claimed.

The native review identity and manifest are independent of result-page cursors: the Web phone and desktop flows can
show different bounded pages without changing the confirmed population. A target written on a remote Collection home
keeps its original target-home command receipt. The source worker then verifies that receipt against the stored
operation, target and receipt locator before acknowledging the supplied result under the source operation lock.
Unknown dispatches stay `reconciling`; a retry keeps the same target key and operands. Cancellation checks pending
remote receipts before closing the remaining manifest, preserving a result that committed before the checkpoint.
Outcome reads remain owner-authorized and page at most 20 rows (`limit + 1` for continuation); a state-filtered result
group uses its own indexed page and does not narrow the operation.

Cost includes the full target population: each reached row pays its current target authority and native-writer bounds,
including unchanged, conflicting, refused and failed outcomes. A remote target adds one target-home dispatch/receipt
and one source-home acknowledgement; recovery adds the bounded operation/manifest lookup and exact target-home
receipt read before that acknowledgement. Each worker page examines at most 100 manifest rows. Every result group
page performs the existing indexed `limit + 1` seek for at most 20 returned rows, and each terminal cleanup command
examines/deletes at most 100 manifest rows before checking whether the root can be removed. No second target manifest
or effect ledger is created. The existing `bulk_effect` table is not populated: Accounts' terminal erasure contract
still lacks an account-home locator and late-disposition fence for target-home effects, so no remote receipt
minimization or full account-erasure acknowledgement is claimed by this journey.

`collection-bulk-capture.ts` follows every Members continuation, up to 100 pages and 10,000 candidate rows; it
refuses the 1,001st unique Subject, while occurrence actions independently refuse the 1,001st captured target row.
Requests are limited to 64 KiB and each operation stores at most 1,000 effects. Pending Members pages stay
`202 {preparing:true}` and unavailable source authority stays `503 dependency_unavailable`; neither becomes a
successful empty selection. The API now accepts query capture for status, Collection add, occurrence removal and
Library removal through the existing common operation and action writers. Whole-caller native acceptance and
physical cost measurements remain integration obligations.

Bulk add atomically skips active subject presence and appends at most one occurrence per missing subject; ordinary
intentional duplicates and existing capacity/respacing remain. Subject-based removal captures every matching real
occurrence before seal and removes only those lifecycle-bound IDs; later additions survive. Entry removal uses
exact incarnation/revision and deletes only the entry. Progress sessions/history, copies, follows and Collection
members remain; confirmation names that scope. Full erasure is a separate explicit action.

Preview and outcomes are private and currently disclosure-safe; public candidate totals are not preview counts.
Incomplete/unknown is never zero, and no terminal summary is valid while selection or outcomes remain unresolved.
Current source/mount, original AND terminal disclosure, foreign authority and account lifecycle remain independent
of retained freshness evidence. Reads/attempts/replays use current gates/scopes/permissions and the authentic durable
initiator; authorization precedes receipt access and exact replay precedes fresh profile validation. Cancellation
and expiry stop new dispatch, reconcile exact receipts and retain prior effects. Missing native producers, absolute
24-hour execution/48-hour results, byte admission and bounded shared/native cleanup are detailed in the contract.

### Type filter identity

Shelf facets return `{types: [{type: fullCURIE, count}], next}` and shelf list/summary requests accept
`type=fullCURIE`. Web retains the exact CURIE/IRI in its URL and saved per-type preference; no extra resolution request
or public UUID key is needed. Unknown, foreign-account or stale values return `400 invalid_argument`, so web drops the
filter and rereads. A retained known value with zero entries remains valid: the list is empty and shown counts are zero.
Read lookup never allocates an identity.

Exact ASCII source values have no per-identifier character or byte cap. The release-wide size bound is not a type limit.
Full values live in unindexed private dictionary storage in the owner's partition. SQL predicates, counters and opaque
cursor bindings use a stable account-scoped UUID `typeId` resolved by exact equality. This internal identity is immutable,
one-to-one and never reused, including after its count becomes zero; it grants no authority and is never a public filter.
Digest hits require full-value equality; collisions use bounded exact chunk-trie edges, never digest aliases or an
unbounded collision scan. Facets seek by that private UUID and return every byte of each emitted CURIE, within both row
and response-byte budgets. See [the shelf contract](shelf-contract.md) for the resolver, continuation and erasure plan.

## Curated occurrence ordering

Ordering uses the installed pinned `fractional-indexing` package with its default alphabet, ASCII case-sensitive
`COLLATE "C"` order and the original occurrence store. Commands prefer keys within 32 bytes; storage admits 48.
The deferrable unique key covers **all** raw rows on `(route, collection_id, ordinal_key)`, including tombstones.
Duplicate subjects retain separate occurrence IDs, notes, revisions and added times. Collections support millions
of occurrences; member counts retain their physical PostgreSQL integer bound, without a 5,000-member admission cap.

Point reads use the exact route/Collection/member key and conceal retained deletions. Placement seeks at most two
indexed live neighbours, excluding the selected moving occurrence. If direct allocation cannot fit preferred keys,
two directional seeks examine at most 128 resting occurrences, including untouched boundary rows. At most 100
selected occurrences join that bounded window. Only this window is rekeyed in the command, with the unique constraint
deferred until commit. Local rekeying advances revision, source generation and order epoch; direct moves advance
revision/source generation. No command enumerates an owner to find one member or repair a gap.

If that window cannot fit, the original command rolls back, including its receipt. A separate Collection-partition
`library.collection.order.repair.begin` command reauthorizes `collection:update` at its own authoritative T and
commits an immutable native capture and an outbox work intent. Its receipt namespace includes the failed native
fence and cannot consume the original edit's key. The membership response is retryable `dependency_unavailable`
(`503`), with no claimed insertion or move. The caller retries the original intent after repair; revisioned transfer
also reacquires both current parent revisions. Competing structural writes use a bounded native barrier and retry.

The default Library worker consumes this intent on the shared DBOS `maintenance` queue, with stable repair/step IDs.
The capture freezes member count, revision, source generation, order epoch, original raw minimum and package-legal
lower/upper boundaries strictly below that minimum. A deterministic balanced midpoint tree computes only the ranks
needed for a page, using stored-width headroom where necessary. Each native transaction examines at most 128 original
raw occurrences by indexed strict frontier, including deleted rows, and moves only active rows into that reserved
prefix. Already moved rows lie behind the original minimum and cannot be enumerated again. Prefix ranks and original
suffix keep the same visible occurrence order after every commit. Tombstone locators and saved Undo ordinals/payload
are untouched; source holds are not dropped. Raw Source ordering remains the actual native order, with source-generation
fences invalidating prior observations on every committed page.

A page atomically compares/advances the captured native parent fences and original frontier, updates the parent
revision/source generation/order epoch and emits invalidation plus its durable continuation intent. Work stores no
Actor, JWT, cached authorization or old T. The native account share fence prevents work after terminal account time;
deletion, erasure or cancellation terminalizes the capture and stale workers cannot change members. A final bounded
continuation removes the single terminal capture row. Restart resumes at committed progress, without an owner scan,
a whole-owner key array, a second runtime or a restart loop. New Collections start at epoch 0. Public member cursors
seal `orderEpoch + 1`; a changed epoch returns `stale_cursor`, so pages cannot mix old and new key spaces.

## Shelf reads

Native shelf maintenance is exported by `shelf-maintenance-ops-contract.ts` and installed by the existing
Library WorkModule. Its default initialization, operator request, page/CAS, complete-generation swap and bounded
recovery are implemented in `shelf-maintenance-runtime.ts`. The default HTTP shelf factory now binds that same
maintenance factory, configured pool/Access/lazy WorkClient/clock and a same-client native RR generation reader.
An admitted indexed gate probe requests guarded initialization only when needed, before final RR checkout; warm
reads create no initialization effects. Complete active-generation counters and exact private dictionary identities
serve summaries/facets, including nonnil native generations. Nonempty owners use the original bounded native
backfill and identity-only source preparation, never a request-time scan or a second producer. The derived allocator guard accepts only that runner's
same live transaction/run/epoch/build capability. Nonempty type repair remains pending when the real allocator or
scoped identity-only source adapters are absent. Shelf purge verifies native tombstone envelopes and observes the
existing Library erasure participant's local disposition; it does not add a participant or acknowledge shared custody.
See [the operational contract](shelf-maintenance-ops-contract.md).

These entry/shelf requirements are a compatibility surface, not the Everything or Continue implementation. State
filters are not mandatory navigation tabs. The shared Collection page replaces this surface only at an explicit
consumer cutover; profile consumers own retirement of the private type dictionary/trie/preparation machinery.

The [shelf UI study](../../../../docs/research/library-shelves.md) and
[backend activity report](../../../../docs/research/library-shelf-activity.md) support these module requirements.
[UI Shelves](../../../../packages/ui/README.md#shelves) owns controls and layouts. Adoption here establishes the
kernel contract; implementation completion and growth evidence remain separate work.

`GET /v1/libraryEntries` must serve a private, account-local page with progress for 48 cards in one read. Embed a
nullable active session using exactly the existing BASIC session DTO in [progress-routes.ts](./progress-routes.ts):
`id`, `subjectId`, `versionSubjectId`, `mode`, `unit`, `total`, `amount`, `locator`, `position`, `completedUnitCount`,
`state`, `revision`, `startedAt`, `completedAt`. Storage routing, account and transaction IDs are excluded. Preserve
decimal strings and nulls: `scalar_amount` retains amount and optional total; `cursor_position` retains its locator
and position without an invented total; `completed_units` uses the maintained sparse `completedUnitCount`, without
enumerating units or treating their largest identifier as a denominator. No mode requires history enumeration.
No active session means null, never a terminal session or fabricated zero progress.

Maintain `lastActivityAt` as the maximum of the entry change and that subject's progress change in the account
partition. A retained account/subject progress head survives entry deletion. Accepted start, record, complete and
abandon revisions advance activity, including accepted records with no net value change; receipt replay, rejected
CAS and rolled-back writes do not. Progress updates the head and at most an existing entry's activity atomically;
it never recreates deleted membership or changes entry state, revision or update time. Entry creation/recreation
combines its own change time with the retained head. Entry and progress commands share a head-first lock order and
monotonic maximum rule, so concurrent creation and progress cannot lose the later activity time.

Select the displayed session separately: among active sessions for the exact account and subject, choose the greatest
session change time, then session ID ascending. Multiple active sessions remain legal, and the winner need not be
the newest-started session. Terminal changes still contribute to `lastActivityAt` even when another active session
is displayed. Use an active-session index and bounded top-one probes for the page, rather than searching session
history. Historic abandonment times absent from storage remain unknown; migration time cannot stand in for them.

Last-activity, date-finished and date-added keyset reads need indexes matching the account, applicable status/type
filters and ordering. Status/type-filtered tab counts and facets use maintained private counters. Do not sort or
recount a growing library or progress history to serve a page. The shelf interface contract owns exact query names,
defaults, finish-date/null semantics and type projection details. The personal Library selects those native date
shapes in grid/list/table and the phone fallback, with URL-bound sort/direction, exact profile state filters and
cursor restart notices. The current 100-entry personal-page request stays within the API's 20 default/100 maximum;
shared Collection list query defaults remain unchanged. Label shelves keep assignment order. Unavailable/denied
chronological reads display their actual state instead of a successful empty shelf. Requests without shelf additions retain the
existing list envelope and fields. A source's primary type can change: its maintained type key follows anchored
source re-reads and source revision ordering, rather than a permanent snapshot. Raw `readItemTypes` grants no Access
permission; displayed subject summaries still use authorized summary reads. An unavailable summary does not justify
an unbounded search for replacement cards or deletion of private membership/progress.

Activity timestamps and ordering reveal progress even without embedded values. Shelf mode therefore requires both
`library_entry:list` and `progress_session:list`, and both `personal_library` and `reading_progress` gates, with live
own-account authorization. Existing entry-only reads retain their independent capability. Personal state stays out
of public full text, public counts and the subject membership projection, and shelf responses use private caching.

Read entry activity and active-session selection in one request snapshot. Preserve the exact stored timestamp
precision and stable subject ID in cursor positions; converting seek keys through JavaScript `Date` loses finer
precision. Pagination across requests is live, without a retained historical snapshot: moving keys may cause missed
or repeated subjects until refresh. Use the accounts-owned `src/tokens/list-cursor.ts` async
`encodeListCursor`/`decodeListCursor` API with the existing kernel token key ring and required kernel-clock `Date`.
Bind route, viewer and the entire effective query, including page size, as associated data, and retain partition
epoch validation. Library owns no cursor cryptography.

Title-order key policy: use Semantic's existing `languageRanges` and `chooseLabel` selection, then the versioned
`sortName` key (`semantic-sort-name-v1`) as UTF-8 bytes of its first 256 normalized codepoints. This is deterministic
for the installed Unicode implementation, not a universal human collation. Missing labels remain explicitly
uncovered; when installed, they sort last in either direction, with directional Subject-ID ties. The native derivative uses `shelf_title_owner`, `shelf_title_head` and `shelf_title_key`; preparation and reads are
implemented in `shelf-title-maintenance.ts` and `shelf-title-reader.ts`. Entry mutations atomically advance a private
population version. Preparation uses the existing guarded owner command runner, reads at most 101 Entries, batches
at most 100 disclosed title inputs before taking Library locks, and writes at most 100 normalized keys. Replacing a
generation removes at most 100 old keys per command before building. Account maintenance retires its keys in bounded
pages. The derivative stores normalized bytes and native selection/source/version references, never display labels.

Decision: retain one selected-language title generation per account; selecting another language policy replaces it
through bounded cleanup and preparation.

Decision: ordinary title composition binds Semantic field provenance, exact Content fences and Access's fixed disclosure clock under the original request deadline.

Content enumerates every title-label and original-language support tuple,
deduplicates exact imported identities, reads source fences in independent anchored snapshots of at most 100 tuples,
and omits fenced fields while preserving empty disclosed labels. Semantic's 1 MiB provenance cap conservatively
bounds this to at most 65,536 tuples and 656 fence snapshots; the current Access phase checks at most 200 original and
terminal IDs in four 64-ID decision batches. The fixed 4,096-row Access disclosure clock includes Content source-fence
transitions and is rechecked after Semantic's final whole-source basis read. Each snapshot releases before Library
starts a transaction, so title ordering is based on a complete stable title/disclosure/fence source.

`ShelfTitleSource` is the complete-input Content integration port. Ordinary Kernel and Server composition lazily bind
Semantic's exact per-field provenance, Content's imported source-fence reads and a current Access session, without
startup I/O. Direct hosts may still supply `content.shelfTitleInputs` or `shelves.titleSource`. Hidden/denied identities
are unavailable inputs,
distinct from visible identities without a label.
Source calls finish outside Library transactions. Each title page requires the installed population and exact
language/source basis, and rechecks that basis after releasing its native read. Cursors bind account authentication
lifetime, language/key policy, native generation/population, source basis and every selected predicate. The native
reader selects directional key/Subject ranges with missing labels last and enriches only returned rows; the page never
sorts loaded rows.

`GET /v1/libraryEntries?orderBy=title&direction=asc|desc` uses `Accept-Language` for selection; native rows add
`titleCoverage: 'labelled' | 'missing'`. `POST /v1/libraryShelfTitlePreparation` uses the same language header and existing
Entry-list authority and idempotency header, returning `{installation:'pending'|'installed',prepared:0..100}`.
`createContentShelfTitleSource` adapts complete-input observations to the exact native port for preparation and reads.
It rejects partial/duplicate/foreign batches, undisclosed identities and changed source bases; a disclosed identity
with no label remains missing coverage.
Decision: bracket each exact native title batch and max-64 current Access decision batches with complete Access and
title-basis versions; any drift or denial retires the whole observation.
Decision: ordinary Server composition supplies the native Semantic observer and an action-catalogue-resolved Access
session; one authenticated `AccountActor` reference and the request's original absolute deadline cross every source and
decision batch, while explicit host injection remains supported.

`composeContentShelfTitleInputs` is the receiving implementation: it combines Semantic's callable and Access decisions
into `ContentShelfTitleInputs`, checking both original and terminal identities and preserving visible empty label maps.
Access snapshots use the fixed 4096-home authority vector at the beginning and end of each observation, prepare the
authenticated actor twice, and use at most four max-64 decision batches for 100 originals and 100 distinct terminals.
The new Access organization-membership and Content source-fence triggers synchronously advance that vector. Library
generation writes do not advance it.

Native capability acceptance still depends on unresolved owner changes. Semantic's current whole-source basis hashes
`core.partition.position`, which Library preparation itself advances; Semantic must replace it with an ID-independent
title/identity/source-owner revision. Semantic and Content must also supply or adopt the exact provenance mapping
needed to call Content `readFences` for each title source. Until that mapping exists, this receiving adapter cannot
admit source fences; the installed source wiring must not be described as satisfying fence disclosure. The separate
Community membership invalidator for `community.realm_member` is also required for the complete Access vector. Their
ready gaps are recorded in the Goal inbox and continuation note.

## FULL personal shelf row facts

Both the compatibility `/v1/libraryEntries` page and native ordered shelf pages use the shared
`attachCollectionListFacts` boundary for FULL rows. It receives only the returned original rows (at most 100),
forwards `Accept-Language`, batches current Type-selected Semantic facts and the shared summary/cover projection, then
rereads the same native page before disclosure. Equality covers the ordered returned rows and lookahead presence;
opaque expiring next-cursor bytes are intentionally not compared. Missing or denied identity removes that row;
visible subjects without configured values retain `facts: {}`. BASIC remains unchanged.

The optional `viewerFacts` page is assembled afterward for the authenticated caller. Its `current` form preserves
present zero, clear/absence, and row-level unavailable values. Its value-free page-level `unavailable` form reports
`identity`, `currentness`, or `response_limit`. This overlay remains separate from private score ordering. The default
shelf reader supplies Content's same-RR owner identity/currentness binding for personal-score order. The order remains
unavailable while its index is being prepared, identity repair is active, or voter standing is ineligible; otherwise
the owner-selected order is executable as described in [personal-score shelf ordering](../../../../docs/library-personal-score-order.md).

## Sitemap feeds

The [partitioned-sitemap research](../../../../docs/research/partitioned-sitemap-feeds.md) supplies the adopted
partition-major immutable seek design. `GET /v1/sitemap/collections` accepts `cursor` and `limit` from 1 to 1000,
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
maps the typed checkpoint through the shared helper; it implements no cryptography. This shared helper supersedes
the research's open token representation question. See [Opaque list cursors](../../README.md#opaque-list-cursors).

## FULL Collection member facts

`http/kernel.ts` supplies the trusted route key to `collectionRoutes`; the members route passes its admitted
request deadline to `fullMembers`. BASIC keeps its existing wire shape. FULL adds optional `facts` beside `subject`
using the existing Search Fact schema and the actual member Type, independently of a Collection presentation override.
Both views use private, no-store responses. Requested Semantic readiness failure is the standard 503 problem.

`collection-list-facts.ts` exports `attachCollectionListFacts(deps, rawMembers, { languages?, revalidate })` for the
common members caller and the future independent preview caller. It accepts at most 100 raw original member rows,
including duplicate occurrences. A preview caller must pass its entire globally bounded prefix once, with all homes
released, and supply a final native source/membership reauthorization and fence comparison. It must not add another
row-fact producer. There is no preview caller in this checkout yet.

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
no foreign lookup while holding the home transaction. Public and frozen output remain unavailable in this branch
because private native capture cannot establish public capture authority. Members remains curated-only; Kind uses
its distinct native locator and audience/custody admission. The current Members and Kind admission implementations
still report unavailable; this Source integration supplies neither a replacement producer nor proof of readiness.

## Cost

[The Library performance contract](performance-contract.md) owns cross-operation ceilings, descriptor closure and
custody. The operation-specific entries below derive from Library commands, SQL, `db/library/schema.sql` and
`db/library/migrations/`; they are not measurements or guaranteed PostgreSQL plans.
`N` is total rows of the relevant relation kind; `P` is rows of that kind in an anchor's partition.
`L(N) = O(log(2+N))` shared blocks for a B-tree probe, with constant rows examined for a unique key; `k` indexed changes cost `O(k L(N))` blocks.
Bounds distinguish rows examined (`R`), shared blocks (`B`) and SQL statements (`S`). A subsection excludes the command envelope and authorization unless it adds them.
Library primary keys are B-trees beginning with `route`.
`M` is the finite original raw occurrence population of one Collection, designed for at least one million members. Mounted pages use `s` at most 100. One progress record names at most 100 unit ids. A session's completed-unit count is at most 20000. History length is not capped by that number.
`listing-counts.sql` is the search reader. One statement probes `subject_listing` by primary key, `LIMIT 1`, once per supplied id in one partition. No library growth test measures that reader, so this Cost section does not cite it.
Where a named test does not call the operation, or does not grow the rows that operation can touch, the subsection says so. A bound the indexes do not support is stated as not derivable.

### Private hosted reading and checkpoint pagination

- Operation and touches: `hosted_reading.get`, `.metadata` and `.list` admit the owner and current home in
  two transactions, around the independent Content read. Each visit takes a shared row lock on the account
  and returns only kind, state, fence and minimum authentication epoch. Each reads the active partition.
  The first transaction selects the exact address or page. The second verifies the original home epoch and
  the revisions of the displayed addresses in one statement, including a point miss. No home lock spans
  Content. A fenced account, moved home or newer checkpoint cannot authorize the earlier result.
- Bound: for a page of `k <= 20`, use the account prefix of `hosted_reading_activity_idx` and at most
  `k + 1` candidates per range. The initial page starts at the newest mutation. A continuation seeks
  equal sequence with greater Subject ID and strictly older sequences independently. Merge by **numeric**
  activity sequence descending and Subject ID ascending before encoding sequence as text. The home portion
  has constant statements, `O(k + 1)` rows and `O((k + 1) L(N))` shared blocks including the final point
  probes. A single checkpoint uses constant rows and `O(L(N))` blocks. Charge up to `k` separate Content
  metadata reads (at most four concurrently) or one exact resume separately, with their own current disclosure.
- Growth check: [owner admission and page selectors](../../test/library/growth-hosted-reading.test.ts)
  grow unrelated accounts and checkpoints independently. They cover empty, first, deep, tied and exhausted
  positions. [Mounted list](../../test/library/hosted-reading-list.test.ts) and
  [point currentness](../../test/library/hosted-reading-point-currentness.test.ts) cover cursor binding,
  concurrent changes, and withheld Content. The selector bounds exclude Content hydration.

### Whole-query Collection publication

See the [whole-query publication contract](performance-contract.md#whole-query-publication) for the admissible ceiling,
refusal behavior and preserved output. This subsection remains the owner anchor for the operation.

### Private saved-query member evaluation

- Operation/touches: `readMembers -> readDynamicMembers`, stored rule/release, both saved-rule authority brackets,
  native Source and complete original/fact closure, scoped currentness and repeated Collection revision/generation.
- Bound/test: [the composed derivation](cost-saved-query-evaluation.md) identifies the existing ordered partial
  `owner_index_label_legacy` seek, which excludes retained deleted assignments from the unidentified-label
  witness. The canonical schema and timestamped migration already provide this path; do not duplicate it. Its
  selected native plan and the dedicated 64/512/4096 first/deep/terminal/refusal growth remain unmeasured.
  Ad-hoc and command suites do not cover the composed wrapper.

### Native entry incarnation cutover page

- Touches: one partition metadata point and at most 100 materialized raw live entry keys through the route-leading
  primary key; each legacy candidate separately pays Core's native gate/time/partition/account fences, an exact
  row lock and the existing NULL-incarnation CAS. Native fact-version hooks stay installed. Nonlegacy rows, failed
  CAS and fenced/terminal candidates remain charged; no history, catalogue, NULL count or payload scan is admitted.
- Bound: at most 100 raw keys, cursor at most 512 encoded bytes, complete page output below 4,096 bytes; fixed SQL and
  control work per candidate plus indexed depth. A segment runs at most 100 page steps, including empty or pending
  routing probes, before deterministic continuation. Transient source stamps never cross the durable boundary.
- Growth check: `entry-incarnation-cutover-growth.test.ts` independently grows unrelated live entries, native
  receipts and real SDK histories at 64/512/4,096. It captures rows, blocks, statements, request/response bytes,
  controls, background work and statement occurrences for dense raw100, sparse after-page and nonlegacy inputs,
  actual default maintenance-queue segments and a native serialization retry, under unchanged shared growth rules.
  Worker cases also exercise source/commit crash replay, concurrent replacement/CAS loss, account T and moved/fenced
  fresh-sweep recovery. This scope proves neither global absence/readiness nor complete shared-history erasure.

### Built-in membership and indexed filtering (broader runtime remains incomplete)

- Touches: private owner-partition candidate/native fact indexes, effective label parents, admitted catalogue indexes,
  current disclosure anchors, prepared results and canonical identity-epoch maintenance in bounded durable steps.
- Bound: derive each admitted plan's row, statement, buffer and byte allowances, including native authority, metadata,
  duplicate histories, stale labels, rejected candidates and background work. No account/history scan, free witness
  work, universal candidate multiplier or universal raw-key budget. Direct page-bounded execution, prepared indexed
  results or rejection before enumeration must preserve filled/final pages or preparing.
- Growth check: actual first/deep pages under
  [the shared three-scale checks](../../../../docs/filtered-lists.md#three-scale-checks), with duplicate histories, stale label parents
  and sparse filters are required. This increment supplies the request-owned completed-session predicate on curated,
  Everything and own-state Collections; unrelated built-in families and the native measurements remain open. Native
  receiving was not run in minimal verification.

### Common member filter admission

- Touches: the shared bounded AST/release expansion, one current viewer account point and existing private-family
  exposure gates after Collection read authorization. Presence admits all three native family list actions;
  state/label use `library_entry:list`, session uses `progress_session:list`, holding uses `copy:list`.
- Bound: shared AST bounds, at most one owner account point and three existing family gate decisions. The ordinary
  reader then spends the same `NativeCollectionWork` reservation on captured Source identity/preparation, bounded
  candidate support, complete original/terminal disclosure, duplicate occurrences, final Source checks and optional
  FULL facts. A completed-session leaf is existential over the admitted viewer's retained history; its `NOT` uses the
  same leaf and complete owner closure. Unknown or undisclosed facts retain their native outcome and cannot prove a
  negative or successful exhaustion.
- Growth check: `test/library/owner-filter-growth.test.ts` requires useful first/deep native pages and the existing
  direct-plan physical bounds under retained-session growth. The owner completion regression also pins cleared-entry
  history, no-entry support, independent owners and state inequality. Three-scale native receiving remains open.

### Terminal whole-graph cleanup (required; runtime incomplete)

- Touches: every indexed participant-owned child namespace in the retention inventory, exact cross-store private
  payload locators and fixed coordinator acknowledgements, including all old/building private generations.
- Bound: bounded child-before-parent pages/checkpoints and finite workflow segments through existing durable work;
  no cascade, broad principal/JSON/history scan or completion before all phases/store owners acknowledge. Remove
  `fact_source_head` last after delete hooks can no longer recreate it. The ordinary purge page bounds above remain
  requirements, not measured terminal execution.
- Growth check: native whole-graph exhaustion, immediate private/unlisted read/export/count concealment, crash/replay,
  public COMPLETE A versus pending B, producer races and no resurrection are required. Full graph/coordinator and
  exact shared-payload cleanup coverage are absent; entry/copy/follow-only evidence cannot establish them.

### Owner state-write order (required; runtime incomplete)

- Touches: one owner-partition counter primary-key update/lock plus the addressed entry/archive and existing account
  authorization, receipt, source hooks and outbox transaction; no global counter or owner-history scan.
- Bound: constant native counter rows/statements per actual state write plus indexed depth, including initialization,
  bigint fields, rollback and contention. Serializes only that owner's state writes; no free ordering metadata or
  hidden `noEffect` mutation. The [delivered allocator's cost and primitive captures](owner-write-sequence.md#cost)
  remain separate from whole-command evidence. Entry put, retained clear and Undo integrate the allocator;
  their whole-command measurements below include it.
  Every changed fact row also pays [automatic invalidation work](owner-fact-version.md#cost), including a separate
  sequence-stamp UPDATE. One allocator increment is not a bound of one head increment.
- Growth check: require native same-kernel-time writes across two merged originals, concurrent same/different owners,
  clear/Undo fresh order, denied/CAS/replay/overflow rollback and terminal no-resurrection, with three-scale
  owner/entry/history captures. The entry lifecycle checks below cover clear/Undo fresh order, rejected/replayed
  envelopes and live-slot contention. They do not establish every state writer or the terminal graph obligation.
  [Filtered lists](../../../../docs/filtered-lists.md) retains ownership of filter-plan numeric budgets.

### Command envelope

- Touches: Every library `runCommand`. An attempt starts a serializable transaction, sets the lock timeout and the statement timeout, reads time with `transaction_timestamp()` and no relation, runs authorization, and probes at most one `core.receipt` by `(partition_no, principal_kind, principal_id, command_kind, idempotency_key)`. The fence is one statement. It updates one `core.partition` primary key, inserts one `core.outbox` row per event, zero or one `editorial.write_basis`, and zero or one `core.receipt`. Library bodies emit one event, or two when a public Collection also emits `listing.changed` or an in-progress entry also follows. A matching receipt commits and skips the body and the fence. Listing sync supplies no receipt, write basis or authorization callback; source versions provide its replay ordering. Own-account, trusted-account and Collection commands set a 5 second deadline. Listing sync shares one 2 second deadline across command and operational attempts. Contention retries are deadline-dependent, not a fixed count.
- Bound: Here `k` is 1 or 2. Per attempt `R` is `O(1+k)`, `B` is `O((1+k) L(N))`, and `S` is `O(1)`. Replay omits the body and the fence writes.
- Growth check: `test/library/collections.test.ts`: `create cost stays constant as unrelated collections grow`. That check classifies the whole command, envelope included, as logarithmic rows and blocks and constant statements while unrelated Collections grow at 1, 8 and 64. It does not vary `k` or the deadline.

### Authorization

- Touches: `ownAccount` reads one `access.account` primary key and checks kind, active state, fence, authentication epoch and the request scope in memory. `trustedAccount` reads the same account row for `library:account-command` and does not consult a caller scope list. Collection create adds `parentCreationAuthorization` for `collection:create` on the curator account. That validation reads the account again, and one initialization statement writes access rows. The standing-grant list is empty. The statement inserts one `access.resource_initialization` row and one owner grant `library.collection.owner`. Collection update, delete and member commands use `resourceAuthorization` for `collection:update` or `collection:delete`. Prepare reads the Collection primary key through `visibleCollection` on another connection and runs the Access check. The command transaction then authorizes in memory. A private Collection is hidden from anyone who is not its curator. Entry, copy, follow, progress and published-log commands authorize by the account row and scope, not by a per-row grant. Several also call `readAccount` once before the command. Subject, Collection and Realm reads use `subject:read`, `collection:read` and `realm:read`. Listing sync passes no authorization callback. The permission-check shape is the Access cost in `src/access/README.md`. A subject resolve also uses the semantic read in `src/semantic/README.md`. This section does not re-derive those probes.
- Bound: Each account or Collection anchor point is `R` `O(1)`, `B` `O(L(N))` and `S` `O(1)`, plus the Access preparation and permission-check bounds for that invocation. Initialization is one statement and two result rows. The temporal owner-grant exclusion check is not a B-tree `L(N)` probe.
- Growth check: `test/library/collections.test.ts`: `create cost stays constant as unrelated collections grow`. The whole command includes own-account authorization and does not isolate Access probes. `test/library/subject-anchor.test.ts`: `subject anchoring has constant resolve cost and input-bounded page cost as unrelated subjects grow`. Resolve rows and statements stay constant and blocks stay logarithmic. Page cost grows with the input id count.

### Create Collection

- Touches: The curator's partition. Inside the command, parent-creation prepare runs on the writer pool, then one Collection insert, one creation-proof primary-key read that includes `xmin`, and one initialization statement. A public Collection emits `collection.updated` and `listing.changed`. Any other visibility emits only `collection.updated`. Both events use the Collection id as `subject`.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 3, plus parent-creation Access checks, own-account authorization and the envelope. The GiST exclusion check on the owner grant is not included in that block bound.
- Growth check: `test/library/collections.test.ts`: `create cost stays constant as unrelated collections grow`. Whole-command rows and blocks are logarithmic and statements are constant as unrelated Collections grow. The check does not separate the body from the envelope.

### Collection metadata history

Curators can page a bounded, owner-only journal for the revisioned metadata fields `title`, `description`, `visibility`,
`presentationKind` and `coverMediaId`. Each row is written in the same native transaction as its successful metadata
revision; exact replays, conflicts, no-op field writes and rolled-back commands add no row. Collection creation sets a
complete baseline at revision 1 without inventing a change from a nonexistent Collection. Reviewed archive recovery
creates through the ordinary Collection command, so its baseline uses the same current account and transaction.

Decision: retain at most 128 metadata changes per Collection, page 25 at a time, report new post-install Collections as complete until pruning, pre-install Collections as unknown, and pruned history as partial.

The keyset reader is capped at 50 returned changes and binds cursors to the Collection revision, current curator and
viewer authentication epoch. Every page and addressed revision requires the current native `collection:update`
capability, an active unfenced curator account and current Collection ownership. A public or unlisted Collection has
no public history route. The response carries the current Collection and account-lifetime basis; `review` is allowed
and `reapply` is unavailable. It never turns a past visibility into current publication consent.

Addressed review returns exact recorded before/after values for those five fields. The transaction identifier is not
disclosed, and recorded command time remains distinct from source/import timestamps. Historical cover IDs are only
returned with a current Media cover disclosure; deleted, withheld or unavailable media is represented as unavailable.
The reader releases the Library connection before Media observations, then rechecks the owner, account lifetime,
Collection revision and selected journal row. Curator change deletes the former curator's rows on the next metadata
write and starts unknown coverage for the new owner. Account erasure and terminal Collection cleanup delete the head
and its bounded rows; ordinary deletion keeps history only inside the existing restore window.

Collection `update` writes, explicit curated publication and dynamic output publication record their actual
visibility transitions. Archive recovery's metadata baseline uses `insertCollection`; saved-rule edits and membership
or ordering revisions remain outside this finite metadata journal. The page query returns at most 51 rows including
its sentinel and reserves a scan of the full 128-entry retained set because the primary key does not include the
current-curator predicate. `collection-history-bounds.ts` binds the exact SQL, original operands and schema-bounded
projections for history state, first/next page, exact detail, initialization and capture. Capture composes owner
reconciliation, both metadata snapshots, one transition append, the 129-entry prune probe and conditional
partial-coverage update. Append prunes one indexed oldest row after the 129th retained change; terminal cleanup
removes 25 rows per transaction. An addressed comparison observes at most two distinct historical Media references and performs a final
native owner/lifetime/revision check after those observations. Growth evidence must vary Collections, changes and
historical Media independently at 64, 512 and 4096, and count every participating database/Access pool, negative
foreign observations, bytes, retries and cleanup; this source contract is not that runtime measurement.
`test/library/collection-metadata-history-growth.test.ts` authors independent Collection, journal, historical Media
and bounded-cleanup cases with constant rows/statements, logarithmic blocks, fixed request/response bytes and backend
attribution; its execution remains with the controller's protected native growth gate.

### Update Collection

- Touches: One active Collection primary-key read and one compare-and-swap primary-key update of title, description or visibility. `listing.changed` is emitted only when active-and-public listed-ness changes. The event subject is the Collection id. Members are not rewritten.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus Collection authorization and the envelope. Independent of `M`.
- Growth check: `test/library/collections.test.ts`: `update cost stays constant as unrelated collections grow`. Whole-command rows and blocks are logarithmic and statements are constant at unrelated scales 1, 8 and 64.

### Delete Collection

- Touches: One active Collection primary-key read and one tombstone primary-key update. Members remain. `listing.changed` is emitted only when the Collection was actively public. The event subject is the Collection id. This command does not delete pair rows.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus `collection:delete` authorization and the envelope. No member fanout in this command.
- Growth check: `test/library/growth-collections.test.ts`: `Delete Collection has constant rows and statements as collections and its members grow`. Whole-operation rows and statements are constant and blocks logarithmic at scales 1, 4 and 16, including authorization and the command envelope. Other accounts' and the curator's own other Collections and members, Access rows, receipts, outbox and write-basis rows grow by 500 x scale per partition; each probe Collection has 250 x scale members (250, 1000 and 4000). Every run uses a fresh probe and idempotency key.

### Add member

- Touches: Subject resolution, Access preparation, current authorization, receipts, the exact Collection/member
  points, at most two indexed live neighbours, a local window of at most 128 resting occurrences, structure-journal
  append and the original partition/outbox fences. The insert changes count/revision/source generation; local
  respacing additionally changes order epoch. A failed window rolls back with no receipt, then a separately
  authorized repair-begin command commits an intent and returns `503` for the unapplied add.
- Bound: the `collection-order-bounds.ts` add/move actor-command ceiling, independent of membership and unrelated
  History; History writes are absent because these kinds are unregistered. One selected occurrence for ordinary
  add/move and at most 100 for transfer. Refusal uses the same finite points/window, never owner enumeration.
- Growth check: Existing fitting-key, CAS/privacy/Undo and subject-anchor tests remain relevant. The maintained
  `test/library/collection-order.test.ts` outcome adds a native HTTP attempt beyond 5,000, interrupted dense-gap
  repair, default worker continuation, preserved identity/Undo evidence, a successful retry, and nine-axis
  comparison at unrelated scales 64/512/4096. Native receiving remains with the controller.

### Move member

- Touches: Exact live occurrence read, indexed neighbours and the same Access/receipt/window terms as add, without
  a Subject disclosure. The moved row is updated by its full point key after any resting-window rekey; it is never
  found by listing members. Parent source generation/revision advance with the move; local rekeying advances order
  epoch.
- Bound: the shared add/move actor-command ceiling, independent of Collection size. A captured repair rejects
  structural writes by one exact owner barrier; the original move remains unapplied until retried.
- Growth check: Retain the existing fitting-key move, privacy, CAS, duplicate occurrence and Undo tests. The Collection
  order outcome includes a move beyond the former admission boundary and the same nine-axis comparison. Native proof
  is deferred.

### Durable Collection order repair and cleanup

Decision: the Library owns complete nine-axis actor-command declarations for add/move and repair begin, and fixed page/outbox declarations, at their existing call sites; the declarations describe bounded work and do not create dispatch or reservation authority. Pin with one static nine-axis independence test at 64/512/4096 plus existing unsafe-declaration coverage; no new Search stories.

- Touches: One immutable repair capture/progress row, one exact parent/account fence and at most 128 examined original
  raw occurrences per transaction. Output updates are point CAS operations. Parent order/source fences, invalidation
  and the next stable work intent commit atomically. Terminal cleanup deletes one capture; parent erasure cascades
  only that fixed-size control row.
- Bound: O(128 log N + log M) work and bounded keys/memory per step; O(M log N) total maintenance and O(M/128) durable
  pages, plus one finite terminal cleanup page. Deleted rows pay the same examined-frontier budget and retain identity.
  Structural barriers prevent an unbounded invalidate/restart loop. No `generateNKeysBetween` call receives `M`.
- Declaration: `collection-order-bounds.ts` shares each caller's exact SQL literal and prices the raw 128-row window,
  active point writes, 32-byte generated keys, 48-byte stored keys, trigger lifecycle reads, parent/repair locks,
  account share, time and transaction controls, event fence, result bytes, retries, and durable continuation locator.
  Deleted rows remain in `candidateKeys` and `nativeRows` even when no ordinal is rewritten. An exact 128-row result
  always takes another charged query to observe exhaustion. No deferred unique-constraint statement or per-occurrence
  History event runs during this repair.
- Composition: the original HTTP add/move stays on its actor-authorized `runCommand`; a dense edit rolls back with no
  success receipt, then the catch path issues a distinct currently authorized begin command and returns
  dependency-unavailable without acknowledging the edit. After repair, the same body/key is deliberately retried
  through ordinary deduplication. Pages run one `runCommand` attempt per existing DBOS attempt. Each page commits its
  exact next locator and event through the existing outbox fence; the production effect then calls the existing DBOS
  client with the same workflow name, maintenance queue, repair/step identity and return-existing behavior. The
  continuation request is accounted once outside page SQL and event-fence work.
- Binding: local wrappers surround add/move, begin, page and enqueue at their existing execution owners. They preserve
  authorization, absolute deadlines, attempts, transaction and client identity; they do not create admission or
  funding. Failed edit plus begin is one composed HTTP journey; the later retry is a separate add/move.
- Admission boundary: `runCommand` still has no public whole-command Bound admission port. These descriptors do not
  reserve Source work or fund a dispatch. Whole-command native admission remains deferred.
- Growth check: Existing work/Source staleness and privacy assertions remain required for controller proof. The
  Collection order suite compares all nine add/move/begin axes at unrelated scales 64/512/4096. Native receiving
  remains deferred to the controller.

### Note member

- Touches: One active Collection read, one member primary-key note update, and one Collection touch. The note is at most 1000 characters. The event subject is the Collection id. Listing rows are unchanged.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 3, plus authorization and the envelope.
- Growth check: `test/library/growth-collections.test.ts`: `Note member has constant rows and statements as collections and its Collection's members grow`. Whole-operation rows and statements are constant and blocks logarithmic at scales 1, 4 and 16, including authorization and the command envelope. Other accounts' and the curator's own other Collections and members, Access rows, receipts, outbox and write-basis rows grow by 500 x scale per partition; each probe Collection has 250 x scale members (250, 1000 and 4000). Every run uses a fresh probe and idempotency key.

### Remove member

- Touches: One active Collection read and one statement that deletes the member primary key and decrements `member_count`. The event subject is the Collection id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus authorization and the envelope.
- Growth check: `test/library/growth-collections.test.ts`: `Remove member has constant rows and statements as collections and its Collection's members grow`. Whole-operation rows and statements are constant and blocks logarithmic at scales 1, 4 and 16, including authorization and the command envelope. Other accounts' and the curator's own other Collections and members, Access rows, receipts, outbox and write-basis rows grow by 500 x scale per partition; each probe Collection has 250 x scale members (250, 1000 and 4000). Every run uses a fresh probe and idempotency key.

### Collection read

Decision: Every Collection checkout, source snapshot, public-generation read, maintained count and pair seek shares
the original visit deadline; uncertain transaction clients are discarded without post-expiry rollback.

- Touches: `collection:read`, with public eligibility. Eligibility reads the Collection primary key once into a sink, and the load does not read it again when that sink has seen the row. A repeatable-read transaction may also read the viewer account. Public and unlisted rows are returned. A private row is returned only to a live grant-capable curator.
- Bound: The Collection point is `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the account read when the viewer is an account, the Access check, and begin and commit.
- Growth check: `test/library/growth-collections.test.ts`: `Collection read has constant rows and statements as collections and its members grow`. Whole-operation rows and statements are constant and blocks logarithmic at scales 1, 4 and 16, including authorization. Other accounts' and the curator's own other Collections and members, Access rows, receipts, outbox and write-basis rows grow by 500 x scale per partition; each probe Collection has 250 x scale members (250, 1000 and 4000). Every run uses a fresh probe.

### Public Collection discovery summaries

Decision: Both public-discovery snapshots carry the original request deadline through checkout, BEGIN, queries,
COMMIT and cleanup; uncertain clients are discarded without post-expiry rollback.

`readPublicCollectionDiscoverySummaries(dependencies, ids, context)` is the native hydration producer for Search
candidates. Its adapter entry owns request/context/dependency/result types; the serializable card summary lives at
the Library contract entry for Content and Client consumers. Content and Web must obtain a ready
native card before displaying a Collection. It has no candidate-source import or dependency. See the precise
[consumer union and omission contract](../../../../docs/dynamic-collections.md#native-public-discovery-card-hydration).

The optional fourth `query` argument adds private Search operands to the same two-snapshot hydration: explicit
presentation kind, canonical curator account ID, exact Subject membership, public follow popularity and sort
choice. Ready returns `summaries`, aligned `operands`, and an opaque `queryObservation`; public cards remain the
disclosed card projection and do not expose counts or query state. Curator identity is included only when the
existing anonymous Account disclosure reader admits it; deidentified and withheld remain distinct. A requested
Subject uses current disclosure plus exact native membership, not the four-row preview.

- Input: at most 100 full routed Collection keys in one explicit partition, explicit actor and deadline;
  optional borrowed native time. Validation precedes I/O; duplicate-inclusive limit, deduplicated work and
  first-requested output order preserve full identity. Bad requests throw `RangeError`.
- Native reads: two fresh snapshots each read one partition point, one full-key Collection/curator batch,
  one bounded Access decision batch and one selected-output authority batch. The output batch reuses the
  exact native `collection-source-output-head.sql` formula through correlated full-key probes. Header revisions,
  source generations, incarnation, lifecycle evidence, presentation and publication/member fences are compared.
  A requested Subject adds at most two indexed `EXISTS` probes over curated membership or the exact selected
  public generation; it never materializes all members. Popularity adds one bounded aggregate batch and the
  existing root health/currentness observation. Access preparation is repeated outside owner checkout; native
  media reads run between the snapshots.
- Disclosure: only active public, currently authorized rows. Missing, denied, private, unlisted and removed
  candidates are omitted. Final withdrawal wins. A changed still-eligible observation withholds the batch;
  output, retention or lifecycle uncertainty returns explicit unavailable rather than a successful empty list.
  Access/partition/deadline failures have discriminated unavailable reasons; unrelated errors propagate.
- Public metadata: ordinary curated presentation and occurrence count; dynamic presentation only with the actual
  selected completed output A, including while B builds. No saved rule, private count, working population,
- private curator identity or custody data. Search operands carry explicit `presentationKind` (`mixed` or
  `{kind:'owner', id}`), currently disclosed curator, optional exact Subject match, optional public follower
  total as decimal text, and nullable recency tuple `(updatedAtEpochMicros, route, id)`. Curated recency is exact
  SQL decimal-text Unix microseconds from committed Collection header `updated_at`; dynamic recency remains null
  because the selected-publication owner currently supplies no committed timestamp. De-identified curated
  retention is native; dynamic terminal output without native retention proof stays unavailable. Full IDs link
  to `/collections/<id>`.
- Ownership and bound: all owned connections and minted read times are released on every path; caller times
  are borrowed. Rows and bytes are `O(K)` and blocks `O(K log N)` for `K <= 100`; the number of Library batch
  statements is constant. Optional cover work is bounded by the supplied keys and the existing Content producer.
  No catalogue scan, ordinary full-read fanout, rule evaluation, preparation or publication occurs.
- Focused native scenarios: `test/library/collection-discovery-summaries.test.ts` covers current metadata,
  full-key validation, duplicate handling, hidden/missing/removed candidates, completed A with pending B,
  absent native output, Access denial, terminal lifecycle change, withdrawal and final revision changes.

### Collection comparison context and private follow discovery

Decision: public cards show at most three admitted members from the first four native occurrences, with separate
partial/truncated flags; missing native projection withholds the preview, and private follow advice stays outside cards.

`collection-discovery-context.ts` batches anonymous curator summaries and member summaries after releasing Library
checkouts. It uses current Account disclosure and exact active handles; a retained null curator is deidentified,
never a cached label. Curated occurrences preserve `(ordinal_key, member_id)`, duplicates and `orderEpoch`;
dynamic previews read only the already selected published generation in native Subject order. They never evaluate
saved rules. Empty, no disclosed members, partial, truncated and unavailable have distinct representations. Public
`memberCount` counts anonymously readable occurrences when the entire curated list fits in the four-row probe.
Larger lists and incomplete authority yield null. Truncation requires a fourth admitted preview member.
Subject previews retain their Type, Types and localized label. Other targets carry only their public family, ID,
title and optional Post thread ID. Nested Collections supply a title without recursive expansion.
The card includes native `sourceGeneration`, independent of presentation and viewer state. Final membership and header
signatures, repeated curator and resource summaries and Semantic currentness protect publication against source changes.

Cost: for K <= 100 keys in one partition, each of two native rounds adds at most two lateral statements, each using
full `(route, collection_id)` keys and LIMIT 4 on the existing ordered membership/output indexes. At most 4K raw keys
are examined per round; no hidden-prefix refill occurs. Foreign fanout is <= K curator IDs in one bounded producer
call and <= 4K distinct member targets across Semantic and the public resource reader, batched separately
in groups of at most 100 and checked again before disclosure. Query filters add at most one Subject and one curator. Cover
work retains its existing bound. Each context is <= 4096 serialized UTF-8 bytes; oversized optional previews become
unavailable. Labels are <=160 code units, Types <=32 with <=256 code units each. Thus added public context is <=409600
bytes per native batch, before the existing aggregate transport ceiling. No Library connection spans a foreign read.

Collection structure-history routes retain the current operation IDs `collection.structure_history_list` and `collection.structure_history_compare`, following the mounted request catalogue's `<resource>.<verb>` grammar.

`follow-discovery.ts` is the reusable private read seam for Search and Realm entry. Input is <=100 unique admitted
`{ targetId, targetType: subject|collection|realm, source }` tuples, not index hints. It derives the home only from the explicit
Account actor and returns signed-out, unavailable or current account/partition/rows with exact follow/unfollow advice.
Two fresh home snapshots recheck active actor kind, fencing, authn epoch and partition incarnation.
Each snapshot uses one exact Access query to observe the account and its routed home together.
The empty native overlay makes two authority queries across its two snapshots, down from four separate reads.
For nonempty input, each snapshot evaluates current own-account Access for the offered write directions and
seeks <=100 complete `(route, account_id, target_id)` keys. Reading one's own follow state uses the authenticated-account
contract without a read scope. Empty input still rechecks the account and home twice and returns the same empty
overlay. Each empty snapshot omits action preparation, the authorization clock and the edge query.
Source is <=1024 characters; envelopes exceeding 32768 UTF-8 bytes become
unavailable. Advice is separate from the existing idempotent follow/unfollow commands, which still
reauthorize native actor retirement and target readability. Other consumers must supply their own current target source.
Deadline decision: each Follow snapshot uses one deadline-bounded repeatable-read, read-only connection. Late checkout
sends no SQL; uncertain native I/O discards its client, and cleanup shares the original deadline.

### Curator list

- Touches: Public-view admission with the live curator exception; owner management requires full view. Logical builtins precede stored rows. The repeatable-read page reads its partition and selects the specialized public or curator statement, each with two indexed LIMIT arms of at most `remaining + 1`. Microsecond timestamp/UUID, builtin phase, operation, curator, full-view/management and epoch remain cursor-bound. Presentation and previews release their homes before foreign reads. Final parent authorization, curator/public-view and partition observations follow mounted FULL hydration.
- Bound: Rows/statements `O(s)`, blocks `O((s + 1) L(N))` including terminal parent points, public default 20/maximum 100. Immutable SQL declarations in `collection-directory-bounds.ts` retain both candidate arms and sentinels. Preview batches retain at most 20 parents, 100 raw originals and three displayed members; deleted/duplicate originals consume quota. Preparation is a no-op. These leaves do not replace the enclosing nested-producer composition; see [performance bounds](performance-contract.md#collection-directory-and-preview-sql).
- Growth check: `test/library/growth-curator-list.test.ts`: `a curator's public Collection page examines a constant number of rows as the curator's private, unlisted and deleted Collections grow`; `test/library/growth-curator-list.test.ts`: `a curator's own full Collection page examines a constant number of rows as the curator's deleted Collections grow`. Set-based seeding grows one curator's Collections at scales `[64, 256, 1024]`, one quarter each public, unlisted, private and deleted. `checkGrowth` measures the public first and cursor pages as another account and the curator's full first page, all at limit 20 with the default warm-up, constant rows and statements, and logarithmic blocks.

### Account public Collections

- Touches: The same directory lifecycle, always selecting the public index, including for the curator. A hidden account view retains its live curator exception; others receive an empty directory without a page read. FULL adds current public curator summaries before terminal parent and partition checks.
- Bound: Rows/statements `O(s)`, blocks `O((s + 1) L(N))`, independent of private, unlisted, deleted and unrelated Collections.
- Growth check: `test/library/growth-curator-list.test.ts`: `a curator's public Collection page examines a constant number of rows as the curator's private, unlisted and deleted Collections grow` measures this public first and cursor page statement at limit 20 and scales `[64, 256, 1024]`, with constant rows and statements and logarithmic blocks. The added account probe is covered by `test/access/growth-account-public-views.test.ts`: `public view flags for 20 accounts across 4 partitions stay bounded as accounts grow`, at scales `[256, 1024, 4096]` with constant rows and statements and logarithmic blocks.

### Members page

- Touches: The Collection load, then one ordinal keyset on `collection_member` ordered by `ordinal_key`, `member_id`, fetching `s + 1` rows. The unique key is `(route, collection_id, ordinal_key)`. The cursor carries `orderEpoch + 1`. The native owner readers resolve at most `s` typed resources. Withheld rows are absent from shared views. The curator can manage an unavailable placement. The extra row only decides the next cursor. FULL display resolves each distinct returned subject id, deduplicated by `ViewReader`: each live resolve includes a pre-wait identity/authorization snapshot, projection freshness probes, fresh Access preparation outside Source RR, and a fresh final authorized Source recheck. An authorized redirect adds one original preflight before the survivor is independently resolved. These points occur per distinct resolved id, not once per page; all SQL, control and catalog statements remain counted.
- Bound: The member statement is `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1, plus the Collection load and up to `s` subject resolves. Those resolves cost linear rows, blocks and statements in the id count.
- Growth check: `test/library/collection-reads.test.ts`: `reads keep the same statement count as unrelated Collections, members and pairs grow` uses limit 1 and compares statements. `test/library/collection-store.test.ts`: `member page, insert and neighbour read have constant row and statement cost at three scales` keeps a limit-1 member page, one insert and one neighbour read at constant rows and statements and logarithmic blocks, against unrelated Collections. `test/library/subject-anchor.test.ts`: `subject anchoring has constant resolve cost and input-bounded page cost as unrelated subjects grow`.

### Subject page

- Touches: Subject resolution, maintained count, partition and immutable pair seek with `s + 1`; Collection and curator public-view reads for each considered pair, including repeated curators. Missing/nonpublic positive pairs are unavailable. Withheld curators do not alter count or multiplicity; continuation advances from the last considered pair without refill. FULL hydration precedes terminal Subject, considered Collection/disclosure and partition observations under the original deadline.
- Bound: Two Subject resolutions, two partition points, one count point, one pair page and `O(s)` repeated Collection/public-view points. Rows/statements `O(s)`, blocks `O((s + 1) L(N))` including repeated Collection and curator points. HTTP default 20/maximum 100 remains independent of helper capacity 5000. Count/page observations are separate. Decision: keep mounted FULL hydration inside reader currentness; missing partition evidence is unavailable even on a short first directory or Subject page. Healthy empty and hidden/unknown Subject 404 remain distinct.
- Growth check: `test/library/collection-reads.test.ts`: `reads keep the same statement count as unrelated Collections, members and pairs grow` calls the subject page at limit 1 and compares statements. `test/library/subject-anchor.test.ts`: `subject anchoring has constant resolve cost and input-bounded page cost as unrelated subjects grow`.

### Entry put

- Touches: One subject resolve, then own-account `library_entry:update`. A missing revision inserts one `entry`
  primary key. A supplied revision compare-and-swaps that primary key. A successful revisioned write to a legacy
  NULL-incarnation row stamps a fresh incarnation in that transaction and returns it; its caller-supplied body and
  digest remain unchanged. A fresh profiled create may commit one `library.type-preparation.create` receipt and
  one `library.type-preparation.revalidate` receipt before the entry receipt; revalidation emits no event, and exact
  replay repeats neither preparation effect. State `in_progress` also runs one follow upsert in the same command
  and may emit a second event. The event subject is the account id.
- Bound: Constant exact-key rows and statements, logarithmic index blocks, including the native profile,
  owner sequence, fact hooks and command envelope. Revisioned writes add one locked current entry point before
  their existing state CAS. In-progress writes retain their existing follow upsert/event envelope.
- Growth check: `test/library/entry-incarnation-precondition-growth.test.ts` measures complete success, missing/wrong
  guard rejection, replacement ABA and exact historical replay at 64/512/4096 unrelated live/retained/receipt histories,
  including native physical/control work. It uses cost-folded plan evidence to stay inside the fixed 32 MiB capture
  budget without changing measured rows, blocks, statements or backends. `entries.test.ts` keeps the existing
  statement-count regression. Each scale unit adds one retained entry from a fresh native account on a shared
  subject and one live entry for the same owner on a unique subject; this preserves the growing account, archive,
  live-entry and receipt populations. Shared native actors refresh every sixteen units to keep the long fixture
  inside Access's admitted identity freshness window, without redundant delete/refill rounds.

### Retained entry clear

- Touches: Native actor admission and personal-library gate before owner checkout, current owner share/authorization
  before receipt, one exact live PK/CAS, optional legacy NULL-incarnation stamp, one retained snapshot/due-index
  insert, one owner sequence allocation, native fact hooks and one deletion event/envelope. Exact replay skips the body.
- Bound: Constant keyed rows/statements; logarithmic live, archive, counter and receipt index blocks. Clearing needs
  no source or active-definition lookup. Copies, sessions, labels and follows remain independent.
- Growth check: `test/library/entry-retained-delete-growth.test.ts` captures whole admitted commands, rejection and
  replay at 256/1024/4096 native live/archive, account/counter/source and immutable-definition populations.

### Original entry restore preparation

- Touches: Native admission/gate, one addressed archive in a short owner read-only RR, then immutable original pin
  and original/terminal source authorization after owner release. Fresh errors are deferred past current-authorized
  exact receipt lookup; owner admission failures are immediate. Historical unmapped legacy facts carry no reference.
- Bound: Constant indexed archive and immutable-meaning points plus the bounded Semantic source resolver. No history,
  active-profile lookup or nested owner checkout. Native T and the caller's finite deadline bind each attempt.
- Growth check: `test/library/entry-restore-preparation-growth.test.ts` charges all pools for ready, rejected, denied
  and replayed preparations at 256/1024/4096 native populations, including denial before private archive reads.

### Exact entry Undo and HTTP

- Touches: Preparation and normal owner/receipt boundary, one locked exact archive witness with native SQL expiry,
  empty-live-PK insertion and addressed consumption, one new owner sequence/stamp, existing fact hooks and one update
  event/envelope. Original fields remain in native INSERT SELECT; no old meaning is revalidated against active definitions.
- Bound: Constant keyed rows/statements, logarithmic live/archive/counter/receipt blocks; strict original 720-hour
  retention. HTTP formats safe entry DTOs and receipt-bound deletion headers without database work.
- Growth check: `test/library/entry-restore-growth.test.ts` charges successful, occupied/stale/expired/missing/foreign,
  owner-denied and replayed commands at 256/1024/4096 native populations; it also covers concurrent arbitration and
  sequence commit/replay/rollback. `entry-undo-http.test.ts` proves the real caller and published contract. Automatic
  due delivery and complete library deletion-driver coverage remain separate.

### Scheduled maintenance across sparse routes

Bulk expiry seeks the next populated route in the operation index. Entry incarnation cutover, annotation correction
retention, label consolidation retention and personal label retention seek the next populated partition through
their native route-leading indexes. Label retention seeks tombstones in both the label and assignment indexes.
An empty source takes one durable step. Each occupied page applies its existing custody, eligibility and expiry
checks. A retained local cursor resumes in its original partition. Rows arriving behind the frontier are eligible
on the next scheduled sweep. A segment checkpoints at most 100 pages.

### Automatic retained entry collection

`entry-due-work.ts` registers the default Library worker's UTC ten-minute retention schedule. Each sweep
captures one cutoff and walks the native due index with the original timestamp/route/account/deletion cursor.
A page admits at most 100 seeks and 100 partition probes; a segment checkpoints at most 100 pages before
enqueueing its deterministic continuation. Fenced or moved partitions remain for a fresh sweep.

Discovery checkout, metadata, key seeks and exact purge commands share one finite page deadline. Discovery
checks expiry after checkout and before committing a read frontier, and reduces the key seek's SQL timeout
by time spent probing partition metadata. A failed page retains its prior durable frontier; already committed
purges remain safe to rediscover. `entry-due-command.ts` rechecks the exact original deadline and archive under
the command fence before receipt replay, and removes only the addressed deletion episode. This mechanical
maintenance does not require an active owner or grant access to a live replacement entry.

### Rich personal entry

- Owner-only DTO: `GET /v1/libraryEntries/{subjectId}/personal`; note/priority CAS: `PUT /v1/libraryEntries/{subjectId}/annotations`; reviewed source admission/correction: `POST`/`PATCH /v1/libraryEntries/{subjectId}/sourceObservations`. All private reads and write responses are `no-store`.
- Annotation revision and each provider/record observation revision are independent. Notes are at most 4,096 UTF-8 bytes; priority is 1–100. Source observations are limited to 32 per Subject, provider keys to 64 ASCII identifier characters, record IDs to 192 UTF-8 bytes, unknown privacy tokens to 192 UTF-8 bytes and source timestamp strings to 64 UTF-8 bytes. Timestamp values preserve lexical precision and zone knowledge; bounded uninterpreted timestamp tokens remain reviewable.
- Annotation-only and provenance-only facts use the existing `entry` owner support family with no state pin. Everything sees nonempty annotations and retained reviewed observations; State Collections still use only accepted explicit state pins. Source privacy cannot grant public disclosure. Terminal account fact pages delete the parent and cascade every source observation.
- Focused cases are `test/library/entry-personal.test.ts` and the retained-value extension in `test/library/account-fact-purge.test.ts`. Broader Everything/Web acceptance remains controller-deferred.

### Entry read

- Touches: A repeatable-read snapshot, one account admit, and one `entry` primary key. A missing or foreign row is not found. There is no write.
- Decision: Private entry and source-observation reads carry one visit deadline through canonical Subject resolution and the snapshot; expired or uncertain native work is discarded without queuing rollback behind it.
- Deadline transitions: `test/library/entry-personal-read-connection.test.ts` covers late checkout, blocked `BEGIN`/read/`COMMIT`, rollback failure, and the next visit.
- Bound: The entry point is `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the account read and begin and commit.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Entry read has constant rows and statements as entries grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's entries, other accounts' entries in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale.

### Entry page

- Touches: A snapshot, an account admit, a partition-epoch read, and one keyset. The unfiltered order uses `entry_account_updated` on `(route, account_id, updated_at, subject_id)`. A state filter uses `entry_account_state`. Two `LIMIT` branches fetch at most `s + 1` rows, `s` at most 100. The cursor is bound to the account and the selected state.
- Bound: `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1 for the page, plus the admit and the partition read.
- Growth check: `test/library/entries.test.ts`: `put, delete and list statement counts stay equal at three scales of unrelated account entries` lists with limit 20 and compares statements at 1, 8 and 64. `test/library/entry-store.test.ts`: `entry write, entry page and copy page touch the same rows and statements at three scales` pages entries with limit 1 at scales 1, 4 and 16 with 500 x scale seeded rows per relation (500, 2,000 and 8,000), with no planner setting: one statement, constant rows, logarithmic blocks and no sequential scan. `test/library/page-growth.test.ts` measures the HTTP page at a fixed limit and deep cursor through native Access at 1, 8 and 64 across the documented history axes.
- Measurement choice: Grow the same owner's entries, sessions and follows separately, then grow entries, sessions and follows for other owners together.

### Private label point, catalogue and assignment reads

- Touches: Each selection locks the current account row, reads its actor state, authentication floor and fence, and reads the account's home state, epoch and position in that repeatable-read snapshot. The label point or bounded page uses those same admitted facts. Valid missing points and empty pages remain admitted results.
- Bound: `labelReadAdmissionWork` prices transaction controls, account-share/current-state reads and the home point read for both initial selection and final admission. Mounted assignment pages run a separate read-committed admission after all FULL enrichment, require the selected home epoch to remain current and retain the request deadline; the selection connection and account lock are already released before enrichment. Catalogue and assignment cursors remain bound to query, position and home epoch, with the existing 1..100 page limit.

### Bulk preparation, confirmation, summary and outcomes

- Touches: admitted Source/filter/identity/foreign dependencies, complete selection/occurrence capture, exact target
  commands/receipts/ACKs and native/shared retention. Summary reads one fixed header, never counts the manifest;
  outcomes use immutable operation ordinals. Child, duplicate, rejected, lookahead, empty, failed, repeated and
  rollback work stays in the composed cost. See the [inclusive bulk work contract](bulk-contract.md#inclusive-work).
- Bound: filtered capture requests at most 100 Members pages of 100 raw rows (10,000 candidates), refuses above 1,000
  distinct Subjects or 1,000 effects, and sums every existing per-page reservation/build/read/query/currentness cost,
  descriptor check, occurrence expansion and manifest write. The per-page ceiling is not a whole-operation
  measurement. Confirmation touches one authorized operation root and outbox event; the default worker handles at
  most 100 manifest rows per step and ten steps per segment, including each target's existing native admission,
  receipt reconciliation and acknowledgement. Result pages remain at most 20 rows plus lookahead; cleanup remains
  indexed and bounded to 100 child rows per command. These static bounds do not replace the original growth or
  custody measurements.
  Real `pageBulkOutcomes` uses the independently authorized caller's source RR client and exact operation-owner
  proof: one `bulk_target_pkey` or exact-state `bulk_target_state` seek, route/operation/account predicates, at most
  21 fetched/20 emitted rows and last-emitted continuation only with lookahead. State is current at that snapshot;
  the outer reader owns encrypted bound cursors/private not-found. Receipt reconciliation uses exact keys and
  counters change once per unique transition. Respacing retains its ordinary admitted cost. Cleanup is indexed,
  at most 100 charged child keys/page; outstanding-operation/byte admission and unknown receipt disposition remain
  prerequisites. A TTL/preparation quota is no aggregate manifest-byte bound.
- Growth check: existing `test/library/growth-bulk-outcome-page.test.ts`,
  `outcome pages have bounded rows and statements as operation targets grow`, covers first/deep pages in both pager
  branches as targets/nonmatching states/other operations/owners grow, with bounded rows/statements, logarithmic
  blocks and no sequential scan/planner settings. The original `specs/library-bulk-outcomes.test.ts` titles
  `progress is bounded truthful and outcome pagination does not repeat or expose the manifest on summary` and
  `growth axes retain indexed admission replay summary and fixed outcome pages without manifest recounts` remain
  deferred acceptance obligations. Filtered query capture and confirmation have focused retained scenarios, while
  the original native 64/512/4096 growth, authority, PoolAccess ABA, complete shared/native cost and custody
  acceptance remain with their original receiver. Existing test source is not measured full-product evidence.

### Session start

- Touches: Per-attempt trusted preparation calls `readLibraryProfileSource` for the original and optional version
  subject at native T, releasing each source/Global connection before owner checkout. It charges account admission,
  subject resolution, native Access, anchored source/partition reads, primary type and active immutable release
  lookup. Owner authorization and exact receipt lookup precede fresh capability validation. The body ensures the
  exact owner/subject `progress_head`, inserts one pinned session, touches that head and raises an existing entry's
  activity. Entry absence does not create an entry. The event subject is the account id.
- Bound: Body `S` 4, `R` `O(1)`, `B` `O(L(N))`, plus preparation, authorization and the envelope. Session insertion
  and a changed entry each pay their own `fact_source_head` trigger upsert (one fixed owner point per changed row).
  All helper and nested trigger statements are charged; there is no owner/history walk or free metadata work.
- Growth check: `test/library/session-shelf-activity.test.ts` measures the actual prepared start/record/complete/
  start/abandon journey with `checkGrowth`, explicit `rule: series`, at 64/512/4096 unrelated same-owner sessions,
  heads and history rows. The capture includes Core, Access, source/profile, helpers and nested trigger SQL.

### Session record

The exclusive `{revision, clear: true}` record intent clears amount, locator, position and sparse units in the
existing owner-authorized, locked CAS transaction, appending `{clear:true}` to history. It retains the session,
pin, captured total, lifecycle dates/state and other personal facts; it needs no current profile or source.
Clearing a finished session preserves its lifecycle. Sparse clearing deletes only this exact session's keys,
bounded by the native 20000-key cap, with no history scan; this adds one indexed DELETE to the record body.

- Touches: Trusted preparation reads one owned session/pin in an owner snapshot, releases it, resolves the original
  immutable release and observes current subject/profile admission at the attempt's T. The body point-reads the
  immutable subject, ensures its head before the typed `(route, session_id)` `FOR UPDATE`, then rereads/CASes the
  session. It validates only incoming values against both original meaning and current admission. Stored total,
  start, units and history are never reinterpreted or repinned. NULL-pin rows retain the temporary explicit legacy
  parser. Optional unit remove/add statements each name at most 100 exact keys combined. Every accepted intent,
  including equal scalar/sparse no-net values, increments revision and appends one exact change row. Head/entry
  activity follows the successful write/history in the same transaction. Errors roll it all back; replay skips it.
- Bound: Scalar/cursor body `S` 8, `R` `O(1)`, `B` `O(L(N))`, plus preparation, authorization, envelope and one
  `fact_source_head` upsert per changed session/entry. Unit writes add at most two statements, `R` `O(u)` and
  `B` `O(u L(N))` for `u <= 100`. Neither sparse cardinality nor history is scanned. The 20000-key cap remains.
- Growth check: the native journey above measures all actual statements at 64/512/4096 background rows, with
  constant rows/statements and logarithmic indexed blocks. Existing legacy growth fixtures are not profile proof.

### Independent scalar measures

`POST /v1/progressSessions` retains its existing `mode`, `unit` and optional `total` primary fields and accepts up to
seven `additionalMeasures` only for `scalar_amount`. Each extra unit is admitted by the same subject's current
released profile, pinned with the session's accepting release/type, and checked for native structure `none` and
identity `none`. No unit conversion or alternate profile store is involved.

`GET /v1/progressSessions/:sessionId` projects the primary value and, for multi-measure sessions, a `measures` array
with separate `unit`, nullable decimal-string `amount` and `total` fields. The row's bounded `additional_measures`
JSON array is limited to seven entries; the primary continues to use the existing scalar columns. `presentation=FULL`
uses the accepted release for each label and current profile for each recording hint. It retains unknown/unavailable
meaning when required release evidence cannot be read.

The existing `:record` operation accepts `{revision,measureId,amount}` for an addressed unit. The same parent row CAS
serializes all measure edits; every accepted write appends one change intent and replays through the original command
receipt. `{revision,measureId,clear:true}` clears only that amount and retains its total and sibling values. The
existing `{revision,clear:true}` clears every recorded value and retains all totals and lifecycle facts. Unknown
measure IDs are invalid input; unsupported active profile meanings return `unsupported_library_profile`; stale parent
revisions return `conflict`.

Because every measure remains on its existing private session row, owner authorization, keyset pages, source-fence
triggers, profile migration ownership and terminal deletion remain on the current session path. The eight-value cap
bounds each returned projection. `test/library/progress-http.test.ts` covers create/read, independent correction,
clear, private isolation, stale revision and replay. No separate measure-store growth result is claimed.

### Independent scalar measure composition

Independent scalar measures retain their existing producer in `sessions.ts`, with exact historical presentation in
`progress-presentation.ts`. [Measure correction and recovery](../../../../docs/library-progress-measures.md)
owns the composed journey and inclusive source cost. `list-import-progress-adoption.ts` sequences selected measures
on the returned shared revision; last-write `transactionId` is not immutable occurrence identity. New effects pass
the reviewed profile binding to the native writer. Pending acknowledgements dispatch the original key/operands to
that writer before current readback and retain each admitted receipt independently. Current owner authority still
precedes receipt disclosure. Retired sessions retain values/pins internally and remain concealed on ordinary reads.
Focused scenarios are in `test/library/progress-measures.test.ts`; broad acceptance and growth remain deferred.

### Session complete

- Touches: One subject point read, head ensure, typed session lock, reread and CAS, then head touch and existing
  entry raise. Completion alone sets `completed_at` and completion evidence. No new profile value is supplied,
  so current profile absence does not prevent this lifecycle operation. No unit or history write occurs.
- Bound: Body `S` 7, `R` `O(1)`, `B` `O(L(N))`, plus authorization, envelope and the changed session/entry's
  fixed owner-head trigger upserts. Stored profile pin and user entry identity/revision/timestamps remain unchanged.
- Growth check: the same actual native three-scale journey includes completion, with every trigger charged.

### Canonical episode completion

[Canonical episode progress](../../../../docs/library-episode-progress.md) owns the exact native checklist contract,
limits, lifecycle and Web integration. Decision: canonical episode completions are a separate per-session fact set,
independent of scalar/manual progress; exact canonical IDs and direct `schema:isPartOf` membership admit additions,
while correction and clear survive catalogue removal. `episode-progress.ts` and `episode-source.ts` mount through
`progress-routes.ts`. They use persisted Semantic Subjects, current selected/disclosed relationships and released
profiles; the Semantic producer interface is requested and the current adapter uses `readSubject`.

`progress_episode` retains only owner-session/episode identity and completion time; `episode_completed_count` is
an internal bounded counter, never generic progress or catalogue size. Both stay in the owner's native session
transaction. Existing scalar, cursor, manual sparse units, generic history and published snapshots retain their
meaning. Canonical IDs are exposed only by the bounded owner reader under current source disclosure. The existing
100-child session erasure page now shares its budget between manual and canonical children, and session deletion
checks both. The focused mounted journey is `test/library/episode-progress.test.ts`.

Canonical episode owner admission follows generic session scope, current-account and terminal fences; catalogue disclosure independently uses native Subject Access, without installing an account ACL.

Decision: canonical facts follow native occurrence lifecycle: reopening preserves them; retirement conceals both owner read modes and refuses fresh mutations, while admitted exact receipts remain replayable.

The installed checklist composition pages the actual inverse `schema:isPartOf` work-parts stream, then inspects its
exact `links[].subject` IDs through the generated `episodes.get` method. Missing/currently concealed Subjects remain
redacted with `completed:null`; temporary Semantic failure remains `503 semantic_not_ready`. The existing session
response presents `state:"retired"` separately from original meaning and current `presentation.recording.state`,
while retired Episode reads and fresh writes remain 404. No new client declaration, catalogue, or background worker
is introduced.

### Session abandon

- Touches: The same ordered point/head/lock/reread/CAS and activity work as completion, without adding completion
  evidence. It preserves immutable session meaning and needs no current profile. No unit or history write occurs.
- Bound: Body `S` 7, `R` `O(1)`, `B` `O(L(N))`, plus authorization, envelope and changed-row owner-head triggers.
- Growth check: the same actual native three-scale journey includes abandonment, with every trigger charged.

### Session read

- Touches: A repeatable-read snapshot, one account admit, and one session primary key. A missing or foreign session is not found.
- Bound: `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the admit and begin and commit.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Session read has constant rows and statements as sessions grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's sessions, other accounts' sessions in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale.

The private per-session journal is stored on that same owner row. Its exact read uses the session primary key; an
effective edit locks that row and compare-and-swaps `journal_revision`, without touching progress revision, activity,
units or progress-change history. Receipt replay retains only the session ID, resulting journal revision and changed
flag; private fields are read through the owner-only journal GET. See
[Private progress-session journal](../../../../docs/library-occurrence-reflections.md) for the source-derived fixed-cost
terms and controller-owned growth acceptance that remains unmeasured.

The owner detail additionally accepts `presentation=FULL`, independently of summary `view=FULL`. The
[profile consumer contract](../../../../docs/library-profile-consumers.md#owner-session-display-and-current-recording)
owns the exact display/advisory DTO and preservation rules. `progress-presentation.ts` uses the stored pin's exact
immutable release, resolved by digest through Library's composed identity-disclosure capability, for historic
labels and count forms. Session discovery, owner detail, ordered shelves and FULL Continue all use
`Accept-Language` with the same historical fallback. FULL Continue presents the single value on its
session from the existing eligibility observation. Only detail consults the current source/profile and native
validators for recording hints. It
never relabels from the active head, exposes pins, or changes old values.
Missing original release means unavailable; unknown old pair means raw unknown; only actual readable current
profile/pair absence or incompatible meaning proves unsupported. Source uncertainty remains unavailable.

Opt-in cost: two owner snapshots with exact session/pin, partition epoch and native owner Access; one exact release
lookup, one current source/profile lookup, and fixed original/terminal identity/type/component checks before/final.
An explicit version adds independent fixed source disclosure checks. FULL summary work retains its independent
existing authorization and bounded projection. All homes are released between reads under one fixed deadline.
There is no history walk, unit scan, structure resolution or GET write. Statements/rows are fixed and indexed block
work is logarithmic, plus bounded immutable release bytes and existing Access/summary costs. The BASIC bound and
its measured growth result above are unchanged; this opt-in path's native/full privacy and inclusive growth proof
remain deferred. `test/library/progress-presentation.test.ts` and additional native cases in
`test/library/profile-session-command.test.ts` describe its outcomes; compiler success alone is not native proof.

### Cross-subject private diary

The [diary contract](../../../../docs/library-consumption-diary.md) owns exact HTTP/client methods and recovery.
`diary-reads.ts` mounts through `diary-routes.ts` and reads native occurrences using
`progress_session_diary_seek (route,account_id,started_at DESC,session_id DESC)`, preserving exact microseconds.
Two bounded page observations fence revision/retirement races around one batched current Semantic summary read.
Each fetch returns at most 26 compact rows. There are no per-occurrence session/profile reads or subject scans.
Native summary authorization controls labels; private stored subject IDs do not disclose catalogue fields.
Audit dates are explicit. Installed historical dates and private assessment retain their independent journal revision
and meaning. Each observation probes nine optional column keys; incomplete date installation yields unavailable dates,
and unsupported assessment installation/meaning omits the field instead of fabricating a clear. Native progress and
accepted historical profile presentation remain readable independently. Reflection stays on addressed journal detail.

Reported-year summary and filtered diary share the existing all-time source generation. Even reflection/assessment
correction invalidates a filtered continuation while leaving year membership unchanged; original command receipt replay
changes neither. Missing schema/coverage is unavailable. Request abort checks fence both observations, slot creation
and final serialization. [Inclusive composed cost](../../../../docs/library-consumption-statistics.md#composed-occurrence-continuity-cost)
charges all native pools, repeated authority, indexed counters, receipts/retries, nine-key catalog probes, serialization,
locks and lifecycle/cleanup work separately from population-dependent index blocks and background campaigns.

`diary_navigation` retains at most eight keys per owner, with absolute 15-minute expiry, native caller and partition
binding, indexed cancellation and reuse of expired slots. Keys retain no facts or permission result. The account
lock serializes allocation with terminal fencing. The existing erasure graph appends an indexed navigation phase
without shifting durable phase numbers; its native probe includes the new store. Expired metadata remains bounded
and is reclaimed in place or by cancellation/terminal cleanup. Shared erasure closure remains with its owners.
Focused scenarios live in `test/library/diary.test.ts` and `test/library/diary-continuity.test.ts`; native three-scale,
frozen acceptance, full Kernel and rendered review remain controller-owned and unexecuted here.

### Session page

- Touches: A snapshot, an admit, a partition-epoch read, and one live keyset on `progress_session_live_page` `(route, account_id, subject_id, started_at, session_id)`. Mutually exclusive first/timestamp/tie `LIMIT` branches fetch at most twice `min(100, s + 1)` candidate rows before the bounded merge. When `s` is 100 and the page is non-empty, a second limit-1 probe runs, because the first fetch is capped at 100. The cursor binds the operation, the account and the subject.
- Bound: `R` `O(s+1)`, or `O(s+2)` when the extra probe runs. `B` `O(L(N)+s)`. `S` is 1 or 2, plus the admit and the partition read.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Session page at a fixed limit has constant rows and statements as sessions grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's sessions, other accounts' sessions in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale. The first session page keeps its limit of 20 and its first 21 neighbours fixed.

### Unit page

- Touches: The same snapshot, admit and session primary key, a partition read, and one `progress_unit` keyset on `(route, session_id, unit_id)`. The first fetch is `min(100, s + 1)`. A non-empty page at `s` = 100 issues a second limit-1 probe.
- Bound: The page is `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1 or 2, plus the session read, the admit and the partition read.
- Growth check: `test/library/progress-store.test.ts`: `unit add, unit page and change page touch the same rows and statements at three scales` pages units at limit 1 at scales 1, 4 and 16 with 500 x scale seeded rows per relation (500, 2,000 and 8,000), with no planner setting: one statement, constant rows, logarithmic blocks and no sequential scan. `test/library/sessions.test.ts`: `statement counts stay equal at three scales of unrelated sessions and units` lists units at limit 1 and compares statements at 1, 8 and 64. `test/library/page-growth.test.ts` measures the production unit page with native owner authorization at a fixed limit while same-owner and other-owner histories grow independently.

### Change page

- Touches: The same session load and snapshot as the unit page, then one `progress_change` keyset on `(route, session_id, change_no)`. The first fetch is `min(100, s + 1)`, with the same extra probe when `s` is 100 and the page is non-empty. A cursor seeks to `change_no`. It does not walk from change 1.
- Bound: The page is `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1 or 2, plus the session read, the admit and the partition read.
- Growth check: `test/library/progress-store.test.ts`: `unit add, unit page and change page touch the same rows and statements at three scales` pages changes at limit 1 at scales 1, 4 and 16 with 500 x scale seeded rows per relation (500, 2,000 and 8,000), with no planner setting: one statement, constant rows, logarithmic blocks and no sequential scan. `test/library/sessions.test.ts`: `statement counts stay equal at three scales of unrelated sessions and units` lists changes at limit 1 and compares statements.

### Physical copy condition primitives

`copy-condition.ts` exports the Library-owned `physical-v1` choices, strict optional-field parser,
`mergeCopyConditionFields`, `copyConditionAdmission` and `presentCopyCondition`. The existing create/update commands
use these helpers after whole-Copy revision checks. Each observation is stored in its own nullable JSONB column with
its accepting kind and profile pin; metadata edits preserve untouched fields, and the parser preserves field presence
so old receipt hashes need no compatibility rewrite. Restore keeps both observations with the ordinary copy row.

Private detail resolves each observation against its exact accepted release and returns distinct not-recorded,
recorded, cleared and unavailable states plus independent current editing advice. Admission examines only the explicit
capability on a released kind; a kind named physical remains unavailable without it. The installed Definitions type
and closed source/release schemas now publish that capability. Web prepares the exact kind's explicit capability,
but the installed generated client still lacks the condition create/update/detail shapes, so Web controls remain
unavailable pending publication through the official callables. No generated declaration or client export is added
here. Condition edits preserve loan/disposal authority
through the original copy revision and command.

Helpers inspect two fields and eight fixed values, with constant CPU/bytes and no pools, SQL, network or history
walk. This is not a bound on the eventual caller. Its native 64/512/4096 growth cases must include original repeated
command operations, owner/foreign observations and rechecks, accepted/current release lookups, raw keys/lookahead,
serialization, retries, retention and cleanup across all participating pools under the same request deadline.
Execution belongs to the controller; no growth measurement is claimed for these primitives.

### Copy application boundary

`contract/copy-*` owns values/envelopes; `core/copy-*` normalizes input and composes nine-axis plans. `application/copies.ts` owns account-first
admission, receipt-safe preparation, mutations, restore authority, sparse keysets and final fences.
Ports retain actor, Pool/transaction, attempt, command-time witness, deadline, receipt classes/work. Access owns
account/state/share SQL/bounds; Semantic supplies releases/list context.
Server/worker and standalone factories share producers/runner; session work consumes its existing contract.

Acceptance choice: worker typing; six `copy-application.test.ts` cases pin admission, contexts, replay, final fences,
sparse inventory and restore authority. Copy/native/cost assertions and Financial/Web sole walks retain
native/browser/currentness/growth integration acceptance.

### Copy create

- Touches: An account admit, one subject resolve, and one `copy` insert in the owner partition. The event subject is the account id. The payload carries the copy id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the admit, the resolve, authorization and the envelope.
- Growth check: `test/library/copies.test.ts`: `statement counts stay equal at three scales of unrelated copies`. Create keeps statements and rows constant and blocks logarithmic at 1, 8 and 64, with no sequential scan on `library.copy`.

### Copy update

- Touches: An account admit, then a body of three statements: `FOR UPDATE` on the owned copy primary key, one primary-key read, and one compare-and-swap update. A foreign or missing row is not found. The event subject is the account id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 3, plus the admit, authorization and the envelope.
- Growth check: `test/library/copies.test.ts`: `statement counts stay equal at three scales of unrelated copies`. Update keeps statements and rows constant and blocks logarithmic at 1, 8 and 64, with no sequential scan on `library.copy`.

### Copy delete

- Touches: The same admit, lock, primary-key read and revision check as update, then one primary-key delete. The event subject is the account id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 3, plus the admit, authorization and the envelope. The same shape as update, with a delete in place of the update.
- Growth check: `test/library/growth-personal-writes.test.ts`: `Copy delete has constant rows and statements as copies grow` checks the whole command at scales 1, 4 and 16 while the owner's copies, other accounts' copies in the same and another partition, Access accounts, receipts, outbox events and write-basis rows grow by 500 × scale per relation.

### Copy read

- Touches: A repeatable-read snapshot, one account admit, and one `copy` primary key. A missing or foreign row is not found.
- Bound: `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the admit and begin and commit.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Copy read has constant rows and statements as copies grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's copies, other accounts' copies in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale.

Owner detail alone additionally accepts `presentation=FULL`, independent of summary `view=FULL`.
[Profile consumers](../../../../docs/library-profile-consumers.md#owner-copy-detail-and-current-status-advice)
owns the exact DTO, qualified current status advice and adopted kind/status provenance split.
`copy-presentation.ts` reads each accepting kind/status release by exact digest. `copy-store-read.sql` reads one live
owner row and private pins. `readPresentedCopy` renders inside before/final owner, principal/denial, partition,
copy/pin and source-version checks, releasing each home before visiting another. Unknown raw/legacy-unspecified
kinds stay unknown; release failures neither prove retirement nor block independent summaries. Reads neither write
nor return accepting metadata.

The constant bound includes two exact owner reads, account/Access/partition checks, at most two deduplicated accepted
release reads, one current profile read and final source probes; no history walk or per-list-row release reads.
Fixtures cover accepted/renamed/retired labels, unknown/unavailable, disclosure and final fences. Metadata, Undo
and the 720-hour restore window retain their contracts.
Creation captures separate `kind_profile_pin` and `status_profile_pin`; explicit status edits replace only the latter,
metadata edits preserve both, and `library_profile_pin` stays original. Mutable historical pins cannot prove creation:
old rows stay unknown without current-profile backfill. Fixed-contract migration and pre-profile retained Undo capture
only their explicit legacy destination. Restore resolves kind/status independently. Whole-row
`copy-retention-purge.sql` and `account-fact-purge-copy.sql` erase both pins with no orphan store or participant.

### Copy page

- Touches: A snapshot, an admit, a partition-epoch read, and one keyset on `copy_account_created` `(route, account_id, created_at, copy_id)`. The first fetch is `min(100, s + 1)`. When `s` is 100 and that fetch does not already show a further row, a second limit-1 probe runs. The cursor is bound to the account.
- Bound: `R` `O(s+1)`, or `O(s+2)` with the probe. `B` `O(L(N)+s)`. `S` is 1 or 2, plus the admit and the partition read.
- Growth check: `test/library/copies.test.ts`: `statement counts stay equal at three scales of unrelated copies` lists with limit 1 and classifies statements and rows as constant and blocks as logarithmic. `test/library/entry-store.test.ts`: `entry write, entry page and copy page touch the same rows and statements at three scales` pages copies at limit 1 at scales 1, 4 and 16 with 500 x scale seeded rows per relation (500, 2,000 and 8,000), with no planner setting: one statement, constant rows, logarithmic blocks and no sequential scan.

### FULL copy list context

`GET /v1/copies?view=FULL` retains one native copy row per copy ID, including repeated Subject IDs, and adds the
existing FULL `subject` summary plus a per-row `context`. BASIC and the default view retain their response shape.
`copy-list-context.ts` rejects more than 100 raw rows before Semantic IO, counts duplicates toward that bound, reads
identity mappings and summaries in batches, and calls the current native list-presentation facts reader once for the
mapped raw page. The existing reader admits at most four Type-selected properties and three actual values per
property. Context preserves those Facts, including language maps and year/month/day precision, but removes
`schema:exampleOfWork`: today's reader cannot distinguish a complete disclosed association from withheld relation
targets. The row therefore reports `unsupported` until Semantic delivers that smallest completeness-aware shape;
it never chooses the first relation or turns `copy.subjectId`, acquired date or a release digest into a Work/edition.

Context states are `available`, `scope`, `withheld`, `missing`, `unsupported` and `unavailable`. Hidden contexts
contain no Subject or Work IDs. The repeated serialized context array is capped by the explicit 65,536 UTF-8 byte
response limit installed for this projection; overflow changes rich contexts to `unavailable` as a whole, never a
truncated identity list. The account home is released before Semantic work. The active Semantic release head and
digest are observed around composition. After the final Semantic observation, the same account page, ordered copy
rows/revisions, lookahead and account partition epoch from the page transaction are reread and compared before
return. Semantic
failure leaves private copy rows usable with unavailable context; a moved native page or account epoch refuses the
response. Context adds no command, mutation, status action, deletion right or loan authority; detail presentation
continues to use its exact retained vocabulary pins and current source admission.

- Bound: at most 100 raw copies, 100 original mappings, 200 summary keys (the existing summary reader accepts 256),
  one list-facts batch of at most 100 raw mapped rows, and 65,536 UTF-8 context bytes. Include both native page reads,
  both page-transaction partition observations, active-release head observations, before/after identity mappings, all
  list-presentation negative facts, related-item authorization and labels, summary/covers, JSON serialization,
  repeated rows and request deadline in the caller's cost.
- Growth check: `test/library/copy-context-growth.test.ts` authors all-pool 64/512/4096 unrelated Semantic and copy
  populations for the whole FULL route; the controller runs it after integration.

### Copy list by subject

- Touches: A snapshot, an admit, a partition-epoch read, and one range of `copy_account_subject_created` for `(route, account_id, subject_id)`. The page fetches at most `limit + 1` rows. At the maximum limit, it uses the same one-row probe as the unfiltered page when the first fetch has no extra row. The stored subject id is matched directly, and the cursor is bound to it.
- Bound: `O(limit)` rows and statements per page, independent of the account's copies of other subjects and other accounts' copies of the same subject. `B` is `O(L(N)+limit)`. The page uses one statement or two with the maximum-limit probe, plus the admit and the partition read.
- Growth check: `test/library/copies.test.ts`: `subject-filtered copy page keeps statement counts equal at three scales of unrelated copies` keeps statements and rows constant and blocks logarithmic at 1, 8 and 64, with no sequential scan on `library.copy`.

### Copy inventory by native kind and status

`GET /v1/copies` accepts optional exact `kind` and `status` identifiers. Either predicate may be used alone or with
the other predicate. Every tuple is supported with or without exact `subjectId`. In the absence of shelf and
platform selectors, the page predicates reach their leading owner/predicate/order indexes before keyset lookahead
and `LIMIT`. An omitted operand preserves the
existing population. Non-string, malformed or unknown query operands are refused as invalid requests; a well-formed
unknown identifier is an exact query with an empty result. No filter infers a write or changes a copy.

The cursor binds account ID and authentication lifetime, client/requesting actor, route, exact Subject, kind, status,
platform and shelf selectors, fixed `(created_at, copy_id)` ascending order and the native partition epoch.
Timestamp and Copy ID remain a deterministic tie-breaker. A changed native basis is stale; a cursor from another account or predicate is invalid.
Edits keep current-keyset behavior: a page is read from the current rows, not a hidden snapshot or a page-refill loop.

Physical shelf filtering uses the Copy's saved location text. `location` matches the exact stored text, including
case and whitespace. `locationState=unassigned` selects SQL NULL. An empty saved location remains distinct from
unassigned, and supplying both selector forms is invalid. The private response uses `private, no-store`.

Without a platform filter either shelf selector uses the live owner/location index before paging.
A [platform filter](#platform-references-on-copies) takes precedence as the index for the raw window.
Additional Subject, kind and status predicates are evaluated over at most one indexed window. Such a page may be empty and still
have a continuation from its last inspected key. The same exact criteria and location mode are required to resume
it. Readback compares the retained frontier even when the visible rows are unchanged. Omitted location preserves
the existing indexed combinations and cursor binding.

Filter choices are bounded distinct seeks over the owner's live native values, not a Copy collection or per-row
Subject/profile hydration. Up to 64 kind IDs and 64 status IDs are returned. Each label uses a deterministic
representative row's exact retained accepting profile pin; the current profile never renames an old value. A readable
pin without that ID is marked `unsupported`; a missing or unreadable pin is marked `unavailable`. Empty arrays with
`state: available` are a real empty vocabulary; an over-limit or failed vocabulary read is `unavailable`, never an
empty result. Filters and option labels grant no action. Existing current `statusEditing` evidence and exact command
operands, revision and idempotency key remain the only action authority.

Decision: all optional Subject/kind/status tuples use native indexes, and labels come from the earliest retained copy's
exact profile pin with an explicit unavailable marker when that meaning cannot be read.

- Bound: each native snapshot returns at most `limit + 1` page keys and one optional limit-1 lookahead, plus at most
  65 bounded distinct seeks per option dimension. The request reads the page/options twice around exact profile
  meaning observations, under the same live deadline; cursors, rows, option keys and partition epoch must still match.
  At most 128 deduplicated pinned releases are read, option serialization is capped at 65,536 UTF-8 bytes, and no
  Subject hydration is performed for option rows. Include both snapshots, authorization checks, raw keys, lookahead,
  profile observations, negative reads, serialization and cleanup in the caller price.
- Growth check: `test/library/copy-inventory-growth.test.ts` varies matching and nonmatching retained copies separately
  at 64, 512 and 4096, across owner, same-partition foreign and other-partition pools, while holding profile meanings
  fixed. The controller owns execution.

### Geographic condition subscriptions

An account admitted by the explicit `geo_read` gate can save up to twenty private conditions. A condition selects an
approved Earth AdministrativeArea by Subject ID or a fixed CRS84 center and a radius from 1 to 100,000 metres.
Administrative areas use the current adopted polygon with the Geo intersection predicate. Radius uses the Geo
ellipsoidal distance predicate. Saving a radius retains the submitted fixed center. The subscription manager has
no device location permission, observation stream, or background location record.

Current readers need `geo:read`. Create, edit, pause, resume and delete need `geo:subscribe` with own-account
authority. Reads are private and uncached. Writes use native idempotency keys and an exact expected revision for
existing subscriptions. A changed active revision starts a new enrollment at the command's authoritative time.
Enrollment is silent. A source committed before its cutoff does not generate a notice, and an edit, pause or
delete immediately removes the old revision from disclosure. The manager reports an unavailable boundary when an area
cannot be verified. The person can still manage their other subscriptions. Source changes never recreate a missing subscription.
An account erasure deletes the saved criteria through the Library participant and its Inbox through Content.

Gazetteer point adoption supplies exact original before and after versions through the native outbox. Work
rechecks the retained, permitted source, current projected version and native Subject disclosure. A publicly
readable new point entering or leaving a saved condition can generate an Inbox notice. Withdrawal, unsupported
or withheld geometry, superseded versions and private Subjects do not provide a visible notice. A change to an
area boundary changes its current query and can hide an existing notice whose geometry no longer matches. A
boundary change alone does not publish a place event. Public Realm work adoption can notify for an approved
point attached to the published Subject or one of its currently public Place relations. At most nineteen
disclosed Place relations and the target itself are considered within the bounded activity read. Missing
complete relation proof refuses the activity. The exact current public publication also has to remain readable.

The worker seeks one page of twenty candidate subscriptions by area Subject or by 5-degree radius-center cell
and subscription ID. Its coarse inverse considers both Gazetteer versions and wraps at the antimeridian.
Work holds no recipient transaction during Geo or Subject reads. Inbox finalization applies the existing native
notification preference and uses an opaque ID derived from the subscription revision, target, original event
and transition. The recipient transaction fences the active subscription and direct grant and makes the
notification decision durable. Retrying a lost acknowledgement reuses it. Inbox list, count and detail
recheck current grant, subscription, target, source and condition. The notice body carries neutral copy and a
native Subject destination. Content erases and expires its opaque context with the notice.

Acceptance sources are `test/library/geo-subscription-work.test.ts`, the account route and erasure suites,
the Content Inbox assertions, and the Web geo-subscriptions transport and mounted journey.
The cross-owner native journey uses a publicly approved place entering, leaving and returning, a public Realm
publication with a Place, matched and overlapping saved conditions, and changes of gate, preference, source
adoption and account state while delivery is in flight.

### Follow

The retained native inputs are `test/library/follow-counts-outcomes.test.ts`,
`test/library/follow-count-bootstrap.test.ts`, `test/library/follow-count-bootstrap-growth.test.ts` and
`test/library/follow-counts-growth.test.ts`. The outcome entry point installs the file URL of
`test/library/support/follow-counts-driver.ts` and imports the authoritative seventeen-outcome suite once.
That factory uses the existing `createLibraryDriver` world, original kernel Responses, native source reconciliation
and target delivery, and the shared growth capture/classifier. The additive native fixture ports expose existing
Auth provisioning/consent, bearer transport and observation of actual Access calls; they confer no authority.
Decision: fixture setup provisions independent ordinary Auth actors in bounded groups, growth target creation reuses
existing ordinary accounts, and construction failure settles every owned host, executor, client, pool and database
before another fixture can acquire Auth workflow ownership.
Decision: the Follow child executor keeps its canonical HTTPS issuer, audience and same-origin JWKS URL; its
fixture-only fetch wrapper routes that exact document to the live Auth fixture server and delegates every other
request to the original transport.

These restored inputs do not establish native completion. The current world lacks an Auth account-operation host
for operated-account creation and terminal deletion. Whole Library page observations must include raw examined
work, including owned-graph pages; missing observations fail explicitly. Count-role exhaustion never establishes
whole-participant completion. Shared work-payload observation and minimizer custody remain unresolved. The original
bootstrap contract file is absent, and newly provisioned accounts are
already bootstrap-complete under the runtime migration; they cannot stand in for pre-hook legacy coverage.
The retained first-page inputs require that native legacy population boundary rather than a SQL reset.

The suspension/reactivation and terminal-purge outcomes capture genuinely pending native work before its first
target application, deliver that same handle and observe count 1 before their lifecycle commands. Later deliveries
replay the original handle after acknowledgement, as the duplicate-projection outcome also requires. Every replay
still reconciles current native source eligibility; capture never manufactures pending work.

Decision: readable published Zones are independent native targets registered with the common Follow engine;
Subject, Collection and Realm keep their existing adapters. Zones have their own follow target. The registration
uses the native Zone metadata read, including current `zone:read`, owner eligibility and lifecycle/withholding
rules. Private Zones are not published targets, even for their owner. Agent, Book and public Concept remain
Subject targets. Following supplies no membership or access authority.

A FULL followed Zone row carries `target: {id, type: "zone", label}` and
`destination: {kind: "zone", zoneId}`. The producer selects the Zone's current primary-language name using
Composition's existing name selector; it never recovers withheld labels. An absent name or unavailable read
conceals the projection. A final native read compares revision, visibility and disclosed name after related
reads; a changed, unreadable, withheld or deleted target returns `target: null` and
`destination: {kind: "unavailable"}` while retaining the private edge. No client alias inference, fallback
read or separate subscription store is involved. BASIC does not hydrate targets. FULL remains private/no-store.
Removal of a retained Zone edge resolves no Zone payload and preserves explicit negative intent and receipt
semantics. Registered observations share the bounded page concurrency of four and the original deadline.

The forward Follow migration widens the graph and both constrained private-count relations together.
Zone replacements use the existing source hook, owner outgoing counter, negative revision, delivery and
terminal-follower cleanup. Their internal target total is initialized at its first native delivery, so existing
partition bootstrap coverage is unchanged. The private target-count HTTP vocabulary remains Subject,
Collection and Realm; Zones add no public counts, recommendation or ranking projection.
Zone follows do not enqueue activity backfill.

Each [Realm category](../community/README.md#realm-home-publication-shelf) is a separate routed Follow target.
The target ID comes from the exact shelf. Following one category leaves the other categories, Realm membership
and individual Subject follows unchanged. A Realm without a Context has no category targets. Knowing a target ID
does not grant access.

FULL returns the current Realm title as the target label and `destination: {kind: "realm_category", realmId, category}`
with the exact `characters`, `works` or `concepts` key. The Realm owner admits each observation, and Library
compares the identity, Realm, category, revision and label before returning it. A rename preserves the edge
and updates the label. An unavailable category retains the private edge and its remove action. Category
edges use the standard Follow activity inventory and inverse delivery. Their internal total is initialized
on first delivery for fanout and erasure. The target follower-count APIs continue to admit Subject, Collection
and Realm.

Focused deferred acceptance: native publish/follow/replay, selected-kind and mixed FULL pages with bounded
cursors, current label changes, revoked/private/withheld/deleted concealment, unfollow after read loss,
refollow denial, follower isolation and outgoing-count/source-delivery continuity. Adapter and presentation
cases in `test/library/zone-follow-target.test.ts` pin deterministic projection and final read loss;
`test/library/zone-follows-http.test.ts` pins native command/receipt/removal behavior and count-source continuity. Native/browser/growth acceptance
runs after landing in the dev verifier. Web sidebar receiving is a separate consumer change.

Create/refollow requires real current target authority at native command T through prepared command support.
Stored source originals never change when Semantic identity moves. Exact authorized receipt replay precedes deferred
target failure; replay/no-op emits no new invalidation or replacement. Explicit removal remains negative across
later Library/membership intent. The [Accounts follow research](../../../../docs/research/accounts-design-follows.md)
is evidence for this split; this contract and the private-count owner document retain authority.

- Touches: An account admit, then a target resolve. A subject uses `subject:read`. A Collection is one primary-key read and must be active and public, unlisted, or curated by the actor. A Realm uses `realm:read` and one Realm read. The command then upserts one `follow` primary key and reads it back. An unchanged row aborts before the receipt. The event subject is the account id. Follows are not counted in public.
- Bound: The follow body is `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus the admit, the target resolve, authorization and the envelope. The Realm and subject resolves add their own Access and semantic bounds.
- Growth check: `test/library/follows.test.ts`: `statements per follow, membership step and page stay equal as unrelated follows grow`. Explicit Collection follows keep statement counts equal as unrelated follows grow. Blocks are not classified. `test/library/follow-store.test.ts`: `apply and page statement counts and examined rows stay constant as unrelated follows grow` applies intent `follow` as unrelated follows grow: one statement, one `library.follow` row, no sequential scan, constant rows and logarithmic blocks. `test/library/page-growth.test.ts` measures the Library Follow HTTP command and the in-progress entry follow branch, including native authorization and subject resolution, across the documented history axes.

### Unfollow

- Touches: Current own-account `follow:delete` uses the native scope/principal/grant/denial formula before receipt replay. An existing own edge supplies its immutable original target identity/type; removal never resolves that target or reads its private payload, including after hiding, deletion or unavailability. An absent own edge conveys no target-type authority and still requires the ordinary current target resolution. An explicit unfollow is not overridden by a later implied follow. The event subject is the account id.
- Bound: `R` `O(1)`, `B` `O(L(N))`; one own-edge read before preparation, one recheck, one upsert and one read-back, plus current own-account admission and the envelope. A stored removal has no target-home read. Only absence adds target resolution.
- Growth check: `test/library/growth-personal-writes.test.ts`: `Unfollow has constant rows and statements as follows grow` checks the whole command at scales 1, 4 and 16 while the owner's follows, other accounts' follows in the same and another partition, Collection targets, Access accounts, receipts, outbox events and write-basis rows grow by 500 × scale per relation.

### Membership follow

- Touches: `trustedAccount` for `library.follow.membership`, then the same follow upsert and read-back, with implied intent and reason `membership`. The library command does not resolve the Realm. Community's join step is the caller. An explicit unfollow is preserved by the upsert predicate. The event subject is the account id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus trusted-account authorization and the envelope. No subject, Collection or Realm read inside this command.
- Growth check: `test/library/growth-personal-writes.test.ts`: `Membership follow has constant rows and statements as follows grow` checks the whole command at scales 1, 4 and 16 while the owner's follows, other accounts' follows in the same and another partition, Access accounts, receipts, outbox events and write-basis rows grow by 500 × scale per relation. `test/library/follows.test.ts`: `statements per follow, membership step and page stay equal as unrelated follows grow` still checks membership statement counts at 1, 8 and 64.

### Maintain source follow replacement metadata

The forward `follow_count_source` migration installs `follow_count_source_change` on `library.follow` itself.
Explicit follow/unfollow, entry-implied follow and the trusted membership owner command keep their existing
SQL, DTOs, receipts and private `{targetId}` event. Previously prepared SQL also fires the storage hook. There is
no Access trigger or write in an Access transaction. Ordinary writers retain their native `shareAccount` barrier;
the hook reads only the keyed current `access.account` state/fence as eligibility data, never grant/role authority.

`library.follow_count_source` has primary key `(route, account_id, target_type, target_id)`, positive native bigint
`revision`, `source_following`, `desired_eligible` and nullable `pending_since`. This is one current replacement
per original, including negatives after physical DELETE; raw `follow` remains truth. Original identity and owner
route cannot be updated. Every actual changed row increments its revision, including reason-only changes; an
identical row UPDATE, implied conflict, explicit no-op or receipt replay does not. Reinsert advances the retained
revision. `desired_eligible` is raw following AND current account active AND not fenced; a missing account is
ineligible. This saved value is never delivery authority. Every future delivery must reread native account/follow
under the account barrier before applying, including a positive first application.

`library.follow_count_owner`, keyed `(route, account_id)`, holds native bigint `observed_live_count` and explicit
`bootstrap_complete=false`. Missing owner/pair metadata is unbuilt, never ready zero or revision zero. The count
is the sum of raw following states **already represented** by source rows, independent of incoming eligibility.
It becomes the outgoing live total only after a separate bounded bootstrap proves complete coverage. The hook
never declares any owner complete, even one first seen after migration. It locks this owner point before reading
the pair's previous `source_following`; its delta is current raw following minus previously represented following
(absent means unrepresented, not absent raw truth). Thus first-touch legacy UPDATE incorporates current live state,
first-touch legacy DELETE records a negative without subtracting unknown coverage, and concurrent first/last
changes cannot lose or double-count a represented edge. Native bigint overflow aborts source, metadata, counter,
receipt and outbox together; it never wraps or resets.

Cutover is transactional DDL plus a `SHARE ROW EXCLUSIVE` lock on `follow`: pre-existing source mutations finish
before installation, and later mutations, including old prepared statements, cannot bypass the hook. This proves
all-writer coverage after cutover, not legacy population coverage. Existing follows are deliberately unseeded.
A reader snapshot predating installation proves no baseline, and an absent head is not version zero. Future
bootstrap must start in a fresh native transaction after observing installed coverage, take the same account
writer barrier and owner counter lock, then page original follow keys, arbitrating each pair under its primary-key
lock. Insert a missing pair at revision 1 from current native truth and add its raw live state exactly once;
already represented pairs retain their revision unless current truth changes. Hooks behind the cursor represent
their own changes. Only complete exhaustion under this arbitration may establish coverage. No chronology is
inferred from `updated_at`, UUIDs or a global stamp. The default worker below installs bootstrap and acknowledgement.

`pending_since` uses database statement time, retains the minimum uncompleted age across coalescing and starts
again only after a future acknowledgement clears the current revision. The partial index
`follow_count_source_pending(route, account_id, pending_since, target_type, target_id)` supports owner-local oldest
work. Partition/global health reduction and discovery remain separate required producers; this owner-leading
index alone is not a global health sampler. Retain negative rows/revisions while the account is active; no GC,
TTL or revision reuse. Terminal erasure must fence writers and acknowledge target withdrawals before deleting
source payload/head. This migration supplies no terminal withdrawal, cleanup completion or identity participant ACK.

The [private-count runtime below](#maintain-and-read-private-follow-counts) composes source reconciliation,
bounded bootstrap, account effect admission, current-source delivery, target replacement and count HTTP.
Account effect work preserves event time and unprocessed age through queued/pending/ERROR/lost work; readiness
includes effects consumerReady and consumer lag, never heartbeat freshness. Suspension changes incoming eligibility
through that maintenance, not raw outgoing intent or this counter. Counts remain private.

- Touches: One original follow and fixed owner-local source/counter/index points in its same native transaction;
  one keyed account data read. The hook executes five SQL statements on a live delta, four otherwise. The outer
  statement and command envelope remain as above; nested trigger statements are additional work.
- Bound: Constant changed rows/statements per edge and indexed depth `O(log N)`, with one-owner counter contention.
  No follower/target/history scan, global clock ordering, fanout, full backfill or owner/global COUNT. Count reads,
  maintained canonical support and full native API costs require their own evidence.
- Growth check: `test/library/follow-count-source-storage.test.ts` uses the shared `checkGrowth` series rule at
  scales 256, 1,024 and 4,096, with five warm-ups and five measured repetitions per scale. Each warm-up and
  measured run consumes its own released subject and fresh idempotency keys; all 30 negative follows are prepared
  through ordinary native commands before capture. The selected owner and hot partition stay fixed while unrelated
  source owners/targets, own negative source history and same-partition Semantic revision history grow at the three
  scales. Before the first scale, the fixture creates an unrelated native subject and seeds 8,192 additional
  production-shaped `semantic.revision` rows for its route, subject, release and kind. The ordinary shared lifecycle
  settles and analyzes these rows before every capture. Every run records whole-command rows, statements, blocks,
  nested `auto_explain` documents and backend ids. The measured exact `core.receipt` lookup is attributed with the
  shared statement-occurrence records; raw warm-up plans retain its normalized statement, backend and plan
  shape. These plan observations do not establish execution counts or a custom-to-generic transition. Every
  measured `semantic.revision` node must use the same bounded primary-key point plan at the smallest and largest
  scales, with no sequential scan or unrelated revision filtering. The source and counter relations also require
  positive work and zero sequential scans. Synthetic negative cardinality and isolated rollback/overflow/DDL
  invariants remain primitive-only; every positive measured follow/unfollow uses the native fixture and production
  commands. `growth.json` retains populations, per-occurrence accounting and the actual series verdict; `plans.json`
  retains raw nested plans with rows/removals, loops and buffers.
  **Calibrated result: incomplete.** The current shared `GrowthCheck`/`ReportSample` API exposes statement
  occurrences only for accepted measured runs. In `test/support/growth.ts`, `checkGrowth` captures each warm-up
  locally, retains its backend IDs for pool warming, and discards its statement occurrences, errors and inputs;
  cold-backend discarded invocations likewise have no occurrence report. Calling the exported `capture` inside
  a `warmup` hook instead fails with `A growth capture is already active for this database`. Consequently this
  probe cannot prove the required exact per-backend receipt execution sequence, including warm-ups, through
  the current shared API. Shared occurrence reporting for those invocations is a prerequisite; raw plan counts
  must not stand in for executions. The authored steady-plan assertions and storage/correctness cases remain
  unchanged, and no new calibrated pass is claimed.
  The probe uses the same checked native-property narrowing for `processID` as the shared harness; that repair
  still has no new native receipt. The latest local kernel workspace type check failed on the unchanged source
  head with `TS2769` at `specs/viewer-actions-surfaces-outcomes.test.ts:139`: spreading `refs[index]` makes the
  required resource identity optional under unchecked-index protection. This pre-existing frozen acceptance
  assertion remains unchanged. Native acceptance is deferred under the current minimal verification instruction;
  neither local typing nor shared occurrence-custody delivery establishes a calibrated native pass.

### Maintain and read private follow counts

Decision: Follow counts use Library contract vocabulary/errors, pure scalar/health rules, port-driven read,
delivery and bounded partition applications, and native SQL/DBOS adapters. Default Library composition binds
Access account/authentication/public-agent observations, Community Realm existence and Semantic epoch admission.
Producer contracts retain their owners; the application passes the original actor, native instant and deadline.
Compatibility entries keep callers and error identities stable. Public Collection discovery imports only the
independent aggregate and health observation adapters, never private count reads, source delivery or target work.
The application dependency points inward; platform consumer-lag metadata is a public constant-cost observation.

Fewest tests: `follow-count-application.test.ts` pins authority/health ordering, zero versus unknown, identity and
agent-binding changes, nonpublic curator fencing, retained source delivery, bounded segments and executable default
composition. Existing Following sparse order, opaque cursors, read-loss unfollow, native count outcomes and growth
assertions remain unchanged. This restructuring adds no query, fallback or policy; native/browser/growth acceptance
runs after integration under the worker typing-only protocol.

The [private-count authority](../../../../docs/private-follow-counts.md) owns disclosure, canonical totals,
readiness and terminal custody. The default Library worker installs bounded source/target bootstrap, current-source
delivery, account admission and the partition health tree. `GET /v1/followCounts/:targetType/:targetId` and
`GET /v1/followCounts/outgoing` consume those maintained rows through native bearer, scope, platform admission and
management checks. No count or follower identity is added to a public DTO.

Cost: source/target work touches indexed original, support, total and exact receiving locator keys; bootstrap and
account pages examine at most 100 immutable keys. Terminal work withdraws at most 100 exact locators or source rows
per phase and retains source evidence until receiving commit. A count reads constant root metadata at both ends and
one indexed total (or own counter), with O(log N) index depth independent of followers/history/group size. Health
sampling follows the [all-home idle and fallback rules](../../../../docs/private-follow-counts.md#kernel-maintenance-readiness).
The ordinary sweep samples up to 32 homes together and reduces at most 16 children on each of three levels.
Only groups with unfinished homes need a child. Each child rechecks
up to eight homes. A failed sample keeps every group eligible and the sweep reports failure after sibling recovery.
Native all-outcome,
identity/custody and cost proof is pending; source typing does not certify these bounds or open the platform gate.

### Following visibility

The owner-only `GET /v1/follows/:targetId` includes the current audience and transaction ID together
on a live follow. Read BASIC when editing a specific target, independent of the owner's list cursor.
An unfollowed row omits both fields. The ordinary list, write responses and public projections
keep their existing fields.

An explicit `PUT /v1/follows/:targetId` accepts an optional `audience` query value, private by default.
Implied follows start private. A repeated follow preserves the audience of the live edge. Unfollowing
removes it from all lists and a later refollow makes a fresh choice. An owner can change one live
edge with `PATCH /v1/follows/:targetId` and its observed transaction ID. This guards against publishing
a replacement follow. The patch changes only the audience, leaves the original time and reason intact
and emits an empty private audience event. It triggers neither follow-count replacement nor feed work.

`GET /v1/followRecords` supports an optional private or public audience filter under the ordinary owner
admission. `GET /v1/publicFollowRecords?accountId=…` always selects public rows, including when an owner
visits their own profile. Guests and signed-in visitors receive only target links readable under their
current access. The profile requires an active, unfenced account with Collections enabled in public
views. The native point and full Following directory remain owner-only. No reason, membership, follow
timestamp, original transaction, count or undisclosed target is projected publicly.

Both record lists seek descending update time and target ID under an owner index, adding the audience
prefix for filtered pages. Read at most 21 live rows, present up to 20 via native FULL checks and recheck
the same bounded public range and home admission before returning. A sparse page can have a continuation.
The sealed cursor binds account, viewer, operation, filter and home epoch.

### Follow read

- Touches: One `follow` primary key for the caller and the target. The read is a single autocommit statement. Another account receives no row. There is no public count.
- Bound: `R` `O(1)`, `B` `O(L(N))`, `S` 1. No envelope, because this read is not a command.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Follow read has constant rows and statements as follows grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's follows, other accounts' follows in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale.

### Follow page

`GET /v1/follows` selects all kinds by default. `targetType` narrows the result to `subject`, `collection`,
`realm`, `zone` or `realm_category`. With `targetType=subject`, `accountKind=actor` selects followed accounts
under People and `accountKind=organization` selects followed Organizations. Supplying an account kind without
the Subject selector is invalid. A catalogue Person or Organization alone does not establish an account.

Explicit and Library-implied follows record only the [agent's account kind](../access/README.md#followed-account-attribution)
during preparation of a new live edge. Existing agent edges enter the index from their native binding, including
verified originals. The selector belongs to the private follow. The original Subject ID remains the key for removal,
replay and cursor ordering. Following an ordinary catalogue Subject before an account links to it records an
ordinary Subject follow. Unfollow and refollow start a new selection with the current binding.

BASIC returns the private edge. On FULL pages, only stored account follows require a fresh account observation
for the currently authorized terminal Subject. All kinds, People and Organizations present the matching account
as `target: {id, kind, displayName}` with the current `accountHandle` when available. The Subjects filter keeps
its catalogue summary after the same check. A handle is a current label only. The original Subject remains
the command key. A concealed Subject, lost binding, unavailable identity or changed kind yields `target: null`
in every list. The row remains removable and consumes its place on the page.

The private and public visibility directories apply the same check to the admitted page before presenting
an account's current name. Missing account targets retain only their private record and are omitted publicly.
Neither directory substitutes an old Subject label for a withheld account. The selector stays internal.
Read it with the existing bounded page and resolve only distinct admitted account terminals, at most one
batch of 100 on Following or 20 on a visibility page.

- All-kind pages use `follow_account_page`, selected target types use `follow_account_kind_page`, and account
  filters use `follow_account_agent_page` on live agent edges ordered by follower route, owner, account kind,
  descending update time and target ID. Both cursor branches seek the same population before limiting results.
- One page statement reads at most two bounded branches. Its row cost is `O(s+1)` and block cost is `O(L(N)+s)`.
  HTTP requests `min(100, s+1)` rows and probes one more row with the same selection at size 100. The sealed
  cursor binds operation, owner, both selectors, following state and partition epoch. Each page reads current
  rows in the same keyset order. Account hydration is bounded by the displayed page.
- `test/library/personal-http.test.ts` covers mixed Subjects, account-only continuation, mismatched cursors,
  loss of visibility and removal. `test/library/following-kind-growth.test.ts` also exercises empty People
  pages as the same owner's other Subject follows grow.
- Growth evidence: Existing all-kind measurements remain in `test/library/follows.test.ts` and `test/library/follow-store.test.ts`. `test/library/following-kind-growth.test.ts` now captures the whole HTTP selected-kind path with a fixed 102-edge Subject neighborhood while unrelated owner follows grow at 64, 512 and 4096, then keeps that population fixed while receipt, outbox and write-basis history grow independently. It records the first and deep FULL pages, empty and denied results, native page SQL/derived binds/plans, rows, buffers, statements and bytes against `follow-operation-bounds.ts`; native measurement execution remains post-integration.

### Publish

- Touches: Own-account `published_log:create`. The body reads the owner's session primary key and inserts one immutable `published_log` in the owner partition. The event subject is the account id. Nothing is written on the subject partition.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus authorization and the envelope.
- Growth check: `test/library/growth-published-logs.test.ts`: `Publish has constant rows and statements as published logs grow`. Whole-operation rows and statements stay constant and blocks stay logarithmic at scales 64, 512 and 4096 as the account's own and other accounts' published logs, progress sessions, receipts, outbox, write-basis and Access account rows grow by scale rows per population in the owner and other partitions.

### Retract

- Touches: Own-account `published_log:delete` and one primary-key delete matched to the owner account. The event subject is the account id. The session is left in place.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus authorization and the envelope.
- Growth check: `test/library/growth-published-logs.test.ts`: `Retract has constant rows and statements as published logs grow`. Whole-operation rows and statements stay constant and blocks stay logarithmic at scales 64, 512 and 4096 as the account's own and other accounts' published logs, progress sessions, receipts, outbox, write-basis and Access account rows grow by scale rows per population in the owner and other partitions. Each run, including warm-up, retracts a fresh snapshot.

### Published log read

- Touches: A repeatable-read transaction and one `published_log` primary key. The read is public, including anonymous. There is no account admit. A missing row is not found. A live FULL presentation then runs original and terminal Source gates, Follow subject-summary observation and the public-account read inside the original request deadline.
- Bound: `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus begin and commit. No authorization read. Nested Source/Semantic units are declared on `published-log-bounds.ts` point and page operations.
- Growth check: `test/library/growth-published-logs.test.ts`: `Published log read has constant rows and statements as published logs grow`. Whole-operation rows and statements stay constant and blocks stay logarithmic at scales 64, 512 and 4096 as the account's own and other accounts' published logs, progress sessions, receipts, outbox, write-basis and Access account rows grow by scale rows per population in the owner and other partitions.

### Published log page

- Touches: A repeatable-read transaction, one partition-epoch read, and one keyset on `published_log_account_page` `(route, account_id, published_at, log_id)`. Two `LIMIT` branches fetch `s + 1` rows, `s` at most 100. There is no second probe. The cursor is bound to the account. The page is public.
- Bound: `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1 for the page, plus the partition read and begin and commit.
- Growth check: `test/library/growth-published-logs.test.ts`: `Published log page at a fixed limit has constant rows and statements as published logs grow`. Whole-operation rows and statements stay constant and blocks stay logarithmic at scales 64, 512 and 4096 as the account's own and other accounts' published logs, progress sessions, receipts, outbox, write-basis and Access account rows grow by scale rows per population in the owner and other partitions. The first page has a fixed limit of 20.

### Member listing effect

`library_member_listing` consumes actual member events. It observes the source partition epoch/position and
Collection/public-history/member truth on the same repeatable-read client, then releases that client before a
single subject-home command. Unavailable/moved/fenced source ownership fails instead of supplying zero.
`listing-apply.sql` replaces one version and positive pair using monotonic bigint source stamps. Old observations
are ignored; an equal-stamp payload conflict aborts. Public-history zero versions survive withdrawal and deletion,
including a withdrawal delivered before the first positive. Never-public private/unlisted zero observations retain
no target record, receipt or event. Duplicate occurrences contribute one Collection, independently of multiplicity.

Pair/count changes and the existing `{subjectId}` listed event commit together. A newer source stamp with unchanged
multiplicity rolls back the command attempt, then updates only derived ordering metadata through the existing fenced
operational transaction. It changes no count, public revision or event, and never conceals writes in `noEffect`.
Registered work reuses its native WorkClient; direct callers own a short-lived client on the supplied pool.
There is no receipt: the retained source version supplies replay ordering, including public/private/public
cycles. It reads neither personal Library facts nor curator labels.

The source examines only occurrences of this subject in this Collection through `collection_member_subject`
(a finite original occurrence population, paged by the registered worker); apply uses point keys on version, fence, pair and subject aggregate.
Statements and examined rows are constant plus this bounded multiplicity, with B-tree depth in storage size.

### Listing-change workflow and publication visibility

Visibility changes/deletions keep the existing source-local command and atomic `collection.listing.changed` event.
The registered default Library effect enqueues `library.collectionListing` using the event ID. Each
`library.syncCollectionPage` uses at most 100 indexed successor seeks to distinct subject IDs; duplicates are skipped
by seeking strictly after the previous subject, rather than scanning a DISTINCT population. It releases its source
connection before syncing each affected subject home. A segment executes at most two pages, then persists a
continuation in the existing DBOS workflows queue with only Collection ID, last subject ID and root workflow ID.
Retry/recovery repeat against current source truth. No additional worker, queue or domain write in GET exists.

The maintained exact count becomes visible after publication finishes, not synchronously in the Collection command.
A page that encounters a withdrawn positive returns dependency-unavailable readiness instead of certifying its stale
count. Subject reads retain one maintained subject-key count and a fixed candidate page; they do not count Collections
or enumerate all subject pairs. Current active-unfenced account public-view discovery filters public list candidates;
known-ID public/unlisted readability remains separate native Access authority.

One page costs one indexed subject-keyset statement plus two source statements and one apply statement per subject,
with the native transaction envelopes. A stamp-only advance pays a rolled-back apply plus one operational apply;
a concurrent public change retries in the command envelope within the original deadline.
Total finite work follows only the changed Collection's distinct subjects
and their occurrences, never unrelated Collections, subjects, member history or partitions.
`collection-publication-growth.test.ts` exercises actual commands, default work-module effects, retained observations,
zero-first/reverse delivery, retries, duplicate occurrences, deletion, finite continuation, native rows/blocks/statements
and three-scale growth. `collection-reads.test.ts` retains the fixed-statement subject-read regression and awaits
actual effect/workflow completion before asserting the new published count. `collection-http.test.ts` uses native
Auth registration/suspension to prove old bearer401, no-session sign-in refusal, anonymous known-ID readability and
current curator discovery. This slice makes no terminal erasure or legacy rollout-completion claim.

### Public Collection discovery source

`collection-discovery-source.ts` exports `publicCollectionDiscoverySource({pool}): CollectionDiscoverySource`
and the local types `CollectionDiscoveryKey`, `CollectionDiscoveryPosition`, `CollectionDiscoveryQuery`,
`CollectionDiscoveryOperands`, `CollectionPresentationKind`, `CollectionDiscoveryRecency`,
`CollectionDiscoveryIndexableValue`, `CollectionDiscoveryItem`, `CollectionDiscoverySnapshot`,
`CollectionDiscoveryPage` and `CollectionDiscoveryCensus`. Search imports these through the installed native
adapter without treating a Collection as a Subject. Content consumes the resulting Collection variant through
Search's existing union. Commerce owns native operands and disclosure; the Search adapter owns receiving and
current-card readback.

- `read(partition, ids, query?, {deadline})` accepts 0..100 full `{route,id}` keys in one partition, deduplicates
  and sorts `(route,id)`. It returns `status:'available'`, a native `stamp:{partition,epoch,position}` and one
  item per distinct key. Query and deadline are optional native composition inputs from Search.
- `page(partition, after, limit, query?, {deadline})` accepts a full key or null and 1..100; it reads at most
  that many raw active-public keys from `collection_sitemap_public_page`, in `(route,collection_id)` order.
  Every raw key consumes the bound, even without an indexable witness. Decision: full pages continue after the
  last examined key; short pages end, allowing one final empty page at an exact multiple. Rebuilding starts again
  at null using current native truth. Query ranking never changes the raw identity frontier.
- Available items are `status:'indexable'` plus `value:{kind:'collection',key,revision,title,description,
  presentationKind,coverMediaId,membershipKind,output,operands}`. The explicit `operands.presentationKind` is
  either `{kind:'mixed'}` or `{kind:'owner',id}` and is separate from curated/dynamic `membershipKind`. Curated
  `output` is null. Saved dynamic output is only `{route,collectionId,generation}`, verified by the installed
  `collection-source-output-head.sql` Publication witness, its Core commit and current source fence. No rule,
  personal population, private totals or member lists cross.
- `operands.subjectMembership` is null unless requested, then it tests the exact currently selected curated
  membership or exact dynamic output generation with indexed `EXISTS`; `operands.popularity` is null unless
  requested, then it contains the exact public follow aggregate as decimal text. Missing/stale aggregate authority
  returns `follow_count_unavailable`, never an inferred zero. The root health observation and count values are
  carried in the source stamp/operand observation for currentness. `operands.recency` is
  `(updatedAtEpochMicros,route,id)`: curated committed `updated_at` is calculated as exact SQL integer microseconds
  serialized to decimal text; dynamic is null until the publication authority supplies a committed timestamp.
- Search orders recency newest first with nulls last, popularity descending, and all ties by ascending full
  `(route,id)`. It preserves the source's raw ascending identity page frontier and can sort only admitted
  candidates with the operands.
- Hidden/deleted/absent keys return `status:'withdrawn'` with the key alone. Public dynamic rows without a current
  witness return `status:'unavailable',reason:'selected_publication_witness_unavailable'`, also without metadata.
  Built-ins without a saved output witness and de-identified retained dynamics remain unavailable: the installed
  head reader does not supply their needed retained-output discovery witness. Pending B leaves verified A selected.
- Missing/fenced/moved native partitions return `status:'unavailable',reason:'native_partition_unavailable'`;
  page `next` is null in that case and must not be interpreted as successful exhaustion.
- `count(partition)` returns `status:'unavailable',reason:'native_collection_population_evidence_unavailable'`.
  There is no installed maintained native census producer. This performs no scan and certifies neither zero nor
  a query count.

The raw-key limit also bounds native publication probes: `read` and `page` use one read-only owner snapshot, one
partition read and one key/page statement, then at most one installed selected-output point statement per
eligible saved dynamic key (100 maximum). Optional exact Subject filtering adds at most two set-based indexed
membership statements; popularity adds one aggregate batch and one root health/currentness observation. Returned
candidate and publication rows remain input-bounded; publication join row visits and buffer blocks are not
inferred from result cardinality. Search's installed mixed reader admits 200 identities total, groups by native
partition and calls this source and card hydration in batches of at most 100 (two batches for a same-partition
full lookahead). Each hydration repeats two current snapshots with two Access batches, bounded member-preview
reads, optional exact membership and popularity operands, Account/Subject disclosure observations, and a final
source currentness read. Repeated caller retries repeat this work; the read-only discovery path creates no command,
receipt, write lock, cleanup or background job. These are source-derived bounds, not measured growth results.

One repeatable-read native transaction supplies the existing public-listing stamp and values; the position is
Core's actual partition position serialized as decimal text, never a timestamp/revision substitute. Work is
bounded by one partition read, one key/page statement and at most 100 installed Publication point probes.
Collection updated/deleted/listing-changed events already carry Collection IDs; use their routable keys to reread
current truth on delivery. Search must apply snapshots by `(epoch,BigInt(position))`, withhold unavailable values,
and never let an older positive overwrite newer withdrawal. There is no transport authority flag/store/clock.
The existing terminal public-output custody and de-identification inventory remains unchanged.

The following **constructed examples** document response shapes for Search and Content; they are not runtime
proof. For a curated public key `K`, a read can return:

```ts
{status:'available', stamp:{partition:2,epoch:1,position:'42'}, items:[
  {key:K,status:'indexable',value:{kind:'collection',key:K,revision:3,title:'Books',description:null,
    presentationKind:null,coverMediaId:null,membershipKind:'curated',output:null,operands:{
      presentationKind:{kind:'mixed'},subjectMembership:null,popularity:null,recency:['1793870400000000',K.route,K.id]}}}
]}
```

After withdrawal the current read can return `{status:'available',stamp:{partition:2,epoch:1,position:'43'},
items:[{key:K,status:'withdrawn'}]}`. A public saved dynamic uses the same value shape with
`membershipKind:'dynamic',output:{route:K.route,collectionId:K.id,generation:G}` only after native verification.
No member count accompanies it. Current viewer hydration belongs to the separate Commerce
`readPublicCollectionDiscoverySummaries(dependencies, ids, context)` delivery; no summary placeholder is exposed.
`test/library/collection-discovery-source.test.ts` exercises native product-created curated/saved output,
exclusions, selected A/pending B, replay/rebuild paging, bounds and delayed delivery after withdrawal.

The receiving signatures are `publicCollectionDiscoverySource({pool}): CollectionDiscoverySource` and
`readPublicCollectionDiscoverySummaries(dependencies, ids, context, query): Promise<PublicCollectionDiscoveryResult>`.
Only a current `status:'indexable'` candidate is eligible for Search indexing, and even then its full key is a hint;
the installed adapter obtains a current `state:'ready'` summary before returning a card. A `state:'unavailable'`
batch has no cards and must retain its reason. The summary fixture also covers a withdrawal/re-publication crossing
two fresh snapshots, where final disclosure returns `changed`, then a fresh read resolves the still-selected A
while its new episode is pending. Retained dynamic output without its native witness remains unavailable; no
second Home writer or output engine is introduced.

### Collection sitemap candidate discovery

- Touches: one partition-local route/id partial B-tree range, at most `B` active/public candidates, `B <= 4000`; no member or private-state relation and no all-partition enumeration.
- Bound: `O(B)` rows, one statement, `O(log N + B)` blocks independent of private/unlisted/deleted population. This is candidate discovery; the eventual feed separately budgets partitions and live anonymous authority checks.
- Growth check: `test/library/growth-sitemap-discovery.test.ts`: `Collection sitemap discovery cost stays bounded as public and hidden Collections grow`, `[256, 1024, 4096]`, first and continuation pages, no planner pins.

### Collection sitemap page

- Touches: At most four partition-interval partial-index seeks yielding at most `4L` candidates, bounded partition epoch reads and existing anonymous disclosure/gate probes per candidate. No member, subject, progress, copy or private-state population scan.
- Bound: `O(Q + L)` rows and statements and `O((Q + L) log N)` blocks, with `Q <= 4` and `L <= 1000`, independent of the total Collection, member or curator population. Sparse traversal work carries across pages.
- Growth check: `test/library/growth-sitemap.test.ts`: `Collection sitemap page cost stays bounded as Collections and hidden candidates grow`, first and continuation pages with listed, filtered and denied candidates grown separately, including empty partitions and routes. Rows and statements stay constant; blocks stay logarithmic. The shared growth classifier counts catalog probes.

### Private Collection pins

[Library pins](../../../../docs/library-pins.md) owns the wire and preference rules. `pin-routes.ts` mounts
`library_pin.list`, `library_pin.put` and `library_pin.delete` under `personal_library`; scopes are
`library_pin:list` and `library_pin:update`. `pins.ts` uses the native prepared own-account runner and common
Collection point reader. A new target's read is prepared before owner checkout; exact receipts precede fresh
business failures. Existing pins remain reorderable/removable without target permission. No Collection grants,
materialization, owner fact sequence or Everything source version is written.

`library.collection_pins` has one `(route, account_id)` row containing at most 100 UUIDs and a retained list
revision. GET never initializes it and resolves only the returned IDs after releasing the owner snapshot.
The cursor uses the shared codec, owner/limit binding and revision/ordinal position. Work is one bounded owner
record plus O(returned limit) native Collection and Access points and their output bytes; off-page targets and
personal histories are never read. The native growth receiver grows unrelated owners and the target home while
keeping the selected preference and returned neighbourhood fixed.

Retention inventory/handoff: erase the entire `library.collection_pins` row by its exact `(route, account_id)`
primary key during terminal Library account erasure, including an empty retained revision. Unpin has no archive
or restore period: it is preference state. The native owner share fence holds through commit and prevents late
writes. Shared receipt locators are `(partition_no, principal_kind='account', principal_id=account_id,
command_kind IN ('library.pin.put','library.pin.delete'), idempotency_key)` in `core.receipt`; response is only
`{revision}`, but request digests and keys are private evidence. Each effective change emits exactly one
`com.rezics.library.pin.updated.v1` event, `subject=account_id`, `{collectionId}`. Its native exact locator is
`(partition_no, position, event_seq)` in `core.outbox`, recorded by the ordinary command envelope.
These private IDs/evidence follow shared history minimization and delivery custody; this module adds no
participant acknowledgement and does not claim complete account erasure. Built-in pin integration remains
separately required through the common Collection reader and its frozen native suite.

### Owner-selected Collection presentation

Collection lists opt into an ordered preview with `view=FULL&preview=3` and a limit of at most 20.
The default list remains 20 and the ordinary maximum remains 100. Only opted-in entries add
`previewMembers: {subjectId, subject}[]` and `previewStatus: 'ready' | 'pending'`. Occurrence notes and
personal facts are excluded. Repeated occurrences remain editable, but a canonical subject occupies one slot.

`collection-preview.ts` uses one same-home native parent/member prefix statement. Each selected curated
parent receives an equal share of the global 100 raw-key budget, with indexed ordinal seeks. Retained/deleted occurrences consume that same allowance and never
contribute members. Exact-budget prefixes remain pending without an additional raw lookahead. One current
Semantic summary batch accepts at most 100 original IDs and independently checks original and terminal
disclosure and revisions. Collection authorization, revision and source generation are checked before the
prefix and after projection. The native writer generation also fences the batch after projection,
including member retention/purge changes that need not advance the metadata revision. A changed observation returns typed unavailable. Ready means three actual
visible canonical members were found or the addressed native prefix was exhausted; pending returns no partial
members. Dynamic sources and unfinished sparse prefixes remain pending. A three-member preview proves no
dominant Type, whole-Source readiness or complete absence of cover images.

Anonymous previews use the existing current public read eligibility and the actual anonymous Actor. The
direct preview executes no writes, operational transaction or retained preparation, and never substitutes a
curator. Metadata-only list/detail requests do not invoke a preparation producer. Collection list previews remain
read-only for every viewer; only the common Members GET may reserve preparation because it carries the exact
current Source and filter binding.

The exact producer declarations include `id | ordinal`. Native reservation, touch and step admission persist
private episodes and locator-only intents. `readRetainedDefinition` recovers their exact canonical meaning and
immutable accepted release only on the same live, fenced client; `readWorkDefinition` combines it with current
native Source identity and observation on that client. The selected consumer admits its released Source call only
with the complete declared bound, then applies the returned page after current Source, Scope, owner and episode
checks. Prepared-result reads still require their committed selected completion and current disclosure authority.
Native metadata reservations retain route-leading owner controls, exact-basis live uniqueness and indexed
LRU/idle retirement. `createMembersPreparation` uses Core request admission and current `collection:read`;
duplicate admission neither touches nor enqueues. An explicit History original registers the actual
reservation original and locator-only intent on the same transaction. The returned private transfers retain their
original deadline and Pool and can be consumed only after successful COMMIT; a locator grants no transfer authority.
Reserve and touch pass the same `collectionReadEligibility` producer as the mounted reader for the exact Collection
resource; private evidence still falls through to the curator grant path.
Runtime admission (`runtime: true`) opens that History original from documented static bounds; it does not require
a NativeCollectionWork parent. The native runtime association, selected apply/completion and bounded cleanup bodies
are retained for that integration. Metadata-only reservation does not install an original association or capture
current Source/physical authority.

The default `library.membersPreparation` consumer registers through `SelectedRuntime.registerMembersStep`.
Each selected invocation obtains a fresh executor-issued original with one absolute deadline. Selection commits and
releases its client before Source; apply and reached failure use the producer's held native association and the same
deadline. Committed replay returns its stored outcome without dispatching Source or renewing admission.
Actual SDK workflow/step coordinates are private indexed lookup data, never authority. Members binds those coordinates
to the producer's exact selected native tuple inside apply/failure and retains them on its own header.

The installed Search `members-preparation` work context uses `sourcePrefix`/`evaluate` for id order and
`ordinalPrefix` for curated order. The Source body opens a genuine new operational transaction under the selected
invocation's unchanged deadline; no closed transaction or expired request transfer crosses the handoff. Its fixed
bound includes repeated metadata and source-state checks. It retains at most a 4096-byte frontier and advances at
most 100 raw keys per step. Later native getters use the actual client's immutable captured release and
Source/Scope metadata. Apply rechecks the current owner, episode, incarnation, generation and complete observation;
exhaustion commits a complete result only after these checks. A generation repair drains at most 100 results,
advances the exact version and retains a private repair checkpoint until child-first removal finishes; its next step
has the native version's deterministic continuation ID. Every successful continuation is enqueued on the apply transaction.

Prepared-result reads independently require a committed native selected completion with the exact header version,
original digest, restore generation and reserved tuple, then current Source/Scope and disclosure. Missing native
completion is unavailable, never ready empty. Index rows, raw exhaustion and SDK workflow success confer no access.
The retained-result reader is installed for integration. Mounted filtered reads retain the existing direct reader
and its cursor format until the complete C3 parent and prepared/direct dispatch are installed. The page retains
canonical subjects without inventing occurrence IDs, notes or times.
Its session query retries preparing pages only while the same viewer/navigation lifetime remains current.
A failed Members read preserves the authorized Collection shell and original cursor/filter address; recovery is an
explicit read. HTTP 202 alone means preparing, 503 means unavailable, other read failures mean failed, and only a
successful native page means ready. Status recovery cannot run during editing, move/removal work or frozen drafts. Existing
Collection note reading, Dynamic recovery, locale, mutation and uncertain-intent behavior remain in place.

### Members costs and unavailable authority

- Touches: [named local SQL ceilings](members-preparation-cost.ts) cover owner lock/insert, bounded definition and LRU
  reads, native reservation/association, step/header/result/original reads, touch/apply/reset/failure and idle/drain
  operations. Every ceiling names all eight axes. Empty, failed and rolled-back dispatches retain their price;
  repeated attempts add it again. Core/Access, immutable releases and Source/Search work are separate producer costs.
- Bound: existing filtered-list budgets and the stronger 100-raw-key Members bound remain authoritative. Named-field
  composition avoids Accounts/Source tuple-order differences. [Approved C3](members-preparation-contract.md#approved-c3-composition)
  keeps 16 statements for the Members body and documents constant History registration (464), receiving/readback
  (429), every transfer, Core/Access, executor controls, retries and cleanup as a static equation.
  Production Source and native authority declarations remain absent for useful prepared pages. Runtime admission
  opens History from those bounds without a NativeCollectionWork parent. Metadata reservations, duplicate and
  actual-read touch paths remain independent. A complete whole-call Source/Library declaration is also required for
  native product acceptance.
- Decision: Reserve and touch use Core-minted Access time; the injected KernelClock controls only Members idle
  timestamps and expiry, while request deadlines remain wall-clock budgets.
- Growth check: the focused reservation/concurrency/rollback, real-default-consumer, stale/terminal and mounted
  recovery cases are authored but unrun. Compiler status establishes no native budget, finite useful page or erasure
  acceptance. The controller owns those deferred checks.

The selected producer supplies lifetime-safe selection, apply, reached failure and committed replay.
`MEMBERS_SELECTED_CHILDREN` declares each owned native SQL dispatch by literal text, bound and named cost, and
`SelectedInvocation.source` uses the complete static Source declaration. Unknown Source statements or multiplicity
still refuse before useful I/O. Final completion follows the authentic Source result plus fresh current Source,
Scope, owner and episode checks in the apply transaction; a retained locator or serializable bound grants none of
that authority. Runtime admission opens History through the Work execution port from static bounds.
Library A5's existing participant probes and drains added results, headers (including bases/frontiers/original
associations and selected lookup coordinates) and owner controls in child-first order. This local inventory is not shared-history minimization,
all-copy absence or a blanket erasure/restore acknowledgement.

`members-preparation-budget.ts` supplies the documented static equation: Members, History registration,
receiving/readback, Core, Access, Source resolve/verify, executor, retry, rollback and cleanup must all have
disjoint declarations. Missing declarations return typed unavailable. This describes bounds; it does not
allocate dispatch authority or transfer children from a caller ledger. Durable cross-request registration,
the released Source declaration and final current physical Source authority remain required producer
dependencies; this equation does not enable the adapters.

Decision: NativeCollectionWork remains the Library SQL observer for identity, catalogue, Search and publication.
The selected Members Source declares its whole bounded path statically while nested Search query owners retain
their existing ledger; History originals open through Work's `openWorkExecutionOriginal` port.
`runMembersPreparationRequest` opens History from those bounds, commits the native episode before Source, and
runs cleanup on success or failure. History's registration/readback prices come from its exports. Native
registration, Source authority, result production and mounted dispatch remain separate required runtime work.

Decision: mixed reservation batches preserve their exact reused episodes while evicting the least recently read
other live headers; reuse never touches LRU time. Unbound `readWorkDefinition` returns null until Source supplies
its complete native binding, independently of successful reservation and exact step admission.

The existing Collection POST/PATCH accept optional `presentationKind` and `coverMediaId`; PATCH keeps its numeric
revision CAS. Omission preserves a choice, null clears it. `collection-presentation.ts` validates a new exact TypeId
against the active definitions release, without changing members or accepted personal profile pins. Stored choices
survive a later release that lacks that Type; clients apply their explicit rendering fallback. Selection preparation
releases every foreign home before the native Collection command checks current authorization and its receipt.
Business validation failures are deferred to the fresh command body, so an authorized exact replay retains the native
receipt, while current authorization, curator fencing and digest-conflict behavior still apply before replay.

The sole transport composition is `http/kernel.ts` → `collectionRoutes`, which supplies the trusted route key.
Existing imported cover facts come from Content's `checkMediaObject(..., 'cover')`. Authority comes separately from
`decideDownload` with the installed actor/Access, trusted route key/deadline and an actual AVIF/WebP variant. The
original imported subject/container, tuple/source and variant remain authoritative. No Collection container, claim,
upload, grant or retention reservation is created. Every list/detail viewer, including anonymous viewers, receives
only a currently authorized existing `CoverSummary`; the storage key and source URL are never a Collection URL.
The curator with update scope may also receive the configured ID. After foreign waits, reads recheck native
Collection authorization, revision and source generation; a changed source returns unavailable rather than a stale
positive. Metadata GET starts no work and creates no header, grant, receipt or event.

The read seam is `collectionPresentation` plus `collection-reads.ts`'s `present`. `collectionKind` projects stored
metadata directly: an unset choice returns null/`mixed` and every member uses its own Type's hints immediately;
a stored explicit choice returns `owner`, including a Type retired from the current release. Empty and logical
dynamic Collections also return `mixed`. Neither path selects an audience, reads kind observations, prepares Kind
work or checks kind currentness. Collection metadata authorization remains with the native reader; current cover
checks after foreign waits remain independent. The default work module no longer registers the automatic Kind
workflow or its mutation effects.

The former automatic reduction, preparation, admission and evidence modules are retained only where shared native
contracts or retained-data cleanup still reference them. They are not prerequisites for Collection presentation.
Explicit Type/catalogue publication remains independent. Ordered member-cover derivation keeps its existing Source
and disclosure contract. The bounded FULL fact integration at `views.ts`'s `fullMembers` consumes Semantic's admitted
batch through `attachCollectionListFacts`, as described below. Logical dynamic readers share the same presentation
fields without another metadata table or writes on GET.

Retention inventory under the existing Library A5 and Accounts shared-history ownership:

- `library.collection.presentation_kind` and `cover_media_id` are nullable values on the existing routed row. Ordinary
  deletion retains them for the same exact 720-hour episode; restore updates the same row and preserves them. Terminal
  removal of that row removes both values. There is no private backup, new participant or independent cleanup ACK.
- Native `library.collection.create`/`library.collection.update` receipts in `core.receipt.response` contain the returned
  Collection, hence both fields, including cleared nulls. Their exact existing receipt locator and account identity
  belong to Accounts' `command-receipt/v1` custody and Library's account-erasure inventory.
- Existing `com.rezics.library.collection.updated.v1`/listing events contain locators/publication state only; no selected
  Type or cover value is added to outbox data. Existing Collection listing work consumes that event; no new DBOS input,
  workflow output, object-store copy, worker or cache is introduced. This inventory is not universal cleanup proof.

Cost for owner metadata:

- Touches: native current Collection/curator/resource authorization, one active release and immutable Type lookup for a
  new nonnull selection, exact row CAS/receipt/event and the existing keyset list. No membership scan or history walk.
- Bound: fixed point operations per command/read, indexed logarithmic block growth; lists retain their 100-row cap.
- Growth check: `collection-presentation-growth.test.ts` exercises successful/stale/denied/replayed commands and exact
  detail plus genuine first/deep keyset cursors at 64/512/4096 unrelated same-owner/foreign rows and receipts.

Cost for existing owner cover:

- Touches: one configured imported reference and actual native variant/source/subject/Access points, a repeated reference
  fact check and the final native Collection/source check after released foreign anchors. Each selected row on a list
  pays its own current cover checks; rows without a configured cover need none of that work.
- Bound: fixed exact reference/variant costs per selected row; no per-member metadata requests, image bytes, full curated
  scan or worker runtime. Unproved member fallback remains pending and is not a cost waiver for its separate producer.
- Growth check: the same native suite grows unrelated media variants/source tuples/history/grants, captures actual
  statements/plans/rows/blocks/wire bytes across registered pools, and covers current source-hidden/tuple/media loss,
  viewer scope reduction and a real late Collection visibility change. Shared capture rules and allowances are unchanged.

### Selected occurrence removal and transfer

`POST /v1/collections/{collectionId}/members:batchRemove` accepts `{revision,memberIds}` and returns
`{collection,removed:[{memberId,deletionId,revision}]}`. `members:move` accepts the same selection plus
`destinationCollectionId`, `destinationRevision` and required `after` (null means first), returning
`{source,destination,members}`. Both use the existing Collections gate, update scope/grants, closed noncoercing JSON,
Idempotency-Key, owning partition command envelope and existing member-changed events. IDs are distinct routable
occurrence identities, with 1–100 selected occurrences. The previous per-member move remains an intra-Collection reorder.

Removal checks current original and terminal disclosure, including retained addressed rows on replay. It locks the current parent and exact selected live keys, validates the whole selection, and calls the same
retained-deletion statement as single removal. Every episode keeps its own ID, note, added time, original ordinal
and exact 720-hour cutoff. All episodes share the one resulting parent revision; existing exact episode Undo
remains independent of unrelated sibling writes. The parent count, revision and source generation advance once.

Transfer requires two distinct live curated Collections with the same immutable curator and exact route. Mixed
curators/routes return 409; a same-Collection request returns 400. Native `resourceAuthorizationPage` prepares one
immutable two-resource page and applies the actual Access formula before receipt lookup. The live curator share
fence remains held through commit. Current original/terminal subject disclosure is prepared after parent authority,
releasing owning reads before subject-home visits; the transaction checks those exact immutable subject IDs.
Replay rechecks both current parent grants and any selected occurrences now in the destination before returning
stored member data. Destination anchors require the same subject readability.

One transaction locks both parents, compares both supplied revisions, checks destination capacity and all selected
source rows, and transfers the actual rows in source ordinal order. IDs, subject IDs, notes and added times survive.
There is no source deletion episode. Independent previously retained occurrences remain independent. Ordinal gap
exhaustion uses the shared bounded local ordinal planner, defers the existing unique constraint for
that transaction, then window rekeying/transfer and both parent updates commit atomically. An exhausted window instead
admits the separately authorized destination repair and returns `503` with no transfer success receipt. Source survivor order is unchanged.
Each parent advances count/revision/source generation once; destination order epoch advances once when respaced.
Per-occurrence existing events feed the native monotonic listing producer, including duplicate survivors and all
public/private combinations. No public count is written by the command.

Cost: parent and occurrence validation uses exact route/Collection/member point keys, O(selected log N), with at
most 100 selected changes and two parent keys. Subject preparation visits at most 101 distinct originals, in the
existing raw-100 helper pages. Destination placement examines at most 128 resting occurrences and allocates at most 100 selected keys; retained repair follows the bounded order-work contract above.
Retained history is never searched. `collection-batch-growth.test.ts` adds API rollback/privacy/lifecycle coverage
and native 64/512/4096 live/retained/unrelated growth at fixed batches 1 and 100, including fixed full destinations; captures use the existing inclusive
Access, receipt, custody, outbox and listing accounting with unchanged bounds and raw plans/bytes.

### Private Collection occurrence structure history

Curators of ordinary curated Collections can page the private structure stream at
`GET /v1/collections/{collectionId}/structure-history` and compare one or two addressed recorded changes at
`GET /v1/collections/{collectionId}/structure-history/compare`. The stream records successful occurrence add, note,
move, deletion, restore and same-home transfer effects inside the existing member writer transaction. A transfer
records a source removal and destination addition atomically with the same occurrence identity. Batch changes remain
separate addressed deltas. Replay, rejected writes, rollback, present-member skips and no-op notes do not add rows.

Decision: Keep at most 1,000 deltas per Collection and 16 operation groups per occurrence (at most 32 rows); cap each before/after operand at 32,768 serialized bytes.

Each delta returns its signed address, native operation and recorded time, exact occurrence ID, member revision, and
bounded before/after states. It does not return a Subject ID or a write operand. Subject enrichment is explicitly
`withheld`; curators can still distinguish repeated occurrences by their separate member IDs. The current
Collection read establishes current curator/account authority before and after each bounded journal read. The route
uses the existing `collection:update` action and account lifetime in both cursors and addresses. Responses are
`private, no-store`. Decision: operationIds are `collection.structure_history_list` and
`collection.structure_history_compare`, matching metadata history's `<resource>.<verb>` pair.

Pages return at most 50 deltas plus one lookahead, and comparisons read at most two selected rows. Each Collection's
head serializes its native change number; opaque cursors and addresses bind the Collection, curator account lifetime,
structure stream and retained coverage basis. Coverage distinguishes known recorded changes, pruned gaps, and
pre-installation history that remains unknown. New Collections have coverage from creation. The journal never
reconstructs an old snapshot from current ordinal keys or scans all members. Placement context stores addressed
neighbor member IDs when observed; a restored deleted occurrence reports its earlier placement as unavailable.
Physical respacing and order repair are not logical movement.

History endpoints are private, current-curator only and `no-store`. They recheck the current curator and active
account authority after reading the bounded journal page. Historical Subject context is explicitly withheld and raw
Subject IDs are not returned; an authorized occurrence change remains inspectable without current Subject
enrichment. Existing public Collection readers and `collection_listing_history` remain unchanged. Collection purge
cascades its history head and changes; curator erasure removes the private head when Collection ownership is retired;
terminal member purge erases that occurrence's retained changes through its existing bounded member-delete lifecycle
path.

Cost: one current Collection authority read before and after a fixed repeatable-read journal page, at most 51 raw
rows for a page, or two indexed address reads for comparison. Append and retention use the per-Collection change
index and per-occurrence operation index. A member purge removes at most 32 retained rows; a Collection retains at
most 1,000. No foreign Subject calls or Library connection are held during external observations.

### FULL member facts cost

See the [FULL Collection member facts runtime contract](#full-collection-member-facts) for API, authority and
native work-context requirements.

Cost: one <=100 raw-original fact batch plus the bounded shared summary batch, exact identity reads and repeated native
Collection/keyset page. Each member returns <=4 configured properties with <=3 actual values each. Raw IDs, source work,
rows, statements, blocks and bytes remain independent inclusive bounds; no native allowance changes or hydration waiver.
`collection-list-facts.test.ts` supplies native API/persona, configuration, concealment, tuple/identity/source-race and
raw-width cases. `collection-list-facts-growth.test.ts` measures the whole fixed native page and its actual helpers at
64/512/4096 unrelated fact/history populations, including the authenticated Collection viewer overlay, failed page
finalization and private/source-change work.

### FULL shelf facts and viewer overlay cost

Let `K<=100` be the returned page and `U<=K` its distinct valid original Subject IDs. The native shelf/Entry page
examines at most `K+1` keys; the lookahead contributes only to `next`. The Semantic facts helper receives at most `K`
raw occurrences, including duplicate occurrences, and the shared summary receives at most `U` distinct terminal IDs.
Before and after Semantic disclosure, identity mappings cover at most `U` originals; the Semantic producer also
re-observes each admitted source/terminal, active release, account and source tuple, and checks up to `4*3*K` selected
fact values. At the maximum page this is at most 1,200 related item references, handled by at most 12 batches of 100
IDs; source observations, SQL statements and blocks depend on the actual homes and indexes touched, not shelf
population. `shelf-viewer-currentness-growth.test.ts` measures the ordered shelf route and post-overlay source reread
at 64/512/4096 unrelated same-owner Entry rows with all participating backends captured.

FULL reauthorization repeats the same native page query once after foreign reads; it compares the ordered rows,
score descriptor and whether lookahead exists, while expiring cursor bytes may differ. The caller overlay then admits
at most `K` returned rows: one bounded preparation/currentness path, one owner repeatable-read transaction and a final
identity/account/question check. Viewer output serialization remains capped at 65,536 bytes. The fact attachment adds
no command receipt, write lock, retry loop, cleanup phase or background job. If the ordinary shelf read first needs
generation initialization, its existing maintenance command, receipt, partition deadline, retries and any cleanup
remain additional costs under the shelf-maintenance contract. Every acquired pool/source connection and repeated
authority statement remains in the inclusive cost. Personal-score ordering aborts unavailable by default, so this is
not a source for whole-owner currentness or an available score order.

After viewer facts finish, the shelf caller repeats the exact native page query once more and compares ordered raw
entries, score descriptor and lookahead presence. It returns the original cursor bytes. A changed, denied or unavailable
page returns `semantic_not_ready`; optional viewer facts remain optional only when this final page is current. This
adds at most `K+1` native keys and one bounded page serialization to the caller; it does not run the Semantic fact
producer again. The same post-overlay rule applies to Collection member reads, whose source-only recheck costs one
bounded page and lookahead without repeating FULL fact attachment.

### Native identity scope planning and current seals

The canonical identity Source admits at most 100 raw keys per page. Its aggregate input is independently capped at 256; native row and identity-metadata bounds remain separate. The aggregate limit does not raise the per-page Source cap. The [Library performance contract](performance-contract.md#native-identity-scope-planning-and-current-seals) owns participant custody and cost.

Decision: the fixed Library step drains each admitted Source plan from its persisted six-driver frontier and applies OLD, NEW, first-apply and handoff effects through exact receiving receipts; foreign-home and public/frozen authority remain named owner handoffs.

### Members preparation funding

`members-preparation-budget.ts` retains the existing complete parent declaration and child-transfer protocol.
The request-side Members, Core, Access, executor controls, retries, rollback and cleanup terms stay separate from
the selected Work Source declaration. The latter is a static dispatch bound and creates no allowance or Source
authority; Search's existing per-operation ledger remains inside its own producer.

Decision: prepay the complete operational History child once and bind its single-use original to the parent's
Pool, WorkClient and absolute deadline; retries and committed transfers share that allocation.

Fund that original from an existing `NativeCollectionWork` allocation with the complete History declaration.
Disjoint cleanup and other children retain their original reservations; no replacement parent is constructed.

The trusted `reserve` option `history` passes that original to Core. Only new native reservations register their
exact canonical bytes and locator-only intent through the positioned History producer, replacing their existing
enqueue in the same transaction. Resolve, verify, receive, replay and retirement transfers activate only after
Core's actual COMMIT. Duplicate admission produces no new registration. Calls without this option retain the
reservation protocol and its existing statement schedule.

This request-side declaration does not fund or authorize the selected Source phase. The selected Work path uses its
own same-client Source and currentness checks, then applies or records an unavailable outcome through the original
History/Work execution. Result disclosure and deletion cleanup continue to use their existing native authority.

`MembersPreparation.readRetainedDefinition` recovers the exact owner/Collection-bound canonical definition after
same-client native episode admission and immutable-release validation. `readWorkDefinition` returns it only with
the current native Source identity and observation on that client. Obsolete or stale episodes return null; the
retained complete flag remains data and cannot replace a fresh Source check.

### Retained Kind controls

Collection presentation no longer invokes automatic Kind admission, consent, raw input, Type evidence or
currentness. The former derivation worker and its mutation effects have been removed. Retained native contracts
remain available to their shared callers; they are not release prerequisites for mixed or explicit presentation.
`collection-kind-consent.ts` retains its enrollment, locked adoption, invalidation and receipt checks. Account erasure
still pages existing references through Library's owned graph, cascading original controls, raw intervals and
transition receipts. `collection-kind-work.ts` retains the retirement helpers for exact native custody and bounded
child cleanup. Existing Type/catalogue publication, Members preparation and ordinary authorization remain independent.

### Native foreign listing copies

The finite positive Source producer records raw drivers, retained references, mapping claims, generation/frontier updates and its writer/capture fence in the native transaction that seals the copy. The Source consumer follows exact effect-key and disposition pages until an explicit short page proves exhaustion, then checks the same current seal. Missing, changed or unsealed evidence stays unavailable; failed reads preserve the prior committed result.

Positive retirement requires current Source and writer fences, durable Source custody and terminal transfer, committed receiving guards, current Account reversal settlement, exhaustive same-home verification and the current Library seal before History records completion. Final maintenance, root and all-copy closure retain their own authorities. No participant infers another owner's ACK or completion.

### Cost: foreign listing copy and negative cleanup

- Touches: one exact Collection/truth/write-basis/outbox-role source and released native role homes, then the
  exact Subject pair/version and listing aggregate through the live-copy gate. Local personal copies retain
  their existing local transaction. Negative cleanup seeks only the retained pair/version and aggregate;
  terminal cleanup may delete those identities, while nonterminal cleanup updates an existing exclusion cut.
- Bound: original live occurrences <=5,000; original events <=100 with 101 lookahead and <=65 original roles
  per event before the final <=64-account distinct roster refusal. Key/payload/roster bounds are 1/8/8 KiB.
  Source and Subject acquisition never overlap. All eight axes (`candidateKeys`, `identityMetadataRows`,
  `nativeRows`, `nativePoints`, `witnessKeys`, `statements`, `bytes`, `emptySeeks`) include the actual source,
  role holds, guard/inventory children and original command/event costs described in Access. Negative seeks,
  equal/stale results, failed admission and operational rollback followed by a public-change command are charged,
  including repeated/refused dispatch. No fully spent local Accounts admission or Semantic/History allowance
  funds those children; the complete composed native total remains unknown until actual child terms arrive.
- Growth check: `test/access/live-copy.test.ts` authors the actual foreign positive, immutable guard, repeated
  negative/no-new-payload and deletion/recovery outcomes. Existing listing and History acceptance remains intact;
  execution and measured physical/failure/repeat/rollback work are deferred to controller integration.

### Members reservation expiry frontier

The reservation/result schema and native reservation bodies already exist. `members_preparation_expiry` adds a
route-leading live-header frontier ordered by idle read time; maintenance can retire a bounded page without
scanning owners or retained results. No second reservation schema or allocation API is introduced.

Decision: preserve the native reservation and shared child-transfer allocator; extend its complete declarations
with own-property validation and pre-funded rollback/cleanup after expiry, keeping Source authority independent.

The budget tests retain existing admission, concurrency, completion, failure and expiry assertions and add
inherited-declaration refusal and terminal-control settlement after expiry. Numerical accounting does not prove
native Source currentness. The producer, current physical Source binding, prepared readback and cleanup remain
required before the funded journey can return useful results.
`identity-original-work.ts` exports strict owner-literal component declarations and
`assembleLibraryIdentityOriginalComponents`. Each component contains all eight axes and zero engine requests;
composition rejects foreign components, nonintegral/unbounded multiplicities and overflow. Literal bytes include
SQL and original serialized binds; dynamically admitted result projections remain required operands for unrestricted planning. Checkout
is exactly one native point and zero on the other seven axes. Component assembly grants no funding. The installed selected Library data declaration is derived from the guarded
composition below. `collection-source-work.ts` re-exports this additive declaration region.

`assembleLibraryIdentitySelectedBodies()` composes the actual native selected body components using the
adopted Source schedule `discovery=0, plannerSteps=0, effectPages=1, currentVerifications=1,
exhaustedPageRechecks=1, finalFences=0`, with page LIMIT1. There is one locked plan/current capture/admitted
job/seal path inside the page and two more in receiving verification, including genuine sealed zero. Every
path includes all seven current-basis statements for the possible active explicit-output branch: partition,
account, Collection, committed publication, two native fences, capture and current receipt. Native capture
cursor projection bytes include maximum JSON escaping of the schema's <=512-byte after key and <=64-byte
tie. Each current-basis statement prices its actual closed projection. Shared queries use the genuine transaction's deadline/query
surface and perform no checkout. Independent custody retains its own bounded timeout.

The base selected identity SQL term has candidateKeys=1, nativeRows=785, identityMetadataRows=66,
nativePoints=127, witnessKeys=0, statements=34 and emptySeeks=70. Search/current basis statements reserve
`emptySeeks` equal to `nativePoints` (indexed miss slots on partition, account, Collection, publication, two
fences, capture and proof); three current paths compose that 70. The selected page now composes one finite
native custody capture-step ceiling with that term; the installed selected declaration is the resulting sum.
Bytes are the sum of literal SQL, owner-derived maximum serialized binds and each bounded native projection;
the callable assembly returns the exact value. No configured allowance or population estimate enters this derivation. Core controls
are returned separately by reference to the installed `COMMAND_DISPATCH_ALLOWANCE`, with total
`0/2/0/1/0/8/169/1` and zero engine requests; they are not included in this Library SQL term. Core's enforced
`single-no-effect` profile prevents the unbounded ordinary partition error read from being reached. Its
same-client, already-spent cleanup survives failed COMMIT/revocation and must remain disjoint. Ordinary
Library command instrumentation cannot substitute for the authentic Accounts/Core owner adapter.

The installed `withPrepaidIdentitySourceConsumerMaintenance(deps, parent, body)` authenticates the actual
Accounts private grant and constrains its exact Library object. Source's irreversible before-IO schedule is bound
to that original and selected History position; Library consumes each already-spent Source operation claim once.
`LIBRARY_IDENTITY_SELECTED_MISSING_OPERANDS` is empty. Changing page limit1, using the independent page API,
discovery or planner steps on that selected frame refuses before IO. A later original is required for pending or
unbuilt plans. Failure, rollback, callback reentry and restart cannot reopen a claim.

`IDENTITY_HISTORY_ORIGINAL_LIBRARY_DECLARATION` is an own frozen data export with exactly `{work,
engineRequests: 0}`. Its eight-axis work is the selected identity term plus one custody capture-step ceiling above. Static selected pricing imports
only literals/schema-derived bounds; the executable planner and native custody use those same declarations.
This avoids making installed data depend on the initialization order of executable owner modules. The unrestricted
ordinary discovery/planner diagnostics remain separate; their full job/error projections and future workflow
invocations are excluded from this selected declaration.

The selected page's real command uses Source's genuine private adapter to Core `single-no-effect`. Library
observes only the transaction's body SQL. Core controls are charged atomically to the disjoint Source partition,
including its separately held failed-COMMIT rollback. A delegated body observer never becomes checkout custody
that could invalidate the later Core fence/COMMIT. Exact literal recognition remains installed for the page,
verifier and manually reserved native basis statements; unfamiliar SQL refuses before dispatch.

Exhausted Source receiving uses the delivered `single-source-fence` executor through its genuine original adapter.
Both Library verifications stay in the same genuine Source-home command, including sealed zero. Source native
summary/receipt/conflict/component/obligation statements debit Source with their actual binds and closed
projections before IO. The genuine progress event remains intact. This preserves the disjoint Library price;
Source's event, command controls, receiving SQL and cleanup are not smuggled into it. Preparation/checkpoint/finish
with other associations and positive receiving-selection native hold declarations remain separately owned gaps.
The complete `IDENTITY_HISTORY_ORIGINAL_SOURCE_DECLARATION` is absent, so Accounts still refuses whole-parent
child admission. Neither a bounded Library declaration nor an EOF establishes physical retirement closure.

- Touches: the installed Source/History private receiver, before-IO one-shot scheduler, same Library ledger,
  native page/current basis, and genuine Core command profiles. Independent Library planning APIs retain their
  ordinary contracts.
- Bound: selected schedule `0/0/1/1/1/0`, page limit1, three inclusive native current paths, the base 34-statement
  identity term and one closed custody capture-step ceiling. Source controls/body terms remain independently reserved;
  no second ledger or allowance.
- Growth check: authored selected-original positive/zero page/current cases and strict literal/data/observer
  accounting cases. Native/full/growth acceptance remains UNRUN; compiler typing is not private grant or native proof.

`test/library/identity-original-work.test.ts` verifies that the installed selected declaration is present as frozen
own data with the composed eight-axis Library term, while the unrestricted declaration still reports its genuine
missing invocation schedule and projection operands. Selected admission's receiving operands are delivered and its
missing list is empty. This bounded Library term does not make the whole Source/History original available: the
Source declaration, binding-consumer coverage and positive receiving-hold operands remain absent, so authentic
transfer continues to refuse before I/O.

### Native Collection Source capture and custody execution bounds

Canonical Source SQL writes that return no rows consume zero result bytes. The query adapter checks nonempty
serialized result arrays against their declared byte ceiling; an empty driver result does not charge JSON framing
against a zero-result write declaration.

Curated and private owner captures carry null publication provenance. Custody statement admission accepts that
null publication position; a supplied position remains a positive signed-bigint value. Activated output identity
continues to require its native publication transaction and position before custody dispatch.

The native capture regression also invokes selected publication through its command entry after real Source
preparation, preserving the internal failure phase separately from the HTTP problem response.

Selected publication composes Source preparation from canonical state reads, the two additional metadata
observations before and during eligibility, and Access's declared Collection authorization preparation including
its permission transaction. A canonical state read alone cannot fund the native permission queries. Every repeated
Source preparation uses this same declaration; no additional ledger or authorization shortcut is introduced.
Binding declares both its initial native prefix and its mandatory final revalidation. The later preparation
revalidation uses that same full prefix, including command admission, private authority, metadata, Source and scope
currentness; it cannot borrow only the private-authority and Members execution terms.

Decision: one immutable Library-owned custody operation plan is authoritative for capture, finish, hold, retained
revalidation and release; it is shared by the native adapter and original-work composition, with request SQL/binds
and schema-derived serialized projections priced separately and explicit translation to eight-axis native receipts
(`engineRequests=0`).

`native-source-custody-bounds.ts` owns the finite SQL declarations and capture projections. It uses the public pure
`@rezics/bounds` declaration, sum, repeat and ceiling API. A statement bound is the literal SQL byte count plus
the maximum JSON-serialized legal bind vector plus its supported serialized projection. Request and projection
bytes are retained separately in the operation plan. Native SQL has `engineRequests=0`; the eight-axis receipt
adapter asserts that value before dropping only that axis.

The operation ceilings bind exact statements and finite multiplicities:

- `capturePage` = one pool checkout + BEGIN/COMMIT/ROLLBACK + current partition, account, Collection, optional
  activated output provenance, optional capture start or resumed capture read, ensure, both writer fences, one
  advance, and one maximum raw driver. The raw alternative is one of member, entry, entry_deleted, label,
  assignment, session, unit, change, copy, output or active explicit output. Native limits are 1..100, with the
  session parent fixed at one. Capture-step composition uses the larger of this and `finishCapture`.
- `finishCapture` = one pool checkout + transaction controls + current partition/account/Collection and optional
  activated output provenance + both fences + capture read + either prior proof or final finish/receipt.
- `readAndHold` = the same-command current partition/account/Collection and output provenance when applicable,
  both fences, capture read, committed proof and hold lookup/create.
- `revalidateHold` = the retained-owner binding, fences, exact capture read, committed proof, retained hold lookup,
  and terminal-owner check when required. It cannot create a hold or use fresh-read authority.
- `releaseHold` = the retained-owner binding, fences, exact capture read, committed proof, hold lookup, release
  update when unreleased, and terminal-owner check when required. Repeated release remains idempotent.

The same declaration supplies the runtime adapter's per-statement limits. It permits at most one start or resumed
read, one proof or finish, one raw driver page, one checkout for capture/finish, and the stated fixed, optional and
transaction-control statements. A query cannot be repeated just because its smaller bind values fit the aggregate
operation ceiling.

Capture record projection sizing uses the schema limits: escaped incarnation 128 bytes, effect key 256, cursor
`after` 512, tie 64, UUID fields 36, signed bigint decimal counters up to 19 digits, and native integer epoch/version
up to 2147483647. Raw dependencies use the bounded output fields, and receipt, hold and terminal-owner projections
have their own serialized maxima. SQL and bind bytes are not folded into these projection figures. Bound addition
and multiplication use safe-integer checked `sumBounds` and `repeatBound`, so overflow refuses before dispatch.

The adapter applies each operation ceiling to the same live `NativeCollectionWork` pointer before reaching SQL,
and each dispatch must match that operation's closed statement binding. Dispatched query bounds remain charged if
the query fails; COMMIT and ROLLBACK keep separate reserved slots. The plan does not create Source authority or
rebuild capture/custody evidence from JSON. Account scope still refuses `public_output`; active explicit output
requires the committed activated output identity and its final member-count fence. Existing retirement statements
retain their compatibility observer and native retirement predicate/lock gate.

`test/library/native-source-custody.test.ts` retains the committed multi-driver frontier, writer/output-fence,
retained-hold and idempotent-release behavior. `test/library/identity-original-work.test.ts` verifies operation
binding and nine-axis composition. Native database execution, the integrated production journey and all Search
receiving assertions remain deferred to the controller verifier; static ceilings and adapter observations do not
claim native measurement or receiving closure.

The additional focused `test/library/identity-original-work.test.ts` cases cover strict literal/component assembly,
cumulative repeat/terminal prices and live owner/Pool/deadline/copy/escape refusal before IO, selected
three-path component arithmetic, serialized bind refusal, fixed-width transform/cutoff and malformed/third-input
refusal. The pure projection fixtures do not claim private admission or native snapshot/owner proof. These cases and the
retained native positive/zero/driver/rollback outcomes are UNRUN in this source delivery; typing is not native
private-grant, physical closure or whole-original acceptance evidence.

### Funded Members request admission

`members-preparation-request.ts` connects one exact definition to native reservation and positioned History
registration. `declareMembersPreparationRequest` uses History's complete released three-attempt original once;
all other owner declarations remain explicit. `runMembersPreparationRequest` transfers that whole declaration
from the existing request parent before checkout, commits the native reservation, then invokes the Source
callback with disjoint held children. Duplicate requests reuse the live episode without a new intent or original.
The callback and terminal cleanup settle before unused capacity returns; failed dispatched work stays charged.
The native journey covers missing declarations, insufficient funding, actual COMMIT visibility, duplicate admission
and failure after reservation. Its finite test declarations do not release production Source prices.

Decision: group native History registration, transfers and retries in its existing complete original; keep all
non-History owner prices explicit and retain the request's original payer and deadline.

This is the request composition seam. The default Members reader and selected-runtime worker still require
current Source/physical binding, bounded execution, final publication and prepared-page readback before they can
return a useful retained page. The callback, locator and allocation declaration confer none of those authorities.

Decision: preserve native metadata reservation and immutable-definition recovery; only explicit runtime admission requires the complete C3 parent, and list previews remain read-only.

### Retained list-import metadata confirmation and recovery

- Touches: one owner-scoped upload or row, its at most two retained metadata reviews, current source/profile/incarnation evidence captured once under that persistence fence, and at most two existing native receipts (annotation and provenance).
- Bound: no scan of uploads or account history; selected fields, command keys and receipt digests stay fixed; first-phase eligibility is computed once from those locked facts.
- Growth: unrelated lists, identities and receipts may grow while the addressed row, history and selected fields remain fixed; native currentness and bounded recovery stay within those two reviews and two receipts. Existing label and privacy workers retain their outcomes.

Decision: provider adapters pass locked source-review snapshot facts into `list-import-metadata-core.ts`; live profile currentness stays in `isCurrent` before a native send.

## VNDB retained-source admission and retry

VNDB, Bangumi, MAL and AniList share `list-import-metadata-core.ts` for immutable selection, first-phase eligibility, monotone progress and expiry/receipt recovery, and `list-import-metadata-coordinator.ts` for review identity, history limits, field selection,
confirmation phases and uncertain results. Their adapters retain the native storage boundaries: VNDB locks and saves
its bounded upload document with the same-home source fence, while Bangumi locks its header and addressed row and
keeps its own cancellation and expiry behavior. All four dispatch through the existing annotation and source-observation
command owners. Bangumi metadata admission repeats the live source fence at the native write boundary; the shared
Library runner's receipt-only mode reads an exact existing native receipt without executing a command body.

The [VNDB owner contract](../../../../docs/library-import-vndb.md) binds each explicit state, metadata, label and
occurrence-date choice to its retained source review. Refreshed metadata tokens do not follow corrected matches;
new label operands include the observed match digest. Notes and partial-date raw spelling survive native review.

VNDB state, metadata and date reconciliation retries the original native operands and receipts after cancellation or
expiry. Its native source fence rejects fresh effects; private reads independently require retained, unexpired source.
Bangumi metadata confirmation retries use only the original receipt identity after its seven-day evidence deadline.
The scheduled owner scrubs source evidence, provider values and comparison snapshots at expiry, then removes the
opaque confirmation/receipt linkage 24 hours after the original deadline. Each started command phase is checked through
receipt-only authorization while the root and row locks are held; a started checkpoint cannot create a first effect.
Personal annotation/observation commands reuse the trusted admission preparation/callback protocol after receipt
lookup, preserving other callers' digests. Original in-flight VNDB metadata digests remain unchanged.

MAL carries its original deadline in a request-scoped coordinator adapter and keeps whole-document mutation receipts
and the 48 MiB JSON constraint. AniList retains one addressed row, the 4 MiB row constraint and live matching, candidate,
Subject, epoch, accepting pin and incarnation checks. Both supply their original `{sourceReviewToken,key}` review
digest, preserve confirmation/progress mutation operands and merge delayed checkpoints without replacing terminal
results. Fresh native commands fence their retained source and entry incarnation through deferred admission with no
new native receipt operand; already admitted receipts remain replayable. Notes, the explicit MAL priority mapping and
provenance field meaning remain owned by [the metadata contract](../../../../docs/library-import-entry-metadata.md).

Expired label-preview reconciliation is still unavailable. Canonical Library export retains its private inert parsed evidence contract;
native recovery consumers still refuse it. Focused HTTP cases cover actual lost native acknowledgements, expiry,
interrupted dispatch, corrected target/independent consent and source spelling. The inclusive caller derivation counts
whole retained-document decoding, each repeated source observation/dispatch, SQL work and cleanup. Frozen, independent
all-pool 64/512/4096, canonical export composition and terminal acceptance remain integration work.

Decision: after Bangumi evidence expiry, metadata recovery replays only the exact started annotation or provenance
receipt, and score recovery reconciles only the retained Rating receipt before an independent current Rating read.
Neither path admits a new effect after source scrub; a not-started metadata intent remains unattempted. Native fixtures
bind their addressed ordinal as SQL `integer`, reuse Access command receipts for unchanged grant intents, and establish
a current Rating review before injecting lost score delivery.

## Semantic observation capability

Decision: Library consumes one supplied `LibrarySemanticObservationCapability` for canonical identity, Follow
hydration and shelf identity/type reads; Semantic owns their SQL, projections, decoding and finite work declarations.
Library composes those declarations into its existing reservations and charges reached work to the original caller
frame. A declaration funds no work and grants no authority. Production composition installs one instance and passes it
through presentation, canonical repair, Follow activity and shelf maintenance.

## Platform references on Copies

`POST /v1/copies` and revisioned `PATCH /v1/copies/:copyId` accept optional nullable `platformId`,
`externalItemId` and `platformAccount`. Before the owner transaction, two current readable Subject observations
must agree on the platform identity and exact `rezics:Platform` type. Store the terminal ID. A refusal aborts a
fresh command without invalidating an authorized exact receipt. Each reference string is a trimmed, nonempty
single line up to 200 Unicode characters. Both require a platform. A change of platform clears omitted references.
Ordinary metadata patches preserve all omitted values. No field is a credential or an authorization source.

The owner row and its revision, retained deletion episode, exact Undo, account purge and private archive cover
these fields together. Events contain only the existing copy ID. The filter engine reads only the platform UUID
beside existing accepted meaning. The private list accepts `platformId` and binds it in the cursor. Its live owner
and platform index supplies one raw window in created-at and copy-ID order. Additional location, Subject, kind
and status criteria apply to that window. Follow `next` even after an empty window. FULL reads request labels
for at most 100 distinct platform IDs in one reader-authorized summary batch before the final owner recheck.
