# Compare my ratings before I write a review

> Compare how I rated characterization in these two novels. Show my overall
> scores alongside the published averages. Keep the draft private.

Use the [ratings skill](../../apps/web/public/agents/skills/rezics-ratings/SKILL.md)
with your own assistant. Start from the owner’s questions and answers, including
works no longer on the shelf. The service already has those records.
No download, model training or paid inference is required.

## Find the criterion and works

In an [installed host](personal.md#install-the-host), start with a private
connection and choose the topics. Keep the session file in an owner-only
directory outside the model’s reach. Use a session that allows multiple requests.

```sh
export REZICS_AGENT_TOPICS=ratings,subjects
export REZICS_AGENT_ACCESS=read
rezics-agent connect --name "Review notebook" \
  --scope agent_ratings:read --scope agent_subjects:read
echo '{"state":"active","prefix":"Char"}' | rezics-agent rating_personal_directory
```

The names in this example can come from the conversation. If the prefix misses,
omit it or try the retired state. Check the full wording when labels match. Copy
the selected ID into `QUESTION` in the trusted terminal. Run the following
commands directly or register `rezics-agent mcp` with the same environment.
The MCP skill is `rezics://skills/ratings`.

```sh
jq -n --arg q "$QUESTION" '{questionId:$q}' | rezics-agent rating_personal_answers
echo '{"text":"Persuasion","picker":"work"}' | rezics-agent subject_suggest
echo '{"text":"Emma","picker":"work"}' | rezics-agent subject_suggest
```

The comparison page returns up to 20 scores in descending order. An empty page
can still carry a continuation. Keep its exact question ID and pass `next` as
`cursor`. The label on a merged result belongs to the destination. Check the
original work IDs and distinguish the work from a specific edition. With
`FIRST` and `SECOND` set to the chosen originals, read just those two pairs.

```sh
jq -n --arg q "$QUESTION" --arg a "$FIRST" --arg b "$SECOND" \
  '{questionId:$q,targetIds:[$a,$b]}' | rezics-agent rating_personal_compare
```

The same dispatcher is available to a trusted SDK host with an existing
[personal session](personal.md#use-your-own-host).

```ts
import { rezicsAgent, type PersonalAgentSession } from '@rezics/client/agent';

async function compare(session: PersonalAgentSession, questionId: string, targetIds: string[]) {
  const reader = rezicsAgent({ personalSession: session, topics: ['ratings'] });
  return reader.call('rating_personal_compare', { questionId, targetIds });
}
```

Report a saved zero. Keep `unanswered`, `cleared` and `unavailable` separate. A
404 can reflect a protected question, merged target or lost permission. Failed
authentication or an unavailable dependency stops the comparison. A lifecycle
change during the comparison requires a fresh review.

## Check the overall score

```sh
for WORK in "$FIRST" "$SECOND"
do
  jq -n --arg id "$WORK" '{targetId:$id}' | rezics-agent rating_figure
  jq -n --arg id "$WORK" \
    '{targetId:$id,questionId:"00000000-0000-7000-8000-000000000001"}' |
    rezics-agent rating_own_vote
done
```

The standard vote uses half points. An answer of 17 units is 8.5 out of 10.
The published figure already gives its mean and Bayesian score out of 10.
The private criterion uses whole points. Give the source, count and availability
beside each public figure. Keep missing evidence unknown. In the draft, avoid
claiming that the current vote was quoted in a previous review.

For a club, check its definition with `rating_questions` and `rating_question`.
A question’s origin does not identify its voters. Use `rating_populations` and
`rating_aggregate` with explicitly chosen population IDs. Protected Realms
need `agent_community:read` in addition to Subject reads. The native service
rechecks access. A masked zero can hide an inaccessible population. Report
`remaining` and `freshness` when a mean is missing. Aggregate means use the
question’s stored units. See [what each figure measures](../../docs/capabilities/catalogue/scores.md).

## Review a private answer

For changes, use a connection with both `agent_ratings:read` and
`agent_ratings:write`. The following example assumes that connection is
selected, `PRIVATE` is a new absolute owner-only directory, and the host has
no previous policy. Use a trusted terminal. The [live reviewer](live-review.md)
can also inspect individual calls.

```sh
umask 077
export REZICS_AGENT_TOPICS=ratings
export REZICS_AGENT_ACCESS=draft
jq -n --arg q "$QUESTION" --arg id "$FIRST" \
  '{questionId:$q,targetId:$id,proposedUnits:7}' |
  rezics-agent rating_personal_work > "$PRIVATE/preview.json"
jq -e '.command | {rules:[{tool:"rating_personal_answer_set",exact:(. + {confirmed:true})}]}' \
  "$PRIVATE/preview.json" > "$PRIVATE/request.json"
rezics-agent approve "$PRIVATE/request.json" "$PRIVATE/approved.json" 10
```

Read the exact work, criterion, previous answer and proposed score in the
[approval terminal](approval.md). Decline if any field changed. Only after
approving, supply the exact arguments to the restricted host.

```sh
jq -e '.rules[0].exact' "$PRIVATE/request.json" |
  REZICS_AGENT_POLICY_FILE="$PRIVATE/approved.json" rezics-agent rating_personal_answer_set
```

Use null `proposedUnits` for a deliberate clear and enable
`REZICS_AGENT_ALLOW_DISCARD=1` for that decision. On a first answer the native
guard is null. Re-answering a cleared score preserves its clear revision.
Only a clear may address an existing score on a retired or changed work.

To define another criterion, use `rating_personal_create` with the exact new
`label` and `meaning`, a fresh UUID `key` and `confirmed:true`. Preview a
retirement or restoration with `rating_personal_answers` and `proposedState`
of `retired` or `active`. Review its command as above using
`rating_personal_lifecycle`. The transition affects that criterion across
all works and preserves every answer.

## Change one shared vote

Only start this step if the reader asks. Private audience on a shared vote
still allows a contribution to shared figures. A public answer may be visible
on the profile. Earlier review citations remain unchanged.

Use `rating_own_votes` to find the original pair and vote revision. For an
existing editable standard vote on the first unfiltered page, set `VOTE`
to the observed revision. Later pages require the input cursor for that page.
Repeat the audience filter if used. Show the proposed score and audience.

```sh
jq -n --arg id "$FIRST" --argjson revision "$VOTE" \
  '{targetId:$id,questionId:"00000000-0000-7000-8000-000000000001",
    expectedRevision:$revision,after:{score:8.5,audience:"private"}}' |
  rezics-agent rating_vote_preview | jq -e '.proposal' > "$PRIVATE/vote.json"
```

In a separate trusted terminal, configure the same Kernel origin and a matching
account ID and access token as in [account access](README.md#configure-access-in-the-host).
Leave the paired session, previous policies, publishing grants and other
workflows unconfigured. Review only the single proposed call.

```sh
export REZICS_AGENT_TOPICS=ratings
export REZICS_AGENT_ACCESS=publish
rezics-agent approve "$PRIVATE/vote.json" "$PRIVATE/vote-approved.json" 10
```

Check the account, original work, question, current score, proposed score and
audience before authorizing. Run the following only for the approved edit.

```sh
jq -e '.rules[0].exact' "$PRIVATE/vote.json" |
  REZICS_AGENT_POLICY_FILE="$PRIVATE/vote-approved.json" rezics-agent rating_vote_edit
```

To clear instead, start a new preview with `after:null`, review the
`rating_vote_clear` rule and use that command with discard permission.
A callback or paired grant alone cannot submit a shared vote. The standard
question supports a [native observation](../../services/kernel/src/rating/docs/votes.md#observe-the-current-vote)
that checks the question, current target and exact vote revision. Use the
Website for a first vote, a custom shared question or a fresh decision when
the review cannot be verified.

## Recovery and cost

A lost response leaves the effect uncertain. Reopen the exact pair under
read access. A matching score cannot prove which command wrote it. Replay
only the identical authorized request and key. If verification fails after
acknowledgement, read again without writing. `changed` can indicate a later
edit. A shared clear’s `not_visible` observation can also reflect lost access.
Resolve conflicts with fresh evidence and a new decision.

A first page misses the 21st item and can hide every item in a window.
Each move takes one [owner page](../../services/kernel/src/rating/docs/personal-questions.md#cost-of-one-visit)
or one [shared page](../../services/kernel/src/rating/docs/my-ratings.md).
No refill or shelf walk runs. Exact comparison reads only 2–8 chosen pairs
in sequence, without claiming a snapshot. Each private change uses one
command and one check. Definition checks use the first answer page and
release only the selected definition. A supervised shared change checks one
Subject preview and one vote, sends one conditional command and reads the
same vote once. No automatic retry, publication or background polling occurs.
