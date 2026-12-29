# Inventory

[Inventory](../../products/economy/inventory.md) is the private holder's view of assets whose disposition
REZICS controls. Economy owns custody and quantities. A holder can have a nonmarketable item,
several distinct copies of one release, or units with no associated Subject. A change of holder
affects the inventory of both accounts without moving personal records.

## Authority

| Question | Owner |
| --- | --- |
| Which work or version does this refer to? | Catalogue and the exact release source |
| Which copies do I say I have? | [Library](../library/copies.md#platform-holdings), including personal imports |
| Who holds this specific issued item, and is it reserved? | [Economy item custody](trading.md#external-funds-and-trading) |
| How many issued units are held or available? | [Economy ledger](README.md#book-and-wallet) |
| Can I use a benefit now? | [Commerce](commerce.md), Access and the resource owner |
| Can I offer this asset at this price now? | [Market](trading.md#external-funds-and-trading) and the asset owner |

A declaration needs no proof. A verified external observation still describes an outside system.
Admit an asset only when its issuer or custodian can prevent double disposal and complete delivery.
Never accept a Library Copy, local install, uploaded receipt, order ID or editable verification flag
as issuance. A purchase can independently deliver an item, grant a benefit, or both. A grant alone
has no item identity. A benefit tied to a transferable item must check its current holder and
generation at use. Selling a copy leaves unrelated benefits intact.

## Holder and asset rules

A unique item keeps a stable item ID within its home. A definition can group several copies.
An issued release retains its package and release identity through transfer. Its issuance evidence
stays with custody. A holder can see the copy and source identifiers without learning other
holders, private eligibility evidence or credentials. An issuer sets marketability.
Inventory admits the holder independently of that flag. A pending sale, auction or delivery can
reserve an otherwise marketable copy. Only a matching live fixed-price listing can be offered for
management. A different reservation remains visible as reserved.

Only the trusted ledger owner can classify an asset as inventory units at definition time.
Money, points and promotional credits stay outside Inventory by default. The same book and
positions serve Wallet statements and Inventory. Display confirmed positive positions, including
fully held quantities. Use exact integer amounts, the asset scale and the ledger's available
quantity. Never infer an asset class from a name, a nonzero balance or transferability.

## Private read and sale

Expose Inventory through the [private Economy gate](README.md#private-admission) and
`inventory:read` on the current account. Neither Market nor Wallet access implies permission to
enumerate inventory. Authorize every page, including continuations, and bind cursors to the
account, operation and configured home or book. Responses stay private and uncached. An unavailable
section, failed read or withdrawn grant must never present stale holdings as current or claim zero
holdings. A new account starts a fresh visit.

Configure the book and node for quantities and the item home for copies. Discover each section
independently. The quantity route supplies the action to Auth even before the book is configured.
It returns an unavailable response without an owner. The item route appears with an item home.
Reading items requires no fee policy. The trusted ledger operation `provisionAsset` takes
`inventory: true` for materials.
Item registration accepts a definition ID for related copies. A standalone item defaults to its own ID.

- `GET /v1/economy/inventory/items` (`inventory.items`) seeks by current holder and item ID at the
  configured home. Inspect current-generation reservations and matching fixed-price listings only
  for this bounded page. Read current custody directly so delivery cannot leave a second owner.
- `GET /v1/economy/inventory/balances` (`inventory.balances`) seeks by book, holder and asset ID.
  Keep the page cost bounded even with unrelated positions. Only inventory-classified units
  may appear. Reuse the ledger's arithmetic and restrictions.

Both reads accept `limit` from 1 to 100 and an optional opaque `cursor`. Use the same limit when
following `next`, which is null at the end. Each request takes a fresh view. A copy delivered between
pages can move behind the cursor. Restart at the first page to reconcile changes. To check cost,
hold the requested page fixed while growing unrelated holders, closed reservations, cash positions
and zero balances. The page should visit at most one extra qualifying row for continuation before
loading its details.

The Web visit starts at `/{locale}/economy/inventory`. Rows lead with the release or definition
and current status. Same-name copies on the page carry short references even when one is
reserved. Selecting a reference copies the full code. Choose a copy to open the
[Market seller](trading.md#read-one-owned-market-item) with its exact ID. The same short reference
follows the choice through price entry and review for a listing or auction. A link can never
reserve or sell a copy. Market reads current ownership and checks the expected generation and
reservation on the command. Uncertain writes reuse the original operation and operands.
Refresh Inventory after changing a listing or completing a trade. Quantity links open only
an admitted Wallet statement. The holder cannot edit either kind of balance.

## Find an issued copy on the current page

A reader with a receipt can know the item ID without knowing its current reservation. In the
[Inventory story](../../../apps/web/src/stories/commerce/economy/inventory.stories.tsx), the third
Northwind copy is reserved. Grouping by status would hide its code and prevent a reader
from matching that copy to the receipt.

[Steam Inventory](https://partner.steamgames.com/doc/api/ISteamInventory#SteamItemDetails_t)
separates an instance handle from the definition, quantity and flags. Its
[lookup by ID](https://partner.steamgames.com/doc/api/ISteamInventory#GetItemsByID) can refresh
known instances. [ERPNext serial numbers](https://docs.frappe.io/erpnext/user/manual/en/serial-no)
identify individual units as stock status changes. In ERPNext v15.50.0 the
[serial record](https://github.com/frappe/erpnext/blob/v15.50.0/erpnext/stock/doctype/serial_no/serial_no.json)
links a unique serial to an item. The
[Serial No Ledger](https://github.com/frappe/erpnext/blob/v15.50.0/erpnext/stock/report/serial_no_ledger/serial_no_ledger.js)
restricts serial choices by item and optionally by warehouse.

REZICS keeps identity independent of status. A holder can start with either a name or a code.
An inventory read grants no access to a custody history or a separate item lookup. Compare only
the rows already returned by the admitted read. Keep the native Market lookup separate for
people who have that permission.

[Inventory](../../../apps/web/src/economy/inventory.tsx) and the [Market chooser](../../../apps/web/src/economy/seller-choice.tsx)
share this comparison. Use the entire page to distinguish same-name codes, including reserved
and bound copies. For inspection, show the full IDs with their current status. Restore the
original order and focus by exact ID. After **Change item**, only focus a copy still present in
the newly admitted chooser page. A navigation hint supplies no row data or authority.

[Web reads](../../../apps/web/src/economy/native.ts) up to 12 items per page. Grouping by name takes one pass.
Each short code compares at most 12 IDs of up to 64 characters. Searching revisits at most those
same rows. The query stays in the open comparison. A miss says nothing about later pages.
Use the two Fog copies on the second story page to check that **Show in list** returns to the
matching ID when only the middle differs.

## Scope

Development accounts only. Public activation, real funds and external custody require separate
decisions. Each additional action, including gifting, rental, redemption, consumption or collateral,
needs an explicit asset rule and a supported owner operation before it can be offered.

## Try the handoff in development

Use a migrated development database with the account and Global partitions active on the same
node. Choose a dedicated test book and item home. For example, set the following in the
development environment for Kernel and the [local operator command](../../../services/kernel/scripts/inventory-demo.ts).

```dotenv
NODE_ENV=development
KERNEL_ECONOMY_BOOK_ID=test:inventory
KERNEL_ECONOMY_MARKET_ITEM_HOME_ID=test:inventory-items
KERNEL_ECONOMY_NODE=b
```

Give the test account direct [Economy admission](README.md#private-admission) and register
`inventory:read` for its client. Restart the stack with the mounted actions and refresh the session.
With the same development database connection, run from `services/kernel` using the account UUID.

```sh
bun scripts/inventory-demo.ts "$HOLDER"
```

Open Inventory from the account menu. Two Northwind copies permit sale. The third stays visible
with a sale restriction. Quantities shows 500 Iron-ore units. An account with `wallet:read` can
inspect the same posting in Wallet and see the separate 1,000 test points. Neither directory
requires a Library entry. The command grants no access and reuses the initial issuance identities.

To exercise delivery, configure the [fixed-price market](README.md#private-admission) on the same
home and book. Use a dedicated fee account distinct from both traders. A sample test policy follows.

```dotenv
KERNEL_ECONOMY_MARKET_FEE_ACCOUNT_ID=cd44a652-06db-4d93-b552-7962ce7c2571
KERNEL_ECONOMY_MARKET_FEE_BPS=500
KERNEL_ECONOMY_MARKET_POLICY_VERSION=1
```

Run the settlement worker with the same node, book and item home. Give both clients `market:read`,
the seller `market:list` and `market:cancel`, and the buyer `market:buy`. Admit the second account
and run the opening command with its UUID. Choose one saleable copy, offer it for 500 units of
`points`, then check the reservation. The buyer can take the offer from Market.

After settlement the buyer holds the same item ID. A seller who started with 1,000 points receives
475 more. The buyer has 500 left and the test fee account receives 25. Repeating the original
seller's opening command cannot put the copy back or pay either account again. The other copies
and both personal libraries remain independent.
