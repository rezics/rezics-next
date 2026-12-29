# Commerce

**Commerce is closed by default and excluded from the first public release.**
[Product scope](../../../../docs/capabilities/economy/commerce.md#system-boundary-and-release-status) gates discovery, purchases,
seller operations and provider ingress. Gate admission still requires current account, operation and
resource authority. A valid webhook signature cannot open ingress. Ordinary catalogue and
[Library](../../../../docs/capabilities/library/README.md) journeys are independent.

## Follow a transaction

- [Discover an offer](docs/discovery.md), [check the Post or Edition scope](docs/delivery.md)
  and [capture the accepted revision](docs/orders.md).
- [Read a buyer’s orders or payment methods](docs/buyer.md), [repair a known order](docs/orders.md#explicit-buyer-repair-of-a-known-order)
  and [apply payment or refund evidence](docs/refresh.md). The [provider profile](payment-profile-provider.md)
  requires private test wiring.
- [Inspect owned offers and sales](docs/creator.md), [revise a price](offer-revision-contract.md),
  [interpret amounts](docs/money.md) or [reconcile a statement](docs/statements.md).

## Private and development paths

[Free book giveaways](docs/giveaways.md) distribute a separately approved test file to selected readers.
The author or publisher chooses from their approved stock. Each winner claims privately.

The [Work buyout](work-buyout.md), [chapter credit](work-upgrade-quote.md) and
[Work subscription](work-subscription.md) contracts have separate admission and evidence.
[Development subscriptions](../../../../docs/capabilities/economy/commerce.md#wallet-subscriptions-in-development)
use test Wallet units. [Future financial modules](../../../../docs/capabilities/economy/commerce-modules.md) are outside
the current release.

## Operate and verify

[Exposure and acceptance](../../../../docs/areas/commerce.md) govern [private journey verification](docs/acceptance.md).
[Order retention](docs/retention.md) and [financial erasure](erasure-participant.md) describe unresolved custody
and the limited native fixture. See [operation costs](docs/cost.md) for physical provider limits,
ingress, settlement, entitlement pages, creator sales and recovery.

## What is bought

Use these identities for one-time provider-backed Post and fixed Edition sales. [Work buyout](work-buyout.md),
[Work subscriptions](work-subscription.md) and [the development asset shop](../../../../docs/capabilities/economy/asset-shop.md)
have separate, restricted contracts. The shop captures each approved license and file set on a private
test order. Delivery checks the current buyer grant and the native Economy ledger.

- A **subject** is the public catalogue identity, not protected content or authority to sell it.
- An **offer** is a creator-owned acquisition proposal with a revision, price and terms.
- An **order** records one buyer's accepted, immutable offer terms and acquisition intent.
- **Payment evidence** records provider observations and financial movements; it is neither an entitlement nor cash
  available to pay a creator.
- A **benefit** identifies exactly the promised target and action. Post scope keys one routed Post and covers its
  eligible revisions; fixed-edition scope keys one exact immutable delivered revision. A purchase-derived
  **entitlement** records that buyer's current eligibility for that benefit through existing Access.
- Library states, copies, labels, progress, Collections and follows are independent personal facts.
- A licence grants no transferable item, resale right or ownership generation.

Each Post or fixed Edition sale is one-time and account-bound, with **one benefit, quantity one**
at a positive price. A Post selects its exact `content.post` / `post:read` target and eligible
historical, current and future revisions. A fixed Edition deliberately selects the exact
`content.edition` / `edition:read` / revision / SHA256 target. Infer no benefit from a Subject or payment.
This closed union excludes bundles, gifts, subscriptions, consumables, Wallet units, tokens, points,
market and exchange transactions.

The creator home owns immutable captured Content target terms alongside its offers; Content owns the actual Post or
edition definition and publication. An edition capture identifies its exact owner resource/version; a Post capture
identifies only the routed Post/action and never a displayed revision. Each capture records the subject, delivery
promise and accepted terms. Offer publication needs both
Commerce selling authority and the target owner's current authority to license that target; an offer grant or a
subject reference alone is insufficient. Accounts owns the Access mechanism and the target owner owns final use.

An order captures offer ID/revision, creator, subject, title, currency, unit amount, tax code and royalty basis.
The benefit extension captures either the exact edition/version or the Post/action key, with quantity, target/action
and delivery promise. Repricing or delisting changes future acquisition, never captured terms or a paid order's identity.
Current account eligibility, target availability, rights restrictions and takedown remain separate current facts.
Historic subject-only orders have **UNKNOWN benefit mapping** until an explicit authorized creator/target-owner
mapping is adopted and recorded. Show “purchase recorded; benefit unavailable” rather than grant all subject content.
Buying creates no Library copy, state, progress or public activity; Library Undo cannot reverse payment truth.
