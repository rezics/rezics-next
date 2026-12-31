# Hosted inference charges

[Wallet](../../products/economy/wallet.md) shows what the account approved and what the book charged.
Open **Hosted AI usage** or use `wallet.inference_history` from a client authorized for Wallet reads.
A [personal pairing](../../../examples/agents/personal.md) grants neither Wallet history nor spending.
The hosted task owner obtains consent, constructs the request, contacts the provider and verifies usage.
Only [Economy](README.md) moves funds. Use a disposable test book and synthetic provider evidence for development.

## Enable the owner

Match the Kernel installation with the [Account deployment](../../../services/auth/production.md#optional-hosted-inference).
The Website registration for hosted use includes quote and run. The staff client
`rezics-inference-reviewer` carries only the reconciliation scope. The personal [Reading
tools](../../../apps/web/public/agents/skills/rezics-reading/SKILL.md) need no spending or reconciliation scope.

Keep `KERNEL_ECONOMY_INFERENCE` unset to omit the meter, history and staff routes. Set it to
`recovery` to keep history and staff resolution available while new spending is closed. Both recovery
and full metering require the installed `KERNEL_ECONOMY_BOOK_ID`, `KERNEL_ECONOMY_NODE` and
[dedicated receipt keys](../../../services/kernel/src/command/docs/execution.md#receipt-storage-keys).
Keep the book and its obligations together across restarts. Retain every receipt key version in use.

For full metering supply a JSON object with these fields. No model, price, provider or account is implicit.

| Field | Required value |
| --- | --- |
| `model` | Exact model identifier for this provider binding, 1–128 characters |
| `priceVersion` | Unique version within the book. A new rate, recipient, model or asset needs a new version. |
| `assetId` | Transferable asset already installed in the book. Its scale is fixed. |
| `recipientId` | Dedicated unrouted UUIDv4 wallet for proceeds |
| `inputPerMillion`, `outputPerMillion` | Nonnegative decimal integer strings in minor units per million tokens. At least one rate must be positive. |
| `dailyLimit` | Positive decimal integer string in minor units per account and asset, per UTC reservation day |
| `maxInputTokens`, `maxOutputTokens` | Positive integers through 2,147,483,647 |
| `quoteSeconds` | Integer from 1 through 86,400 |
| `reviewSeconds` | Integer from 60 through 604,800. Allow time for dispatch, the provider deadline and posting. |

Rates and limits fit signed 64-bit integers. The quote and settlement multiply each token count by its
corresponding rate using integer arithmetic, add both products and round up once after division by one
million. The [fixture](../../../services/kernel/test/economy/inference.test.ts) prices 20 input and 20 output
tokens at 1,000,001 and 999,999 test units per million. The maximum is 40. Two measured input tokens and
one output token cost 4 units. The other 36 become available in that same commit.

## Authorize one request

The [Platform Agent](../../../services/kernel/src/access/gates/README.md#platform-agent) requires
the reader's current Website session, own-account authority and the specific hosted operation scope.
Quote and reservation each lock and recheck both direct Global grants, `gate:platform_agent` and
`gate:economy`. Wallet history needs no Platform Agent grant. A Wallet read grants no spending authority. Through the
[typed meter](../../../services/kernel/src/economy/inference.ts), the hosted owner does the following.

1. Quote a bounded request for the authenticated account. The [hosted request](../../../services/kernel/src/ai/run.ts)
   digest binds the adapter version, purpose and exact prompt. The quote separately fixes the model,
   token limits and prices. Return those terms with the quote ID, asset, scale, maximum and expiry.
   A quote leaves the balance unchanged.
2. Obtain explicit approval of that quote and maximum. Submit the same request, quote ID, authorized
   maximum and command key. The reservation transaction rechecks account admission, request identity,
   expiry, current limits and available funds. It commits the daily commitment, wallet hold, protected
   allocation and single dispatch decision together. Send to the provider only on `dispatch: true`.
3. After an interruption retry with exactly the same key and operands. A committed reservation replays
   with `dispatch: false` and its latest receipt, including after price rotation. Another key cannot spend
   the quote. A changed request cannot reuse the first key. A definitive refusal for balance or daily
   limit requires a fresh quote and approval even after funds become available.
4. Settle by original account and quote ID using the trusted provider outcome. Verified counts within
   the bounds capture the measured cost and release the remainder. Zero cost and a confirmed unbilled
   failure release the entire hold. A missing or inconsistent response keeps the allocation protected.
   Trusted resolution can finish the original obligation after account access changes. The next read
   and any new spending still require admission.

## Read and reconcile

`GET /v1/economy/inference` uses `wallet:read`. The typed client calls
`client.economy.inference.get({ query: { limit: 20 } })`. In Wallet, choose **Hosted AI usage**.
The newest reservations come first. Receipts expose purpose, model, quote terms, status, measured tokens
and cost. A pending cost is null. A confirmed release costs zero. Neither view exposes account or proceeds
wallet identifiers, prompt or reply text, request hashes, command keys or staff evidence.

If a settlement acknowledgement is lost, the response can contain the original `reserved`
receipt even after the charge or release has committed. Check Wallet by quote ID before
approving another request. An exact replay can recover the latest receipt without repeating
a committed dispatch.

When provider work is uncertain, stop dispatch. A lost acknowledgement or crash becomes reviewable at
the stored review time, even if no process recorded the failure. Expiry never frees a protected allocation.
An operator needs the current direct Economy grant, client scope and Global Context authority for
`inference:reconcile`. This applies to discovery, list, command and replay.

1. Read `GET /v1/economy/inference/reviews` for outstanding receipts, oldest review time first.
   Match the quote ID to independently verified provider evidence. Keep the hold while the outcome is unknown.
2. Send `POST /v1/economy/inference/reviews/{quoteId}:reconcile` with a fresh structured
   `Idempotency-Key`, an opaque UUID `evidenceId` and an `outcome`. Use
   `{"kind":"verified","inputTokens":2,"outputTokens":1}` for verified usage or
   `{"kind":"failed"}` for a confirmed unbilled failure. A staff-verified overrun records the counts
   and caps the charge at the approved maximum. No arbitrary amount, payer or destination is accepted.
3. Retry lost responses with the same evidence, body and key. The settlement, operator, unique evidence
   reference and command receipt commit together. Refresh the queue for newly due work.

## Cost and continuation

Two simultaneous requests can each fit under a daily cap while their sum exceeds it. The owner serializes
the account's reservation decisions, probes at most four receipt key versions and updates one account,
asset and UTC day counter. It counts completed charges and open maxima together. Resolution restores
unused capacity to that same day. Each decision locks a single quote and a fixed number of wallet rows.
A quote retires at most eight expired unused quotes from an indexed queue.

History and review seek separate partial indexes by time and quote UUID. Pass each response's `next`
unchanged as `after` until null. Each page reads up to `limit + 1` entries with a default of 20 and a
maximum limit of 100. A thirteenth Wallet request can be the first unresolved hold beyond the Website's
12-row page. Its continuation keeps the selected statement and balance page intact.
