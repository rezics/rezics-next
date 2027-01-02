# Trade and settle private test assets

[Economy](README.md)

These contracts apply only inside [private Economy admission](README.md#private-admission). They do not open trading, authorize real deposits or change the Commerce purchase path.

## External funds and trading

Ingest authenticated, distinct external movements by provider namespace, mode and movement ID. Pending or ambiguous
movements remain reconciliation obligations. The wallet reports queued and uncertain deposit units separately as
pending credit. Confirmation or refusal removes those units in the same transaction as the outcome. Spendability
follows confirmed wallet postings. Funding posts against distinct provider-clearing and chargeback-receivable accounts.
Wallet statement rows for a withdrawal return or chargeback link the original confirmed posting within that wallet
and asset. The link carries a statement operation ID and keeps provider movement identities private.
Withdrawal confirmations use the protected allocation after ordinary hold expiry, and a chargeback recovers only the
locked spendable value before posting any shortfall separately. Deposit, refund, dispute, reserves, available creator payable and actual
payout are separate facts. Withdrawal reserves value before rail submission; retry reuses its original dispatch
identity. Late returns and shortfalls receive explicit accounting adjustments. Use reconciled source watermarks and
one fenced writer when switching an authoritative book.
Creator accruals recognize an independent payable and expense. A payout reserves that payable, records the exact
confirmed movement against the named reservation, and releases a refused reservation. Returns are separate journaled
events capped by their original payout. Wallet funding and creator payout use one provider movement identity guard.

The development Commerce evidence port registers a named balance transaction only after Commerce confirms a known,
matching provider observation and the corresponding immutable creator attribution. Read the transaction on the buyer's
route and the attribution on the creator's route. Admit the configured test provider namespace and exact known unit.
Unresolved reads can be retried. Use one evidence identity per test provider namespace and movement, with the retained
order and attribution references, book and an economic digest as compared terms. Refunds, disputes and reversals have
their own provider identities and signed economics. This evidence registration leaves wallets, reserves, creator
payables and the provider movement consumption guard unchanged. Recognition and payout use separately adopted
Commerce financial policy. There is no HTTP operation for this port.

The unmounted test accrual port takes a separate trusted approval for one positive registered charge in a `test:`
book. The approval fixes the creator, order, movement, evidence digest, asset, units and expense reference.
The book transaction locks current direct creator admission, checks the retained evidence and asset scale, then posts
one balanced expense and payable. Duplicate delivery returns the retained journal transaction and command operation.
The approved units come from the test owner. General recognition still requires the adopted Commerce financial policy.

Unique items transfer by generation at their item home. A trade protects both its item and its funding reservation
before recording a durable commit or abort. After commit, reconcile ownership delivery and then release clearing
funds to seller and fee accounts. Same-book fungible delivery can settle as a balanced multi-asset journal group.
Open-source item intake binds a specific copy and initial holder to an independent Economy eligibility decision.
The item home accepts intake only with a published exact Launcher package and release, retained repository,
commit and license, and a matching custody decision. The source snapshot follows the copy through ownership
generations. Launcher withdrawal prevents new intake once the exact release ceases to be published. An accepted
trade completes from its retained custody decision and ledger reservations. Free release installation uses Launcher.

In the private Web Item Market, a seller selects a copy in [Inventory](inventory.md) or chooses one from
a bounded page of the same authorized inventory inside Market. A separate exact lookup also works without
inventory admission. The market confirms ownership again after each selection. Under `market:read`,
`GET /v1/economy/market/items/:itemId` returns the current holder's generation, marketability, and reservation state.
It includes the active reservation's listing when it binds that holder and generation in the configured market.
The read checks current direct Economy admission. Missing items and items held by another account have the same result.
`GET /v1/economy/market/payment-assets` under the same action seeks transferable assets in the configured
book by asset ID. It returns the codes and scales for one bounded page plus a continuation. A seller can
receive an asset before holding a balance. Each listing and trade carries the scale for its own asset,
independent of the selected payment page. One bounded lookup per result page joins the admitted item and
asset keys to immutable terms. The copy name comes from the package and release or the definition,
falling back to its item code for a standalone copy. Holder and eligibility evidence remain private.
The seller submits the current generation, payment asset ID and exact integer price under `market:list`. To cancel
an open listing, the seller submits its exact listing ID and revision under `market:cancel`. The market checks
the current custody and listing state on each command. A retry retains the original command key and operands.
While the seller's exact cancellation receipt still shows the original copy reserved, Web follows that copy
through up to five visible, online ownership reads at intervals of 3, 5, 10, 20 and 30 seconds. These reads
require the same session. The response carries reservation state and a digest for comparing the copy,
generation and any remaining listing terms. A failed read, changed reservation or changed copy stops the
checks. Loss of ownership or access retires the private view. Release leaves the canceled terms on screen.
Choosing a new price starts a separate payment asset lookup and review.
The seller's trade receipt remains available through the private trade views after ownership transfers.

Under `market:read`, `GET /v1/economy/market/listings` lists open, unexpired published offers in the configured book
and item home. Return the terms a buyer can see on the individual listing, ordered by earliest expiry with a stable
listing-ID tie break. Bind the bounded continuation to the requesting account and market. A purchase rechecks the
seller's current grant and the offer's revision, item and funding eligibility.
Web uses the listing read's server clock sample and elapsed time to close expired purchase reviews and check fresh
confirmations. An exact retained purchase can still be retried to recover its original receipt.
Under `market:read`, `GET /v1/economy/market/trades` lists receipts for the current account as buyer or seller in
the configured book and item home. Return the same private receipt fields as the individual trade view, with the
purchase start time for ordering. Include preparing, committing, aborting, completed and aborted trades. Order newest
first with a stable trade-ID tie break. Bind the bounded continuation to the requesting account and market.
An opened trade in preparation, delivery or release follows only that receipt, on the same bounded schedule
as [Spot settlement](#spot-orders-and-fills). A matching receipt updates its status in both the detail and the
visible list. Keep the recorded item, asset, price, fee and proceeds. A different receipt or terms, conflicting
delivery outcome or failed read stops the checks. A pending purchase without a receipt ID keeps its original
explicit retry. Matching a listing or an amount cannot identify that purchase.

The same copy can change hands repeatedly or return to auction. If the displayed item, status, amounts,
times and other visible terms match, distinguish the rows and their links with a short trade, listing
or auction reference. A canceled auction has no displayed close time. Hidden timestamps, generations
and revisions cannot distinguish those receipts for the reader.

### Read one owned market item

- Touches: The direct account grant, the custody item keyed by home and item ID, at most one active reservation for
  that item, and the exact listing when its reservation belongs to the configured market.
- Bound: One item and one current reservation checked through the custody primary key and active-reservation
  unique index, plus at most one exact listing lookup and its asset scale.
- Growth check: Hold the target item, holder, reservation and listing fixed while growing unrelated custody items
  and closed reservations. The indexed probes must keep examining the same target neighborhood. Repeat for a
  missing ID and a different admitted account.

### Spot orders and fills

Matching follows price-time priority with stable fill identities and protected allocations for partial fills. A bounded
step can resume before crossing subsequent instructions. A canceled order frees only its unallocated remainder.
The [native owner worker](README.md#native-owner-work) runs spot pages for the configured book and node.
Market settlement also requires the configured item home. After an order commits, Kernel attempts to mark the
instrument for that exact matching sequence. The producer allows up to 32 concurrent hints and coalesces replays.
The worker checks for hints every half second. It selects up to 32 in time order before skipping locked rows.
It compares each hint to the current sequence and advances under the instrument revision fence.
The ready index retains an accepted order through saturation, failed admission or a crash after claiming a hint.
A separate sweep resumes after the last instrument in each 32-key page. Fill settlement uses independent pages of
up to 32 due fills and the native claim token.
Shared spot price and volume derive from completed settlements and remain behind Economy admission and `spot:read`.
`GET /v1/economy/spot` lists the configured book's installed instruments by ascending instrument ID.
`GET /v1/economy/spot/:instrumentId/orders` lists only the current account's accepted orders by descending native
sequence. Both use bounded continuations scoped to the requesting account and book, and report the same permitted
fields as the corresponding individual views.
`GET /v1/economy/spot/:instrumentId/quote` reports the best resting bid and ask prices, up to five resting price
levels per side, and the latest settled trade under `spot:read`. Read them with the instrument revision in one
native snapshot. Use null for a missing best price or settled trade, and an empty array for a side with no
resting levels. Keep order and counterparty identities private.
`GET /v1/economy/spot/:instrumentId/trades` reports price, lots, base units, quote units and settlement time for one
instrument. It carries no participant, order, reservation or settlement authority identifiers. Sort newest settlement
first, break ties by stable native fill identity, and continue with a bounded opaque cursor scoped to the requesting
account and instrument.

Under `spot:read`, `GET /v1/economy/spot/:instrumentId/orders/:orderId/fills` lists a caller's own matched fills.
Return the price, lots, delivered units, the caller's charged quote-asset fee and whether each fill is pending or
settled. Once the ledger posts the fill, include its settlement time and the base and quote operation IDs visible
in the caller's wallet statements. Page in stable native fill order and bind
the opaque continuation to the account, book, instrument and order. Keep counterparty and reservation identities
private. Pending fills stay out of the shared trade feed.

The private response header `Rezics-Spot-Fills-Revision` binds the actor, book, instrument, order, page
bounds, immutable native fill identities and recorded terms in order. This opaque equality check excludes
settlement. It supplies no authority, continuation or transaction reference. A visible selected order with
pending fills checks this exact page after 3, 5, 10, 20 and 30 seconds at most. Only the same page may add
settlement times and statement links. Changed revisions, ownership, cursor failures, inconsistent prior
settlements or unavailable reads stop the checks. The book, order selection, prices and balances are outside
that read. A fresh market review remains explicit.

Before a new placement, the mounted Spot form shows the side, lots, quote minor units per base lot, total base
quantity, gross quote value at the limit, each policy fee at the limit, the required hold asset and amount, and the
instrument policy version. Web and Kernel use the same integer calculation. Each fee rounds up per lot. A buy
reserves the quote value at the limit plus the larger role fee. A sell reserves the base quantity. The matched
price, role, fees and settlement remain authoritative in the native fills. Only confirmation retains and submits
the command. An uncertain command keeps its original key and exact terms for retry.

## Competitive bidding

### Spot depth

Spot accepts competing fungible buy and sell limits. Its mounted order book shows the native quote revision and
the five best distinct resting prices per side, bids highest first and asks lowest first. The trade feed reports
settled executions, while the order and fill views belong to the requesting account.
[Spot matcher](../../../services/kernel/src/economy/exchange/order-book.ts) ·
[Native quote and trade reads](../../../services/kernel/src/economy/storage/spot-store.ts) ·
[Mounted Spot view](../../../apps/web/src/economy/spot.tsx)

Each level has the price in quote minor units per base lot and the exact sum of remaining lots at that price, both
as decimal strings. The total can exceed a signed 64-bit integer. The quote discloses only aggregate levels. A
matched quantity leaves depth with the native match transaction while its settlement may still be pending. An
accepted order contributes only once it rests. Cancellation removes its unfilled remainder. A new placement still
checks current policy, book state and protected funds.

Order changes maintain one native aggregate row per instrument, side and resting price in the same transaction.
The quote reads at most five indexed aggregate rows per side. Its order-book work stays independent of the number
of resting orders, including many orders sharing the best price. Acceptance covers exact sums, partial matches
before settlement, cancellation, empty sides and revocation. Measure both many price levels and one hot price.
Check the mounted view on desktop and mobile using deterministic test assets.

### Timed item auction

Fixed-price Market currently reserves one item generation under one seller-set price and expiry. One purchase claims
the listing revision before expiry, and the retained trade then prepares the item and funds, escrows, delivers and
releases proceeds. Its purchase preparation deadline is at or before listing expiry. A timed item auction needs an
offer phase that ends at close plus a settlement window after close. It needs its own close decision and funds
reservation lifecycle. The existing item custody and trade settlement can serve a retained winner after the new close
path proves the exact generation and funds protections. [Fixed-price composition](../../../services/kernel/src/composition/economy-market.ts) ·
[Listing and trade state](../../../services/kernel/src/economy/market/trade.ts)

An admitted seller offers one eligible item generation and freezes a positive opening amount and a hard native
cutoff. The opening amount is the minimum sale price. An admitted buyer submits a sealed offer at or above that
amount, and each replacement increases the buyer's own amount by at least one minor unit. Retain the latest
accepted bid and protected amount per buyer until close. The buyer can privately read their own accepted bid.
The seller can cancel before the first accepted bid and before cutoff. Accepted bids cannot be withdrawn.

Each offer freezes one admitted asset ID and its ledger scale, plus the current fee policy version, basis points
and Market fee account. An offer and its bids use exact integer minor units of that asset. The bid command carries
the asset ID so a mismatched currency fails before reserving funds. The fee is deducted from the accepted gross
amount and rounded down to a minor unit, as in fixed-price Market. The seller receives gross minus fee, and the
fee posts to the configured Market account. Existing offers keep their frozen policy when configuration changes.
Quote, confirmation and participant receipts show the currency, gross, fee and seller proceeds. The test default
is test points at zero basis points. Test configuration can admit additional asset IDs with their existing scales.

Set `KERNEL_ECONOMY_AUCTION_MODE=test` in the development server and worker with the same `test:` book, node and
Market item home and fee account. `KERNEL_ECONOMY_AUCTION_ASSET_IDS` takes comma-separated transferable test
asset IDs and defaults to `points`. `KERNEL_ECONOMY_AUCTION_FEE_BPS` defaults to `0` and
`KERNEL_ECONOMY_AUCTION_POLICY_VERSION` defaults to `1`. Give a changed policy a new version. The private auction
uses `market:read` for reads, `market:list` to list, `market:buy` to bid and `market:cancel` before the first
accepted bid. The existing Market worker advances due auctions and their retained settlement work.

The test increment uses the existing private Economy admission, client actions and marketable item custody.
Protect the exact item generation before publishing an offer. Competing sale mechanisms share the custody fence
for that generation. Through close and settlement preparation, the item remains protected until a retained trade
adopts the reservation or owner work safely releases it. Accept a bid only with its required funds protection and
command receipt committed together. An exact retry returns the retained result under current request authorization.

Serialize bid acceptance and close on the auction. Read native time after acquiring the auction lock. At the
deadline bid acceptance stops, and a worker may record the outcome later. Recheck seller, item and bidder
eligibility. Select the highest eligible latest bid with exact protected funds, using earliest native acceptance
order for equal amounts. The winner pays the accepted amount. Skip candidates that have lost eligibility.
Seller or item ineligibility, or the absence of an eligible bid, produces a no-sale. Retry temporary verification
failures. Persist one close result with the pending effects needed to finish it. A winning result binds the exact
bid, item generation, protected funds and frozen terms. Adopt the protection into settlement continuously.
Deliver custody before releasing seller proceeds. A no-sale or an authorized cancellation releases custody with
ownership unchanged.
Release losing and unused protection using bounded, replay-safe owner work. Recovery reuses retained identities
after a lost response or worker interruption. Participant receipts distinguish the retained decision from completed
effects and apply current request authorization on each read.

The selected seller or winning bidder follows an existing auction settlement on the [Spot schedule](#spot-orders-and-fills).
A seller also follows a pending return of the same canceled or unsold item. Check only the selected auction,
match the original generation, bid, settlement, fees and participant, and advance only their status in the
detail and matching private receipt. A refused seller cancellation checks once for a withdrawn cancel action.
No check discovers a new winning amount, updates offers or retries a command.

The internal Market handoff accepts a retained trade in a test book. Item custody keeps an owner-managed
reservation on the same exclusive item-generation row until authenticated work prepares or releases it. Market
records the settlement-only trade and its preparation work together. Before handoff, the trusted source retains
its disposition and fences the selected allocation against replacement and refund. The funds owner checks the exact book,
buyer, asset, hold, trade reference and amount under the ledger hold lock. Preparation adopts that allocation.
An escrow capture or a fenced abort resolves it under the same identity. Fixed-price purchase uses its own offer
expiry and funding preparation. The handoff uses exact owner lookups and the existing leased settlement work.
Existing private Economy admission gates participant receipts.

Prove two admitted bidders, an unfunded bid, bids racing native cutoff, one item delivery or a no-sale, exact
release of unused protection, and owner recovery after an interrupted close. Use at least two admitted test
assets of different scales, zero and nonzero fees, a configuration change before close, and a mismatched bid
asset. Verify private receipts, exact fees, and conservation by asset. [Auction acceptance](../../areas/economy.md#timed-item-auction)

## Private binary test market

A configured test book admits one paired YES and NO position per market in one transferable issuance-programme
asset and within a fixed collateral cap. The market freezes its question, rule, source, close instant and time zone,
and challenge interval. The configured source records bounded, digest-verified evidence within the challenge
interval. Missing, ambiguous or conflicting evidence leads to a void decision.

`POST /v1/economy/prediction/:marketId/orders` requires direct Economy admission and `spot:place`. The bearer
account consents to its own side and exact stake. The expected opposing stake is a match condition. The first order
is an immutable offer through the cutoff and holds no funds until matched. A second, different account must accept
the opposite side with reciprocal amounts. The match takes zero fees. Under the market lock, the owner checks both
current direct grants, both balances through the ledger, the combined cap and the server cutoff. Both positions,
their protected stakes and the second consent commit together. Failure leaves the first order waiting without a
debit. An offer that cannot match remains visible through cutoff. Each market supports one offer through cutoff.

The market and caller identify an order. An exact repeat reads that order's current waiting, matched or expired
state after checking the caller's grant. Changed terms conflict. A new order cannot enter at the cutoff, and an
unmatched order expires without a journal movement. The admitted Web view reviews exact cost, zero fees, winner
payout and void return before submission.

The owner commits one final decision after the challenge interval and settles the retained positions under the same
identity. A winning account receives its original stake back and captures the opposing stake. A void returns both
stakes. Settlement writes the position receipts and linked journal operations atomically. The owner can retry after
a lost decision or settlement response. Existing obligations are recoverable after admission changes.

`GET /v1/economy/prediction/:marketId` requires direct Economy admission and `spot:read`. It shows the frozen
terms, bounded observations, decision, anonymous waiting offer terms and the requesting account's own order,
position and settlement. A decision may be visible while settlement is pending. The server mounts both participant
operations only in development with a `test:` Economy owner book, owner node, `KERNEL_ECONOMY_PREDICTION_MODE=test`,
`KERNEL_ECONOMY_PREDICTION_ASSET_ID` and `KERNEL_ECONOMY_PREDICTION_SOURCE_ID`.

With those settings and the local Kernel `DATABASE_URL`, the owner runs
`NODE_ENV=development bun --no-env-file services/kernel/scripts/economy-prediction.ts` followed by one of these
commands.

- `provision MARKET < terms.json` installs a market before cutoff. Supply `question`, `resolutionRule`, `sourceUrl`,
  `closeZone`, `closesAt` as a UTC ISO instant with milliseconds, `challengeSeconds` and decimal `collateralCap`.
- `observe MARKET < observation.json` binds a configured-source observation during the challenge interval. Supply
  `observationId`, `sourceReference`, the exact UTF-8 `sourceSnapshot` and `observedOutcome` of `yes`, `no` or
  `ambiguous`. The command calculates the snapshot digest.
- `finalize MARKET` and `settle MARKET` record the final decision after the interval and post the retained positions.
  Repeat the same market command after an uncertain response. Participants can read the decision and their own
  receipt in the private market view at `/economy/market?panel=prediction&prediction=MARKET`.

P01 supplies the frozen source and decision, P02 supplies the pre-trade review and private readback, and P03 supplies
the ledger receipt. Manifold validates current balances under lock and Polymarket verifies each account's submitted
terms at match time. REZICS uses its existing ledger for exact reciprocal stakes and settlement.
[Manifold order implementation](https://github.com/manifoldmarkets/manifold/blob/6dac48eda1cf2f822f6bfb2dde3f3522958737f5/backend/api/src/place-bet.ts#L139-L225) ·
[Polymarket match validation](https://github.com/Polymarket/ctf-exchange-v2/blob/ccc0596074f4dfd62c944fbca4de252893b82b4b/src/exchange/mixins/Trading.sol#L39-L97) ·
[Kalshi lifecycle](https://docs.kalshi.com/getting_started/market_lifecycle)
