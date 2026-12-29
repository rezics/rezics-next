# Write, retry and withdraw provider facts

[Importer](../src/runtime/importer.ts) coordinates exact source leases and native requests.
[RunStore](../src/runtime/run-store.ts) stores the generation and pending envelopes.
[Record bindings](../src/runtime/record-bindings.ts) retain the original owner, Subject,
command, acknowledgement and media evidence. Use [operator recovery](recovery.md) for an
interruption. Use [publication](publication.md) to verify an adopted result.

## Freeze a record plan

1. Stage validated input under the [chosen alias and mode](providers.md#choose-the-acquisition-mode).
   Default record and input chunk caps are 256 KiB each, hard limit 1 MiB each.
   Stage to EOF, then seal and retire staging prefixes in pages of 100.
2. Resolve current bindings and fences. Convert the admitted record under the effective definitions.
   The [candidate limits](../src/runtime/record-limits.ts) allow up to 640 facts, 100 summary and
   100 cover candidates. The 840 total allows at most 1,680 commands to retract all old candidates
   and propose their replacements. The multi-envelope private plan also has to fit 2 MiB.
3. Persist ordered commands before sending. [Transport](../src/api/import-client.ts) accepts a single
   envelope with `batch`. Use `batches` or `importCommandPages` for a larger group. Every wire page
   contains at most 100 commands and 65,536 UTF-8 bytes, including wrapper and commas. Keep narrower
   dependency pages. Await each identity create in its own request before sending the next page.
   Native identity creation has one contention attempt. Independent native partitions can contend
   even when the page fits.
4. Continue pending work with the last envelope's opaque cursor, even for single-envelope records.
   Each cursor belongs to one source and generation. Acknowledge one record at a time by exact key.
   A receipt for another record or the wrong command operation invalidates the whole result.
   HTTP 200 can contain failed commands.
   A refusal consumes no acknowledgement. Preserve earlier successes when a later request fails.
   Advance the baseline only after pending effects and finalization finish.

One mixed Bangumi case has 99 proposals and 87,463 stored bytes. With wire framing it needs
87,576 bytes. Two pages of 74 and 25 commands use 65,305 and 22,285 bytes respectively.
When changing serialization, check byte splitting and acknowledged resume together.

## Write source metadata

For a bound record in a sealed generation, send the registered descriptor through
`POST /v1/source-records:setMetadata` under `subject:batch_write`. Use the exact source tuple,
actor, serialized key and original body. A descriptor is at most 8 KiB. The first expectation
is `expected_metadata_revision: null`. Thereafter use the last acknowledged revision.

The [metadata client](../src/api/import-client.ts) returns the full result for 200 or 201 separately
from batch observations. A matching acknowledged signature needs no send. Resolve any prior request
with an unknown result before sealing a changed descriptor. This gives at most two intents for one
bound record in a run. A metadata update cannot authorize a candidate or image.

## Retry a page

- The [HTTP transport](../src/api/import-fetch.ts) caps requests at 2 MiB and responses at 1 MiB.
  Callers impose smaller limits. A bulk deadline starts before the first upstream API call, after
  body and token preparation. The maximum is 120 seconds, with at most 30 seconds per wait and
  60 seconds total scheduled wait. Preserve the original deadline across subset retries.
- The standard budget is three attempts, at most five. Unsafe writes get no error retry.
  A first 401 can trigger one separate credential refresh with the same bytes and deadline.
  The [credential provider](../src/api/credentials.ts) renews 60 seconds before expiry and shares
  concurrent renewals. For a five-minute token, normal acquisition costs at most `ceil(T/240s)`
  over a positive duration T, plus one refresh per handled 401. A denial still stops the write.
- Honor retry timing for 429 and classified retryable 503. Never shorten an advertised wait.
  The bulk client can divide a refused admission into smaller sequential requests within remaining
  attempts. Retry only unresolved commands from a valid page, including retryable 503 and
  `transaction_commit` 500 with an uncertain result. An exhausted page stops dependent work.
- The coordinator bounds active and paused records at 64 (default 16). On pressure, halve the
  write width down to one. An isolated failure at width one can stop immediately. Each logical
  write allows up to eight coordinator invocations. Success restores one slot up to the cap.
  A record waiting for a staged dependency owned by another active record yields its slot and
  reacquires it before continuing. A failed dependency leaves its parent unclassified for replay.

Check [transport attempts](../tests/import-fetch-growth.test.ts),
[acknowledgement recovery](../tests/cli-ack-recovery.test.ts) and
[native backpressure](../../kernel/test/imports/cli-native-backpressure.test.ts).
A local transport fixture alone cannot establish native execution.

## Recover media

[The media resolver](../src/runtime/media-resolver.ts) snapshots up to 64 assets before effects.
Each allows 65,536 bytes, depth 32 and 65,536 nodes. Binding and public envelope snapshots fit
65,536 bytes. Validation also visits the supplied object's own keys independently of saved history.
Caller allocations and repeated invocations remain separate costs.

Recover by exact owner and media keys with the sealed descriptor, request and response. Prepare
uses up to four point statements. Accept and observe use up to three each, plus transaction controls.
Never send a new reservation for an acknowledged request. Each invocation reads status at most
once per asset. A deferred submission leaves that read to the coordinator's next pass. The
coordinator schedules later reads within its deadline. A final journal requires no media call.
For current cover evidence, see [Bangumi media](bangumi.md#cover-acquisition-and-media).
[Resolver outcomes](../tests/media-resolver-outcomes.test.ts) and [binding growth](../tests/bindings-growth.test.ts)
cover local recovery.

## Deletion

A vanished fact retracts only matching importer-owned candidates through native commands. Preserve
the Subject, other producers' statements and independent editorial selections. [Graph reconciliation](graph.md)
owns its sealed relation commands on entity refresh. Record disappearance still owns the vanished
record's facts. Recheck current source and media fences on unchanged input, cached recovery and replay.
A fenced refresh keeps at most three omission groups without another SQL lookup, fence read or statistic
write for the omission. Source statistics clear at most once per record per run.

[Account erasure](../../../docs/capabilities/accounts/deletion.md#account-erasure) operates through native participants.
The private Importer database stays outside that workflow. [Local retention](recovery.md#back-up-and-retire-local-history)
and native takedown are independent.
