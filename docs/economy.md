# Economy

Economy is a later, private Kernel capability with a PostgreSQL ledger. Marketplace, asset issuance, wallets and
creator settlement use one ledger contract. Commerce owns offers, orders, provider purchase evidence and purchase
entitlements. The [Commerce module map](commerce-modules.md) defines the owner seams for checkout, item custody and
external evidence. The [Economy Goal](areas/economy.md) owns delivery and acceptance.

## Private admission

Every Economy route and surfaced view requires an authenticated actor and an explicit account-specific Economy platform
grant. Normal client scopes, account ownership, current account status and operator authority apply in addition to the
platform grant. Platform-wide visibility, anonymous access and a valid session alone grant no admission. Gate discovery,
API responses, private receipts and mutations use the same decision. Recheck authorization before replay. Internal
owner workflows authenticate their source and complete only named, previously admitted obligations. Use test assets and
deterministic provider adapters for development. The deployed system starts closed and real-money execution requires a
separately authorized instrument, provider and operating policy.

Grant `gate:economy` directly to the active account on the Global Context through the existing access controls. Register
only the required client actions with Auth. [Inventory](inventory.md) uses `inventory:read`.
Wallet access uses `wallet:read` and `wallet:transfer`. Spot uses
`spot:read`, `spot:place` and `spot:cancel`. The fixed-price market uses `market:read`, `market:list`, `market:buy`
and `market:cancel`.

The signed-in Website account menu offers Inventory independently when the current account
has either Inventory directory. It offers Wallet when discovery returns `wallet.list` for the current account.
Without Wallet admission, it offers Market at an admitted landing, checking Spot, Item market, then Item
auctions. Discovery reads only current operations when the menu opens or revalidates. The destination checks
admission again before loading balances, listings or transactions.

Inventory, Wallet and Market are separate private destinations. Each offers a return to account settings. Only admitted
directories appear as links. A prediction needs its exact market address. Without script, explain how to load
the private view and keep the settings link usable. Never include balances or orders in that fallback.

