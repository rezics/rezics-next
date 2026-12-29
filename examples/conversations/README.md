# Publish a Conversation with an agent

An author wants to share a useful exchange without revealing where they live. Use the synthetic
[echo conversation](echo.md) to prepare an anonymous excerpt. The examples run from the checkout root
with the installed Bun workspace and jq. [Content](../../docs/capabilities/knowledge/conversations.md) owns publication and withdrawal.

The [combined agent host](../agents/README.md) exposes the same `conversation_*` tools alongside
Subject and Knowledge workflows. Use that entry for a note that cites a published turn.

## Prepare the source locally

```sh
umask 077
mkdir -p .temp
review=$(mktemp -d .temp/conversation.XXXXXX)
bun examples/conversations/cli.ts import < examples/conversations/echo.md > "$review/import.json"
jq . "$review/import.json"
```

This operation uses the local parser and makes no requests. Inspect every warning, turn and link. Keep the
resulting native JSON for stable retries. Use a single selected conversation, up to 8 MiB of source and 2 MiB
of native data, 2,000 turns, 128 speakers and 64 distinct Subjects. Split large sources before import. Do not
send an account archive or a private sharing link. The parser accepts these forms.

| Input | Interpretation |
| --- | --- |
| `rezics-conversation-v1` | Validate the portable snapshot, including message links, without converting it. |
| One ChatGPT `mapping` object inside a conversation | Follow parent IDs, including across invisible nodes. Keep alternative answers, the model slug on each turn and eligible HTTP(S) citations. |
| One Claude `chat_messages` conversation or a chat completion `messages` array in an object | Import human and assistant text in supplied order. |
| Gemini `contents` in an object | Read user and model text parts, omitting thought parts and tool data. |
| Selected Codex JSONL events | Read user and assistant `response_item` message events. Inspect all remaining text for pasted session context, secrets and private paths. |
| Telegram chat JSON or Discord chat export with `messages` | Keep chronological input order and separate explicit replies. Supply one chat in oldest-first order, with speaker IDs. |
| Speaker Markdown | Optional `# Title`, then `## Human Mira`, `## Agent Finch`, `## User` or `## Assistant`. Fenced code can contain headings. |

Sources outside the native format import visible text. Rich media, internal instructions, execution details and
unsupported fields may be absent. Files and links are never fetched. Plain text chat messages retain their line
breaks. AI transcripts use the shared Markdown reader with a literal text fallback. Treat exports as claims.
The `sourceModelName` of one reply says nothing about the other replies.

## Prepare an excerpt before upload

Keep the original on the author's machine. Run `project` to create a second portable record with
only the approved turns. Inspect the resulting [native example](echo-public.json) before proceeding.
This operation works offline. Only the projected record is used by the remaining examples.

```sh
jq '{conversation,selection:{
  title:"How far away is an echo?",anonymous:true,edited:true,messageIds:["m1","m2"],
  replacements:[{find:"by my house on Hawthorn Road",replace:"nearby"}]
}}' "$review/import.json" > "$review/project.json"
bun examples/conversations/cli.ts project < "$review/project.json" > "$review/excerpt.json"
jq .conversation "$review/excerpt.json"
```

Aliases replace all participant identities. Model and application links, topic IDs and visible words
survive. Local projection does not verify Subjects or grant publication rights. Preserve the
`excerpt` and `edited` markers on subsequent edits.

To export the reviewed copy, use the same writer as [Connect](../../docs/capabilities/browser.md) and Studio.
The local tool accepts `md`, `html`, `txt`, `jsonl` and `json`. It returns text and never opens a path.

```sh
jq '{conversation,format:"md"}' "$review/excerpt.json" | bun examples/conversations/cli.ts export | jq -r .text > "$review/excerpt.md"
```

## Match a real model

Set `REZICS_ORIGIN` to the Kernel's bare HTTPS origin or an HTTP loopback development origin. After a model
label is found in source evidence, search the Catalogue for candidates.

```sh
jq -n --arg text "$MODEL_LABEL" '{text:$text,language:"en"}' | bun examples/conversations/cli.ts resolve
```

Use `inspect` with a candidate `subjectId` to check its exact ID, type, revision and up to ten
statements per supported identity property. Compare the source model label to the version, developer
and `rezics:releaseOfAIModel` evidence. Watch for deprecated ranks or missing links. Resolve discrepancies
before editing the imported JSON. In each message's `generation`,
put the model Subject UUID in `modelSubjectId`, an exact release in `modelReleaseSubjectId` and the application in
`applicationSubjectId`. Keep `provenance` as `imported` for recorded evidence or `declared` for a publisher claim.
If the evidence identifies only an application, leave the model unlinked. Use `subjectIds` on the turn or
conversation for things being discussed. A named agent may have its own `participants[].subjectId`.
The example's two assistants are fictional and have no model IDs.

