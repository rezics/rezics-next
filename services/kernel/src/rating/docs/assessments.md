# Classification assessments

[Kernel Rating](../README.md)

Use [native ballots](../classification-ballot.ts) to assess disclosed associations. [Own assessments](my-assessments.md) supports return and withdrawal. A [provider observation](source-classifications.md) is independent.

A classification association is the exact current Semantic statement, not its display label. The first native reader supports only disclosed Global associations whose released property is in the `classification` group and targets `skos:Concept`. Realm-local candidates are unavailable until their disclosure contract is adopted. Association identity binds the original candidate, release and revision, subject, target, Global context and qualifiers, including spoiler qualifiers. The actor home retains the association identifiers and a digest of that immutable binding, not a copied Semantic statement. Reads do not follow redirects. A replacement or redirected candidate stays unavailable until a native rebind policy exists. Source confidence, source voter counts and inferred source ballots never seed these native totals.

The mounted APIs are:

- `PUT /v1/subjects/{id}/classification-associations/{associationId}/assessment` with `{ "assessment": "support" | "oppose", "falsePositive": boolean }`.
- `DELETE /v1/subjects/{id}/classification-associations/{associationId}/assessment` withdraws the whole ballot.
- `GET /v1/subjects/{id}/classification-associations/{associationId}/assessment` reads only the authenticated person's slot.
- `GET /v1/subjects/{id}/classification-associations/{associationId}/aggregate` reads the privacy-qualified native aggregate.

Their mounted action labels are `classification_ballot:set`, `classification_ballot:read_own` and `classification_ballot:read_aggregate`.
One current slot belongs to the account and exact association. A set response contains `associationId`, `revision` and `delivery`. The own-state response contains `hasBallot`, `assessment`, `falsePositive`, `revision` and `pending`; `pending` compares only that person's slot revision with their retained target contribution. A changed write returns `delivery: "enqueued"`; an unchanged write returns `delivery: "unchanged"`. Neither response claims that the public aggregate has changed.

Below five eligible current ballots, the aggregate is `{ "associationId": "…", "state": "suppressed", "pending": "unknown" }` and includes no numeric count, fraction, voter identifier or ordering clue. At five or more, `state: "published"` includes support and oppose counts, an independent false-positive count, `supportFraction = supportCount / (supportCount + opposeCount)`, `asOf`, `generation` and `pending: "unknown"`. The fraction is defined only when support plus oppose has a denominator. The public pending state is unknown because an exact association-home read does not scan actor homes. Published values describe the last delivered target-home generation; current Semantic subject, target, association, spoiler and moderation disclosure gates apply on every own-state and aggregate read. Loss of current association disclosure hides the aggregate immediately without erasing private ballot provenance.

The default worker consumes the actor-home outbox with `projectBatch`, preserves source route, epoch and position, and applies each actor slot revision once at the association home. It subtracts the exact retained contribution before adding the next eligible contribution. Account suspension, reinstatement and tombstone events use the existing Access lifecycle producer; cleanup advances through indexed pages of at most 50 ballots per actor. An empty page still emits `classification-ballot.cleanup` after writing `cleanup_pending=false`, because that write cannot be noEffect; the follow-up envelope is then no-effect. Exact replay of either command is receipt-only. Charge the lifecycle command, empty cleanup fence, follow-up no-effect fence and receipt replays separately. A redirect or replacement never transfers a contribution. These totals are separate from `rating.vote`, rating figures, reaction counts, semantic acceptance and imported source statistics. Web owns the following subject classification reader/editor; this slice adds no second presentation owner.

Support fraction is support divided by support plus oppose, false-positive flags count independently, public pending is unknown without an actor-home scan, own pending compares only the caller's slot revision with its retained contribution, changed writes say enqueued and unchanged writes say unchanged.

The source factory is `createClassificationBallotCommands({ pool, access, clock? })`, exported with the input and
mounted response schemas from `rating/register.ts`. Its `set`, `clear`, `readOwn` and `readAggregate` methods back
the existing Subject receiver. Client publication must derive methods and aliases from these mounted declarations.
The native source does not supply a replacement Client DTO or a second presentation.

The Subject receiver derives ballot methods and successful response types directly from the admitted
mounted Client declarations, retaining its existing runtime validation and unavailable fallbacks.

Retain each represented actor partition as an aggregate source witness and return retryable unavailability
while its native relay checkpoint trails its current head, including unrelated pending work, rather than publish
potentially ineligible ballots during lifecycle cleanup.

