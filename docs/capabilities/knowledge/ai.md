# Model assistance and reader control

A task starts with an explicit reader action. Its product owner defines the allowed inputs,
the proposed result and how the reader can correct it. A model has no implicit permission
to read a Library, publish a rating, change a feed, edit a queue or spend from a Wallet.

| Task | What a model can receive | What the product does with a reply |
| --- | --- | --- |
| [Pick a book](../library/reading-choice.md) | A reader's request and the supported filters | Validate a proposed plan. The reader selects the source. The SDK compares real records. |
| Compare matches | A request and public facts for two to five numbered matches | Validate one reason per book and the full order. Review and rearrange only the selected positions. The queue needs separate confirmation. |
| Personal introduction | A reviewed request, title, languages, character count and selected public descriptive traits | Show short plain text beside the evidence. No automatic review, link, warning override or book mutation. |
| [Find music for a scene](../catalogue/open-music.md) | Scene and vocabulary, or the request and numbered titles and excerpts | Review an editable plan or accept a complete permutation of one disclosed page. Use a personal model only. |
| [Tune a feed](../../../apps/web/src/feeds/model-assist.md) | A request and up to 20 optionally selected, numbered summaries | Validate the order and draft rules. The feed still decides eligibility, and the reader decides whether to save. |
| [Arrange part of a List](../../products/personal/collections.md#ask-your-assistant-to-arrange-entries) | A request and 2–20 selected titles with their positions, including any private titles you approve | Validate the order and reasons, then recheck the original selection. The reader can keep positions fixed, rearrange and undo before saving. |
| [Review a selection](../../products/platform/agent-handoff.md) | Only the approved passages, comparison or graph evidence, filters or shelf fields | A personal assistant returns an editable proposal to the original visit. Check the ticket, selected identities and current version. |

The [task contracts](../../../packages/operations/src/inference.ts) and
[Web exchange](../../../apps/web/src/ai/model-exchange.tsx) keep these choices independent of
the model. The task uses a fresh ticket. Changing its input invalidates an old reply.
Keep book facts, private state and the presentation language distinct. Treat both record
text and model output as untrusted. A valid JSON shape establishes neither intent nor truth.

## Display choices

In **Settings → Display → AI assistance**, readers can hide personalized book introductions.
Individually admitted readers can also hide or restore the Wallet option. These switches
only change this browser. A blocked storage write applies to the current tab. Neither setting
sends text, grants access or approves a charge.

An introduction already opened for a book keeps its prompt and answer until the reader
leaves that interaction. A submitted payment keeps its status, receipt and recovery actions
even if another tab hides new offers. If access cannot be confirmed after payment, the same
reader keeps the receipt and Wallet link. The page discards the answer, withdraws other
offers and stops further submissions. Changing accounts clears the previous reader's review.
Manual filters, copy and paste for book plans and feeds, and direct agent operations stay available.

## Choose a provider

1. A **personal agent** can use the [Reading skill](../../../apps/web/public/agents/skills/rezics-reading/SKILL.md)
   or [Feeds skill](../../../apps/web/public/agents/skills/rezics-feeds/SKILL.md) through CLI or MCP.
   The host chooses its own model and may offer a separately paid service. REZICS charges
   no inference fee for this path. Disclose only approved sources to the host. A read grant
   reaches no paid operation in the model tool registry.
2. **Copy prompt** and paste the reply, or run an available **on-device model**. Open
   **Review the full prompt** to inspect the text. On supported devices, **Share prompt**
   offers just that text to an app you choose. Keep this panel open and paste the complete
   JSON reply here. If you cancel or sharing fails, you can still copy the prompt.
   A custom app can call `inferencePrompt` and validate book
   responses with `readBookAnswer` from `@rezics/operations/inference` without a REZICS model
   key or paid account. The pasted reply carries the original ticket.
3. **Platform Agent** is optional and closed by default. Only an individually
   [admitted reader](../../../services/kernel/src/access/gates/README.md#platform-agent)
   sees its Wallet option for book plans, shortlist comparisons, introductions,
   feed tuning and selected List ordering. It has no operator role. The reader sees the provider, prompt,
   account, model, rates, maximum and expiry before deciding to send. A quote goes to
   REZICS only. Each paid call needs its own reviewed approval. Reject a stale prompt,
   including after a staged client update. A failed or unavailable personal model cannot
   switch to paid inference automatically. Planning, comparing matches and requesting an
   introduction are separate decisions. Discard a quote before payment to start over.
   Stopping a submitted request ends the wait. Return to payment to recover an interrupted
   request using its original key. If settlement is unknown, keep the quote ID and check
   Wallet before changing results or requesting another quote. Closing the view ends local
   recovery. A settled receipt can survive even when the answer cannot be recovered.

## Operating boundaries

The product controls which data leaves its surface. Personal selection happens after plan
review. Do not send shelf snapshots, ownership, reading history, private notes, warning lists,
links or account identifiers as book facts. A reader can include identifying text in their
own request. A connected personal model can see the tools and data the host discloses.
Feed excerpts and List titles may contain private text. A paid List request omits the List
identifier, notes, filter and other entries. The [separate whole-result review](../../../examples/agents/list-review.md)
stays with the personal host. Closing or resetting a draft cannot recall a request already
copied or dispatched.

[Kernel](../../../services/kernel/src/ai/README.md) accepts the fixed task union, compares the
displayed prompt, selects the installed adapter and settles verified usage.
[Economy](../economy/inference.md) owns metering, integer prices, per-account daily commitments,
idempotency, allocation, capture, release, receipts and authorized resolution. Usage can be
billable even when the reply fails product validation. Review ambiguous work in Wallet
before approving a new quote. No prompt or answer is stored in a receipt.

[Benchmark runs](../benchmarks.md) use operator-approved execution and a separate funding
decision. External evaluation evidence and user-provided results do not authorize a paid
run. A sponsor grant never authorizes a reader Wallet charge.

For a new task, define an exact projection, a bounded proposal and independent evidence
checks. Offer the same provider-neutral exchange and agent operations. If hosted execution
is intended, register its explicit purpose in Economy, surface its quote and recovery path,
and update the shared disclosure and access descriptions. Keep model output separate from
reviewed writes.
