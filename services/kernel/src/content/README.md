# Content

Content owns publication policies, threads, Posts, revisions, documents, media, moderation records
and in-app delivery. Each thread belongs to Global or one Realm. The
[opening command](commands.ts) resolves its internal Board from the
[place and purpose](read-publication-policy.sql). A reference in a reply stays with that Post.

For a forum change, compare [Realm classification](../../../../docs/capabilities/community/realm-classification.md)
with the [thread acceptance cases](../../../../docs/areas/content.capabilities.md#threads-and-boards).
Follow the [request and worker bindings](composition-contract.md) across HTTP, reads and commands.
For [author erasure](../../../../docs/development/performance/launch-costs.md#an-author-removes-their-own-posts),
grow the history of a single post as well as the number of posts.

## Trace a missing or stale item

1. Identify the original target, current container, actor and operation. Indexes and projections select
   candidates. [Access](../access/README.md) evaluates permission on the current resource.
2. Inspect the source at selection and again after enrichment. A changed parent, opening Post, Board, Realm,
   Subject or viewer can invalidate the result. Check the operation's rule for concealment, omission or retry.
3. For a short or empty page, trace the last examined candidate. Preserve a supplied continuation
   even when all candidates were withheld. Check [directory progress](realm-discussions-contract.md#cost-for-linked-discussion-subjects)
   before inferring completeness. Never refill by scanning unseen history.
4. For a write, trace the native command and receipt before checking projection, notification or cleanup.
   Replay the original key after an uncertain response. Recheck authority before returning private data.

## Publish and read

| Journey | Owner contracts |
| --- | --- |
| Manage a publisher Page and run a blog | [Team and settings](pages/README.md), [articles](pages/publication/README.md), [comments and following](pages/social/README.md) |
| Publish a thread or list it by Subject in one place | [Publication](discussions-contract.md#subject-publication-by-place), [Subject threads](discussions-contract.md#subject-threads) |
| Find a discussion across places or by linked Subject in a Realm | [Subject community feed](discussions-contract.md#subject-community-feed), [linked Subjects](realm-discussions-contract.md#linked-discussion-subjects), [opening index and recovery](realm-subject-index.md) |
| List one place's threads, inspect a pin or lock replies | [Publication policy and ordering](boards-contract.md), [slow mode](slow-mode-contract.md) |
| Mark a duplicate or connect related reports | [Discussion links and independent triage](discussion-links.md) |
| Save a draft, read a thread or return to a reply | [Drafts](drafts-contract.md), [thread pages and locations](thread-reading-contract.md), [watches and positions](watches-contract.md) |
| Select, review, publish and run an interactive Post | [Pilot contract and acceptance](interactive/README.md) |
| Ask for or recommend a fic in a protected Realm | [Fic Post revisions and disclosure](fic-post.md) |
| Open a contribution, translation or earlier revision | [Author pages](authors-contract.md), [Post history, disclosure and deletion](revisions-contract.md) |
| Review a work, cite a score or accept an answer | [Reviews and questions](reviews-contract.md), [Search coverage and repair](review-discovery-contract.md) |
| Vote, Like a Subject or answer a poll | [Reaction slots and projections](reactions-contract.md) |
| Follow activity in Home or a Subject feed | [Feed selection and delivery](feed-delivery.md), [current context and repair](feed-reading-contract.md) |
| Publish a Book or sell a fixed edition | [Book publication](books-contract.md), [manuscripts](manuscript.md), [hosted chapters](hosted-chapters.md) |
| Preview, copy or restore a notebook document | [Knowledge publication and recovery](knowledge-contract.md) |
| Upload a file or attach an image | [Claims, covers and avatars](media-contract.md), [Realm presentation](realm-contract.md) |
| Manage private files, storage limits, projects, releases or transfers | [Files and ownership](files/README.md) |
| Upload, review, publish or play open music | [Hosted music](music/operations.md) |
| Play a cited cut, submit a video or change its release | [Video operations and recovery](video/operations.md) |

## Compare benchmark results

A contributor can submit a [benchmark report](../../../../docs/capabilities/benchmarks.md#reports) without a task or
provider. [Intake](benchmark-reports/ingestion.ts) validates the evidence. The report
[commands](benchmark-reports/commands.ts) and [queries](benchmark-reports/reads.ts) use independent
storage. [Disclosure](benchmark-reports/disclosure.ts) decides which results a reader can compare.

[Routes](benchmarks/routes.ts) dispatch both report and task operations. They share
[authorization](benchmark-shared/change.ts), [Subject checks](benchmark-shared/disclosure.ts) and
[continuation](benchmark-shared/cursor.ts). Only task execution needs the [worker](benchmarks/worker.ts).
[Sponsored execution](../../docs/benchmark-providers.md#account-for-a-call) records the target and
each opponent or judge independently. [Private usage and recovery](benchmarks/usage-routes.ts) remain
available after execution is disabled.

## Resolve reports and deliver notices

A reporter can [submit, withdraw and revisit a report](reports-contract.md).
Staff use a [current moderation queue](moderation-contract.md) and [decision history and appeals](decisions-contract.md).
Keep the submitted evidence, reported revision and current readable target distinct.
[Automated moderation](moderation-automation.md) and [publication frequency](publication-frequency.md)
have their own admission rules.

[Notification delivery](notifications-contract.md) chooses recipients and checks optional sends at commit.
The [Inbox](inbox-contract.md) checks what remains visible, computes unread state and acknowledges one
notice or a range. A send and a current read can legitimately produce different results.

## Bound work and remove data

[Memo purge](erasure-contract.md#memo-purge) runs only during account erasure, eight revisions per
transaction. Owners can restore memos in Trash for 30 days unless they clear them earlier. Both
cleared and expired memos stay in custody with their revisions.

Use the [cost table](cost-contract.md#cost) to find the operation, its bound and the cited growth case.
The journey contracts above own nested reader, runner and byte limits. Follow
[source fences and account erasure](erasure-contract.md) for takedown, participant progress and media
delivery. [Platform deletion](../../../../docs/capabilities/accounts/deletion.md) defines completion across owners.
