# Sell and deliver assets with test Wallet units

Commerce owns a buyer's accepted terms, order and permission to download. The
[Economy ledger](README.md#test-asset-sales) holds, returns and distributes the units in the same
PostgreSQL transaction. Catalogue supplies reusable product and revision identities. An index entry,
a public mirror and a private repository login each convey different information. Only the approved
shop offer determines which files and rights the buyer receives here.

The shop is closed by default. It mounts only on a configured development host. It uses a private
`test:` book and has no external payment or withdrawal path. Leave it unconfigured for first-public
work. [Commerce release policy](commerce.md#system-boundary-and-release-status) still applies.

## Run a self-contained example

Install workspace dependencies and have Docker and the Kernel's dbmate available. From the checkout root,
choose a new output directory for each run.

```sh
mkdir -p .temp
cd services/kernel
NODE_ENV=development bun scripts/asset-shop.ts --demo --output ../../.temp/asset-shop-demo
```

The command creates and migrates disposable PostgreSQL storage, provisions synthetic accounts and grants,
calls the native shop and ledger directly and removes the database. It does not start a website or contact
a payment provider. Inspect `inventory/store.json`, the digest-named stock files, the buyer's `delivery/`
and `receipts.json`. The receipt includes private views before and after the decisions.

| Offer | Units | Delivery and rights |
| --- | ---: | --- |
| `quay-chime` | 80 | WAV under personal terms |
| `quay-pro` | 300 | Same recording under a separate studio license |
| `quay-locale` | 120 | Factorio locale ZIP |
| `festival-kit` | 200 | SVG and credits, requires the personal sound and locale offers |

The buyer starts with 1,000 points and buys the sound for 80. The kit quote charges 320 because the
buyer already holds the required sound license. All four files arrive before the buyer decides. The
seller credits 20 on the locale order and the buyer refunds the sound for 80. The other two orders
settle for a combined 300. The sample fee takes 30 and the 70/30 creator split pays 189 and 81.
The buyer has 700. Each prerequisite has its own terms and refund decision. The refunded sound loses
download access even though the separate kit order remains valid.

The refund confirmation and returned receipt link back to affected owned offers in the current
catalogue. Select **Check requirements** on the retained kit to quote it again. Existing licences
stay at zero and shared dependencies appear once. A previous promotion can be exhausted. For
example, the locale in a 360-unit kit with a 10% discount refunds 108 and costs 120 to replace at
list price. The buyer must accept fresh terms before checkout. A zero total needs no purchase.
This checks licences only. It makes no claim about installed files or whether a game can start.

### Try a creator submission and two discounts

From `services/kernel`, run the campaign variant in another new directory.

```sh
NODE_ENV=development bun scripts/asset-shop.ts --demo --campaign --output ../../.temp/asset-native-demo
```

The primary creator proposes a studio release. Both creators accept the terms. The local reviewer
exports `approved/` and the seller starts a 20% sale. The default submission uses `studio-bells.wav`.
To use your own test material, repeat `--creator-file "$FILE"` with up to eight distinct local files
of at most 32 MiB each. Choose unique simple names outside the other offers' filenames. Use only
material you control. The demonstration assigns synthetic studio terms.

| Buyer action | Change | Balance |
| --- | ---: | ---: |
| Buy the personal chime | −80 | 920 |
| Buy the kit with `QUAY10` on the two remaining licenses | −288 | 632 |
| Buy the studio release on sale | −80 | 552 |
| Receive a partial locale credit | +20 | 572 |
| Refund the personal chime | +80 | 652 |

The retained 348 points pay 34 in fees and 219 and 95 to the two creators, rounded per order.
Inspect `submission`, `cart`, `sale`, `receipt` and `balances` in the report. Use the
[project commands](../../../packages/distribution/PROJECT.md) to see which purchases still cover an intended use.

### Try a subscription and a permanent claim

From `services/kernel`, use a separate disposable shop.

```sh
NODE_ENV=development bun scripts/asset-shop.ts --demo --subscription --output ../../.temp/asset-membership
```

The buyer approves the 55-point monthly plan with renewal enabled. An exact retry returns the
same subscription. Two personal releases download under the paid month. The buyer spends the
single permanent claim on the chime, then buys the festival kit. The chime now costs zero as a
prerequisite. The locale costs 120 for a separate permanent purchase. A 25-point member credit
beats the 20-point percentage saving on the 200-point kit. The total is 295. The buyer settles
those orders, stops renewal and retains access for the rest of the paid month. Inspect
`receipts.json` for the original agreement, claim, cart, final subscription state and balances.
The buyer keeps 650 points. The creators receive 222 and 94, and the platform receives 34.

## Configure a private development shop

Use a migrated local Kernel database and the normal development Auth and Web hosts. Keep the identities,
book and grants on the same native Economy node. Use separate, active local accounts. Grant each one
direct `gate:economy` access. Give the buyer `gate:purchases` and the primary creator `gate:selling`.
A collaborator can receive their share with Economy access alone. Each participant who reviews
or signs a proposal also needs `gate:selling`.

1. From `services/kernel`, generate stock in a new private directory. Supply routed account IDs from
   that database. Omit `--partner "$PARTNER"` to pay one creator the full proceeds.
2. Add the settings below to the local Kernel development environment read by both Kernel and Auth
   (`services/kernel/.env` for the development stack). Use the absolute stock path printed by the
   command and the node that owns the test accounts' partitions. The examples use node `b`.
3. With those settings and the local `DATABASE_URL`, give the sample buyer 1,000 test points. The
   operator command is idempotent per account and book. Keep credentials in the primary checkout's
   `.temp/.vault/` and out of the inventory and command arguments.

```sh
NODE_ENV=development bun scripts/asset-shop.ts --seller "$SELLER" --partner "$PARTNER" --output ../../.temp/asset-stock
```

```dotenv
NODE_ENV=development
KERNEL_ECONOMY_BOOK_ID=test:quay
KERNEL_ECONOMY_NODE=b
KERNEL_TEST_ASSET_SHOP=/absolute/path/to/.temp/asset-stock
```

```sh
bun scripts/asset-shop-fund.ts "$BUYER"
```

Restart the development stack with the updated mounted action catalogue and refresh the sign-in.
Open Wallet at `/economy/wallet#wallet-shop` in the selected locale. The shop appears for admitted
accounts. Website scope registration follows the mounted actions. For a separate client request
only the actions needed by the caller.

Admitted buyers can follow a global Catalogue Subject into Wallet. The
`shopSubject` query matches the exact product or target UUID. A shared title or file is
insufficient. Configure approved offers with actual Subject IDs to see those matches. Inventory
stays private and the link does not place an order. A Library offer link also carries the exact
target, `shopOffer` and `shopStamp`. Wallet checks that target and offer against its fresh buyer
read. A changed stamp calls for a new review. Other licences appear only on explicit comparison.

| Job | Actions |
| --- | --- |
| Open Wallet | `wallet:read` |
| Review stock, prices and buyer history | `asset_shop:read` |
| Review plans and paid periods, manage subscriptions and claim benefits, download included files | `asset_shop:read`, `asset_shop:subscribe`, `asset_shop:download` |
| Purchase, retrieve files, accept or refund | `asset_shop:buy`, `asset_shop:download`, `asset_shop:decide` |
| Review primary seller history, set price or visibility, return units | `asset_shop:sales`, `asset_shop:manage`, `asset_shop:credit` |
| Review, submit, upload, approve a share or withdraw a proposal | `asset_shop:publish` |

The [agent example](../../../examples/assets/SHOP.md) uses the same typed API as Wallet.
Keep one idempotency key for each reviewed command and retain it across uncertain responses. History
pages contain up to twelve orders. Read the current revision before acting on a sale.

## Approve an offer

Use the [stock generator](../../../services/kernel/scripts/asset-shop-catalogue.ts) and
[inventory schema](../../../services/kernel/src/commerce/asset-shop-contract.ts) as the format reference.
The sample product and target IDs are synthetic. An operator checks the right to sell, chooses the exact
asset, file, package or bundle revision, records usage terms and seat limits, pins each file by size
and SHA-256, and names up to eight beneficiaries. The first creator manages the listing. All positive
shares must sum to 10,000 basis points. The primary creator manages the price, sale schedule and visibility.

The Web shop reads the configured payment asset through the admitted Wallet to get its scale,
including assets on other balance pages. Price, refund and review fields use that scale. For a
creator proposal, find the product and release by title, link or full ID. Choose both entries
and check the type and year on the review. The current account comes first. Look up to seven
additional creators by handle or account ID and verify each account before allocating a share.
Web converts the percentage shares to exact basis points. Names
and display amounts are presentation data. The proposal and retries keep the approved identifiers,
integer amounts, shares and evidence.

### Review a creator proposal

1. In Wallet or through the [submission commands](../../../examples/assets/SHOP.md#submit-and-sign-a-release),
   the primary creator submits an inactive offer under a fresh UUIDv4. The stamp binds the entire
   proposal, book, unit, fee and settlement accounts. Use a fresh ID for revisions. The primary
   seller can keep up to 16 open proposals totaling 4 GiB of declared bytes.
2. Upload the pinned files in 256 KiB chunks. Retry identical bytes at the same offset. Each
   beneficiary reviews the usage terms, participants, shares, initial price, fee and the primary
   seller's discretion to change pricing. Each collaborator consents to that stamp. A ready draft
   has all bytes and approvals. The operator still verifies the bytes and authority to sell.
3. From `services/kernel` on the configured development host, list up to 100 ready proposals by stable submission ID.
   Review the selected ID, creator identities, dependencies, licenses, release and destination.
   Export to a new private path and inspect its contents before enabling it.

```sh
bun scripts/asset-shop-review.ts
bun scripts/asset-shop-review.ts --queue ready --after "$NEXT"
bun scripts/asset-shop-review.ts --queue incomplete
bun scripts/asset-shop-review.ts --queue changes
bun scripts/asset-shop-review.ts --queue approved
bun scripts/asset-shop-review.ts --submission "$UUID" --stamp "$STAMP" --changes "Include the attribution line."
bun scripts/asset-shop-review.ts --submission "$UUID" --stamp "$STAMP" --output "$NEW_STOCK"
```

Each queue has its own continuation. Reuse its `next` with the same queue until null.
Restart the scan for newly eligible IDs. Change requests are visible to all creators. Use one
short, non-sensitive reason. A reviewed submission cannot receive uploads or change decisions.
In Wallet, choose **Prepare a revision** on the returned proposal. Verify the carried fields,
select the files again and collect new consent. A fresh proposal links to its predecessor
and consumes its own quota. Only one open replacement can refer to a given predecessor.

The exporter verifies all consents, lengths and file digests. It copies the current stock and adds
one **inactive** offer. Point `KERNEL_TEST_ASSET_SHOP` at the reviewed directory, restart the host
and let the primary seller activate the listing. Approve the next submission against that current
stock. Withdrawal closes the draft to uploads and review and frees the seller's open proposal quota.
The test store retains the staged bytes with no automatic deletion date. Use synthetic material.
Previously exported stock and orders stay independent. Disable a listing separately to stop new purchases.

### Keep inventory available

Keep the operator directory outside any public web root. Startup reads a manifest up to 256 KiB with
up to 32 offers, at most eight files per offer and 2 GiB per file. Unique stock must fit in 32 GiB.
The host verifies every file at startup, caches at most 8 MiB of payloads and checks disk-backed
chunks against their original hashes on each read. Keep one consistent inventory per host
and book. Preserve the book, currency, fee wallet and escrow namespace for its lifetime. Publish a new
offer ID for changed rights or content. Withdraw a listing to stop sales while preserving bought files.
Removing the approval or changing its promised scope prevents delivery and buyer acceptance.

## Apply a promotion

Schedule a seller sale in Wallet or with `listing`. Operators can configure up to 64
[Economy campaigns](README.md#promotions) in the inventory's `promotions` array. Omit `code`
for an automatic campaign. The sample stock has three optional codes, each usable once per buyer.

| Code | Selection | Benefit |
| --- | --- | --- |
| `QUAY10` | Festival kit, locale and personal chime together | 10% off the payable items, 100 checkouts in total |
| `LIGHTS` | The same complete selection | Set the payable subtotal to 300 when that saves units |
| `SOUND20` | Personal or studio chime, at least 80 payable units | 20 units off |

Buyers review the original subtotal, savings, net amount and terms. Resubmit the exact code at
checkout. When a code is invalid, exhausted or worse than the automatic discount, get a fresh
quote without it. A returned order never replenishes the campaign budget.

### Compare market proposals and reconcile sales

From `services/kernel`, compare up to eight independently authored test definitions offline.
Each named directory must contain its own private `store.json` with the intended unit, prices
and campaigns. Use the same release, files, licence and dependencies in every definition.
Each price is expressed in that definition's minor units.

```sh
bun scripts/asset-shop-pricing.ts --market TW="$TW_STOCK" --market DE="$DE_STOCK" \
  --id festival-kit --code QUAY10 --return quay-locale --at 2027-01-01T00:00:00.000Z
```

The preview uses the native package and promotion rules. Repeat `--owned OFFER` for existing
licences and `--sale OFFER,BASIS_POINTS,UTC_START,UTC_END` to simulate scheduled prices.
Use millisecond UTC timestamps. The initial buyer has unused campaign limits and no membership.
A simulated full line return reports the paid units and requotes the original selection without
a code, preserving the remaining licences and campaign use. An invalid code or conflicting
selection blocks the comparison. The output omits a checkout token.

The labels have no authority to route buyers or infer residence. A configured shop still settles
in exactly one unit. No conversion, FX rate or campaign capacity is reserved by the preview.
For actual seller orders, open **Sales on this page** or read the CLI `sales` page summary.
Check list price less discount against paid units, then subtract refunds to reconcile the fee and
creator proceeds. Check settled shares against each order's own Wallet payouts. Held shares are
projections. Only sales on the current page are included. Paid membership periods are separate.

## Manage subscriptions

Open **Subscriptions** in the Wallet shop or use the [typed commands](../../../examples/assets/SHOP.md#subscribe-and-claim-a-release).
Read the plan terms, price, cadence, included licenses and files. A single period is the default.
Authorize future Wallet charges separately. The purchase settles to the listed beneficiaries
immediately with no refund window. The receipt link opens the buyer's Wallet statement. A paid
period may be used from its start up to its exclusive end. Stop renewal at any time before the
next debit. This preserves the paid period and every independent grant.

An operator can approve up to eight `plans` in the [stock manifest](../../../services/kernel/scripts/asset-shop-catalogue.ts).
Use one to eight independently usable offers in `access` and a common ordered creator split across
the entire plan. Set `keep` to the number of included releases a member may permanently claim per
paid period. Each claim chooses one exact offer under its captured license. A temporary download
does not use a claim, create a Library holding or cover a permanent purchase prerequisite. A claim
covers that exact prerequisite and remains downloadable through the subscription after expiry
while the file and rights are still approved. Changes to an included release need fresh terms.

Use `discountTargets` with `discountBps`, `credits` or both for preferential pricing.
Give the operator's own campaign IDs a prefix other than `member-`. Eligible member savings enter
the ordinary Economy promotion comparison. Shop credits are a nontransferable discount budget in
the book's unit. They cannot fund the subscription. Unused credits and unclaimed slots expire
at the period boundary. Each settled renewal starts a fresh allowance. The annual studio example
offers five seats only during its paid term.

### Process due renewals

A member can pay for a due renewal from Wallet. To process prior authorizations in a batch,
run the following on the configured private development host from `services/kernel`.

```sh
bun scripts/asset-shop-renew.ts
bun scripts/asset-shop-renew.ts --execute
```

The first command reports up to 32 due IDs without charging. Supply `--after "$NEXT"` when a page
has a continuation. The second command processes the then-current due page. It rechecks buyer
and creator admission, consent, terms, funds, revision and period under the shop lock. Run it
periodically in the test environment if automatic processing is desired. No scheduler is installed.
Review failed rows (exit code 2), refresh the subscription and retry the scan. Different attempts
for a paid period cannot charge again. An elapsed unpaid period has no access. After missing an
entire period the buyer must enroll again. A changed or withdrawn plan blocks renewal under the
old terms. An existing buyer can stop renewal even after the plan is withdrawn.

## Find a buyer's licence

In the private Wallet shop, a buyer can have a refunded order and a later purchase of the
same offer. A different licence for the same file may come from a subscription claim.
Compare the release, licence name and seat count before opening **Licence and files**.
In **Subscriptions**, read the start and end with the period status. A release marked
**Kept after expiry** has its own claim. **Paid period only** describes that plan's
coverage of the release. Neither label determines whether a file can be delivered now.

**Open listings** resolves current delivery separately from order and subscription history.
Each buyer offer can identify the current held or settled order, a retained claim with its original
period payment, or temporary access and its end time, in that order of preference. A temporary
benefit permits delivery until expiry. A permanent licence is still separately priced. A source
reference only locates the payment and file request. Each chunk still requires current admission,
an exact licence match and an active right. No seller response includes buyer delivery references.

The listing also shows matching orders from the loaded page. Compare each order's
status, date, reference and captured terms with the current offer. Closing the disclosure
keeps the listing search and selections in place. **My purchases** also finds orders
by title, version, licence, file, offer code, catalogue reference, order or transaction ID.
Paste a complete order ID to open **Order details** across all pages. A listing with current
order access also links directly to this view. This buyer-only read checks the account and
returns up to one order, including a returned purchase, independently of the catalogue.
Other filter text applies to one page at a time. An empty result says nothing about older pages.

The [Wallet caller](../../../apps/web/src/economy/current.tsx) mounts the
[shop](../../../apps/web/src/economy/asset-shop-view.tsx) only with admission.
The [buyer read](../../../services/kernel/src/commerce/asset-shop.ts) returns up to 32 offers
and 12 orders. Compare offer code, product and target together within that result.
A shared title or digest cannot substitute for this match. The match locates history
and makes no assertion that the captured licence is unchanged. Keep refunded records
and use each order's own transaction sequence. The separate
[subscription read](../../../services/kernel/src/commerce/asset-subscriptions.ts) supplies
up to four subscriptions per page and eight releases per plan. Use its claim list
independently of period status and file permissions. Ownership can include a claim
with no matching order. All comparison work stays on the loaded records.

### Reference decisions

[itch.io's purchase guide](https://itch.io/docs/buying/already-bought) describes
a transaction-specific page containing the associated downloads and a way back from
the account library. [WooCommerce's customer account guide](https://woocommerce.com/document/the-my-account-page/)
separates order history from downloadable items. In WooCommerce 9.8.5 the
[orders template](https://github.com/woocommerce/woocommerce/blob/9.8.5/plugins/woocommerce/templates/myaccount/orders.php)
links the number to that order and presents its date and status. The
[download rows](https://github.com/woocommerce/woocommerce/blob/9.8.5/plugins/woocommerce/templates/order/order-downloads.php)
use each download's expiry and file link. The [Subscriptions FAQ](https://woocommerce.com/document/subscriptions/faq/)
ties downloads to an active or pending-cancellation subscription and explains that a
separate file expiry can cut access short.

Our choice is to keep the receipt beside the exact listing and the period beside
the included licences. A public recovery link would bypass the intended private visit.
A single expiry per file would conflate a temporary licence with a separate claim.
The references cover documented behaviour and source only. The
[Web example](../../../apps/web/src/stories/commerce/economy/shop-records.stories.tsx)
uses synthetic reads with all command and file capabilities disabled.

## Evaluate proposed gift and household rules

The development shop currently grants no gifts or household access. The operator can compare
hypothetical outcomes without involving accounts, messaging, money, saves or file delivery.
Neither a personal [loan](../library/loans.md) nor a workspace seat supplies such rights.
From `services/kernel`, identify a test offer and its benefit fingerprint first.

```sh
bun scripts/asset-shop-sharing.ts --stock "$DIRECTORY" --id quay-chime
bun scripts/asset-shop-sharing.ts --stock "$DIRECTORY" --id quay-chime --scenario "$SCENARIO"
```

Prepare a private JSON file with that `offer`, its `benefit`, a proposed `eligible` boolean and
one scenario from the [preview contract](../../../services/kernel/src/commerce/asset-sharing-preview.ts).
Use synthetic values only.

- For `kind: "gift"`, supply `recipientEligible`, `recipientAlreadyOwns`, an exclusive
  `expiresAt` and ordered `events` with integer `at` and `action`. Try `accept`, `decline`,
  `refund` or `inspect`. Refund models an already returned payment before acceptance. It
  never initiates a refund. A completed gift cannot answer another pending-gift action.
- For `kind: "household"`, supply `concurrentCopies` and synthetic `members` with `child`
  and `guardianAllows` flags. Each event has a zero-based `member` and a `start`, `stop`,
  `block` or `leave` action. Compare one busy copy, a blocked child and a departing member.
  A member keeps a distinct simulated save slot after releasing a session.

The preview never creates an invitation, membership, managed save or right. Active rules for
eligible releases, recipients, age and consent checks, expiry, concurrency, refunds and
revocation require a separate product decision.

## Get order support

**My purchases** → **Order support** keeps one case on the exact order. Choose a missing
file, launch issue or refund question. The optional delivery method defaults to private. No logs
or paths are collected. The development operator sees the captured offer and release, payment
and return amounts, and whether delivery was eligible at the time of the request. This says
nothing about successful download or installation. Sellers do not receive buyer support details.

A pending case rejects another submission. A reply can ask for details or answer the question.
Follow up on the same receipt to provide an updated category or delivery method, or request
another review. The case shows the latest request and last reply. Use the current order revision
after each change. A refund, credit or settlement is still a separate explicit decision. Support
does not extend refund eligibility, guarantee a response time or automatically close a late case.

On the provisioned development host from `services/kernel`, list at most 50 cases at a time.
Continue with `--after "$NEXT"` for the same status. Read each response again before changing
it. Use a short non-sensitive reply suitable for the buyer. There is no external delivery.

```sh
bun scripts/asset-shop-support.ts --status pending
bun scripts/asset-shop-support.ts --order "$ORDER" --revision "$REV" --status details --reply "Which delivery method did you use?"
bun scripts/asset-shop-support.ts --order "$ORDER" --revision "$REV" --status answered --reply "The file is available again. Retry from the order."
```

## Review, receive and close an order

The [shared solver](../../../packages/distribution/README.md) expands up to eight root offers into at most
twelve lines, selects one edition per product and reports cycles. Exact owned offers cost zero.
A shared file digest alone never confers another license. Confirm the quote and terms for all lines.
Checkout rechecks the buyer, stock, sellers, price and ownership. Writes serialize within a test book.
Each new line captures its terms, fee and recipients and moves the discounted payment to its own escrow wallet.
A failure rolls back the whole checkout.

Each 256 KiB chunk requires the buyer's current grants, a matching approval and a paid balance on
the order. The client checks the complete digest. Wallet downloads up to 32 MiB per file and
previews supported images, models and audio from verified order bytes. For larger files or resumed
downloads use the [CLI](../../../examples/assets/SHOP.md#download-before-deciding). Downloading leaves the units held. The buyer can
refund the remainder or settle each order. The primary seller can issue up to sixteen partial or
full credits while held. Full refund closes future delivery. It cannot recall existing copies.
Settlement distributes the balance after credits, closes refunds and preserves download access.
There is no automatic expiry, post-settlement dispute, resale, tax or provider payout workflow.

Installation is a separate decision. Follow the [game pack review](../launcher/game-packs.md) with the
delivered file and its pins. For files under an existing provider account use the
[private source reader](../../../packages/distribution/PRIVATE.md). A shop purchase never signs the buyer
into a third-party service.
