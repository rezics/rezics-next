# Fic in a protected Realm

A request, recommendation or answer is a published discussion Post. Its author, first publication,
parent, current revision, ordinary report, deletion, restoration and recipient checks belong to Content.
The [private Library record](../../../../docs/capabilities/library/fic.md) can reference a Post by ID. Reading, keeping,
tracking or revealing one creates no publication.

## Write and correct

Use the [closed shapes and neutral document builder](../../../../packages/operations/src/fic-post.ts).
Include a fresh idempotency key for each reviewed publication. Keep it on an uncertain retry.

| Operation | What to send |
| --- | --- |
| `POST /v1/threads` | Protected Realm as `placeId`, `kind: "discussion"`, published visibility, title `REZICS Fic`, licence, `body: ficDocument(mention)` and `fic` containing a request or recommendation |
| `POST /v1/threads/{id}/posts` | Exact `parentId`, licence, neutral body and `fic` with `parentRevisionId`. A recommendation can answer a request. An ordinary Fic reply can answer any Fic Post. |
| `POST /v1/posts/{id}/revisions` | Quoted current revision in `If-Match`, neutral body and complete replacement `fic`. The role, parent revision and original mention stay fixed. |
| `DELETE /v1/posts/{id}` | Ordinary author withdrawal of the whole Post. A withdrawn link cannot block this operation. |

`fic.realmId` and `fic.realmRevisionId` bind the review to a single group. The ordinary command checks
the active account, publication policy, place, participation and ancestor access. The [Fic check](fic-post.ts)
checks the currently protected Realm head, exact Post head and canonical neutral body inside that command.
Global, public, delegated and draft publication are ineligible. A changed head requires a new review.
The [native notification rules](notifications-contract.md) handle the optional mention and reply.
A mention is visible in the neutral discussion and cannot grant access.

The exact revision stores `fic` in a separate nullable JSONB field capped at 32 KiB. Only the neutral
body and optional native mention reach regular Post reads, search, quotes, history and notification
previews. The two erasure workers clear this field with the document. Neither author edits nor translations
can turn it into an ordinary visible document. Any user-entered wording and subjects belong to that Post
alone. They create no catalogue assertions.

## Read only on request

For an optional shared destination, follow [external source review](../../../../apps/web/src/library/fic/README.md#external-source-review).
The [notice check](fic-notice.ts) uses anonymous access to the approved author revision. An operator
can suspend a source independently of changes to that Post. Withdrawal of a recommendation is
always subject to the ordinary author checks and needs no source approval.

Use authenticated `GET /v1/posts/{id}/fic` with one of these queries. The route shares the ordinary
`post:read` action. Anonymous readers receive a concealed 404 before any Post lookup. An authorized
account receives a private, uncached response.

| Query | Maximum disclosure |
| --- | --- |
| `view=card` | Identity, kind, author, creation time, protected place, parent pointer and optional claimed point in the original |
| `view=details&revisionId=…` | Same identity and the author's wording, including any recommendation metadata, plus the later chapter number if present |
| `view=remark&revisionId=…` | Same identity and the separate chapter-specific message |

Each view uses the ordinary current Post check, a [point lookup](fic-post.sql) by route, thread, Post and
current revision, followed by the retained Post and protected Realm checks. At most six referenced
Subjects are checked together, covering one destination, one edition and four selected characters.
A shared external destination requires a [current author notice](fic-notice.ts) at publication and on
every disclosure. A changed edition, withheld reference, invalid notice, inaccessible Post or lost
group access cannot fall back to historical wording. A reply continues to name the original Post and
the revision it answered. The current version of that parent is a separate read.

The two spoiler choices belong to the reader. Agents should issue each reveal only after an explicit
choice for the selected revision. Progress never supplies authorization. Moderators also inspect
wording only with current access to the exact reported revision. Older evidence remains subject to
ordinary revision restrictions. See the [native regression scenario](../../test/content/fic-post-http.test.ts).
