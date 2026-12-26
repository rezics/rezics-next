# Enable paid Benchmark execution

Reference pages, reports and manual contributions work without a configured gateway. Enable spending only
for approved accounts and releases. [Benchmarks](../../../docs/benchmarks.md) owns the methods, evidence and
disclosure rules.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Authorize execution

Model execution and AI judging are disabled by default. Put the permitted account UUIDs in
`KERNEL_BENCHMARK_ACCOUNTS` as a comma-separated list. A missing or malformed list denies all
spending. Only a direct request from a listed account may enqueue a paid run or match. Delegation
excludes spending.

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
automatic retries. A failed or cancelled call may still incur a charge.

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

## Diagnose a missing option or failed run

1. Check the [registry](../src/benchmarks/provider-config.ts) for malformed JSON, duplicate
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
