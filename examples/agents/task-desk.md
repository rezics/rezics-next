# Review a private Agent task

Your assistant picked two books called *The River Atlas*. Open the task in your own terminal,
compare the two Subjects, keep just one and check the saved result. You can finish alone or
let a different assistant handle the next page.

## Open the desk

Start with an [approved Planned shelf or Collection review](continuity.md#start-a-shelf).
Use the same trusted checkout, account, origin, `REZICS_AGENT_TASK_ID` and
`REZICS_AGENT_CHECKPOINT`. Use the owner's [personal connection](personal.md) or account
credential. Keep credentials and assignment IDs out of model inputs. The desk needs no assistant ID.

```sh
unset REZICS_AGENT_POLICY_FILE
export REZICS_AGENT_TOPICS=continuity
export REZICS_AGENT_ACCESS=read
bun --no-env-file examples/agents/task-desk.ts
```

Use a private interactive terminal with arrow keys. This command reads one existing task.
It opens no listener and uses the [owner host](../../packages/client/src/agent/continuity.ts)
and its private checkpoint directly. No model runs. A read session can inspect the current task,
its proposed choices and saved results. To make decisions, reopen with
`REZICS_AGENT_ACCESS=draft`. The source still checks your permissions.

Use **↑** and **↓** to move between items and **←** and **→** or **Page Up** and **Page Down**
to read a long screen. **Esc** goes back. **Q** quits from the task. **Ctrl+C** closes the desk.
An interrupted request may still commit. Keep terminal recordings and scrollback private.

## Continue in My Library

To compare the two books side by side with their suggested reasons, use REZICS Web on
the same device. Sign in to the same account and keep the terminal open.

1. On the task, press **W**. Check the account and task, then type `export`. The desk
   reads the latest preview. Without an open preview it shows the last saved page or
   progress alone. To inspect any saved page, press **O**, go to the page and press **W**.
2. Open **My Library → Shelf → Organize → Review agent task**. On a phone, Organize is the
   folder with a gear. Choose the temporary `review.json` shown in your terminal. Keep it
   private. The browser reads it locally. Closing the review discards the browser copy.
3. Compare the short references beside matching titles. Expand one for its full ID and
   revision. Saved pages record the original decisions by ID. Only a running draft with a
   current preview accepts edits. Resolve a pending link, a stale page or missing history
   in the desk. A completed task can still have gaps or unknown link outcomes.
4. Check the items to keep. An empty selection passes all available items on this page.
   Choose **Get selection code** after the last item. Editing again clears the displayed
   code. Type or paste the current code in that same terminal and press **Enter**.
5. Check each item again in the desk. Press **Enter** to inspect the final choices.
   Type `save` to record this page locally or press **Esc** to go back. The desk reads
   the saved result back. Prepare the next page in the terminal and export it separately.
   Use the [terminal review](#decide-one-page) for a memo link.

The desk hides the task when the task, paired connection or manual account token expires.
The copy expires at that same deadline or after ten minutes, whichever comes first. A copy
already open in a browser cannot see a revocation or a newer decision. The desk checks its own
original export, expiry, task version, preview, permission and source again. If the copy
expires while the desk waits to save, the open preview and previous decisions stay intact.
The code only suggests positions. Treat the file, text and code as unverified. Never send them to an
assistant. If the desk closes, a name or permission changes, or a code fails, reopen the
task and make a new export. The browser never connects to the desk.

The file contains up to 32 KiB of private progress and page data, including account, task
and item IDs, titles and suggested reasons when available. It contains no credentials,
assistant assignment, memo IDs or write keys. The desk creates a temporary owner-only file
and removes it when you return, cancel or time out. After a crash, remove a leftover
`review.json` at the displayed location. Delete any copies separately. Expiry cannot erase
them or clear the system clipboard.

## Decide one page

1. Check the task and assignment with **T**. **R** reloads activity from another host.
   The counts cover saved decisions. The open page still needs review, even if it is empty
   or every item is unavailable. Press **Enter** to prepare a page when none is open.
2. Inspect each proposed **Pick**. Treat titles and assistant reasons as unverified text.
   Compare the full Subject, entry revision and incarnation in the focused row. For a
   Collection check the change number, operation, occurrence and member revision. A single
   occurrence can appear more than once.
3. Press **Enter** to review. A suggestion starts as an editable selection. Use **Space** to
   keep or pass the focused item, or **X** to clear all choices. For the two books, move to
   the one you want to pass and press **Space**. Unavailable items stay skipped. Choosing
   nothing passes all available items on this page.
4. A paired owner needs `agent_memos:read`, `agent_memos:revise` and `agent_subjects:read`
   to add a link. If you selected a private memo at enrollment, **M** keeps the focused book and proposes
   one link. Press **M** again to withdraw that choice, or use it on another book to move
   the link. **L** from the task opens a local review without reading or writing the memo.
5. Press **Enter** to check the complete decision. Read through the last screen. Type
   `save` to save locally or `link` to also update the displayed memo at its exact version.
   **Esc** at confirmation preserves your edits. **Esc** in the editor discards them.
   The Library and Collection stay unchanged.
6. The desk reads the saved page back from the host. **Esc** returns to the task.
   Use **Enter** for the next page. To check results later, press **O**, then **P** or
   **N** to move between saved pages or **G** to jump to a page number. The last saved
   page can still have unreviewed work after it.

Results keep identities and decisions. A returned memo version records the response to the
approved write. Check the memo itself for its current state. The progress counts cover reviewed
rows across saved pages, including unavailable rows and any decisions revisited after a shelf change.

## Manage access

**P** pauses or resumes an open task. A paused assistant can still read. On a completed
Collection, resume checks for later changes. Use **T** for other commands. Each confirmation
shows the task, account, version and consequences.

| Command | Effect |
| --- | --- |
| **T** Take over | Remove the assigned assistant and pause active work. Keep the preview for yourself. |
| **A** Assign | Retire the old assignment, pause active work and show the new ID. Put it only in the chosen trusted assistant host. It can see private pages and results. |
| **E** Renew | Extend an open task by setting its expiry to 30 days from now. Account limits still apply. |
| **C** Cancel task | Stop future steps and retries permanently. Saved results remain readable. |
| **V** Revoke checkpoint | Permanently retire the local task and lose access to results. Save any recovery details first. |

To retire a task without a connection, use `bun examples/agents/continuity.ts revoke`.
[Remove retained pages](continuity.md#resolve-a-change-or-interruption) separately. Revocation
cannot withdraw a sent write or disconnect other tools.

## Recover without guessing

- **The task changed.** Reload and inspect the latest saved result before acting. A change
  to the local checkpoint closes an open decision. If the shelf changed, **D** discards
  a stale preview while preserving the saved position. Prepare a new page.
- **A memo write is pending.** Resolve it first. Compare the reported effect, current link
  and memo version. A present link cannot identify its writer. Retry is available only for
  an eligible unchanged request after its retry time. Reopen the decision to check again.
  Reconcile ends retries and keeps the reported effect, including uncertainty. Local review
  permits reconciliation without checking the memo. A changed shelf may require another
  page or a repeat from the previous position.
- **Collection history is missing.** Review the current Collection independently before
  typing `gap`. The task records the gap and keeps coverage partial.
- **Access failed.** Check the owner connection and expiry. If only memo access failed,
  reload and choose local review. No command is replayed automatically.
