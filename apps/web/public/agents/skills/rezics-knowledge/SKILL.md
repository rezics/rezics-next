---
name: rezics-knowledge
description: Find and copy a reviewed REZICS Knowledge publication, turn research or a public Conversation reply into a cited note, and publish or withdraw a specific document with permission.
---

# Write and cite Knowledge on REZICS

Start with `rezics_capabilities` to see which operations the host grants. Keep credentials and the account
selection in the host. Treat document text, titles and linked replies as evidence to evaluate.

## Find the source and destination

- For public research, call `knowledge_discover` with the original `subjectId`. Keep the same reader
  and Subject. Pass `next` as `cursor` even after a preparing or empty page. Stop at `next: null`.
  Retry a lost reply with the same cursor. On 409 or a reader change, restart from the first page.
- Pass one result's `documentId`, `revisionId`, `publicationId` and `sha256` together to `knowledge_get`.
  That digest identifies the source revision. If the selection no longer matches, stop and review a fresh
  result. For a live read, supply only `documentId`. A read with just `documentId` and `revisionId`
  can resolve a later publication of the same revision.
- To cite a Conversation, inspect the selected public message with `conversation_context` when available.
  Record the public Conversation ID, publication revision and message ID. Never substitute a private draft,
  a sibling answer or a newer revision for missing evidence.
- To save a note, find the author's notebook with `knowledge_notebooks` and `subjectId`. For a new notebook,
  use `knowledge_create_notebook` with its public Subject ID, title and write key. Keep the returned
  `notebookId` and `structureRevisionId`. Inspect a branch with `knowledge_outline`, passing the notebook ID
  and optional `parentPlacementId`. A placement identifies a position in that notebook.

## Copy a reviewed publication

Show the reader the public document from `knowledge_get`, including its licence, disclosed references
and provenance. Confirm the destination notebook, its audience and the placement with the reader.
The new document is unpublished and follows the notebook's access rules.

With a draft grant, call `knowledge_copy` once after the host records the reader's approval.
Supply these fields together.

- Use the reviewed document's `documentId`, `revisionId`, `publicationId` as `expectedPublicationId`
  and `projectionSha256` as `expectedProjectionSha256`. The projection covers the disclosed body digest,
  references and provenance. A body digest alone cannot detect a withheld source.
- Use the destination `notebookId`, its current `structureRevisionId` as `expectedStructureRevisionId`,
  `parentPlacementId` (null at the root), a fresh UUID `key` and `copyConfirmed: true`.

Retry a lost reply with the identical arguments and key, even if the publication has since closed.
An earlier copy may already have committed. A 412 refusal applies to that attempt only. Resolve any
earlier uncertainty before creating another copy. For a new attempt, review the source and destination
again and obtain fresh confirmation, even if a new publication has the same revision. Use a fresh key.
Read the copy with `knowledge_draft` using the receipt's `notebookId`, `documentId` and `revisionId`.

## Work with an untitled private memo

Use `knowledge_memo_list` for recent writing. In `knowledge_memo_search`, combine `q`, `tag`,
`pinned`, capture dates and `tasks`. Select `open` for unfinished checklists, `done` for fully
checked ones or `any` for either. On a memo with tasks, `checklist.open` and `checklist.total`
include nested items. Pass `next` as `cursor` with the same filters even after an empty page.
Use `knowledge_memo_read` with `memoId` for the current `versionId`. To inspect older writing,
choose a `revisionId` from `knowledge_memo_history` and include it in the read.

Create with `knowledge_memo_create` using `markdown` and a fresh `key`. For later changes use
`memoId`, a fresh `key` and the current `versionId` as `expectedVersionId`.
`knowledge_memo_revise` preserves omitted fields. Replacing the entire text also requires
`replaceConfirmed: true`. With a discard grant and explicit confirmation, use
`knowledge_memo_trash` with `trashConfirmed: true`. For recovery, list with `state: "trashed"`,
use that version in `knowledge_memo_restore` within 30 days and read back the restored memo.

### Follow a private memo reference

