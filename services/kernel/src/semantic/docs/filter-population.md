# Public population, bootstrap and Source metadata

[Kernel Semantic](../README.md) · [Filter source](../public-filter-source-contract.md)

## Separate complete population extension

`facet-population.ts:createFacetPopulationSource(config: Parameters<PublicFilterSourceFactory>[0])`
returns `FacetPopulationSource` from [facet-population-contract.ts](../facet-population-contract.ts).
The closed request/page types and factory are exported additively from `semantic/index.ts`.
The existing three reader signatures are unchanged. This is preparation work on the existing caller/worker
lifetime, with no new scheduler, Source registry, matcher or native acknowledgement API.

`population` names the native `PublicFilterSourceBinding.join` result's exact immutable `readDefinition`.
The canonical `capture` is passed unchanged to native observation and execution readers; input objects and
fingerprints never establish registration, permission or immutable custody. Joined execution starts must match.
The native binding and current key-page implementations preserve explicit unavailability for missing owner
coverage; their metadata does not establish engine readiness.

Each home retains the first observed ordinary position before its key traversal continues, then fixes the
last key page's position as its creation/change upper fence. Exact outbox position/sequence seeks drain that
finite interval, including rejected events and behind-frontier creations. A separate bounded native point
resolves each routable event locator to an anchored subject. No sampled values, returned hits, counts or named
membership probes establish membership. Missing sequence/count/epoch evidence invalidates instead of skipping. An expected subject event whose
anchor metadata is missing stays unready; unrelated product event subjects are not assumed to be subjects.
Native PIT renewal is validated by the binding reader; a rotating PIT transport locator does not change
the retained immutable observation identity.
Native complete empty key pages advance; missing, moved and identity-pending homes never imply emptiness.

Every call revalidates the same retained consumer and native privacy observation, including final seal.
An indexed predecessor CAS commits the step's subjects and scalar frontier together. Replay returns the
committed successor; an allowance too small for that page yields readiness. The frontier is an opaque UUID,
not serialized population, permission or home vector. Key traversal applies the lower native 256 examined-key
cap; ordinary event and anchor reads are separate charged steps so inputLimit=1 remains meaningful.
Native costs, failures, replay, result slots and frontier attempts remain charged to PublicFilterCost.

A complete population is not a published facet generation: Search separately exhausts every subject's
projection, evaluates the existing matcher and validates final current disclosure and consumer publication.
Verify the current projection and reader against the enrolled population.

### Selected native binding and key-page declarations

`subject-source-key-pages.ts` publishes `SubjectSourceKeyCursor`, `SubjectSourceKeyPage` and
`SubjectSourceKeyPages`, with synchronous `createSubjectSourceKeyPages(pool, routing: Uint8Array, access)`.
`read({partition, after, inputLimit}, context)` returns explicit `eligible` completeness/continuation with native
epoch/position and IDs, `identity_pending`, or the closed `unavailable` result. Search's publication bridge adopts
these exact declarations. `SubjectSourceKeyTraversal` preserves the separate existing `readSubjectKeyPage`
capability on the ordinary subjectSource; the canonical factory port is `SubjectSourceKeyPages.read`.
The native current inventory checks routing, identity availability and current owner epoch/position. The separate
fixed-cut compatibility port remains unavailable until its creation/change handover is established.

A restored control group can lack the native birth flag after bootstrap. For this inventory only, the
source home must prove an open self mapping, an acknowledged dirty revision, the original in the current
directory generation and a local seal backed by its native commit. Release that home, check global identity
cutover once for the page, then reopen the owner. Until both seals hold, return the accepted prefix or
`identity_pending` at the first uncertain key. Leave the birth flag untouched. Listing, authorization and
current disclosure keep their own checks.

### Adopted native bootstrap binding

`public-filter-source-binding.ts` declares the existing synchronous
`createPublicFilterSourceBinding(pool, routeKey, access)` factory and its additive
`PublicFilterSourceBootstrapBinding` subtype. Constructors validate configuration; native work belongs to async
methods. Source-owned registration, native cuts, adoption intent and retained repair state are persisted.
Missing privacy/projection or foreign physical receipt authority returns typed unavailability; metadata never
substitutes for owner coverage or an engine acknowledgement.

`resolve` retains the canonical Search capture union (legacy, mixed discovery and suggestion prefix), accepted
meaning, native Source configuration, expanded root/read definition and dependencies. `join` validates the exact
Search observation and optional derived execution independently of that execution's batch size/keyset.