Use the [December 12 directory review](../ref/web/reference-structure.md#outside-references) to keep the
selection visible with its results. Wallet leads with the selected asset's available balance and statement,
with the directory alongside on a wide screen. Phone links jump to the other balances and permitted actions.
Spot pairs the order book with the order form. A selected order, fixed-price receipt or auction opens before
its directory and receives focus. Returning to orders retains the pair and order cursor. Each continuation
moves only its own list and focuses its heading.

A same-address refresh keeps the current reader's work visible while waiting. Recheck a fresh transfer or
withdrawal against the refreshed balance. A changed listing revision requires a new purchase review.
An uncertain command keeps its original operands and key. Denial removes private details and actions together.

`KERNEL_ECONOMY_BOOK_ID` selects the installed book and `KERNEL_ECONOMY_NODE` selects the local native owner. Both
settings are required to bind the wallet, spot and inventory quantity adapters. Inventory items
also require `KERNEL_ECONOMY_MARKET_ITEM_HOME_ID`. Fixed-price market requests require
`KERNEL_ECONOMY_MARKET_ITEM_HOME_ID`, `KERNEL_ECONOMY_MARKET_FEE_ACCOUNT_ID`, `KERNEL_ECONOMY_MARKET_FEE_BPS`
and `KERNEL_ECONOMY_MARKET_POLICY_VERSION`. Native requests lock the current account and direct grant in the same
transaction as protected reads and writes. Both sides of a wallet transfer and of a new market purchase require the
current grant. Provision assets and balances through trusted owner operations in the configured test environment.

The synthetic deposit and withdrawal routes are available only with explicit development settings and the
`wallet:test_funding` client action. The kernel server requires `NODE_ENV=development`, the book and node, and
`KERNEL_ECONOMY_TEST_FUNDING_MODE=test`, `KERNEL_ECONOMY_TEST_FUNDING_ASSET_ID` and
`KERNEL_ECONOMY_TEST_FUNDING_NAMESPACE`. The server omits the routes and their discovery entries without these
bindings, including in production.
The development worker drains only the configured synthetic lane. Prepared intents retain their original attempt and
movement identities across a lost claim. The lane migration admits matching open intents from the prior development
intake, using its retained destination identity. The production worker removes the synthetic schedule and leaves already
queued synthetic work inert.

In development, `GET /v1/economy/test-funding/asset` exposes the configured test asset and its scale under
`wallet:test_funding`. The Wallet shows funding controls when that binding and the current account's operations are
available. It reads available funds separately with `wallet:read`. The reviewed direction, asset and amount stay fixed
across an uncertain response. The client supplies the reviewed asset to the existing intent command, which rejects a
different current binding. A private progress link reopens the account's own intent. Confirmed intents carry the
original journal transaction UUID, including after a reversal. Pending intents do not have a posting receipt.

## Book and wallet

The configured book is the native home of an atomic transaction, its asset accounts, positions and holds. A wallet
belongs to an account and maps to one position per admitted asset. Use exact integer minor units carried as decimal
strings. Denomination and scale are fixed on issuance. Wallet positions have nonnegative posted and held balances,
and a debit checks current availability in the same commit. Issuance uses a named source account. A transfer posts
both legs in the same book and asset. Immutable journal entries, balance changes, hold state and the durable economic
identity commit together. Corrections append linked entries.

`GET /v1/economy/wallets` lists the current account's asset balances under `wallet:read`. Include assets with an
existing wallet position or a positive pending deposit. Return the same posted, held, restricted, pending and available
values as the individual asset view. Page in ascending asset ID with a bounded exclusive continuation. The list
includes a pending-only asset before its first credit and preserves zero positions with statement history.

With `wallet:transfer`, the Wallet resolves one exact current handle through
`GET /v1/economy/transfer-recipient`. It offers only active, explicitly admitted recipients other than the sender.
Wallet transfers, test funding, fixed-price sales and auctions take amounts in the displayed asset units.
Web accepts ungrouped digits with the locale decimal separator and at most the asset scale in fractional
digits. Pad the fraction with zeros, reject zero and overflow, and keep exact signed 64-bit integer strings
through review, retries and dispatch. A change of payment asset clears the price.
The review fixes the selected account ID, asset ID and exact positive integer minor units. Confirmation uses
`POST /v1/economy/wallets/:assetId/transfers`. An uncertain response retains the same operands and command key.
Kernel rechecks both parties' direct grants on submission and replay. A successful result returns the command
operation ID and shared journal transaction UUID. Both participants can open that UUID from their own private
statement, which shows their signed delta. Other accounts cannot open either participant's receipt.

Economic identities scope replay by business operation and authorized initiating principal. The same key and operands
return the same outcome. A semantic change with the same key conflicts. The ledger verifies balanced groups and
amount bounds before committing. Lock affected keys in a consistent order. Provider I/O and foreign owner work run
after the local transaction. Statements paginate by stable account position and translate internal references into an
authorized view. Visibility may lag in derived views, while spend checks read current ledger positions.

The private Web wallet requests at most 12 asset balances and 12 statement entries per page. The asset directory's
`after` and the selected statement's `before` remain independent when either advances or returns to its first page.
Choosing a different asset starts its statement at the beginning. Pagination stays in each section header and
places keyboard focus on the updated section. Storybook's Wallet, Wallet Sparse, Wallet Empty and Wallet Last
Pages use the private route with synthetic responses. The large population contains 241 assets and 257 statement
entries for the selected asset, including varied denominations, long references and a partial final page.

Transfer, Spot settlement and related funding links open one exact Wallet receipt, independent of statement pagination.
`GET /v1/economy/wallets/:assetId/statement/:transactionId` uses the current `wallet:read` admission and returns only
the transaction's entry for that book, asset and wallet owner. The link carries the journal transaction UUID. The
receipt retains the operation ID, including any distinct wallet command ID. Statement rows lead with the
movement and signed change. A timestamp opens occasional reference details. A transfer links directly
to its receipt. If the movement, signed changes, displayed time and available links match on the same
page, a short operation reference distinguishes each row and its links. Keep exact values in selected
receipts, copy actions and exports.

Wallet CSV exports the displayed statement page after a fresh read for the same viewer, asset and statement cursor.
The file contains UTC time, asset ID, scale, signed posted and held minor-unit deltas, and operation ID in statement
order. Operation IDs beginning with `pct:` in the file recover their exact value by percent-decoding the suffix once.

A hold moves value from available to held. Partial capture transfers the captured amount and keeps the remainder
occupied. Final capture releases unused value. Release or expiry frees eligible outstanding value. A durable fill
allocation remains protected until settlement or a fenced abort. Capture, release, expiry and funds checks serialize
at the protected position. Policy-restricted units preserve their restrictions through refunds and transfers.

## Promotions

Economy owns [pricing rules](../services/kernel/src/economy/promotion-contract.ts), whole-unit
[allocation](../services/kernel/src/economy/promotions.ts) and
[redemption counts](../services/kernel/src/economy/storage/promotion-redemption.ts). A seller or
operator defines eligible items. The host resolves ownership, prerequisites and base prices first.
Supply one settlement asset and a distinct key for each line. An owned line at zero can complete
a required set. Only payable targets count toward minimum spend and receive discounts. A set price
applies to that payable subtotal. No rule grants access, creates money or chooses a payout account.

| Policy | Behaviour |
| --- | --- |
| Window | UTC timestamps with milliseconds. Include the start, exclude the end. |
| Seller sale | Reduce each active line by its own percentage in basis points, rounded down. |
| Campaign | Apply a percentage, fixed reduction or set price to eligible lines. Require all targets or allow any subset. Omit the code for automatic eligibility. |
| Selection | Compare combined seller sales with individual automatic campaigns. Use the largest saving, then the lowest ID on a tie. A supplied code must be eligible and at least as good. Never stack discounts. |
| Allocation | Round percentage savings down. Divide savings by line value, then assign remaining units by largest fractional remainder and ascending key. Leave each new order at least one unit. Cap reductions and reject an impossible set price. |
| Limits | Each campaign ID has its own lifetime in a book. Use a fresh ID for a new budget. A checkout counts once toward the total and per-buyer limits, even after a refund. |

Quotes do not reserve uses. At checkout, read the time and counts under the book's transaction
locks, recalculate the reviewed price and record a redemption with the committed orders. A stale
quote needs another review. Failure rolls back the reservation. Retrying a committed command with
its original key returns the same receipt. A price reduction changes the amount charged, so there
is no separate credit to redeem or withdraw.

## Test asset sales

The [Commerce subscription owner](commerce.md#wallet-subscriptions-in-development) can charge and settle
one reviewed test Wallet period in the same transaction. Period-specific member pricing and shop credits
use the ordinary promotion calculator. A credit budget is reduced by committed discounts for its period
and buyer. It has no Wallet transfer, payout or minting operation. A cancellation stops future periods
without reversing the posted period or unrelated orders.

Use the [development asset shop](asset-shop.md) to provision a book and follow a purchase through Wallet.

The [native asset sale ledger](../services/kernel/src/economy/storage/asset-sale.ts) accepts a transferable
test asset in one `test:` book in development or test. Commerce locks the order and supplies its original
buyer, discounted payment, creator shares, fee policy and cumulative refunds. The order change and all transfers use the
same database transaction. A failure rolls back the entire change, including any earlier creator transfers.
A retry uses the original order, refund and recipient identities to recover the same journal transactions.

For example, bind book `test:assets`, asset `points`, node `b`, mode `test`, escrow namespace
`33545f19-18a3-4260-b167-b573aa5d2376` and fee account `cd44a652-06db-4d93-b552-7962ce7c2571`.
The owner supplies two distinct UUIDv4 values. The escrow namespace derives one UUIDv5 wallet per order.
Neither escrow nor fee wallets are routed user accounts. Ordinary wallet requests cannot spend from them.
Keep these bindings fixed while an order is open.

A purchase locks current direct Economy admission for the buyer and each creator and moves the amount paid
into that order's escrow. While pending, a refund checks the buyer's admission and returns at most the
remaining balance to that wallet. A full refund ends the obligation. Settlement checks each creator's
admission and distributes only the unrefunded price. Failed admission leaves funds in escrow.

Deduct the platform fee in basis points, rounding down to a minor unit. Divide the remainder among one to
eight distinct creators whose positive shares total 10,000 basis points. Round each share down and give
the leftover units to the largest fractional remainders, breaking ties by ascending account ID. For example,
a price of 100 units, an 11-unit refund and a 10% fee leave 81 units after the 8-unit fee. A 25% and 75%
split pays 20 and 61 units. Each positive payment supplies its journal UUID for the recipient's private
Wallet statement. Zero shares need no transfer. These wallet credits finish the test sale without creating
a second creator payable or invoking an external payout.

## Points and promotional credit

One immutable programme version owns one asset, an issuance source, enrolled award recipients and an outstanding
supply cap. New versions use new asset identities. Mint and redemption source references name one journaled effect
across versions of the same programme. Redeeming returns the consumed units to the issuer. Transferable point
programmes use the wallet transfer rules. Expiring promotional credit is non-transferable and uses redemption
where the programme permits it. Native time makes expired units unavailable, and a named expiry posting returns
the remaining units to the issuer. Provider funding uses independently issued assets.
The owner worker pages due programmes and wallet accounts. A version leaves the ready queue only after the native
issuer lock proves that no positive wallet balance remains.

The trusted test reward port binds one Incentive action and its original committed source event to an exact
programme issue. The programme, denomination and amount come from the configured Economy owner. New awards
require current direct admission and recipient enrollment in the issue transaction. A trusted replay can recover
the same named posting after admission has changed. Recipient readback checks current admission and reads only
that recipient's receipt. The issue receipt names the wallet statement operation and commits with the journal.
The trusted producer may supply an additional same-transaction trial admission check for a new award.
Receipt reconciliation and recipient readback use their original authority.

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
The native worker schedules bounded spot work for the configured book and node. Market settlement also requires the
configured item home. An old queued job advances work only if its owner binding still matches.
After an accepted spot order commits, Kernel attempts to enqueue matching for that exact order sequence. The worker
rechecks the active matching sequence and advances one bounded step. Enqueue failure or saturation leaves accepted
orders available to the scheduled recovery sweep.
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
[Spot matcher](../services/kernel/src/economy/exchange/order-book.ts) ·
[Native quote and trade reads](../services/kernel/src/economy/storage/spot-store.ts) ·
[Mounted Spot view](../apps/web/src/economy/spot.tsx)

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
path proves the exact generation and funds protections. [Fixed-price composition](../services/kernel/src/composition/economy-market.ts) ·
[Listing and trade state](../services/kernel/src/economy/market/trade.ts)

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
asset. Verify private receipts, exact fees, and conservation by asset. [Auction acceptance](areas/economy.md#timed-item-auction)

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

## Book reconciliation and restore

A native audit reconstructs journal totals, positions, holds, reserved creator payables and pending deposits on one
read-only repeatable-read snapshot. Treat absent books, page-limited scans and mismatches as separate outcomes. An
incomplete audit returns diagnostic findings and a snapshot identity. External clearing reconciliation still uses
independently verified provider statements and watermarks.

The trusted market repair port resumes one named trade within the configured book and item home. It processes a
bounded set of ready, already issued instructions using the same native claims, leases and owner receipts as the
scheduled worker. A retained commit or abort remains authoritative. Work whose lease is still live stays with its
current owner. A trade awaiting a decision continues through the normal decision rules.

`POST /v1/economy/market/trades/:tradeId:repair` is mounted with the configured market owner. It requires the caller's
current direct Economy grant, the `market:repair` client scope and independent `market:repair` authority on Global
Context. Check both grants before reading or replaying a command receipt and apply the same authorization to discovery.
Platform governance can delegate the exact repair action through the existing Global grant controls. Acceptance queues
only the named book, item home and trade in a private work record keyed by its command transaction. The market worker
leases one bounded repair pass and can reclaim an interrupted request after the lease expires. A successful pass
completes that request. The normal market sweep continues subsequent work. An already accepted repair uses the retained
decision and native owner leases.

Run `bun --no-env-file services/kernel/scripts/economy-book-audit.ts --book BOOK` with a read-only database credential
in `ECONOMY_RECONCILIATION_DATABASE_URL`. The command writes one JSON result to standard output. An optional
`--page-limit` accepts 1–2048 pages, and `--timeout-ms` accepts 100–10000 milliseconds. Exit codes are 0 for
consistent or help, 2 for invalid invocation, 3 for absent, 4 for incomplete, 5 for divergent and 6 for unavailable.
Use an explicit PostgreSQL URI. TLS validates the server by default, and disposable local fixtures can use
`sslmode=disable`.

Run `bun services/kernel/scripts/economy-book-restore.ts` to exercise a PostgreSQL custom dump and restore in disposable
databases. The exercise restores an uncertain synthetic withdrawal, an escrowed fixed-price trade and its leased
repair request. It fences the source before resuming the previously accepted operations, then verifies the original
withdrawal identity, repair lease takeover, item delivery, seller proceeds and fee posting.

The [engine and implementation research](research/economy-system-design-codex.md) records the alternatives and pinned
reference source. Engine replacement or deployment separation must preserve the ledger and operating contract.
