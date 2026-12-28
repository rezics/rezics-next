---
title: "Wallet"
description: "Inspect posted balances, holds and receipts in one account."
---

Choose **Wallet** in the account menu, then select the asset whose statement you
want to inspect. Wallet is a private development product using test units. The page
only shows operations available to your account.

## Read a balance

The posted amount includes confirmed units. Held units already back an obligation.
Restrictions can limit what you may spend. Pending deposits appear separately until
confirmed. Use **Available** for a new transfer. Compare amounts only within the same
unit and scale.

Statement entries show what moved and by how much. A plus sign means an increase.
A held change tracks funds set aside or released. Open the timestamp for details, or
follow the receipt link for a transfer. Select the short reference to copy the full value.

An [Inventory](inventory.md) quantity can have a statement here. Both views follow
the same postings. A receipt for a sale can remain after the item has left your account.

## Follow a transfer

When transfers are enabled, look up the recipient by their exact handle. Enter the amount
in the same units as your balance, without thousands separators. Check the
account, asset and amount before confirming. If the response is interrupted, retry the
same request and inspect its receipt. Starting over can create a second transfer.
Follow a related charge or release from its statement entry to understand a changed balance.

## Check a hosted AI charge

When **Hosted AI usage** is available, open it to see your requests across all wallet assets.
Each row names the task and model. A completed request shows its input and output tokens and
the actual cost. Open the timestamp to compare the approved maximum, price version and quote ID.

**Held** means that the maximum has been set aside. **Held for review** means the outcome is
still uncertain. Keep the quote ID and check the same request again before approving another one.
**No charge** means the hold was released. Use **Next page** to find older requests without
losing your place in the asset statement.