Every accepted contribution revision advances the aggregate generation, including changes that leave numeric totals
unchanged. Each target transaction also retains that source partition's greatest native epoch/position. Aggregate
reads collect the exact aggregate and its source prefix twice. For each represented source, its current native epoch
must match the delivered epoch and its relay checkpoint must equal its current log head. The initial and final
collections must agree, including aggregate generation and source membership. Missing, moved, unavailable or changed
witnesses fail the read without a partial result. Cleanup remains bounded and asynchronous; its unfinished events
keep the source frontier behind the head. No currentness check enumerates voters or joins foreign partitions.
Both the point reader and the existing own-page aggregate receiver apply this same witness.

Own-state reads repeat the current account, actor lifecycle generation, exact private slot and actor-home witness
after reading delivery state. Both point readers repeat Semantic's current exact association and native Access
after payload selection. A visibility loss returns the same 404 as absence; a changed binding or witness returns a
retryable failure. An own slot whose retained binding already differs returns the ordinary 404, never a false empty slot. A visible mismatched binding cannot be edited or silently rebound. Withdrawing after lost
visibility still returns only 204 under the existing own-account rule.

The existing receiver can represent these responses without new UI:

```json
{ "associationId": "019a1b2c-3d4e-7f00-8a00-5ab1ec702102", "revision": "2", "delivery": "enqueued" }
{ "associationId": "019a1b2c-3d4e-7f00-8a00-5ab1ec702102", "hasBallot": true, "assessment": "oppose", "falsePositive": true, "revision": "2", "pending": true }
{ "associationId": "019a1b2c-3d4e-7f00-8a00-5ab1ec702102", "state": "suppressed", "pending": "unknown" }
{ "associationId": "019a1b2c-3d4e-7f00-8a00-5ab1ec702102", "state": "published", "supportCount": 3, "opposeCount": 2, "falsePositiveCount": 4, "supportFraction": 0.6, "asOf": "2026-11-03T23:00:00.000Z", "generation": "8", "pending": "unknown" }
```

A withheld association returns the ordinary `not_found` problem, with no retained state or aggregate. A dependency,
source backlog or changing witness returns the existing retryable unavailable problem and no count or new frontier.
Retry the original read. An uncertain command retains its original method, body, key, credentials and receipt
component; retry that exact command before separately refreshing current own state. An exact receipt replay returns
the original response only after current admission, even if a later command has changed the slot.

## Cost: set or change

- Touches: The existing own-account command runner prepares current Semantic association, Subject/target identity,
  released classification and native Access before actor checkout and receipt lookup. Its actor-home command reads
  current account admission, eligibility generation and one locked exact slot, then writes that slot, receipt and
  outbox. The registered relay reads source envelopes, locks one retained target contribution and aggregate, and
  writes the replacement contribution, source witness, generation and aggregate event in one target command.
- Bound: One exact slot and contribution per command; one source-prefix point upsert per accepted revision. Semantic
  performs two Subject and two target snapshots per preparation, including native authority, identity, release,
  selected slot and disclosure work. Shared command retries, account admission, receipt, log and transaction controls
  remain part of the bound; there is no synchronous voter enumeration or foreign write in the actor command.
- Growth check: Hold exact actors, homes and payloads fixed while independently growing unrelated ballots, selected
  revision/event history, Semantic identity/authority changes and relevant relay backlog at 256/1024/4096. Include
  every source/target pool, actual default runner phase, Access preparation/evaluation, control statement, physically
  examined row and raw/materialized/retained/serialized byte. Require exact primary-key prefixes, excluding invisible
  MVCC under the existing decision; returned rows and output limits alone do not establish examined-work ceilings.

## Cost: withdraw

- Touches: The same native preparation and own-account runner, current account and actor state, exact retained slot,
  receipt and changed outbox event. Target delivery subtracts the exact retained contribution and advances both slot
  witness and aggregate generation. Missing association visibility uses only the existing minimal own-account rule.
- Bound: One locked slot and at most one update/event, plus an activation cleanup event when needed. Each lifecycle
  page seeks the `(route, actor, eligibility generation, subject, association)` obligation prefix in index order,
  selects at most 51 obligations and updates at most 50 exact keys, emitting one ordered slot revision
  per update and a continuation event when another page remains. A visible binding mismatch fails before mutation.
- Growth check: Retain change-clear-change and exact uncertain-clear replay with a newer slot. Grow selected actor
  history and eligible cleanup obligations independently of unrelated actors at 256/1024/4096; capture all shared
  runner controls, preparations, physical prefixes and bytes, including every cleanup and target-delivery phase.

