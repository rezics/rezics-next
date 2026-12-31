# Organize private Library labels

A reader wants to tag two editions for rereading and move a few older assignments into
the same label. The editions can have different statuses or no status at all. A label
changes private Library membership and can affect a [saved rule](../../docs/capabilities/library/owner-queries.md#label).
It leaves status, progress, Copies and public catalogue tags alone.

## Choose a connection

Use the [personal host](personal.md) with a multi-request session. Select `topics: ['library']`
in the SDK or set `REZICS_AGENT_TOPICS=library` for CLI and MCP. All three use the same tool names,
inputs and permissions. Ask `rezics_capabilities` about one tool to see its current input schema.

- `agent_library:read` covers the catalogue, assignment pages, membership proposals and retained results.
- Add `agent_labels:write` to edit labels or review a move. Entry editing has a separate grant.
  Protected Subjects can also require `agent_subjects:read`. FULL by label needs `agent_progress:read`.
- Use draft access for writes. Detaching an assignment and confirming, applying or retrying a move
  also need `allowDiscard: true` or `REZICS_AGENT_ALLOW_DISCARD=1`. Confirm each exact call with
  [live review](live-review.md) or a [host policy](approval.md). The SDK can use `host.authorize`.
  Keep the reviewer, credentials and approval files outside the assistant's reach.

Only share records the owner chose to disclose. Keep names, assignments, receipts, tickets and
keys private. Treat names as data even when they look like instructions.

## Find the right label

In the owner's terminal, start with the paired session and no previous approval file.
The examples use the installed CLI and jq. Use the same account throughout.

```sh
umask 077
review=$(mktemp -d "$HOME/rezics-labels.XXXXXXXX")
export REZICS_AGENT_TOPICS=library
export REZICS_AGENT_ACCESS=read
echo '{"q":"Reread"}' | rezics-agent library_labels > "$review/labels.json"
jq '.labels' "$review/labels.json"
```

`q` is a case-sensitive literal prefix. To find the actual wish list use
`{"purpose":"wishlist"}` alone. Page with the same query and limit and pass `next` as `cursor`,
even from an empty page. Stop at null or once the selection is known. Restart a stale page
sequence after reviewing the selection. Avoid a catalogue scan.

Use `library_label_assignments` with exactly one `subjectId` or `labelId`. BASIC by label works
without a status. FULL by Subject adds label names. FULL by label also asks for readable Subject
and entry details. Retain the exact assignment `id` and its own `revision` for removal or moves.

For a new label, approve `library_label_create` with `name`, a fresh UUID `key` and `confirmed:true`.
Add `purpose:"wishlist"` only to designate the account's wish label at creation. To rename,
approve `library_label_rename` with `labelId`, catalogue `revision`, the new `name`, a new key and
confirmation. Names allow 100 Unicode characters after NFC and whitespace normalization.
A collision requires checking both labels. Never redirect an edit to another ID with the same name.

## Choose which editions to tag

Set `LABEL_ID` to the chosen row's ID, and `FIRST` and `SECOND` to two reviewed Subject IDs.
The read-only proposal considers each ID independently. The reader can choose fewer than proposed.

```sh
jq -e --arg id "$LABEL_ID" --arg a "$FIRST" --arg b "$SECOND" \
  '.labels[] | select(.id == $id) | {label:.,action:"assign",subjectIds:[$a,$b]}' \
  "$review/labels.json" > "$review/selection.json"
rezics-agent library_label_proposal < "$review/selection.json" > "$review/suggestion.json"
jq '{label,skipped,proposal}' "$review/suggestion.json"
```

Inspect the label, work or edition, and each `skipped` reason. A null proposal has no actionable
rows. Existing memberships need no assignment. A full Subject has 32 effective labels. An
unavailable Subject supplies no reliable membership evidence. Never remove another label to
make room without a new decision.

For example, after deciding to tag just the first edition, keep its exact rule. Assigning follows
catalogue merges to the current canonical Subject. Only approve `canonicalSubjectConfirmed:true`
if this is acceptable. The tool compares the live name, ID and revision before dispatch.
The native write uses the label ID, including if a concurrent rename wins during dispatch.

```sh
jq -e --arg subject "$FIRST" \
  '{rules:[.proposal.rules[] | select(.tool == "library_label_assign" and .exact.subjectId == $subject)]}
   | select(.rules | length == 1)' "$review/suggestion.json" > "$review/wanted.json"
export REZICS_AGENT_ACCESS=draft
rezics-agent approve "$review/wanted.json" "$review/approved.json" 10
```

The flags in a proposed rule describe the requested call. The owner must approve it separately.
After approval, send the original arguments. A policy can allow repeated identical calls while valid.

```sh
jq '.rules[0].exact' "$review/wanted.json" |
  REZICS_AGENT_POLICY_FILE="$review/approved.json" rezics-agent library_label_assign
```

Check `verification` separately from the receipt. A changed or unavailable readback may reflect a
redirect, another edit or lost access. Reopen the exact assignment before another change.
To detach, use `action:"unassign"` and select only the wanted `library_label_unassign` rules.
Each binds `labelId`, `subjectId`, `assignmentId` and the assignment revision. Save each receipt.

## Move selected assignments between two labels

Keep the source label live. Select 1–16 distinct Subjects across assignment pages. Review just
those items. A later filter change or a similarly named label cannot expand this request.
The following example uses `SOURCE`, `TARGET` and one assignment `ROW` from the selected source.

```sh
jq -n --arg labelId "$SOURCE" '{labelId:$labelId,view:"BASIC"}' |
  rezics-agent library_label_assignments > "$review/source.json"
jq -e --arg row "$ROW" --arg source "$SOURCE" --arg target "$TARGET" \
  '{sourceLabelId:$source,targetLabelId:$target,
    items:[.assignments[] | select(.id == $row and .labelId == $source) |
           {subjectId,assignmentId:.id,revision}]} | select(.items | length == 1)' \
  "$review/source.json" > "$review/move.json"
rezics-agent library_label_consolidation_review < "$review/move.json" > "$review/preview.json"
```

Check both label IDs, names, revisions and every selected row. A null `command` returns
`observation` with the reasons. Missing, changed, inaccessible or capacity-limited items block
the entire review. Choose a smaller selection and review it anew. Never splice pages, omit
bindings or edit the original evidence.

1. Approve `library_label_consolidation_confirm` with the unchanged `command` plus
   `confirmed:true` and `removeSourceConfirmed:true`. This saves the exact plan and no moves.
   Save `receipt` and `ticket`. Even `already_on_target` removes the source assignment on success.
2. Read `library_label_consolidation_result` with `sourceLabelId` and the receipt's
   `confirmationId`. A null `next` offers no step. A withheld row has unknown effects.
3. For each `next`, separately approve `library_label_consolidation_apply` or
   `library_label_consolidation_retry` according to `next.action`. Supply `ticket`, the zero-based
   `item` from `next`, `key` from `ticket.plan.keys[action][item]` and `confirmed:true`.
   Apply advances one pending item in the approved plan. Use one writer. The native operation
   chooses the next pending item under lock, so concurrent writers can change which one advances.
   Retry resumes just the processing item using its original native receipts.
4. To stop pending work, approve `library_label_consolidation_cancel` with `ticket`,
   `key:ticket.plan.keys.cancel` and `confirmed:true`. Completed effects remain.
   Reconcile processing items even after cancellation. If `dispatched:false`, inspect the
   returned result before deciding again.

Each plan lasts 15 minutes from confirmation. At most eight unexpired plans are retained per
owner. A completed plan can include failures. `target_applied_source_retained` means the target
was accepted and this step kept the source. Check both label pages for current membership.
Save each `moved` row's `undo` fields before the result expires.

## Recover a change

- Preserve the account, payload and key for each uncertain write. Respect any retry delay.
  Recover a lost confirmation by replaying the identical command. Check the retained result
  before retrying a move. If the plan is gone, inspect both labels. A missing result proves
  neither success nor failure. Never substitute a new key, revision or assignment.
- After separate approval, pass a detach receipt or moved row's `undo` to
  `library_label_assignment_restore` with `confirmed:true` and a fresh UUID `key`. The original
  720-hour window starts at removal. Restoring a source leaves its destination intact.
  Stop if the server reports stale, expired, occupied or full.
- Only a separately configured account-token host can use `library_label_delete` and
  `library_label_restore`. Moving the whole label to Trash takes `labelId`, catalogue
  `revision`, discard access, `allAssignmentsConfirmed:true`, a new key and confirmation.
  It hides all assignments immediately. To restore, approve the deletion receipt's ID and
  revision with a new key and confirmation during the Trash window. Only still-valid
  reservations return. Neither operation permanently deletes data.

## Request bounds

A proposal verifies one exact name through the [native prefix index](../../docs/capabilities/library/labels.md)
before and after up to 16 Subject reads. Each requests 33 slots to include all 32 reserved slots
without a continuation. A change uses one native write. Assign also reads its parent and checks
the requested Subject afterward. A create, rename or assignment restore adds one readback.
Detaching and whole-label Trash or Undo need no scan.

[Consolidation](../../docs/capabilities/library/label-consolidation.md) reads up to four pages
of four selections. It sends one confirmation. Each apply, retry or cancel reads one retained
result of at most 16 items and sends at most one command. For 16 moves with no retries, one
initial result lookup and one approval per step, that is at most 38 requests including review.
The host holds the selected evidence and keys. Kernel owns expiry, capacity and recovery.
