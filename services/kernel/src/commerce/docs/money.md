# Set a price and preserve recorded amounts

[Kernel Commerce](../README.md)

Check [money policy](../money.ts) at creation, then preserve the recorded unit and tax terms for [receipt display](../order-read.ts), [provider evidence](refresh.md) and [creator statements](statements.md).

## Seller and provider boundary

Use one direct US Stripe account, hosted Checkout and Managed Payments with **REZICS as direct licensed seller**.
Creator royalties occur outside Stripe; Connect is not required merely to pay those royalties. Actual distribution
rights, business/product eligibility, account activation and setup are **EXTERNAL and unproved**. This model does
not authorize collecting on behalf of independent sellers. Stripe's MoR services cover the supported payment/tax,
refund and dispute responsibilities described in the provider report; REZICS still owns lawful supply, product
support, fulfilment, creator agreements and residual obligations outside that coverage. Ordinary automatic tax
is a different merchant-responsibility configuration, not MoR approval. Preserve its existing compatible fixture
without treating the fallback as first-slice Managed Payments qualification.

REZICS remains catalogue authority: captured inline `price_data`/`product_data`, one item and no Product/Price sync.
Inline product creation can still create a Stripe Product. The pinned dependency is **stripe 23.4.0**, whose default
request/type version is **2026-12-16.endive**. The webhook snapshot endpoint version is configured separately and
must be explicitly recorded/validated; the actual deployed endpoint version is not established here.
`event.api_version` is diagnostic provenance, not an upgrade mechanism.
An older Event's snapshot does not become current by retrieval. No silent SDK, API or status-union upgrade.
Bounded evidence of actual Session Managed Payments configuration is required before claiming deployment readiness.

External configuration: `STRIPE_SECRET_KEY`, `STRIPE_MANAGED_PAYMENTS`, `CHECKOUT_SUCCESS_URL`,
`CHECKOUT_CANCEL_URL`, `STRIPE_WEBHOOK_SECRETS`, configured `STRIPE_ACCOUNT_NAMESPACE` (default `direct`) and
`STRIPE_LIVEMODE` (default `false`, explicitly set for live). Namespace/mode come from configuration, never payload
or key text. Current config accepts `sk_test_`/`sk_live_`; restricted-key support is not established.
`STRIPE_API_HOST` is a fixture override. Missing/invalid/partial config leaves provider operations unavailable.
Public HTTPS ingress, trusted arrival time, endpoint-specific rotating secrets, migrations and the existing
worker/effects relay are external setup; signed-fixture implementation does not wait for private keys.

Success/cancel URLs are absolute HTTPS, allow `{ORDER_ID}` substitution and pass Stripe's `{CHECKOUT_SESSION_ID}`
through; other brace placeholders fail startup. Provider bank payout (`po_`), account transfer (`tr_`) and an external
creator payment reference remain separate identities. Neither a Stripe payout status nor a statement row proves
an outside-Stripe creator payment.

## Private receipt transaction amounts

Expose actual captured customer presentment separately from the integration total and tax; absent
presentment stays unavailable, with no conversion or assumption that integration currency was charged.
`GET /v1/orders/:orderId` returns nullable `recordedPresentment` with `currency`, captured `moneyUnit` and
`amountTotalMinor`. It is independent of nullable `recordedCharge` (integration total and tax). Both require a
historically paid order, never a benefit record or redirect. The receipt keeps current Access independent.
Web consumes this additive field through the named `ReceiptOrderRead` wire seam, including retained client declarations.
The existing ordinary buyer authority and list/cursor contract are unchanged; history lists do not load this evidence.

The financial projection's static producer bounds are one full `(route,order_id)` order anchor plus one retained
interpretation per exact `(route,order_id,checkout_session_id,context)` key, each using the money observation index
and `LIMIT 1`. Two contexts give a composed ceiling of **3 examined rows**, raised from 2; one statement, two scalar
seeks, no fan-out or history pagination. Internal/status-independent command reads skip both evidence seeks.
`test/commerce/order-receipt-financial.test.ts` covers retained tuples and growth at 1, 8 and 64 unrelated histories.
This projection adds no offer, provider, subject, Access or entitlement reads to the existing composed route.

## Native money policy and captured prices

