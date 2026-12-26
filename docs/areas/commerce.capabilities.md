# Commerce evidence and historical cases

**Commerce is closed.** The [release boundary](../commerce.md#system-boundary-and-release-status)
keeps purchase entry, provider ingress and financial operations inactive by
default. This record explains retained evidence. It authorizes no exposure,
new work, payment, provider access or promotion.

| If the question is about… | Start here |
| --- | --- |
| A seller’s terms, a buyer’s access or a disputed payment | [Commerce boundary](commerce.md), [native contract](../../services/kernel/src/commerce/README.md) and the case records below |
| Ordinary reading, personal state, a Collection or a Follow | [Current Library guide](../library/README.md), [Library area](library.md) and [Library acceptance](library.capabilities.md) |
| Why an older Commerce report mentions Library | [Mixed Library cases](commerce/library-overlap.md) and [shared fixture vocabulary](commerce/bindings.md#shared-personas-and-released-fixture-contract) |
| Whether a named test has a native implementation | [Binding register](#native-binding-register) and [historical titles](commerce/scenarios.md) |
| A result from the combined browser walk | [What its 26 rows mean](#first-public-journeys-on-dev) |

## Evidence and stages

Read an earlier claim in the context of its revision. The original inspection
used `6557c8ae6379cb0f5f9dbcbd849339530bc87bbb`. Shared fixtures,
credentials, profile writers and Entry deletion were revisited at
`21a2c4bbb75a3d17f3d25666a61cfd6c0eb0f679`. A subsequent inventory
used `9af617622e95add1ffa390e110f4e7168726ea13`. None of those comparisons
updates an unrelated performance, security or browser result.

For the original commands and limits, follow the review that actually made
the claim. Its source date matters when the present fixture differs.

- Commerce has separate [buyer and creator outcomes](../research/commerce-outcomes-quality.md),
  [cost and lifecycle](../research/commerce-cost-lifecycle-quality.md) and
  [page review](../research/commerce-page-review-quality.md) records.
- The mixed Library reports covered [personal outcomes](../research/library-outcomes-quality.md),
  [Collections](../research/collections-outcomes-quality.md),
  [profiles and labels](../research/profiles-labels-quality.md),
  [growth](../research/library-growth-quality.md) and
  [served pages](../research/library-page-review-quality.md).

| Earlier stage | What an observation can establish |
| --- | --- |
| Specification validated red | A recorded failing assertion in its actual setup. A declaration or absent driver alone leaves validation unknown. |
| Native driver registered | An entry point supplies the concrete implementation for a named suite. Inspect the callback and actual operations. |
| Implementation exposed | Code exists at the observed boundary. Exposure in an isolated fixture leaves public gates closed. |
| User case accepted at revision | Only the exact actions and outcomes that ran. A missing assertion, skipped case or failed prerequisite cannot be counted as a completed journey. |
| Promoted | Separate evidence for the delivered revision, native effects and any reviewed interface. Source presence, typing and a local run do not establish it. |

The old labels `APPLICABLE` and `NOTAPPLICABLE` described whether a
question made sense on a particular surface. `MISSING`, `NOTPRESENT`
and `NOTREGISTERED` described the inspected case, artifact or test
binding at that time. Use the linked source before treating such a label
as a current gap.

## Native binding register

The [Commerce wrapper](../../services/kernel/test/commerce/outcomes.test.ts)
sets `COMMERCE_DRIVER` to the [native adapter](../../services/kernel/test/commerce/support/outcome-driver.ts)
for the [outcome specification](../../specs/commerce-outcomes.test.ts).
It uses isolated migrated PostgreSQL, native Auth and Access, Kernel HTTP
responses, the Stripe adapter against a [controlled provider](../../services/kernel/test/commerce/support/fake-stripe.ts),
signed bytes, outbox and worker execution. A signature fixture needs no
live Stripe account. The [mixed binding register](commerce/bindings.md#native-test-entries)
lists the separate Library and Access wrappers.

The retained Kernel invocations below identify the boundaries of earlier
reports. They are references for comparing evidence. No command result is
asserted by listing it.

| Evidence | Kernel selection from the repository root |
| --- | --- |
| Commerce outcomes | `bun run --cwd services/kernel check test/commerce/outcomes.test.ts` |
| Closed gate, fixed edition and Economy access baseline | `bun run --cwd services/kernel check --tests-only test/commerce/exposure.test.ts test/commerce/paid-content-journey.test.ts test/economy/access-fence.test.ts` |
| Exact revision target | `bun run --cwd services/kernel check test/commerce/revise-offer-target-replay.test.ts` |
| Creator statement and operator receipt | `bun run --cwd services/kernel check test/commerce/payouts.test.ts test/commerce/payout-mark-paid.test.ts` |

Keep the [buyer payment-method fixture](../../services/kernel/test/commerce/buyer-payment-methods.test.ts)
separate from the retained edition baseline. The
[private verification record](commerce.md#private-consumer-capability-verification)
distinguishes the Work, upgrade, support, payment account and subscription
questions. Evidence for one promise cannot be transferred to another.

## Offer to usable benefit

A readable Subject can identify an offer. It cannot grant the underlying
content. Compare the displayed target, price, revision and terms to the
order and the [actual benefit](../../services/kernel/src/commerce/README.md#what-is-bought).
A seller, buyer and publisher may be different people. Anonymous and
other-account reads must not reveal private orders or entitlements.

Under the [Subject entry contract](../commerce.md#subject-purchase-entry),
an external shop link takes the reader to that host. It cannot issue a
REZICS entitlement, start a REZICS charge or add a Library copy.
A native offer review, where explicitly admitted in a fixture, likewise
does not submit an order.

### Historical paid edition observation

The [paid Content case](../../services/kernel/test/commerce/paid-content-journey.test.ts)
at `0a51014ef65bc25f41d8dd80c0ea17f1f0ce2756` recorded one composed
case with 39 assertions. The record used this focused selection.

```sh
bun run --cwd services/kernel check test/commerce/paid-content-journey.test.ts -- --test-name-pattern "publicly discovered paid Content editions"
```

The signed-in buyer discovered a published Realm-hosted edition through
the Subject offer projection. The case used real Auth actors, Content
publication and Access, the installed buyer-fact reader, current publisher
consent and a controlled provider. It followed the exact displayed benefit
and revision through these observations.

- Before payment, a readable Source did not grant protected edition bytes.
- Checkout reauthenticated the buyer and produced the paid order and active
  entitlement. The buyer could read the exact captured bytes. An unrelated
  user was denied and the anonymous request returned `401`.
- A newer Source publication preserved the captured bytes. Independent
  refund and Source loss each denied protected use. Revision and Source
  deletion returned `200` and `204` in that fixture. The purchase created
  no Library state, session or copy.

The record also reports Kernel typing, three runtime-contract cases, a
two-assertion publisher-binding check and an eight-assertion Realm adapter
check. These covered restoration of publisher actions, native permission
identity, deadlines and the buyer’s current Realm denial. The separate
[Subject offer checks](../../services/kernel/test/commerce/subject-offers.test.ts)
cover anonymous discovery and bounded confirmation. The composed observation
did not establish served navigation, interface review, webhook orchestration,
subsequent revisions or public availability.

## Offer lifecycle and target receipts

The [seller revision contract](../../services/kernel/src/commerce/README.md#revision-bound-seller-changes)
binds `offerId`, original intent, `expectedOfferRevision` and retry key.
Reauthorize the exact seller and target before receipt lookup. Two offers
in the same partition with the same revised price must remain distinct.
A changed offer or body cannot borrow the first receipt.

The [target regression](../../services/kernel/test/commerce/revise-offer-target-replay.test.ts)
covers that collision. The [revision HTTP fixture](../../services/kernel/test/commerce/offer-revision-http.test.ts)
uses native editions. The earlier subject-only setup description no longer
identifies this fixture. The historical `offer-lifecycle-receipts` case also
asks whether delisting removes public discovery, rejects a new Checkout
with `409` and leaves existing order and entitlement history intact. Preserve
renewed consent for changed terms and never infer a sale from a listing.

## Receipt-aware native provider refresh

The [provider protocol](../../services/kernel/src/commerce/README.md#signed-ingress-refresh-and-recovery)
uses native order revisions. Arrival times are metadata. In the old
`checkout-observation-order` example, completing observation A, admitting B
and then replaying A must leave B’s work intact.

1. Under the exact order lock, check stable apply-completion metadata
   before claiming. A completed retry exits without a new revision,
   provider read or old response.
2. For an unfinished attempt, persist the revision claim, order event and
   receipt. Release the native transaction before fetching fresh provider
   truth. Include no-op business outcomes in admission.
3. Apply against the captured revision, Session and stable trigger identity
   under the order lock. A superseded attempt has no apply receipt. SQL retry
   preserves the initial revision and provider bytes.
4. Distinct triggers retain separate identities. Serialize by provider
   account, mode and Session. Separate Sessions can progress concurrently.
   A queue alone cannot exclude a timed-out or abandoned physical attempt.
   Account for sends, bytes, retries and remaining deadline on those paths.

The [admission checks](../../services/kernel/test/commerce/checkout-refresh-admission.test.ts),
[session recovery cases](../../services/kernel/test/commerce/session-refresh-user-cases.test.ts)
and [default worker](../../services/kernel/test/commerce/default-refresh.test.ts)
address overlapping reads, completed retries, interrupted execution, newer
no-ops and stale evidence. [Known-order reconciliation](../../services/kernel/test/commerce/order-reconcile.test.ts)
separately covers a buyer requesting repair after an uncertain response,
including late payment after automated reconciliation stops. Neither
source presence nor an old success establishes every operator recovery
or terminal-account case.

## Signed webhook replay and provider truth

The [webhook cases](../../services/kernel/test/commerce/webhook.test.ts)
separate a verified message from a paid order. An explicitly enabled test
ingress authenticates the exact bytes before JSON routing. Wrong secrets,
tampering, missing signatures and stale delivery cannot create payment
effects. A signed claim schedules a fresh provider read. A valid signature
alone cannot override an unpaid Session or open a closed route.

Compare replay before and after processing. Distinguish unpaid asynchronous
completion, later success or failure, expiry, partial and full refund,
refund before completion, an inquiry, dispute loss and legitimate
restoration. An earlier message cannot resurrect an erased account.
Inspect [terminal handling](../../services/kernel/test/commerce/default-refresh-terminal.test.ts)
separately from delivery deduplication. The
[Commerce outcome titles](commerce/scenarios.md#commerce-23-scenarios)
include signature, payment, refund, dispute, order and listing cases.
Terminal handling needs separate evidence.

## Incremental creator statements

The [recorded money contract](../commerce.md#recorded-money-presentation)
and [creator accounting](../commerce.md#private-creator-accounting-delivery)
distinguish buyer payment, historical movement, current entitlement,
attributed earnings, reserve, payability and external payment evidence.
Preserve recorded units and sign. Unknown evidence stays unknown.

The [payout suite](../../services/kernel/test/commerce/payouts.test.ts)
follows fulfilment through the royalty worker to a private statement.
It distinguishes later-month refunds from a rewrite of a paid month,
keeps currencies separate, rounds mixed rates once at statement scope
and reports dispute fees separately. The
[operator cases](../../services/kernel/test/commerce/payout-mark-paid.test.ts)
cover current authorization before receipt replay, indistinguishable
refusals, a closed month and one attestation. A recorded reference
does not execute a Stripe transfer. These cases sit outside the
23-title Commerce suite.

## Terminal Library and financial closure

The [financial participant](../../services/kernel/src/commerce/erasure-participant.md)
runs from the native account tombstone even without a configured Stripe
provider. Dispatch alone is insufficient. The immediate access fence,
bounded child pages, restricted evidence, durable checkpoint and separate
coordinator outcome have different meanings. A page examines at most 100
raw account-leading keys. Empty local children cannot attest absence in
shared history or another owner’s custody.

The [explicit native retention fixture](../../services/kernel/src/commerce/erasure-participant.md#explicit-native-test-order-retention-composition)
supplies an exact order policy before the terminal barrier. It distinguishes
quantity-one orders and immutable terms, signed settlement, restricted
retention before expiry, absence after committed purge and separate Access
resolution. The fixture has no production default. Without an applicable
policy the order phase remains pending. [Library lifecycle](../library/lifecycle.md)
independently governs Entries, deleted episodes, labels, copies, sessions,
Collections, follows and shared payloads.

## First-public journeys on dev

The historical name belongs to a [26-row catalogue](../../services/kernel/test/commerce/support/commerce-library-journeys.ts)
and its [seeded Web walk](../../apps/web/tests/native/commerce-library-journeys.walk.ts).
Six rows concern Commerce. They are `offer-management`, `purchase`,
`owned-use`, `payment-repair`, `creator-money` and `financial-lifecycle`.
The remaining twenty cover personal records, Collections and follows.
Those outcomes belong to [Library](library.md), [Accounts](accounts.md)
and [Web](web.md) under their own scope.

The walk retains native steps and served-page observations, including
actor, revision, UTC, elapsed time and first differing result. Distinguish
setup or interruption from a reached case. A missing seed cannot prove
a product failure. The [helper tests](../../services/kernel/test/commerce/commerce-library-journeys.test.ts)
cover catalogue integrity, URL extraction and private-field handling.
They cannot establish that any particular person completed the journey.
Keep raw account, provider and browser evidence private.

## Adoption limits and inventory use

The older inventory asked 28 questions across six possible list contexts,
plus Subject and financial boundaries. [Shared fixtures](commerce/bindings.md)
explain which populations and identities the questions used. The
[Library comparison](commerce/library-overlap.md) routes mixed questions
to current owners. A historical question is neither an implementation
request nor a public release condition.

## Exact frozen scenario index

The [title register](commerce/scenarios.md) preserves the eleven historical
suite lists, including earlier profile counts and source differences.
For exact assertions use the original suite at the measured revision.
For delivery status consult the owning area and the actual result.
