# Interactive Posts

An invited author can publish one offline site and one written Post as a pair. The
[discussion](../../../../../docs/products/community/posts.md#read-or-publish-an-interactive-post)
owns the reader's permalink, title, visibility, replies, quotations, licence and moderation.
The author must supply the original text independently of the site. It must contain a visible
letter or number outside spoilers. The [Post command](../commands.ts) normalizes it once per
revision and derives ordinary spoiler-free search text. [Discussion search](../selection-search.ts)
builds excerpts from the readable runs. Code, asset names, markup and review notes contribute no
terms. Reindexing requires no object reads. Public Discovery excludes pilot discussions.

## Audience

The [direct Global grants](../../access/gates/README.md#interactive-posts) start closed. They add a
ceiling to ordinary permissions. Opening a pilot discussion sets a permanent Thread attribute.
Every reply, including a plain reply, stays in that audience. Removing the presentation or making
the Realm public preserves the ceiling. [Native disclosure](../revisions-contract.md) controls lists,
direct reads, private history, images, notifications and reuse. A public discussion cannot accept
a pilot attachment. Choose an original Global or Realm discussion. Questions, polls, reviews, fic,
publication on behalf of another account and imported contributions are ineligible.

Reading, running, authoring and review are independent assignments. A read grant is a prerequisite
for every branch. Running any preview also requires execution. An author still needs the destination's
ordinary creation or revision permission. The current reviewer needs moderation authority over the
publication place and must be independent of the author and represented principal. A reviewer sees
the opening place but never the author's idempotency key.

## Make and publish a pair

Use [the CLI example](../../../../../examples/interactive-posts/README.md) or the
[typed client](../../../../../packages/client/src/interactive-post.ts). The
[wire contract](../../../../../packages/operations/src/interactive-post.ts) defines the closed shapes.
The following POST operations live under `/v1/interactive-posts/`. The Website proxy uses
`/media/interactive/` with the current session and CSRF proof. Give each mutation its own
quoted `Idempotency-Key` and retain it through retries. A command receipt stores only the routed ID.
Mutation responses re-read current, authorized state, so a replay can show later progress.

| Operation | Decision and recovery |
| --- | --- |
| `begin` | Reserve an opening by place and its future publication key, a reply by Thread and optional parent, or an edit by exact Post and observed head. The opening key determines the Thread route. |
| `append`, `status`, `uploads`, `seal`, `cancel` | [Resume the immutable upload](objects/README.md). Inspect the first missing part after a lost response. A held or claimed version cannot be cancelled. |
| `submit` | Hold a sealed version and snapshot the effective title, normalized document, licence, subject links, attachments, cover and exact target. Only one review can be pending or approved per package. Up to sixteen attempts can precede a claim. |
| `list`, `inspect` | Choose author or reviewer. A queue page examines 16 raw keys plus a continuation key. Follow `next` even on empty pages. Cursors bind identity, scopes, role, state and partition coverage. Only an inspection reads the full candidate body. |
| `source`, `cover` | Verify private ZIP parts against the recorded digest. The Website delivers the current submission's WebP derivative on explicit reviewer request. The alternative text comes from a visible attached image. |
| `decide`, `withdraw` | Compare the displayed version. Record a reason with each review decision. Rejection or withdrawal releases an unclaimed version for 24 hours. A conflicting version requires another inspection. |
| `admission` | Resolve one private preview or the approved current reader revision. Only the site transport consumes the descriptor. No object key is returned in a Post, list, inspection or launch reply. |

The existing create, reply and revision endpoints accept an optional
`presentation: {kind: "web", version: 1, packageVersionId, approvalId?, coverImageId?}`.
A private draft claims the sealed package without approval. Review a saved draft by submitting an
edit against its saved head. On publication [the claim](publication.ts) compares the effective
pair against [the approved snapshot](publish.sql). It claims the package and consumes the decision
in the same transaction as the Post, search text, media claim, receipt and outbox. A failed transaction
leaves the approval available. R2 operations never hold that transaction open.

An editor observing a presentation supplies `If-Match` and explicitly keeps the ID, replaces it or
sends `presentation: null` to detach. An omitted choice conflicts. A package can be reused on its
own Post only. Every new interactive revision needs its own approval, even a text correction or
a return to an earlier pair. Only the current head can run for a reader.

## Decisions and delivery

A pending submission can be approved, rejected or withdrawn. The author can also withdraw an approval
before publication. Publication fixes the Post and revision IDs. Suspension on a published submission
blocks new launches and claims of that package, including a different revision sharing the version.
Restore each affected suspension explicitly. The written Post follows ordinary moderation and Trash
independently. Account erasure and release of unclaimed storage use [bounded disposal](objects/README.md#capacity-and-disposal).

The [Website](../../../../../apps/web/interactive-renderer/README.md) exchanges an authorized intent
for a one-use, 30-second ticket. A form submits it to the isolated renderer. Redemption consumes the
ticket before checking the originating session, current Kernel authority and the pinned output digest.
The [reader check](reads.ts) retains ordinary Post disclosure through a final [exact head and approval
lookup](playback.sql). The host delivers at most one verified runnable object. A normal reader page
downloads zero runnable bytes. Restarting needs a new ticket.

Removing the renderer origin disables new launches. A sandbox restricts scripts, storage, navigation
and subresources. It cannot recall bytes already delivered, guarantee a CPU or memory limit, prove
author code harmless or prevent all child self-navigation. Keep the human review, invitation boundary
and host-owned exit controls. Review the [package format](../../../../../packages/interactive-web/README.md)
and the response policy together before introducing another executable format.

## Acceptance

- [Publish and recover](../../../test/content/interactive-posts.test.ts) with independent accounts.
  Change only text, replace only code, retry a lost response and reject stale approvals. Find a
  Chinese phrase beyond the first result window. An identifier found only in JS must be absent.
- [Change the Realm audience](../../../test/content/thread-reading-page-native.test.ts) and revoke
  reading between selection and disclosure. Check text-only replies, retained references and notices.
- [Interrupt storage](../../../test/content/interactive-objects.test.ts) and recover from an unknown
  write or deletion. Keep claimed drafts intact. [Recover the SDK upload](../../../../../packages/client/tests/interactive-post.test.ts).
- [Exercise the transport](../../../../../apps/web/tests/interactive-transport.test.ts) across reuse,
  session loss and revocation. Follow the [player](../../../../../apps/web/src/threads/reading.md)
  on a narrow screen, stop it and return to the same text. Hosted release qualification additionally
  needs the configured domains, production policy and private bucket.
