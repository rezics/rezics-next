# Commerce

Status: [Closed; inactive by default](../scope.md). The [Commerce boundary](../commerce.md#system-boundary-and-release-status)
governs its APIs and journeys. The outcomes below are retained for explicitly requested future work; they are not
first-public release gates. The separately scoped [Library Goal](library.md) continues under its own release scope.

## Outcome

Buyers discover, purchase and use the exact offered benefit. Creators manage offers and historical sales, and can
distinguish attributed earnings from an actually attested external payment.

## Done when

- Subject entry, offer, hosted Checkout, private order and owned-benefit navigation, and protected use form a complete
  ordinary API, native-storage and reviewed-page journey. New offers selected by Post default to one exact authored
  Content Post and its eligible historical, current and future revisions: `content.post`, `post:read`. A fixed edition
  remains a deliberate distinct target: `content.edition`, `edition:read`, exact revision ID and SHA256. Content owns
  current sale/source authority and final protected bytes; Accounts owns current benefit admission. Historical
  subject-only orders remain unknown until explicitly authorized mapping.
- A one-time, account-bound, quantity-one purchase captures one immutable Post-scope or fixed-edition benefit and
  accepted terms. Repricing and delisting do not rewrite a sale.
  Signed provider evidence, buyer-home orders, entitlement fulfilment,
  exact replay, reconciliation, refunds/disputes, terminal fencing, and financial erasure/custody meet the native
  Commerce contract. A redirect, Library fact or historical receipt never authorizes present use; incomplete evidence
  never grants or restores access.
- Creator offers, sales and statements distinguish historical payment, present entitlement, provider bank payout,
  attributed earnings, reserves/payability and actual external payment attestation. Unknown financial meaning stays
  visible, with recorded units, currency, exponent, sign and tax evidence retaining their captured meaning.
- The linked [Library Goal](library.md) owns its independent personal-fact outcomes and acceptance. Neither its
  delivery nor ordinary Library use depends on Commerce activation. Private state, payment and source mappings
  confer no publication or protected-use authority.
- Owner, other-account, anonymous, suspended/revoked/terminal and repair personas have their specified outcomes
  through real Auth/Access, Kernel and durable work. Current authority precedes receipt lookup; exact retry retains
  original operands, key and credential. Bounded native work, currentness, lifecycle and custody meet their owners'
  contracts.
- All scoped outcomes are promoted to main with checks bound to that revision, complete native outcomes and reviewed
  served pages. Specified, implemented, exposed, tested and promoted remain separate states; source review, typing,
  stories or an integrated task alone do not discharge native, browser, growth or promotion obligations.

## Scope

Direct licensed sales on one US Stripe account through hosted Checkout/Managed Payments. Commerce owns native offers,
Post-scope and fixed-edition benefits, orders, payment evidence, entitlements, sales, statements and their journey pages, together
with the linked Library Goal under this same manager. No processor catalogue, bundles, gifts, subscriptions,
consumables, points/wallet/tokens, market/exchange or new ledger. Creator payouts remain outside Stripe.
[Commerce modules](../commerce-modules.md) owns future scope. Dynamic definitions retain adopted Source requirements.

Decision: new offers selecting a Post capture one account-bound, quantity-one benefit keyed only by that routed Post and `post:read`, covering the Post's eligible historical, current and future revisions; sellers must deliberately select an immutable exact-revision edition for fixed-edition scope.

## Ownership

The commerce manager owns `services/kernel/{src,db,test}/{commerce,library}/**` and the corresponding journey pages.
Web owns the shell/navigation, shared list/card patterns, Storybook organization and review; existing producers remain
handoffs. Semantic owns definitions, identity and filter meaning; Search owns catalogue and maxima; Content owns
publication, protected bytes and Rating; Accounts owns Auth, Access, grants, lifecycle and scopes; Performance owns
bounds/accounting; Kernel owns shared runtime. No authority is duplicated.

## Dependencies and acceptance

Link the [native Commerce contract](../../services/kernel/src/commerce/README.md), [recorded-money and journey
owners](../commerce.md), [Library Goal](library.md), [Commerce capabilities](commerce.capabilities.md),
[Library capabilities](library.capabilities.md), [scope](../scope.md) and
[verification](../development/verification.md). Retain [Commerce outcomes](../../specs/commerce-outcomes.test.ts),
the original Library, labels, profiles, dynamic Collection and shelf outcomes, native suites, currentness/privacy/
custody and growth requirements. Signed fixtures require no live Stripe calls. Private provider/account setup is an
external condition, never a substitute for deterministic acceptance.

### Private consumer capability verification

[Private consumer scope](../commerce.md#private-consumer-commerce) is an explicitly requested follow-on to the
closed first-public scope above. Verify the backend through its actual Kernel API or owning native worker. A REZICS
frontend, browser, screenshots, live Stripe account, and real charges are not prerequisites for that proof.
Use the repository's Bun runner, isolated migrated PostgreSQL, native Auth/Access and production worker, with
the deterministic Stripe boundary (including signature, retry and reordering cases). Test method names and
fixture comments may identify the user scenario; assertions prove its effects and prohibitions.

| Job | Native acceptance scenario |
| --- | --- |
| Reuse one payment account | An admitted buyer adds and removes a method through provider evidence, reuses it across two independent sellers, and elects to pay once without saving. Same-email accounts, different modes or namespaces, retired consent and stale replay do not attach the method. |
| Buy and read a Work, including Early Access | Creator chooses a price; admitted buyer accepts exact terms, signed payment settles once, and current protected reads admit two separately published languages and a later chapter without a second charge. An unrelated chapter, revoked translation assignment, or foreign account cannot use the entitlement. |
| Apply existing chapter payments | Two concurrent quotes cannot consume the same principal; a refunded or disputed source, different currency/unit and another account cannot fund the upgrade. A zero residual uses an idempotent native acquisition, not a pretend provider receipt. |
| Prepay support or subscribe separately | Signed payment starts exactly one 30-day, 90-day or one-year term and access ends at its stated deadline without another provider call. Renewal requires a separate subscription and consent; canceling or expiring that subscription cannot remove a purchased Work. |
| Keep private capabilities private | Anonymous, ordinary signed-in, wrong-owner and revoked callers see neither protected bodies nor private order or payment data. Denied commands and closed provider ingress write no orders, ledger entries, entitlements or outbox effects. |

The settings slice's [isolated native HTTP journey](../../services/kernel/test/commerce/buyer-payment-methods.test.ts)
exercises exact platform admission, another buyer on the same route, confirmed provider evidence, interrupted setup
and removal, and data minimization. The broader saved-method checkout and one-time purchase cases use their own
checkout acceptance. Native HTTP and browser acceptance for the settings slice remain queued for the next authorized
verification cycle.

Run the existing prior-scope closed-default and captured-edition API baselines with
`bun run --cwd services/kernel check --tests-only test/commerce/exposure.test.ts test/commerce/paid-content-journey.test.ts test/economy/access-fence.test.ts`.
These tests inspect existing purchase and wallet behavior; they do not certify the new Work/support/payment-account
journeys. The new standalone rule files provide narrower deterministic evidence until native producers, persistence,
routes and consumers exist. Record the tested revision, boundary and result rather than inferring acceptance from
the presence of a spec, module, or frontend.

Cover buyers including refunded buyers, same-route other buyers, creators and other creators, anonymous,
suspended/terminal and repair operators through real native Auth/Access/Kernel/DBOS boundaries and actual provider
adapter requests. Pages use real APIs, recorded responses, Web review and screenshots. No local check alone proves
native storage, bounded execution, a reviewed journey or promoted-main completion.