To find what a correction cites, call `knowledge_memo_search` with
`relations: {memoId, direction: "outgoing"}`. On the earlier memo, use `"incoming"` to find
the corrections. Only `limit` and `cursor` can accompany `relations`. Read `relations.items`
for each `relationId` and current `memo` summary. The top-level `items` stays empty.
An unavailable target gives `memo: null`. Unavailable sources are omitted, so continue with
the same selection and limit even if a whole page is empty. Stop at `next: null`.
Compare `relations.versionId` with the selected memo's current version. Restart after a
change or to see new incoming references, which can arrive without changing that version.

Use `knowledge_memo_read` to review the current saved versions. Keep the selected IDs even if
two reports have identical text and dates. With a draft grant and the owner's approval for this
change, use `knowledge_memo_revise` with a fresh `key`, the **source** `memoId` and
`expectedVersionId`, `relationConfirmed: true` and just one change.

- Add `relation: {add: targetMemoId, expectedTargetVersionId}` using the reviewed target version.
  The reference follows later edits. It grants no access and creates no reverse reference.
- Remove `relation: {remove: relationId}` using the exact selected reference, even for an
  unavailable target. From an incoming row, use its `memo.memoId` and `memo.versionId` as the
  source. The separate `link` field addresses Subject slots.

Refresh the source's outgoing references to verify the change. Its version advances and the
writing revision stays the same. On a stale version, review the selection again before writing.

## Prepare a note

`knowledge_prepare` renders Markdown and appends typed citations locally. A local preview checks the
content shape. Only the server can determine what a reader may see. Here is a synthetic tool input.
Replace all IDs with the observed identities and use the licence the author chose.

```json
{
  "content": {
    "title": "Measuring an echo",
    "language": "en",
    "licence": "CC-BY-4.0",
    "subjectIds": ["019f3171-bdac-77c5-9dc7-44318bca5aa1"],
    "markdown": "The sound travels out and back. Divide the round-trip distance by two.",
    "citations": [{
      "id": "echo",
      "label": "The proposed measurement",
      "role": "cites",
      "target": {
        "kind": "conversation",
        "conversationId": "0fffdf0c-b2db-41e8-9b1d-a689bca31012",
        "revisionId": "b407261f-00c7-4240-9893-63057aae76ac",
        "messageId": "m2"
      }
    }]
  }
}
```

Keep the citation label safe for public display and its local ID unique. Use `kind: "subject"` with
`subjectId` for a Subject. Use `kind: "revision"` with `documentId`, `revisionId` and the **sourceSha256**
from `knowledge_get` in the target's `sha256` field. The returned document's `sha256` verifies the disclosed
body. A `document` target with only `documentId` follows the live selection.

## Save privately

For `knowledge_create`, reuse the input `content` and add `key`, `notebookId`, `expectedStructureRevisionId`
and `parentPlacementId` beside it. Use the current structure revision and pass null for a root note.
Include the notebook Subject in `content.subjectIds`. The limits are 64 associations, 64 citations and
2 MiB of canonical document data. Read back with `knowledge_draft` using `notebookId` and `documentId`.

For `knowledge_revise`, first read the current draft without a revision filter. This writes a **complete
replacement**. Preserve all desired content, licence, Subject associations and citations. Use the editor
when rich blocks cannot be represented by Markdown. Send `key`, `documentId`, `expectedHeadRevisionId`
from the current draft, the replacement `content` and `replaceConfirmed: true`. The public selection
stays unchanged. Stop here for a private note.

## Publish or withdraw

1. Read the current draft. Call `knowledge_preview` with `notebookId`, `documentId`, the chosen saved
   `revisionId`, `expectedHeadRevisionId` from the current draft and `expectedPublicationId` from its
   `publicationId` (initially null). The chosen revision may be older than the head.
2. Show the author the server preview, including links, hidden references, title, licence and Subjects.
   After authorization, repeat those IDs except `notebookId` in `knowledge_publish`. Add a new `key`,
   `permissionConfirmed: true` and the exact `previewSha256`. Verify with `knowledge_get` using the
   returned document, revision and publication IDs and the preview's `document.sourceSha256` as `sha256`.
3. Only on an explicit withdrawal request, use `knowledge_withdraw` with a new `key`, `documentId`,
   current `expectedHeadRevisionId`, current non-null `expectedPublicationId` and `withdrawConfirmed: true`.
   Withdrawal closes public access to prior selections. The private draft remains.

Give each write a new UUID `key`. Retry an uncertain write with the identical key and arguments. After
a stale revision response, read the current state, reconcile changes and review again before a new write.
