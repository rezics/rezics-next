# Give one host a reviewed set of tools

Choose what the person is willing to disclose, which changes they want and how long that decision lasts.
A trusted terminal can use `rezics-agent approve` after [installation](personal.md#install-the-host).
From the checkout, `bun --no-env-file examples/agents/approve.ts` accepts the same arguments.
A named connection determines the account and the server permissions. A host policy can narrow it further.
It also works with a single account token. Only the host operator may set credentials, write approvals,
change host settings or run the review terminal. A process with general shell or file access as the same
user can bypass a local policy. Keep these files and the parent process outside a model's workspace.

For a personal pairing, [review each call in a separate terminal](live-review.md) to inspect live
arguments and accept or decline one invocation at a time. The same MCP connection can stay open.
A policy file is optional in that mode. If selected, it still limits every eligible call.

## Allow one source

In an owner-only terminal, keep the private directory and approval file paths absolute. Start with a
[personal connection](README.md#configure-access-in-the-host) that can read the selected source.
For a token host, use the matching account ID, Kernel origin and token in its private environment.
Inspect the available tools first. The review command can inspect a permitted change before an ordinary
paired session advertises it. A proposal cannot enable a new topic or server permission.

```sh
umask 077
PRIVATE="$(mktemp -d)"
export REZICS_AGENT_TOPICS=knowledge
export REZICS_AGENT_ACCESS=read
export REZICS_AGENT_ACTIVITY="$PRIVATE/activity.sqlite"
jq -n --arg notebook "$NOTEBOOK_ID" \
  '{rules:[{tool:"knowledge_outline",read:{notebookId:$notebook}}]}' > "$PRIVATE/request.json"
bun examples/agents/approve.ts "$PRIVATE/request.json" "$PRIVATE/approved.json" 15
```

Check the account, site, connection, expiry, effect and each rule in the trusted terminal. Declining a
rule cancels the proposal. The example grants 15 minutes, including review time. The maximum is one day
and a paired session can expire earlier. An existing file is never replaced. To use this decision,
set the following in the host and start a new process.

```sh
export REZICS_AGENT_POLICY_FILE="$PRIVATE/approved.json"
bun examples/agents/cli.ts mcp
```

The model can still discover its enabled tools and read installed guides. An allowed `read` checks
every named top-level argument for equality. Here, the notebook is fixed but the assistant can follow
cursors and request different branches inside it. Other arguments remain free. An empty `read` allows
the entire read tool. Use `exact` to fix all fields, including any optional ones. A selector pins
arguments. Inspect a tool's effects before approval because one tool can read several native resources.

## Review a change

For a change, prepare the complete arguments in the trusted host, including the current revision,
command key and any required confirmation. Review the intended result in the owning product. Use a
new terminal decision without a previous policy. For example, to create one private notebook on an
existing public Subject, choose draft access and review the title and Subject before allowing the call.

```sh
unset REZICS_AGENT_POLICY_FILE
export REZICS_AGENT_ACCESS=draft
jq -n --arg subject "$SUBJECT_ID" --arg key "$COMMAND_KEY" --arg title "$TITLE" \
  '{rules:[{tool:"knowledge_create_notebook",exact:{subjectId:$subject,key:$key,title:$title}}]}' \
  > "$PRIVATE/create.json"
bun examples/agents/approve.ts "$PRIVATE/create.json" "$PRIVATE/create-approved.json" 10
```

Use a fresh UUID as the command key. Supply the exact arguments through the intended client only
after review. The policy file stays private. Grant any necessary readback separately. An exact rule
allows repeats of the same call until it expires. It cannot make a non-idempotent operation safe to
retry. After a lost reply, preserve the original selection and receipt. Read current state before
retrying. Use one of the dedicated review programs for an Opening, a personal rule or a public post.
Keep publishing grants and ongoing review assignments separate from ordinary changes.

## Review a task handover

Use the owner's private [task settings](continuity.md). Choose `REZICS_AGENT_TOPICS=continuity` alone,
with the task ID, current assistant ID and checkpoint already fixed in the host. Inspect the current
page using `continuity_status` before allowing an exact step or proposal. For example, to review a
single step with a known current version, run the following in the trusted terminal.

```sh
unset REZICS_AGENT_POLICY_FILE
export REZICS_AGENT_ACCESS=draft
jq -n --argjson version "$VERSION" \
  '{rules:[{tool:"continuity_status",read:{}},{tool:"continuity_step",exact:{version:$version}}]}' \
  > "$PRIVATE/step.json"
bun examples/agents/approve.ts "$PRIVATE/step.json" "$PRIVATE/step-approved.json" 10
```

The policy names the task and assistant as well as the connection. A replacement assistant needs a
fresh review even when the page looks the same. A successful step advances the task version. Review
the next change against the new checkpoint. The assistant cannot approve its own suggestions.

## Stop access and check activity

Remove the approval file to end this host approval. Modification or replacement also invalidates a
running host. Disconnect a named client to withdraw the connection itself. Neither action rolls back
a request already sent. A host that notices withdrawal before delivering a result withholds the
result and asks for reconciliation. Review the actual state in REZICS.

`bun examples/agents/cli.ts activity` reads the last 48 events from the configured private SQLite file.
Use one dedicated file per host. Events contain a random call ID, time in Unix milliseconds, tool,
access and phase. `started` records dispatch, `returned` records delivery to the host. A denied, failed
or withheld attempt is distinct from a confirmed business outcome. Inputs, prompts and results are
omitted. Files and the log are never MCP tools.

If the host cannot record a start, it stops before sending the call. A later logging error prints
a private warning and preserves the original result or error. The log can then be incomplete.
Check the destination before repeating a change. A recording problem alone cannot undo it.

## Embed a review in another client

Pass `host` to `rezicsAgent` from `@rezics/client/agent`. Use `reviewAgentProposal` with the enabled
tool schemas for a terminal-style review. A client with native controls can instead implement
`authorize({ tool, access, operations, input })` and return true only after its user accepts the displayed
change. The host gets a separate copy. If a policy is also present both checks apply. Use `isCurrent`
to revoke access and `observe` for metadata. The host must keep the called code and its settings
separate from imported content and model-generated instructions.
