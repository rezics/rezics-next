# Commerce

## System boundary and release status

Commerce is a separate business system, especially its money, payment evidence, settlement and accounting.
Its authorities and lifecycle are independent of personal Library, Collections, copies and reading progress.
Use explicit owner ports for Content, Accounts/Access and other integrations; a shared Kernel or manager does not
make Commerce a dependency of ordinary catalogue, Library or free-reading journeys. This boundary does not require
a separate deployment or database service.

Commerce follows [Closed; inactive by default](../../products/scope.md): it is excluded from the first public release.
All Commerce APIs stay within platform-controlled exposure, including discovery and offer reads, money policy,
checkout, orders, entitlements, creator sales, statements, payout operations and provider ingress. Caller APIs
require explicit platform gate admission in addition to their existing scopes, owner and resource authorization.
Provider ingress remains disabled or unmounted while Commerce is closed; a valid provider signature alone does
not open the system. Commerce pages and native purchase entry follow the same closure. Public catalogue links to other shops remain independent.

The [development asset shop](asset-shop.md) exercises fixed licenses and subscriptions against test Wallet
units. It has its own explicit opt-in and account grants. Public release policy and provider access stay closed.

## Wallet subscriptions in development

Commerce supplies the shared [period policy](../../../services/kernel/src/commerce/subscription-period.ts)
and [transactional subscription storage](../../../services/kernel/src/commerce/subscription-wallet.ts).
Each product owns the immutable agreement and identifies the exact benefits. Bind buyer, product,
plan, cadence, unit, price, beneficiaries and fees before consent. Serialize new periods with
cancellation and spending in the same test book. Each paid period has a distinct Economy order,
charge and settlement. A failed debit leaves the previous period unchanged. Access observes the
current paid period, independent purchases and any already granted permanent claims separately.