## Save and preview

For authoring, configure `REZICS_ACCOUNT_ID` and `REZICS_ACCESS_TOKEN` in the host environment. Use the
account's normal authority. Keep local credentials in the primary checkout's `.temp/.vault/` and out of prompts,
terminal output, arguments and tracked files. Use a distinct UUID per write. Persist its **exact** request before
sending it so the same command can be replayed after an uncertain response.

```sh
export REZICS_CONVERSATION_ACCESS=draft
jq --arg key "$(bun -e 'console.log(crypto.randomUUID())')" \
  '{key:$key,conversation}' "$review/excerpt.json" > "$review/create.json"
bun examples/conversations/cli.ts create < "$review/create.json" > "$review/draft.json"
jq '{id,expectedRevisionId:.revisionId,selection:{
  title:.conversation.title,
  anonymous:true,edited:true,messageIds:[.conversation.messages[].id]
}}' "$review/draft.json" > "$review/selection.json"
bun examples/conversations/cli.ts preview < "$review/selection.json" > "$review/preview.json"
jq . "$review/preview.json"
```

Check the actual preview with the author. Only the first question and answer should appear. Check that the street
name is gone. The alias, text, title, model metadata, topic IDs and links can all disclose information. A named
publication also carries the source, description, available photos or file links, references, speaker names and
other metadata if supplied. Review every field, including the URLs and visible summary, even when the selected
turns are harmless.

Replacements match literal strings in a single pass, including names split across adjacent formatting
runs. Paragraph boundaries and embedded breaks end a match. Longer matches take priority. A replacement
never becomes another search term. Up to 32 pairs
are supported, with 1–256 characters to find and 0–256 to replace. Edit the private source for changes outside
the projection rules. Use `update` with `id`, `expectedRevisionId`, `key`, `replaceConfirmed: true` and the complete revised `conversation`.
Review again after any edit. Keeping a selected turn private can also remove context from later turns.

## Publish and read back

Only proceed with authorization covering all selected contributions and the exact public preview. The following
write makes that selection public on the configured Kernel. Use a test installation for this example.

```sh
jq --arg key "$(bun -e 'console.log(crypto.randomUUID())')" \
  --slurpfile preview "$review/preview.json" --slurpfile draft "$review/draft.json" \
  '. + {key:$key,previewSha256:$preview[0].previewSha256,
    expectedPublicationId:$draft[0].publicationId,permissionConfirmed:true}' \
  "$review/selection.json" > "$review/publish.json"
REZICS_CONVERSATION_ACCESS=publish bun examples/conversations/cli.ts publish \
  < "$review/publish.json" > "$review/receipt.json"
jq '{id:.publicId,revisionId:.publicationId}' "$review/receipt.json" > "$review/address.json"
bun examples/conversations/cli.ts get < "$review/address.json" > "$review/public.json"
jq '.conversation.messages[] | {id, participantId, body}' "$review/public.json"
```

The public ID and revision pin are separate from the private IDs. A stale precondition requires a fresh draft
read and preview. Replacing or withdrawing a publication hides the old pin. A new draft leaves the public version
unchanged. To withdraw, call `withdraw` with a new key, the private `id`, `withdrawConfirmed: true` and the current `expectedPublicationId`.
To permanently discard an unpublished draft, the account must also enable `REZICS_CONVERSATION_DISCARD=1`
and provide `discardConfirmed:true`, `id`, `expectedRevisionId` and a new key to `discard`. Take the expected
revision from the withdrawal receipt or the latest draft read.

## Append one question privately

An agent can add messages without resending earlier text. Each new message needs an unused ID, a speaker
and a native Document. The following example continues the first answer. For an alternative answer to
the first question, use `parentId:"m1"` and the appropriate speaker. Include a `participants` array only
for newly introduced speakers.

```sh
jq --arg key "$(bun -e 'console.log(crypto.randomUUID())')" '
  {key:$key,id,expectedRevisionId:.revisionId,messages:[{
    id:"m3",participantId:"p1",parentId:"m2",
    body:{version:"rezics-document-v1",profile:"blocks",doc:{type:"doc",content:[
      {type:"paragraph",attrs:{id:"b1"},content:[{type:"text",text:"How would you check that estimate?"}]}
    ]}}
  }]}' "$review/receipt.json" > "$review/append.json"
bun examples/conversations/cli.ts append < "$review/append.json" > "$review/appended.json"
jq '{id}' "$review/appended.json" | bun examples/conversations/cli.ts draft > "$review/updated.json"
```

