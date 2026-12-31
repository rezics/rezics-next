# Review one discussion or reading club change

Use the [community guide](../../apps/web/public/agents/skills/rezics-community/SKILL.md)
to read a discussion or a member schedule. A proposed change is data. Only the person who
controls the selected account can approve it in their own terminal. The
[reviewer](review-community.ts) makes read requests and can create one local file.
Publication and schedule replacement require a separate, deliberate command.

## Prepare a private proposal

Use a private terminal and a dedicated owner-only directory with mode `0700`. Choose
absolute, unlinked paths. Keep the proposal in a regular `0600` file up to 128 KiB.
Keep the approval directory and credentials outside the assistant's reach. A program
that can write your approvals or set your host environment can act as you.

Set `REZICS_ORIGIN` to the exact Kernel origin without a trailing slash, and use
`REZICS_ACCOUNT_ID` and `REZICS_ACCESS_TOKEN` for that same account. The terminal checks
the JWT subject and any expiry. Kernel verifies credentials and decides each request.
Use only `REZICS_AGENT_TOPICS=community` and `REZICS_AGENT_ACCESS=read` for review.
Leave other `REZICS_AGENT_*` variables unset. Paired sessions and delegated publication
credentials cannot authorize these changes.

Choose one of the following inputs. Supply the original prepare arguments, never a tool
result, approval, key, file path or account override inside the proposal.

- **Discussion or reply.** Save the exact input to `discussion_prepare`. For example, this
  opens a discussion in Global if you later publish it.

  ```json
  {
    "draft": {
      "placeId": "00000000-0000-8000-8000-000000000000",
      "text": "Which chapter should we read together next week?",
      "destination": { "kind": "thread", "title": "Our next reading" }
    }
  }
  ```

  For a Realm opening use the current policy revision and direct choice IDs from
  `discussion_destination`. For a reply use the exact place, thread, parent and parent
  revision from the reading tools. The guide covers questions and linked Subjects.

- **Club schedule.** Save the input to `club_prepare` with `realmId`, the current
  `headRevisionId` from `club_read` and the entire `readingSchedule`. Keep existing meeting
  IDs and intended links. Omit the ID for a new meeting. Each date needs a public
  Edition ID and reading assignment. Omitted meetings disappear. An empty array removes
  every meeting. Only a current manager can approve this replacement.

## Check the complete change

With `PRIVATE` set to your absolute private directory, run one of these commands.

```sh
bun examples/agents/review-community.ts discussion "$PRIVATE/draft.json" "$PRIVATE/post-approval.json"
bun examples/agents/review-community.ts club "$PRIVATE/meetings.json" "$PRIVATE/club-approval.json"
```

Check the site, account and actual wording. The discussion review shows the destination,
audience, licence, Subject links and classification paths or the exact reply target.
A protected Realm can change its audience later. Type **next** to finish each longer
rules or parent excerpt. Only currently visible text is available. Spoilers and media
stay concealed. In a club review compare the old schedule with the full proposed one,
including retained assignments, new IDs and removals. Edition labels and revisions
are checked as a guest. Guide, poll and discussion links have their own access rules.

Press Enter to leave without approving. Type **approve** only after checking the entire
change. The reviewer checks the source file and live evidence again. A successful review
creates a new `0600` file with version 1, one origin, account, command key, expiration
and exact change. It cannot overwrite an earlier approval. The approval lasts ten minutes.
Discard older unversioned files and review the original input again.

## Use a separate publishing host

Only when you intend to send the approved change, launch the [CLI](cli.ts) with the
same account and origin, `REZICS_AGENT_TOPICS=community`, `REZICS_AGENT_ACCESS=publish`
and `REZICS_AGENT_COMMUNITY_SELECTION_FILE` set to the absolute approval path. Never
point this variable at a file supplied by a model. Use `discussion_publish_own` for a
post or `club_apply` for a schedule. The JSON input must contain just the exact
`change` field from the approval. A trusted launcher can extract that object with
`jq '{change}' "$PRIVATE/post-approval.json"`. Do not send the full approval to a model.
A new meeting's ID comes from the reviewer, so use the saved change verbatim.

The selected host permits one exact operation. Replacing, editing or deleting the file
ends that running host's approval. A command already handed to Kernel can still finish.
Publication rechecks the destination before sending. The command also carries the
approved author and Realm head. A reply pins the original place, parent and opening
revisions and the security versions of the board, thread and parent. A failed
precondition requires fresh review. If the current place and thread are served on different
database hosts, a conditional publication stops with `partition_unavailable`. Keep the
condition and use the native editor for a separate manual review if necessary.
Schedule replacement pins the reviewed Realm head.

After a receipt, reopen the thread or schedule in a separate read session. After an
uncertain result, look for the change first. Retry only with the identical unexpired
approval, key and payload. If the selection expired, a permission changed or a newer
revision intervened, resolve the earlier attempt before authorizing any new change.
Keep private files only as long as needed for that review.
