---
title: "Ask your assistant about a selection"
description: "Share a selection and review a cited answer, edited passage, set of filters or suggested order in the same visit."
---

Open a selection in REZICS Web, write a short request and choose **Review the full prompt**.
Check the wording, version and facts you are about to share. The prompt includes your
request and a ticket for this round. Keep the review open while you work.

- **Copy prompt** and paste it into an assistant you trust. On supported devices you
  can also share the prompt from its preview. The receiving app may keep your text
  or charge for its use.
- If your browser offers a model, you can run it from the same panel. Check the
  download notice first.
- A personal assistant with [agent tools](agents.md) can use the
  [handoff guide](../../../apps/web/public/agents/skills/rezics-handoff/SKILL.md)
  to inspect the prompt and prepare a response locally. These tools need no account
  connection. A model still sees the material you supply.

Paste the assistant's JSON reply and choose **Preview suggestions**. A browser model
opens the same review directly. Check each proposed change before continuing.

## Revise part of a draft

In Notes or the Studio manuscript editor, select the exact words and choose
**Ask assistant**. For example, ask to shorten the first two sentences without
changing who is speaking.

The prompt includes those words in numbered parts, a draft indicator and the saved
version reference when one exists. Changes in formatting and paragraph breaks start
new parts. Select ordinary text from paragraphs or headings, up to 20 parts and
4,000 characters. Some symbols count as two. Leave links, spoilers, embedded content
and nested blocks outside the selection.

Edit a replacement directly or clear **Use change** to keep the original part.
**Ask again** starts from the checked edits and the untouched text. **Back to changes**
returns to your review. **Apply selected changes** returns to the edited passage.
Use Undo to reverse the whole edit. Save the draft when ready. If you already
chose to keep a visitor memo on this device, edits save in that browser automatically.

## Refine a book search

In [Pick a book](../../capabilities/library/reading-choice.md), choose **Refine with my assistant**
after searching. Try asking for shorter books with the same mood. The prompt includes
the source type, scan progress and current filters, including unresolved criteria.
Check any matching or uncertain examples you want to include. A source such as
**My bookshelf** can reveal that you track a title. The search address, individual
copies, reading sessions and queue positions stay in Web.

The examples come from the current shortlist. Reaching the end of a source does
not put every result into the prompt. Choose the filter changes to keep and select
**Continue to filters**. Edit the values and choose **Find books** to search the
same source again. You can refine the new results in turn. Adding a book to
Read next is a separate decision.

## Review shelf priorities

On the tracked shelf, check entries across pages and choose **Suggest priorities**.
On a phone, open **More selection actions** first. Pick up to 16 entries and check
the titles and editions. The assistant receives numbered labels and entry revisions.
Use **Ask again** to share checked draft priorities. Saved notes and proposed notes
stay in the review. Compare each proposed edit with the current entry before
[confirming it](../../capabilities/library/entry-selected-correction.md).
Cancelling the rest leaves confirmed edits in place.

## Suggest a shelf status

If your assistant sent a [private status proposal](../../../examples/agents/library-entries.md#propose-a-status-for-a-selection-in-web),
choose **My Library → Organize → Open status proposal** in the same account. Choose the
JSON file. Library checks up to 16 entries across pages and leaves your shelf selection
alone. If an entry has changed or was replaced, ask for a new proposal.

To start from Web, select up to 20 entries on one Library page and choose
**Review selection → Suggest a status**. The numbered prompt shares titles, editions,
status choices and current statuses.

Uncheck entries you want to leave alone and edit the status. Choose **Preview checked entries**.
Check which statuses are public before you confirm. Each keeps its audience.
Moving to In progress may also start a private follow. If a reply is lost, check
the operation or retry the same confirmation in this visit.

## Ask about evidence

- While [reading a book](../../../apps/web/src/books/reader/reading.md#ask-about-a-passage),
  select the words you want explained. The assistant sees the excerpt, its chapter
  reference and position. Check each quotation against the passage. You can edit
  the answer and keep it in Notes with links back to the text.
- At [a saved place or bookmark](../../../apps/web/src/books/reader/progress.md#review-changes-at-a-saved-place),
  compare two available publications. Check the excerpts and their positions
  before asking. Review the quotes for each version separately. Opening either
  chapter keeps your saved place.
- In [a relationship graph](../../capabilities/catalogue/connections.md#check-selected-relationships-with-a-personal-assistant),
  choose up to eight public statements. Inspect the direction and evidence for
  each question you keep. Return to the checklist from the toolbar. It clears
  when you leave the graph or change filters or branches.
- When [comparing two entries](../knowledge/analytics.md#ask-an-assistant-about-the-evidence),
  choose the statements to share. Check both sides of a difference, edit the findings
  and keep the sources you want. Opening a private draft leaves both entries unchanged.
- In [a manual list](../personal/collections.md#ask-your-assistant-to-arrange-entries),
  check the entries to reorder. Review reasons, keep some positions fixed and undo a
  change before saving. If you have early access, you can also ask
  [Platform Agent](../../capabilities/knowledge/ai.md#choose-a-provider) about 2–20 selected
  titles. Check the titles, including private ones, and the Wallet price before paying.
  To consider the [whole filtered result](../personal/collections.md#consider-the-whole-filtered-result),
  approve the separate list request with a connected host. Copying a prompt alone shares
  only the selected entries.

## Stop or start again

**Revoke request**, edit the request or close its panel to retire the ticket here.
Revoking cannot recall copies from the clipboard or another app. If a reply is
rejected, check that it contains only the JSON object from this round. If you
changed the selection, draft, account or visit, start again with the current
material. Only the original visit can apply a proposal. Normal access checks
and conflict handling still apply when saving.
