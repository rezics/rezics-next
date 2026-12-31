# Curate a feed with AI

Describe what you want to read, for example “Show me how games reuse folk melodies, skip release ads,
but keep interviews with composers.” Open **Get AI suggestions**. The model can compare the meaning of
the current items even when their wording differs from yours. It also suggests phrases for future items.

**Review the full prompt** shows exactly what you can copy or run. Clear the ranking checkbox to send
only your request with the task instructions. When checked, the prompt includes up to 20 items from the
current batch, each with its displayed kind, a title of up to 96 characters and an excerpt of up to 160. Even short excerpts
can reveal private interests or members-only material. Check the text before sharing it.

- **Run on this device** uses the browser’s [Prompt API](https://developer.chrome.com/docs/ai/prompt-api).
  If the browser needs a model, choose **Download model and run** to start the download. Cancel to stop
  the request. Device, language and context limits vary.
- **Copy prompt** works with any model that can return JSON, including a local Ollama chat. Use a fresh
  chat without tools or private context. Paste the prompt there and bring the complete reply back to
  **Preview suggestions**. Keep this panel open. If your browser blocks copying, select the prompt manually.
  An external provider may retain text or charge you according to its terms.
- **Platform Agent · OpenAI with Wallet** appears for an optional [hosted request](../../../../docs/capabilities/knowledge/ai.md).
  Inspect the prompt, account, price and maximum first. Only sending an approved quote
  can bill a Wallet. Use **Preview OpenAI suggestions** to bring a valid reply into your draft.
  If you fold the panel while payment is unresolved, **Return to payment** reopens the same request.
  Check Wallet before retrying. A retry can start the original request if it never arrived.
  When the feed changes, check the original quote in Wallet. You can still stop waiting.
  Note an unconfirmed quote ID before editing the draft again.
  If you opened **Why this item? · Tune feed** and that item disappears during payment,
  the dialog keeps the original payment details. Close it and choose a current item
  to start a new request. You cannot retry the old request or apply its suggestions.
  Closing the dialog ends the local review. It cannot cancel a charge.

Check the draft and its preview before applying it. The model can suggest phrases to promote or demote,
exceptions to demotion, required or excluded terms, percentage limits and variety. The same
[eligibility and scoring rules](../../../../docs/capabilities/community/feeds.md#how-ranking-works-today) govern Web and
Agent previews. Editing the rules clears the proposed order.
The order applies to the reviewed items only. Later batches use the feed settings. The personal and device options
require no REZICS model subscription or provider credential in REZICS.

## Request and reply boundaries

[ModelAssist](model-assist.tsx) receives plain text already disclosed for the current reading session.
The caller retires it when the session ends. The [prompt builder](model-prompt.ts) projects the request,
numbered kinds, titles and excerpts explicitly. IDs stay in the tab. The prompt contains a fresh ticket so a
reply for an earlier batch cannot reorder a new set of items with the same numbers. Changing drafts,
editing the rules or closing the panel retires an ordinary transfer. During payment, edits pause and
the original request stays mounted for recovery. If the batch changes, retire its ticket even
if those entries return. Keep the receipt and discard the suggestions. A lost reply becomes
an unconfirmed charge. Never retry or quote a retired ticket. Reopen **Get AI suggestions**
for a fresh request. Hiding new offers in Settings leaves recovery for the same batch intact.

All paths accept one JSON object, optionally in a single Markdown code fence, up to 16,384 UTF-16
code units. It must return the same ticket, the [editable preferences](tuning.ts) and an exact
permutation of the supplied item numbers. Without items, the order must be empty. Unknown fields
invalidate the reply. The model cannot change learning permissions, choose sources or write preferences.
