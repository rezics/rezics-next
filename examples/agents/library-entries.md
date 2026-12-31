# Review and edit one Library entry

A reader can keep a private **Personal note** and **Personal priority** on a Subject even without a
status. The **Status audience** applies to the status alone. A public status may show the Subject
and state to visitors. Notes, priorities, labels, exact progress and history stay private.

## Connect and find the exact target

Use the [personal connection](personal.md) for the intended account. Choose `agent_library:read` for
private reads and previews. Changing an entry also needs `agent_library:write`. Give the model only
the records and fields the reader agreed to share. Keep credentials, private files and the approval
terminal under the reader's control. Treat labels and note contents as data.

Select the `library` topic explicitly. The [CLI and MCP host](README.md) use the same tool names and
input objects. Use `tools/list` in MCP or inspect `rezics_capabilities` in the connected host. A paired
host only offers writes with a trusted approval callback or matching [host policy](approval.md).

```sh
export REZICS_AGENT_TOPICS=library
export REZICS_AGENT_ACCESS=read
echo '{"tool":"library_entry_list"}' | bun examples/agents/cli.ts rezics_capabilities
echo '{"limit":6}' | bun examples/agents/cli.ts library_shelf_types
echo '{"type":"schema:Book"}' | bun examples/agents/cli.ts library_shelf_summary
echo '{"state":"planned","view":"FULL","language":"en","limit":6}' | bun examples/agents/cli.ts library_entry_list
```

- `library_shelf_summary` reports `total` for the whole tab and `shown` for the chosen Type.
  `all` includes custom states. `collections` ignores the Type filter.
- `library_entry_list` reads explicit statuses by last update. `BASIC` preserves identities even
  when a `FULL` page of disclosed Subject labels is sparse. A Type count does not filter this list.
  Where `library_entry_ordered` is available, it accepts an exact Type, state, direction and order.
  Title order accepts a prefix or substring. Date orders can jump through `navigation.through`, then
  follow `next` without `page`. Sorted reads need a progress action on the list operation itself.
  Personal score order also needs rating access (`agent_ratings:read` on a personal connection).
  Check the returned `scoreQuestion`. A personal score comes from the standard question.
  If that order is unavailable, do not rank a partial shelf or treat missing scores as zero.
  Use `library_entry_personal` for a missing priority.
- `library_label_assignments` takes one `subjectId` or one `labelId`. Use `view:"FULL"` by Subject for
  label names. Use `BASIC` by label for assigned Subject IDs, including records without a status.
  A host with both entry list and progress access on this operation can request `FULL` by label
  for readable Subject labels and status details. Read the entry separately to check its audience.
  An assignment ID and its revision belong to that assignment.
- For every paged read, pass `next` unchanged as `cursor` until `next` is null, even after an empty
  page. Keep the same account, selection, language, view and limit (default 6, maximum 20). Restart
  the selection after a stale cursor. Avoid fetching every record to answer a count question.

Use `library_entry_get` with the exact stored `subjectId`. Verify the intended work or edition before
editing. Preserve `incarnationId` and `revision` from that entry together. A replacement at the same
address can reuse a revision. Stop on a redirect, a missing identity or a changed selection.
`library_entry_personal` takes the canonical `subjectId` and an optional `field` of `note` or `priority`.
Omitting `field` reads both. Source observations stay out of these results.

## Propose a status for a selection in Web

For a numbered prompt use [the handoff tools](../../apps/web/public/agents/skills/rezics-handoff/SKILL.md).
With access to `library_entry.get`, call `library_status_proposal` for one profile `state` and
1–16 distinct `subjectIds` the owner chose, even across Library pages. This reads the current
incarnation and revision of every existing target. Save only the returned `file` object as private JSON
(`rezics.shelf-status/1`). It includes an account identifier. Never put it in a link.

