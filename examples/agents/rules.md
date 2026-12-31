# Run a personal reading recipe

> Whenever I finish a book, show me the next numbered volume. Skip books I've started or put in Read next.

Use [your own host](README.md#configure-access-in-the-host) to decide when to check. You can run a
recipe after finishing a book, on a regular visit or on demand. Nothing here registers a schedule,
runs a model, follows an account or sends notifications. Stop calling the recipe to pause it.
Keep the recipe and each account's private positions and decisions in storage that you control.

## Edit and preview

Select the `rules` topic explicitly. These examples use a private working directory in `$PRIVATE`
and a trusted checkout. Start without an account to inspect templates.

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
    "language": "en",
    "plan": {
      "language": null, "maxCharacters": null, "moods": [], "pace": null,
      "difficulty": null, "focus": [], "avoid": [], "owned": "any",
      "purchased": "any", "unread": "any", "unresolved": []
    }
  }
}
```

Run `rule_describe` again with this document to check the meaning. For a private preview,
point `REZICS_AGENT_SESSION` at your paired session file. Grant only the reads needed by the
recipe. A queue preview needs `agent_subjects:read`, `agent_library:read`, `agent_progress:read`
and `agent_collections:read`. Choose a duration that permits multiple requests. To approve
and apply an append, include `agent_collections:write` on that connection. This also permits
creating a new queue. For a token host, leave the session unset and supply the Kernel origin,
account ID and matching token.

Allow only the intended host and assistant to see private results. Use the
[terminal reviewer](review-rule.ts) for human review outside the assistant. It asks before
reading and can create one new private output file. It never sends a write to REZICS.

```sh
bun examples/agents/cli.ts rule_describe < "$PRIVATE/volumes.json"
bun examples/agents/cli.ts rule_preview < "$PRIVATE/volumes.json"
unset REZICS_AGENT_POLICY_FILE
bun examples/agents/review-rule.ts "$PRIVATE/volumes.json" "$PRIVATE/decision.json"
```

A proposed append shows the finished Subject, series ID, next position, exact book and queue
revision. Both completed entries and completed sessions count. Repeated evidence for the same
book can occur on later pages. An exact current placement anywhere in the private queue suppresses
the proposal. Different editions are separate. Other occurrences remain in place.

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
| `confirmed` or `already_present` | The book is present. The second result does not identify who added it. Reopen the original input for remaining candidates. |
| `removed_since` or `applied_unverified` | Preserve the receipt. Inspect the queue. A successful write can be superseded or lose its readback. |
| Lost reply or `rule_write_unconfirmed` | Inspect Read next and retry only with the identical unexpired selection. Queue creation can succeed before append. Replay uses the same creation and append key. |
| Changed evidence, expired approval or changed access | Stop. Reconcile any earlier attempt by reading current state before making a new decision. |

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

const rule: PersonalRule = {
  version: 1, name: 'Following', kind: 'following', language: 'en', filters: {},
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

Keep the final monitor checkpoint for next time. If a Following cursor expires mid-visit,
`state: "restart"` returns a checkpoint for replay from the last completed visit. Save that
position and use it with the same rule. Discard partial results or deduplicate by activity ID.
An empty completed visit still counts, so the first new activity will appear on replay.
If the initial baseline was interrupted, replay establishes it. For a completed reading scan
or a stale reading cursor, start again with the original request. Keep only the private records
you need.
