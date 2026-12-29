# Reconcile creator statements and payment evidence

[Kernel Commerce](../README.md)

Use [native financial evidence](../financial-evidence.ts), [provider money observations](../money-observation.ts) and [statement commands](../payouts.ts). The buyer’s [current entitlement](refresh.md#historical-payment-and-current-entitlement) has a separate decision.

## Financial evidence and creator statements

Use actual signed Balance Transaction economics once per scoped movement ID, including refund/dispute reversals.
Status alone creates no debit/credit. Compare retained order association, source/kind, currency, signed amount,
fee/net, FX, provider creation time and fee classifications/amounts. Fee-detail order and mutable descriptions do not
change immutable economics. Exact duplicates have one transaction/creator-line/aggregate effect, including later
months. Conflicting retained economics require typed integrity failure, rollback and reconciliation, never overwrite
or silent skip. A real correction/reversal has its own evidenced movement identity.

Creator attribution independently binds creator, order, offer, captured royalty rate, provider time and calculated
amounts. Named buyer evidence feeds creator-home immutable lines and incremental per-UTC-recording-month/currency
statements, not cross-partition joins/transactions. Late adjustments enter the recording month and never rewrite
paid prior statements. Existing Accounts `grantAccountRole` after statement upsert stays in the creator transaction;
modules do not write Access SQL.

Keep these distinct: **provider cash movement**, **historically paid purchase**, **current entitlement**,
**attributed creator earnings**, **reserves/payability**, **external payment attestation**. Order-linked movements
are not the full Stripe account ledger: standalone fees, reserves, adjustments, availability and bank payout batches
need their own reconciliation, not allocation to arbitrary buyers.

Current [royalty calculation](../royalty.ts) is identified compatibility policy: it separates documented withheld tax,
uses a Session-derived conservatively rounded tax reserve when withheld evidence is missing, treats `tax` fee detail
as fee tax, and excludes non-withheld dispute-movement fees from creator deductions (REZICS bears them). These are
local allocation/reserve assumptions, **not provider facts**. Preserve actual provider gross/fee/net separately;
unknown classifications/FX/tax evidence cannot justify payment. A full customer refund need not zero net receipts
or earnings because tax/fees may remain. Do not fabricate tax credits, zero fees or full reversal evidence.
Further commercial/shared adoption is required before runtime bodies for provider allocation versus reserves,
release conditions, same-currency negative carry and positive evidence-complete payable rules; and richer external
attestation with actual date/method/amount/currency/reference. These are the provider
report's recommendations, not hidden adopted economics. Reserve duration, clawback, thresholds, partial external
payment, correction states and FX netting remain unchosen. Existing mark-paid records an authorized external reference
on a statement; it sends no Stripe transfer and does not prove payability or external finality.

### External payment evidence form

The Web statement inspector records only the existing `paidReference` through native `markPaid`; native authorization
decides whether the current creator or operator may attest. It captures the exact non-blank reference (at most 256
characters), statement ID, submitting session subject and UUID command key before sending. Web replays retain the original
sender and CSRF token with those same operands; native replay reauthorizes the current session, and a different session
subject cannot execute the old original.
The form shares the statement reader's viewer/address lifetime and retains its captured original in that workspace.

Only a definitive validation rejection on the first dispatch permits an explicit editor initialized with the
exact rejected reference; submitting a changed valid reference starts a fresh request/key. Retries retain the original
sender, headers, operands and key after uncertainty or any other outcome, saved evidence is terminal, and conflicts
offer evidence refresh without replacement; reads never resolve uncertainty. Only a valid markPaid response matching
the captured statement and exact reference confirms the command; refreshed statement evidence remains separate from
that result and from provider payouts or payability.

The form's static native HTTP ceiling is **3**: one `markPaid` call plus the existing reader's one full-ID statement
read and one line-page read. Each explicit retry repeats that finite operation; no automatic write retry, cursor walk,
per-line fan-out or new producer query is added. The producer uses full `(route, statement_id)` seeks; its line page
uses the full route/statement prefix, an exclusive transaction key and `limit + 1` (Web limit 20, at most 21 raw rows).
Thus refresh makes two point-read observations of the selected statement and examines at most 21 selected line rows,
independent of unrelated history.
The producer's existing Access/session and command-receipt bounds remain inside each native operation.

### Provider money observations

[Money](../money.ts) exports the closed `StripeMoneyUnit = Readonly<{system:'stripe-api'; exponent:0|2;
factsVersion:'stripe-money-v1'}>` meaning. Unit facts version and actual provider API baseline are distinct.
Nullable or absent historical metadata is unknown. The read-only evidence mapping recognizes USD/EUR exponent two
for Checkout integration and balance amounts, and CAD exponent two for actual local presentment. It does not admit
sales, qualify deployment, infer ISO/Intl units or apply charge/payout quanta to fees. Unproven exceptional balance
contexts retain their raw amount, fee and net with unknown units.

`CheckoutSnapshot.integrationMoneyUnit` applies to Session `currency`, `amount_subtotal`,
`total_details.amount_tax` and `amount_total`. Optional `presentment` captures only actual `presentment_details`
`presentment_currency`/`presentment_amount` as `{currency,amountMinor,moneyUnit}`; absence is null. It is neither a
copy of integration amounts nor an FX calculation. `StripeTransaction.moneyUnit` describes the balance object's
`currency`, `amount`, `fee`, `net` and same-currency `fee_details[].amount`. `providerApiVersion` records the
response baseline when supplied, otherwise the actual pinned SDK request baseline. `moneyProvenance` separately
records request and response versions, namespace, live/test mode, exact native object ID/type and field context.
The SDK version is unchanged; expanded balances inherit the response/page carrying them. No account ledger or
bank payout collection is added.

[Native observations](../money-observation.ts) append these sanitized tuples and an economics hash in buyer-home
`commerce.money_observation`; original movements never change. A historical unknown acquires meaning only from a
fresh matching provider read, after native revision/claim, receipt and account fences and raw economics comparison.
Terminal buyers cannot append interpretations. Metadata-only refreshes commit `moneyMetadataChanged`, their receipt,
order revision and registered `money.observed` effect without extra payment or entitlement effects. Exact observation
replay adds nothing. Existing royalty effects consume both new movements and interpretations; known matching source
interpretations flow through the same named-transaction read and repair paths.

Royalty lines, totals and statement DTOs expose optional nullable `moneyUnit`. Projection requires recorded known
units and refuses incompatible same-currency grouping. Tax reserves use recorded exponents; allocation and rounding
policy is unchanged. Missing unit/tax interpretation is a typed unavailable royalty obligation, never successful
empty work or permission to pay. It cannot erase historical paid/refund/dispute truth or existing safe entitlement
eligibility. Legacy statement/line units remain null, including paid identities; their numbers are never relabelled
by a current lookup. Existing unknown/incompatible statement grouping blocks new aggregation rather than absorbing
known money. Missing interpretation remains repair debt with retained source transactions.

`moneyObservationOwnership` declares the existing financial `commerce` participant as owner, with bounded indexed
buyer-home page/probe and minimization queries. Its native ownership proof includes observations even if no parent
financial root remains. Fields are only route/buyer/order and provider object/context/version
keys, unit/amount evidence, economics hash and native command times/ID; there are no URLs, tokens, provider bodies or
fee-description copies. No new retention exception is granted. Observations share the participant's pending
financial field/expiry schedule; its current entitlement cleanup does not remove financial observations or
acknowledge erasure. These bounded minimization queries require the owner's resolved retention decision and fence.
Each snapshot supplies at most 256 balance objects plus integration and actual presentment. Reads use named
route/order/object/context index seeks with one recorded known interpretation per key; buyer cleanup touches at most
100 indexed rows per page.

The [module map](../../../../../docs/capabilities/economy/commerce-modules.md#preserve-todays-facts-for-a-later-ledger) owns future immutable
party/capacity, benefit/terms, money/unit, source/effect and royalty evidence requirements. Historical incomplete
facts stay unknown. Future reconstruction versus reconciled opening balances is an explicit accounting choice;
no synthetic historical balanced postings or current ledger implementation.
