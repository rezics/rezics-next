# Import classification observations

[Kernel Rating](../README.md)

Use [the source contract](../source-classification-contract.ts) for observations on an exact association. [Native assessments](assessments.md) never inherit provider ballots.

## Imported classification observations

[register.ts](../register.ts) exports `createSourceClassificationProducer(config)` for the existing Imports and Web
server compositions. Its methods are `put(PutSourceClassification)`, `clear(ClearSourceClassification)`,
`readExact({actor, subjectId, association, deadline})` and
`readBatch({actor, subjectId, associations, limit, deadline})`. The supplied-key batch accepts one Subject and
1–32 selected associations; an empty selection returns an empty array without IO. It rejects oversized input
before any authority or source lookup and never discovers classifications or refills withheld results.
`SourceClassificationProducer`, `SourceClassificationFigure`, `SourceClassificationRead`, the mutation/input
interfaces, closed ingestion schemas, digest helpers and the maximum batch constant are actual exports.
These producer methods also back the mounted source classification transport below. There is no public fence endpoint or new governed resource.

The finite VNDB profile is defined in the [shared classification contract](../../../../../packages/definitions/src/source-classification.ts).
[VNDB's official Kana fields](https://api.vndb.org/kana#vn-fields) define tag confidence as the provider's
`tags.rating`, greater than zero and at most three, and `tags.lie` as a boolean. Character `traits.lie` is also a
boolean; character traits do not provide confidence. The admitted record/member pairs are `v…`/`g…` and
`c…`/`i…`. No confidence is converted into a probability, enjoyment star score, vote or local classification
ballot. Independently provided `confidenceCount` and `lieCount` are optional nonnegative integers. Omitted
counts stay absent, including in the public DTO; ordinary Kana tag/trait responses do not supply those counts.
Imports owns actual payload extraction, permission and licence admission. There is no provider fetch or second
producer here. This capability does not admit an otherwise prohibited dataset or converter.

A native canonical classification may receive an independently licensed imported observation; an imported
candidate additionally requires the same facts tuple as its current Semantic provenance. Imports supplies the
external association identifier; Semantic remains authoritative for the selected canonical candidate and provenance.

Every association binds Subject, property, candidate, candidate revision, release, Context, exact target and
`qualifiersDigest`. `classificationQualifiersDigest(publicStatement.qualifiers)` hashes canonical snaks with
`{property: id, value}` and preserves qualifier order. The empty qualifier list has its own digest. The native
adapter calls Semantic's published `currentRelationFacts`, `candidateSources`, `readRelease`, `readContext` and
current Subject identity/Access interfaces. It contains no Semantic SQL, display-text matching or alternate
candidate selection. It uses the public statement audience and independently checks target readability. Missing
release/provenance authority cannot produce an available figure. A replacement, different revision, changed
qualifiers or Context uses a different slot; old figures remain attached to their original identity.

The release identity uses Semantic's `sha256:` prefix followed by 64 hexadecimal characters; observation and
qualifier digests remain unprefixed. The adapter requests caller-owned source-fence resolution from Semantic,
then verifies candidate provenance against the observed record and independently anchored facts fences. Passing
an absent route key to Semantic's ordinary source-filtering mode would discard imported candidates before this
verification. Deprecated display candidates are not current associations.

Treat a selected Subject or target identity revision change during hydration as `changed`; retain the
VNDB confidence domain (0, 3], allowing zero only for explicitly supplied counts.

The immutable observation identity is SHA-256 of canonical JSON
`["vndb-classification-observation.v1", association, payload]`. The payload includes exact source alias, record,
association member, indicators, supplied counts, millisecond UTC `asOf`, attribution, licence and either an explicit
source revision or `{kind: "unversioned", digest}` for the permitted source payload. This provider digest is distinct
from the native immutable observation digest. CAS and idempotency keys are command input, outside that identity.
Only admitted fields are accepted. `classificationObservation` lets Imports compute the next digest before submission.

Both commands require explicit `expectedObservation` (`null` for no head) and an idempotency key. Current native
`source_statistic:write` Global authority is checked before every receipt lookup, including exact replay and retry.
The command also prepares the current Subject identity mapping and locks and checks the Subject's nonredirected
identity before receipt lookup. This applies to clear without requiring public association or Context disclosure.
Every changed payload requires matching CAS. Older observations conflict even with matching CAS; a different
equal-time observation or source rebinding requires the current digest. An identical immutable payload is already
satisfied. Clear retains a tombstone, preventing delayed observations from resurrecting a slot. A clear cannot
rebind a retained slot to another source record/member. Clear still works when the original association, Context,
provenance or source tuple is no longer publicly readable, using the existing governance/bulk authority alone.

Two Rating tables retain immutable observations and one exact current slot. They have no voter, question or native
aggregate keys and no dependency on the private native-ballot implementation. Neither enjoyment aggregation nor
classification ballots consume these observations. Reads compare current Semantic evidence, local head identity
and the source tuple fence before and after filling DTOs. Fence homes are independently anchored and released;
no command holds a foreign checkout or writes a foreign partition. DTOs label provider, source/member, observation,
source version, units, as-of, age and unavailable indicators. Unknown and concealed associations both return
`{state: "unavailable", reason: "not_found"}`; absence of a current observation uses `not_observed`. Typed missing
provenance/authority and changed-observation states carry no retained source payload.
Missing and cleared heads participate in final head equality too: a concurrent first publication or replacement
of a tombstone returns `changed`, rather than a stale `not_observed` result.

Lifecycle visibility is checked on every read and publication/replay, rather than copied into another projection.
The existing default worker already registers the Rating event catalogue, including
`com.rezics.rating.source_classification.changed.v1`; no aggregate drain or repair effect consumes it. Retraction,
Context withholding, qualifier changes and fences need no asynchronous removal or scan. A retained clear is the
bounded repair operation. An association never migrates by Subject merge, label equality or target redirect.

## Exact association read Cost

- Touches: `readExact` delegates to the supplied batch with one key: two Semantic observation passes, two anchored
  Rating head reads, and two anchored facts-fence passes for a nonempty published slot. Each Semantic pass includes
  distinct holder/target `resolveSubject`, one `readContext`, one `readRelease`, `currentRelationFacts` and a separate
  `candidateSources` probe, plus a supplied identity-mapping batch and an anchored item identity version for each
  distinct holder/target. Missing authority suppresses slot lookup; cleared/empty slots suppress fence reads.
- Bound: one supplied association, two head and observation primary-key probes per pass, at most one tuple per fence
  pass. The explicit lateral `LIMIT 1` paths bind the entire Rating primary key before reading payload bytes; each
  stored payload is capped at 8192 bytes. Nested Semantic/Access work retains its owners' bounds, including selected
  slot expansion/history and cold release loading; it is not counted as a single constant query.
- Growth check: focused native tests cover empty, denied, stale and current branches; strict physical plans and
  independent 256/1024/4096 growth of associations, observations and actor ballots require independent evidence.

## Supplied association batch read Cost

- Touches: for N supplied keys, two Semantic passes over at most N Context/holder groups, N+1 distinct holder/target
  identities, N distinct releases and N Contexts; two Rating reads each return at most N heads/observations. Each
  Semantic pass additionally batches identity mappings and reads at most N+1 anchored item identity versions.
  Each fence pass deduplicates at most N tuples and issues one exact query and anchor per participating partition.
- Bound: N <= explicit limit <= 32. No refill, Subject classification inventory, vote query or source-history survey.
  Rating examines at most N selected heads and N selected observations per pass, with logarithmic B-tree positioning.
  Bytes include up to N capped payloads plus bounded association keys. Whole-operation costs additionally include
  two times all real Semantic/Access callees above, snapshot controls and cold release bytes. Those nested terms
  require Performance review before assigning a numeric whole-operation ceiling.
- Growth check: focused native tests enforce the supplied-key limit and empty branch; all-pool physical-prefix and
  runner measurements at the three independent growth scales remain required.

## Put observation Cost

- Touches: each Core attempt prepares native writer authority, one Semantic exact observation and one anchored tuple
  fence and current Subject identity mapping before receipt lookup; authorization locks one Subject and reads its
  item identity version even on replay. The body locks one source slot, reads one current observation, inserts at
  most one immutable observation, updates one head and emits one registered event/receipt. Replay skips mutations.
  After commit, exact-association disclosure runs the read operation above and compares the committed digest.
- Bound: one exact association/slot, payload <=8192 stored bytes, and one immutable insert per changed attempt.
  Concurrent writes serialize on the Subject/slot; CAS rejects a stale writer. Core's existing retry count multiplies
  attempt work, including native authority and anchors; final disclosure includes every exact-read dependency above.
- Growth check: focused native tests cover replay, independent receipt authority, stale CAS and competing writers.
  Native physical-work growth and uncertain-commit injection require separate evidence.

## Clear observation Cost

- Touches: current native Global writer authority before receipt lookup, one locked Subject, one exact locked slot
  and current observation, at most one immutable tombstone insert, one head update, one registered event and receipt.
  Preparation reads the Subject identity mapping; authorization reads its item identity version before replay.
  Replay and identical tombstones add no new observation/event. There are no public Semantic or tuple-fence reads.
- Bound: one retained exact key per attempt; no candidate inventory, provider fetch, ballot touch or repair scan.
  Primary-key probes retain logarithmic positioning as unrelated histories grow; existing Core retries multiply
  the command/authority work. Clear payload contains only exact tuple/member, as-of and the literal clear marker.
- Growth check: focused native tests clear after Subject denial, Context denial and source fencing, and reject
  older resurrection. Three-scale all-pool physical work requires separate measurement.

## Mounted source classification transport

The production Kernel installs `sourceClassificationRoutes` through `ratingRoutes`, using its real Pool,
Access and route key. `createSourceClassificationProducer` remains the only writer. No provider payload is
admitted by installing these routes. Imports must supply an admitted aggregate, explicit licence and attribution,
exact provider record/member identity, source version or payload digest, observation time and authentic current
Semantic association. Ordinary Kana association payloads do not imply counts or denominators.

Use the existing Subject `:id` resource path with explicit `:read`, `:put` and `:clear` methods for
supplied-association reads and immutable CAS commands. Imports consumes them through the generated Eden client;
official client declaration emit for these routes stays on the compiler database.

[Client types](../../../../../packages/client/src/index.ts) derive request and 200 response aliases
directly from the mounted `$read`, `$put` and `$clear` declarations.
The [import client](../../../../../services/importer/src/api/import-client.ts) uses the same operations.
`SourceClassificationPutResult` and `SourceClassificationClearResult` preserve `published | cleared`
on both mutation paths.

`POST /v1/subjects/:id/source-classifications:read` takes `{ associations: [...] }` (zero through 32).
`SourceClassificationBatchInput` and `SourceClassificationBatch` are exported from `rating/register.ts`.
Items preserve supplied order. Available items include provider, exact association, observation digest/version,
source record/member, asOf, confidence and lie availability, optional explicitly supplied counts and provenance.
Empty input returns `{ items: [], actions: [] }` without calling the producer or inspecting authority.
Unknown or stale associations return unavailable items; no retained history or source-fence inspection is exposed.
Anonymous readers receive no importer actions. Current Global writers receive `put` and `clear` actions.
The response is private to the request (`Cache-Control: no-store`).

`POST /v1/subjects/:id/source-classifications:put` takes `SourceClassificationPutInput`: association,
value and required expectedObservation (digest or explicit null). It requires a structured Idempotency-Key.
It returns observationDigest, published state and current figure. `:clear` takes `SourceClassificationClearInput`
with the same CAS identity and a clear value, and returns observationDigest and cleared state. Both carry the
registered command session component. A conflict requires inspecting current state and making an explicit new
intent with that digest. An uncertain response retries the identical body and key; it does not create a new intent.

Example states for Web: a confidence observation has `confidence: { state: "available", value: 2.5,
unit: "vndb-tag-rating", minExclusive: 0, max: 3 }`; a lie-only observation has unavailable confidence with
reason `not_supplied`. A supplied zero lieCount remains zero, and an absent confidenceCount is omitted.
A cleared slot is unavailable with reason `not_observed`; a stale Semantic identity is `not_found`; a changed
selection is `changed`. Transport failures use the existing Problem response and preserve the original intent
for retry. These source observations remain separate from community classification ballots.

## Read transport Cost

- Touches: strict input validation and serialization, then two producer batch reads and current writer action
  checks, plus bearer reauthentication between selection and final checks. Each producer read includes two
  current Semantic/disclosure observations, two exact observation-head reads and two current source-fence reads.
  Each Semantic observation resolves selected Subject/target anchors, Context access/defaults, releases,
  current relation facts and candidate source references. All use their owning native adapters.
- Bound: 32 supplied identities, one Subject, 65,536 serialized input bytes; empty input performs zero producer
  or authority calls. Each selected relation/head uses the existing route and exact identity key. Duplicate
  supplied identities preserve output order. No classification inventory, history scan or cross-partition join.
  Response size is bounded by the admitted observation field limits and 32 supplied association identities.
- Growth check: focused mounted tests pin empty input, 32/33 validation and public current output. Independent
  native growth at 256/1024/4096, all-pool examined-work charging and physical-prefix plans remain continuation
  work; these structural bounds are not measured ceilings.

## Put transport Cost

- Touches: strict association/payload/byte validation and structured key parsing, one existing producer put,
  registered receipt/event/session handling and response serialization. The producer owns current writer
  authority before receipt lookup, exact slot CAS and current Semantic/source-fence checks/readback.
- Bound: one supplied association and one immutable observation intent; no additional writer or storage.
  Existing command retry limits multiply the underlying work. Invalid payloads reach no producer call.
- Growth check: focused mounted tests cover publication, exact retry, denial before replay, conflict and deliberate
  replacement. Native physical-prefix and race measurement requires separate evidence.

## Clear transport Cost

- Touches: strict association/clear/byte validation and structured key parsing, one existing producer clear,
  registered receipt/event/session handling and serialization. The producer rechecks current writer authority
  before receipt lookup and locks only its exact Subject observation slot.
- Bound: one supplied association and explicit expected head; public Semantic disclosure is not required to
  clear a retained slot after concealment. No retained payload is returned by this route.
- Growth check: focused mounted tests clear an observation and verify anonymous reads cannot resurrect it.
  Native growth and current-authority race injection require separate evidence.

Require independent native 256/1024/4096 growth, strict physical-prefix
plans and all-pool bytes/controls/runner charging. In particular, Semantic's expanded slot selection, retained
history, identity authority and cold/composed release loading need whole-operation bounds; the supplied-key cap
alone does not prove them. Current source-fence and identity preparation is released before command acquisition;
final publication/read disclosure remains separate from a commit-held foreign authority witness. Exercise races and unknown delivery across the mounted API and its Importer and Web consumers.