[money.ts](../money.ts) owns `StripeMoneyUnit` (`system:'stripe-api'`, `exponent:0|2`,
`factsVersion:'stripe-money-v1'`), contextual immutable evidence rows and sale admission. Evidence lookup returns
null for an unadopted currency/context; it never enables selling. USD/EUR have exponent 2 in integration price,
Checkout integration/presentment and balance contexts. CAD presentment has separately adopted exponent 2. The
documented zero-decimal charge group and ISK/UGX/HUF/TWD charge facts establish no exceptional balance unit.
No ISO/Intl/default exponent or historical tax inference is permitted.

Trusted `COMMERCE_SALE_CURRENCIES` and `COMMERCE_SETTLEMENT_CURRENCIES` are unique comma-separated lowercase
subsets of `usd,eur`, each defaulting to `usd`. Every sale currency requires its declared settlement currency.
Enabling EUR also requires explicit boolean `STRIPE_LIVEMODE` and `STRIPE_MANAGED_PAYMENTS` declarations.
These declarations describe deployment setup; they prove no live account qualification, Managed Payments approval,
product eligibility or actual settlement capability. External provider setup remains external.

Fresh base prices are positive safe integers, minimum 50, maximum 99_999_999 raw Stripe units, multiple 1.
Native create/reprice bodies derive `moneyUnit` and `taxBehavior:'exclusive'` after ordinary authorization and
receipt replay. Currency, benefit and non-price terms remain immutable. Explicit repricing of an old UNKNOWN offer
captures the adopted metadata and increments its revision even at the same numeric price. Unsupported old currencies
remain readable but unavailable for fresh sale. Fresh orders require the captured known tuple and the displayed
`expectedOfferRevision`; old orders and receipt results are never rewritten. Native offer, seller and buyer DTOs expose
nullable `moneyUnit`/`taxBehavior`; absent historical metadata always reads as null, never today's interpretation.

`GET /v1/commerceMoney`, operation `commerce.money_schema`, uses normal `gate:selling` exposure and the existing
anonymous `offer:read` route label, without a second Access evaluator or new scope. Its closed response is
`{factsVersion:'stripe-money-v1',taxBehavior:'exclusive',configuredSaleCurrencies:[{currency:'usd'|'eur',unit:StripeMoneyUnit,minAmountMinor:50,maxAmountMinor:99999999,chargeMultiple:1}]}`.
It contains only static/trusted money configuration, no provider identity, credentials, approval or permissions;
it cannot authorize a sale.

## Creator input and recorded display

The Web editor consumes this generated schema and actual published Content metadata. Its pure
`parseCreatorPrice(text, ConfiguredSaleCurrencyRule)` accepts at most 32 ASCII characters: a canonical whole
(`0` or a nonzero digit followed by digits), optionally a dot and one through the recorded exponent's fraction
digits. Whitespace, signs, exponent notation, grouping, localized digits and excess precision (even zeroes) fail.
BigInt scaling, quantum and range validation precede safe Number conversion; the server still validates raw integers.
Changing currency clears the amount and requires new intent. The localized preview names the currency and says
before tax. Current native create/manage, gates, consent and Content sale rights remain authoritative.

Display uses each recorded unit's exponent with exact signed quotient/remainder and Intl placement/digits;
absent metadata is localized unknown, never an inferred `/100` amount. Integration price, actual customer
presentment and actual settlement stay separate currency/unit tuples; this convention adopts no UI FX or money math.
Repricing captures a new revision for future purchases without rewriting accepted purchases or immutable attempts.

New immutable physical creation intents capture the complete request, money tuple and separate API baseline
`2026-12-16.endive`. New inline `price_data` explicitly sends `tax_behavior:'exclusive'`. A retained first physical
attempt retries its original request, key, URLs, expiry and mode. Preserve captured API versions
`2026-09-30.endive` and `2026-10-28.endive`, along with any original omissions of API, tax and unit metadata.
The checkout constraint accepts all three dates without updating captured requests.
Old uncertainty without first-call evidence or captured unit provenance cannot start a fresh charge. Price adoption
never backfills history or rescales raw amounts. The base-price ceiling does not cap genuinely observed paid totals
when actual tax raises them above it; payment evidence retains its existing safe-integer and association validation.
