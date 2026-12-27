---
title: "Exchange"
description: "Compare orders, executions and settlement in the spot market."
---

Open **Market → Spot** in the private test economy. Select an instrument to see
the assets being exchanged. The base asset is what you buy or sell. The quote asset
expresses the price. Only enabled pairs appear here.

## Read and place an order

Compare the best bid and ask to the most recent settled trade. A resting price shows
what someone is offering. The trade history shows completed exchanges. Either side
of the book can be empty.

When order placement is enabled, check the side, lot size, quantity and limit price.
Review your own orders to distinguish a partial fill from an unfilled remainder.
Cancellation frees only the portion still available to cancel.

## Trace a fill

An accepted order can wait for a match, and a match can await settlement.
**Settled trades** shows each completed record in the order returned, with local time
and its UTC offset. Paging this table keeps the selected order open. Even identical
times, prices and quantities can belong to different records. **Your fills** shows
which matches belong to the selected order.

Once a fill settles, open either asset's [Wallet](wallet.md) statement to follow its
units and fees. If fills look identical, the short references beside the links
distinguish their entries. Select a reference to copy it in full. For a particular numbered
copy, use the [item market](market.md) instead.
