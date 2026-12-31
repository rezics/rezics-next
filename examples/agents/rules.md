# Run a personal reading recipe

> Whenever I finish a book, show me the next numbered volume. Skip books I've started or put in Read next.

Use [your own host](README.md#configure-access-in-the-host) to decide when to check. You can run a
recipe after finishing a book, on a regular visit or on demand. Nothing here registers a schedule,
runs a model, follows an account or sends notifications. Stop calling the recipe to pause it.
Keep the recipe and each account's private positions and decisions in storage that you control.

## Start with new completions

Point `REZICS_AGENT_SESSION` at your paired session file. Grant `agent_subjects:read`,
`agent_library:read`, `agent_progress:read` and `agent_collections:read` for a queue preview.
Choose a duration that permits multiple requests. To approve and apply an append, include
`agent_collections:write` on the connection. This also permits creating a new queue. For a
token host, leave the session unset and supply the Kernel origin, account ID and matching token.

Use a trusted checkout and a private directory in `$PRIVATE`. Run the [terminal reviewer](review-rule.ts)
outside the assistant. It asks before reading and creates a new private file only on your decision.
It never sends a write to REZICS.

```sh
export REZICS_AGENT_TOPICS=rules
unset REZICS_AGENT_POLICY_FILE
bun examples/agents/review-rule.ts --new "$PRIVATE/start.json"
```

Type **preview**, then **save**. This takes an empty baseline at your current completion position.
Use `--new` only to start. On your next visit, use the saved file as input and choose a fresh output path.

```sh
bun examples/agents/review-rule.ts "$PRIVATE/start.json" "$PRIVATE/decision.json"
```

The live recipe uses `mode: "new"`. It checks newly completed entries and sessions, one source
record per step. An unchanged visit makes one completion read. A finish can have several series
memberships or several books at the next number. Review every page, even an empty one. The
first read fixes the end of the visit. Later finishes wait for the next visit. The position
follows when REZICS recorded the completion. An imported finish can have an earlier reading
date. Editing a journal date alone does not add a new completion.

| Result | What can you conclude? |
| --- | --- |
| `unchanged` | The saved completion boundary is still current. This check says nothing about edits to earlier records. |
| `empty` | This interval has no retained completion to show. A finish can be withdrawn or reopened before you check. |
| `unavailable` | A completion could not be disclosed. Check the omission before saving or keep this input to retry. |
| `activity` | The step has a visible completion. It can lack a series or have no eligible sequel. Review any positive `unavailable` count separately. |

- To keep suggestions without adding a book, press Enter at the book prompt. Type **save** to
  keep the next step. Feed that file back to the reviewer, changing the output path each time.
  Keep the previous completed checkpoint until you finish.
- When `end` is true, **save** still matters. Use that output on the next visit, including
  after a quiet visit. The file contains the recipe and position. Keep any desired results
  separately in your own private records.
- To append one book, [approve that proposal](#apply-one-reviewed-append). The approval file
  pins this step for rechecking. Reopen it after reconciliation to finish reviewing the page.

For a separate one-time review of earlier records, use `mode: "all"` or omit `mode` on a
request without a checkpoint. This walks completed entries and sessions from the beginning.
Take the live baseline first and keep its file separate. A book can appear in both reviews.

## Edit the criteria

Select the `rules` topic explicitly. Inspect the templates even without an account.

```sh
export REZICS_AGENT_TOPICS=rules
echo '{}' | bun examples/agents/cli.ts rule_describe
```

Save one template's `rule` in a request such as the following. A personal assistant can turn your
description into an editable [reading plan](../../docs/capabilities/library/reading-choice.md).
The language outside the plan controls display labels. Put reading-language requirements inside
the plan. Keep unresolved wishes until you decide how to handle them.

```json
{
  "rule": {
    "version": 1,
    "name": "Next volumes",
    "kind": "read_next",
    "mode": "new",
    "language": "en",
    "plan": {
      "language": null, "maxCharacters": null, "moods": [], "pace": null,
      "difficulty": null, "focus": [], "avoid": [], "owned": "any",
      "purchased": "any", "unread": "any", "unresolved": []
    }
  }
}
```

Run `rule_describe` again with the document to check the meaning. Start a custom baseline
with that file in place of `--new`. Allow only the intended host and assistant to see results.

```sh
bun examples/agents/cli.ts rule_describe < "$PRIVATE/volumes.json"
bun examples/agents/review-rule.ts "$PRIVATE/volumes.json" "$PRIVATE/custom-start.json"
bun examples/agents/cli.ts rule_preview < "$PRIVATE/custom-start.json"
```

A proposed append shows the finished Subject, series ID, next position, exact book and queue
revision. A live proposal also identifies the completion kind and position. An entry and a
session can record the same finish. Treat a repeated book ID as fresh evidence for the
existing suggestion. Keep one suggestion per exact book. A current placement anywhere in
the private queue suppresses that proposal. Different editions stay separate.

## Apply one reviewed append

In the terminal, choose a proposed book ID and type **approve** after inspecting it. A zero
revision also asks to create the private Read next queue. The selection contains an expiration,
the original step, exact effect and one command key. Keep it outside the model's reach. Only if
you saved this approval, use the selection in a separate host with draft access.

```sh
echo '{}' | REZICS_AGENT_ACCESS=draft REZICS_AGENT_RULE_SELECTION_FILE="$PRIVATE/decision.json" \
  bun examples/agents/cli.ts rule_apply
```

The reviewer grants up to ten minutes for this exact selection, capped by the paired
connection's expiry. The owner terminal checks the local connection or the static token's
account and any expiry before saving. Kernel authenticates remote requests. Keep the same
paired session through review and application. A session change requires a fresh decision. An SDK host can
supply a `RuleSelection` under its own narrowly authorized policy. Pin one site, account,
paired `sessionId` when present, rule and effect. Persist the selection before sending.
Never load a proposed selection from model output.
The tool accepts no target, key or confirmation field. It rechecks queue membership, the source
page, series, personal facts and match evidence before sending the versioned native append.
The queue revision fences concurrent edits. A reading change can still race the final append.

| Result | What to do |
| --- | --- |
| `confirmed` or `already_present` | The book is present. The second result does not identify who added it. Reopen the saved selection for remaining candidates. |
| `removed_since` or `applied_unverified` | Preserve the receipt. Inspect the queue. A successful write can be superseded or lose its readback. |
| Lost reply or `rule_write_unconfirmed` | Inspect Read next and retry only with the identical unexpired selection. Queue creation can succeed before append. Replay uses the same creation and append key. |
| Changed evidence, expired approval or changed access | Stop. Reconcile any earlier attempt by reading current state before making a new decision. |

After reconciliation, reopen the decision **in the owner terminal**. It rechecks just the
saved request. The command key and approval stay out of the preview. Type **save** after
reviewing the results to keep the next step or the completed position.

```sh
bun examples/agents/review-rule.ts "$PRIVATE/decision.json" "$PRIVATE/resume.json"
```

A second append needs a fresh preview and its own key. Withdrawing an unused selection means
disabling that session and removing the private selection from the host. A sent command can
still complete. Remove an unwanted placement by its exact member ID in [Library](../../apps/web/public/agents/skills/rezics-library/SKILL.md).

## Maintain a watch or curate a shelf

| Recipe | What one visit does |
| --- | --- |
| `following` | Check visible Following activity. Omit `itemKind` for all kinds. Set `filters` to `{}`, explicit `allOf`, `anyOf`, `exclude` phrase lists or `"saved"` for those three filters from Following. They see feed previews. Ranking, caps and learning stay off. |
| `collection_additions` | Check native [change history](../../apps/web/public/agents/skills/rezics-changes/SKILL.md) for one owned curated list. Track added, transferred-in and restored occurrences separately, even when Subject IDs repeat. The curator needs history access. |
| `curate` | Filter `shelf`, `planned`, `owned` or `stalled` books against the plan. Show the private curated destination, matches, uncertainties and explicit proposed targets. Stalled uses the native 30-day activity rule. |

Supply an exact `collectionId` to `rule_describe` to get both list templates. Resolve the name
and check owner, ID and visibility with [Collections](../../apps/web/public/agents/skills/rezics-collections/SKILL.md).
For list activity, set `currentTitles` to `"private"` on a private list or `"shared"` on a shared
one to request live titles. Each distinct occurrence then needs one current read, followed by a
curator check. A concealed or removed target leaves `current` null. A live title can differ from
the one at the time of the change.

For curation, type **propose** in the reviewer to save an input for `library_operation_preview`.
Collect and review the pages before changing the destination. Recheck its visibility, revision and
the frozen targets before any separate confirmation. Private shelf membership never belongs in
public notes. A proposal by itself changes nothing.

For example, save the following request. Run the reviewer and type **save** to keep the
returned position. Use the saved output as the next input and choose a fresh output path.
The first visit establishes the baseline. On a later visit, review items until `end` is true,
including empty steps. Keep the prior completed position while the visit is in progress.

```json
{
  "rule": {
    "version": 1, "name": "New tide books", "kind": "following",
    "language": "en", "itemKind": "schema:Book", "filters": { "anyOf": ["tide", "harbour"] }
  }
}
```

Following reports visible activities ahead of the saved item in inbox order. A late delivery
behind that boundary, changed visibility or expired activity can make a feed incomplete. For an
exact occurrence history use the list recipe. A missing boundary or pruned history returns
`review` without advancing. Recheck the source before starting a new baseline.

## Resume in a trusted SDK host

```ts
import { previewRule, rezicsAgent, type PersonalRule } from '@rezics/client/agent';
import { emptyReadingPlan } from '@rezics/operations/reading-choice';

const rule: PersonalRule = {
  version: 1, name: 'Next volumes', kind: 'read_next', mode: 'new',
  language: 'en', plan: emptyReadingPlan(),
};
const host = rezicsAgent({ personalSession, topics: ['rules'] });
const page = await previewRule(host, { rule, ...(checkpoint && { checkpoint }) });
```

Each call reads one bounded window. For Reading this includes up to six shelf rows or five
series candidates and one exact queue probe per distinct match. Following and list history each
return at most twenty rows. Keep the entire `checkpoint` unchanged. It belongs to one account,
origin and recipe. It includes only the current position and bounded comparison evidence.
Editing a rule requires a new first visit. It cannot authorize a write.

Process a page before saving its successor. Save decisions and position together, or use
idempotent local decisions keyed by exact Subject, activity ID or occurrence change number.
For reading results retire earlier entries for every `examinedSubjects` ID before incorporating
the page. Treat unresolved, unavailable and rejected records separately. A preference can help
rank a match without being required. Respect any `retryAfterSeconds`. A busy or denied read
cannot establish that nothing changed.

For `read_next` in `new` mode, use `page.request` to reopen the exact source step for review
and approval. Use `{rule, checkpoint: page.checkpoint}` to move forward. While series pages
remain, the checkpoint reopens the same completion and advances only the series cursor.
Reconcile any earlier append by exact book ID before considering another. On a failed read,
keep the input. Use the returned recovery action for the same rule and account.

| Error and next action | Recovery |
| --- | --- |
| `completion_changed` · `retry_same_request` | The source changed during a read. Retry with the same checkpoint. |
| `completion_visit_lost` · `restart_selection` | A replay, intermediate page or series cursor is no longer valid. Reopen the last **completed** visit file and review again. |
| `completion_baseline_lost` · `rebaseline` | The completed boundary is unusable. Review the missing interval independently, for example with a separate all-history scan. Only then start a fresh baseline with the agreed rule. |

Keep the final monitor checkpoint for next time. If a Following cursor expires mid-visit,
`state: "restart"` returns a checkpoint for replay from the last completed visit. Save that
position and use it with the same rule. Discard partial results or deduplicate by activity ID.
An empty completed visit still counts, so the first new activity will appear on replay.
If the initial baseline was interrupted, replay establishes it. For a completed manual scan
or a stale manual cursor, start again with the original request. Keep only the private records
you need.