`begin` owns pre-arm admission and the original consistent native Source cut before Search opens its PIT or
retains a prepared generation. `adopt` links actual committed Search custody to that same cut. `recover` resolves
native uncertainty without recapture; `abort` cannot dispose unresolved physical or receiving custody.
`repairPage` returns bounded current projections and genuine Source-owned-home observations/receipts for local
and foreign routing, including partial projection frontiers. Only committed own-home advancement determines an
external replacement version. `settle` validates the original bootstrap, same old cut/execution, Source receipts,
all configured owner domains and real Search dispatch/visible-winner/retained-copy custody. Neither a generic
caller receipt nor a successful engine callback certifies completion. Account proof stays with Accounts.

Generation completion is `public-filter-source-binding.ts:readNativePublicFilterPublicationCompletion(
binding: PublicFilterSourceBinding, request: NativePublicFilterPublicationRequest,
context: PublicFilterConsumerContext): Promise<NativePublicFilterPublicationCompletion>`, also exported by
`semantic/index.ts`. Decision: pin the generation job to the original bootstrap/observation/execution;
compose original terminal verification, independent Search settlement and the installed all-home Source reader.

The first request is `NativePublicFilterPublication = Readonly<{job: string; bootstrap: string;
queried: PublicFilterQueriedObservation; execution: string}>`, after actual Search retention and before dispatch
or adoption uncertainty. Resume with `{job: string}`. Source checks the actual `search.generation_publication`
job, binding and physical consumer/incarnation and retains only locators on its existing bootstrap. Restart
resolves and adopts that same observation, without a latest-observation lookup or a new cut.
The callable advances only the existing bounded per-home settlement/ACK frontier. Search independently reads
original dispatch/winner/copy/refresh/writer and physical incarnation evidence; Source verifies its original
terminal chain, immutable enrollment, owner epochs and contiguous creation obligations. No transaction spans
foreign I/O. A clean population, count, complete bit, callback, caller token or Account erasure barrier cannot
replace these proofs. Current changes and late writers require native owner repair.

Before resolution the result is `PublicFilterBindingFailure`. Once resolved, incomplete repair returns
`{status: 'pending'; publication: NativePublicFilterPublication; reason: PublicFilterBindingFailure['reason'];
cost: PublicFilterCost}` so Search resumes that tuple without completion.
Completion carries `publication`, `definition: PublicFilterSourceDefinition`, original
`covered: PrivacyReductionStart` and non-null joined `execution`, observed `observation`,
`terminal: Readonly<{step: string; root: string}>`, `settlement: NativePublicFilterRepairSettlement` and
`cost: PublicFilterCost`. The all-native-homes observation uses the original execution/start, complete routing
and no pending, unresolved or unacknowledged homes. Decision: changed-since-start remains a disclosure fact;
original verified repair plus current native ACK and independent settlement can complete maintenance.
Changed information stays intact and never authorizes disclosure of an old execution. Search
composes the callable through its existing writer fence and owns activation and reader-safe retirement.
Native receiving, restart and growth need acceptance.

### Native Source metadata ownership

`public-filter-source-binding.ts` exports the synchronous
`createPublicFilterSourceBinding(pool, routing: Uint8Array, access): PublicFilterSourceBootstrapBinding`.
Its declarations retain the canonical Search Subject/mixed/prefix capture union and Search-owned queried
observation. The bootstrap and original receipt types remain in the adjacent implementation.

The Semantic baseline defines Source tables in `semantic`:
`public_filter_source` has `(partition_no,source_id)` identity and an independently stored configuration,
route fingerprint and owner epoch; `public_filter_read_definition` has
`(partition_no,read_definition)` and immutable configuration/release/type/root/compiler keys.
The internal constructor association routes only to that actual configuration. A structural copy,
foreign pool/Access/route key, unpublished meaning or substituted retained input cannot establish it.
`resolve` registers these Source-owned rows and rereads their native identity before returning.
This is metadata, not a current disclosure or permission result. Source's three privacy/projection
readers retain their independent contracts and budgets.

The baseline also binds the immutable publication job/observation/execution
locators and a unique job lookup to that original bootstrap. It stores no Search engine receipts.

`public_filter_bootstrap`, keyed by `(partition_no,bootstrap)`, owns pre-PIT native cuts and atomic
adoption intent. `public_filter_bootstrap_account` retains original Account/claim owner heads under
`(partition_no,bootstrap,account_partition)`. `public_filter_repair_step` owns bounded retained Source
repair continuations; `public_filter_repair_advance` owns only subject-home Source advancement.
Neither table is a Search definition/observation/execution registry. Search remains sole writer of
its canonical custody, physical incarnation, PIT/prepared and visible engine receipts.

