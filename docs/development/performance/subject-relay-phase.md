# Subject relay phase discriminator

[Runtime performance index and capacity evidence](indexing-and-relays.md)

The 350 requests/s cohort of 166 completed Book projections spent a mean 279.54 ms (p95 562 ms) from
Subject's prepared action to the outer applied marker. This interval cannot distinguish allocation, PostgreSQL
custody and external visibility. The archived Subject events have prepare/prepared and apply/applied only;
the separate measured Discovery bulk interval is not a proxy for Subject.

The historical diagnostic used `REZICS_SUBJECT_RELAY_TIMING=1` and its native command-timing collector for dispatch, receipt retention and settlement. The current ordinary worker exposes trusted scheduler and projection observations through the fixture composition. For a current receipt, join grant claims and releases to physical settlement and a covering checkpoint for the same original Book. Only complete intervals in the same clock can contribute a duration. [Current observation port](../../../services/kernel/src/search/subject-schedule-observation.ts) · [Receipt format](../../../scripts/performance/README.md)

Each historical sample reports
monotonic intervals in one Subject relay invocation: action preparation, allocation checks, dispatch
(including its nested native writer gate), the actual external bulk including `refresh=wait_for`, receipt
retention, settlement, and successful apply return to checkpoint result. A failed or busy outcome is not a
settled publication. The report samples at most 16 birth-bearing turns per process, with at most 80 intervals
per turn. It includes no Subject, account, index, route, position, request, SQL, response or error values.
A Subject-created envelope counts as a Book only in a known Book-only fixture.

The relay elapsed value starts at `Relay.run`, not physical slot acquisition. For grant seconds, pair against
the existing scheduler interval or instrument the preceding reservation separately. `checkpoint-return`
includes the checkpoint compare-and-set and return, not the full outbox snapshot. Nested native gate and
native transaction-body time overlap, and COMMIT time alone does not identify WAL/fsync causality. A failed
or recovery attempt may not visit every ordinary stage; measure ordinary success separately. Logging is after
timings are captured. Do not feed this output into serving behavior, enable it in production, or compare
instrumented and uninstrumented wall time as a speed-up.

## Short proof and next decision

Portable ordering, censoring and bounds test:

```sh
bun --no-env-file test services/kernel/test/search/subject-relay-phase.test.ts
```

When a registered native check host is available, pass this exact opt-in and selection through the approved check
driver. The real Subject writer fixture verifies both ordinary delivery and that a lost dispatch COMMIT before
external submission keeps the same original settlement/recovery behavior:

```sh
REZICS_SUBJECT_RELAY_TIMING=1 bun run --cwd services/kernel check --tests-only \
  test/search/subject-guard-drain.test.ts -- --test-name-pattern 'original Subject relay cancels a committed dispatch'
```

Then replay two or three ready, distinct homes with the same source and durability, using the same caps and no
dwell, and count only complete, searchable and independently checkpointed Books. Record which portion of
prepared-to-applied is visibility wait versus native checkouts, gate and COMMIT time. Prioritize recoverable
waiting outside a grant if bulk dominates, or reducing repeated durable native work if dispatch, retention and
settlement dominate. This candidate adds observation only. It is not an accepted performance change.

## Registered B result

The exact detached candidate `77b3af7b8f7808f26c7337f66bba8545bba8c5bf` settled with native exit 0:
the selected scoped fixture passed one test and 10 assertions. Its three samples were not truncated.

| Prepared to checkpoint start | Whole interval | OpenSearch bulk | Dispatch + retain + settle | Allocation | Checkpoint afterward |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordinary success | 65.4 ms | 37.9 ms | 18.3 ms | 7.6 ms | 1.1 ms |
| Successful retry after the injected fault | 110.9 ms | 87.5 ms | 16.2 ms | 6.7 ms | 2.8 ms |

In both successes, the three native COMMIT measurements summed to under 0.75 ms and the checkout
measurements to under 0.47 ms. The intentionally lost dispatch COMMIT response emitted no bulk or
checkpoint. The fixture exercised its original recovery, not an approximation of that correctness gate.

The external step occupied 58% and 79% of these two intervals; this favors measuring external visibility
before tuning the PostgreSQL pool in this shape. `bulk` does not separate indexing execution, network
and refresh. Do not extrapolate two low-load fixture observations to the prior 350/s cohort. The timers
remain an isolated candidate rather than an integrated implementation or an end-to-end speed-up.
