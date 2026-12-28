# Conditional provider vote review

[Kernel Rating](../README.md)

A reviewed personal vote can change native counts. Bind its review to the current voter, question and Subject. [Source statistics](provider-figures.md) remain independent.

Library importers use [`createProviderVoteCommands({pool, access, clock?})`](../provider-votes.ts).
The factory selects the review, write and reconciliation methods from one [native vote instance](../votes.ts).
MAL also reads the original vote slot. AniList calls `requireProviderVoteTarget` with the original actor
and deadline before replaying a reviewed score.

`putVoteOutcome(actor, input, idempotencyKey)` accepts
`input: {questionId, targetId, units: number | null, guard?: VoteReviewGuard}`. Its success result remains
`{vote: Vote | null, component: SessionComponent | null}`. Unconditional callers keep their existing writer,
receipt and matching-no-op behavior. The HTTP vote body remains unchanged; the guard is an internal producer input.

Trusted provider callers may pass `VoteCommandAdmission` as the fourth argument: `{input, prepare()}`. Its immutable
source operands join the native receipt digest. Preparation returns a callback that runs on the original live
`CommandTransaction` only after authorization and receipt lookup, before any fresh no-op or effect. The source owner
holds its retained review row through that transaction's commit or rollback. Known source changes are deferred to
this callback so an exact receipt replay can settle a lost acknowledgement after cancellation or expiry. This seam
does not supply question or identity participant fences. With both `guard` and `observation`, current disclosure
still precedes replay, while exact reviewed question meaning/scale comparison belongs to fresh execution.

`readVoteReview(actor, questionId, targetId)` returns
`{question: RatingQuestion, currentVote: OwnCountedVoteObservation, guard: VoteReviewGuard}` for the standard
question. It obtains `currentVote` from the existing `createOwnCountedVoteReader` prepare/read/finish path, so
counted zero, clear and proven absence stay distinct and current. The returned guard is closed, copied and recursively
frozen. Consumers retain that exact guard and idempotency key through an uncertain write retry; they do not sample a
new review or substitute `readOwnVotes`.

`readVoteReview` extends the counted witness with Semantic's exact reviewed operand; fresh guarded effects compose the native question and identity participants on the authorized executor, while historical guards retain replay only.

Each available counted-reader observation includes `review: VoteReviewGuard`, with version 1,
`question: {revision, lifecycleRevision}`, `subject: {canonicalId, epochs: [{partition, epoch}]}` and
`ownVote: {state: 'absent' | 'present', observation}`. Epochs are native published unsigned decimal strings from
both requested and canonical homes, deduplicated and sorted. Missing or pending coverage cannot produce a review.
The opaque observation is canonical JSON of the fixed tuple
`[1, ownerId, questionId, requestedTargetId, canonicalId, originalSlot, canonicalSlot, effectiveSlot]`.
Each slot is null for proven absence, or
`[sourceTargetId, units, revision, countedRevision, countedTarget, changedAt, transactionId]`.
It retains explicit clears, zero, source replacement and revision-only changes, with a 4096-byte input ceiling.
Consumers retain it unchanged. The provider entry additionally includes `subject.identity`, the version-1
`IdentityRatingReviewOperand` returned by `readIdentityRatingReview` from `semantic/identity-core/index.ts` for the exact
requested/canonical pair. Its ordered source identities, sorted numeric source homes, sorted persisted control
locator partitions and strict evidence string remain intact in the normalized guard and digest. Semantic owns
validation and classification; Content does not reconstruct its proof or replace it at command time. Preparation
freezes the declared operand fields without authority, including after PostgreSQL JSONB reorder. Old guards omit
this field and keep their original encoding and digest for historical replay; a fresh command using one requires a
new explicit review. Neither preparation nor review holds a lock.

`own-votes-review` imports `IdentityRatingReviewOperand` as a type-only binding from Semantic's public
identity-core entry, not from the semantic root. No extra refusal is added.

The complete closed, copied guard participates in the existing vote receipt digest. Current native account and
Access admission precede receipt lookup. Fresh execution compares question meaning/lifecycle, canonical target,
exact identity epochs and the own-vote witness before no-op, cleanup or effects. A known mismatch throws
`VoteReviewStaleError` (`question_changed`, `subject_changed`, `identity_epoch_changed`, `own_vote_changed`);
missing published epoch evidence throws `VoteReviewUnavailableError`. Errors create no success receipt and an
unchanged unavailable attempt may retry the original input/key. Guard validation rejects malformed versions,
unsafe revisions, incomplete or extra identity-home evidence and oversized observations as `VoteInvalidError('guard')`.

