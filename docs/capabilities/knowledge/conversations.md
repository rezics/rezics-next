# Conversations

A reader finds a promising answer on a model's Subject page. They can inspect the prompt, compare a
second answer to that prompt, cite one turn in a Knowledge document and continue the selected branch
privately. A publisher can show the two answers while keeping an earlier personal exchange private.
[Studio](../../../apps/web/src/studio/README.md) and the [agent guide](../../../examples/conversations/README.md)
use the same Content publication contract.

## One record, several speakers

A portable [Conversation](../../../packages/document/src/conversation.ts) uses `rezics-conversation-v1`.
Each message belongs to a local participant and carries a native Document body. Human, agent, tool
and unknown speakers can coexist. Keep source order. A `parentId` selects the earlier turn whose history
this message continues. Two answers to the same question can share a parent. A group-chat `replyTo`
points at a particular earlier message without changing that history. `addressedTo` names participants.
Neither a mention nor a speaker label grants account authority.

[Connect and Studio](../browser.md) can open an archive on the device. Select one exchange at a time
for the native importer. The current branch hint and local media live outside the portable record. Review warnings when a source omits the model, hides turns or
contains unsupported media. Imported text can contain instructions, names and private data. Treat it
as source material. Keep hidden reasoning and raw tool payloads out of the record. Use text activity
summaries and explicit HTTP(S) references or attachment links where appropriate. Imports do not fetch
remote media. Messaging owns live membership and delivery. Invitations and private chat links convey no
right to republish a conversation.

## Local import in Dialogue