## Cost: lifecycle cleanup

- Touches: The Access lifecycle command locks one actor primary key, writes eligibility/generation/`cleanup_pending`,
  then the shared event fence (partition, one cleanup outbox row, receipt). Each cleanup command re-locks that actor,
  seeks the `(route, actor, generation)` obligation prefix (`LIMIT 51`), and either updates at most 50 exact ballots
  plus a continuation event or, on an empty page, writes `cleanup_pending=false` and one terminal cleanup event. The
  follow-up envelope is a no-effect command: actor lock, no-effect fence (partition share and receipt), no domain row
  and no outbox append. Exact replay of lifecycle, empty cleanup or the follow-up is receipt lookup then commit.
- Bound: One actor key per command, charged as the original actor under the current request deadline
  (`deadlineFor` inherits an enclosing request, otherwise a fresh 2s envelope per source envelope). Empty, follow-up
  and replay do not rescan unrelated ballots or write `cleanup_pending` again. The empty write uses the event fence;
  the follow-up uses the no-effect fence; replay writes neither. Unrelated actors and ballot history do not expand
  the selected actor's empty/replay path.
- Growth check: `test/rating/classification-ballot.test.ts` pins empty emission, follow-up no-effect and repeated
  empty/replay on one actor with no ballots. Native 256/1024/4096 remain with the withdraw/cleanup growth obligation.

## Cost: read own state

- Touches: Two complete current Semantic association observations bracket the payload. Two released actor-home
  snapshots bind the native home, account, lifecycle generation and exact caller slot; one separately bound
  association-home snapshot reads only that caller's retained contribution. Every checkout is released before the next.
- Bound: Eleven snapshots on the retained-slot path, including eight inside the two Semantic observations; six native
  Access preparations and twelve evaluations within those observations, with their nested work charged separately.
  Three exact private payload points and two actor-state/account points per actor pass; no voter inventory. Operational
  failure returns no state. Own pending is a conservative comparison with one retained delivery revision.
- Growth check: Keep selected actor/association, homes and byte caps fixed while independently growing unrelated
  slots, selected contribution history and source/identity/authority changes at 256/1024/4096. Capture all nested pools,
  controls, physical rows and raw/materialized/retained/serialized bytes; require full supplied-key prefixes.

## Cost: read aggregate

- Touches: Two complete Semantic association/Access observations and two bound target snapshots. Each target pass
  reads the exact binding's aggregate and ordered source prefix. Each source pass separately binds its native home
  and reads its exact consumer checkpoint; no cross-partition SQL join or actor lookup participates.
- Bound: For P represented source partitions, ten plus 2P released snapshots, two aggregate points, two prefix reads
  of at most P source rows and 2P checkpoint points. P is at most the native partition address space of 4096,
  independent of voters and retained contribution history. Source tuples contain only partition, epoch and position;
  internal witnesses retain these and native home/checkpoint metadata, never voter identities. Public serialization
  has fixed scalar fields and no source vector. Semantic release/authority raw and materialized bytes are additionally
  charged; no fitted whole-operation byte ceiling is inferred from these structural limits.
- Growth check: Keep represented homes, selected keys, ballot cardinality and admitted byte caps fixed while growing
  unrelated rows, selected retained history, authority/identity changes and relevant repair backlog independently at
  256/1024/4096. Attribute both target collections, every source pool, native runner/control and Access phase and all
  physical/raw/materialized/retained/serialized work before setting numerical ceilings. Require the exact
  route+subject+association+binding prefix and checkpoint primary key; no output-count proxy proves physical bounds.

## Cost: read own classification assessments

- Touches: The existing account-bound raw selection, optional selected key, exact-slot verification, current Semantic
  association/summary composition and caller contribution batch. Each admitted aggregate also uses the shared
  two-pass target/source observation described in Cost: read aggregate; final verification occurs before return.
- Bound: At most 20 raw entries and one selected slot; no voter enumeration or request-time count. For A admitted
  aggregates, A <= 21, charge each aggregate's two target prefixes and two passes over its represented source homes,
  in addition to the page's existing account, summary and Semantic observations. Any nested failure returns no page
  or refreshed cursor, preserving the exact input frontier.
- Growth check: Keep selected keys, represented homes, raw cardinality and byte caps fixed while independently
  growing unrelated slots, selected history, authority changes and repair backlogs at 256/1024/4096. Include the
  shared aggregate witness in all-pool physical-prefix, controls, preparations/evaluations and byte measurements.