Fresh execution admits `createQuestionVoteAdmission` and
`createIdentityRatingCommitParticipant` before matching no-op, counted-source cleanup, vote writes and events.
Both participants use the original authorized transaction and release their locks only at its COMMIT/ROLLBACK.
The question participant holds the owning definition tuple and compares its lifecycle head; Semantic holds the
local core owner row and compares the complete reviewed source/control/publication evidence. Content then
recompares the native published-home epochs under that fence. The held core completion fence, existing account sharing, shelf gate and counted-row locks serialize
absence and counted-source replacement with the owning Library/merge writers. No additional vote writer or
participant connection is introduced. Unconditional vote admission retains its existing behavior.

Only a question, source or persisted control in another logical home remains `atomic_guard_unavailable` under
the existing foreign enrollment/movement/abort deferral. PostgreSQL co-residence does not satisfy this condition.
Current authorization and disclosure precede receipt lookup; fresh participant admission never runs for historical
success replay or `reconcilePutVote`. A replay returns its original vote/component after business state changes;
readback from `readVoteReview` reports the current counted value. Matching no-op still returns `component:null`.
Providers keep the returned guard/key through uncertain retries. VNDB, Bangumi, MAL and AniList consume this same
entry and writer. Verify native effects, readback and growth for each provider.

## Native question participant

`createQuestionVoteAdmission(): QuestionVoteAdmission` in `question-vote-admission.ts` supplies the question
producer independently of the vote writer and Semantic identity admission. Its exact methods are:

```ts
prepare(input: Readonly<{
  questionId: string;
  question: VoteReviewGuard['question'];
}>): QuestionVoteAdmissionPreparation;
admit(
  tx: CommandTransaction,
  prepared: QuestionVoteAdmissionPreparation,
): Promise<Readonly<{
  questionId: string;
  revision: number;
  lifecycleRevision: number;
  lifecycleState: 'active' | 'retired';
}>>;
```

Preparation copies one routed UUID and the exact reviewed immutable-definition/lifecycle pair (positive int32
revisions). It performs no I/O, holds no resources, and is accepted only by the factory that minted it. It may be
reused across executor retries. The native body calls `admit` on the original live executor transaction after
authorization and receipt lookup, before any no-op, cleanup or effect. The returned state is the state bound to
that lifecycle revision; it does not grant permission to cast on a retired question. The writer still checks the
entire guard, disclosure, units and authority. This participant writes no vote, consent, receipt or event and has
no HTTP endpoint. A returned value is descriptive, never a reusable execution capability.

Question admission supports the command's own logical home only; cross-home attempts explicitly return
`VoteReviewUnavailableError('atomic_guard_unavailable')`, even for currently co-resident homes. The executor has
no multi-home participant enrollment/completion/abort protocol. Its owning command infrastructure must provide
deterministically ordered native home fences held through the _same_ owner commit, including movement and failure
cleanup, before cross-home installation. Neither an arbitrary foreign checkout nor local SERIALIZABLE installs it.
The retained vote writer composes this participant with Semantic's exact reviewed-identity participant. The source
factory alone does not establish provider adoption; original provider journeys verify effects and readback.

Vote routes answer 503 `atomic_guard_unavailable` with `retryable: true` when
`VoteReviewUnavailableError` has that reason, including original provider observation writes and foreign-home
deferral. Other unavailable reasons stay 503 `overloaded` with the reason as `detail`. Same-logical-home reviewed
evidence still commits and independently reads back. The installed problem mapping is the source of truth; live
vote 503 alternatives include this code.

For HTTP verification, supply a dedicated receipt key ring to `createKernel`, distinct from token sealing
keys. Use independent voters to cross the work threshold and compare Global with a protected Realm.
The native public-figure suite covers the 50-vote prior. A 503 `atomic_guard_unavailable` leaves Web
with an uncertain exact retry. Verify the Subject `/figure` response directly. Search owns figures
on `subject.search`.

## Native vote receipt reconciliation

Retain only the producer-prepared native key/digest and question/target disclosure context for an
already-started provider command; receipt reconciliation repeats current authorization and disclosure without
fresh review or effect admission. This linkage fits the existing provider owner's 24-hour window and retains no
provider payload, scrubbed review, units or Library-local vote authority.

Use the same [provider vote commands](../provider-votes.ts) for preparation and reconciliation.

- `preparePutVote(actor: Actor, input: PutVoteInput, idempotencyKey: string): PreparedPutVote` returns
  `{input: PutVoteInput, receipt: PutVoteReceipt}`. Use `input` for `putVoteOutcome`; retain only `receipt` after
  source scrubbing. The producer shares the writer's canonical normalization, including the complete frozen guard
  and optional observation, and the native actor/principal digest basis with fixed kind `rating.vote.put`.
