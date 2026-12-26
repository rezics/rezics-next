# Inventory

[Inventory](products/economy/inventory.md) is the private holder's view of assets whose disposition
REZICS controls. Economy owns custody and quantities. A holder can have a nonmarketable item,
several distinct copies of one release, or units with no associated Subject. A change of holder
affects the inventory of both accounts without moving personal records.

## Authority

| Question | Owner |
| --- | --- |
| Which work or version does this refer to? | Catalogue and the exact release source |
| Which copies do I say I have? | [Library](library-and-collections.md#platform-holdings), including personal imports |
| Who holds this specific issued item, and is it reserved? | [Economy item custody](economy.md#external-funds-and-trading) |
| How many issued units are held or available? | [Economy ledger](economy.md#book-and-wallet) |
| Can I use a benefit now? | [Commerce](commerce.md), Access and the resource owner |
| Can I offer this asset at this price now? | [Market](economy.md#external-funds-and-trading) and the asset owner |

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

Expose Inventory through the [private Economy gate](economy.md#private-admission) and
`inventory:read` on the current account. Neither Market nor Wallet access implies permission to
enumerate inventory. Authorize every page, including continuations, and bind cursors to the
account, operation and configured home or book. Responses stay private and uncached. An unavailable
section, failed read or withdrawn grant must never present stale holdings as current or claim zero
holdings. A new account starts a fresh visit.

Configure the book and node for quantities and the item home for copies. Discover each section
independently. The trusted ledger operation `provisionAsset` takes `inventory: true` for materials.
Item registration accepts a definition ID for related copies. A standalone item defaults to its own ID.

- `GET /v1/economy/inventory/items` (`inventory.items`) seeks by current holder and item ID at the
  configured home. Inspect current-generation reservations and matching fixed-price listings only
  for this bounded page. Read current custody directly so delivery cannot leave a second owner.
- `GET /v1/economy/inventory/balances` (`inventory.balances`) seeks by book, holder and asset ID.
  Keep the page cost bounded even with unrelated positions. Only inventory-classified units
  may appear. Reuse the ledger's arithmetic and restrictions.

The Web visit starts at `/{locale}/economy/inventory`. Choose an item to open the existing
[Market seller](economy.md#read-one-owned-market-item) with its exact ID. A link can never
reserve or sell a copy. Market reads current ownership and checks the expected generation and
reservation on the command. Uncertain writes reuse the original operation and operands.
Refresh Inventory after changing a listing or completing a trade. Quantity links open only
an admitted Wallet statement. The holder cannot edit either kind of balance.

## Scope

Development accounts only. Public activation, real funds and external custody require separate
decisions. Each additional action, including gifting, rental, redemption, consumption or collateral,
needs an explicit asset rule and a supported owner operation before it can be offered.
