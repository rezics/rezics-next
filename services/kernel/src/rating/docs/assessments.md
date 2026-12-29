# Classification assessments

[Kernel Rating](../README.md)

Use a [native ballot](../classification-ballot.ts) to say whether a tag fits.
[My classification assessments](my-assessments.md) lets the voter return or withdraw it.
[Provider observations](source-classifications.md) supply separate evidence.

## What a ballot establishes

A reader supports the statement “this novel is hard science fiction.” Three votes in favor
and two against give 60% support **among the five eligible ballots on that statement**.
Adding a false-positive flag leaves that fraction unchanged. The result says nothing about
the reader's enjoyment of the novel or the views of silent members of a book club.

[Semantic](../../semantic/classification-association.ts) resolves the exact currently selected,
disclosed Global statement. Its released property must belong to the `classification` group
and target a `skos:Concept`. The binding includes the Subject, candidate (`associationId`),
slot, property, Concept, Global Context, release, revision, qualifiers including spoilers and
statement digest. The actor's partition stores the identifiers and a digest of this binding.
Reads never follow redirects. A replacement candidate with the same label must qualify on its
own and inherits no ballots. A changed binding cannot silently reuse the old slot.

The ballot writes no [editorial verdict or selection](../../../../../docs/capabilities/catalogue/relationships.md#compare-and-decide-an-exact-slot).
It also leaves ratings, reaction counts and rankings alone. Source confidence and imported
counts never seed a native tally. **Club ballots are a proposal.** The current aggregate has
no Realm electorate and the reader admits no Realm-local statement. To claim that a club
endorsed an association, establish [who speaks for the group](../../../../../docs/capabilities/catalogue/relationship-model.md#who-speaks-for-a-group).

## Write and read a ballot

The [mounted routes](../routes.ts) use the prefix
`/v1/subjects/{id}/classification-associations/{associationId}`.
One current slot belongs to the authenticated account and exact association.

| Request | Action | Result |
| --- | --- | --- |
| `PUT /assessment` | `classification_ballot:set` | Set `assessment` to `support` or `oppose` and supply the independent `falsePositive` boolean. The response gives `associationId`, `revision` and `delivery` (`enqueued` for a change, `unchanged` otherwise). |
| `DELETE /assessment` | `classification_ballot:set` | Withdraw the entire ballot. Success returns 204. |
| `GET /assessment` | `classification_ballot:read_own` | Return the caller's slot. Own `pending` compares only its revision with the retained contribution at the association home. |
| `GET /aggregate` | `classification_ballot:read_aggregate` | Return the last delivered generation subject to current disclosure and the threshold below. |

Both writes require an `Idempotency-Key`. The optional query `expectedRevision` must match the
locked slot revision. An acknowledgement cannot establish the public result.
Use the [mounted schemas](../schemas.ts) for response types. The generated Client and
[Subject controls](../../../../../docs/capabilities/catalogue/scores.md#classification-assessment-on-pages)
consume the methods backed by `createClassificationBallotCommands` in [Rating](../register.ts).

Below five eligible ballots, suppress all numbers, progress and ordering clues. At five or more,
publish support and oppose counts, `supportFraction = supportCount / (supportCount + opposeCount)`,
the independent flag count, `asOf` and `generation`. Public `pending` stays `"unknown"` because
an aggregate read does not check every actor's current slot. Each read rechecks Subject,
target, association, spoiler and moderation disclosure. Loss of visibility hides the aggregate
without erasing the private ballot.

These examples show a write acknowledgement, an own read and the two aggregate states.

```jsonl
{ "associationId": "019a1b2c-3d4e-7f00-8a00-5ab1ec702102", "revision": "2", "delivery": "enqueued" }
{ "associationId": "019a1b2c-3d4e-7f00-8a00-5ab1ec702102", "hasBallot": true, "assessment": "oppose", "falsePositive": true, "revision": "2", "pending": true }
{ "associationId": "019a1b2c-3d4e-7f00-8a00-5ab1ec702102", "state": "suppressed", "pending": "unknown" }
{ "associationId": "019a1b2c-3d4e-7f00-8a00-5ab1ec702102", "state": "published", "supportCount": 3, "opposeCount": 2, "falsePositiveCount": 4, "supportFraction": 0.6, "asOf": "2026-11-03T23:00:00.000Z", "generation": "8", "pending": "unknown" }
```

## Delivery and disclosure

The default worker consumes the actor-home outbox with `projectBatch`, preserves source route,
epoch and position, and applies each actor slot revision once at the association home. It
subtracts the retained contribution before adding the next eligible one. Account suspension,
reinstatement and tombstone events use the Access lifecycle producer. [Cleanup](#cost-lifecycle-cleanup)
advances through indexed pages of at most 50 ballots per actor.

Every accepted contribution revision advances the aggregate generation, including changes that leave numeric totals
unchanged. Each target transaction also retains that source partition's greatest native epoch/position. Aggregate
reads collect the exact aggregate and its source prefix twice. For each represented source, its current native epoch
must match the delivered epoch and its relay checkpoint must equal its current log head. The initial and final
collections must agree, including aggregate generation and source membership. Missing, moved, unavailable or changed
witnesses fail the read without a partial result. Unfinished cleanup events keep the source frontier
behind the head. Even unrelated work on a represented partition can delay the read. Both the point
reader and the own-page aggregate receiver apply this check without enumerating voters or joining
foreign partitions.

Own-state reads repeat the current account, actor lifecycle generation, exact private slot and actor-home witness
after reading delivery state. Both point readers repeat Semantic's current exact association and native Access
after payload selection. A withheld association or an own slot whose retained binding already differs
returns the same 404 as absence. A voter can still withdraw a hidden ballot under the own-account
rule and receive only 204. A dependency failure, source backlog or binding change during the read
returns retryable unavailability with no count or new frontier.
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