The Source cut is a persisted native `pg_snapshot`, owner epoch and source-home position, identified by the
bootstrap locator. It precedes PIT/prepared dispatch. It is neither an engine publication fence nor all-home
privacy coverage: those remain independently required by the existing privacy readers. `begin` checks the
real Search registration via `readGenerationPublicationCustody`, then records the cut. Mixed roots retain
all 4096 Account/claim homes through bounded retained enrollment steps; incomplete capture is unready. Original
heads and baseline receipts are immutable, so reduce/restore/repair ACK cannot renew them.
`adopt` requires exact canonical custody, consumer, definition, snapshot kind and original covered locator.
The Source adoption row stores only the canonical observation locator, never a copied PIT or execution record.
Recovery resolves real Search custody without recapturing a cut, including retain/open committed before adoption;
a missing or uncertain Search record remains pending. Abort persists an admission barrier and retains
unknown physical custody as pending. The committed Search reader cannot prove closure/transfer from an absent
or expired observation, so Source cannot finalize that abort on such an answer.

An attached Discovery request can retire its own expired cut through the
[Search custody worker](../../search/public-filter-custody.ts). The worker needs the original
retained observation and matching consumer, request, owner epoch and publication locator.
Its cleanup drains each reader and child before deleting that observation and its attached
Source cut in one statement. Independent publications retain their native lifecycle. The
mixed coverage lookup can find acknowledged publication candidates from the home-zero
receiver index, then verifies each current proof in full.

Repair retains scalar native key/projection frontiers and Source-content digests, without copying projection
bodies. It enumerates raw original keys, including hidden/rejected inputs, independently of execution hits.
Native Source advancement commits at the subject's own home through the command fence; only that committed
bigint position can precede a replacement projection. Projection completion and final original/start/cut
privacy revalidation remain mandatory. A moved owner, changed Source or missing Account repair owner is
unavailable. No whole rebuild or creation/change coverage is inferred from one page. Search's committed
`readPublicFilterRepairSettlement` verifies actual repaired winners, dispatch, copies, writers and refresh
custody through its staged native owner reads. Its reopened mixed settlement checks the retained receipts against
the exact writer, gate and Core rows held by that transaction, then verifies current physical winners. Reopening the
same mixed allocation can use its retained successful refresh with those current winner reads. Source `settle`
uses the independently verified original terminal chain and its indexed closed-home windows.
Each funded settlement step replays that exact original window before and after the genuine Search
settlement, checking native owner, retained pin, baseline receipt and current original Source/Account
heads around the staged foreign work. Each read checks that the home log still covers the captured through-position.
Unrelated commands can append beyond that position during settlement. A changed owner, security witness, tuple or incomplete seal remains
unavailable. No native connection remains held across the foreign phases.
When Search reopens a durably verified Account receipt, Access checks the same keyed public facts and claim binding.
Unrelated advances in either home can coexist with that receipt in the original owner epoch. The Source enrollment
baseline and its acknowledgement retain their original home and enqueue revisions.

New retained steps batch up to `min(input_limit,128)` contiguous empty Semantic homes, Account-key homes,
or creation windows. Raw Subject and Account keys follow their existing owner advancement and projection paths.
With the 128-home and 64-input offer, Mixed Discovery and a bound stock Subject publication can save the
first ordinary raw-key projection in the advancement's retained step. The native advancement commits before
projection. Replay binds that exact advancement version and reopens the original projection, locators and current
home before adopting the successor. Held and creation-bridge repair continue through their dedicated steps.
Mixed Discovery can also close up to 32 contiguous windows in one funded read when every captured position has
exactly one event and none require a Subject or Account repair. The larger offer applies to creation windows.
A gap, incomplete event group or relevant event leaves
that home for ordinary repair. The immutable step stores the
ordered rows' digest and exact input limit, so replay recomputes the same owner/key/window prefix. Empty creation
windows also store packed `(epoch,base,receipt)` tuples. Independent `verified_home` metadata indexes their range
start; settlement resolves the acknowledged home from that retained range and re-reads its current window before
and after Search settlement. The source receipt protocol remains 1: older steps without these optional fields keep
their original one-home replay. Empty-home batching grants neither ownership nor completion; LOCAL/FOREIGN work,
current ownership, the original cut and terminal proof remain independent obligations. Native SQL
`jsonb_to_recordset` bindings pass arrays directly to Reylo: account enrollment, retained projection heads and
coverage-pending subjects must remain JSON arrays at the database boundary; pre-stringifying turns them into JSON
scalars during parameter encoding. Projection replay rows use the root bootstrap namespace while retaining the
subject's global route, so replay must accept a subject from any home rather than require it to match partition 0.
Preparation retries reuse the immutable definition already loaded from the retained cut, while reloading the cut row
and revalidating the live Search registration and original account-home receipt before advancing.