- `PutVoteReceipt` is readonly `{requestKey: string, digest: string, questionId: string, targetId: string}`.
  Question and requested target are the minimal context for current Rating disclosure. Keep this output together;
  callers must not reconstruct the digest or substitute disclosure context. The original native acting identity
  remains a separate authenticated operand, including its client and delegator basis.
- `reconcilePutVote(actor: Actor, receipt: PutVoteReceipt): Promise<PutVoteOutcome | null>` uses the shared
  `ownAccountReceiptOnly` runner with current Rating Access, account/scope and ordinary question/Subject disclosure
  before lookup. A hit returns the original vote and native session component; a miss returns `null` with no fresh
  body, vote, aggregate, event or receipt writes. A changed digest under the same identity/key keeps native
  `IdempotencyConflictError` semantics. An unchanged write that recorded no receipt also reconciles as `null`.

Reconciliation does not compare review staleness, current score, question business revision, scale or lifecycle,
resample started reviews, or require guarded-effect participant admission. Receipt evidence is historical; current
readback stays with `readOwnVote` or the counted reader. Current revoked authority and concealed question/Subject
rules still apply before both hits and misses. No HTTP endpoint or generated client publication is involved.
The existing provider receiver and retained guarded-effect continuation consume these source callables; supported
positive guarded effects and four-provider current readback remain their existing producer/receiver work.

Receipt reconciliation adds one exact native receipt seek after the existing one-question/one-target disclosure
and current Access preparation. It retains those physical bounds and introduces no history or provider scan.
`test/rating/vote-receipt-reconciliation.test.ts` covers stored digest/outcome identity, scrubbed linkage, misses,
native conflicts, changed business evidence and current authorization and exposure.

## Provider vote review Cost

- **Touches:** One current account and disclosed question read, the existing counted-reader preparation/read/finish for one requested Subject, and Semantic's double-collected exact identity review. The account snapshot reads at most one counted row and two exact original/canonical slots. Fresh commands add the question and Semantic participants on the existing executor connection before effects.
- **Bound:** One question and one raw Subject key. The one-key counted-reader bounds and question disclosure remain; Semantic adds at most two identities, two homes, two control locators, 24 bounded read statements/24 evidence rows across its double collection and a 16,384 UTF-8 byte operand. Own-vote evidence remains capped at 4096 bytes. Commit admission retains each participant's documented fixed-key bounds; no vote-history scan or second own-vote reader is introduced.
- **Growth check:** `test/rating/vote-review.test.ts` pins absent, counted-zero and clear output, committed same-home writes, exact replay and foreign-home deferral through the owner export. `test/rating/growth-own-votes-counted.test.ts` retains the reader's independent 256/1024/4096 prefixes. Measure the composed export independently.

Within one home (including different routes in that home), admission takes a PostgreSQL share lock on the actual
question, then reads its lifecycle head. Absence of that head means active revision 1 under the owning question
lock, never absence of serialization. Standard/native and Realm questions use the same path. Retire and restore
update the question tuple to its existing definition revision before changing the lifecycle head. This physical
tuple change forces an older SERIALIZABLE command snapshot to retry rather than read a superseded lifecycle head;
it does not advance the immutable meaning revision. An authoritative definition-changing writer must likewise
update this tuple before dependent heads. Current authoring only inserts immutable definitions. Caption writers
change their independent head and do not invalidate meaning evidence. The common order is question tuple, lifecycle
head, then the executor's native completion fence. Exact replay does not execute that body or update the tuple.

Missing questions or mismatching definition/lifecycle revisions produce fresh `VoteReviewStaleError('question_changed')`.
Malformed preparation is rejected; unknown lifecycle state is `question_observation_unavailable`. Native contention,
deadline and operational failures retain executor outcomes and retries. There is no participant release method:
the original executor COMMIT or ROLLBACK releases its row locks, including failed guards, no-effect completion,
deadline and abort. A completed transaction cannot admit again. Preparation creates no checkout to clean up.

### Question participant Cost

- **Touches:** Preparation/evaluation uses no Access preparation or evaluation of its own. Admission uses the live
  authorized command's one pool/client, locks one primary-key question and reads at most one primary-key lifecycle
  head in two statements; it adds no transaction controls. Lifecycle transitions additionally update that one
  question tuple. Include [lifecycle command costs](question-lifecycle.md) for receipts, management authorization, generation and events.
