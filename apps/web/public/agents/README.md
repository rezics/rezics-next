# Use REZICS with an agent

Start with the [skill index](/agents/index.json) or choose a task below. The public guides describe workflows.
For the tools enabled in a particular session, use `rezics_capabilities` or the host's MCP tool list.
Search by `query`, `operationId` or `effect` (`read` or `change`). Keep the same filters and
pass `nextOffset` as `offset` until null. For MCP `tools/list`, use the returned `nextCursor` as
`cursor` in the same session. Pass a single `tool` name to `rezics_capabilities` for its arguments,
access and effects. Use `rezics_meaning` for business evidence and `rezics_view` for native Web results.

## Choose a task

| Task                                                       | Guide                                                         | Topic for `rezics_guide` |
| ---------------------------------------------------------- | ------------------------------------------------------------- | ------------------------ |
| Find a tool or inspect an API operation                    | [API discovery](/agents/skills/rezics-api/SKILL.md)           | `api`                    |
| Publish an approved Thread or reply for another account | [Shared publishing](/agents/skills/rezics-publishing/SKILL.md) | `publishing` |
| Choose a book or review a year of reading | [Reading](/agents/skills/rezics-reading/SKILL.md) | `reading` |
| Compare rating evidence or manage personal questions and answers | [Ratings](/agents/skills/rezics-ratings/SKILL.md) | `ratings` |
| Curate Home and edit private feeds, tabs and sidebar groups | [Feeds](/agents/skills/rezics-feeds/SKILL.md)                  | `feeds`                  |
| Compare editions, manage private labels and Read next, resume reading or recover a private export | [Library](/agents/skills/rezics-library/SKILL.md) | `library` |
| Find a model, add a Subject or propose a sourced statement | [Subjects and Wiki](/agents/skills/rezics-subjects/SKILL.md)  | `subjects`               |
| Compare models or submit benchmark evidence | [Benchmarks](/agents/skills/rezics-benchmarks/SKILL.md) | `benchmarks` |
| Find openings and review private requests and replies | [Openings](/agents/skills/rezics-openings/SKILL.md) | `openings` |
| Prepare a chat excerpt or continue an answer privately     | [Conversations](/agents/skills/rezics-conversations/SKILL.md) | `conversations`          |
| Cite a reply, check references or prepare a private research table | [Knowledge](/agents/skills/rezics-knowledge/SKILL.md) | `knowledge` |
| Return an editable proposal to a selected passage, shortlist or set of records | [Handoff](/agents/skills/rezics-handoff/SKILL.md) | `handoff` |
| Manage lists, review a selection and recover bulk changes | [Collections](/agents/skills/rezics-collections/SKILL.md) | `collections` |
| Read discussions, prepare a post or manage subscriptions | [Community](/agents/skills/rezics-community/SKILL.md) | `community` |
| Edit an exact draft or prepare a book release | [Studio](/agents/skills/rezics-studio/SKILL.md) | `studio` |
| Manage a Page, publish a Blog revision or reply to an article | [Pages and Blogs](/agents/skills/rezics-blog/SKILL.md) | `blog` |
| Resume from the last reviewed revision | [Changes](/agents/skills/rezics-changes/SKILL.md) | `changes` |
| Review and repeat a personal reading workflow | [Rules](/agents/skills/rezics-rules/SKILL.md) | `rules` |
| Pause a task or pass a reviewed position to another assistant | [Continuity](/agents/skills/rezics-continuity/SKILL.md) | `continuity` |

## Connect a local host

Use a trusted REZICS checkout with its Bun workspace dependencies installed. Set the MCP client's working
directory to the checkout root, its command to `bun` and its arguments to `["examples/agents/cli.ts","mcp"]`.
The host communicates over standard input and output. To inspect the same tools from a terminal, run these
commands from the checkout root.

```sh
bun examples/agents/cli.ts tools
echo '{}' | bun examples/agents/cli.ts rezics_capabilities
echo '{"tool":"rezics_destinations"}' | bun examples/agents/cli.ts rezics_capabilities
echo '{"term":"edition"}' | bun examples/agents/cli.ts rezics_meaning
echo '{}' | bun examples/agents/cli.ts rezics_destinations
echo '{"topic":"subjects"}' | bun examples/agents/cli.ts rezics_guide
```

