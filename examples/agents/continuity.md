# Return to a private review

A reader wants to shortlist books from Planned. An assistant suggests rows on the first page,
the reader changes one choice and a different assistant picks up tomorrow. The owner can
finish alone, including after closing both assistants.

The [interactive task desk](task-desk.md), [owner commands](continuity.ts) and
[agent tools](../../apps/web/public/agents/skills/rezics-continuity/SKILL.md)
use the [same SDK](../../packages/client/src/agent/continuity.ts) and one private local SQLite
file per task. Nothing runs in the background. No hosted model or platform agent is needed.

## Start a shelf

Use a trusted installed checkout and a private terminal. Choose an absolute path in an existing
owner-only directory with mode `0700`. Use a new file, separate from a reader checkpoint, connection
or activity log. The host creates it with mode `0600`. Keep the directory, any rollback journal,
terminal history and backups private. This is local storage without application-level encryption.

Set `REZICS_AGENT_TOPICS=continuity` and `REZICS_AGENT_CHECKPOINT` in the host.
Choose a [personal connection](personal.md) in `REZICS_AGENT_SESSION` with enough lifetime for
multiple reads, or supply `REZICS_ORIGIN`, `REZICS_ACCOUNT_ID` and a matching account JWT in
`REZICS_ACCESS_TOKEN`. Keep `REZICS_AGENT_POLICY_FILE` in the assistant's environment and unset
it for the owner commands and task desk. The two hosts can use distinct connections for the
same origin and account. If you set `REZICS_AGENT_ACTIVITY`, the owner terminal records the
memo tools it calls. Review the checkpoint itself for local decisions and outstanding links.

| Review | Paired permission | Owner selection |
| --- | --- | --- |
| Planned | `agent_library:read` | The account's Planned entries, ordered by original Subject ID |
| Curated Collection changes | `agent_collections:read` | One `REZICS_AGENT_COLLECTION_ID` with access to curator history |
| Optional private memo link | Also `agent_memos:read`, `agent_memos:revise` and `agent_subjects:read` on the owner connection | Set `REZICS_AGENT_MEMO_ID` when starting a shelf. The assistant needs no memo grant. |

Run the following in the owner terminal. The local draft grant lets the host save decisions.
Review the exact source and who may see the data, then type `start`.

```sh
unset REZICS_AGENT_POLICY_FILE
export REZICS_AGENT_ACCESS=draft
bun examples/agents/continuity.ts start-shelf
```

Store the printed `REZICS_AGENT_TASK_ID` in the trusted owner and assistant configurations.
Give only the selected assistant host the printed `REZICS_AGENT_ASSISTANT_ID`. Both hosts use
the same local checkpoint. Never put these settings in model prompts or tool arguments.

