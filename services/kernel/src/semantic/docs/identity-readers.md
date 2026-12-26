# Scoped reader publication and complete query dependencies

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

## Source scope is an owner plan, not returned hits

Use ACTUAL native plan keys and observations. Library's existing Collection header has `(route,collectionId)`,
incarnation, sourceGeneration, revision, listing stamp, accepted release/profile/state pins and factFence;
its raw ranges are stored-original keysets. The existing Source observation additionally binds normalized query,
order, projection and accepted meaning. Scope those observations to their actual authority/population and COMPLETE
expanded query. Expand saved filters before gathering dependencies, including false/excluded originals, NOT,
order-only originals, membership, labels/parents, pins/meaning, identity support and public/FOREIGN dependencies.
One candidate's returned positive witness is not complete-query evidence. A broad catalogue plan can genuinely
depend on all groups; that cannot impose its barrier on an unrelated finite owner source.

Library's adopted structural plan has ONE candidate per `(owner,canonical)` and structural `(original,scope)`
existence/extrema, with inverse `(original,owner,scope)` access. Scope dimensions follow accepted family/profile/
lifecycle/label/state/holding and order meaning; facts remain native. A million sessions for the same original,
profile and lifecycle cannot make a million directory rows. Native session/copy/fact indexes find extrema and the
next surviving top after withdrawal. No per-fact witness/copy, membership mirror or required legacy
`canonical_source_fact` write is the directory proof. That existing table is physical inventory only.

## Required registration, arm and finish protocol

A ready scope must first establish full dependency registration under the SAME native source mutation frontier
and owner/generation as its observation. Bounded bootstrap scans the source population, including excluded/order
support, while native indexed OLD/NEW dirty capture retains changes behind the frontier. Registration is not ready
until captured work and a final writer fence close the scan. Source edits atomically update structural registration
or retain exact bounded repair work and invalidate readiness. A plain broad `readOwnerFactVersion` mutation alarm
cannot certify that this registration is complete. No silent full-source scan moves into a public request.

The two existing batched page probes must observe an affected pending claim/arm even before asynchronous
source-summary delivery. A source cannot remain readable with an old clean summary during that gap. The actual
owner plan must bind its complete registered dependency cut to those probes and native registration frontier,
without enumerating dependencies on the page. Closing that gap within existing SQL/row allowances is a REQUIRED
missing native producer proof, not a claimed consequence of an eventually delivered summary. If an actual plan
cannot do so, its native case stays red; prose cannot turn a mutation version into a complete observation.

The native negative must pause delivery after a real relevant claim commits but before the source receives
its arm. Target an excluded or order-only original with that claim while keeping the source fact version
and returned positive IDs unchanged. Start/final validation and an old continuation must refuse the stale clean basis. A second schedule
lets arm, effects and finish all complete between probes: the changed committed scoped revision must still
invalidate the page. Run both inside the existing inclusive page capture. Passing only after injecting a
summary, adding a remote admission lookup or sampling returned IDs does not close this boundary.

Jobs discover affected scopes through the native inverse dependency index. Scope registration racing a claim
must handshake with that claim under the source/attempt fence: either the registered scope is included in arm
custody, or registration stays unready until it consumes the job's current mapping/publication. Before canonical
effects for a scope, its affected partition summary must durably ARM that exact job/attempt/version, with native
source ownership and receiving custody. A first registration cannot slip between discovery and effects. Fanout
to many scopes is retained bounded work, not synchronous admission enumeration or uncharged per-page SQL.

Each partition summary is keyed by actual scope and native source incarnation. It carries a COMMITTED SCOPED
reader revision and truthful active/repair state. Arm/finish messages have exact native receipt custody; duplicate
and delayed delivery compare immutable attempt identity under the same fence as cancellation. Finish is accepted
only after all scope-specific OLD withdrawal, NEW addition, first-apply, source handoff and participant effects
are in custody. A cancelled attempt cannot arm later or publish a source change. A published lower-numbered job
finishing after a higher one must still advance the committed scope revision: `max(allocated epoch)` loses that
change. A cancellation after a higher publication cannot regress the revision or overwrite active state.

