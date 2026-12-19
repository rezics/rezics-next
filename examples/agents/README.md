# Use REZICS with an agent

A researcher wants to turn an exchange with an assistant into a private note. The agent can check the
model's identity, select an answer and attach the exact public reply to the note. Publishing either
the transcript or the note requires its own decision.

Start with [the website entry](../../apps/web/public/llms.txt) or choose a guide for the task.
The same files are available from the local MCP host, the CLI and the site's `/agents/index.json`.

| Guide | Use it to |
| --- | --- |
| [API discovery](../../apps/web/public/agents/skills/rezics-api/SKILL.md) | Find a tool, inspect an operation or recover from a stale write. |
| [Subjects and Wiki](../../apps/web/public/agents/skills/rezics-subjects/SKILL.md) | Compare identities, check duplicates or propose a sourced fact. |
| [Benchmarks](../../apps/web/public/agents/skills/rezics-benchmarks/SKILL.md) | Find evidence and publish reviewed tasks or results. |
| [Conversations](../../apps/web/public/agents/skills/rezics-conversations/SKILL.md) | Import one exchange, inspect model evidence or share an excerpt. |
| [Knowledge](../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md) | Prepare a note with native citations, review its public projection or withdraw it. |

## Start locally

From a trusted checkout with the [Bun workspace installed](../../docs/development/README.md#commands),
run these commands without configuring an account or origin. Each verb takes one JSON object on stdin.

```sh
echo '{}' | bun examples/agents/cli.ts rezics_capabilities
echo '{"topic":"conversations"}' | bun examples/agents/cli.ts rezics_guide
jq -Rs '{source:.}' examples/conversations/echo.md | bun examples/agents/cli.ts conversation_import
bun examples/agents/cli.ts tools
```

The last command lists the enabled input schemas. The [focused conversation CLI](../conversations/README.md)
also accepts raw text for its short `import` command. The combined CLI uses full names and JSON throughout.

In an MCP client, register `bun` with arguments `["examples/agents/cli.ts","mcp"]` and the checkout
root as the working directory. Alternatively use an absolute script path. The [stdio host](stdio.ts)
accepts newline-delimited JSON-RPC frames up to 16 MiB. It exposes tool discovery and invocation
plus read-only [MCP resources](https://modelcontextprotocol.io/specification/2025-11-25/server/resources).
Use `resources/list` and `resources/read` with a listed URI such as `rezics://skills/subjects`, or use
`rezics_guide` in a client that supports only tools. Readers load the same checked-in skill files.
For hosts that discover skills on disk, the folders under
[skills](../../apps/web/public/agents/skills) can also be copied into the host's skill directory.

## Configure access in the host

| Host setting | Effect |
| --- | --- |
| No `REZICS_ORIGIN` | Local guides, Conversation import and projection, Knowledge preparation. |
| `REZICS_ORIGIN` | An installation's bare HTTPS Kernel origin. Development accepts HTTP on loopback. Enables public reads and catalogue discovery. |
| `REZICS_ACCOUNT_ID` and `REZICS_ACCESS_TOKEN` | Bind a single account for private reads and previews. Supply a token issued for that account. The Kernel uses the token's identity for writes. |
| `REZICS_AGENT_ACCESS` | Defaults to `read`. Choose `draft` to enable private writes, or `publish` to also allow explicitly authorized public changes. |
| `REZICS_AGENT_TOPICS` | Optional comma-separated allowlist of `api`, `subjects`, `benchmarks`, `conversations` and `knowledge`. For a small tool list enable just the needed areas. Local guides remain discoverable. |
| `REZICS_AGENT_ALLOW_DISCARD=1` | Also permit the separate confirmed discard of an unpublished Conversation under a write grant. |

Pass credentials in the trusted host environment. Keep development secrets in the primary checkout's
`.temp/.vault/`. Never put them in prompts, tool arguments, examples or shared MCP configuration.
The host fixes the origin, refuses redirects and checks the same allowlist on discovery and invocation.
These local grants control what the agent can attempt. Native access controls still decide each call.
Use separate sessions for different accounts. The agent can see prompts and returned tool data.
Run the local CLI first when the unredacted source must stay out of a remote model's context.

## From a public answer to a private note

1. Read the [Conversation walkthrough](../conversations/README.md) to obtain a reviewed public exchange.
   Use an existing publication if permission to publish the private source is absent. Retain the result of
   `conversation_get` in `$review/public.json`. Choose the actual **public** message ID.
2. Look up the topic with `subject_search` and inspect candidates with `subject_inspect`.
   A question about echoes belongs under its topic. The model that answered is a separate identity.
3. Build a native citation from the readback. The commands below use the synthetic echo example,
   a private `$review` directory, a resolved `$SUBJECT_ID`, the selected `$MESSAGE_ID` and an
   author-approved `$LICENCE`. No network write occurs here.

```sh
jq -e --arg turn "$MESSAGE_ID" --arg topic "$SUBJECT_ID" --arg licence "$LICENCE" '
  select(any(.conversation.messages[]; .id == $turn)) |
  {content:{
    title:"How far is the reflecting wall?",
    markdown:"The sound travels to the wall and back. Halve the round-trip distance.",
    language:"en",licence:$licence,subjectIds:[$topic],
    citations:[{id:"echo",label:"The proposed measurement",role:"cites",
      target:{kind:"conversation",conversationId:.id,revisionId:.revisionId,messageId:$turn}}]
  }}' "$review/public.json" > "$review/note.json" &&
bun examples/agents/cli.ts knowledge_prepare < "$review/note.json" > "$review/prepared.json"
```

4. Inspect the result. For a private save, select the notebook with `knowledge_notebooks` and
   `knowledge_outline`. Use the original `content` from `note.json`, its placement and the current
   structure revision with `knowledge_create`. Read back with `knowledge_draft`. Stop there for a
   private request. The [Knowledge guide](../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md)
   covers later edits and publication.

## SDK and other workflows

```ts
import { rezicsAgent } from '@rezics/client/agent';
import { guides } from './cli.ts';

const host = rezicsAgent({ guides, topics: ['conversations', 'knowledge'] });
const available = await host.call('rezics_capabilities', {});
const instructions = await host.call('rezics_guide', { topic: 'knowledge' });
```

The SDK accepts host-owned guide readers so it can run without a filesystem. Omitting `guides` leaves
the workflow tools available and removes the guide reader. For services beyond these workflows, use
`rezics_operations` with a query, then `rezics_operation` with an exact ID. Both tools only read the
viewer's installed contract. For a new integration use the [typed client](../../packages/client/README.md).
The [Launcher](../../docs/launcher/agent-sdk.md) and [asset workflows](../assets/README.md) own their
separate local runtimes and grants.
