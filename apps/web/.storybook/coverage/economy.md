# Check-in and economy in Storybook

Check participation rewards, private auctions, Wallet access, offers and orders. [Coverage map](README.md)

## Daily check-in

The [installed Check-in contract](../../../../services/kernel/src/incentive/README.md#global-and-realm-check-in)
owns attendance, XP grants and correction disclosure. The routed synthetic stories share the same IDs at
`desktop1280` and `phone390`.

| State | Viewer | CSF export | Story ID |
| --- | --- | --- | --- |
| Eligible for attendance and a separate XP claim | Member with Global XP grant | apps/web/src/stories/account/check-in/check-in.stories.tsx#Eligible | `pages-account-check-in--eligible` |
| Already checked in and claimed | Member with Global XP grant | apps/web/src/stories/account/check-in/check-in.stories.tsx#CheckedIn | `pages-account-check-in--checked-in` |
| Award and both correction reasons | Member with Global XP grant | apps/web/src/stories/account/check-in/check-in.stories.tsx#RecentXpActivity | `pages-account-check-in--recent-xp-activity` |
| Independent Global and Space state | Member with both XP grants | apps/web/src/stories/account/check-in/check-in.stories.tsx#SiteAndSpace | `pages-account-check-in--site-and-space` |
| Attendance and history denied | Signed-in viewer denied in both scopes | apps/web/src/stories/account/check-in/check-in.stories.tsx#Denied | `pages-account-check-in--denied` |
| Space attendance available with its XP gate closed | Member with Global XP grant only | apps/web/src/stories/account/check-in/check-in.stories.tsx#SpaceXpNotGranted | `pages-account-check-in--space-xp-not-granted` |
| Read and attendance request recovery | Member with Global XP grant | apps/web/src/stories/account/check-in/check-in.stories.tsx#Retry | `pages-account-check-in--retry` |
| Start on a sparse Realm page and keep a Global draft | Member with both XP grants | apps/web/src/stories/account/check-in/check-in.stories.tsx#PagedRealmHistory | `pages-account-check-in--paged-realm-history` |

Review the [catalogue picker](../../../../apps/web/src/features/check-in/current.tsx) in `Eligible`, `SiteAndSpace` and the [native visit](../../../../apps/web/tests/native/check-in.host.test.ts).
On the native stack, select a result and claim Global XP. Verify that the Realm refuses the same entry
before publication there. After publication, select it again and confirm the Realm award.

In `PagedRealmHistory`, paging keeps the confirmed Realm and the Global draft. A claim refreshes the selected scope before an
expanded history reads its own evidence. History retry reads only that activity. Return closes the disclosure
and focuses the same scope heading. The story is untested.

## Private fixed-price Item Market

At `/economy/market?panel=items`, compare the seller fixtures at phone and desktop widths.

| Outcome | Story |
| --- | --- |
| Find an item, retry listing and cancel | apps/web/src/stories/commerce/economy/item-seller.stories.tsx#SellerLifecycle |
| Open the sale receipt | apps/web/src/stories/commerce/economy/item-seller.stories.tsx#SellerReceipt |
| Inspect an account without admission | apps/web/src/stories/commerce/economy/item-seller.stories.tsx#SellerDenied |
| Inspect an admitted account without the item | apps/web/src/stories/commerce/economy/item-seller.stories.tsx#SellerItemMissing |

`apps/web/src/stories/commerce/economy/private-economy.stories.tsx#ItemPurchaseReview` mounts the same Item Market
for a buyer. The fixture gives an active listing and a stale expired listing opposite offsets from one visit time.
The play checks the expired listing's unavailable state, then confirms exactly one purchase request for the active
listing and opens its receipt.

See [Storybook for web and UI](../../../../docs/development/storybook.md) for review catalogue rules and the meaning of ledger statuses.

## Private timed item auction

At `/economy/market?panel=auctions`,
`apps/web/src/stories/commerce/economy/item-auctions.stories.tsx#SellerLifecycle` covers finding an owned item, listing it in the zero-fee
points pilot, reopening the exact auction, cancelling before the first bid and reading the custody release.
`apps/web/src/stories/commerce/economy/item-auctions.stories.tsx#SellerCancellationRejected` covers the same pilot when the first valid bid arrives after the seller's read.
`apps/web/src/stories/commerce/economy/item-auctions.stories.tsx#SealedBidReceipt` retains the established buyer story URL and covers interrupted receipt recovery in a separate
scale-two test credit example with a 250 basis point fee.
[Economy capability evidence](../../../../docs/areas/economy.capabilities.md) links the native settlement, mounted permissions and
installed-client checks.

## Private wallet actions

At `/economy/wallet`, `apps/web/src/stories/commerce/economy/wallet-transfer.stories.tsx#SendAndRecoverReceipt`
reviews a transfer, recovers a lost response and opens the debit receipt. `apps/web/src/stories/commerce/economy/wallet-transfer.stories.tsx#ReadIncomingReceipt` opens the
recipient's credit receipt with the wallet read scope. The Wallet funding section is illustrated by
`apps/web/src/stories/commerce/economy/wallet-funding.stories.tsx#DepositReviewAndRetry`, `apps/web/src/stories/commerce/economy/wallet-funding.stories.tsx#ReviewWithdrawal`
and `apps/web/src/stories/commerce/economy/wallet-funding.stories.tsx#ReopenWithdrawalReceipt`. The [Economy capability evidence](../../../../docs/areas/economy.capabilities.md) links the
mounted API and scheduled worker scenarios.

On the same route, `apps/web/src/stories/commerce/economy/wallet-inference.stories.tsx#Usage`
shows synthetic AI requests, held balances and measured charges. Open a timestamp to inspect the
approved maximum, price version and quote ID. `apps/web/src/stories/commerce/economy/wallet-inference.stories.tsx#FindHeldRequest`
follows the next page to a hold under review and returns with the statement position intact.

## Offer detail

Review the price and what the buyer can use before starting checkout. Visitors are signed out.
Buy takes them to sign-in with a return address. The example stops at the decision. Buyers are signed in.
Both detail tables use the same stories at `desktop1280` and `phone390`. These are source examples
for the [private Commerce contract](../../../../docs/areas/commerce.md).

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/offers/$id.tsx | Review price and terms before signing in | Visitor | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#SignedOut |
| apps/web/src/routes/offers/$id.tsx | Review price and terms before buying | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#SignedIn |
| apps/web/src/routes/offers/$id.tsx | Check the fixed edition and inspect amounts | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#MappedFixedEdition |
| apps/web/src/routes/offers/$id.tsx | Check which revisions of one Post are included | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#PostRevisions |
| apps/web/src/routes/offers/$id.tsx | Read a long title before buying | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#LongCjkTitle |
| apps/web/src/routes/offers/$id.tsx | Offer missing or concealed | Visitor | apps/web/src/stories/site-shell/recovery/route-errors.stories.tsx#NotFound |
| apps/web/src/routes/offers/$id.tsx | Withdrawn before review, no terms or retry | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#Delisted |
| apps/web/src/routes/offers/$id.tsx | Platform closed on initial read | Visitor | apps/web/src/stories/site-shell/recovery/route-errors.stories.tsx#Closed |
| apps/web/src/routes/offers/$id.tsx | First read unavailable | Visitor | apps/web/src/stories/site-shell/recovery/route-errors.stories.tsx#Unavailable |
| apps/web/src/routes/offers/$id.tsx | Retry still unavailable | Visitor | apps/web/src/stories/site-shell/recovery/route-errors.stories.tsx#StillUnavailable |
| apps/web/src/routes/offers/$id.tsx | Retry restores a usable offer | Visitor | apps/web/src/stories/site-shell/recovery/route-errors.stories.tsx#SuccessfulRetry |
| apps/web/src/routes/offers/$id.tsx | Price unit unknown, purchase disabled | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#UnknownPriceUnit |
| apps/web/src/routes/offers/$id.tsx | Tax basis unknown, purchase disabled | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#UnknownTaxBasis |
| apps/web/src/routes/offers/$id.tsx | Benefit unknown, purchase disabled | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#UnknownBenefit |
| apps/web/src/routes/offers/$id.tsx | Terms changed, review required | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#TermsChanged |
| apps/web/src/routes/offers/$id.tsx | Offer withdrawn between review and checkout | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#WithdrawnAfterReview |
| apps/web/src/routes/offers/$id.tsx | Checkout interrupted, retry offered | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#KernelUnavailable |
| apps/web/src/routes/offers/$id.tsx | Decide whether to retry after losing the checkout reply | Buyer | apps/web/src/stories/commerce/offers/checkout-recovery.stories.tsx#LostReply |
| apps/web/src/routes/offers/$id.tsx | Retry the original purchase after a newer quote arrives | Same buyer | apps/web/src/stories/commerce/offers/checkout-recovery.stories.tsx#RetrySamePurchase |
| apps/web/src/routes/offers/$id.tsx | Previous buyer’s retry disappears | Another signed-in account | apps/web/src/stories/commerce/offers/checkout-recovery.stories.tsx#ChangedBuyer |
| apps/web/src/routes/offers/$id.tsx | Already owned, open access or order | Buyer | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#AlreadyOwned |
| apps/web/src/routes/offers/$id.tsx | Already owned, no private links disclosed | Buyer without access to either record | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#OwnedWithoutLinks |
| apps/web/src/routes/offers/$id.tsx | Acquisition pending, open existing order | Buyer with order access | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#AcquisitionPending |
| apps/web/src/routes/offers/$id.tsx | Acquisition pending, no order link | Buyer without order access | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#PendingWithoutOrderRead |

Each incomplete offer withholds one of the [required terms](../../src/checkout/benefit.ts). The buyer can
inspect the remaining terms. Buy stays disabled. In `OwnedWithoutLinks`, the simulated
[ownership response](../../src/checkout/offer-recovery.ts) discloses neither private record ID.
The buyer sees the prior purchase confirmed without an option to buy again.

The [offer read](../../../../services/kernel/src/commerce/routes.ts) conceals withdrawn offers with the same
404 as a missing offer. If the seller withdraws it after review, [checkout](../../src/checkout/offer-recovery.ts)
returns `offer_unavailable`. The buyer can still see the terms, with Buy disabled. If checkout rejects
the submitted revision with `offer_revision_conflict`, the buyer must reload and review the terms.

In `LostReply` the [simulated order](../../src/stories/commerce/offers/checkout-reply.ts) exists before
the browser loses the [checkout response](../../src/checkout/start.ts). **Retry same purchase** reuses
the submitted offer, revision and key for that buyer. A newer quote does not replace the original choice.
The handoff opens the same order with payment status unknown and no access. These examples stop before
settlement and use no payment service.

The [shell examples](../../src/stories/site-shell/recovery/route-error-fixture.tsx) exercise the public offer
route. After one failed read the [offer fixture](../../src/kernel/fake/checkout.ts) can return the requested
offer with its price and delivery terms. The visitor can then choose Buy to sign in.

## Order detail

Open the same return address as the buyer or another signed-in person. **Try again** requests a fresh
copy of the order. A `checkout=success` parameter alone proves neither payment nor access.
To start from a list, use apps/web/src/stories/commerce/orders/order-history.stories.tsx#YourOrders.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/orders/$id.tsx | Interrupted return, retry available | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#OrderUnavailable |
| apps/web/src/routes/orders/$id.tsx | Retry restores the same pending order | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#RetryPendingOrder |
| apps/web/src/routes/orders/$id.tsx | Same return address, order concealed | Another signed-in account | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#AnotherBuyer |
| apps/web/src/routes/orders/$id.tsx | Recovered order, payment unknown and no access | Buyer | apps/web/src/stories/commerce/offers/checkout-recovery.stories.tsx#RetrySamePurchase |
| apps/web/src/routes/orders/$id.tsx | Success return, still waiting for payment | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#Pending |
| apps/web/src/routes/orders/$id.tsx | Success return, payment failed | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#FailedAfterReturn |
| apps/web/src/routes/orders/$id.tsx | Canceled return, go back to the offer | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#Canceled |
| apps/web/src/routes/orders/$id.tsx | Payment failed outside a checkout return | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#Failed |
| apps/web/src/routes/orders/$id.tsx | Paid receipt and access record link | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#Paid |
| apps/web/src/routes/orders/$id.tsx | Read recorded charge and tax | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#RecordedCharge |
| apps/web/src/routes/orders/$id.tsx | Paid, access needs another read before use | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#MappedFixedEdition |
| apps/web/src/routes/orders/$id.tsx | Paid, current grant allows opening the edition | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#MappedCurrentUse |
| apps/web/src/routes/orders/$id.tsx | Paid, revoked grant hides the reader | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#MappedRefundedPage |
| apps/web/src/routes/orders/$id.tsx | Status checks stop and offer a refresh | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#ChecksStopped |
| apps/web/src/routes/orders/$id.tsx | Payment confirmed during polling, refresh access before reading | Buyer | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#PaymentConfirmed |

Both examples start with a pending receipt at the same success return address. The
[simulated reads](../../src/stories/commerce/orders/receipt-reads.ts) shorten the polling interval.
[The receipt](../../src/checkout/order-page.tsx) stops after 15 pending status replies and offers **Refresh**.
In `PaymentConfirmed`, the first reply confirms payment. The reader link stays hidden until a fresh
[order and access read](../../src/checkout/order.server.ts) returns active access for the same edition.

Refresh normally reloads the document. In browsers with the Navigation API, the interaction clicks
Refresh and cancels the iframe reload. Storybook reruns the current route loader in place. Without
that API it runs the loader directly. The example ends at the reader link. Content checks access
again when someone follows it.

These signed-in buyer patterns exercise the receipt after loading. They isolate payment and access
states from failures to open the order itself.

| Receipt decision | Pattern |
| --- | --- |
| Expand a long title while access is unavailable | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#LongReceiptUnavailableAccess |
| Wait for an unknown payment result | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#UnknownSettlement |
| Inspect a receipt with unknown historical amounts | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#RecordedMoneyUnavailable |
| Access could not be read | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#AccessUnavailable |
| No access recorded | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#NoEntitlement |
| Refresh access after payment | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#AccessRefresh |
| Request a status check and see it queued | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#ReconciliationQueued |
| Status check unavailable | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#ReconciliationUnavailable |
| Permission changed during the check | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#ReconciliationDenied |
| Retry a lost status check response and see it queued | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#ReconciliationRetry |

[Signed-out order visits](../../src/routes/orders/$id.tsx) redirect to sign-in before the receipt loads.
Neither detail page defines a separate suspended viewer. The individual read or operation decides access.
A missing record has a not-found outcome. An empty history belongs to apps/web/src/stories/commerce/orders/order-history.stories.tsx#FirstPageEmpty.
[Page loading](../../src/shell/pending.tsx) belongs to the shell. Pending payment is an order state.