The original repair pages now retain independently verified prefix metadata in
`semantic.public_filter_repair_step`. `readRepairStep` replays each actual native
key, advancement, projection, Account tuple or creation-event successor before
adopting it. Payloads, limits, locators and existing proof roots stay immutable;
only the exact original successor can extend the prefix. A partial unique index
locates its tip without walking prior pages. Trigger metadata and successor-FK
keyed reads are admitted before submission and retained in failed-call accounting.
Recovery can verify one older original
page per funded repair invocation. The empty terminal successor binds this same
prefix and its exact definition, queried observation, covered/start and execution;
it does not call the served-population reader. This closes captured page replay,
not current population eligibility. An independently replayed empty-window batch stores its first home in the
indexed `verified_home`; its immutable step state retains the contiguous range. Individual bridge steps store their
single closed home in the same index. The complete terminal retains an `ack_after`
frontier; it advances one home only after the real registration-home ACK has committed and Source has
adopted that native receipt. Crash recovery repeats that same home, never a newer baseline.

The internal step API is `readRepairStep(request: NativeSourceRepairStepRead,
context: PublicFilterConsumerContext): Promise<NativeSourceRepairStepVerification>`. Its request is exactly
`{bootstrap, queried, execution, predecessor}`. It resolves the stored successor for that exact predecessor
and returns its native step ID, original predecessor, ordered bounded locator list, and stored incomplete
frontier. An incomplete step's frontier is its stored step ID; `null` is returned only for a durably verified
complete step. The locator list comes from the original retained page, including an empty list for a proven
empty page. A caller array, newly built projection, current equivalent page or absent item cannot fill it.
The bootstrap keeps its `0:<UUID>` locator; the native lookup validates that original format before extracting
the UUID used by SQL. `readRepairReceipt(request: NativeSourceRepairRead, context)` independently resolves each
listed locator against its own original retained page. Both readers use basic immutable Search custody and
never call Search's settlement reader.

An [original repair page](../public-filter-projection.ts) that proves both selection and dependency
exhaustion on the opening read stores its records, locators, observation and every required privacy
head under the original bootstrap, execution and predecessor. Its new build ID identifies only this
closed page. There is no successor to resume. Keep any other reader's mutable build and heads intact.
Only the winner of the native replay insert can return its bytes. A retry or losing concurrent
producer reads the exact retained page and charges its work. Verification rechecks all bound heads,
owner epochs, current Source and the original step before Search can use it.

Require fewer selected rows and fewer dependency heads than the respective limits. Check the
complete authorized identity roster, active home, privacy position, revision, redirect, release,
selection readiness and identity transition in the closing snapshot. A source tuple needing a later
owner read, a partial window, an exact fill, an identity maintenance job or a continuation keeps the
ordinary build protocol. Independent projection callers keep their resumable builds. The
[native receipt check](../../../test/semantic/public-filter-source-binding.test.ts) opens a competing
reader and recovers the first receipt after restart without creating a shared staging row for it.

The verifier consumes the existing original-page readers in `public-filter-projection.ts`:
`readOriginalPublicFilterProjectionPage` retains the actual page on production, and
`readRetainedPublicFilterProjectionPage` re-reads that same page for replay and verification. A complete
projection page rechecks the privacy heads bound by its original digest, including the original,
terminal and dependency homes, against their active owners. Its proof survives replacement of the
mutable projection build by another consumer. A progress page still requires its original build to
resume the projection. Both paths retain the independent Source command and revision checks. The existing
`public-filter-creation-window.ts` exports `readPublicFilterCreationWindow` and
`readPublicFilterCreationEvent`; they resolve the enrolled bootstrap's original creation checkpoint and
bounded outbox interval, then verify each actual event position and event-group continuation. These are
Source-owned native readers, not a replacement ledger. Missing enrollment, pruned or partial event groups,
owner movement, stale original rows and uncertain results remain unavailable. A complete result requires the
verified original window chain and its terminal successor; reaching home 4096 or observing an empty page alone
does not complete it.

The baseline stores each step's original input limit and receipt
protocol, each Source advancement's same-command transaction ID/native transaction provenance, and the ordered
SHA-256 locator digests in a bounded packed field. It freezes the step and advancement rows and enforces the
original advancement event at commit. Existing rows without that original provenance or digest list remain
unverifiable; no current transaction or equivalent page upgrades them.

