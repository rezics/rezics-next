# Economy capability evidence

[Economy](economy.md) owns the complete acceptance boundary. These private scenarios use deterministic test assets
and disposable migrated PostgreSQL. They do not activate public discovery, a live instrument or an external provider.

Use the [wallet and trading stories](../../apps/web/src/stories/commerce/economy/private-economy.stories.tsx)
to inspect review, retry and receipt states. Confirm actual effects through the native
owner and served clients. Compare a participant, an admitted nonparticipant, an ordinary
signed-in account and a revoked grant.

## Wallet and test funding

- [Issue and redeem](../../services/kernel/test/economy/reward-credit-issue.test.ts) one credit
  from a committed Incentive action. Check missing, duplicate and conflicting receipts,
  trusted recovery after revocation and owner-only readback. Verify the Content witness
  separately with the Incentive producer.
- [Transfer](../../services/kernel/test/economy/access.test.ts) exact units above the JavaScript
  safe-integer range. Match the recipient, review operands and both statement receipts.
  [Race another spend](../../services/kernel/test/economy/ledger.test.ts), retry a lost response
  and reject changed operands. Inspect [sender and recipient states](../../apps/web/src/stories/commerce/economy/wallet-transfer.stories.tsx).
- [Fund a wallet](../../services/kernel/test/economy/test-funding-access.test.ts) with a configured
  test asset. Separate pending deposits, held withdrawals and spendable credit. Check owner-only
  [progress and receipt recovery](../../apps/web/src/stories/commerce/economy/wallet-funding.stories.tsx).
  Verify the [worker](../../services/kernel/test/economy/test-funding-worker.test.ts) excludes
  production. [Trace a return or chargeback](../../services/kernel/test/economy/native-funding.test.ts)
  to the original entry. Replay and check conservation.

## Hosted inference

Compare [Account installations](../../services/auth/production.md#optional-hosted-inference)
against the mounted Kernel. A Website sign-in can request quote and run only on an enabled
deployment. The reviewer operates with a separate registration. Start with the
[reader disclosure](../../apps/web/src/ai/hosted.stories.tsx) and review a changed prompt,
a lost reply and a settlement that needs a Wallet lookup.

[Race two reservations](../../services/kernel/test/economy/inference.test.ts) against one daily limit.
Retry the same approval after a lost response and after rotating prices and receipt keys. Verify exact
charges and [reconcile the held remainder](../../services/kernel/test/economy/allocations.test.ts).
Check [operator authority and recovery](../../services/kernel/test/economy/inference-review-access.test.ts)
for a timed-out request and a missing acknowledgement. In the
[Wallet stories](../../apps/web/src/stories/commerce/economy/wallet-inference.stories.tsx), find the older
request under review and return to the same statement. [Operating contract](../capabilities/economy/inference.md)

## Spot and binary markets

- [Trade earned credit](../../services/kernel/test/economy/spot-access.test.ts) against test base units.
  Interrupt a worker after a partial fill. Cancel both remainders and settle protected fills.
  Match exact fees, both statement operations and conservation per asset. For the five-level book,
  observe depth while fills are pending. Vary total depth and same-price orders independently.
  The [served wallet and Spot case](../../apps/web/tests/native/economy-wallet-spot.host.test.ts)
  covers desktop and phone widths, native Auth, review, submission, cancellation and reopening receipts.
- [Provision a test market](../capabilities/economy/trading.md#private-binary-test-market) with a versioned asset,
  a configured source and two admitted accounts. Inspect [each participant’s receipt](../../services/kernel/test/economy/prediction-access.test.ts)
  and reject unfunded or unauthorized orders. Check [reciprocal consent](../../services/kernel/test/economy/prediction-orders.test.ts),
  cutoff, retry and atomic failure. [Settle](../../services/kernel/test/economy/prediction-settlement.test.ts)
  a winner and a void outcome. Interrupt, repeat and verify conservation.

## Inventory and Market

The [Inventory handoff](../capabilities/economy/inventory.md#try-the-handoff-in-development) starts with three copies, materials
and separate payment credit. [Account access](../../services/kernel/test/economy/access.test.ts) covers classified
positions and [Market access](../../services/kernel/test/economy/market-access.test.ts) follows exact copies.
[Release intake](../../services/kernel/test/economy/release-item-intake.test.ts) distinguishes issuance from eligibility
for sale. The [Web visit](../../apps/web/src/stories/commerce/economy/inventory.stories.tsx) includes an account
without Market or Wallet, missing access and a failed directory. [Web admission](../../apps/web/tests/economy.test.ts)
covers account discovery and loss of access during a read.

Check [custody and grant loss](../../services/kernel/test/economy/market-access.test.ts) for a
seller listing an eligible released item. Cancel and replay. On a sale, recover after lost
acknowledgement. Verify delivery of the exact generation, both participants’ receipts,
buyer cost, proceeds and conservation. Check [seller states](../../apps/web/src/stories/commerce/economy/item-seller.stories.tsx)
against the [installed client](../../apps/web/tests/economy-item-seller.test.ts).
Free Launcher installation is independent.

The [Market handoff](../capabilities/economy/trading.md#timed-item-auction) uses one exact item generation, a test book and a
buyer whose entire test points balance is already held. [Item custody](../../services/kernel/test/economy/item-custody.test.ts)
proves the owner reservation across the offer deadline and repeats authenticated release against a later reservation.
[Native Market](../../services/kernel/test/economy/market-native.test.ts) proves settlement from the original allocation
after lost acknowledgment, exact fees and conservation, and release of both protections after an early fenced abort.
The timed auction uses this internal owner path after it retains a winner.

For a [timed auction](../../services/kernel/test/economy/auction-native.test.ts), use assets with
scales zero and two, with and without fees. Freeze fee terms across a policy change.
Verify [participant-only sealed receipts](../../services/kernel/test/economy/auction-access.test.ts),
bid order, first-bid cancellation conflict, hard cutoff, revalidation, delivery, refunds
and recovery. Compare [client behavior](../../apps/web/tests/economy-auctions.test.ts) with
[interrupted receipt states](../../apps/web/src/stories/commerce/economy/item-auctions.stories.tsx).

The [managed closed-auction readback](../../apps/web/tests/native/economy-auction-readback.host.test.ts) binds one
zero-fee points lot and exact custody generation to separate seller, winning bidder and losing bidder sessions.
It checks native settlement replay and opens the delivered item, winner capture and losing release in installed
Web. An unrelated viewer cannot open the closed lot. The [managed selector](../../apps/web/tests/native/README.md#settled-timed-auction-participant-readback)
is independent of the fixed-price fixture. The native cutoff case continues to cover no-sale custody release.

## Select a check

From the repository root, choose the files for the affected operation. For example, to
compare native Spot behavior with the served wallet, use

```sh
go-task test:kernel -- --tests-only test/economy/spot-access.test.ts test/economy/spot-store.test.ts
bun apps/web/scripts/check.ts --host tests/native/economy-wallet-spot.host.test.ts
```

Tie results to the candidate under review. Verify the [access fence](../../services/kernel/test/economy/access-fence.test.ts)
separately. Serving the complete journey, wallet and statement growth, hot-book load,
restoration of pending obligations and synthetic external funding each need their own evidence.
