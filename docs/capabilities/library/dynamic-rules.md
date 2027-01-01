# Save and execute a Collection rule

[Dynamic Collections](dynamic-collections.md)

Check which Source the saved editor can select, what can be published and which cursor can continue a query. See [identity and ownership](dynamic-collections.md#model-and-identity) before changing an existing rule.

## Saved queries and execution admission

Saved queries use the rule, Source, Members and explicit Publication contracts in `id` order.
Private rules remain private.
Decision: Search-origin catalogue saves retain an explicit catalogue Source descriptor alongside the shared filter
and accepted release; Library-origin saves retain Commerce's native private OWNER Source. Source selection is stored
separately from the predicate tree and must survive direct reads, retained preparation, replay and catalogue refresh.
Decision: saved catalogue Members reuse Search's installed complete public consumer and retained preparation,
with the accepted release and saved identity bound to continuation; Commerce's private OWNER capture is never its population.
Decision: the saved rule's Source selector reaches the Library Source header, working observation and preparation key. Owner keys keep their retained six-part basis; a catalogue key adds one element. A catalogue save has no Library working population, so its Source authority is `unavailable_output`, never the owner capture.
Decision: Library reaches saved catalogue members only through the Search service's `savedCatalogueMembers` entry; the consumer module stays Search-internal, and Library maps a superseded saved cursor to its stale members response.
Decision: catalogue publication snapshots the current public catalogue population into selected output A; live working membership B stays the Search members page and never becomes that selected public output. Omitted-source HTTP remains `{kind:'owner'}`.
Decision: Library stages that selected A through Search's public `catalogue-publication` producer; it does not import Search internals or the owner prepared scope.
Decision: catalogue publication observation is the current public generation, physical index UUID and accepted release; Library keeps private `nativeOwner` for identity, sets `public_inputs` for catalogue-only queries, and reseals only after that public proof still matches. Producer work reserves statements, points, candidate lookahead and bytes before dispatch and reports `engineRequests` on the page. TypeList BFF always prepares the session; authorization attaches only for selected-realm reads. TypeList completion, revocation and suspension reuse that same session transport.
Decision: typecheck repairs keep those assertions; fixtures carry `source` (owner unless catalogue), omit undefined `expected`, and FULL members pages pass only cursor, limit and languages. Catalogue publication observation uses the stored accepted release digest; it does not hash FilterRelease as Release. HTTP createKernel fixtures pass dedicated receipt keys, open gate:search and selling exposure, call the official SearchService `complete` callback, and keep index prefixes within 48 characters. Native kind-metadata SearchService hits use identity-admitted created subjects and install the released templates before indexing. Catalogue producer mocks honor `search_after`. Access observation wraps only prepare ports. createKernel write fixtures inspect mounted composed rates and the merged `subject:read` resource types.
Decision: members GET copies readonly saved-catalogue pages into a mutable HTTP body (dynamic `kind`/`subjectId` or curated occurrence fields, optional subject/facts/viewerFacts). Search's `SavedCatalogueMembersPage` stays readonly.
Decision: Web reads ordinary saved identities through the existing Dynamic Collection reader and members GET;
owner-only rule edit stays off the public page, and 202/empty 200/503/stale-cursor recovery follow
[saved-query results](../../../apps/web/src/library/collections/reader/saved-query-results.md).

Private saved-member evaluation fails closed when a live label assignment lacks its native slot or assignment
identity, including under `NOT`; incomplete facts never become label absence. The existing partial owner-label
index excludes retained deleted assignments from this negative witness. Its source derivation and deferred
native plan evidence are recorded in the [Library cost entry](../../../services/kernel/src/library/cost-saved-query-evaluation.md).

Saved dynamic Collections use `POST /v1/collections` with the closed body
`{membershipKind:'dynamic',title,description?,visibility,rule:{filter,sort?,source?},presentationKind?,coverMediaId?}`.
`PUT /v1/collections/{collectionId}/rule` takes the closed body `{revision,filter,sort?,source?}` and returns
`200 {collection}`. The numeric revision is the current Collection CAS. A rule edit increments the rule's own
revision and Source generation once. Source is the closed `{kind:'owner'|'catalogue'}` descriptor; omission retains
owner compatibility, and GET rule always returns the stored Source. A title/cover edit does not edit its rule.
Curated creation and metadata
operations retain their existing bodies and grants. Both operations use the same
closed catalogue grammar and semantic admission; this document does not create a second catalogue predicate AST.
The retained expanded AST and immutable release reference keep accepted meaning after another release activates.
Reopening or renaming preserves the rule revision, release and Source generation. An explicit rule edit admits
the current release, even when the submitted AST is unchanged, and advances both rule revision and Source generation
exactly once through the Collection CAS. Previous rule cursors become stale. Missing retained releases fail closed.
Exact edit retries return their original effect only after current Collection and full private-family authority,
without another meaning admission or revision increment; conflicting keys and stale CAS cannot replace newer rules.
Decision: expanded editor retries may replay after current semantic admission rejects the old AST; unresolved saved
operands still fail closed because their complete private-family dependencies cannot be established.
Owner predicates remain owner-only and require reviewed shared admission/native owner plans. Definitions and
accepted pins own meaning, not localized labels or fixed vertical vocabulary. The shared pure matcher is the
conformance reference, not mandatory request-time raw-fact replay. Incomplete coverage remains unknown under NOT.

Saving validates the full filter + source + order against immutable meaning, complete indexed coverage, visibility
and owner authority. Admitted negatives need complete coverage; unsupported execution rejects 422 before enumeration.
A supported prepared plan may become ready through retained finite work. Private AST/facts and private candidate
counts never become public output. Publication exposes only the last complete adopted subject set. Custom query
execution remains unavailable until the actual shared native admission and member producer are bound.

Saved Members reads own each successfully bound native owner-filter read and close it with
`releaseNativeOwnerFilterRead` in `finally`, including post-bind validation and current-authority failures.
Their separately minted final revalidation time is closed with `releaseOperationalTime` in `finally`.
Publication status owns its minted read time and closes it in `finally` after either a result or any snapshot
or authorization error. Native binding retains caller-owned command and Search operational times under their
original owner; closing a binding neither releases borrowed time nor refunds spent allowance.

### Saved editor implementation boundary

`collection-rules.ts` supplies shared parsing/immutable-release admission, complete expanded private-family
dependency extraction, native current authorization before receipt replay, and route-leading rule storage/CAS
helpers consumed by the existing Collection commands. Only the actual common preparation declaration's `id`
sort is currently named; other string sorts reject `422 unsupported_query`. These helpers do not prove an
executable source plan. The private rule has one retained copy on its Collection row; receipts/events contain no
AST and no new work payload retains it. Existing terminal header deidentification clears the rule in that same
row mutation. No public Collection projection selects its AST, release or private family operands. Dynamic
metadata omits curated counts and timestamps; it never turns an unavailable source into ready-empty output.

Decision: ordinary private saved dynamic IDs use the same OWNER-wide native fact population as Everything, then
evaluate the currently admitted pinned rule; copy-only facts satisfy presence without synthesizing an entry state.

Private saved reads bind that native population and release their read-time binding on every exit. Whole-query
original/terminal/foreign disclosure still requires its actual producer; missing evidence remains
`503 dependency_unavailable`. Dynamic reads never fall back to curated occurrences or false empty output, and
public execution remains unavailable without the complete Publication provider. Preserve the native saved
creation, CAS/replay, useful member, clear/Undo, and unavailable-public-provider outcomes.

Public dynamic execution requires the actual complete explicit Publication provider. Native episodes, saved-source
preparation, bounded staging and restored activation now compose the existing publication operation; only complete
native output is shareable. Missing producer evidence remains unavailable.
Non-private saved creation requires the bound native Publication provider and its full source/rule admission;
without it creation returns `dependency_unavailable`. The creation command atomically stores the Collection,
grants, Publication operation, work and original receipt; failed admission leaves none of them. Decision: the
existing `201 {collection}` response records the requested visibility while complete output is pending; it does
not claim ready membership. Publication uses the existing publish/status API and creates no public rule URL.
Public/unlisted requests, including an editor's ordinary public request, read only the last complete adopted
output and apply current subject eligibility; absent complete output returns readiness/unavailability, never
empty success. Public Collections enter public listing; unlisted Collections allow direct reads only. Private
and unknown Collections remain identically concealed from other accounts and anonymous viewers. Shared DTOs
omit rules, release/profile pins, fact values and private counts. An explicit admitted owner filter continues
to select the private working graph. Source presence is no successful public
membership claim. Generated artifacts and native outcome checks remain controller-owned after integration.

Saved-rule drafts compare exact title, description and filter structure (including operand order) with their initial
or confirmed-save baseline. Stay preserves the draft; Leave discards local edits without cancelling an original
pending command. Navigation and supported unload warn even for an unresolved save; label-choice search and editor
focus do not count as edits. Reload preserves that baseline and draft, and uncertain retries retain their exact
sender, credential, request and key. A conflict or missing reply for an existing rule opens one
current-version comparison under the same owner and address. A read never acknowledges a save.
A conflict requires a fresh Save. An unresolved attempt keeps its exact retry, including after
comparison. Creation has no known destination until it succeeds. Confirmed saves and authority
retirement clear navigation protection.

Decision: the rule editor's primary submit is the explicit “Save and view results” choice. After native confirmation it
returns to that saved identity's first results page and reads the admitted current rule; the separate results link is
the explicit leave-without-save choice and retains only its validated supported context.
Decision: absence of the current CSRF credential retires editor-local private rule data; a nonempty credential rotation keeps the current owner view while an uncertain retry retains its original captured credential.

<a id="selected-whole-query-publication-contract-native-bodies-pending"></a>

### Selected whole-query publication runtime

Decision: saved-query publication reuses installed non-private creation and per-action restored authority, retaining native retirement custody.

[`collection-publication-work-admission.ts`](../../../services/kernel/src/library/collection-publication-work-admission.ts)
owns the literal server-only `CollectionPublicationLocator` (`route`, `ownerAccountId`, `collectionId`,
`publicationId`) and `CollectionPublicationWorkDefinition`. Its exact owner calls are
`admitCollectionPublicationStep(tx: OperationalTransaction, locator: CollectionPublicationLocator): Promise<boolean>`
and `readCollectionPublicationWorkDefinition(tx: OperationalTransaction, locator: CollectionPublicationLocator):
Promise<CollectionPublicationWorkDefinition | null>`. Both read the committed native episode and validate its
current pinned rule, working Source, capture, identity, repair and retained hold on the same live client. Exported declarations and getter data grant no admission,
completion, Source acknowledgement or ordinary reader disclosure.

Search's selected additive `collection-publication` work role carries the live Core `OperationalTransaction`
and this locator. It borrows neither curated Members nor Kind preparation. Before any Source or Type-audience
IO, its adapter must verify the live work-step, exact installed pool, owner/account/partition resources, original
deadline and actual `commandTime(tx)`, then call native admit and getter on that same client. It compares the
entire native definition again after foreign staging and before settling progress. Changed, missing, moved or
unavailable evidence means unavailable. Mechanical work uses the shared Source/compiler/evaluator and existing
WorkAllowance; it restores no Actor and creates no second evaluator or permission engine.

Input and target use the **same actual Collection ID**, with explicit distinct references: input
`kind:'private_working_source'` selects its authorized private native population (`scope:'private_builtin'`);
target `kind:'collection_output'` names its eventual public/unlisted complete output. Equal IDs never select a
Source kind implicitly. Neither active explicit output nor frozen/public output supplies the working population.
The native getter carries actual expanded pinned `{filter,sort:'id',release:{digest,value:FilterRelease}}`,
NativeSourceIdentity, CollectionSourceObservation, IdentityScopeObservation, IdentityNativeReceipt repair proof,
NativeSourceCustody, releaseDigest and audience, together with the immutable rule, committed creation and actual
native output references. Private working Source admission now uses the native capture and canonical generation, including saved rules.

[`collection-publication-episode-contract.ts`](../../../services/kernel/src/library/collection-publication-episode-contract.ts)
owns the selected begin input, source/target/rule references, immutable creation payload and phase/result data.
The Collection row retains the sole private query AST. Episodes retain its immutable digest, rule revision,
release, Collection incarnation/revision and Source generation references, checking current bytes on each use;
they store no second query/profile mirror. Everything/state retain their actual deterministic IDs,
first-write materialization and accepted pinned meaning. Liked stays private; unsupported targets refuse.
Native bodies allocate actual operation/source/output references, never caller-invented UUIDs or receipts.

Begin belongs to the current owner's ordinary authenticated `collection:update`, CAS, idempotency and full
expanded private-family authority. Its native transaction commits the immutable operation and exact source/target
payload with the real creation receipt. `captureDurableInitiator(commandAccessContext(...), actor)` captures the
original admitted account/delegation; `durableInitiatorCommitment` binds the complete DurableInitiatorRecord in
that receipt. The domain reader is the actual DurableInitiatorReader, independently checking exact native
operation/source/receipt provenance and returning only its allowlisted original record. Missing evidence cannot
be reconstructed from current state or permission-shaped JSON.

`staging` and `awaiting_activation` retain B's actual building CollectionOutputRef without a publication receipt;
`refused` keeps B separate from selected complete A. `complete` requires the actual CollectionOutputPublication.
Phase data, count, a first page and the delivered explicit 0..100 selected-set helper in
`collection-publication.ts` do not prove whole-query exhaustion. B stages in bounded steps over the same native
Source/compiler, with query/source/identity/current fences before work and at finalization; unchanged A remains
selected until genuine full exhaustion and successful final activation.

Refresh and revocation use the existing rule revision, Source generation and monotonic listing stamp.
An unchanged admitted rule is a no-op; a real rule edit advances the rule revision and Source generation once,
retires the single pending episode as refused and cancels its exact building output in that transaction,
freeing the native build slot while retaining its rows, and invalidates incompatible cursors and
working Source references. Metadata-only edits do not advance the rule revision. Visibility changes also retire
pending work. Private visibility and rule changes withdraw incompatible public use immediately through the
current native output/source fence and query privacy reduction; the retained A reference is never a fallback
through an unsafe or changed Source. Unlisted reductions receive the same query privacy invalidation.

Decision: native refresh bounds active work to one pending episode and reads only its exact B and currently
selected A; historical output, creation, staging and custody rows remain retained for their existing owners.
A fresh explicit begin may replace incompatible pending work after checking its original evidence, without
enumerating or reclaiming history. Private fact edits alone never request publication. Refused/incomplete B
cannot select itself, and reopening visibility cannot revive withdrawn A or old begin/stage/final work.
Final activation re-admits the current expanded query and all private-family and Collection read authority at
the restored initiator's current command time, including receipt replay. It still requires actual native
exhaustion, Source/identity/privacy fences and a current final authorization; unavailable foreign evidence
remains unavailable. Listing delivery continues to use the shared monotonic protocol, with no new clock/store.

Final activation uses WorkContext.getAuthorization()'s same mounted Access/current readConsent and pool with
createInitiatorRestorer and the real domain reader. Every runCommand retry/replay restores the initiator **inside
CommandAuthorization.prepare at that attempt.time**, then delegates ordinary resourceAuthorization or
accessCommandAuthorization prepare/authorize at the same T before receipt lookup. Current consent, principal,
scopes, floor/operator/delegation, mounted authority and Collection/episode/query/output/source/lifecycle fences
are independently rechecked. Only that real authorized collection:update CommandTransaction invokes the native
output hooks; Core basis, receipt, event and complete B selection commit atomically. Mechanical staging has no
final command authority. Bounded operational staging writes only admitted building-output rows and their evidence; final selection uses
the existing ordinary command output hooks.

Decision: publication first advances the existing bounded canonical Source producer, then stages through the shared
compiler and WorkAllowance; unavailable Search or identity evidence continues to refuse explicitly.
Private query family reads use their mounted own-account authority, matching ordinary private Library readers.
The canonical producer reserves native custody metadata work as well as candidate and ordinary native work,
and advances pending native scope registration without treating it as completion.
Native scope registration keeps the current Source maintenance frame; independent Source work enters the installed
bounded Source admission before producing its native associations.
Dependency enrollment commits a funded Source association and a distinct native directory event on the dependency's
home. A closed directory rolls back partial bridge writes; only the committed inverse and native receipt admit readiness.
Canonical repair compares the complete persisted basis by value, preserving its commitment across JSON object key reordering.
After scope enrollment the canonical Source adopts that registered capture's actual completed frontier, so publication
checks the same native capture, retained hold and canonical identity basis. Current-source reads reserve their native metadata work.
Staging compares detached native definition data across Source calls; custody brands stay local to fresh native admission.
Checkpoint reads restore native partition positions from their persisted decimal representation before exact binding and scope comparisons.
Canonical prefixes stop before an unfunded membership proof, retaining the last settled subject without claiming exhaustion; a single empty seek can still prove exhaustion.
Decision: publication reuses the native Members evaluator with its exact publication admission and private canonical groups; each step has one fixed shared allowance of 262,144 native row-work units, 4,096 empty seeks and 64 MiB, reserving 4 MiB for final native rereads and sealing before evaluation, without refilling spent work.

Native episode/provenance/admission, saved working-source evidence, bounded staging and restored activation are
bound to the existing begin/status operation. Staging commits its frontier, selected subjects and evidence together;
only a committed exhaustion seal can activate output. The working observation uses its native repair receipt
position so advancing the partition head to seal a checkpoint does not invalidate its own replay. Final attempts restore current initiator and expanded
private-family authority before receipt replay, including after successful activation.
Decision: each final attempt restores the same recorded initiator separately for every expanded private-family action on its own account anchor, preserving native action-bound identities and current consent.
Native outcome cases cover
multiple pages, staging rollback/retry and reduced authority with actual output references. Broader integrated
acceptance remains deferred. Source, receiving, publication, control,
late-writer and creation-evidence retention must join the existing native inventory
and disposition obligations. These declarations claim no receiving/frozen/root support, NoData, cleanup authority
or native/runtime pass. Original public dynamic C5, whole-query, replay/revocation and terminal outcomes remain
the unmet acceptance basis; the controller retains native proof and ordinary runtime recovery work.

## Query, identity and cursor bounds

Success fills the requested page or proves a genuinely exhausted final page. If direct work cannot establish
that outcome, return explicit preparation/readiness and retain settled work. The old `4P` candidate formula is not
a completion guarantee or a replacement numeric budget. Performance supplies per-plan bounds in actual units;
no chain of short/empty successful pages over raw nonmatches. Fixed finite ready inputs must reach useful output
after finite preparation, including crash/replay. No whole-account synchronous fanout or new scheduler/service.

Canonical browsing uses maintained canonical-ID indexes and unique prepared result rows. Identity observation,
publication and cursor currentness cover the actual source and complete query dependencies, including excluded and
order originals. Only relevant pending work prepares; changed relevant basis restarts cursors. Continuous disjoint
jobs cannot stall a finite unchanged owner source; no global active marker or universal page gate.
At most 4,096 originals per group are admitted before effects;
published redirects are direct to active terminals. No request-time exhaustive alias walking or all-home sweeps.
The SAME `library-private-follow-counts` participant covers EVERY Library canonical record, including OWNER
candidate/support directories and concurrent first-apply rekey custody. No third participant/independent ACK;
follow-only completion is insufficient. Exact native transactionId/component/job/epoch/version/scope and every
prior removal/addition/fence use the shared native receipt contract, with terminal/account/source fences and stale
destination rejection. The [owner plan](owner-observations.md#shared-operational-identity-and-disclosure-producers)
links the semantic scoped concurrent protocol authority and separate still-required Source2a observation producer.
Stored originals and occurrence notes/multiplicity remain; editing preserves occurrences. Canonical owner views
select latest state with conflict visible, union labels, keep copies/sessions separate and address new writes to
current terminals. Current original and terminal disclosure remains required.

Keep the existing owner cursor envelope, codec, key ring and binding to viewer, route, Collection/incarnation,
filter/query, order, page size, accepted meaning/pins, source/result generation, identity epoch and keyset. Mutable
bases stay inside encrypted position, stable request fields in authenticated binding. GET anonymous tokens remain
deterministic/timeless; account tokens keep fifteen-minute lifetime. Tampering/rebinding/expiry fail closed through
existing errors; changed basis returns stale_cursor and a fresh traversal, never silent meaning changes. Reauthorize
every read. Zone POST retains its separate Search profile and fresh-start-on-unusable-progress policy; no schema,
status/body, cursor codec or common DTO change is selected here.

## Cost

### Direct and ready-result dynamic pages

- Touches: named owner/catalogue index seeks or ready unique result rows, actual candidates including duplicates/
  rejects/lookahead, current source and original/terminal Access, complete disclosure dependencies, summaries and
  control/epoch reads.
- Bound: derive per plan in candidates/keys, points, examined/removed rows, buffers, statements/connections, bytes,
  engine work and output slots. Composed common pages stay within 16 distinct reads and 128 TOTAL output slots.
  Each page/step supplies the INTERNAL cost object and separate shared harness counters in
  [Filtered lists](../search/filtered-list-cost.md#cost); reviewed native specifications bind actual counters, not this prose.
- Growth check: real API/native first/deep/sparse pages at three geometric scales, all owner pools, unrelated
  history/population and alias/duplicate axes. Performance sets numeric limits and executable captures. Returned
  array length, LIMIT, timeout or old 256-proof tests do not prove engine work or replacement acceptance.

### Preparation and index maintenance

- Touches: bounded native input/frontier/result writes, source and foreign dependencies, shared durable work/outbox,
  canonical mapping/index changes during pending identity epoch and terminal fences.
- Bound: each step admits rows/keys/points/bytes/statements/engine operations and retains settled progress. Finite
  total work follows relevant finite input and changed dependencies. No per-built-in witness mirror, repeated
  restart from zero, unbounded synchronous fanout or stored permission.
- Growth check: native three-scale interruption/replay, concurrent privacy change, complete activation/catch-up,
  terminal fencing and useful-page completion. Permanent preparing is failure.
