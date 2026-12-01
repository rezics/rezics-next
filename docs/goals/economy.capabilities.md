# Economy capability evidence

[Economy](economy.md) owns the complete acceptance boundary. These private scenarios use deterministic test assets
and disposable migrated PostgreSQL. They do not activate public discovery, a live instrument or an external provider.

| Job | Persona and fixture | Native scenario | Served or external surface |
| --- | --- | --- | --- |
| Earn and redeem one credit (20A/24D) | An enrolled contributor, a second admitted account and a revoked grant. The source is one committed Incentive action and event identity. | [Reward credit issue](../../services/kernel/test/economy/reward-credit-issue.test.ts) issues and redeems once. It covers a missing receipt, duplicate and conflicting deliveries, trusted recovery after revocation, and owner-only readback. | [Wallet and statement](../../apps/web/src/stories/economy.stories.tsx). The Incentive producer binds the real committed Content witness in its own fixture. |
| Review, place and recover a partly filled Spot buy and sell (20B/20C, 21B/21C) | An admitted buyer with earned test credit, an admitted seller with test base units and an ordinary signed-in account. | [Spot access](../../services/kernel/test/economy/spot-access.test.ts) includes “an admitted tester trades earned credit once after a partial fill, cancellation and worker exit”. It verifies both statement operations, exact fees and independent conservation. | The [hosted wallet and Spot scenario](../../apps/web/tests/native/economy-wallet-spot.host.test.ts) uses native Auth and private Kernel routes to review both sides, submit in the browser, cancel each unfilled remainder, settle the protected fills and reopen exact Wallet receipts. The [Spot stories](../../apps/web/src/stories/commerce/economy/private-economy.stories.tsx) cover review and exact-command retry. |
| Resolve a sourced binary test position (21A/P03) | Two collocated admitted position holders, a configured source and a versioned test asset. A third admitted account has no position. | [Prediction settlement](../../services/kernel/test/economy/prediction-settlement.test.ts) covers winner, dispute void, interrupted and repeated settlement, and conservation. [Prediction access](../../services/kernel/test/economy/prediction-access.test.ts) covers the mounted gated read and position privacy. | A private development market detail reads the scoped native DTO. The trusted source decision and settlement have no participant HTTP writes. |
| Explain one funding adjustment (20B) | A wallet with a pending synthetic deposit or a confirmed synthetic withdrawal. | [Native funding](../../services/kernel/test/economy/native-funding.test.ts) distinguishes pending from spendable credit and links a return or chargeback to the original statement entry while proving replay and conservation. | [Wallet and statement](../../apps/web/src/stories/economy.stories.tsx). Test rails supply deterministic observations. |
| Trade one explicitly eligible released item (22D/O04) | A release-only fixture and an independently eligible item held by an admitted seller. An admitted buyer has test credit. | [Market access](../../services/kernel/test/economy/market-access.test.ts) includes “private market trades a separately eligible published release and recovers its native item delivery”. It covers replay, generation delivery after lost acknowledgement, buyer cost, seller proceeds and conservation. [Release item intake](../../services/kernel/test/economy/release-item-intake.test.ts) exercises the native Launcher source and independent eligibility decisions. | [Fixed-price market](../../apps/web/src/stories/economy.stories.tsx). Launcher handles free installation separately. |

The selected native command is:

```sh
go-task test:kernel -- --tests-only test/economy/reward-credit-issue.test.ts test/economy/spot-access.test.ts test/economy/spot-store.test.ts test/economy/prediction-settlement.test.ts test/economy/prediction-access.test.ts test/economy/market-access.test.ts test/economy/release-item-intake.test.ts test/economy/native-funding.test.ts
bun apps/web/scripts/check.ts --host tests/native/economy-wallet-spot.host.test.ts
```

The complete Goal still requires integrated and pinned acceptance, including served user journeys, wallet and statement
growth, hot-book load, restore of the pending obligations and synthetic external funding qualification. The owner
queue retains the current source revision and check receipts for these opening scenarios.
