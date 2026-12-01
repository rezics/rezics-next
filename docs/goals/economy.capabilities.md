# Economy capability evidence

[Economy](economy.md) owns the complete acceptance boundary. These private scenarios use deterministic test assets
and disposable migrated PostgreSQL. They do not activate public discovery, a live instrument or an external provider.

| Job | Persona and fixture | Native scenario | Served or external surface |
| --- | --- | --- | --- |
| Earn and redeem one credit (20A/24D) | An enrolled contributor, a second admitted account and a revoked grant. The source is one committed Incentive action and event identity. | [Reward credit issue](../../services/kernel/test/economy/reward-credit-issue.test.ts) issues and redeems once. It covers a missing receipt, duplicate and conflicting deliveries, trusted recovery after revocation, and owner-only readback. | [Wallet and statement](../../apps/web/src/stories/economy.stories.tsx). The Incentive producer binds the real committed Content witness in its own fixture. |
| Recover one partly filled order (20B/20C) | A named buyer with an issued test-credit balance, a seller and an ordinary signed-in account. | [Spot access](../../services/kernel/test/economy/spot-access.test.ts) includes “an admitted tester trades earned credit once after a partial fill, cancellation and worker exit”. It verifies both statement operations, exact fees and independent conservation. | [Hosted wallet and spot scenario](../../apps/web/tests/native/economy-wallet-spot.host.test.ts) uses the native Auth session and private Kernel routes. [Storybook fixtures](../../apps/web/src/stories/economy.stories.tsx) cover desktop and phone views. |
| Resolve a sourced binary test position (21A/P03) | Two collocated admitted position holders, a configured source and a versioned test asset. A third admitted account has no position. | [Prediction settlement](../../services/kernel/test/economy/prediction-settlement.test.ts) covers winner, dispute void, interrupted and repeated settlement, and conservation. [Prediction access](../../services/kernel/test/economy/prediction-access.test.ts) covers the mounted gated read and position privacy. | A private development market detail reads the scoped native DTO. The trusted source decision and settlement have no participant HTTP writes. |
| Explain one funding adjustment (20B) | A wallet with a pending synthetic deposit or a confirmed synthetic withdrawal. | [Native funding](../../services/kernel/test/economy/native-funding.test.ts) distinguishes pending from spendable credit and links a return or chargeback to the original statement entry while proving replay and conservation. | [Wallet and statement](../../apps/web/src/stories/economy.stories.tsx). Test rails supply deterministic observations. |
| List, cancel or sell one explicitly eligible released item and read the receipt (22D/O04) | A release-only fixture, an independently eligible item held by an admitted seller, an admitted buyer with test credit, and actors with missing admission, scope or ownership. | [Market access](../../services/kernel/test/economy/market-access.test.ts) covers owner-only custody, grant revocation, cancellation and replay, a committed sale and generation delivery after lost acknowledgement, participant-only receipts, buyer cost, seller proceeds and conservation. [Release item intake](../../services/kernel/test/economy/release-item-intake.test.ts) exercises the native Launcher source and independent eligibility decisions. | [Mounted seller stories](../../apps/web/src/stories/commerce/economy/item-seller.stories.tsx) use private test fixtures for listing, cancellation, receipt, denied and missing states. [Web contract test](../../apps/web/tests/economy-item-seller.test.ts) exercises the installed client. Launcher handles free installation separately. |

The selected native command is:

```sh
go-task test:kernel -- --tests-only test/economy/reward-credit-issue.test.ts test/economy/spot-access.test.ts test/economy/spot-store.test.ts test/economy/prediction-settlement.test.ts test/economy/prediction-access.test.ts test/economy/market-access.test.ts test/economy/release-item-intake.test.ts test/economy/native-funding.test.ts
bun apps/web/scripts/check.ts --host tests/native/economy-wallet-spot.host.test.ts
```

The complete Goal still requires integrated and pinned acceptance, including served user journeys, wallet and statement
growth, hot-book load, restore of the pending obligations and synthetic external funding qualification. The owner
queue retains the current source revision and check receipts for these opening scenarios.
