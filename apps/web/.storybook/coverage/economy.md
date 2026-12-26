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

The additional source story `pages-account-check-in--paged-realm-history` starts on a sparse Realm page.
Paging keeps the confirmed Realm and the Global draft. A claim refreshes the selected scope before an
expanded history reads its own evidence. History retry reads only that activity. Return closes the disclosure
and focuses the same scope heading. The story is untested.

## Private fixed-price Item Market

`apps/web/src/stories/commerce/economy/item-seller.stories.tsx` mounts the Item Market at `/economy/market?panel=items`.
`SellerLifecycle` covers lookup, listing retry and cancellation. `SellerReceipt` opens a sale receipt.
`SellerDenied` and `SellerItemMissing` cover an account without admission and an admitted account without the item.
All four use test fixtures and run in the phone and desktop story projects.

`apps/web/src/stories/commerce/economy/private-economy.stories.tsx#ItemPurchaseReview` mounts the same Item Market
for a buyer. The fixture gives an active listing and a stale expired listing opposite offsets from one visit time.
The play checks the expired listing's unavailable state, then confirms exactly one purchase request for the active
listing and opens its receipt.

See [Storybook for web and UI](../../../../docs/development/storybook.md) for review catalogue rules and the meaning of ledger statuses.

## Private timed item auction

`apps/web/src/stories/commerce/economy/item-auctions.stories.tsx` mounts the shared Market at
`/economy/market?panel=auctions`. `SellerLifecycle` covers finding an owned item, listing it in the zero-fee
points pilot, reopening the exact auction, cancelling before the first bid and reading the custody release.
`SellerCancellationRejected` covers the same pilot when the first valid bid arrives after the seller's read.
`SealedBidReceipt` retains the established buyer story URL and covers interrupted receipt recovery in a separate
scale-two test credit example with a 250 basis point fee.
[Economy capability evidence](../../../../docs/areas/economy.capabilities.md) links the native settlement, mounted permissions and
installed-client checks.

## Private wallet actions

At `/economy/wallet`, `apps/web/src/stories/commerce/economy/wallet-transfer.stories.tsx#SendAndRecoverReceipt`
reviews a transfer, recovers a lost response and opens the debit receipt. `#ReadIncomingReceipt` opens the
recipient's credit receipt with the wallet read scope. The Wallet funding section is illustrated by
`apps/web/src/stories/commerce/economy/wallet-funding.stories.tsx#DepositReviewAndRetry`, `#ReviewWithdrawal`
and `#ReopenWithdrawalReceipt`. The [Economy capability evidence](../../../../docs/areas/economy.capabilities.md) links the
mounted API and scheduled worker scenarios.

## Offer detail

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/offers/$id.tsx | populated | anonymous | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#SignedOut | missing |
| apps/web/src/routes/offers/$id.tsx | populated | member | apps/web/src/stories/commerce/offers/offer-review.stories.tsx#SignedIn | missing |
| apps/web/src/routes/offers/$id.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/offers/$id.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/offers/$id.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/offers/$id.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/offers/$id.tsx | error | anonymous, member, suspended | missing | missing |

## Order detail

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/orders/$id.tsx | populated | anonymous, suspended | missing | missing |
| apps/web/src/routes/orders/$id.tsx | populated | member | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#Paid | missing |
| apps/web/src/routes/orders/$id.tsx | payment processing | member | apps/web/src/stories/commerce/orders/order-receipt.stories.tsx#Pending | missing |
| apps/web/src/routes/orders/$id.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/orders/$id.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/orders/$id.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/orders/$id.tsx | error | anonymous, member, suspended | missing | missing |