Both the [Work policy](../../../services/kernel/src/commerce/work-subscription.md) and Wallet use UTC
monthly or yearly periods clamped to the target month's final day. Only the
[development shop](asset-shop.md#manage-subscriptions) exposes these test Wallet commands.
The external provider and Work renewal paths remain closed.

## Private consumer commerce

Implement and verify these paths with deterministic provider evidence and explicit account admission.
This does not open public purchase entry, live charging, creator payouts or automatic renewals.
Existing Post and fixed-Edition grants keep their captured scopes. Web shows the purchased scope separately
from the seller's title and offer revision through selection, comparison, checkout review and receipts. Compare
the routed Post for eligible revisions or the routed Edition and immutable version for fixed content.
A missing historical capture stays unknown. Reject conflicting captures and target mismatches. Only an active,
matching fixed Edition can lead to the edition reader. A Post grant supplies no particular revision to open.

| Consumer job | Required behavior |
| --- | --- |
| Manage payment methods once | One Rezics account view for provider-managed methods. Bind an opaque provider customer to the exact buyer, provider namespace and test/live mode. Save and redisplay only with explicit on-session consent. Do not store card data or treat a saved method as consent for a future charge. A profile never holds spendable funds. |
| Buy a Work at its author's price | Capture the admitted Work identity, price, currency/unit, terms and eligible delivery scope on the order. Fulfil only after associated settlement evidence. The grant has no expiry; refunds, disputes and revocation remain separate current-access decisions. |
| Buy an unfinished serial | Use the same non-expiring Work grant for an explicitly offered serial. Published future chapters under that Work become readable without charging again. Unpublished drafts, withdrawn sources and unrelated works are not granted. |
| Upgrade chapters to a Work | Apply eligible settled net chapter principal for that buyer and Work, in the same exact currency/unit, capped at the quoted Work price. Capture the quote and reserve each claimed source exactly once. Refunds, disputes, tax, credits already spent, and concurrent attempts cannot produce over-credit; a zero-price residual still needs native fulfilment evidence. |
| Prepay author support | Provide 30-day, 90-day or one-year support as an explicit, one-time purchase. Record the exact paid period and expiry; no renewal or fallback charge. Support alone grants no ownership of the author's Works. |
| Read across languages | The buyout belongs to the Work, not a language or an Edition. For each read, Content verifies the current authorized Work relationship of the offered translation or chapter. Route aliases, labels and discovery results confer no access. Preserve current publisher/source and reader checks. |
| Subscribe separately | Recurring billing, if implemented, needs distinct terms and affirmative renewal consent. An expired subscription removes only access that depended on it; it does not remove a valid Work purchase. |

Prepaid author support requires an admitted support offer that names its authorized author beneficiary and exact
term. The closed buyer-home capture accepts the exact buyer, seller, beneficiary, target Subject and offer revision
inside the original authorized order transaction. Exact capture replay preserves the terms. The term starts at the
first verified paid receipt, and refund or dispute withholds active status. A confirmed restoration keeps the original
start and expiry. Support remains a separate benefit from a Post, Edition, or Work purchase.

Buyer erasure removes the captured support terms before the order retention decision. The financial order and its
first-paid receipt follow their own retention policy. Installing a support producer requires approved offer authority
for the exact beneficiary and subject, private term application, and Commerce and Accounts custody for seller and
beneficiary erasure across buyer homes. The capture and status reader are available for explicit private composition.

### Buyer payment methods

The account Settings payment-methods page uses the private `/v1/paymentMethods` routes. The platform must grant
`gate:payment_methods` directly to the buyer. The credential needs `payment_method:list` to read and
`payment_method:manage` to change the buyer's own methods. The test rail is composed explicitly with a direct
Stripe test account and a matching test publishable key.

The buyer gives on-session consent before setup. Stripe's hosted card field handles card entry. REZICS keeps
the buyer-home binding, explicit consent and opaque provider references. It displays only the current provider's
brand, last four digits and expiration. A buyer can reload Settings to resume an interrupted setup or retry a
removal. Confirmation uses the current associated SetupIntent and method evidence. A return from the provider
never confirms setup by itself. Removal ends redisplay before provider detachment.

Open payment methods in its own document and return to the Account section of Settings. The server-rendered
list and return link work without script. A reader without management access sees no setup or removal controls.
With management access, show consent immediately for the first card. When cards are saved, open consent from
Add a card. An interrupted setup takes priority over starting another. Confirm removal against the masked
card, then reread the list even after an uncertain response. A removing row shows only its state and permitted
retry. After a confirmed save or removal, return keyboard focus to the saved cards heading.

Payment profiles must be reconciled before provider checkout can use them. Freeze the exact profile binding in
the original order attempt; do not attach a new profile to a replay or send a browser-supplied customer identifier
to the provider. Keep provider profile removal and account erasure separate from financial evidence retention.
The Commerce owner retains checkout, recurring billing and off-session policy.
Verify closed-default and ordinary-login denial as well as admitted payment, exact replay, refund, reader use,
cross-language access, concurrent claim, expiry and restoration before considering broader exposure.
The [Economy ledger](README.md) is not the owner of offers or reading rights; pass it only the separately
authorized immutable financial evidence it needs for postings.

## Recorded money presentation

Use the requested locale for formatted amounts, recorded-raw amounts and unknown-unit messages. Preserve localized
word order and the existing supported Intl-locale behavior, including `ar-EG`. Financial evidence remains its exact
signed integer, currency and captured exponent: never infer an exponent from currency, round, guess unknown history,
or change settlement or tax meaning. An unavailable policy preserves the seller's draft; an uncertain edit keeps its
exact intent, key and credential. A deliberate correction requires reviewed current terms.

The ordinary own-order detail consumes `GET /v1/orders/{orderId}` through the generated client and the default
Order page BFF. Its accepted price is the order's captured `currency`, `unitAmountMinor`, `moneyUnit`,
`taxBehavior` and `taxCode`, never the offer's current terms. The recorded unit price is labelled separately from
the recorded paid total. Exclusive tax is named only when that mode was captured. The order placement date is
not presented as a settlement date.
Missing currency has its own unavailable label in every supported locale; it is not described as a missing amount.

The buying decision pairs the price with separate currency and tax-treatment rows. The receipt lists the recorded
unit price and tax before the emphasized paid total, with customer-currency presentment on its own row. Each label
stays with its value at narrow widths. The page owner supplies exact display strings and availability messages.
Offer amount references and order technical evidence use native disclosures within their respective sections.
[Checkout Summary layout reference](https://github.com/astralyxdev/astralyx-ui/blob/64a2e43/src/components/ui/checkout-summary.tsx)

Decision: Orders history preserves the prepared-session `502 session_unavailable` failure before any native history
read. Both current-reader and legacy page APIs retain that failure. A recorded integer and currency with missing
unit facts render as the exact raw amount with an explicit unknown-unit explanation, rather than an unavailable
amount or an inferred currency exponent. Current-viewer provenance and receipt reconciliation remain unchanged.

`recordedCharge` is nullable. A historically paid order exposes the retained Checkout integration observation's
actual `amount_total` and optional tax, with its own recorded currency and unit. This is the integration currency
total, not a derived local presentment or balance transaction amount. The Session, order, currency and captured
subtotal must match; a known captured tax must agree. Missing observations, unknown units and inconsistent evidence
leave the charged total unavailable. The price plus tax is never substituted for a provider total. Null tax stays
unavailable; recorded zero tax is displayed as zero. Amount display uses the existing exact recorded-exponent money
formatter, including zero-decimal units, without deriving an exponent from the currency.

The read preserves buyer equality, scope and concealment. It uses the existing order point read with one scalar
probe of the same buyer-home Session/context in `money_observation_object`, ordered by its existing index with
`LIMIT 1`. It neither traverses observations nor changes the number of SQL statements or HTTP reads. Internal
command reads omit that probe. Current entitlement, subject, optional public creator and viewer-action reads retain
their existing bounds. Rendering never calls Stripe or reads a current offer. Storage and payment semantics remain
owned by the [native Commerce contract](../../../services/kernel/src/commerce/docs/refresh.md#historical-payment-and-current-entitlement).

Payment and current access have separate labels. Failed, canceled and unresolved orders never render a purchased
benefit's confirmation. Paid orders retain their receipt after revocation, and an incidental cancel return cannot
override native paid settlement. Unavailable access, no entitlement and access requiring refresh remain distinct.
An authoritative failed payment retains its explanation and return-to-offer link after a success return URL.
The known benefit's primary reader link requires an active, associated current native entitlement, unrevoked state
and matching captured terms. The Content reader reauthorizes the viewer and source when opened. A visible
receipt checks settlement at most fifteen times after its initial read. A buyer-bound status can identify
the associated entitlement on payment. It cannot authorize a reader link. When payment is confirmed, or a
requested reconciliation first observes paid status, check the grant separately once for the original buyer
and captured terms. This reads no new amounts and cannot repeat a payment. An absent grant leaves no access,
a changed association requires a fresh receipt and an unavailable read retains explicit recovery.

The five current-access examples use the existing `PatternStory` provider harness. The recorded-charge page example
uses `PageStory` and the ordinary loader with explicitly constructed financial inputs; those amounts do not amend
the older native recordings or establish native financial evidence. Named terminal stories retain their states.
The single focused `apps/web/tests/buyer-receipt.test.ts` exercises the actual generated client, default BFF and
renderer using bounded HTTP inputs, including repricing isolation and failed/canceled versus paid/revoked messaging.
Native persistence, provider, browser, visual and original acceptance execution remain integration obligations.

## Private creator accounting delivery

`GET /v1/commerceSales` retains the exact own-account `commerce_sale:list` consent/action, selling gate,
`{sales,next,projectionState}` DTO and native signed keyset. Captured title, terms, nullable money unit and historical
settlement are accounting facts; buyer identity, Library/use data, current entitlement, cash/payability and net-refund
finality are absent. Current Access authorization is checked before and after the private native read; no browser
selector, privilege, grant or evaluator is added.

The [Commerce owner contract](../../../services/kernel/src/commerce/docs/creator.md#private-creator-sales-accounting) now uses
actual committed order effects, a fresh exact buyer-home source and the separate native live-copy hold/gate body.
Default worker composition performs the positive creator-home write and recovers its exact immutable result before
consuming source-role holds. Unknown historic coverage stays `preparing`, even on an empty page.
Historical source work and receipt roles are covered through independent bounded native frontiers before Accounts
can seal a home; original event-proof gaps remain pending. Financial source,
statement adjustments, unchosen economics and shared History custody remain separate. This implementation does not
establish native, privacy, physical, whole-journey or main acceptance.
Internal checkout updates use their genuine buyer-owned native commit receipt when actor write-basis attribution
is intentionally absent. Current native order/revision-event proof remains mandatory; receipt ownership creates
neither a worker principal nor financial truth from its response.

## Subject purchase entry

The REZICS service can have an ordinary [Platform Subject](../../../packages/definitions/docs/software.md#platforms-and-distribution).
Its catalogue identity, operating organization and client application are independent of sale authority.
An author or imprint may run multiple storefront [Zones](../zones/examples.md#recreating-the-configured-examples)
while using REZICS for distribution. Publishing a Zone, setting its name or adding a listing never creates
a payment processor, grants checkout or proves ownership.

**Buy** uses the current Subject's eligible native offers and readable external channels.
One eligible offer opens its localized offer review. When several variants qualify, the primary action
asks which REZICS offer to review. The arrow lists those offers first, then the external destinations.
With only external options both controls open the chooser, including for one shop. Without either
source the purchase control is absent. Native navigation never submits an order. Existing price,
revision, consent and entitlement checks still apply.

On a Subject, use **Relations and credits** to select the distribution platform and optionally add an
HTTPS purchase URL, market, language and public store item ID to that same proposal. A listing with no
URL supports discovery alone. Source citations and game play/download links have their own purposes.
An external link retains its visible host and leaves REZICS. It cannot charge the customer, issue
an entitlement or add a private [Copy](../library/README.md) on REZICS. When native Commerce is
closed, the page can still offer disclosed external links without querying the native directory.

A healthy signed-in session reads the embedded Subject offer directory without a CSRF token; commands retain their
separate mutation credential and explicit terms acceptance. Anonymous visitors use public discovery. A native
directory page can be empty after filtering unavailable references. When a ready page has no offers and an
advancing cursor, follow it while visible and online within the same read scope. Stop after four native pages
or 15 seconds, at the first offer, on a failed or preparing read, or when the viewer or purchase access changes.
Keep the continuation at the limit. Restart a cyclic path only on request. Retry an interrupted page from its
own cursor. Preserve native offer order and exact target identities. Missing or denied read authority remains
distinct from an empty directory. Never fall back to anonymous reads or request entitlements per offer.

Before a first offer can be displayed, a visible directory may repeat the same initial read after 1.5, 3
and 6 seconds. Keep provisional rows hidden. Stop at the first ready projection, denial, failed read or
viewer change. Never replace a review or a displayed price this way. Access history and an opened access
record use the same bound when their admitted response is still preparing, preserving the viewer and cursor
or record ID. If preparation persists, let the viewer retry explicitly.

Optional discovery leaves the Subject controls in place while loading, including when no offers are found.
Checking an unchanged session or purchase grant preserves the page and selection. While refreshing offers
or moving between pages, keep the last rows visible. Only the current settled page can open a native review
or select offers. Pagination and deliberate retries use the shared progress bar. Background checks stay quiet.
An account, credential, Subject, locale or purchase grant change retires previous rows and late replies,
including when access changes away and back before rendering. When access returns, start on the first page.

Public inspection reuses the captured terms and references to compare up to two offers from one page.
Keep the rows in page order and the comparison in selection order. Pair each selection number with its
captured delivery scope in the row, summary, comparison and accessible name of the removal button.
After removal, the remaining offer becomes selection 1. Replacing the page clears the selection.
Page-local Edition and version numbers are reading labels only, never catalogue names or selection keys.

## VNDB score admission handoff

The [Rating module owner](../../../services/kernel/src/rating/README.md) owns the current conditional vote writer:
`putVoteOutcome` accepts `input.guard` using its closed `VoteReviewGuard`, with the reviewed native question,
identity and own-vote witness. Stale or unavailable observations and authorization-before-receipt behavior remain
with that native writer; a read witness is not an atomic permission.

Library's VNDB score consumer remains unbound. Its effects stay unavailable until the consumer composes that actual
writer safely with source/review admission and exact retry. A delivered producer is not consumer completion; do not
invent a Library vote writer or import provider aggregates. VNDB score units and explicit clear consent stay private
review choices.

## AniList native score admission

AniList score effects stay unavailable until its consumer safely composes the conditional native vote guard for the
reviewed question revision, counted vote or absence, canonical/counting identity and local correction. Score review
stores owner-selected units and separate effects consent.

## Owned offer terms inspection

The seller can jump to admitted earlier offer pages and follow the continuation returned with the current
page. Use the shared visited-page controls and keep only cursor coordinates in the current router visit.
A new tab or unfamiliar continuation has no rank until the seller returns to the first page. Only an
admitted response for the matching owner, locale and address advances the position. Draft departure
still applies before page changes. Show a compact offer reference when the same title and status recur.
Keep inspection and management separate. Closing inspection restores the matching control on that page.

The creator’s received offer page supplies read-only inspection, including delisted captures and explicit unknown
historical mapping. Offer ID and observed revision identify the selection; equal titles and shared Editions do not.
Captured revision, declared licence, delivery, acquisition and quantity remain separate from current reader access
and sale eligibility. Revision/hash/reference disclosure performs no content read or independent verification.
Existing public money adapters retain recorded units and before-tax meaning.

After a definitive seller refusal, keep the typed draft and require explicit review of current native
Edition/offer and price facts before a separate correction. Adopt the revision and schema from the same review
response. While a command may have dispatched, retain its amount, currency, Edition, credential and original key;
retry those operands unchanged. Recorded history continues to use its captured units, including signed adjustments
and explicit unknown meaning, without combining incompatible records.
Unavailable current price configuration retains an admitted seller's form and draft; it cannot complete correction
review. Authority withdrawal still retires the private display and command origin.

Offer creation groups currency, amount, and the live localized price preview together. The tax code has its own
help, and the form ends with the result and create, review, or retry actions. The exact Edition and selling scope
lead the form. Technical provenance remains available after the actions.

The offer page keeps its received observation until deliberate review. Inspection never changes a command's original
observation, draft, key or recovery. Selection retires with the current origin or visit; a missing row offers an
explicit restart without scanning pages. Management may inspect its retained row, while public destinations require
an active row on the received page.
