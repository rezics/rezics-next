# Verify Account identity recovery

[Kernel History](../README.md)

Keep the [original inventory](../adapters/agent-identity-inventory.ts) separate from the two new recovery serializers. [Receiving](../adapters/agent-identity-recovery-receiving.ts) verifies both the live command and current Search evidence.

## Recovered Account identity serializers

The original Account command and its later `access.agent-identity.recover` command have separate native cuts. The
original finite `core.agent_identity_inventory` still describes only its 2..3 actual serializers and its SDK
obligation stays independent. Recovery never fills a missing original cut or asserts the old SDK enqueue seam.

Recovery registers the original and guards its accounts before serialization. The command fence advances
the home and writes the receipt and outbox together. On the first real receipt association,
`declareAgentIdentityInventory` requires that exact new home position and the receipt written by this
transaction. It inserts one `core.agent_identity_recovery_inventory` row under the original source key.
The row binds the immutable source digest,
recovery partition/epoch/position/transaction/receipt codec, request digest, current owner epoch and restore domain.
The expected receipt and single account-updated event are captured before serialization by
`captureAgentIdentityInventory`; actual serialized rows are associated by `recordCommandHistory`; the executor
seals the two-slot cut with `finalizeAgentIdentityInventory` before COMMIT. This uses the installed command
executor hooks; the private callback state is only a pre-serialization declaration. The real locator rows retain
the complete merged role set, with one 64-role bound per artifact. The primary key allows one recovery cut per
original key, and exact replay makes no additional serializer rows or recovery event.

The current read/retirement exports are `readAgentIdentityRecoveryInventoryInTransaction`,
`readAgentIdentityRecoveryArtifactInTransaction`, `readAgentIdentityRecoveryInventory`,
`verifyAgentIdentityRecoveryInventory` and `verifyAgentIdentityRecoveryArtifactReadiness`.
`verifyAgentIdentityRecoveryCopyInventory` is the Access owner adapter. These functions bind reads to the exact
source and recovery keys; released receipts are rechecked in the final same-home command. An absent recovery
snapshot is reread under that command after charging its 2/2/1/512 cost; the Source/Account writer locks remain
held through COMMIT. A retained old recovery without a sealed discriminator is pending.

The fixed recovery read costs are literal reservations at their dispatch points:

| Operation                                                         | Native work (rows / points / statements / bytes / engine requests) |
| ----------------------------------------------------------------- | -----------------------------------------------------------------: |
| Native inventory snapshot, once per exact source key              |                                          135 / 135 / 6 / 32768 / 0 |
| Artifact association probe, before returning absent or continuing |                                                2 / 2 / 1 / 512 / 0 |
| Unique association's exact cut reread                             |                                          135 / 135 / 6 / 32768 / 0 |
| Final same-home proof/owner/restore/receipt verification          |                                         275 / 275 / 18 / 49152 / 0 |
| Recovery owner readiness after cut resolution                     |                                         100 / 100 / 36 / 24576 / 0 |
| One non-durable serializer receiving receipt read                 |                                           76 / 75 / 12 / 24576 / 0 |

With live command resources, the recovery readiness reservation includes the exact
effects/`account_discovery_redrive` consumer probes; its event consumer ceiling is 32 plus the refusal sentinel.
Supply the released Search observation and verify it under the original command.
Missing evidence returns `agent-identity-recovery-search-observation-unavailable`.
A query-only callback lacks command resources and stops before this reservation.
The original verification or reversal
event path retains its separate 8/8/1/16384/0 full-key association,
69/69/4/24576/0 native artifact lock, and 76/75/13/131872/0 durable receiver plus existing History guard/absence
costs per actual consumer. Recovery does not invoke or inherit that original SDK receiver. These costs repeat for
every actual read and final verification; a failed prefix is not refunded. Source owner composition, when active,
reserves before dispatch against its existing frame and deadline. Missing, expired or exhausted Source funding
raises `identity-history-native-funding-unavailable`; independent History/Work execution retains its actual
selected-job lease and any native-command admission available to its caller, as described in [family coverage](family-coverage.md).

`activeIdentitySourceConsumerMaintenance(pool)` observes the current async invocation's original token and deadline.
It returns `null` only when no Source frame is inherited; a foreign Pool or settled descendant remains observable
provenance, not permission. `reserveIdentityHistoryWork` gives an explicit token precedence over ambient context,
then validates the selected token against its actual Pool, the current ALS frame, the original lifetime and the
requested deadline before charging the cumulative native balance. A copied, malformed, foreign, expired, settled or
exhausted Source context refuses. It never creates a replacement frame or refunds work after a failed attempt,
rollback or repeated call. The separate Library balance is untouched.

## Confirm the Account in Search

History validates the exact account-discovery effect row/workflow and effects checkpoint, then observes Search's
current Account enrollment in a released Source snapshot and compares it with the final same-home result. The
worker commits its selected History cursor before the released observation, then locks and rechecks that cursor
before final receiving. The supported local case requires active Account and Search homes, at least one active generation for the configured
prefix, a certified Account population for each generation, and its exact non-deleted, settled copy at the current
Account revision and recovery event position. Empty enrollment, unsupported homes, changed snapshots and genuine
unsettled copies retain their specific pending gaps; a callback, relay checkpoint, empty page or Source observation
alone is not a completion receipt. The Recovery serializers become ready only after the final locked rows match.
The account-updated recovery event is not an original verification/reversal handoff and cannot create a new SDK
obligation. This History module does not claim physical deletion, original SDK closure or whole Source completion.

Inside an active Semantic Source maintenance frame, recovery requires funding for its entire
Source and History work. Five current verifiers alone require 696,320 bytes against the
630,784-byte allowance. The 11588/9856/2731/6843136/0 consumer body excludes that complete
composition. Refuse the unfunded work and keep the original limits.
