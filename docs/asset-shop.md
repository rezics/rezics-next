# Sell and deliver assets with test Wallet units

Commerce owns a buyer's accepted terms, order and permission to download. The
[Economy ledger](economy.md#test-asset-sales) holds, returns and distributes the units in the same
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

## Configure a private development shop

Use a migrated local Kernel database and the normal development Auth and Web hosts. Keep the identities,
book and grants on the same native Economy node. Use separate, active local accounts. Grant each one
direct `gate:economy` access. Give the buyer `gate:purchases` and the primary creator `gate:selling`.
A collaborator can receive their share with Economy access alone.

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

| Job | Actions |
| --- | --- |
| Open Wallet | `wallet:read` |
| Review stock, prices and buyer history | `asset_shop:read` |
| Purchase, retrieve files, accept or refund | `asset_shop:buy`, `asset_shop:download`, `asset_shop:decide` |
| Review primary seller history, set price or visibility, return units | `asset_shop:sales`, `asset_shop:manage`, `asset_shop:credit` |

The [agent example](../examples/assets/SHOP.md) uses the same typed API for all eight operations.
Keep one idempotency key for each reviewed command and retain it across uncertain responses. History
pages contain up to twelve orders. Read the current revision before acting on a sale.

## Approve an offer

Use the [stock generator](../services/kernel/scripts/asset-shop-catalogue.ts) and
[inventory schema](../services/kernel/src/commerce/asset-shop-contract.ts) as the format reference.
The sample product and target IDs are synthetic. An operator checks the right to sell, chooses the exact
asset, file, package or bundle revision, records usage terms and seat limits, pins each file by size
and SHA-256, and names up to eight beneficiaries. The first creator manages the listing. All positive
shares must sum to 10,000 basis points. The creator can change price and visibility only.

Keep the operator directory outside any public web root. Startup reads a manifest up to 256 KiB with
up to 32 offers, at most eight files per offer and 32 MiB per file. Unique stock must fit in 128 MiB.
Files are read into memory by digest and verified before use. Keep one consistent inventory per host
and book. Preserve the book, currency, fee wallet and escrow namespace for its lifetime. Publish a new
offer ID for changed rights or content. Withdraw a listing to stop sales while preserving bought files.
Removing the approval or changing its promised scope prevents delivery and buyer acceptance.

## Review, receive and close an order

The [shared solver](../packages/distribution/README.md) expands up to eight root offers into at most
twelve lines, selects one edition per product and reports cycles. Exact owned offers cost zero.
A shared file digest alone never confers another license. Confirm the quote and terms for all lines.
Checkout rechecks the buyer, stock, sellers, price and ownership. Writes serialize within a test book.
Each new line captures its terms, fee and recipients and moves the price to its own escrow wallet.
A failure rolls back the whole checkout.

Each 256 KiB chunk requires the buyer's current grants, a matching approval and a paid balance on
the order. The client checks the complete digest. Downloading leaves the units held. The buyer can
refund the remainder or settle each order. The primary seller can issue up to sixteen partial or
full credits while held. Full refund closes future delivery. It cannot recall existing copies.
Settlement distributes the balance after credits, closes refunds and preserves download access.
There is no automatic expiry, post-settlement dispute, resale, tax or provider payout workflow.

Installation is a separate decision. Follow the [game pack review](launcher/game-packs.md) with the
delivered file and its pins. For files under an existing provider account use the
[private source reader](../packages/distribution/PRIVATE.md). A shop purchase never signs the buyer
into a third-party service.