- **Bound:** One supplied key and one logical home; at most two materialized physical rows. Retained preparation
  contains one 36-byte UUID and two int32 revisions; the result contains that UUID, two int32 revisions and one
  enum of at most seven ASCII bytes, plus fixed object/serialization keys. SQL never materializes meaning, scale,
  captions, histories or unrelated questions. There are no extra pools, checkouts or independently retained handles.
  Index positioning grows logarithmically; this bound does not count MVCC storage as work evidence.
- **Growth check:** `test/rating/question-lifecycle.test.ts` retains real management actions/readback, replay and
  revocation and exercises the native factory, implicit head, both competing schedules, restore ABA, standard
  question, stale/missing keys, unavailable foreign home, abort/deadline and subsequent valid commands.
  Measure SQL and controls, physical plans, bytes, pools and runner phases with independently grown
  selected/unrelated question/lifecycle histories at 256/1024/4096 and fixed keys/native byte caps; no measured
  growth pass is claimed by these source bounds.

## Counted own-score reader

Kernel consumers import `OwnCountedVoteReader` and `OwnCountedVoteReaderDependencies` from
[Rating’s counted vote reader](../own-votes-counted.ts). The reader accepts a database client. The SDK exports
portable request, preparation, observation and result data through [models.ts](../../../../../packages/client/src/models.ts).
Consumers use observations only when the result is `current`; `preparing` retries the same reader instance, actor and
ordered target IDs. Preserve `counted` (including zero), `clear`, `absent` and `unavailable` as distinct states, and
retain source epochs and vote revisions for currentness checks.

Commerce and own-score consumers use these source-derived DTOs, retry `preparing` with identical input and
preserve each observation state.

## Native counted own-score reader Cost

Growth fixtures compose native Access directly so unrelated Kernel HTTP catalog startup does not prevent reader measurements.

- Touches: preparation reads the account once, then reads the standard question, native identity mappings and published requested/canonical-home epochs outside the caller checkout. The identity producer double-collects each supplied source/control home; Subject disclosure repeats a bounded identity collection and prepares and evaluates Access for each original and terminal. The caller phase binds the account home, reads the account once, probes at most 100 exact counted-target keys and batch-probes at most 200 exact original-slot keys. Finish rechecks question, mappings, epochs and disclosure, then re-reads the account, counted rows and original slots in one final account-home snapshot. Every foreign home is released before the caller checkout and final account snapshot.
- Bound: at most 100 raw requested IDs, 100 distinct requested identities, 100 counting destinations, 200 original slots and 200 identity homes, deduplicated. Each counted-target statement uses the exact `(route, voter_id, question_id, counted_target)` prefix and returns at most one row per destination. The additional original-slot statement uses the full `(route, voter_id, question_id, target_id)` prefix and returns one explicit present/absent observation per key. There is no vote-history scan, refill, winner selection, write or event. The intended examined-work bound is constant rows/statements and logarithmic B-tree positioning with retained history, including Account/question/identity and Access evidence. Revisions, counting identity, units, time and transaction ID survive final comparison and the review DTO; each opaque witness is bounded to 4096 bytes. These native output caps alone do not establish that examined-work bound.
- Growth check: `test/rating/own-votes-page.test.ts` retains the exact native counted-reader outcomes. `test/rating/growth-own-votes.test.ts` measures only `readOwnVotes`. `test/rating/growth-own-votes-counted.test.ts` adds independent 256/1024/4096 physical-prefix measurements through the production prepare/read/finish reader and real Access for unrelated votes, same-voter/question retained losing rows, selected-source redirect and mapping/authority history (including expired Access grants), and relevant repair backlogs. Requested keys, homes, admitted cardinalities and byte caps stay fixed. The shared harness charges SQL/controls, participating connections, physical plans and raw wire bytes without changing catalog, MVCC or asynchronous attribution. Fixture counters charge reader and command-runner phases, Access preparation/evaluation, database-row materialization, retained identity/Access/reader payloads and serialized results as UTF-8 bytes. Growth requests fix one legacy alias and one unavailable key at two Subject homes; the exact native cases retain the other observation variants.

Use independent fixed-size captures for current journeys, pending authority and stale-finish cleanup
to preserve the telemetry cap. Repeat identical inputs and restore losing slots or pending markers
after each negative observation. Measure successful retries with the same inputs.

A previous selected identity, source and authority history run examined 3,660, 12,876 and 49,740 rows
at the three scales. The terminal-closure directory lookup grew with history and several byte counters
exceeded their bounds. Require a fresh physical prefix plan and exact byte results before accepting
the bound.
