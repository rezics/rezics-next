# Platform Agent and hosted model tasks

[Product contract](../../../../docs/capabilities/knowledge/ai.md) · [Account metering and recovery](../../../../docs/capabilities/economy/inference.md)
· [Provider evidence](../../../../docs/research/product-visits/hosted-ai.md)

The [routes](routes.ts) bind a native caller to a fixed task. Neither a model nor a prompt
can choose an account, URL, model, price, allocation or tool. Personal hosts can use the
task schemas without mounting these operations.

## Install or close the adapter

Hosted model use is closed by default. Keep it off first-public stacks. An authorized
installation needs a single [Economy configuration](../../../../docs/capabilities/economy/inference.md)
with `KERNEL_ECONOMY_INFERENCE`, a private `KERNEL_INFERENCE_OPENAI_API_KEY` on the Kernel
listener, the [matching Account profile](../../../auth/production.md#optional-hosted-inference)
and the applicable account permissions. Never put a key in Web, an MCP tool, an
example, a recorded fixture or the task. The adapter admits a dated model snapshot supporting
JSON output and between 16 and 32,768 output tokens. The operator chooses and verifies the
model, region, upstream spend ceiling and rates before enabling the account gate. An account
cap in Wallet units is independent of a provider-wide budget.

Mounting the adapter opens no account. Follow [individual admission](../access/gates/README.md#platform-agent)
for the two grants and their independent withdrawal. These reader tasks carry no staff
permissions. The [Account procedure](../../../../apps/auth/home.md#platform-administration)
continues to work with the adapter offline.

Remove the provider binding to stop new inference. Keep the original book and receipt keys.
Use the Economy recovery setting for outstanding obligations. A request already dispatched
may still settle. Verify usage independently before resolving an uncertain reservation.

## Calling sequence

1. The Website probes the account's viewer actions for both operations without sending a
   prompt. The trusted client renders the shared `inferencePrompt(task)` and computes
   `inferencePromptFingerprint` over the exact displayed text. A fresh ticket binds the
   result to the current product input. Private HTTP responses use `no-store`.
2. `POST /v1/inference/quote` requires `inference:quote`. Send the task and fingerprint.
   The server validates the closed schema, reconstructs the prompt and refuses a mismatch
   with HTTP 412. The signed-in account receives the verified fingerprint and expiring
   commercial terms. No provider request occurs.
3. Review the account, data disclosure, model, amount, units, prices and expiry. After
   approval, call `POST /v1/inference/run` with `inference:run`, the same task and fingerprint,
   `quoteId`, `authorizedMaximum` and a fresh `Idempotency-Key`. The
   [SDK](../../../../packages/client/src/inference.ts) provides both calls. A host must
   retain the original inputs and key for recovery, outside the model's context.
4. The [coordinator](run.ts) reviews the request digest and the locked quote through Economy.
   Only an acknowledged fresh reservation permits one dispatch. A changed quote, account,
   key or prompt cannot buy a different request. The replay check precedes current model
   limits. The stored output ceiling still governs an admitted old quote after a limit increase.
5. A verified response can incur usage even if generation stopped or product validation
   rejects the reply. After capture, Kernel rechecks the original reader's authentication
   epoch and both [direct grants](../access/gates/README.md#platform-agent) before sending
   usable text. If either grant is missing or access cannot be confirmed, the response
   contains the receipt and `text: null`. A replay also returns billing evidence alone.
   Use the original key on a lost response.
   If the old prompt is no longer supported, consult Wallet by quote ID. Never infer a
   released hold from an HTTP timeout, interrupted connection or stale approval.

## Bounded operation

The five tasks accept up to 1,000 request characters. A plan takes only that request.
An introduction adds one projected book. A comparison adds two to five numbered books.
Feed tuning adds up to twenty numbered excerpts. All use the same
[closed task contract](../../../../packages/operations/src/inference.ts). For a comparison,
the book numbers must be a complete permutation. A reason must cite an available field or
mark the evidence unknown. Only the reader can reorder the displayed matches, restore
their original order or start a separate native queue change.

`list_order` quotes only the reader's brief and 2–20 numbered titles, including titles on a
private list. Each title has at most 180 characters. Page positions from 1 to 100 must
increase, may skip positions and can name different occurrences of the same title.
The request ticket binds the [List reply](../../../../packages/operations/src/agent-handoff-list.ts).
No list ID, revision, filter, note, account or read permission goes to the provider.
A fresh request uses the same individual gates, one quoted maximum and one reservation.
The [editor](../../../../apps/web/src/library/collections/editor/README.md#suggested-list-order)
validates the complete order and rechecks the local selection. Inference cannot read a
collection, choose other entries, apply a move or save the draft.

The [provider](provider.ts) allows at most 1 MiB for an encoded request, 512 KiB for a
response and 16,384 UTF-16 units for the returned text.
The input allowance uses the encoded prompt byte count plus 512 tokens for fixed framing.
It is an admission estimate. Out-of-range actual usage requires reconciliation.

At most eight calls per listener can be in flight from reservation through answer delivery. The
30-second provider deadline holds no database connection or ordinary application permit.
The native HTTP host allows 40 seconds for this route. Settlement gets a fresh two-second
budget even after a caller disconnects. Returning text uses one more transaction within the
same budget after settlement commits. If a settlement acknowledgement is lost, return
pending evidence and no output. The recovery owner can reconcile the durable row. The
provider receives the quote ID as a request reference and the prompt as text, with tools,
redirects, streaming and response storage disabled. The ledger sees a request digest,
purpose, terms, times and trusted usage. It never receives raw model text or a provider key.
