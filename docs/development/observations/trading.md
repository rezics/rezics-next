# Earlier results for private trading and auctions

[Earlier acceptance results](../continuous-improvement.md)

Read each observation against its named revision and environment. Check [current release scope](../../scope.md) before relying on an earlier result.

## CI-ECON-01 · Follow a private timed auction as seller · verified

The shared Market seller journey landed in `23e3f0f0eb58f`. The contract-shaped fixture at `422ffe840c91a`
supports manual replay of the zero-fee points pilot. The seller finds an owned item, publishes it, reopens the
same auction, and reads the pending and released custody states after cancellation. The first-bid scenario rejects
a stale cancellation, keeps the auction open, and keeps the bid sealed.
[Public Storybook publication](https://github.com/rezics/rezics-next/actions/runs/47015648458) passed built-in play
and independent keyboard and touch replays for both seller stories at 1280 and 390 pixels.
[Seller lifecycle](https://storybook.rezics.com/?path=/story/pages-economy-item-auctions--seller-lifecycle) ·
[Cancellation refusal](https://storybook.rezics.com/?path=/story/pages-economy-item-auctions--seller-cancellation-rejected) ·
[Retained 250 bps buyer example](https://storybook.rezics.com/?path=/story/pages-economy-item-auctions--sealed-bid-receipt)

## CI-ECON-02 · Find the granted wallet from the ordinary account menu · verified

Economy and Web own the missing entry from the signed-in shell. Use the existing current-account Economy
operations to disclose a destination without reading wallet balances or trades from the shell. Qualify desktop
and phone. An ungranted, signed-out or revoked reader gets no entry or account data. The direct route keeps
its existing authority and the test points contract.
Source `9bc7717b02ca` mounts the capability read only while the signed-in menu is open. Its installed witness
checks the ordinary desktop and phone menu, current destination and grant withdrawal.
Managed B passed the expanded Wallet statement case with 20 assertions on
`c42a2c5ef7dc`. The admitted reader reached the exact test asset from Home at both widths. The menu read
operations only before navigation. Anonymous, ordinary signed-in and revoked viewers had no Economy entry.

## CI-ECON-03 · Review a fixed-price listing before and after expiry · routed verified

Fixed-price Market owns the public Storybook fixture that pairs a fixed past expiry with a confirmable mock
purchase. The active listing should have a verifiable future expiry. The separate expired state should explain
unavailability and issue no purchase command. Keep native timestamp, generation and permission checks.
Source `b351164ab0292` anchors display time to the Web listings read, keeps an original purchase retry
available, and reopens the accepted receipt through the Market route. Public Storybook `9bc7717b02ca`
passed at 1280 and 390 pixels. The active listing sent one confirmation for the exact listing revision and
opened its receipt. The expired listing offered no purchase action and sent no command. Twelve focused
Economy Web tests passed. [Purchase review](https://storybook.rezics.com/?path=/story/pages-economy-private--item-purchase-review)

## CI-ECON-04 · Reopen the same fixed-price trade as buyer and seller · verified

Fixed-price Market owns the installed two-viewer journey. The [native sale case](../../../services/kernel/test/economy/market-native.test.ts)
already recovers escrow, delivery and lost acknowledgement. Start from the ordinary Market under test-only grants,
list one exact item generation, and buy it with test points. Replaying the original operation after response loss
must lead both participants back to the same trade. Compare the delivered generation and one set of Wallet postings
with the native result. A third viewer cannot read the receipt.

The [managed Web case](../../../apps/web/tests/native/economy-fixed-price-shared-receipt.host.test.ts) exercises that
journey with a disposable zero-fee test book. It loses the first accepted response at the browser, drives the native
settlement work and retries the original command. Fresh participant pages reopen the same completed trade and read
the native Wallet postings for its debit and proceeds. An admitted third viewer receives the missing-record state.
B `mx79qw9k-ea3082d2` stopped before the scenario because the fixed-price test imported Kernel SQL before
the native stack registered Reylo. `3993317f6a36` corrects that entry. B `mx7aiv4s-a1a83fc1` passed the
named installed trade case on `821df573964e`. Buyer and seller reopened the same trade and exact delivery
after the dropped response; one set of Wallet postings remained. The third viewer received the missing-record
state. The grouped command's independent Static Zone test exceeded its five-second case deadline. The
fixed-price case and managed cleanup settled.

```sh
bun run --cwd apps/web test:host tests/native/economy-fixed-price-shared-receipt.host.test.ts \
  --test-name-pattern '^buyer and seller reopen one fixed-price trade after a lost purchase response$'
```

## CI-ECON-05 · Read a finished sealed auction from each participant's account · verified

Timed Auction owns the separate installed seller, winner and losing bidder readback. Read the same closed lot
under the zero-fee test-point policy and compare exact item delivery, winner settlement and losing hold release.
The receipt must remain private to its admitted audience. Reuse the native no-sale and late-cancel controls
and the existing seller Storybook evidence. Coordinate shared test setup with Fixed-price Market.

The [independent managed Web case](../../../apps/web/tests/native/README.md#settled-timed-auction-participant-readback)
is on `dev` at `541e57685648`. It uses the existing Market mount under an explicit auction grant, with an
independently seeded test book and test-point funds. The ordinary Market reads the bid and settlement receipts
and compares native item delivery and Wallet state. The focused Web adapter passed two tests and 24 assertions.
B `mx79qw9k-ea3082d2` passed the named installed settlement case on `7f11182437682`. Seller and
winner reopened the same trade and item generation. The winner's hold was captured and the winning item
appeared in their inventory. The losing bidder saw only their own refunded bid and released hold. An outsider
received 404 for the exact lot, and revoking their Economy grant removed access to the Market. The seller
and each bidder used their ordinary Market receipt with zero fees and test points. Managed cleanup settled.
The grouped command retained separate failures for W32 and fixed-price Market.