To compare suggestions, edit your selection and check saved results in one private terminal,
open the [task desk](task-desk.md). Press **W** there to
[continue in My Library](task-desk.md#continue-in-my-library) with a private local copy.
The individual commands below also work on the same task.

```sh
bun --no-env-file examples/agents/task-desk.ts
```

## Review a page and come back tomorrow

1. Stage one page in the private terminal.

   ```sh
   bun examples/agents/continuity.ts step
   ```

2. An assistant with read access can now see the exact preview. The shared CLI and MCP entry
   take the same JSON arguments. The MCP client can call `continuity_status` with `{}`.

   ```sh
   echo '{}' | REZICS_AGENT_ACCESS=read bun examples/agents/cli.ts continuity_status
   ```

   For example, ask which entries could be different editions of the same book. Check those
   identities independently before acting. A title alone proves no relation.
   A draft assistant can also stage a page with `continuity_step` or suggest positions with
   `continuity_propose`. For a paired connection, use an owner-approved
   [host policy](approval.md) in `REZICS_AGENT_POLICY_FILE` for this task and assignment.
   Include the exact arguments, including any optional reasons, when approving a write.
   The task version and preview ID protect against choosing positions from an older page.
   For example, if the first preview is still at version 2, use its actual preview ID
   in place of the example below.

   ```sh
   echo '{"version":2,"previewId":"4b951a89-e53e-4239-a869-f79500bf14e7","selected":[2,4],"reasons":[{"position":4,"text":"Check this possible second edition."}]}' |
     bun examples/agents/cli.ts continuity_propose
   ```

   Only the owner sees these explanations on the current preview. Treat them as unverified.
   Give at most one single-line reason of up to 160 characters per selected position. A new
   proposal replaces the previous reasons. Keep private quotations and credentials out of them.

3. The owner reviews the page. For example, enter `2,4` to keep two available rows, or
   `none` to pass every available row. Press Enter to leave the page open. Confirm the
   exact selection. The local shortlist changes no Library entry.

   ```sh
   bun examples/agents/continuity.ts review
   bun examples/agents/continuity.ts pause
   ```

4. After a restart, check the saved counts and last page. To switch assistants, type
   `assign` in the owner terminal and put the **new** assignment ID in the next host.
   The old host immediately loses access to this task. Use `takeover` instead to remove
   the assistant entirely. Either action pauses an open review. Resume when ready.

   ```sh
   bun examples/agents/continuity.ts status
   bun examples/agents/continuity.ts assign
   bun examples/agents/continuity.ts resume
   bun examples/agents/continuity.ts step
   ```

   When an outstanding preview exists, use `review` in place of `step`. A page can have
   only unavailable rows and still have more to come. Even the last preview needs a decision.
   Read a saved result by number with the terminal's `outcomes` or the assistant's
   `continuity_outcomes`. Follow `next` and check status for unreviewed work.

## Review new Collection changes

Use `start-collection` in place of `start-shelf`. Enrollment takes a baseline at the current
head. After new activity, use the same step and review commands. The host calls the
[change reader](../../packages/client/src/agent/changes.ts) with only this Collection.
Keep or pass each change number separately, including repeated occurrences, edits and removals.
A completed window stays anchored to its original upper bound. Use `resume` on that completed
Collection to start checking later activity from the saved checkpoint.

A history gap can leave earlier pages partial. Check the Collection independently before
acknowledging the gap. The host records that acknowledgement and keeps a gap count with the
result. It cannot reconstruct missing changes. A failed or denied read leaves the position intact.

## Resolve a change or interruption

- The host checks a static JWT's account and any expiry before local decisions, including
  assignment and discarding a preview. Kernel authenticates and authorizes requests to the
  service. If your credential expires during review, restore access to the same account,
  reopen the same checkpoint and check `status` before deciding again. A sent link request
  may still take effect. Offline `revoke` and `purge` remain available.
- The host checks approval again inside the local transaction. If a lock wait outlasts
  the task, account access or Web copy, the previous checkpoint stays intact. Renew an
  open task before its existing deadline.
- A task version conflict means someone else acted first. Inspect `status` before deciding
  again. A different entry revision, incarnation or page membership during review requires
  a new preview. Use `refresh` to discard just the unfinished page, then `step` again.
- When the owner selected a memo, `review` offers to add one kept Subject. Confirm its ID,
  the memo ID and the memo's current version. This uses the existing private
  [memo revision](../../packages/client/src/agent/knowledge-memos.ts). Only a link changes.
  A shelf edit can still race the separate memo write. To undo the link, inspect the current memo,
  review the exact link slot and remove it with
  `knowledge_memo_revise` using the current version and a fresh key.
- If the memo is unavailable, use `review-local` to proceed with Library access alone.
  It cannot read, link or retry a memo. Acknowledging an outstanding action here gives
  up retries and preserves its recorded effect, including uncertainty.
- If the owner can read the memo but lacks permission to edit it or read the catalogue,
  save the selection locally or reopen the task with both permissions. A hidden link
  leaves the current state uncertain. Check the original memo before ending any retry.
- Before sending, the host saves the selected positions, exact target, expected version and
  retry key. If a reply is lost, open `review` again. Compare the current memo and wait until
  `retryAt` before retrying the original unchanged request. A changed memo or shelf blocks
  replay. A link now present does not identify the writer. Use `reconcile` to retain the
  reported effect without sending another command. An unknown result stays visible in
  `uncertainLinks` and the individual outcome even after the page is complete.
- Reconciliation checks both the shelf entries and the end of the page. If six entries
  are unchanged but a seventh arrived, the saved page reports `shelfChange: "end"` and
  the next step starts after the sixth. With changed entries (`"items"`), review from the
  preceding position again. The earlier approval and reported effect stay on their own page.
  Totals count reviewed rows across saved pages, so a repeated entry can count twice.
- `cancel` stops later work and retries permanently. Saved pages remain readable. Use
  `takeover` to withdraw an assistant's access while keeping the record for yourself. A
  pending write can still commit. Review the actual memo before taking another action.
- `revoke` immediately retires the local checkpoint and erases its head without a network
  call. Revoke the paired connection separately to end access to other tools. Neither action
  can recall delivered data or reverse a committed link.
- Access expires 30 days after start or explicit owner `renew` on an open task. A shorter
  account grant still controls every source read. No cleanup daemon runs. After revocation
  or expiry, run `bun examples/agents/continuity.ts purge` until `done` is true. Each call
  removes up to 16 pages. The remaining tombstone has only revocation and outstanding-work
  flags. An expired or revoked database cannot be enrolled again.

## Embed in a personal host

The host keeps the owner controller outside MCP. Use a different assignment ID after a transfer.
This example assumes the owner selected the path and paired connection, approved a shelf and
kept the printed or returned IDs in the host between launches.

```ts
import { createContinuityHost, rezicsAgent, type PersonalAgentSession } from '@rezics/client/agent';
import { openContinuityStore } from './reader-store.ts';

export function openReview(path: string, taskId: string, assistantId: string, personalSession: PersonalAgentSession) {
  const store = openContinuityStore(path);
  const continuity = { store, taskId, assistantId };
  const owner = createContinuityHost({ ...continuity, personalSession, access: 'draft' });
  const connect = () => rezicsAgent({ continuity, personalSession, topics: ['continuity'], access: 'read' });
  return { owner, connect, close: () => store.close() };
}
```

On first use await `owner.start({kind:'shelf'})` before calling `connect()`. A later
`owner.step(version)` stages the next page. Use `owner.review(version, approve)` with a callback
that presents the preview and returns the person's selected positions or `'cancel'`. A draft
assistant needs its own host authorization. Only pass the agent dispatcher to stdio.
For a token provider, Kernel requests check each returned token. Synchronous owner controls
do not call an asynchronous provider. Bind `host.isCurrent` to the provider's current local
account and approval when these controls need to follow its lifetime.

A custom `ContinuityStore.commit` must compare the expected version and save the next
head and optional page in one transaction. Call `isCurrent()` synchronously under the lock
just before committing. Roll back if it fails and return false on a stale version or
approval. Keep this callback local. It must not open the task store again or contact a service.

## Cost and evidence

One [tracked read](../../services/kernel/src/library/cost-entries.md#book-shelf-pages) returns up to
six ordered entries. Ordinary 15-minute page cursors cannot carry an overnight review.
`afterSubjectId` seeks strictly after the saved key even if that row was removed. This is a
live walk. Changes behind the key belong to a later pass. The host keeps entry IDs, revisions,
incarnations and availability. It fetches current titles and memo content for review without
copying those fields to the checkpoint. Optional assistant reasons are private free text.
Only the active proposal retains them, up to 20 × 160 Unicode characters (12,800 UTF-8 bytes
plus bounded field names and positions). They leave the checkpoint on replacement, submission,
discard, cancellation or revocation. They stay out of saved pages, retry records and activity
metadata. The assistant's original inputs, exact approval files and a deliberate owner
export of the open page can still contain them.

The Collection reader returns at most 20 changes per step, preserving the upper bound and the
next change number. Each saved page appends one row of at most 16 KiB and replaces a single
head of at most 64 KiB in one transaction. Storage grows with reviewed pages. Results use
an indexed page number. A review rechecks the selected source before and after the decision.
A link adds two memo reads and one conditional write. The active assignment and task version
fence concurrent saves. [Regression cases](continuity.test.ts) cover overnight continuation,
takeover, lost replies across a changing shelf, cancellation during transport, expiry, missing
history, private reasons and the task desk's return from a declined link to a local choice.
