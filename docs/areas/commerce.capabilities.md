# Commerce acceptance boundaries

[Commerce](commerce.md) is closed. The [release boundary](../capabilities/economy/commerce.md#system-boundary-and-release-status)
keeps purchase entry, provider ingress and financial operations inactive by default.
For personal records, Collections and follows use [Library acceptance](library.capabilities.md).

## Evidence and stages

Use an isolated fixture with explicit admission. Report the revision, actor,
observed native effect and first divergence. A missing driver or failed prerequisite
leaves the dependent journey open. Evaluate [served Checkout](web.capabilities.md#checkout-start-and-return)
and release status independently.

## Native binding register

The [Commerce wrapper](../../services/kernel/test/commerce/outcomes.test.ts)
sets `COMMERCE_DRIVER` to the [native adapter](../../services/kernel/test/commerce/support/outcome-driver.ts)
for the [outcome specification](../../specs/commerce-outcomes.test.ts).
It uses isolated migrated PostgreSQL, native Auth and Access, Kernel HTTP
responses, the Stripe adapter against a [controlled provider](../../services/kernel/test/commerce/support/fake-stripe.ts),
signed bytes, outbox and worker execution. A signature fixture needs no
live Stripe account. Select the relevant Kernel files from the repository root.

| Evidence | Kernel selection from the repository root |
| --- | --- |
| Commerce outcomes | `bun run --cwd services/kernel check test/commerce/outcomes.test.ts` |
| Closed gate, fixed edition and Economy access baseline | `bun run --cwd services/kernel check --tests-only test/commerce/exposure.test.ts test/commerce/paid-content-journey.test.ts test/economy/access-fence.test.ts` |
| Exact revision target | `bun run --cwd services/kernel check test/commerce/revise-offer-target-replay.test.ts` |
| Creator statement and operator receipt | `bun run --cwd services/kernel check test/commerce/payouts.test.ts test/commerce/payout-mark-paid.test.ts` |

## Offer to usable benefit

A readable Subject can identify an offer. It cannot grant the underlying
content. Compare the displayed target, price, revision and terms to the
order and the [actual benefit](../../services/kernel/src/commerce/README.md#what-is-bought).
A seller, buyer and publisher may be different people. Anonymous and
other-account reads must not reveal private orders or entitlements.

Under the [Subject entry contract](../capabilities/economy/commerce.md#subject-purchase-entry),
an external shop link takes the reader to that host. It cannot issue a
REZICS entitlement, start a REZICS charge or add a Library copy.
A native offer review, where explicitly admitted in a fixture, likewise
does not submit an order.

### Paid edition

Use [Subject offers](../../services/kernel/test/commerce/subject-offers.test.ts)
for anonymous discovery and bounded confirmation. For the
[paid Content journey](../../services/kernel/test/commerce/paid-content-journey.test.ts),
follow a Realm-hosted edition as a signed-in buyer with current publisher consent.

1. Verify a readable Source does not grant protected bytes. Reauthenticate for
   Checkout. Match the displayed benefit, immutable order, active entitlement and
   captured bytes. Deny unrelated and anonymous reads.
2. Publish a new Source revision. The buyer should still receive the captured
   bytes while authorized. Check refund and Source loss independently. Both must
   deny protected use. Confirm no Library entry, copy or session was created.

## Offer lifecycle and target receipts

The [seller revision contract](../../services/kernel/src/commerce/docs/orders.md#revision-bound-seller-changes)
binds `offerId`, original intent, `expectedOfferRevision` and retry key.
Reauthorize the exact seller and target before receipt lookup. Two offers
in the same partition with the same revised price must remain distinct.
A changed offer or body cannot borrow the first receipt.

The [target regression](../../services/kernel/test/commerce/revise-offer-target-replay.test.ts)
covers that collision. The [revision HTTP fixture](../../services/kernel/test/commerce/offer-revision-http.test.ts)
uses native editions. Check that delisting removes public discovery, refuses new
Checkout and leaves existing order and entitlement history intact. Require
renewed consent when terms change.

## Receipt-aware native provider refresh

The [provider protocol](../../services/kernel/src/commerce/docs/refresh.md#signed-ingress-refresh-and-recovery)
uses native order revisions. Arrival times are metadata. Complete observation A,
admit B and replay A. The replay must leave B’s work intact.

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
including late payment after automated reconciliation stops.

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
separately from delivery deduplication.

## Incremental creator statements

The [recorded money contract](../capabilities/economy/commerce.md#recorded-money-presentation)
and [creator accounting](../capabilities/economy/commerce.md#private-creator-accounting-delivery)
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
does not execute a Stripe transfer.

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
policy the order phase remains pending. [Library lifecycle](../capabilities/library/lifecycle.md)
independently governs Entries, deleted episodes, labels, copies, sessions,
Collections, follows and shared payloads.

## Mixed Commerce and Library checks

The [journey catalogue](../../services/kernel/test/commerce/support/commerce-library-journeys.ts)
and [seeded Web walk](../../apps/web/tests/native/commerce-library-journeys.walk.ts)
combine offer management, purchase, use, payment repair, creator accounting and
financial lifecycle with personal records, Collections and follows. Evaluate
the latter against [Library](library.md), [Accounts](accounts.md) and [Web](web.md).
The [helper tests](../../services/kernel/test/commerce/commerce-library-journeys.test.ts)
check catalogue integrity, URL extraction and privacy. They cannot establish
that a buyer or reader completed the journey. Keep raw evidence private.
