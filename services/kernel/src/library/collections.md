# Collection reads and writes

[Library](README.md)

Start with the stored source, then check authorization, currentness and selected output before projecting a page. See [mutations](collection-mutation.md) and [publication](publication.md) for the write boundaries.

## Collection sources and authority

[Library and Collections](../../../../docs/capabilities/library/README.md) owns the user contract. Follow the
[dynamic rule](../../../../docs/capabilities/library/dynamic-collections.md), [Collection source](../../../../docs/capabilities/library/collection-source.md),
[filtered list](../../../../docs/capabilities/search/filtered-lists.md), [label](../../../../docs/capabilities/library/labels.md),
[profile](../../../../docs/capabilities/library/profile-consumers.md) and [Collection editor](../../../../docs/capabilities/library/collection-presentation.md)
owners for their respective decisions. [Platform references](imports.md#platform-references-on-copies)
support the private `owner.holding.platformId` predicate. Runtime compatibility in `schema:gamePlatform` remains
a separate catalogue fact.

Native curated Collections store ordered occurrences, including repeated subjects, notes and order. Entries, copies,
progress sessions/units/history, follows and published logs have production commands/readers. The public subject
listing stores public Collection pairs and counts; it is not personal membership truth.

Personal AniList evidence/reviews in `list_import_anilist` are private and account-leading; the appended owned-graph
phase erases 100 keys per page, including wrappers and all review/command operands. See [the source contract](../../../../docs/capabilities/library/import-anilist.md).

### Read next

A reader's queue is one private curated Collection. Its [stable ID](read-next.ts) is derived from the
curator account on that account's route. The title can change. Another list called **Read next** stays
independent. A private queue keeps its header even after the last occurrence is removed. Sharing and
ordinary header deletion are refused. The queue's detail read includes `readNext: true` so the general
editor can omit those controls while keeping ordinary member editing available. Account erasure retains
its usual authority. The Collections gate, scopes and target disclosure still apply. A role on another
person's list cannot grant queue access.

`GET /v1/collections?curatorAccountId={owner}&ownerManagement=true&readNext=true` returns a marked
owner page with at most one header. Add `readNextSubjectId` to check one exact stored Subject at
that revision. For a readable target the response includes `readNextMembership: {subjectId, present}`,
false before creation or after the last occurrence is removed. The same member disclosure applies
to a hit and a miss. No title, preview or cursor applies. Missing permission,
an omitted answer or failed revalidation leaves membership unknown. On first use, `POST /v1/collections` accepts
`{title, visibility: "private", readNextFor: owner}` only for that account. Concurrent creation with
a different key conflicts. The [typed client](../../../../packages/client/src/read-next.ts) keeps
creation and append as separate authorized commands. If append fails the queue can exist empty.
Retry an uncertain first add with the original key, edition and revision zero. Its creation receipt
returns the original revision even if someone has since rearranged the list.

Append the exact book or edition through the private revisioned member command. Each occurrence has its
own position and note. Move by member ID, using null for first, an omitted anchor for last or the exact
preceding member ID. Confirm removal of that occurrence and any associated note. Only the selected
membership changes. Keep status, copies and reading sessions independent. Restart paging after a
change to the list. [Read and continuation costs](cost-collection-reads.md#read-next) stay independent
of directory size.

Compare **Edit the private Read next queue** and **Start a private collection** in
[the Collection Page stories](../../../../apps/web/src/stories/lists/collections/library-collection.stories.tsx).
The [owner scenarios](../../test/library/collection-http.test.ts) cover renamed queues and moves between
pages. The [client cases](../../../../packages/client/tests/read-next.test.ts) cover lost replies and
unavailable edition targets.

### Publication and member reads

- `createCollectionPublicationFinalCommand` and `createCollectionPublicationFinalActivation` in
  `collection-publication-final.ts` use the actual Library operation/source/creation-receipt reader, the same
  worker pool, Realm-aware Access and current consent reader, and ordinary `runCommand`. Every attempt restores the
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
  reads distinguish preparing from unavailable. Check native disclosure and presentation separately.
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
[Liked](builtins.md) uses a separate Content reaction source.
- Pin/kind columns, retained-entry/due storage, labels/reservations, source-head hooks and canonical tables exist.
  `entry-store.ts` accepts private pins for entry insert/update and pin/kind for copy insert/update, with
  `readEntryFact`/`readCopyFact` native readers. `progress-store.ts` accepts session pins and exposes `readSessionFact`.
  NULL-pin readers use the temporary owner-gated fixed contract. Current pinned facts remain readable without a job.
Verify live-fact cutover on the native migration path independently.
  Label DAOs provide
  metadata lifecycle and reservation admission, not HTTP commands, complete assignment undo/pages.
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
page.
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
owner/alias scan, public/Everything permission or new positive receipt supplies coverage.
  Use `test/library/owner-filter-native-closure.test.ts` for native cases and validate Semantic scope and
  public capture separately. The curator can bind that private working Source after selected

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
require combined native verification.
- Members preparation's private [C3 parent composition](members-preparation-contract.md#cost-and-required-native-evidence)
  retains its documented History, Core, Access and cleanup terms. History opens its original through the Work
  execution port and keeps the same three-attempt limit. `MEMBERS_PREPARATION_SOURCE_DECLARATION` adds the selected
  Source phase: Library's metadata prefix, the existing bounded Search step ceiling, up to eight Collection source
  state checks, and transaction commit/rollback. Static declarations permit known dispatch; native source, owner,
  scope and identity checks establish currentness. Collection state reads use literal statement caps;
  Search's existing bounded work remains responsible for its nested filter evidence.
- [Core operational transactions](../command/docs/operational.md#operational-transactions) provide an event-free
  fenced transaction with same-client DBOS intent. Verify each consumer’s preparation and custody separately.

- `createCollectionSource` composes current native authorization, scoped observations and indexed canonical
  generations. `canonical-source-bounds.ts` is the closed nine-axis repair/publication/readback plan the store
  dispatches, Work consumes for the step ceiling, and receiving getters reuse. Missing Semantic scope/public
  capture remains typed unavailability. The installed Semantic scoped-observation factory reads retained native
  scope state and revalidates the exact capture, committed revision and source; public-output observations use
  the native public-output capture contract. Missing or stale evidence does not become current/ready-empty.
  Ordinary [membership checks](collection-source.ts) charge one current Semantic mapping per original and
  one metered [reference and Access decision](../semantic/adapters/library-presentation.ts) per endpoint.
  A self-mapping needs one reference. A redirect requires the exact directed pair and a live terminal.
  A pending identity leaves membership unresolved. State checks every distinct original in the
  complete group, including evidence for a newer clear.
  Selection and closure share the caller's remaining allowance. The
  [two-member fixture](../../test/library/canonical-source-runtime.test.ts) repeats both checks within
  4 MiB and verifies that hiding either endpoint withdraws its member.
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
- `work-module.ts` registers Collection listing effects and the
  [terminal participant](erasure-participant.md). Compare foreground and background occurrences, failures,
  relation identity and work across retention populations 256, 1024 and 4096.
- [Identity](identity.md) connects Semantic mappings, admission and receiving custody to Library source
  currentness. A single Access check or projection checkpoint cannot establish whole-query currentness.
- [Liked](liked-source.ts) calls Content’s [reaction reader](../content/liked-read.ts) for raw Subject
  pages, exact membership and source versions. See [user cases](../../test/library/liked-user-cases.test.ts).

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
