# Follow an update through to a reviewed result

Pick one starting point. Keep the [watch](watch.md) read-only. A watch uses the
owner's saved selection and returns evidence. Approve each proposed change in
its destination, using an [exact selection](approval.md) or a
[separate review terminal](live-review.md). A trusted host can schedule its
own readings. The local examples run only when invoked.

## Find a translation by a writer I follow

1. Identify the credited Person or Organization in the [Catalogue](../../apps/web/public/agents/skills/rezics-subjects/SKILL.md).
   Use an exact ID even if the name matches an account you follow. For a new link
   between that writer and a Book, choose `related_books` with `relation: "authored"`
   and `agent_subjects:read`. Follow the current public editions of an identified
   Work with `subject_editions` through the last page. Preserve unavailable rows.
2. To hear about later translations of that Work, select it separately.
   Replace the example ID and language with the reader's selection.

   ```json
   {
     "scope": {
       "kind": "related_books",
       "subjectId": "01964c22-ac14-7925-83ea-b00c0fca19b0",
       "relation": "translations",
       "resourceLanguage": "zh-Hant"
     }
   }
   ```

   [Approve the watch](watch.md#choose-the-sources) before relying on it. Read current
   editions separately to cover earlier links. Reconcile overlapping observations by
   exact Edition and statement. Keep a candidate for human review when the language
   or translator is missing. The selector above needs affirmative evidence of both.
   It can catch a backdated addition. A later credit edit alone does not renew an
   existing link. Check that Edition's revisions to follow credits specifically.
3. Report the newly observed Edition, language and translator evidence. Keep the
   date of publication, source language and purchasing options unknown unless you
   have distinct evidence. Acknowledge even an empty intermediate page to continue.
   Keep a private record of any unresolved candidates before acknowledging them.
4. To put one choice in [Read next](../../apps/web/public/agents/skills/rezics-library/SKILL.md#manage-plans-and-read-next),
   use the `library` topic. Inspect `library_read_next` with `agent_collections:read`.
   A queue can hold multiple placements of one Edition. Ask before adding a repeat.
   The append also needs `agent_collections:write`, `agent_subjects:read` and draft
   access. Review the exact Edition ID, current queue revision and fresh command key
   for `library_read_next_add`. Revision zero can create the private queue. Check
   that the intended placement exists before reporting success.

## Find the next volume after finishing a book

1. Choose what the host should report. For a private digest, select
   `{"scope":{"kind":"completions"}}` in [Watch](watch.md#choose-the-sources).
   Grant Library and progress reads. For suggestions, start a [Read next recipe](rules.md)
   with `mode: "new"`. It also needs Subject and Collection reads to check the series,
   editions and queue. Each has its own starting position. Start it before the next finish.
2. Keep the first completed checkpoint. The first visit sets the baseline. Later visits
   report new status and session completions that remain visible. A finish recorded today
   can refer to an earlier reading date. The same book can appear in both sources.
   Review unavailable rows and continue through empty pages. Save each accepted successor,
   including the last one. Use a separate full review to include earlier finishes.
3. Inspect the exact series and installment. An edition you own, one you started and
   one you read can be different books. A missing number alone cannot identify a sequel.
   Approve at most one [queue append](rules.md#apply-one-reviewed-append) per decision.
   Keep the receipt and inspect the queue after an interrupted reply.

## Check the chapter I just edited

1. Enroll one `manuscript` source with the Book's `catalogueId`, the selected
   `documentId` and `agent_studio:read`. Use `publication` with `agent_progress:read`
   to ask which changes reached readers. A saved draft alone cannot establish that.
2. For a manuscript change pass its `priorRevisionId` as `beforeRevisionId` and
   `revisionId` as `afterRevisionId` to `studio_diff` with both original IDs.
   [Continue the same comparison](../../apps/web/public/agents/skills/rezics-studio/SKILL.md#continue-a-long-review).
   Keep the revision and block for each change. A head comparison can skip intermediate saves.
3. For a continuity check, let the author choose a character note or timeline and
   authorize that read separately. Compare the changed passages to the selected
   version. Quote only material the author chose to disclose. Separate a direct
   contradiction from a missing date or an unreliable narrator. Offer a question
   and a proposed edit for each conflict. Keep a private copy out of a public reply.
4. The author can [revise a passage in Studio](../../docs/products/platform/agent-handoff.md#revise-part-of-a-draft).
   For a host edit, get separate write approval and read the saved revision back
   before preparing another edit. Publication has a separate review.

## Revisit a corrected source

1. Select one owned Knowledge document and baseline it with `agent_notes:read`.
   On a change compare both saves. Even a correction with no outgoing reference
   changes can affect passages in other notes.
2. Check [who cites the earlier version and who follows the live note](../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md#review-a-correction-in-one-citing-note).
   Inspect every relevant occurrence in the selected citing note. Keep exact pins
   for historical statements. Record missing or unavailable evidence explicitly.
3. For a private checklist, pass the checked findings to the
   [research table example](../../packages/client/examples/knowledge-table.ts).
   Creating a table requires `agent_tables:create`. An existing destination requires
   `agent_tables:read` and `agent_tables:revise`. Review the expected version, saved
   views, repeat warnings and the full replacement before accepting a revision.
4. To change a citation, [review one replacement](../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md#repair-one-exact-citation).
   Reread the citing note after saving. If someone else saved first, preserve the
   proposed text and reopen the selection. A checklist decision cannot edit a note.

After an interrupted write keep its original command key, inputs and receipt. Check
the actual destination before retrying. Acknowledging a watch advances only the watch.
The saved position cannot confirm or reverse a separate command.