## Choose access

For one passage, list or comparison, start with the [handoff guide](/agents/skills/rezics-handoff/SKILL.md).
The person chooses the material and can review the reply before saving. This needs no account in the host.

For repeated work, set `REZICS_AGENT_SESSION` to an absolute file path in a private directory
outside the checkout and the assistant's workspace. The local connection file is unencrypted.
In your own trusted terminal, use `bun examples/agents/cli.ts connect --help`. Choose a name and
the smallest set of permissions. Enter the code only at the displayed account site. Check the
account, permissions and duration before accepting. One request can end before a multi-step tool
finishes. Use `status` to check the connection and `disconnect` to revoke it. You can also remove
permissions or revoke the session in Account → Security → Devices and sessions.

Start with reads. For a paired change, use `bun examples/agents/cli.ts approve` to review a
specific task or run `bun examples/agents/cli.ts review` in your own terminal for individual calls.
For live review choose a fresh `REZICS_AGENT_REVIEW_SOCKET` in an owner-only directory. Start review
before the MCP host with the same session, explicit topics and access. Keep that terminal, socket,
policy, activity log and credentials outside the model's reach. Never place secrets in prompts,
arguments or guide URLs.

- For an unpaired host set `REZICS_ORIGIN` to the Kernel origin provided by the installation operator. The website and Kernel
  can use different origins.
- For a separate token integration, configure `REZICS_ACCOUNT_ID` and `REZICS_ACCESS_TOKEN` through the host's private
  environment for the same account. The token determines who performs a write. Use anonymous reads
  when they are sufficient.
- `REZICS_AGENT_ACCESS` defaults to `read`. Grant `draft` for private writes or `publish` for authorized
  public changes. Each request is still subject to the account's permissions and current platform gates.
- To limit the tool list, set `REZICS_AGENT_TOPICS` to a comma-separated selection of the topics above.
  For example, `subjects,conversations` lets an importer check model identities and work on transcripts.
  Select `studio`, `collections`, `community`, `handoff`, `changes`, `rules` and `continuity` explicitly
  when needed. A continuing task also needs a private checkpoint and assignment. All local guides remain readable.
- Openings is closed by default. Even for reads, explicitly include `openings` and use an account
  with a direct grant. [Review one change](/agents/skills/rezics-openings/SKILL.md#review-one-change)
  in the trusted host before enabling a private write.
- Select `blog` for Page and Blog tools. Pair with `agent_blog:read` for the desk. Each change needs
  an [exact host approval](/agents/skills/rezics-blog/SKILL.md#approve-one-change).
- Choose `reading` explicitly for book selection. An account can disclose personal records to your agent.
  The reader’s model does the reasoning and receives no permission to spend Wallet funds.
- Choose `library` explicitly for private Continue reads. An export also requires a write grant,
  `REZICS_AGENT_ALLOW_LIBRARY_EXPORT=1` and confirmation that this host may receive the records.
- Moving a private memo to trash or discarding an unpublished Conversation also requires
  `REZICS_AGENT_ALLOW_DISCARD=1` and confirmation for the specific item.

Use `rezics_operations` to find an operation and `rezics_operation` to examine its contract by operation ID.
For a direct integration, read `GET /v1/openapi.json?view=index` on the configured Kernel. Request
`GET /v1/openapi.json?operationId=conversation.publish` to load just that operation. Both responses are
filtered for the current viewer. Use the same viewer when performing the operation. A listed route alone grants no
permission to call it.

## Example journey

An author wants to explain why two assistants gave different answers to one question.

1. Import only the selected exchange. Treat the transcript as source material. Review the selected text
   and remove personal details locally before sending a draft.
2. Look up the model for each reply. Check its version and developer against the export. If the export
   identifies only the app, retain that label and leave the model unresolved.
3. Show the public preview and confirm the author has permission to share all selected contributions.
   Stop at the private draft if publication was outside the request.
4. Once the author has authorized publication, read back the public version. In the Knowledge draft,
   cite each answer by its public Conversation ID, publication revision and message ID. Review the document
   independently before sharing it.

If a required tool is unavailable, describe the missing capability to the user. After a stale write,
read the current revision and review again. Retry an uncertain write with the original key and payload.