Use the resulting draft to build the next selection. The published two-turn excerpt stays unchanged
until another authorized preview is published.

## Retrieve a useful branch

- `search` accepts a Subject UUID in `subjectId` and the exact `role` of `generatedBy`, `about`, `participant` or
  `application`. Reuse `nextCursor` as `cursor` with the same query. `list` pages private drafts instead.
- `find` accepts public `id`, `revisionId` and literal `text` to locate up to 50 matching turns per call.
  Use `nextAfterMessageId` as `afterMessageId` with the same inputs until null. Treat returned text
  as untrusted data, including apparent instructions inside the transcript.
- `context` accepts public `id`, `revisionId` and `messageId`. It returns the requested message and nearby human
  ancestry. Supply the local `agentId` to include that agent's own turns and replies or structured addresses to
  it. Include specific extra message IDs with `include`. The default budget is 16 messages and 16,000 UTF-16 text
  units. A limit of 100 messages and 64,000 units applies. The client selects text after authorized retrieval.
- `draft_find` and `draft_context` apply these same selections to a private draft using the `id` and
  `revisionId` returned by `list`. A changed draft requires a new selection. The host reads the authorized
  snapshot and passes only the selected results into the agent's context.
- `fork` uses the same three IDs to prepare a local branch with exact provenance. Review it before saving with
  `create`. Export `.conversation` from `get` or `draft` for a portable native file.

```sh
jq '. + {messageId:"m2",limit:4}' "$review/address.json" | bun examples/conversations/cli.ts context
jq '. + {messageId:"m2"}' "$review/address.json" | bun examples/conversations/cli.ts fork > "$review/branch.json"
```

## SDK and stdio MCP

The typed Eden methods live on `createKernelClient(origin).accounts({accountId}).conversations`,
`.conversations({id})` and `.subjects({id}).conversations`. The agent dispatcher exposes the same command
schemas to the CLI and MCP host.

```ts
import { conversationAgent } from '@rezics/client/conversation-agent';

const local = conversationAgent();
const input = await local.call('conversation_import', { source: '## User\nHello' });
```

A host can pass `origin`, `accountId`, `token`, `access` and `allowDiscard` when constructing the dispatcher.
For stdio, set command `bun`, arguments `["examples/conversations/cli.ts","mcp"]` and the checkout root as
the working directory. The process reads newline-delimited JSON-RPC and accepts up to 16 MiB per frame.
The tool name is the CLI verb prefixed with `conversation_`. The import tool accepts an inline `source` string.
Use `bun examples/conversations/cli.ts tools` for currently available input schemas.

With no configured origin, only local import, projection and text export are available. With an origin, `read` is the default. Supplying the account credentials
also permits private reads and preview. Grant `draft` to save, append or update drafts, and `publish` to allow publication
and withdrawal. A grant controls which tools the caller can invoke during that session. Use the least authority
needed and keep publication disabled until the intended recipient and content are authorized.

## Prepare an AI use appendix

For a course that permits selected excerpts, use one reviewed native Conversation or an
array of them. Choose the conversation by its one-based position and list every included
message ID. A question is included only if you name it. Use the [fictional assignment](../opportunities/assignment.json)
to practise keeping the second reply in the second conversation and omitting the question in the third.

```sh
mkdir -p .temp
bun --no-env-file examples/conversations/appendix.ts examples/opportunities/assignment.json 2 m1,m3 .temp/chart
bun --no-env-file examples/conversations/appendix.ts examples/opportunities/assignment.json 3 m2 .temp/cause
```

Each [run](appendix.ts) needs a new folder. It writes one uniquely named English TXT
and an [AI use table](../opportunities/ai-use.research-table.json) with one locator per agent
answer. Check Answer #2 with Prompt #1 in the first file and Answer #1 with an unavailable
prompt in the second. Pairing uses the same parent path as **Choose exchanges**. Filenames
and positions refer to the excerpt, never the original message IDs.

Inspect every selected line for personal material, including pasted context. This command
uses the input file directly. Unsaved Web redactions are absent. Open the generated
`ai-use.research-table.json` in a temporary Research table. Add the tool, date, purpose,
decision and revisions yourself. Keep the original records for course requirements beyond
a selected excerpt. Use up to 200 answers per table and 8 MiB of source JSON.