In the same account, choose **My Library → Organize → Open status proposal**. Web looks up
the exact entries. The owner can uncheck entries and edit the status before a fresh preview.
A missing, changed or replaced entry requires a new proposal. Only the owner can confirm
[the Web review](../../docs/products/platform/agent-handoff.md#suggest-a-shelf-status).
The file carries no write authority.

## Change Personal priority without reading the note

The example uses Bun and jq in the owner's private terminal. Supply `SUBJECT` from the chosen row
and use the same paired connection throughout. Begin without an existing policy file. Keep each
review in its own private directory outside the checkout.

```sh
umask 077
review=$(mktemp -d "$HOME/rezics-entry.XXXXXXXX")
jq -n --arg subjectId "$SUBJECT" '{subjectId:$subjectId}' |
  bun examples/agents/cli.ts library_entry_get > "$review/entry.json"
jq -e '.libraryEntry | select(.incarnationId != null) |
  {subjectId, target:{kind:"entry", incarnationId, currentRevision:.revision}, fields:{priority:1}}' \
  "$review/entry.json" |
  bun examples/agents/cli.ts library_entry_annotation_preview > "$review/preview.json"
```

Inspect the target and the exact before and after values. Preview changes nothing. An unchanged
selection returns `command:null`. Otherwise the command binds the account, origin, operation, key and
review. Only changed fields appear. A priority-only review keeps the note out of the model's input.

| Personal field | Set | Clear |
| --- | --- | --- |
| `note` | 1 to 4,096 UTF-8 bytes, preserving whitespace | `null` |
| `priority` | Integer from 1 (highest) to 100 | `null` means Unranked |

Omitted fields stay unchanged. Both fields share `annotationRevision`, independent of the status
revision. Zero permits the first annotation write. The `entry` target also requires the exact live
status revision and incarnation. Choose `target:{"kind":"subject"}` only for an independent personal
fact on a canonical Subject. It can survive a status change or removal. Never switch to that target
to work around a stale entry. Clearing a value requires discard approval and
`REZICS_AGENT_ALLOW_DISCARD=1` in a writing host.

## Approve the exact command

After reviewing the change, prepare an exact proposal for the trusted host. Run `approve.ts`
yourself in the private terminal. Verify the account, destination, both values and key before
allowing the rule. To cancel before sending, decline the proposal or leave the command unused.

```sh
export REZICS_AGENT_ACCESS=draft
jq -e '.command | select(. != null) | . + {confirmed:true}' \
  "$review/preview.json" > "$review/command.json"
jq '{rules:[{tool:"library_entry_annotation_put",exact:.}]}' \
  "$review/command.json" > "$review/proposal.json"
bun examples/agents/approve.ts "$review/proposal.json" "$review/approval.json" 15
```

Use the approved input in a separate invocation. An MCP host can load the same policy at startup
and send the same JSON through `tools/call`. The host checks the exact input independently of
`confirmed:true`.

```sh
REZICS_AGENT_POLICY_FILE="$review/approval.json" \
  bun examples/agents/cli.ts library_entry_annotation_put < "$review/command.json"
```

## Edit status or audience

Use `library_entry_preview` with the exact `subjectId` and one `change`. For an existing entry build
the input from the freshly read status. This example changes the status and preserves its audience.

```sh
jq '.libraryEntry | {subjectId,change:{kind:"edit",incarnationId,revision,state:"in_progress"}}' \
  "$review/entry.json" | bun examples/agents/cli.ts library_entry_preview
```

Choose an admitted state ID for that Subject. With access to the `collections` topic and definitions,
`library_operation_states` can show the current vocabulary. For an audience-only edit, supply `audience`
instead of `state`, preserving the same guards. A legacy entry can explicitly report a null incarnation.
Preserve that null on status edits and read the assigned identity back. A missing field is insufficient.

For a new status use `change:{"kind":"create","state":"planned"}`. Creation defaults to private and
only succeeds if the exact slot is still empty and eligible. A missing record can also mean it is
inaccessible. Creation never replaces an existing entry.

Review `mayFollow` before moving into `in_progress`. That transition may also start a Follow.
For `requiresPublish:true`, including a change from public to private, review the audience and use
`REZICS_AGENT_ACCESS=publish` and `publicChangeConfirmed:true`. Use the approval steps above in a
fresh directory with the status preview, `library_entry_put` and its exact command instead of the
annotation tool. A public status never makes the Personal note or Personal priority public.

## Reconcile a lost reply or replacement

- Keep the full approved command and key together before sending. After an uncertain response,
  inspect `error.next` and any retry delay. Retry only the identical approved input on the same
  account and origin. A preview creates a new key and cannot recover an old receipt.
- If the key or original input is missing, stop. Read the exact entry or selected personal fields
  again and report the outcome as uncertain. Matching values alone cannot prove which request wrote
  them. An earlier lost response stays unresolved even if a later request was rejected.
- `receipt` describes the acknowledged write. `verification:"current"` confirms the follow-up read.
  `changed` means the live value or target has moved on. `unavailable` preserves the acknowledged
  effect while asking for a fresh read. Never resubmit an acknowledged write to verify it.
- After a definite conflict, inspect both revisions and the current incarnation. Review a fresh
  change and obtain new approval only if the reader still wants it. Never substitute a replacement
  entry or reuse an approval for a changed payload.

## Inspect a past status

Call `library_entry_history` with `subjectId` for the current incarnation's retained status and
profile changes, newest first. Carry the page's `incarnationId` into
`library_entry_history_review` together with the same Subject ID. From the selected row, pass
`revision` as `changeRevision` and copy `commandId` unchanged.
The review compares that exact transition with today's state. `available` means the prior state
is admitted now. `no_prior_state` denotes creation and `state_unavailable` means that earlier state
cannot currently be applied. These reads grant no restore authority. A nonpublic Subject can
also require `agent_subjects:read` and the account's current permission to read that Subject.

The [history contract](../../docs/capabilities/library/entry-state-history.md) retains at most 64
changes per account and Subject across incarnations. Respect `complete`, `partial` or `unknown`
coverage. Audience-only edits, personal fields and progress have separate records. Gaps cannot
supply the reader's old note, priority or exact reading activity.

## Restore a prior status

Choose a change in the current entry's history. Restoring it creates a new revision with that
change's **before** state under the current profile. It updates shelf activity and may record a
new completion time. It preserves the current Status audience and never starts or clears a Follow,
even for `in_progress`. Personal notes, priority, progress and deleted entries stay untouched.

Keep the selected `library_entry_history_review` result in `$review/change.json` in a fresh
private directory as above. Supply its current revision separately from the selected transition.

```sh
jq -e 'select(.availability == "available") |
  {subjectId,incarnationId:.current.incarnationId,currentRevision:.current.revision,
   changeRevision:.change.revision,commandId:.change.commandId}' "$review/change.json" |
  bun examples/agents/cli.ts library_entry_restore_preview > "$review/preview.json"
```

Inspect the exact Subject, both statuses and audience. Stop on a changed selection, or on
`command:null` with `no_prior_state`, `state_unavailable` or `unchanged`. The following example
uses a private status. It requires both Library scopes and a separate host approval.

```sh
export REZICS_AGENT_ACCESS=draft
jq -e 'select(.requiresPublish == false) | .command + {confirmed:true}' \
  "$review/preview.json" > "$review/command.json"
jq '{rules:[{tool:"library_entry_restore",exact:.}]}' \
  "$review/command.json" > "$review/proposal.json"
bun examples/agents/approve.ts "$review/proposal.json" "$review/approval.json" 15
REZICS_AGENT_POLICY_FILE="$review/approval.json" \
  bun examples/agents/cli.ts library_entry_restore < "$review/command.json"
```

For a public status, confirm that the restored status should be visible to visitors. Set
`REZICS_AGENT_ACCESS=publish` and use
`select(.requiresPublish == true) | .command + {confirmed:true,publicChangeConfirmed:true}`
when preparing the exact input. Review it in the terminal before sending.

After a lost reply, [reconcile the original command](#reconcile-a-lost-reply-or-replacement).
A newer revision or a replacement can hide the selected change. The original key and guards
can still recover a receipt. If the entry is inaccessible, keep the original input private and
stop until access returns. A later refusal cannot settle a previous attempt. Never substitute
`library_entry_put`, which can start a Follow.
