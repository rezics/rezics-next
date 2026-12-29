# Openings

A portable contract and planner for [opening a venue](../../docs/capabilities/openings.md).
The package has no database, server clock, account, queue or browser dependency.
Use the same calculation for simulation and for a plan derived from current venue data.

| Entry | Use |
| --- | --- |
| `@rezics/openings` | Schemas, guards, normalized saved-target keys and per-seat offer rules |
| `@rezics/openings/planner` | Eligibility, alternative bundles, a selected bundle, confirmation and aggregate projection |
| `@rezics/openings/calendar` | Multi-date estimates for a simulated venue |

## Plan a single shift

```ts
import { isOpeningDefinition, isOpeningIntent } from '@rezics/openings';
import { openingPlanSummary, planOpenings, type OpeningRequest } from '@rezics/openings/planner';

export function recommend(input: unknown, cohort: OpeningRequest[], now: number) {
  if (!isOpeningDefinition(input)) throw new Error('Invalid supply');
  for (const { intent } of cohort) {
    if (!isOpeningIntent(intent, input)) throw new Error('Invalid request');
  }
  const { best } = planOpenings(input, cohort, now);
  return best && openingPlanSummary(best);
}
```

The caller supplies unique opaque request IDs, a complete bounded cohort and UTC milliseconds.
Store money as integer minor units in the declared currency and exponent. An absent bid means the
posted unit price. An explicit zero is a real zero offer, eligible only at a zero floor.

The planner receives explicit exclusions and availability. The host supplies prior commitments,
live account eligibility and the notice origin for a round. The [allocation contract](PLANNING.md)
explains tie breaks, proof limits and why a window can have a diagnostic plan while the overall
recommendation is to wait. Keep request IDs and assignments in the trusted caller. A summary
contains financial totals and is still operator data.

[Kernel](../../services/kernel/src/openings/README.md) decides whether the plan can commit.
[Web](../../apps/web/src/openings/README.md) owns local scenarios. An estimate can be recomputed
independently without a second authority for reservations or money.
