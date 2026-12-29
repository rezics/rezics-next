# Endorse a genre or topic for a Book

[Community](../README.md) owns one decision per Realm, Book, property and Concept.
A manager of Night Ferry Readers can endorse *Night watches* as a topic for *The Atlas of
Borrowed Days* even when the Book has no catalogue tags and the club has no catalogue.
A second club using the same Context has its own decision. Withdrawing the topic leaves the
club’s genre decision for the same Concept alone.

This is an explicit [group decision](../../../../../docs/capabilities/catalogue/relationship-model.md#who-speaks-for-a-group).
It neither publishes the Book on a [shelf](publications.md) nor changes a catalogue statement,
a [reader’s ballot](../../rating/docs/votes.md) or the voters counted by a rating.
A change in membership, manager or catalogue leaves the decision in place.

## Review the current pair

Use `GET /v1/realms/{realmId}/bookLabels` with `property=schema:genre` or
`property=schema:keywords` (topic). The [contract](../contract/book-labels.ts) accepts direct
`schema:Book` and `skos:Concept` identities. An edition or Concept scheme cannot stand in.

| Supply | Anchor | Result |
| --- | --- | --- |
| `bookId` | Book | Endorsed Concepts |
| `conceptId` | Concept | Books with that endorsement |
| Both IDs, without a cursor | Book | One exact Concept with its current endorsement state, including an absent decision |

The [reader](../book-label-read.ts) returns the Realm name, identity, address, visibility and
revision. Lists carry a private `next` cursor. Pass it unchanged with the same selection even
after an empty page. A changed reader, direction, property, Realm or expired cursor requires
a fresh start. A concurrent change to the observed window can require retrying the original page.

The `realm_book_labels` gate requires an explicit Global grant on the account. Membership and
`gate:any` cannot open it. The client needs `realm:read_book_labels` for queries and `realm:manage`
for decisions. Both require an authenticated caller with current `realm:read`
and disclosure of both original Subjects. Protected Realm bans still apply.
A hidden, removed or redirected end cannot disclose the pair or transfer it to a survivor.
An unavailable anchor or exact pair returns 404. Lists skip inaccessible targets without
a replacement scan. Responses are private and cannot be cached.

## Make or withdraw the decision

A manager with `canManage` reviews both IDs and posts to the same path with a fresh
`Idempotency-Key`. Copy the exact `realm.head` into `expectedRealmHead` and
`items[0].decisionId` into `expectedDecisionId`. The body also carries `bookId`,
`conceptId`, `property` and `action` (`endorse` or `withdraw`). No initial head means
`null`. After withdrawal, the next endorsement must name the withdrawal decision. Ordinary
readers see no prior decision ID for an inactive pair. Withdrawal expresses no opposition.

The [command](../book-label-command.ts) checks current gate admission, `realm:manage`,
independent Realm read eligibility and both readable, visible original Subjects on each
attempt, including receipt replay. Orphaned Realms remain readable with governance disabled.
A publishing role by itself cannot decide. The Realm lock serializes governance and the
[conditional write](../book-label-decide.sql) requires a real transition from the reviewed
head. A changed Realm revision, stale decision or repeated state returns 409. Review again
before starting a different command. Retry an uncertain result with the identical body and
key. The receipt identifies the committed decision. Read the pair again for current state.

## Attribution and erasure

The Realm speaks. Each immutable decision points to the private command transaction for
the operator, client and any delegated request. Neither the decision nor the current head
copies an operator account. The response names the decision and the event names the Realm
and decision. Erasing a manager adds no Community party record to process and leaves the
Realm’s decision in place. [Shared storage](../../access/retention-contract.md#rate-completion-and-shared-stores)
still retains the principal on receipts and execution provenance in the write basis.
That account cleanup gap also applies here.

## Cost

- The [Community baseline](../../../db/community/migrations/20261225185302_community_baseline.sql)
  stores each current pair by full key in the Realm partition. Each direction has its own
  partial index over active heads. A list seeks 12 candidates plus a probe in UUID order
  and advances past the last examined candidate. Native revalidation repeats the same
  bounded seek. The sealed cursor binds selection, viewer and placement epoch.
- A single Semantic observation covers the anchor and at most 12 targets. Its source
  checks, disclosure, labels and associated media retain the [producer costs](publications.md#cost).
  Final identity points exclude redirects. No call traverses all Realms or members.
- Each successful change appends one decision, moves one current head and emits one
  event. Access and the [native command](../../../docs/command-costs.md) own their
  additional work. Withdrawal history stays outside both list indexes.
- The [native cases](../../../test/community/realm-book-labels.test.ts) cover receipt
  replay, revocation, two directions, sparse continuation, separate properties and
  shared Contexts. They do not measure total bytes or physical database growth.
