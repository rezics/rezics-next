# Openings

People can ask for a particular experience without committing to a date. A host can
choose to stay closed, run one activity, or share a shift across several rooms.

[Product decisions](../capabilities/openings.md) · [Guide](../products/guides/openings.md) ·
[Release scope](../products/scope.md) · [Service boundaries](../architecture/services.md#opening-a-venue)

## Decisions that must survive a change

| Starting point | Decisive observation |
| --- | --- |
| No venue offers dates | A private target survives a failed move. An exact listed match with no dates can accept a reviewed transfer. An incompatible schedule cannot masquerade as undated. |
| A participant can go all December | Saving and editing preserves the local January boundary. Switching to any time clears both limits. A new request that expires before an activity could start cannot enter the pool. |
| One party requests alternatives | A party is indivisible. The same people cannot fund two rooms. Price, time, version, notice and resources all apply to the chosen room. |
| Two rooms share a shift | At 60 and 50 seats in the [worked example](../capabilities/openings.md#one-shift-two-rooms) both single plans lose money. Together they cover costs. With six fewer confirmations the operator cannot book. |
| A grant or public link disappears | New commitments stop. An admitted participant can still withdraw when a linked Subject becomes private. A stale reply cannot accept a replacement round. |
| Two hosts book the same account | Only one overlapping booking commits. The other request stays available. Adjacent intervals do not overlap. |
| A scheduled decision runs twice or late | No second poll or duplicate booking. Give the full confirmation period, omit dates that cannot fit it and wait on a shortfall. |
| An invitation expires or is refused | A standby party needs a compatible vacancy and explicit consent. A booked party has an original price even after a new price is published. |
| A replacement bid keeps the same seat count | A changed total requires the operator to review it again. The stale booking command cannot commit even when the new amount is higher. |
| A host cancels or fulfills | Only cancellation restores the request. Both outcomes retain a private receipt. A reused command key cannot create another seat. |
| A reader returns from Inbox | The current account sees its own decision. A replaced prompt, old receipt, dismissed notice or stale browser session cannot act on a newer invitation. |
| The first page is empty after filtering | The caller can advance using the returned cursor, return to a visited page or restart. No participant is discarded to fit a planning batch. |

## Owners

[Planning](../../packages/openings/PLANNING.md) owns allocation and evidence of optimality.
[Kernel](../../services/kernel/src/openings/README.md) owns access, persistence, deadlines,
account cleanup, bounded costs and conflict enforcement. [Web](../../apps/web/src/openings/README.md)
owns the routed visit and simulation. The [client](../../packages/client/src/agent/openings.ts)
owns its participant tools. Catalogue visibility and account admission remain with their respective owners.

A listing is the consistency boundary for one active round. Reusing a venue name or resource
across listings by the same operator shares the booking exclusion. Independent operators'
declarations cannot establish that they control the same physical resource. A simulation does
not prove deployment capacity or external authorization.
