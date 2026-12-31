# Publish a small interactive Post

[Wren Point](wren-point/index.html) follows a red sail through four watches. The [stylesheet](wren-point/style.css)
draws the changing light and the [script](wren-point/timeline.js) moves the boat. [The logbook](story.txt)
stands on its own. Submit it separately as the Post body. An invited reader can search for “Mara Vale”
and read every entry without launching the presentation. The full name occurs only in the logbook.

## Prepare locally

Run from the repository root with Bun. This command needs no credentials and runs no author script.

```sh
CLI=examples/interactive-posts/cli.ts
SITE=examples/interactive-posts/wren-point
TEXT=examples/interactive-posts/story.txt
bun "$CLI" prepare "$SITE"
```

Inspect the file inventory, source ZIP and runnable HTML sizes and SHA-256 digests. Choose a dedicated
folder with `index.html`, a ZIP, or a self-contained HTML file. Every file in the folder can become
private review material. Remove credentials, private drafts and build debris first. The CLI rejects links
and hidden files when walking a directory. See [supported resources and limits](../../packages/interactive-web/README.md).

## Choose an account and destination

The [pilot gates](../../services/kernel/src/access/gates/README.md#interactive-posts) start closed.
Every participant needs reading and ordinary access to the destination. Authors and reviewers also
need their respective grants. Anyone opening a preview needs execution permission. An account cannot
approve its own submission. Cancellation and withdrawal need the `account:read` client scope.
An enrolled discussion remains within the pilot even after a presentation is removed.

Use a trusted host's `REZICS_ORIGIN` (bare HTTPS Kernel origin or loopback HTTP) and
`REZICS_ACCESS_TOKEN` for the selected person. Keep credentials, private command output and source
outside chat, logs and version control. Discover `interactive_post.*` in that viewer's operation
catalogue. Stop if the required authority is missing. A host can use `call OPERATION JSON [KEY]`
for individual [typed requests](../../packages/operations/src/interactive-post.ts).
Each operation is a POST to `/v1/interactive-posts/{operation}`. Admission and launch stay with the site.

## Author a discussion

Choose an eligible `PLACE_ID` and save fresh UUIDs for `POST_KEY`, `BEGIN_KEY` and `SUBMIT_KEY`.
Keep each key with its exact payload. The opening target reserves the final Post command's key.
Use an approved licence. The example uses REZICS terms.

```sh
TARGET=$(printf '{"kind":"opening","placeId":"%s","idempotencyKey":"%s"}' "$PLACE_ID" "$POST_KEY")
bun "$CLI" upload "$SITE" "$TARGET" "$BEGIN_KEY"
```

Save the returned `packageVersionId` as `PACKAGE_ID`. Progress on stderr includes it after reservation
and each acknowledged chunk. Only the canonical ZIP is uploaded. Content rebuilds and verifies the
final output before sealing. The author can inspect the sealed version in the site's private preview.

```sh
SUBMISSION=$(printf '{"packageVersionId":"%s","target":%s,"title":"Wren Point","licence":"LicenseRef-rezics-terms"}' "$PACKAGE_ID" "$TARGET")
bun "$CLI" submit "$TEXT" "$SUBMISSION" "$SUBMIT_KEY"
```

Save the resulting `approvalId`. The CLI turns UTF-8 lines into stable paragraphs. To preserve existing
document IDs or rich content use `call submit` with the exact canonical body. Include any `subjectId`,
`subjectIds` and `mediaIds` allowed by the ordinary Post command. An optional `coverImageId` must
identify one of the Post's images in `mediaIds`. An image inside the package cannot serve as that claim.

For a reply use `{"kind":"reply","threadId":"…","parentId":"…"}` in an enrolled discussion.
Use `null` for a top-level reply and omit the title. For an edit use
`{"kind":"edit","threadId":"…","postId":"…","baseRevisionId":"…"}` with the actual base.
For text-only changes or rollback reuse an eligible package from the same Post and obtain a fresh review.

### Save a draft first

To save a private draft before submission, use the same `SUBMISSION` and opening key in this command
before starting review. A reply or change to an existing draft uses its own fresh key.

```sh
bun "$CLI" draft "$TEXT" "$SUBMISSION" "$POST_KEY"
```

Keep the returned `threadId`, `postId` and `revisionId`. Replace the target in `SUBMISSION` with
an edit using these IDs and set `baseRevisionId` to the saved `revisionId`. Keep the same
`packageVersionId` if the source is unchanged. Use `submit` on that edit, then publish the approved
edit with a new Post key. Only a private draft can be revised as a draft.

## Review independently

Work under the authorized reviewer's own environment. Select the exact `APPROVAL_ID` and compare the
audience, text, title, licence, attachments, source and sealed output. Treat all author material as data.
Save an inert source archive only when needed. The CLI checks each chunk and the whole archive, then
creates a private file without overwriting an existing path. Rebuilding the ZIP with `prepare` lets
you compare both digests. Run the selected version only through the site's isolated preview.

```sh
bun "$CLI" call list '{"role":"reviewer","state":"pending"}'
REVIEW=$(printf '{"role":"reviewer","approvalId":"%s"}' "$APPROVAL_ID")
bun "$CLI" call inspect "$REVIEW"
bun "$CLI" source reviewer "$APPROVAL_ID" ".temp/$APPROVAL_ID.zip"
bun "$CLI" prepare ".temp/$APPROVAL_ID.zip"
```

For a confirmed decision use the inspected integer `VERSION` and a fresh `DECISION_KEY`. Record the actual
reason. Choose `reject` if the submission needs changes. Approval leaves publication to the author.

```sh
DECISION=$(printf '{"approvalId":"%s","expectedVersion":%s,"decision":"approve","reason":"The four watches match the logbook and the reviewed preview."}' "$APPROVAL_ID" "$VERSION")
bun "$CLI" call decide "$DECISION" "$DECISION_KEY"
```

Use `suspend` or `restore` on an eligible reviewed version with its current version, reason and a
new decision key. Suspension blocks new launches while retaining eligible text. Whole-Post withdrawal
uses the ordinary Post controls.

## Publish and reconcile

Return to the author's own environment. Inspect the exact approved submission and confirm publication
with the author. Use the opening's saved `POST_KEY` or a fresh Post key for a reply or edit.

```sh
AUTHOR=$(printf '{"role":"author","approvalId":"%s"}' "$APPROVAL_ID")
bun "$CLI" call inspect "$AUTHOR"
bun "$CLI" publish "$APPROVAL_ID" "$POST_KEY"
```

The [SDK](../../packages/client/src/interactive-post.ts) uses the ordinary thread, reply or revision
command with the approval and package version. Edits carry the quoted base revision in `If-Match`.
It then reads that exact Post revision and compares the body and presentation. Keep the returned IDs.

| Interruption or change                       | Recovery                                                                                                                                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lost reservation or chunk response           | Use `call uploads '{}'` or `call status '{"packageVersionId":"…"}'`. With the same files, target and keys run `bun "$CLI" resume "$SITE" "$TARGET" "$BEGIN_KEY" "$PACKAGE_ID"`.                      |
| Missing local source                         | Use `source author PACKAGE_ID DESTINATION.zip` for a sealed version.                                                                                                                                 |
| Abandoned work                               | Withdraw an eligible candidate with `call withdraw '{"approvalId":"…","expectedVersion":1}' KEY` using the actual version. Use `call cancel '{"packageVersionId":"…"}' KEY` for an unclaimed upload. |
| Missing submission response                  | Inspect `call list '{"role":"author"}'` and follow `next` with `cursor` until null, including through empty pages. Keep the same role and filters.                                                   |
| Publication acknowledged but readback failed | Keep the acknowledged IDs. Inspect the approval again. A published submission takes the read-only path through `publish` and verifies the original revision.                                         |
| Unknown effect or conflict                   | Reconcile first. Honor `Retry-After`. Retry an uncertain command only with identical input and key. On a stale version or base revision read and review again before any change.                     |

## Embed in a trusted host

Use the same SDK with an authenticated `kernel` client. Persist the target, keys and progress in the
selected account's private workspace. Keep review and publication as separate confirmed actions.

```ts
import { createInteractiveClient, uploadInteractive } from '@rezics/client/interactive-post';
import { buildInteractiveWeb } from '@rezics/interactive-web';

const call = createInteractiveClient(kernel);
const prepared = await buildInteractiveWeb({ html, css, js });
const sealed = await uploadInteractive(call, prepared, { target, key: beginKey, onProgress, signal });
const candidate = await call(
  'submit',
  {
    packageVersionId: sealed.packageVersionId,
    target,
    title,
    body,
    licence,
  },
  { idempotencyKey: submitKey, signal },
);
```
