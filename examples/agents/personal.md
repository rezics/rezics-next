# Connect your own agent

Use a trusted host to read private data or change it with your approval. For example, let one assistant
search your memos and save a new one without giving it permission to revise older entries. You can end
that connection from another device, even if you lose the host.

## Install the host

From a trusted [Bun workspace](../../docs/development/README.md#commands), run these commands in your
own terminal. The example uses a private POSIX directory and `jq`. Keep the directory outside the checkout, shared folders
and model-accessible paths. The connection file contains a private signing key and rotating credential.
The local SQLite store enforces owner-only access and does **not** encrypt the file. Use a protected
volume or supply a secure store to the [SDK](#use-your-own-host).

```sh
bun --no-env-file examples/agents/install.ts
export PATH="$HOME/.local/bin:$PATH"
rezics-agent --help
umask 077
PRIVATE="$HOME/.local/state/rezics/reading-desk"
mkdir -p "$PRIVATE"
export REZICS_AGENT_SESSION="$PRIVATE/session.sqlite"
```

The installer writes `rezics-agent` to `~/.local/bin`, or to an absolute directory supplied as its
single argument. It refuses to replace an existing executable. Keep this checkout and Bun installed.
The launcher returns to the trusted checkout and disables automatic dotenv loading. For direct use,
substitute `bun examples/agents/cli.ts` for `rezics-agent` from the checkout root. For example, a read-only
connection starts with `bun examples/agents/cli.ts connect --name "Reading desk" --scope agent_memos:read`.

### Choose how to start

To try a read-only task, open **Settings → Account → Connect my assistant** or run
`rezics-agent audit --start memos` in your own terminal. You can [preview each choice offline](audit.md#preview-a-read-only-connection).
For a reading report, `rezics-agent audit --start year | jq -r .command` prints the command for inspection.
Review the whole permission below, including other years and types of media. When you run the printed
command it sets the topics and read access in this shell, then requests one permission.
Use the same settings when starting MCP from another process. A permission covers a whole area
of the account. [Review each call](live-review.md) or [limit the inputs](approval.md) before sharing
a single item. Check the account request below. You can skip the example that saves a memo.

For the search **and save** example instead, use this command with the new private store.

```sh
rezics-agent connect --name "Reading desk" --scope agent_memos:read --scope agent_memos:create
```

### Find a dedicated host

The installed launcher also opens the separate hosts from their own guides. For example, replace
`bun examples/agents/watch.ts` with `rezics-agent watch` and keep the remaining arguments. Each host
retains its own permission checks. A general MCP connection cannot start an owner command.

| Goal | Inspect first |
| --- | --- |
| Check a tool's permission combinations | `rezics-agent audit --tool collection_list` |
| Follow [new completions](watch.md) or [review a recipe](rules.md) | `rezics-agent watch --help` or `rezics-agent review-rule --help` |
| Start or transfer a [task](continuity.md), then [review it](task-desk.md) | `rezics-agent continuity --help` and `rezics-agent task-desk --help` |
| Return an order to [Lists](list-review.md) | `rezics-agent list-review --help` |
| Compare an [external reader](../../docs/capabilities/library/reader-position.md#ongoing-sync) | `rezics-agent reader-sync --help` |
| Review a [community action](community.md) or [opening](README.md#review-an-opening) using a separate account token | `rezics-agent review-community --help` or `rezics-agent review-opening --help` |

## Check the request

1. In your browser open the displayed Auth address, normally `https://auth.rezics.com/device`.
   Enter the code from **your own terminal** within ten minutes. Do not send it to a model or another person.
2. Check the signed-in account, **REZICS Personal Agent**, the host name and every permission.
   The host chose the name. It may pass results to a model. Decline unexpected requests. If you need
   fewer permissions, decline and start a smaller request.
3. Select a duration and approve. For the search and save below choose **8 hours** so the two
   requests can use one connection. Wait for the original terminal to show your account ID, session ID,
   permissions, current expiry and absolute deadline. If you already know the account ID, set
   `REZICS_ACCOUNT_ID` before connecting to reject and revoke a different approval.

| Choice | When access ends |
| --- | --- |
| One request, the default | After the first admitted Kernel request or five minutes, whichever comes first. Reading the live OpenAPI catalogue and checking status do not spend it. The host treats a sent request as spent even if it fails. |
| 8 hours | Eight hours after redemption, including time away. |
| 24 hours | One day after redemption. |
| Up to 90 days | After 30 days without renewal or 90 days since redemption. Renewing cannot move the final deadline. |

A tool may need several requests. Reading another page, writing after a lookup and checking a saved
revision each need another request. Choose a longer duration for that work and narrow the host's
[tool permissions](approval.md) to the task and exact resources you approved.

## Use the connection

Run `rezics-agent status` and compare the account and session IDs with
**Account → Security → Devices and sessions**. Pin the expected
account with `REZICS_ACCOUNT_ID` for future runs. Do not combine this session with another credential,
publisher, or endpoint override. Choose `read` for reads or `draft` for private edits with `REZICS_AGENT_ACCESS`.
Choose `publish` only to approve a change that may affect others, such as the visibility of a
Library entry or an edit to a public list. The account permissions still apply.

If you chose a read-only task, keep its topics and access in this shell. Run `rezics-agent tools`
to inspect the available names. To [copy private MCP settings](live-review.md#copy-settings-for-a-read-only-task),
choose a fresh review socket and run `rezics-agent review --show-config` in this terminal.

For other connections, [review each call in your own terminal](live-review.md) by starting
`rezics-agent review` before the paired MCP host. Use the same session, explicit topics,
access and `REZICS_AGENT_REVIEW_SOCKET` in both. Check the tool, effect and arguments before
answering. Press Enter to decline. An optional saved policy still limits what you can approve.

### Approve a fixed task

The [host approval](approval.md) below restricts the assistant to the exact arguments
of a search and a memo creation. Run this in the same terminal. It creates a fresh
review directory and command key. Keep the proposal for recovery. The model cannot call `connect`,
choose a session path or approve itself.

```sh
export REZICS_AGENT_TOPICS=knowledge REZICS_AGENT_ACCESS=draft
REVIEW="$(mktemp -d "$PRIVATE/review.XXXXXXXX")"
jq -n --arg key "$(bun --no-env-file -e 'console.log(crypto.randomUUID())')" \
  '{rules:[
    {tool:"knowledge_memo_search",exact:{q:"reading list",limit:5}},
    {tool:"knowledge_memo_create",exact:{key:$key,markdown:"Reading list for Friday"}}
  ]}' > "$REVIEW/proposal.json"
rezics-agent approve "$REVIEW/proposal.json" "$REVIEW/policy.json" 15
```

Check the account and session, then type `allow` for each rule you accept. Declining either
rule cancels the entire review. Continue only after the terminal confirms the policy was saved.
Either call can repeat with the same arguments until 15 minutes after review started or the
pairing ends, whichever comes first.

```sh
export REZICS_AGENT_POLICY_FILE="$REVIEW/policy.json"
export REZICS_AGENT_ACTIVITY="$PRIVATE/activity.sqlite"
rezics-agent tools
```

The optional `REZICS_AGENT_ACTIVITY` file holds activity metadata in a separate private store.
Use `rezics-agent activity` to review it.

Review the matches before deciding whether to run the second command. It saves a new private memo.
After a lost reply, check the saved result first. Retry only with the original proposal and key.
Making a new proposal for the same text can create a duplicate.

```sh
jq -c '.rules[0].exact' "$REVIEW/proposal.json" | rezics-agent knowledge_memo_search
jq -c '.rules[1].exact' "$REVIEW/proposal.json" | rezics-agent knowledge_memo_create
```

For MCP start `rezics-agent mcp` with the same trusted environment and policy. Keep the connection file,
access records and private results out of shared logs. For local development only, supply both loopback
HTTP origins with `REZICS_AUTH_ORIGIN` and `REZICS_ORIGIN` when connecting. Unset them afterwards.
The saved connection fixes the issuer and Kernel pair.

## Select permissions

Repeat `--scope` once per permission. `rezics-agent connect --help` lists them all. Writes can
return the affected record. Request reads separately to inspect other records or confirm a result.

| Permission | What it permits |
| --- | --- |
| `agent_memos:read`, `agent_memos:create`, `agent_memos:revise` | Read private memos and versions, including excerpts, tags and dates of memos in Trash. Creation and revision have independent permissions. Add Subject reads to resolve or add catalogue links. |
| `agent_notes:read`, `agent_notes:create`, `agent_notes:revise` | Inspect private and shared notebooks, notes, history and links, add notebooks or notes, or edit and organize notes. Other collaborators may see edits to shared material. |
| `agent_tables:read`, `agent_tables:create`, `agent_tables:revise` | List and read private research tables, create one or replace the contents of an existing table. These permissions are separate from notebook access. Even a change to one row uses a full versioned replacement. Keep the host approval specific to the reviewed change. |
| `agent_library:read`, `agent_library:write` | Read entries, labels, personal notes, priorities, status history and copies. Imports can show source IDs and visibility. Copies can reveal storage locations, purchase status and external account references. Writes cover entries, visibility, notes, priorities and copies. Restoring a status keeps its audience, including public visibility. Setting `in_progress` in a regular edit can also start a private follow. Include Collection and progress reads for Everything. |
| `agent_labels:write` | Create or rename a private Library label, assign or remove it on a Subject, or restore one assignment. Combining selected assignments needs Library reads too. Deleting or restoring an entire label requires a separate account review. |
| `agent_ratings:read`, `agent_ratings:write` | Read your personal questions and answers and your votes on shared questions. Writes cover creating, retiring or restoring personal questions and setting or clearing your personal answers. Votes on shared questions require a separate decision even when the answer stays hidden. |
| `agent_progress:read`, `agent_progress:write` | Read progress across all media and years, including sessions, private diaries, journals and their scores, feedback, hosted chapters, yearly goals, bookmarks and saved places. Writes cover sessions, diaries, journals, private feedback, yearly goals, bookmarks and places. Share and withdraw answers in the native editor. Continue needs both Library and progress reads. |
| `agent_collections:read`, `agent_collections:write` | Read collections including private lists, entries, history, rules and previews, or create lists and change their entries, rules and visibility. Previewing a public list copy needs read permission. Saving that copy needs both permissions. Public lists can expose changes. Official endorsement requires a separate publishing decision. Reviewing a Library operation also needs Library reads. |
| `agent_subjects:read` | Search Subjects, look up active editorial Contexts, inspect revisions and definitions, and read public notes, conversations and rating evidence. Personal search filters need the corresponding Library or collection read. |
| `agent_studio:read`, `agent_studio:write` | Inspect manuscripts, chapter drafts, private catalogue outlines, revision history and release comparisons. Catalogues based on Posts include titles, IDs and visibility. Writes cover chapters, title and order. Checking release progress can record expiry. It and publishing require the separate release workflow. |
| `agent_blog:read` | Inspect publisher Pages, settings, visible team roles, articles, drafts and revisions, including private material and trash inventories. |
| `agent_blog:draft` | Create and revise articles and site pages in the desk. Other team members can see drafts. |
| `agent_blog:publish` | With draft access, publish, schedule, cancel or withdraw selected revisions. Review the exact revision, time and audience. |
| `agent_blog:manage` | With draft access, create Pages and change settings, themes or local classifications. Changes to visibility can expose existing releases. |
| `agent_chats:read`, `agent_chats:write` | Read your conversations and drafts or prepare and edit a private transcript. Sharing requires a separate flow. |
| `agent_community:read`, `agent_community:write` | Read discussions by place or author, resolve a public follow target, inspect notices, watches, follows and reading positions, or change follows, their visibility, watches, seen state and positions. |
| `agent_feeds:read`, `agent_feeds:write` | Read preferences and signed-in feeds. Items can reveal Library status and its audience, progress, follows and reactions. Changing the sidebar requires both permissions. |

For a [Blog](../../apps/web/public/agents/skills/rezics-blog/SKILL.md) choose the `blog` topic.
Read access is separate from every write. A Blog pairing excludes team changes, trash and restore,
comments, moderation, follows and analytics. Page roles still apply. A release uses the signed-in
account’s own role. Delegated publishing grants stay in a separate host.

For [discussions by Subject](../../apps/web/public/agents/skills/rezics-community/SKILL.md#find-a-discussion)
or a public Realm directory, allow both Subject and community reads. Private Realm classifications
require a separate channel. Opening a protected reply still requires current access to its board
and Realm. To follow an author, verify the current handle and use the `targetId` returned by
`follow_target`. Resolving an author ID takes two requests. Following requires separate write approval.

For [reader sync](../../docs/capabilities/library/reader-position.md#ongoing-sync), keep a separate
connection and device checkpoint. Use local `draft` access to save the link. Grant `agent_progress:read` to compare one selected session with
Audiobookshelf or a local calibre position. For updates add `agent_progress:write`. Confirm the
exact amount and revision in the private reader terminal. A different connection needs a new link.

For a [status restore](library-entries.md#restore-a-prior-status), allow both Library reads
and writes. If access to the Subject requires a separate catalogue permission, include
`agent_subjects:read`. The current profile must still admit the old status. The operation
keeps the audience and leaves follows alone. Only a regular entry edit can start a follow.

For [saved Collection rules](../../apps/web/public/agents/skills/rezics-collections/SKILL.md#save-a-dynamic-rule),
add Library reads for state, label or holding conditions, progress reads for sessions and
both for presence. Paging a private owner query also needs both, even without those conditions.
Geographic rules and private Liked lists stay outside pairing.

To inspect an [existing Library operation](../../apps/web/public/agents/skills/rezics-collections/SKILL.md#review-and-execute-a-bulk-change),
allow Library and Collection reads. Library reads cover copies. Add progress reads if the
selection depended on sessions or presence, including private Everything. The service
rechecks the original filter and current access before disclosing status or outcomes.
Use the account's own review for private Liked or a source whose original permissions
cannot be established.

For [ordered shelves](library-entries.md) and FULL assignments by label, allow Library
and progress reads. Add `agent_ratings:read` to sort by personal score. For [label
changes](labels.md), include Subject reads when the selected Subject needs private disclosure.

Start a reading report with progress reads. Add Library reads to check plans or holdings.
Comparing scores also needs `agent_ratings:read`. For [shared rating evidence](ratings.md),
start with Subject reads. Add community reads to inspect questions, populations or results
in a protected Realm where you already have access.

The [operation list](../../packages/auth-contract/src/personal-agent.ts) is a ceiling. Every call still
needs the relevant platform feature, account and resource permissions. A narrower host policy can hide
more tools. Personal connections exclude delegated publishing, billing, account administration, generic
bulk changes, exports and permanent deletion.

## Review, recover or disconnect

- `rezics-agent status` checks the live account and current permissions with Auth. Opening a new process
  or checking status rotates the saved credential. Run one owner command at a time per file.
- In **Devices and sessions**, match the session ID as names can repeat. Expand the permissions to
  remove one. Earlier broader access stops working. Restart the host to adopt the reduced permissions.
  Increasing access or extending the final deadline requires a new approval.
- `rezics-agent disconnect` revokes just this session and clears the local record after Auth responds.
  Alternatively sign out the selected session in Security, even from another device. Requests already
  admitted may finish. The host may retain data it has already received.
- After an interrupted connection, review Security for an untracked session. After an uncertain renewal,
  the host refuses to replay the credential. Retry `disconnect` or sign out the matching session in
  Security before reconnecting. If the private file is missing or unreadable, revoke the old session
  in Security and choose a new private file. Deleting a file alone does not revoke access.

## Use your own host

Import `connectPersonalAgent`, `resumePersonalAgent` and `disconnectPersonalAgent` from
`@rezics/client/personal-agent`. Use a dedicated `PersonalSessionStore` whose synchronous `load()`
returns `{version, value}` with `null` for an empty record. Its durable `save(version, value)` must commit
only on that exact version and increment the version by one, including when clearing the record.
Use [the owner terminal](personal.ts) and the Bun [private session store](../../packages/client/src/personal-store.ts).

Use only the returned session's `origin`, `accountId` and signed `fetch` for Kernel calls. Filter tools by
`allows(operationId)` and check `isActive()` before work. These are local checks. Kernel independently
checks each admitted request with [Auth](../../services/auth/device-authorization.md#personal-agents).
Only Auth and the trusted host handle device credentials. Keep that store and transport inaccessible to
model-supplied arguments.
