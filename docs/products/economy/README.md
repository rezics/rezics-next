# Commerce and economy

Commerce and Economy are [closed by default](../scope.md#public-systems). These entries describe
private or development workflows. Personal Library can keep a copy independently of checkout.

| Product or task | What the participant needs to establish | Decision or limit |
| --- | --- | --- |
| [Shop](shop.md) | Compare an offer, terms, dependencies and final price before accepting. | [Test Wallet purchases](../../capabilities/economy/asset-shop.md) are development operations. |
| [Orders and entitlements](orders.md) | Recover a receipt, check delivery or find out whether access still applies. | [Commerce](../../capabilities/economy/commerce.md) decides current entitlement. A saved copy cannot grant a download. |
| [Subscriptions](subscriptions.md) | Distinguish a period of access from a permanent claim and check renewals. | [Subscription handling](../../capabilities/economy/asset-shop.md#manage-subscriptions) covers the test shop. |
| [Creator sales and statements](creator-sales.md) | Propose an offer, check a co-creator split, trace a refund or review earnings. | [Offer approval](../../capabilities/economy/asset-shop.md#approve-an-offer) and payout eligibility are separate decisions. |
| [Inventory](inventory.md) | Identify an issued item, quantity, reservation or transferable copy. | [Inventory rules](../../capabilities/economy/inventory.md) determine what this holder can dispose of. |
| [Market](market.md) | List a specific item, buy one or cancel an outstanding listing. | [Trading](../../capabilities/economy/trading.md) retains the order, delivery and settlement evidence. |
| [Wallet](wallet.md) | Review balances, holds, transfers and receipts for a single account. | Check the [ledger owner](../../capabilities/economy/README.md) before interpreting a visible balance. |
| [Exchange](exchange.md) | Inspect spot orders, fills and settlement. | A submitted order can remain open. [Trade records](../../capabilities/economy/trading.md) identify executions. |
| [Prediction markets](predictions.md) | Review a question, positions and the resolution of a test market. | Check the [private economy](../../areas/economy.md) and its access conditions. |
| [Giveaways](../../../apps/web/src/routes/economy/giveaways.tsx) | Inspect a distribution and participation options. | The route remains subject to [economy admission](../../capabilities/economy/README.md). |
| [Hosted inference](../../capabilities/economy/inference.md) | Review a maximum charge and inspect metered use. | [Model assistance](../../capabilities/knowledge/ai.md) grants no implicit authority to spend. |

[Asset trade example](../guides/trade.md) · [Commerce acceptance](../../areas/commerce.md) ·
[Programmatic entry points](../../architecture/agent-native.md#web-and-kernel)
