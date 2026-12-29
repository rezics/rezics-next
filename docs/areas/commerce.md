# Commerce

**Closed and inactive by default.** [Public scope](../products/scope.md) excludes Commerce.
The [release boundary](../capabilities/economy/commerce.md#system-boundary-and-release-status) covers
purchase entry, protected use, financial operations and provider ingress.
These criteria apply only to the private contract.

For personal records, labels, progress, copies, Collections or following, start
with [Library and Collections](library.md) and its [capability record](library.capabilities.md).
A reader can use those features without Commerce. Ordinary reading and catalogue
links to external shops remain independent of a REZICS purchase.

For development-only book distribution, follow the [giveaway contract](../../services/kernel/src/commerce/docs/giveaways.md).
Exercise the host allocation, reader withdrawal, draw, claim and private file transfer under
the test configuration. A winning ticket creates no order or Library status.

## Outcome

A buyer can identify the exact benefit, accept terms once and recover an order
after interruption. Protected use requires current authority. A creator can
distinguish an offer, a sale, attributed earnings and an attested payment.

## Done when

1. **Selection and use.** Connect a readable Subject to the exact offer,
   benefit and revision. Follow hosted Checkout to the buyer’s private order
   and test a protected read. Content owns source and sale authority and
   protected bytes. Accounts and Access check the current benefit.
2. **Purchase integrity.** Bind one buyer, one benefit and quantity one to
   immutable terms. Exercise signed evidence, exact retry, reconciliation,
   fulfilment, refund, dispute, terminal fencing and financial custody.
   Repricing and delisting cannot rewrite a sale. A redirect or old receipt
   alone cannot grant or restore access.
3. **Creator accounting.** Distinguish payment history, entitlement, provider
   payout, attributed earnings, reserves, payability and external payment
   attestation. Keep recorded currency, exponent, units, sign and tax evidence.
   Leave unknown amounts or meanings explicit.
4. **Library independence.** A purchase does not create a Library state,
   session or copy. A Library fact, source mapping or payment by itself
   confers no right to publish or read protected bytes.
5. **Authority and recovery.** Compare owner, other account, anonymous,
   revoked, suspended, terminal and repair paths. Check current authority
   before receipt access. Keep original inputs, key and credential together
   on exact retry. Include native cost, currentness, deletion and custody.

## Scope

The [sale contract](../../services/kernel/src/commerce/README.md#what-is-bought)
uses a direct license, one US Stripe account and hosted Checkout with Managed
Payments. There is no processor catalogue. Creator payments remain outside
Stripe. Bundles, gifts, consumables, transferable items, markets and a new
ledger are outside that contract. See [module boundaries](../capabilities/economy/commerce-modules.md)
for proposals.

| Selection | Captured benefit |
| --- | --- |
| Authored Post | One routed `content.post` and `post:read` for eligible historical, current and future revisions. The grant alone identifies no particular edition to open. |
| Fixed edition | Deliberately selected `content.edition`, `edition:read`, exact revision ID and SHA256. Check the matching edition and current access again before reading. |
| Historical Subject only | Benefit unknown until an authorized mapping exists. Never guess from the title or current offer. |

The [private consumer contract](../capabilities/economy/commerce.md#private-consumer-commerce)
distinguishes a Work purchase, support and subscription consent. The
[development asset shop](../capabilities/economy/asset-shop.md) separately uses test Wallet units
under explicit opt-in and account grants. Neither opens public charging,
automatic renewal or creator payouts.

## Ownership

The [architecture manifest](../architecture/modules.json) uses `commerce` as
the engineering owner for `kernel-commerce`, `kernel-library` and the Library
contract, core and application modules. The two product areas have separate
authorities and release gates.

- [Commerce](../../services/kernel/src/commerce/README.md) owns offer terms,
  buyer orders, provider evidence, entitlements, sales, statements and
  [financial erasure](../../services/kernel/src/commerce/erasure-participant.md).
- [Content](content.md) owns publication, current distribution and protected
  use. [Accounts](accounts.md) owns authentication, platform gates, grants
  and terminal controls. A valid signature alone cannot open provider ingress.
- [Library](../capabilities/library/README.md) owns personal facts and Collection behavior.
  [Semantic](semantic.md) owns catalogue identity. [Search](search.md) owns
  discovery. None supplies an entitlement.
- [Web](web.md) owns the shared interface and served-page review.
  [Performance](performance.md) owns workload and growth measurement.
  Product owners retain the meaning of their own results.

## Dependencies and acceptance

Use the [private checks](commerce.capabilities.md#native-binding-register) for buyer,
creator and provider evidence. [Library verification](library.md#dependencies-and-acceptance)
has a separate scope, including when the same driver visits both areas.

### Private consumer capability verification

A fixed edition check cannot establish a Work purchase, upgrade, support term,
subscription or saved payment account. Verify each [private promise](../capabilities/economy/commerce.md#private-consumer-commerce)
through the owning API or worker.

| Question | Evidence boundary |
| --- | --- |
| Can the same buyer reuse a method? | Bind account, provider namespace and mode. Check on-session consent, removal, two independent sellers and paying once without saving. Reject same-email substitution, stale replay and retired consent. |
| What does a Work purchase cover? | Check exact terms and signed settlement once. Verify independently authorized languages and a later published chapter, with denial for drafts, withdrawn translations, unrelated works and other accounts. |
| Can a chapter payment be reused? | Competing quotes cannot consume the same principal. Exclude refunds, disputes, mismatched currency or units and another buyer’s payments. A zero residual still needs native fulfilment evidence. |
| When does access end? | Prepaid support lasts the agreed 30 days, 90 days or one year. A separate subscription needs its own consent. Its expiry cannot remove an independent Work purchase. |
| What stays private? | Closed ingress and unauthorized calls cannot create orders, ledger entries, entitlements or outbox effects. Keep protected bodies and payment history private. |

The [buyer method fixture](../../services/kernel/test/commerce/buyer-payment-methods.test.ts)
covers admitted Settings, another buyer, interrupted setup and removal, and
provider-confirmed recovery in a fresh Kernel. Its scope ends before broader
saved-method Checkout.