The ACK transaction locks the same registration and home summary as change apply, checks the exact native
consumer and holds the original physical target/incarnation point through commit. Its complete original
Subject and independent Account/claim baseline, captured successors and genuine mixed physical settlement
cover precisely that baseline prefix. It records the actual observation, execution and native Search
settlement locator on that summary. It never takes a maximum delivered position, changes
`last_change_generation`, or rewrites covered/start/baseline generations. Source positions, Account enqueue
revisions and the native revision/claimRevision stay distinct. A later position or enqueue remains behind;
ACK never retires a Source pending key. Existing reverse-enrollment apply receipt adoption and Source
home/key revision CAS retain responsibility for pending retirement across every captured registration.

The installed maintained-population/page-root path owns current coverage through refills and final projection.
Captured-prefix repair/ACK never independently authorizes old observations or default delivery.
Mixed Discovery can attach a fully acknowledged baseline after alias publication while its original settlement
records remain retained. Each served page obtains a fresh observation. Native page widths with identical public
capture scope can attach the same baseline. The retained definitions still bind their exact width, and attachment
checks the complete tagged capture apart from `size` and `pageSize`, the compiler closure, the exact Search
consumer controls and the current physical generation. A new attachment seeks up to four compatible definitions.

New original repair traversals include Account rows, Account intents and claim
intents in each native home. Each arm seeks at most one raw key; all returned
lookahead rows and bytes are charged before the bounded merge. A claim intent's
route locates its claim home, independently of the Account ID. Repair releases
that home, resolves the actual Account owner and retains the exact claim-home
frontier for resumption. The independent verifier derives the same transition
from native keys and owner facts. Original traversals without this claim-input
coverage remain retained but cannot acquire a complete terminal proof. Delivered
intents still require the separately retained creation-event bridge, and these
key traversals do not acknowledge either native tuple domain.

The native checkpoint row for an enrolled original window cannot be advanced,
renamed or deleted by ordinary checkpoint delivery while its enrollment retains
it. Verification does not release that retention obligation. Native retirement
still has to drain its actual users, writers, copies and captured obligations
before releasing enrollment and pins; the checkpoint guard grants no retirement
or repaired coverage.

### Realm and board native authority identities

`PublicFilterDependency` also accepts `{kind:'realm', route, realm}` and
`{kind:'board', route, board}`; `PublicFilterDependencyKey` accepts `{kind:'realm', realm}`.
Each UUID is canonical native identity and its route must match the original command home.
The existing dependency impact carries these locators, and `PrivacyReduction.cause` accepts
`realm` and `board`. A board cause checks the native Content board point in the same transaction:
its one broad log entry includes that board and, for a Realm board, its actual immutable parent Realm.
A global board has no invented Realm. Other genuine bounded affected keys remain supported.
No affected-Subject enumeration occurs in a broad writer. The scoped owner supplies compiler Realm
keys and actual Content writer/support callsites; this Source slice supplies neither an evaluator
nor a new installed scoped API.

Realm keys and authority locators share exact structural `authority/realm/route/UUID` routing in
the existing Source key enrollment and pending B-trees. Board authority gets its own exact native
key and its parent Realm key covers absent/new/empty-board membership. Complete immutable compiler
closure enrollment retains negative, excluded and ordered dependencies. The existing unresolved
routing barrier also remains conservative until genuine complete routing/apply and physical settlement;
an empty reverse lookup cannot independently certify no effect. These are the original Source
indexes and receipt frontiers, not a resource safety clock or permission copy.

### Cost: native captured-prefix settlement

- Touches: original repair predecessor/window proofs and pins, keyed current Source/Account authority,
  actual Search physical receiver/writer/copy/refresh custody, and the same registration home summary.
- Bound: one home for an individual window or up to 16 contiguous homes from retained batches per funded ACK step.
  Native verification runs on both sides of staged foreign work. Joins, control keys, failures and replay remain
  charged. Search returns its measured custody cost to Source, which charges that cost once.
- Growth check: mixed ACK gap/p+1, missing-seal, old-cut, late-writer and physical no-resurrection controls
  require native execution against the selected producer and consumer.

Generation maintenance retains its original prepared bootstrap, observation and execution before
repair dispatch, then resumes the existing Search repair job. Search composes the completion reader through
its ordinary publication writer fence; changed-since-start remains a disclosure fact and does not replace or
invalidate verified original settlement. The fence empties the original prepared proof payload only after its
readers release, retaining immutable proof metadata for restart; every other copy still blocks the drain.