Library scope completion enumerates the native `LibraryScopeEffectsPage` frontier from its first sealed
page through exhaustion under the same seal key, generation, version and frontier. Every exact selected
receiving binding, applied effect and control custody is resolved from committed owner records; caller arrays
are optional hints. Retained completion rows bind source registration/capture/generation and immutable attempt.
A changed seal invalidates the earlier prefix. Only live Source-local `verifyLibraryScopeEffectsSeal` plus the
final native source/owner/attempt guards can finish the scope. Pending, missing or unsealed pages cannot seal
zero, clear an obligation or increment the committed revision as completed. Native WorkReceipts debit the
original reserved dimensions. Public catalogue completion requires its distinct native projection/receiving
coverage; Library exhaustion supplies no public catalogue proof.

Retirement progresses actual active attempts before directory release. The source persists each sending intent
before visiting its directory home. Release under the same open bridge records a native receipt and tombstone
before source-local forward custody is removed; a closed bridge keeps the ticket discoverable. Only exhausted
source-local obligations and actual native hold release permit the retired-state commit. This retires the
scoped registration, not the native business Source or its independent purge obligations.

The existing source observation must consume these partition summaries through retained, indexed repair and a
native source-local publication CAS. A new accepted summary advances the source's COMMITTED scoped scalar revision
and retains pending work until all covered dependencies are current; it does not copy a per-job global history.
That CAS is local to the actual source, not a source-wide catalogue marker. Reordered messages are compared by
committed summary version and exact custody, never job allocation order. Replacing a summary must preserve
unfinished arm/finish obligations until the receiver durably covers them. Registration retirement, source moves
and cursor expiry release refs only after exact receiving custody. Unknown summaries keep that source unavailable.

At page start, validate current source authority/incarnation/query/order/pins and a clean committed scoped reader
revision using the existing observation. At final page validation compare the SAME complete basis and revision;
any intervening relevant arm/finish/repair invalidates it even if the source is clean again. A continuation is
current only against that source's current clean observation. Existing opaque cursor signing binds that scalar
basis; no new vector/crypto is selected. Continuous disjoint jobs cannot change it. For finite unchanged owner
input and eventual successful I/O/fair work, relevant preparation settles and useful pages continue. Global active
count gating fails this progress condition, even if each individual job is finite.

## Native bindings and required evidence

Before publishing a scoped result, check each applicable binding. Missing complete observations,
registration or summary custody must leave that scope unavailable.

| Owner and actual source                                                      | Delivered evidence                                                                               | Required native boundary before readiness                                                                                                                             |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library `collection-source.ts:createCollectionSource`                        | Source shape and observations for supported requests                                             | Complete admitted native prepare/prefix/containsSubject/readRawStoredPrefix binding for structural owner and Collection plans, including false/NOT/order dependencies |
| Library `collection-source-native.ts` and its header/members/facts/probe SQL | Actual header, stored-original ranges and bounded points                                         | Structural inverse directory, first registration/fence, source-local scoped summary consumption and final coherent observation                                        |
| Library `owner-write-sequence.ts:allocateOwnerWriteSeq`                      | Delivered native allocator, private counter/entry columns, and integrated set/clear/Undo writers | Bounded legacy NULL cutover and canonical readiness; the primitive alone supplies neither directory nor identity ACK                                                  |
| Library `owner-fact-version.ts:readOwnerFactVersion`                         | Indexed account-home mutation version                                                            | Complete dependency capture/registration and summary custody; broad mutation alarm alone is insufficient                                                              |
| Search `scope-source.ts`                                                     | Request admission and native prepare/prefix/evaluate contracts                                   | Complete native canonical Source and physical namespace/source authorization, including negative/excluded/order population                                            |
| Search `source.ts:SubjectSource`, Semantic `search-source.ts:subjectSource`  | Subject chunks/snapshots and bounded facet samples/probes                                        | Complete scoped producer observation and native canonical-index participant, not sampled returned IDs                                                                 |
| Semantic native STORE/mapping                                                | Native STORE, bootstrap, current-route reads, generic home/shard basis, ordered P=1 custody      | Complete scoped mapping maintenance and registration handshake; fixed participant custody still gates publication                                                     |

