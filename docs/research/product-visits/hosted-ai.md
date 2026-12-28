# What can a missing suggestion cost?

[Current contract](../../../services/kernel/src/ai/README.md)

A reader sends a passage for a suggestion. The provider reaches the output
limit before it writes the first visible word. Releasing the whole reservation
would lose the cost of reading the passage and generating reasoning tokens.
Submitting the passage again could incur that cost twice.

## What the provider can confirm

OpenAI's [Responses reference](https://developers.openai.com/api/reference/resources/responses/methods/create)
sets a minimum of 16 for `max_output_tokens`. The adapter caps this at
32,768. The limit includes reasoning.
The [reasoning guide](https://developers.openai.com/api/docs/guides/reasoning)
describes an incomplete answer with no visible text and billable usage.
Keep the final input and output counts, including any reasoning already
counted in the output. A refusal, partial answer or invalid JSON can therefore
settle with no result for the reader.

[JSON mode](https://developers.openai.com/api/docs/guides/structured-outputs#json-mode)
requires a prompt that asks for JSON. The adapter accepts one complete
assistant message containing a JSON object. The task owner must validate
its fields and meaning before showing or applying it. The generic transport
has no task schema or tools. A task with a fixed supported schema could
also constrain the generated object with Structured Outputs.

A documented snapshot example is
[`gpt-5.4-mini-2026-03-17`](https://developers.openai.com/api/docs/models/gpt-5.4-mini).
An operator must check current project access, JSON mode compatibility, the
standard service tier, model limits and rates before enabling a snapshot.
The adapter leaves reasoning at the model default. Choose a snapshot that
can finish the task within its output budget and the 30-second deadline.
A different snapshot, tier or conflicting usage requires reconciliation.

## What the caller must supply

- Bind the account, consent, task, exact prompt, snapshot and pricing to
  one reservation before sending anything. Use an opaque quote UUID for
  [request tracing](https://developers.openai.com/api/reference/overview/#supplying-your-own-request-id-with-x-client-request-id).
  This lets support look up a lost response. It gives no retry guarantee.
- Reserve one input token per UTF-8 byte of the JSON-escaped prompt plus
  512 for the fixed request fields and provider framing. This local allowance
  covers escaping and leaves room for framing. The reference gives no
  guarantee on that allowance. The [input count endpoint](https://developers.openai.com/api/reference/resources/responses/subresources/input_tokens/methods/count)
  would require a second transmission. Revisit the allowance when changing
  the request shape or model. Hold an overrun for reconciliation.
- Provide a server-side key and a cancellation signal. The adapter makes
  one request of at most 1 MiB and reads at most 512 KiB of decoded response.
  A disconnect, missing receipt or ambiguous [API error](https://developers.openai.com/api/docs/guides/error-codes)
  after dispatch can leave usage unknown. Keep the reservation pending.
  A rejected request before generation or a confirmed unused failure can
  release it.
- Explain the destination and data sent. Setting `store` to `false` disables
  response storage for later retrieval. OpenAI's [data controls](https://developers.openai.com/api/docs/guides/your-data)
  separately describe abuse monitoring logs that can include prompts and
  responses, generally retained for up to 30 days with exceptions.

These conclusions use the public API documentation reviewed on December 28,
2026. The [provider cases](../../../services/kernel/test/ai/provider.test.ts)
use synthetic replies. They cannot establish live account access, performance,
actual charges or output quality.
