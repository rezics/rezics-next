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

## Historical fixture selection

The original diagnostic checkout used this portable test for ordering, censoring and interval bounds.

```sh
bun --no-env-file test services/kernel/test/search/subject-relay-phase.test.ts
```

The subsequent registered B run used the following opt-in with its scoped native case. The fixture exercised ordinary delivery and the loss of a dispatch COMMIT before external submission.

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

## Current singleton before first submit

A signed title-only Book on `36bb3af083a5d` used the ordinary Subject relay,
a scheduler with one slot, PostgreSQL 19 and an in-process substitute for engine
responses. The writer produced one versioned bulk and covered the original
Create checkpoint. The first grant to that bulk occupied 41.67 grant-ms.
The outbox checkout took 9.79 ms, writer enrollment 12.11 ms, the two Source
snapshots together 5.82 ms, and the durable dispatch checkout 8.12 ms. The
listing read overlapped engine name analysis. These are one low-contention
sample and nested intervals. Checkout time includes SQL responses and
the command fence or commit where applicable.

The outbox read submitted explicit BEGIN and COMMIT commands even when the
captured batch needed ordinary publication. Read the outbox in autocommit and
certify unaffected batches with the existing nonblocking compare-and-set on
the same checkout. This removes two transaction commands before a Book
writer can start. The independent enrollment, dispatch, receipt and post-apply
checkpoint obligations still apply. A competing advance of an unaffected
range causes the obsolete reader to report busy.
The candidate replay retained the covering checkpoint and one bulk. The
outbox checkout submitted two statements where the reference submitted four,
including the same catalogue lookup in both arms. Total time to first bulk on
an occupied grant was 42.25 ms in the candidate replay. These single samples
price the removed statements and leave installed publication latency open.
[Baseline and candidate logs](../../../.temp/book-publication-first-submit/) ·
[Projection tests](../../../services/kernel/test/relays-order.test.ts)

## Settle the writer's maintenance positions in the same checkpoint

The signed Host A singleton recorded the Book birth at position 1 and
Subject writer enrollment through settlement at 2–5. The Subject checkpoint
from that turn stopped at 1. The latter positions carried only the writer's
empty maintenance event and caused another read and checkpoint on that home.
[Clean writer chain and archived receipt](single-a-work-bounds.md#what-a-same-home-publication-batch-actually-shares)

The ordinary guarded Subject writer now uses its post-apply checkpoint
statement to inspect up to four successors within its original envelope
budget. The same snapshot certifies the exact contiguous prefix of present,
empty, singleton writer events on the active home and same epoch. A missing
position, named event, extra event in an envelope or changed epoch ends
the prefix. A failed apply exposes no new checkpoint. Consumers with a
separate apply guard and Discovery keep their own checkpoint obligations.
The projection trace records an extended committed position separately from
the original validated batch.