The generic published identity basis uses 64 committed shards on the physical pool that owns the partition map.
`identity_home` starts with each home's actual group-version and redirect-sequence sum. Group and redirect
changes then advance its structural generation in their own transactions. An initial ready singleton with
same-transaction revision-1, self mapping, gate and membership at its active home adds a new Subject without
changing any existing mapping. Its insertion advances the birth revision and preserves the structural generation.
The Subject's native transaction ID and recorded command anchor one statement snapshot. The predicate
checks the active partition, first revision, mapping, gate and original membership by their complete
primary keys. Missing rows or a different owner epoch fail certification. A competing member of the
same generation, any later revision or any redirect also fails certification. Each negative check stops
at its first counterexample and stays inside the writer's serializable transaction.
An insertion without that birth evidence advances the generation, even with the same header shape.
Group claims and pending controls contribute independently to the pending count. Topology changes
retain the native epoch, writer, state and move destination. Ordinary position advances have no effect.
Each home updates only its shard (partition modulo 64). Each shard binds its initialized home tuples
and committed structural changes in order.
A read compares two ordered 64-row observations. Each requires every shard, 64 active homes with native
controls per shard and zero pending claims. Missing or changing evidence returns preparing. Existing generic
cursors restart once at migration to the v2 digest and again when their committed identity meaning changes.

An unbound relevance-ranked bibliographic catalogue first page with a positive exact Type filter may select the second complete v2 digest across committed fresh self births.
Each of its two independent snapshots also binds the lineage and structural revision of every shard. All
home topology, group, redirect and pending transitions advance that revision. Within the same transaction,
the native birth initializer accounts for exactly its own newly inserted self group after recording the
original, mapping and home gate. A legacy initializer or any additional transition advances the revision.
Both snapshots must be complete and clean and their structural vectors must match. Continuations and
previously bound observations continue comparing the full v2 basis. Apply the schema before the new
reader, and restore the former reader before reverting the schema.

For a public Book TypeList, `public_filter_published_coverage` binds the child read definition to the active
physical publication. Its coverage generation tracks projection and privacy work. The selected mapping reader
checks pending claims and terminal closure for the requested originals. A claim on an off-page original can
leave both the current window and its physical publication unchanged.

The missing operand is the public identity scope's capture ID and clean committed revision bound to that
publication, incarnation and complete type/name-order definition. A relevant claim must be visible at the
start and final reads, and its completed effects must advance the revision used by an authentic continuation.
`identity-scoped-observations.ts` retains the public attempt in `identity_scope_completion`; finishing it
still requires the public projection producer's complete effect enumeration and receiving custody.

Search's actual `searchWorkModule -> startSearchIndexing -> createSubjectIndexer`, subjectIndexName/subjectAlias,
per-generation subjectConsumer, 256-ID chunks and `refresh: wait_for` bulk precede ordinary checkpoints. They do
not supply complete canonical/negative-query observation or SourceAccess. Native namespace/query admission must
prevent FOREIGN private lookup before engine work; current original/terminal admission and privacy-reduction
ACKs remain independent. Full Search/Library publication cannot be proved by producer-focused missing-capability
cases. Each missing row requires an owner-native case and actual SQL/engine binding. STORE and bootstrap
acceptance exercise the implemented scoped route without substituting for those missing producer records.