[Review import](../../products/personal/conversations.md#import-a-private-copy) accepts files and pasted text
through the [archive reader](../../../packages/conversation-export/README.md). A signed-out visitor at
`/studio/conversations` can review one selection and download its JSON or a [text transcript](#review-a-local-text-file). Aliases start enabled.
Only the bare address offers this local review. Draft, fork and create links require sign-in.
Connect targets the idle signed-in file input at `/studio/conversations?create=1`.

File selection, search and review stay in memory. Sign-in carries only a return address.
To keep a review, export the JSON and select that file again after signing in. An account
change in a different tab leaves an active local review in place until you clear it or leave.
The [archive worker](../../../apps/web/src/conversations/archive.worker.ts) retains up to 10,000
records and 64 MiB of native data under the reader's limits. Check warnings even when
there are matches. A later file can be unreadable. Cancel terminates the worker. Retry
reads the same input afresh. Clearing or leaving releases it.

### Find an exchange across branches

[Choosing between identical titles](../../research/product-visits/archivepick.md) can require
a reply outside the current path. In a batch with several readable conversations, a title
or source filter alone returns one row per conversation. Preview the current message
or, without a hint, the first message. A message phrase or a local calendar day yields one
row per matching turn. Both filters apply to the same turn. Compare each recorded message
time in the device time zone, skipping undated turns only when a day is specified.
Show the readable conversation number, message number, recorded source and local message
time where available. A branch label compares the message with the supplied endpoint
and its parents. Back restores the same page and result, including when the next result
belongs to the same conversation.

On submission, compare labels once per record. With a phrase, scan the visible body text
of qualifying messages once, ignoring case and collapsing whitespace. Exclude concealed
text and metadata. Keep only matching positions in source order, bounded by the retained
messages. A page reads up to 12 positions directly, extracting context and checking ancestry
within those conversations (at most 2,000 turns each). The thirteenth result can be another
reply within the same conversation. Opening sends only the chosen record to the form.

[A later correction](../../research/product-visits/conversationpick.md) can repeat the first
phrase. Flag additional non-overlapping matches on the displayed page. Only the opened
turn needs offsets for each occurrence, at most one unsigned 32-bit position per UTF-16
unit within the 2 MiB record. Stepping changes the excerpt without selecting content.

A message result opens with nothing selected. Jump to the original turn, select just
that message or include its parent chain. Ordinary conversation review still
uses the source hint to select the indicated turn and its parents. Without that hint, multiple
branch ends start with no selection. The import and publication forms share the same selection
controls. A second worker validates the preview, using the native projection for subsets, aliases
and literal replacements. An intact record preserves silent addressees too. The editor and JSON
download receive only the reviewed copy. Original media, parser diagnostics and replacement rules
stay outside it. Opening the editor issues no save or publication command.

If the match is included, carry its position in the ordered selection into the preview
and unsaved editor. The projected ID and number can change. Keep the jump local to the
page. Select a precise passage only if the normalized visible text still agrees and the
[quotation reader](../../../apps/web/src/knowledge/quotation-location.ts) can locate the range
in one paragraph. Otherwise focus the message. An omitted message has no jump.

### Compare separate exports

A [student comparing two answers](../../research/product-visits/coursearchive.md) can pick the
displayed turn in a result or a different turn inside an open conversation. The local
[comparison](../../../apps/web/src/conversations/archive-comparison.tsx) requires two distinct
records from one read. Store each record and turn position independently of its search
query, page and row. Changing a filter invalidates the search positions in the worker.
Returning to the first hit reruns its search when needed and focuses the original row.
Clearing, cancelling the read or leaving releases both choices.

Follow each retained parent path independently. Show the nearest earlier human turn on
that path, even when a tool or another speaker intervenes. Keep directed replies separate.
A linear import such as Claude follows retained transcript order. Original ancestry and
missing files cannot be reconstructed. Compare visible body text only. Show omissions,
attachment titles and source counts without fetching their destinations.

The worker indexes the two chosen records in linear time, at most 2,000 messages and
2 MiB each. Send two answers with at most two prompts and their path numbers. Avoid a
second archive or an index of pairs. Reuse [Studio’s word comparison](../../../apps/web/src/studio/manuscript-text-diff.tsx)
with at most 8,192 UTF-16 units and 1,024 segments per aligned region and 65,536 cells
in total. Group changed runs by common text offset. Moving to a change scrolls
each affected reading to its mark. Longer changes still show both complete visible
texts, without word marks.

When both nearest human turns exist and their visible text differs, **Show prompt changes**
uses those turns for the summary, highlights and navigation. Without it, a changed time at
the end of a long source can sit below both scroll positions. The [shared comparison](../../../apps/web/src/conversations/archive-comparison.tsx)
applies the same bounded alignment to only the active pair. Switching pairs can repeat that
work. It keeps two change positions and needs no further draft read or archive scan.
The answer selections, review choices and search return destinations stay fixed.
Missing earlier turns never substitute an empty prompt. Attachments, references and hidden
words remain outside both alignments.

**Review only** opens a single source with the indicated numbers selected and aliases on.
Only a direct edge between selected turns survives projection. A JSON preview from this
comparison flattens bodies containing concealed content to visible text before applying
replacements and marks the copy edited. Limit this conversion to 20,000 line breaks
across the selected bodies. The ordinary import retains native spoilers.
Review and download each copy independently. Reopening two reviewed files starts a new
batch with new positions and only the context each file kept.

## Identify the answer's model

A participant can switch models between replies. Attach generation evidence to the **individual answer**.
Use the [model identities](../../../packages/definitions/docs/software.md#ai-models) and check the provider's name,
version and release relationship against the source. Record the original label as `sourceModelName` even
when the Catalogue has no match. Leave uncertain identities unlinked. The Kernel checks current Subject
visibility and the declared model, snapshot and application types. Those checks cannot authenticate an
export or establish which service generated the answer. `imported` and `declared` describe the claim's origin.

| What the reader wants to find | Native field | Discovery role |
| --- | --- | --- |
| Answers attributed to a specific `rezics:AIModel` | `generation.modelSubjectId` | `generatedBy` |
| Answers attributed to a specific `rezics:AIModelRelease` | `generation.modelReleaseSubjectId` | `generatedBy` |
| The application in use, a `schema:SoftwareApplication` | `generation.applicationSubjectId` | `application` |
| A speaker linked to a Subject | `participants[].subjectId` | `participant` |
| A topic discussed in the exchange or one turn | `subjectIds` | `about` |

A model family groups related models through `rezics:modelInFamily`. An exact snapshot can link to
its model through `rezics:releaseOfAIModel`. Discovery uses the explicit Subject IDs on the publication.
A conversation that compares two models can discuss both and still attribute each answer separately.

## Work in Dialogue

When signed in, open `/studio/conversations` with the site's locale prefix for your private drafts.
If asked to sign in on a direct link, you return to the requested draft, import or branch.
**Start from scratch** opens the title and first message. **Review import** opens the local
file and paste workflow. A recipient can also choose **New conversation** for a blank draft or
**Continue privately** on a published turn.
The branch copy includes only the visible parent chain. **Original conversation** leads back
to the exact published turn.

Find a saved draft by title in the header. The title query and recently visited page positions stay
in the current account's open workspace. Leaving the workspace clears them. Reopening a draft or
returning to **Private drafts** reads fresh data. Equal titles and counts have separate identifiers.

Use **Details** to rename a conversation or edit its participants and topics. **Read branch** keeps
the draft's message numbers and opens at the chosen turn. **Continue this branch** starts
a new message with that turn as its parent.
When you choose what to publish from a branch, only that turn and its parent chain start selected.
**Apply to draft** keeps the edit in the open workspace. Use **Save privately** before closing it.
An uncertain save offers the same request again. If the saved draft changed elsewhere, download
your edits or save them as a new private draft before reloading.

The editor keeps the published reader link separate from private changes. **Read publication** and
**Copy link** use the public ID and published revision. **Review withdrawal** explains which links
will stop working. After confirmation the editor reads the remaining private draft again.

### Find an answer in saved drafts

[Choosing between saved copies](../../research/product-visits/dialoguefind.md) requires
a different read from local archive search. **Find in messages** works on up to three
drafts chosen on the current directory page. Changing pages clears the checkboxes.
A passage explicitly chosen for comparison can outlast this search.
The title filter, checkboxes and phrase field issue no requests for bodies. Submitting
reads each chosen private draft by account and ID. Keep failures separate from empty
results. A retry reads the affected draft again. If a read returns a newer revision
than the directory showed, flag the change and show any updated title. Never infer
coverage of unread drafts.

The [finder](../../../apps/web/src/conversations/draft-finder.tsx) runs the archive matcher
over visible message bodies on all branches, excluding spoilers. A literal phrase can
contain up to 256 UTF-16 code units. Ignore case and collapse whitespace. Each submission reads
at most three records of 2 MiB and 2,000 turns each. Scan once per draft and page
matching turns by position. Resolve repeated phrase offsets only within the displayed
message of each draft. The previous turn follows the parent edge, including when a
directed reply points elsewhere.

Opening a branch reads one draft again. Require the same ID and revision before using
the turn and passage offsets. Preserve the draft’s original message numbers. The
[passage reader](../../../apps/web/src/conversations/archive-passage.ts) falls back to
the turn when the displayed passage cannot be located reliably. Returning to the
directory keeps the search choices and last opened position in the account’s current
visit. Drop result bodies and require another submission to inspect them. Only the
draft ID enters the address. The phrase stays out of requests and browser history.

### Compare passages from saved drafts

[Which two passages?](../../research/product-visits/twodrafts.md) follows two replies
with the same directory title and parent number. [Different search terms](../../research/product-visits/pairfind.md)
can locate answers to different questions. Choose **Compare** even when searching a
single draft. Navigation among matches leaves a choice intact. A different passage
from the same draft can replace that choice, never supply the other side.

The mounted private directory keeps the first choice across **Back**, page changes
and title filters. Retain just the IDs, title, phrase and positions needed to identify
one occurrence. The second choice belongs to the current search. Either choice can
be removed. Closing the finder, leaving the directory or retiring the session owner
clears the comparison. Keep it out of the route's remembered finder position.

**Compare passages** requests exactly two independent [private reads](../../../apps/web/src/conversations/actions.ts)
under the current account, up to another 2 MiB each. The
[comparison](../../../apps/web/src/conversations/draft-comparison.tsx) checks each side against
its own phrase, draft and revision IDs, turn position, message ID, occurrence number,
count and normalized span. Require the revision that supplied the hit even if the
directory summary was older. Only show a pair after both checks succeed. Failure retires
the affected choice and any corresponding result. **Read again** can retry a current
row. Search afresh for a choice from another page. Cancel ignores late responses.

Reuse the [archive comparison](../../../apps/web/src/conversations/archive-comparison.tsx)
for the visible messages, bounded difference navigation and each side’s own prompt
and ancestry. Row numbers can repeat across searches, so label those sides A and B.
Keep both draft and revision identifiers inspectable. **Return to result** restores
a current occurrence in place. For a different search, focus its verified excerpt and
offer **Read branch** without adding a fourth draft to the current search.

## Compare replies to one prompt

A reader following a link to reply #44 may have missed both the prompt at #40 and another reply
by the same model. **Shared prompts** lists branch points across all windows of a long
transcript. Open **Compare replies to #40** on the reply or **Compare answers** on #40. The
[comparison](../../../apps/web/src/conversations/compare.tsx) keeps the opening reply in view. In
**Read branch**, it can also show siblings from the rest of this draft. A jump outside that
branch returns to the full draft at the selected turn.

A pair requires two different message IDs with the same visible `parentId`. An addressed reply
alone never qualifies. The prompt appears once, with the same spoiler controls as the replies.
Choose either side by number and speaker or model. Repeated labels have a spoiler-free text hint.
The recorded model and the origin of that claim belong to each turn. The comparison makes no
judgment about which reply is correct.

- **Review only** starts the draft's existing review with exactly the numbered prompt and one
  or both replies. **Select only** in an open selection replaces its message list and preserves
  the title, aliases and replacements. Neither includes earlier history, later replies or the
  target of a directed reply unless the numbered set already contains it. Check the projected
  version before saving, downloading or publishing. The title and topics can still identify people.
- On a publication, each turn has its own citation and private continuation. Selecting words in
  one column cannot supply a quotation for another. Opening the prompt or another answer keeps the
  original address for the return trip. Dismissal restores a linked passage.

The 41st turn can fall outside the prompt's 40-turn window. Build positions and groups of direct
children in one pass each over the active record, even while displaying a single path. Opening
a comparison examines one sibling group and renders three bodies at most. The 2,000-turn and
2 MiB limits also bound the text used to distinguish repeated names. No pair enumeration,
additional transcript read or model request is needed.

### Branch navigation evidence

[ChatGPT's version guide](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt)
describes inspecting an older exchange, copying text and returning to the edited conversation.
Its [sharing guide](https://help.openai.com/en/articles/7925741-sharing-conversations-and-scheduled-tasks-in-chatgpt)
distinguishes sharing a single answer from sharing conversation history.
[Open WebUI's export specification](https://docs.openwebui.com/features/chat/chat-export-format/)
separates message ancestry from the current endpoint. Its
[chat guide](https://docs.openwebui.com/features/chat/) describes parallel answers, merging and
forking. In [Open WebUI v0.6.34](https://github.com/open-webui/open-webui/blob/v0.6.34/src/lib/components/chat/Messages.svelte),
`showPreviousMessage` and `showNextMessage` switch siblings and follow the last child down
the new path. These observations come from documentation and source inspection under the
[Open WebUI licence](https://github.com/open-webui/open-webui/blob/v0.6.34/LICENSE).

Dialogue adopts reversible inspection and side-by-side reading. Automatically following the
latest descendant could cite a follow-up. Merging answers would blur their attribution. Keep the
two source turns separate and require an explicit choice between a citation, an excerpt and a fork.

## Review a local text file

Use **Review TXT** in the selection for an import, a new working copy or a saved draft.
[Choosing the right handoff](../../research/product-visits/excerpts.md) explains how the recipient's
task affects the file. A comparison starts with the named turns. A branch starts with its
parent chain. With multiple endpoints and no chosen path, select the turns explicitly.
A stale draft or unsaved edits can supply local text for TXT or a separate private memo.
Keep publication disabled and preserve the recovery state on return. A file describes this device's copy at review time.

The [file projection](../../../apps/web/src/conversations/transcript-file.ts) runs in a dedicated
archive worker. It applies the native anonymous projection and literal replacements to the
message bodies. A nested walk keeps text, hard breaks, lists, table cells, code and
renumbered footnotes. It flattens formatting, omits ruby annotations and marks concealed
text as omitted even if the author revealed it. The output has speaker aliases and new
message numbers. Keep a selected parent or reply by file number. Mark a missing target
as omitted without inferring a connection to a nearby turn. The file leaves out the title,
description, identities, model details, topics, activity logs, link destinations and media.
Words in the body, including typed URLs and names, can still identify someone.

Review covers every selected turn across the 40-message windows. The existing record and
projection limits bound input and replacements. Index the selected turns once in source
order and visit each projected node once. The preview shows the entire plain text beside
the source numbers and byte count. Only the displayed text becomes the UTF-8 download.
Closing the review cancels pending work. Each reopening uses the current selection and
edits. No account command, publication permission or public address participates.

### Choose exchanges for TXT

[Two non-adjacent interviews](../../research/product-visits/transcriptpick.md) can share an
answer’s wording. **Choose exchanges** starts at the matching source number with
nothing checked. The [picker](../../../apps/web/src/conversations/transcript-choices.tsx)
resolves the nearest human on each agent’s parent path in source order. Include
the question only if already in the enclosing selection. Never substitute a
directed reply or an earlier question for an excluded one. Unpaired turns stand
alone. Picks refer to source IDs. A shared question remains until its last
chosen answer is removed.

Search only the prepared bodies, once per turn per query, using the file offsets
to exclude generated headings. Show five rows per page. Filtering leaves choices
intact. Reproject the union in source order with the same worker and replacement
rules. Only offer the current preview’s bytes. Returning to the picker allows
revision. Full TXT discards the subset. Closing or changing the underlying inputs
retires the picker and pending work without changing any draft or import selection.

### Find a remaining spelling

[Find in TXT](../../research/product-visits/residual.md) searches only the prepared string.
It includes generated headings, aliases, replacement text and typed addresses. Search
one literal line of up to 256 UTF-16 units with whitespace intact. Unicode case-insensitive
matching is the default. **Match case** affects this search alone. The existing
replacements remain case-sensitive. The query and highlighted occurrence stay in the
open review and never enter the download, search history or account commands.

Each generated turn carries its starting offset and original number outside the file.
This distinguishes a heading typed into a code block from an actual new turn. A hit
before the first turn belongs to the file heading. The [finder](../../../apps/web/src/conversations/transcript-find.tsx)
scans one bounded output per query or case change. For a file of N UTF-16 units and a
nonempty term of L units, store at most floor(N / L) non-overlapping offsets as 32-bit
integers. Movement reuses the offsets, consults at most 2,000 turn boundaries and
highlights one range. It never scans other conversations.

## Write a private memo

[Review memo](../../research/product-visits/dialoguewriting.md) starts from the current
selection or a prepared TXT subset. The account must have memo create and read
access. A guest review stays local across sign-in elsewhere. Neither selecting
messages nor reviewing the memo sends dialogue text.

Use the [worker projection](../../../apps/web/src/conversations/transcript-file.ts)
for aliases and redacted text. Inspect eight messages per page, with a running
count across pages. A checkbox changes only the memo. Keep original turn numbers
in source order. Point parent and reply labels only to checked turns. Mark missing
targets as omitted. Only the writer’s title, optional introduction and checked
sections become native headings and paragraphs. The original title, identifiers,
link targets and unchosen text stay out. Literal URLs typed in message text can
survive. Check the displayed words.

The [adapter](../../../apps/web/src/conversations/dialogue-memo.ts) validates one text
memo before requesting a private write. Retry an uncertain create with the same
binding, key and body on the mounted selection. An acknowledged save can open
the current memo through Notes’ in-memory return helper. Departure still protects
the original file or draft. Leaving ends local retry and review state. No memo
address enters a URL, and no conversation write or publication is involved.

## Review before publishing

1. In `/studio/conversations`, import or write a conversation. Use **Review before saving** to prepare
   a private excerpt on the device. An agent can use `import` and `project` locally for the same purpose.
   Save the reviewed version as a private draft.
2. Choose the turns or a branch, set a public title, mark edits and choose whether to use aliases.
   Selected turns retain their order. Missing parents and other omitted participants stay absent.
3. Review the exact server preview. Anonymous mode rewrites speaker and message IDs and strips speaker
   Subjects, names, roles, source details, fork ancestry, timestamps, links in formatting, attachments,
   activity logs and usage counts. Topic IDs, model and application information, language and visible text
   remain. A name in prose, a typed URL or a unique model label can still identify someone. Use literal
   replacements or edit the draft and review again.
4. Confirm permission for every selected contribution. The publisher's confirmation is an attestation.
   The importing client and the account responsible for the publication are separate from the speakers.
   The public record omits the private account and draft address.
5. Saving or appending changes only the private draft. Publishing replaces the current public snapshot.
   Changing anonymity or republishing after withdrawal creates a new public ID. Withdrawal stops
   public reads, removes discovery entries and advances the draft revision. Discard moves an
   unpublished draft to account Trash. Restore brings back a private draft at a new revision.
   A person who has already exported or forked a copy retains that copy.

## Read, cite and continue

The page search finds visible text, speaker names and source model names across the whole published
transcript. It stays local to that reading. A search result can also start a
[comparison](#compare-replies-to-one-prompt) from the matching reply.

A public reader can save the public ID to [Favorites](../../../services/kernel/src/content/private-favorites.md). A saved item opens
the current accessible publication. A citation binds the public ID, revision and message ID.
A replaced or withdrawn revision becomes unavailable. Public disclosure rechecks the account and
referenced Subjects, including when resolving a favorite or a Knowledge citation.

Open `/conversations/{id}?revisionId={revisionId}#message-{messageId}` with the site's locale prefix.
At the linked turn, **Previous in branch** previews the published parent even across a page boundary.
**Reply to** identifies the turn being addressed. An excerpt can omit either relationship. Follow a
turn to read it in full, then use **Back** with the linked message number to return to the original
turn and passage. The shared address stays in place.

**Copy citation** copies the pinned message link that [Knowledge](README.md) accepts.
Selecting up to 240 UTF-16 units within one visible paragraph also produces a passage link. Reopening
checks the block, offsets and text digest before selecting the words. If the passage cannot be verified,
the reader reports that beside the message. An unsupported new selection links to the whole message.

Forking copies only the visible parent chain into a new working copy with the public origin pinned.
The [context selector](../../../packages/document/src/conversation-context.ts) gives an agent the requested
turn, explicit additions and a bounded history. Other agents' answers require explicit selection or
a directed exchange. Only a directed human request is a wake candidate. The caller owns execution.
No model is invoked by importing, publishing, reading or forking.

## Kernel contract

All paths are relative to `/v1`. The private base is `/accounts/{accountId}/conversations`.
Use one `Idempotency-Key` per mutation and reuse the original key and payload on uncertain retries.
An HTTP 412 requires a fresh read and review. A receipt carries private `id`, private `revisionId`,
and nullable `publicId` and `publicationId`. The last is the reader's public `revisionId`.

| Operation on the private base | Input and result |
| --- | --- |
| `GET` and `GET /{id}` | Page draft summaries or read one draft with its receipt. |
| `POST` | Save `conversation` and return the draft. |
| `PUT /{id}` | Replace at `expectedRevisionId` with `conversation` and return the draft. |
| `POST /{id}/append` | Supply `expectedRevisionId`, new `messages` and optional new `participants`. Return the receipt. |
| `POST /{id}/preview` | Supply `expectedRevisionId` and `selection`. Return the projection and `previewSha256`. |
| `POST /{id}/publish` | Repeat the preview input with its digest, `expectedPublicationId` (initially null) and `permissionConfirmed: true`. Return the receipt. |
| `POST /{id}/withdraw` | Supply `expectedPublicationId` and retain the new receipt. |
| `POST /{id}/discard` | Supply `expectedRevisionId` and move the unpublished draft to Trash. |

Read the current publication with `GET /conversations/{id}`. Include `revisionId` to pin a read.
Use `GET /subjects/{id}/conversations` with an optional exact `role` filter. Lists return `items`
and `nextCursor`. Continue with the same arguments and the opaque `cursor` until it is null, including
after a page with no visible entries.

A native record is limited to 2 MiB, 2,000 messages, 128 participants and 64 distinct Subjects.
The indexed private list examines at most 33 entries and the Subject list at most 13 candidates per
page. Title search in Dialogue checks up to four consecutive private pages per request from the
reader, stopping at the first page with matches. It keeps one result page and up to eight previous
cursor positions. Continue searching after a group with no matches when another cursor is offered.
The publication stores role edges for the selected excerpt. The command receipt and change
event carry no transcript. See [Content acceptance](../../areas/content.md#native-conversation-publication).
