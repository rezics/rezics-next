# Verify Zone cleanup against delivered events

[Kernel History](../README.md)

Read the original transaction, completion row and holds before releasing a copy. [Consumer registration](../adapters/zone-consumers.ts) defines the supported receipt and event families.

## Zone receipts, outbox events and current closure boundary

Zone coverage includes the native command receipts `zone.create`, `zone.configure`,
`zone.publish`, `zone.delete`, `zone.restore`, `zone.takedown`, `zone.release_takedown`, `zone.hold`,
`zone.release_hold` and `zone.purge`, plus their outbox events
`com.rezics.zone.{created,configured,published,deleted,restored,taken_down,takedown_released,held,hold_released,purge_pending,purged}.v1`. The event schemas are exactly `{ id, revision }`;
`contracts.ts` keeps them nonpersonal. Receipt responses still carry configuration and actor/provenance associations,
so they follow the existing physical minimizer after their real consumer and receiving obligations close. The current
rebuilt Zone owner has no named `durable-work/v1` producer. Standalone registration leaves
`zones:durable-work/v1` visible in `HistoryRegistry.familyGaps`. The installed process registers
the [Work writer](../../work/docs/history.md) for physical coverage and still requires the original SDK evidence.

[Shared History work](../adapters/shared-history-work.ts) calls
[`registerZoneHistoryConsumers`](../adapters/zone-consumers.ts). It registers the
exact current producer names and owner callbacks. Each callback uses `observeZoneHistoryConsumerClosure` in
`receiving.ts`, which resolves the original `core.record_history_locator`, verifies its native outbox event and
`semantic.erasure_delivery` completion, and requires every `semantic.record_purge_hold` for that source to be
released. A delivery row must exist and be complete; an accepted event, a workflow state, a missing row, or an empty
walk does not close the consumer. The observation carries the exact Zone source key, original transaction/position,
event type/position/sequence, consumer name and released-hold state. No new acknowledgement row is written.

The receiving input remains the existing `HistoryReceivingContext`. Ordinary account erasure uses its default
`{ kind: 'account-erasure' }` discriminant. Terminal account cleanup of a Zone requires
`{ kind: 'zone-cleanup', binding }`, where the binding carries the committed account barrier and the exact Zone
original home/epoch, captured owner/transaction, resource/lifecycle revisions, deletion generation and protection
revision. The output is either a pending native gap or an in-transaction `ZoneHistoryConsumerObservation`; it is not
`RecordPurgeAuthority`, a Zone CAS result, physical-minimizer completion or an all-copy acknowledgement. The existing
`readHistoryReceivingReceipt`, `recordHistoryReceivingProof` and `verifyHistoryReceivingReceipt` carry this
context to their same-transaction checks. [Consumer coverage](../../../test/history/zone-consumers.test.ts)
must distinguish the ten receipts and eleven event types from the separate durable-work proof.

Before calling History receiving, the [Zone lifecycle owner](../../../../../docs/capabilities/zones/lifecycle.md#deletion-restoration-withholding-and-durable-cleanup)
must bind the committed barrier, original owner/transaction custody, lifecycle and protection revisions, and durable
source/copy progress under the Zone parent lock. Keep original
command source custody through native consumer release, then run the selected physical minimizers. History
receipt/outbox closure and Access grant exhaustion are separate from full Zone cleanup, which still requires closed
source inventory, minimized copies, released holds, and settled late effects.
