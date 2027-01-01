# Economy

Economy is a later, private Kernel capability with a PostgreSQL ledger. Marketplace, asset issuance, wallets and
creator settlement use one ledger contract. Commerce owns offers, orders, provider purchase evidence and purchase
entitlements. The [Commerce module map](commerce-modules.md) defines the owner seams for checkout, item custody and
external evidence. The [Economy area](../../areas/economy.md) owns delivery and acceptance.

Read [trading, bidding and settlement](trading.md) for the private market contracts.
For the status of any public journey, check [release scope](../../products/scope.md).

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

Use the [December 12 directory review](../../../ref/web/reference-structure.md#outside-references) to keep the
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
The development worker reads up to 16 due intents from the exact configured synthetic lane each turn. It validates
the native destination before a claim. Prepared intents retain their original attempt and movement identities across
a lost claim. Production leaves synthetic intake inert.

In development, `GET /v1/economy/test-funding/asset` exposes the configured test asset and its scale under
`wallet:test_funding`. The Wallet shows funding controls when that binding and the current account's operations are
available. It reads available funds separately with `wallet:read`. The reviewed direction, asset and amount stay fixed
across an uncertain response. The client supplies the reviewed asset to the existing intent command, which rejects a
different current binding. A private progress link reopens the account's own intent. Confirmed intents carry the
original journal transaction UUID, including after a reversal. Pending intents do not have a posting receipt.
The visible progress panel checks one intent after 5, 10, 15, 30 and 60 seconds at most. It stops on failure,
a different asset, direction, amount or transaction, or a terminal result. The viewer can check again when
automatic checks stop, including for a later reversal. Checking never resubmits the request.

## Native owner work

The [owner worker](../../../services/kernel/src/composition/economy-owner-work.ts) starts only the configured
book operations. Each operation claims its own `economy.owner_page` key, releases that connection, and runs
one bounded page using the original ledger, fill, repair or funding commands. Market and test funding use the
exact configured owner scope. Only the current lease token can advance a cursor. A completed pass becomes
due in ten seconds. A continuation is immediately due. A failed page retries after one second, and a process
loss leaves the page reclaimable after two minutes. Replays use the original native receipts.

Normal startup matches the schedule name, workflow, queue and cron before removing a retired Economy schedule.
Drain mode preserves schedules and starts no Economy pages. These operations create no SDK workflows,
step results or account-bearing continuation payloads. Existing historical copies retain their previous evidence.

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

## Hosted inference

The optional [inference meter](inference.md) reserves an approved maximum in the existing
book. The hosted task owner supplies verified token usage. Wallet shows charges and unresolved holds,
and authorized staff can reconcile a lost response. The meter starts disabled.

## Promotions

Economy owns [pricing rules](../../../services/kernel/src/economy/promotion-contract.ts), whole-unit
[allocation](../../../services/kernel/src/economy/promotions.ts) and
[redemption counts](../../../services/kernel/src/economy/storage/promotion-redemption.ts). A seller or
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

The [native asset sale ledger](../../../services/kernel/src/economy/storage/asset-sale.ts) accepts a transferable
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
The owner worker advances one due programme and up to 32 positive wallets per page. Its programme key preserves
the native expiry timestamp. The last attempted wallet marks its existing enrollment row in the same transaction
as page completion, with at most one marker per book. This lets a restarted worker continue beyond a locked
wallet. Positive wallets skipped during the pass remain due on the next sweep. A version leaves the ready queue
only after the native issuer lock proves that no positive wallet balance remains.

The trusted test reward port binds one Incentive action and its original committed source event to an exact
programme issue. The programme, denomination and amount come from the configured Economy owner. New awards
require current direct admission and recipient enrollment in the issue transaction. A trusted replay can recover
the same named posting after admission has changed. Recipient readback checks current admission and reads only
that recipient's receipt. The issue receipt names the wallet statement operation and commits with the journal.
The trusted producer may supply an additional same-transaction trial admission check for a new award.
Receipt reconciliation and recipient readback use their original authority.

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

The [engine and implementation research](../../research/membership-and-ownership/ledgers.md) records the alternatives and pinned
reference source. Engine replacement or deployment separation must preserve the ledger and operating contract.
