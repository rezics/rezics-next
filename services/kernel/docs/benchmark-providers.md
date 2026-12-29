# Enable paid Benchmark execution

Reference pages, reports and manual contributions work without a configured gateway. Enable spending only
for approved accounts and releases. [Benchmarks](../../../docs/capabilities/benchmarks.md) owns the methods, evidence and
disclosure rules.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Authorize execution

Model execution and AI judging are disabled by default. Set `KERNEL_BENCHMARK_SPONSOR=operator`
only when the deployment operator has authorized paying the gateway. This uses the operator's
provider agreement. It never debits a reader Wallet. Put the permitted account UUIDs in
`KERNEL_BENCHMARK_ACCOUNTS` as a comma-separated list. A missing or malformed list denies all
spending. Only a direct request from a listed account may enqueue a paid run or match. Delegation
excludes spending. Disable the sponsor on all workers and API replicas to stop new admissions.
Existing private usage and recovery remain available without a key, provider or sponsor configuration.

Two optional controls restrict new admissions in each UTC day.

| Variable | Spending included |
| --- | --- |
| `KERNEL_BENCHMARK_DAILY_USD` | All sponsored Benchmark calls in this Kernel installation |
| `KERNEL_BENCHMARK_ACCOUNT_DAILY_USD` | All sponsored Benchmark calls by one requesting account, across versions and providers |

Omit a variable for no corresponding daily ceiling. Use a positive plain decimal through
1,000,000 USD with up to 12 fractional digits. A blank, exponent or invalid cap disables
spending. Keep all replicas on the same limits. Changing a limit leaves prior usage in place.
Use up to six fractional digits on USD prices per million tokens and twelve on single-call
prices. The registry converts its JSON number values to integer trillionths of a dollar
(picoUSD) before estimating or settling a call.

Set `KERNEL_BENCHMARK_PROVIDERS` to a JSON array of at most 256 mappings. Replace the example
release UUIDs, models, prices and hosts with approved values. Bind each `keyEnv` separately to
the gateway's bearer key. Use `KERNEL_BENCHMARK_KEY_` followed by 1–64 uppercase ASCII letters,
digits or underscores. Keep development credentials in the primary checkout's `.temp/.vault/`.
Apply the same settings to every API replica and worker. Never include a secret in the mapping.

```json
[
  {
    "releaseId": "00000000-0000-7000-8000-000000000002",
    "provider": "Example",
    "outputType": "text",
    "model": "example-1",
    "endpoint": "https://models.example.test/v1/chat/completions",
    "keyEnv": "KERNEL_BENCHMARK_KEY_EXAMPLE",
    "inputUsdPerMillion": 2,
    "outputUsdPerMillion": 8,
    "maxCostUsd": 0.2
  },
  {
    "releaseId": "00000000-0000-7000-8000-000000000003",
    "provider": "Example",
    "outputType": "image",
    "model": "image-1",
    "endpoint": "https://models.example.test/v1/images/generations",
    "keyEnv": "KERNEL_BENCHMARK_KEY_EXAMPLE",
    "mediaOrigin": "https://media.example.test",
    "costUsd": 0.05,
    "maxCostUsd": 0.1
  }
]
```

## Gateway contract

Use one entry per release, provider and output type. Duplicate or invalid mappings disable the registry.
A missing key disables that entry. Readers see only the release UUID, provider name and output type.
Allow only approved gateways that process the task without retrieval. Use HTTPS endpoints without userinfo,
query strings or fragments. The adapter rejects redirects, limits each response to 128 KiB and accepts up to
16,000 characters of output. The earlier of the request deadline and 30 seconds ends the call. There are no
automatic retries. A failed or cancelled call may still incur a charge. Require the gateway
to retain the opaque UUID sent as `X-Client-Request-Id` with independent usage evidence.
The header contains no account, task, job or version ID.

- `text` and `code` use OpenAI-compatible Chat Completions. Pin the exact model ID returned in `model`. The
  endpoint must accept `temperature` from 0 to 2 and `max_tokens` from 1 to 4,096. Defaults are 0 and 1,024.
  Return a single completed choice (`finish_reason` of `stop`) and both prompt and completion token counts in
  `usage`. An AI judge uses a separate `text` call with JSON object mode and returns a score from 0 to 1 and
  an explanation. The two calls are measured and charged separately.
- `image` and `video` require a synchronous gateway accepting `model`, `prompt`, `n` of 1 and `response_format`
  of `url`. Return one stable public HTTPS URL in `data[0].url` on the exact `mediaOrigin` without userinfo,
  a query or a fragment. The adapter never polls jobs or fetches media. Media uses a fixed price and records
  unknown token counts.

Set a hard aggregate spending limit at the gateway. Before dispatch, the adapter compares `maxCostUsd` with
the flat media price or a chat estimate using one input token per UTF-8 request byte plus 256 framing tokens
and the maximum output tokens. Chat cost evidence uses the returned token counts and configured USD rates
per million tokens. Confirm that the gateway's tokenizer and prices fit those assumptions before enabling it.

