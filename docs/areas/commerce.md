# Commerce

**Closed and inactive by default.** [Public scope](../scope.md) excludes Commerce
from the first release. The [system boundary](../commerce.md#system-boundary-and-release-status)
covers every offer, order, entitlement, payment, statement, payout, page and
provider entry point. This brief keeps the evidence needed to interpret work
already in the repository. It grants no access and schedules no checks.

For personal records, labels, progress, copies, Collections or following, start
with [Library and Collections](library.md) and its [capability record](library.capabilities.md).
A reader can use those features without Commerce. Ordinary reading and catalogue
links to external shops remain independent of a REZICS purchase.

## Outcome

The retained purchase contract asks whether a buyer could identify the exact
benefit, accept the terms once, recover the order after interruption and use only
what current authority permits. A creator must be able to distinguish an offer,
a historical sale, attributed earnings and an attested payment. The
[capability record](commerce.capabilities.md) separates those questions from
historical test results.

## Done when

These are the original decision points for interpreting a purchase claim.
They have no standing as first-public release gates.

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
6. **Evidence.** Distinguish a specified case, implementation, exposure,
   native result, reviewed served page and promotion. Only evidence bound
   to that revision can support a claim about delivery on `main`.

## Scope

The [retained sale](../../services/kernel/src/commerce/README.md#what-is-bought)
uses a direct license, one US Stripe account and hosted Checkout with Managed
Payments. There is no processor catalogue. Creator payments remain outside
Stripe. Bundles, gifts, consumables, transferable items, markets and a new
ledger are outside that contract. See [module boundaries](../commerce-modules.md)
for proposals.

| Selection | Captured benefit |
| --- | --- |
| Authored Post | One routed `content.post` and `post:read` for eligible historical, current and future revisions. The grant alone identifies no particular edition to open. |
| Fixed edition | Deliberately selected `content.edition`, `edition:read`, exact revision ID and SHA256. Check the matching edition and current access again before reading. |
| Historical Subject only | Benefit unknown until an authorized mapping exists. Never guess from the title or current offer. |

The [private consumer contract](../commerce.md#private-consumer-commerce)
distinguishes a Work purchase, support and subscription consent. The
[development asset shop](../asset-shop.md) separately uses test Wallet units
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
- [Library](../library/README.md) owns personal facts and Collection behavior.
  [Semantic](semantic.md) owns catalogue identity. [Search](search.md) owns
  discovery. None supplies an entitlement.
- [Web](web.md) owns the shared interface and served-page review.
  [Performance](performance.md) owns workload and growth measurement.
  Product owners retain the meaning of their own results.

## Dependencies and acceptance

The [evidence guide](commerce.capabilities.md#evidence-and-stages) explains
which claims the retained sources can support. [Historical suite names](commerce/scenarios.md)
are useful when tracing an earlier report. For current Library evidence use
[Library’s verification boundary](library.md#dependencies-and-acceptance).
The mixed walk cannot certify either area as a whole.

### Private consumer capability verification

For interpreting an explicitly authorized backend check, look for the actual
Kernel API or owning worker, isolated migrated PostgreSQL, native Auth and
Access, and the deterministic Stripe boundary. No live account, real charge,
browser or screenshot is needed to prove that backend observation. Served
pages require separate evidence. These are distinctions in the existing
[private contract](../commerce.md#private-consumer-commerce).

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
saved-method Checkout. The [retained baseline](commerce.capabilities.md#native-binding-register)
likewise cannot certify a Work purchase, support term or saved payment account.
