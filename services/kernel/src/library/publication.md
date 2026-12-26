# Publish a dynamic Collection

[Library](README.md)

Choose [selected publication](#explicit-selected-set-publication) for an explicit set. For an entire query, stage a complete replacement and activate it atomically. Keep the previous completed output readable on failure.

## Native whole-query episode storage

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
prerequisites remain unavailable. Staging and [final activation](collection-publication-final.ts)
require separate authority. Neither can turn missing evidence into a successful empty result.

The existing terminal participant invokes `purgeCollectionPublicationEpisodes` in bounded owner-indexed pages,
removing private source/operation/initiator snapshots even when completed public A is retained. The three families
join its native probe inventory. Current account fences prevent late creation. Foreign principal/operator custody,
shared Core history and receiving/SDK minimization remain explicit pending obligations; local exhaustion cannot ACK.
The focused episode suite adds original native creation, replay/current authority, changed rule and receipt-retention
and built-in first-write assertions. These native assertions have not been executed here.

## Explicit membership Publication hooks

`collection-source-output.ts` exports `beginCollectionSourceOutput`, `appendCollectionSourceOutput`,
`completeCollectionSourceOutput`, `cancelCollectionSourceOutput` and `readCollectionSourceOutputInventory`.
The first four use the actual caller-owned Core command transaction with current `collection:update` authority
bound to that Collection; they hold its curator's native `shareAccount` fence through commit. The caller supplies
an explicitly selected membership set through ordinary Source/subject admission and emits its ordinary Collection
update event. These hooks do not implement query evaluation, another command runner or grants. The ordinary
selected-set HTTP consumer is `collection-publication.ts`, described below.
The native output test calls them through real Access-authorized Core commands. The production native source
reader consumes their selected COMPLETE facts; no private-query producer or test inserts ready output.
Native output byte admission measures returned row projections (empty PostgreSQL command results cost zero projection bytes), the read snapshot rolls back any dispatched BEGIN rejected during result admission, and the runtime fixture composes Library before creating and exposing saved-dynamic Collections through the owner API.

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
`CollectionOutputPublication` locator described in [native capture](../../../../docs/library/collection-source.md#existing-owner-native-capture-and-custody).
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
Unsupported or unbound source/work contexts remain unavailable. keep selected ordinal dispatch at its
declared one-row limit and preserve the existing finite preparation and page continuation schedule.

Source storage retains at most two generations, including cancelled, abandoned and superseded copies. With no
actual destination-disposition producer, a third allocation returns `dependency_unavailable`; it never reuses a
lease, infers NoData or deletes a source copy. Source-local inventory returns the exact retained generation keys
and member counts in one indexed bounded range. It does not certify receiving/control/reader cleanup or terminal
account erasure. Terminal public freeze and the actual shared disposition binding remain pending.

## Whole-query publication staging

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
scoped-observation producers. Catalogue leaves require Search’s current public generation and index
evidence. A pure owner query needs no catalogue index. Verify interrupted and replayed allocation,
unknown versus empty cardinality, ordinary-hook refusal, changed fences, selected A preservation
and the third-copy limit. Verify the whole-query lifecycle separately.

Retention/custody inventory: `collection_publication_staging` is keyed by `(route,collection_id,generation)`, with
exact publication and account indexes; it retains only immutable rule/native source/custody references, digests,
scope basis and a bounded frontier, never another private AST or Actor. `collection_publication_staging_evidence`
adds the exact canonical subject key, including excluded decisions. `collection_publication_staging_seal` retains
the native version/fences/commit position. All three are noncascading FK descendants of the existing retained output
and join its positive account-erasure inventory, including after source curator minimization. Account/receiving and
native admission fences reject late writers. Disposition must remove evidence/seal before staging and output; there
is no new cleanup participant, reclaim, lease ACK, public Search payload, work payload mirror or terminal completion.

## Whole-query publication transport declarations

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
Check HTTP grammar, disclosure, actual output rows and receipts through the native fixture and default
worker in [publication HTTP](../../test/library/collection-publication-http.test.ts).

Retain the 100-key and 262,144-row staging ceilings; do not raise either cap or reduce a useful producer limit while the complete first-subject plan exceeds them. The derivation and remaining plan work are recorded in [Whole-query Collection publication cost](cost-preparation.md#whole-query-collection-publication).

[`collection-publication-staging.ts`](collection-publication-staging.ts) selects the stored population.
A public catalogue plan needs the current Search generation, index and disclosure evidence. Refuse missing
proof before dispatch. An owner-only plan's zero engine budget cannot fund a catalogue request. A private
owner plan cannot use a public catalogue hit, selected output A, a returned phase or a copied checkpoint
to complete B.

## Explicit selected-set publication

The distinct whole-query seam in `collection-publication-work-admission.ts` rejects clients without
the original live Core work-step, exact fenced owner namespace and native attempt time before IO. Its published
locator and result declarations remain unchanged. It consumes the real episode, operation/source, creation receipt,
current rule and native Source readers. A current pinned definition is returned only while the private working Source,
identity observation, repair receipt, custody and unknown-size B still match the exact episode. Selected-set output
rows cannot supply that authority. This admission does not establish whole-query completion, disclosure support or
activation or subsequent lifecycle guarantees.

`POST /v1/collections/{collectionId}:publishSelected` takes the closed body `{revision,subjectIds}` and ordinary
Idempotency-Key. `subjectIds` is an explicit selection of 0–100 distinct raw native Subject IDs. Calling this
method consents to publishing the current title/description/presentation metadata and changing visibility to
`public`, together with **only that verified selected set**. An explicit `[]` requests an empty publication; an
omitted array is invalid. This is not publication of an entire saved-query snapshot. Complete saved-query result
publication remains a separate producer and outcome; neither a first page nor a query-wide count fulfills it.

Saved `source.kind` selects the population: `owner` uses Library facts, while `catalogue` includes matching
catalogue Subjects without requiring curator facts. Omitted source retains owner compatibility; built-ins remain
independent. Publication admits the stored expanded rule and accepted release, rather than reinterpreting it against
current activation. Confirm population support at the selected publication boundary. A catalogue
selection needs positive evidence from that producer. Neither owner capture nor discovery can replace it.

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

Retain the first prepared header/rule as this request's comparison across Core serialization retries.
Each attempt reacquires current owner/private authority; a changed definition returns conflict before requesting
its replacement Source. A new request and an authorized exact receipt replay still prepare from current evidence.
The existing real source-fence race pins rollback and conflict; the replay/replacement cases retain their assertions.
The replacement read walks ordinary one-key cursors because the shared fixture retains earlier owner facts, and
the accepted-release case reads its already prepared Source without starting an unrelated preparation worker.

Reuse the selected publisher with saved population and accepted meaning; incorporate the catalogue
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
No pending or unavailable response can masquerade as a complete empty result.
Check `test/library/collection-publication.test.ts` for empty and nonempty selections, membership denial,
CAS and Source races, replay, current authority, two-generation refusal and closed inputs.

A point observation of up to 100 named Subjects cannot cover excluded, ordering or population dependencies.
Use the [scoped identity participant](identity.md) with the actual Source. Semantic supplies
[epoch mapping](../semantic/identity-epoch-mapping.ts) and [public filter inputs](../semantic/public-filter-source.ts).
Verify admission, destination disposition and canonical worker binding independently. Missing evidence
must never become a successful empty page.