## Account for a call

The [worker](../src/content/benchmarks/worker.ts) obtains a separate
[reservation](../src/content/benchmarks/sponsorship.ts) for the target and, where applicable,
the opponent or judge. It locks the live author, version owner and current job on the same
writable node as the Global Context. The unique version, entry and role prevent a second send.
A provider call requires acknowledgement of the committed reservation. No connection or
database lock spans the gateway request.

The [day counters](../src/content/benchmarks/sponsor-hold.sql) lock in operator then account
order. A limit includes confirmed cost, outstanding maxima and the proposed maximum. Both
updates and the reservation commit together. Denial leaves no partial hold. The day is fixed
at reservation in UTC, including across midnight, restarts and a later rate change.

[Settlement](../src/content/benchmarks/usage.ts) replaces the held amount with measured cost
at the saved rates and releases the remainder atomically. Verified media uses its fixed price
and null token counts. Valid model usage survives an unusable answer, invalid judge decision,
failed second call, withdrawn version or failed publication. A confirmed cancellation before
dispatch releases the entire reservation. Missing acknowledgement, process loss, timeouts,
ambiguous replies and measurements above the reserved bounds keep the maximum held pending
external evidence. A committed settlement survives a lost reply. A hold never expires into
a free retry.

## Inspect and resolve uncertain usage

1. Sign in through the [dedicated benchmark client](../../auth/production.md#reviewing-sponsored-model-usage).
   Read `GET /v1/benchmarks/usage` with a direct staff account, the `benchmark:reconcile`
   scope and current permission on the Global Context. The response includes operator-wide
   daily `usage` and a separate `review` list of outstanding calls. Follow `usage.nextBefore`
   as `before` for up to 30 older UTC days and `review.nextAfter` as `after` for up to 20 more
   call IDs. The queries use separate indexes. A fresh first page picks up later changes.
2. Match `review.items[].id` to `X-Client-Request-Id` in the gateway records. Check the pinned
   release, provider, model, rates, bounds and time. If billing is uncertain, leave the hold.
   Never replay a prompt to investigate. New holds include calls still in progress. A decision
   is refused until five minutes after `createdAt`.
3. Record the external evidence under a new opaque UUID. Send
   `POST /v1/benchmarks/usage/{id}:reconcile` with a fresh quoted UUID `Idempotency-Key` and
   JSON body containing `evidenceId` and one `outcome` below. Never submit gateway credentials,
   text, output or raw billing documents. The server computes the amount.

| Gateway evidence | Example outcome |
| --- | --- |
| Confirmed no charge | `{"kind":"failed"}` |
| Verified text or code consumption | `{"kind":"verified","inputTokens":310,"outputTokens":22}` |
| Verified image or video charge | `{"kind":"verified","inputTokens":null,"outputTokens":null}` |
| Confirmed text usage beyond at least one original token bound | `{"kind":"overrun","inputTokens":310,"outputTokens":4500}` |

The explicit overrun decision records the full operator expense at the original rates, even
when it pushes the total above a daily admission limit. Disable that mapping and investigate
the gateway before approving further use. No decision increases a limit, publishes output,
changes a job or calls a provider. If the reply is lost, repeat only the identical command and
key with current authority. A conflicting decision or reused evidence is rejected. The
response contains the call ID, terminal state and exact `costPicoUsd`.

The [private account read](../../../docs/capabilities/benchmarks.md#optional-execution) omits providers,
call IDs and job references. [Erasure](../src/content/erasure-contract.md#account-erasure)
removes private totals and user links. Staff may still reconcile an unlinked operator cost.

## Diagnose a missing option or failed run

1. Check the sponsor value, both optional caps and the [registry](../src/benchmarks/provider-config.ts) for malformed JSON, duplicate
   release/provider/output combinations, invalid routed UUIDs and endpoint errors. A bad mapping
   disables the registry. Missing or invalid credentials exclude their own mappings.
2. Check the requesting account and current public references. The API checks
   `benchmarkOptions(accountId)` when listing or queuing models. It exposes only the available
   release, provider and output type. This step makes no paid request.
3. Check the [Content worker](../src/content/benchmarks/worker.ts). Its
   `content.benchmark.execute` workflow runs every minute on the maintenance queue without
   automatic backfill. A [page](../src/content/benchmarks/waiting.sql) selects up to eight pending
   or stale entries on writable partitions. The worker processes at most two entries at once per
   page and [claims](../src/content/benchmarks/claim.sql) each before contacting a gateway.
4. The worker checks the owner and author remain active and rechecks
   [disclosure and types](../src/content/benchmarks/disclosure.ts) for the references and releases.
   The [provider adapter](../src/benchmarks/provider.ts) verifies configuration, spending authority
   and the per-call budget. A match can call two models. A rubric can call a model and a judge.
   The execution signal spans both calls with a 65-second timeout.

A running claim older than five minutes is marked failed on reclamation. The worker avoids automatic
rebilling and keeps rejected responses and upstream errors out of stored results. Before submitting
a new entry, reconcile any prior charge at the gateway.
