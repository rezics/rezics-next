# Fence a source and erase an account

Use [source fences](erasure-fence.ts) for the exact external source tuple. For account deletion, follow
[Content’s participant](account-erasure.ts) from the first locator through the last delivery acknowledgement.

## Source fences

The mounted `GET /v1/sourceFences:check` first prepares `source_fence:read` on the sole Global Context, then
authorizes in an independent root snapshot before reading the exact tuple in its own partition snapshot. Each
root check obtains a native read time on a released connection, passes that same live time to Access preparation
and final evaluation, and releases it in `finally`. After tuple checkout is released, the route resolves the current
actor and repeats root preparation and authorization with a fresh native time. It keeps the original Pool and
deadline throughout. No Access preparation or time acquisition occurs under a root or tuple checkout.
Missing tuples produce `fenced: false` and `securityRevision: null` only after the native exact read succeeds;
dependency failures propagate without facts or a session header. Successful responses are private, no-store and
record the tuple and final root anchors in the ordinary session header. Commands recheck fences independently.
To diagnose a 503, correlate the problem code, request, operation and partition with the failed phase.
Check initial root preparation, the independent root snapshot, the exact tuple snapshot and final actor and
root authorization in order. The HTTP status alone cannot identify the failed phase.

The HTTP regression requires fresh final native time after tuple commit and checks that unavailable native time,
root and tuple reads return a correlated 503 without facts or session evidence, then allow a subsequent read.

`content.source_fences` retains one stable `(route, source, external_id, field_group)` tuple independently of
subject identity. `takedownSourceFence` authorizes platform governance at the command's authoritative time before
writing only the tuple's partition. The first takedown stores that command time in `taken_down_at` and a new
route-local UUID in `takedown_id`. Takedown never reverts; repeats increase `security_revision` and preserve both
original values. While a takedown remains active, the database guard rejects partial pairs and any change to its
provenance. A reset can end the period only while clearing both provenance fields; no command does this in this scope.
Importing from a taken-down source answers HTTP 409 `conflict` to a caller holding both `source_fence:read` on the
Global Context and the creation permission; permission denial comes first.

Every `com.rezics.content.source_fence.taken_down.v1` event reads the original pair back from the row as optional
`takenDownAt` and `takedownId`. The time uses the kernel's authoritative PostgreSQL timestamp text, preserving
database precision. Rows already taken down before these fields existed keep both null and their events omit both;
neither migration nor replay derives them from a revision or delivery time. Existing v1 events remain valid.

The internal `readFences` read returns that same optional pair as `takenDownAt` and `takedownId` in its existing
partition-local statement. Legacy takedowns, standing fences and missing tuples omit both fields.

`(takedownId, takenDownAt)` identifies one takedown period; repeats within the period keep the same pair. The first
scope has no fence restore, so a period never ends and its pair never changes. Fences hide imported data and keep
it, as [Deletion](../../../../docs/capabilities/accounts/deletion.md) requires. A future restore will end the period with its own event
carrying that period's `takedownId` and clear the current pair. A later takedown starts a new period with a fresh id
and time. Consumers key on `takedownId` and never assume one period per tuple.

## Account erasure

The content participant closes an account-local locator fence before its first page. Each effect that writes
`author_item`, `report_reporter`, `party_locator` or `account_upload` locks that fence in the same transaction. A
locator committed before closure is visible to later pages; an effect arriving after closure writes no locator,
records an Access late item, applies the same disposition and resolves the late item only after that disposition
commits. The participant processes at most 50 keys per page and never holds a connection across partitions.
The account partition admits one random job ID against the exact Access barrier. The workflow carries that
ID and a step number. [Native progress](account-erasure-status.sql) owns the cursor, phase and cumulative
evidence of data found. Indexed source reads recover missing projections only against the matching
tombstone and current partition coverage. [Poll recovery](reactions-contract.md#community-polls) can drain
ballots in the account partition while coverage elsewhere is incomplete. The initial inventory and
both terminal acknowledgements still require complete coverage. [Late recovery](account-erasure-late.ts) replays the recorded
locator and resolves it after the source disposition. A missing proof leaves the participant pending.
Hosted and discussion continuations retain only resource coordinates and bounded results in
`content.erasure_page_receipt`. Maintenance markers carry a random UUID.

Pending pages enqueue their existing successor with its delay in the governance queue. A retained moderation
statement schedules its purge the same way using the earliest remaining expiry. This releases the running
workflow's place while keeping the work durable. Repeated handoffs retain the first scheduled time for the
same workflow ID. Each purge checks the owner clock again before clearing statements.

For a bound author erasure, the [party check](account-erasure-operation.sql) and the operation guard both
require the exact native terminal status or the original [Work retention receipt](../work/docs/retention.md#author-erasure-before-deletion).
The receipt records only the terminal status, SDK restore domain, permanent closure UUID and closing time on
the original operation. Status retains the distinction between success, error, cancellation and exhausted
recovery. A terminal decision permits party minimization. It makes no claim about successful post removal.
The exact source relay can acknowledge that delivery again without enqueueing a retired ID. Public reads
still require current Access and the SDK result. This receipt cannot recover expired progress, output or errors.

An unbound operation or a missing execution without a receipt stays pending. The same applies to an unmatched
closure or restore domain. A previously lost outcome cannot be inferred from writer retirement alone.
The account participant still checks its committed erasure obligation and active owner partition on every pass.

The retention inventory follows.

| Store | Erasure disposition | Retained data and purpose | Trigger |
| --- | --- | --- | --- |
| `content.post` and `content.revision` | Erase every available post not both available and published; clear its title when it opens a thread. Erase every non-head revision body and search text for retained posts. | A published, available post retains its current revision and account tombstone ID. The irreversible `author_erased` flag bars restoration and new discussion links. | Authored-items page under the closed fence. |
| [`content.discussion_link`](discussion-links.md#permanent-erasure) | Retire both directions of every incident pair in Realm pages of at most 100 when the opening or author is permanently erased. | Retain manager decision history. Reversible hiding preserves the existing pair. | Authored items including late delivery, or Post purge. |
| `content.thread` | Clear the title and review-live state when its opening post is erased. | A thread whose opening post remains published and available is retained with that post. | Authored-items page under the closed fence. |
| `content.media` and stored objects | Erase personal uploads and delete each stored object before removing the locator. Clear uploader and reservation identity for erased and retained media. | Retain media of published or transferred posts, retained Knowledge publications, Realm and Zone claims and adopted Wiki images. | Uploads page; object deletion is the delivery proof. |
| Drive | [Dispose](files/erase.sql) owned projects and versions. Remove recipient offers, contribution and reviewer identities, change cursors and the account's policy overrides. | A completed transfer remains with the recipient. Pending transfers are closed and private objects must finish retirement. |
| Hosted music | [Delete one submission](music/erase.sql) and queue its chunks for deletion per step. Clear contributor, reviewer and principal links on other owners' music. | Another owner's reviewed outcome survives removal of a reviewer. | [Video phase](#video-phase) and [custody proof](video/erasure-proof.sql). |
| Hosted video submissions, releases and private masters | [Stop delivery, detach the uploader and erase draft data](video/erasure.ts). The job removes release, object and evidence pages and holds an account locator until it finishes. | A retired package ID and independently admitted cut may remain. Catalogue evidence, appearances and other owners' packages have their own lifecycles. | [Video phase](#video-phase), before upload delivery proof. |
| Video usage, contributor, reviewer and decision roles | Move physical cleanup to staging and remove the owner charge. Clear the contributor, current reviewer, private decision text and each matching actor or delegating principal on package and work records. | An unrelated owner's approval outcome survives. The most recent review revision determines whose delegated reason to remove. | Indexed owner and role pages, followed by [empty-store proof](video/erasure-proof.sql). |
| Authored fields | Detach the author. Clear the body and mark erased unless the anonymous reader is served the field. | Fields served to anonymous readers remain as public contributions. | Uploads page. |
| `content.report` | Clear reporter identity, evidence text and the rule reference. Keep the report and its decision. | No account attribution, evidence text or rule reference is retained. | Reporter-locator page. |
| `content.moderation_decision` | Clear the decider. Clear statements outside the exception window. | Statements of reasons from the previous 183 days remain for the affected person's complaint and are purged at each decision's expiry. | Moderation-locator page and expiry purge. |
| `content.account_erasure_statement` | Delete the expiry key after the statement purge. | Only the decision id, owner route and exact expiry are held to schedule that purge; the row is deleted at expiry. | Retained statement disposition, including late fenced effects. |
| `content.author_erasure_checkpoint` | Delete the continuation when installing a terminal receipt or removing either party, including after cancellation. | Up to 16 KiB of private progress per original operation until either transition. It supplies no terminal proof. | Operation update in the same transaction. |
| `content.operation` | Clear every party field naming the account after its workflow is terminal. | The bound identity and any terminal receipt survive without the erased party. | Party-locator page. |
| `content.reaction` and `content.reaction_liked_version` | Clear the actor slots and source version. Drain projected contributors and reactor rows and adjust counts by the actual removed contribution. A stale projection cannot restore a deleted actor. | No reaction or source version remains after terminal erasure. | Reactions page under the closed fence. |
| `content.benchmark_sponsor_call` and `content.benchmark_sponsor_day` | [Detach author, version and entry links, clear operator links and delete account days](benchmarks/sponsor-erase.sql) in pages of 16 or fewer. | Only unlinked operator usage, gateway correlation and settlement evidence survive for accounting. A late settlement cannot recreate a private day. | [Knowledge participant](knowledge-account-erasure.ts) and [final proof](account-erasure.ts). |
| Publisher Pages, articles and comments | [Drain the owner's Pages](pages/erase.ts) in dependency order. Remove comments and team grants. Library owns follows. Erase author and editor IDs and authored bylines on other Pages. | Team-owned work survives a contributor departure. Independently exported copies can remain outside REZICS. | [Knowledge participant](knowledge-account-erasure.ts), [history](../history/adapters/page-consumers.ts) and [closure](account-erasure-closure.sql). |
| `content.knowledge_table` | [Remove current tables](tables/erase.sql) in owner-key order, up to four 3 MiB snapshots per transaction. A legal hold keeps the participant pending. | Removes the name, records, properties, views and locators together. Separately downloaded files and device copies remain. | [Knowledge participant](knowledge-account-erasure.ts) and [owner-only receipts](knowledge-personal-history.ts). |
| `content.knowledge_memo`, `content.knowledge_memo_tag`, `content.knowledge_memo_revision` and `content.knowledge_memo_relation` | Drain revisions with their private text, digests, excerpts and Subject links. Remove references in both directions. Delete the head, folded text, pin and tags, including any active tag rows. | No publication, attribution or private skeleton survives. A hold keeps the participant pending. | [Memo purge](#memo-purge) in the terminal Knowledge participant. |
| `content.knowledge_memo_views` | [Delete the ordered set](memos/erase-views.sql) by owner and route, including a version left after the last removal. | No view name, criteria or set version remains in Content. | [Knowledge participant](knowledge-account-erasure.ts) and [final proof](account-erasure.ts). |

[Final proof](account-erasure-closure.sql) checks actual owner and role records, unfinished purges, storage,
late items and upload attribution. The participant waits for complete Content history coverage and
[video custody](video/erasure-proof.sql). It repeats these checks under the Access barrier for Delivery
and again for Content. A lost Delivery reply reuses the recorded outcome. Content commits the terminal
progress update with its acknowledgement. Delivery can report `none` only after an empty custody inventory.
Content can report `none` only if all native phases and the verified history also found no applicable data.
[Original report targets](reports-contract.md) and [other recipients' notice references](inbox-contract.md)
count as applicable even when only the account tombstone remains. The recipient's notice follows its
ordinary retention period. [Report staff cleanup](account-erasure-report-staff.ts) shares the 50-key budget
with reporter cleanup. Five account-leading index ranges identify assignments, resolvers, note authors,
assignees and invitees. Each contributes at most the remaining page budget before deduplication.
A matching role keeps the proof pending until the [native disposition](moderation-contract.md#report-assignments-priority-and-internal-notes)
commits. A delayed relay locks the recipient against account deletion before publishing a task.

Recent moderation statements move to `content.account_erasure_statement` expiry keys. The Content
acknowledgement records the statement exception with its complaint purpose and exact latest expiry.
The earliest expiry schedules the next removal, including for a late disposition.

### Knowledge phase

The Content participant advances `authored → manuscripts → knowledge → video → uploads`. Knowledge runs one account-home native
command per participant step, under the original committed Access erasure and the current phase, cursor and step.
Each call examines at most 100 candidate keys and has a 120-second command deadline. Its native hook commits eligible selected
publications as de-identified licensed contributions before removing private ancestry, working titles, unselected
revisions and account links. That disposition belongs to Knowledge; the participant does not duplicate it.
The same command marks `content_found` when the hook reports real data. The existing global progress CAS persists
the returned cursor and pending state. A pending page stays in Knowledge and schedules a delayed successor
against that progress row. Only a nonpending exhausted page
advances to video. The existing final proof and single Content acknowledgement follow all these phases.
Permanent permitted public contributions are not an expiring Access retention exception; the existing finite
moderation-statement exception and its expiry purge remain separate.

Resume only the current phase and cursor. A pending result cannot authorize a later phase or final acknowledgement.

### Video phase

[Drive](files/README.md) uses the current terminal step and placement witness. Drain one owned node or
one version at a time. Each step releases up to 64 links or chunks, or scrubs up to 64 role references.
Process children before their project. Rejected or cancelled transfers leave the sender's file in place.
Remove change records in pages of 128. The [final proof](video/erasure-proof.sql) checks the remaining
account references and pending provider deletes before completion.

The same phase drains [music](music/operations.md) owner IDs, one file and up to 171 chunks per
command. Each [music role scan](music/roles.sql) reads at most 12 keys per contributor, reviewer
or reviewer-principal index. [Clear only matching roles](music/scrub.sql) on the owning partition.

[Interactive Post disposal](interactive/objects/erasure.ts) checks the same current step before each
foreign write. It removes up to 48 decisions and one review at a time, then removes the author's
package once all reviews are gone. Erasure of a delegated author clears that principal's link and
retains the owner's submission. Reviewer erasure clears their identity and reasons while preserving
the decision. Delivery waits for every private source part, runnable object and unconfirmed write.
The [retirement worker](interactive/objects/worker.ts) retries deletions without a database checkout
during provider calls. Ordinary Trash and review holds keep the package available for restoration.

Use the [current account step](video/erasure-step.sql) under the closed fence. The worker retires up to four
packages on the uploader's partition. Marking a submission erased immediately stops delivery across all
its releases. The same transaction fences the previous job lease, clears private metadata and transfers
the owner link to the [purge job](video/erasure-wait.sql). This protects a retry that lost the response
before advancing participant progress. Before removing objects, the job separately [removes the package
directory and up to 64 releases](video/forget-releases.sql) on the work's partition.

The [role walk](video/erasure-roles.sql) first selects at most 12 keys per package contributor, reviewer, actor and
principal index. Once those ranges are empty, it selects up to 12 actor and 12 principal keys for work
decisions. Release the account connection before grouping the keys by destination partition. Each command
checks the same terminal step and current partition coverage, then locks its rows in ID order.

A later review can share a timestamp with an earlier one. The [current review seek](video/erasure-scrub.sql)
uses the revision to preserve the later reason. Erasing a delegated appeal clears its mirrored text
while the submission still records that the appeal was used. [Work decisions](video/erasure-scrub-work.sql)
use their own IDs, so the platform can remove the affected party and private details even for restrictions
without a hosted package. Other parties' identities and the effective publication or restriction survive.

Removal consumes each selected key, so a retry resumes at the first remaining key. With incomplete
partition coverage or a [cleanup job](video/worker.ts) still linked, the next step waits a minute.
Every page has one 120-second database deadline. [Video proof](video/erasure-proof.sql) checks the
account-leading indexes before advancing, before delivery acknowledgement and during final Content proof.
If coverage lapses at delivery, [retry the proof phase](../../test/content/account-erasure.test.ts).
The Delivery acknowledgement closes the video phase to further writes.
The [custody case](../../test/content/video-erasure.test.ts) crosses owner, package, work-decision and
storage pages and adds a delayed master chunk between sweeps.

### Memo purge

The [Trash window](../../../../docs/capabilities/accounts/deletion.md) controls self-service access.
Expiry and manual clearing remove the memo from owner reads and prevent restore. They never enqueue
a purge. The head, private revisions, references and attachments remain in custody.

At account termination the [Knowledge phase](knowledge-account-erasure.ts) uses the unheld owner index before
marking notebooks. It takes up to eight heads including active, recently trashed and partially purged memos.
Once this index is empty, any remaining head in the full owner index keeps the step pending until release.
The Content participant probes that full index again at final proof. Revisions and both endpoints of
each private reference have non-cascading foreign keys to their heads.

The participant [detaches the head](knowledge-memo-erasure.ts) and sets the purge marker before deleting children.
One page deletes up to eight revisions across the locked heads, at most 16 MiB of canonical bytes plus bounded
metadata. The database selects revision keys only. [Reference removal](knowledge-memo-purge-relations.sql)
spends the remaining row budget across the incoming and outgoing indexes. A pair between two selected
heads costs one deletion. A held endpoint keeps its own history when the other endpoint is purged.
[Parent deletion](knowledge-memo-purge-finish.sql) checks for remaining revisions and both directions in a later statement.
The next attempt seeks the remaining keys, so interruption after a full page or loss of the Work result cannot
reopen the memo. A new hold preserves the remaining rows without restarting the 30-day window.

The head retains up to 4 MiB of folded text and 12 display labels. Trash drops active tag keys immediately.
A detached head cannot satisfy a search, even during an interrupted drain. Deleting a head also deletes
any remaining tag rows through the foreign key on route and memo ID. The slot key bounds this to 12 rows
per head. A terminal page can therefore retire up to 32 MiB of folded text and 96 tag rows in addition to
the revision budget. The [account erasure case](../../test/content/account-erasure.test.ts) checks for
residual membership while a held sibling blocks completion.

Each user command [enrolls the owner](knowledge-personal-history.ts) for one receipt and one change event.
Receipts carry memo, revision and version IDs and a keyed request digest. The event subject is the memo ID
and its data is empty. Neither copy contains text, excerpts, tags, pin state, Subject links or peer IDs. No workflow consumes the result.
At the account barrier [History](../history/adapters/watch-consumers.ts) checks the exact owner association
before minimization. The outbox still requires effects settlement. Content completion cannot stand in for
the shared-history acknowledgement.

### Delivery

The `delivery` participant covers images, video, music and private object custody. Image responses use `private, no-cache`.
An erased image's `content.account_upload` locator remains until `purgeObject` returns, including for late
uploads. Each uploads page touches at most 50 locators. The native media lock serializes the retention
decision with claims, Wiki adoption and publication. A retained [shared image](media-contract.md#storage-attribution)
keeps its objects. The account loses its Wiki contribution credit even if adoption or upload delivery arrived
late. For an import, the locator repair effect resolves the uploader from the exact native media ID.

A publication can retain its text and live images after its author has moved another claimed
image to Trash. Terminal account disposal ends that image's recovery window before considering
publication retention. Its physical usage stays in staging until the purge succeeds.

Each erased image requires an idempotent prefix delete. A confirmed purge sets `storage_purged` in a
maintenance command. If collection already removed the native row, the provider must independently
confirm an empty prefix. Failed or unavailable evidence leaves the upload pending. Collection uses its
locked `collection_pending` flag to resume a lost reply and removes the binding with the native row.

Music removes its submission and queues all chunks in one transaction. Native save metadata
removal queues the same [provider cleanup](files/object-worker.ts). Each account-linked object
keeps the proof pending until removal succeeds, including a lost or interrupted upload. Protected music and video responses use `private, no-store`. Current authorization precedes every internal byte-cache
lookup. A nonempty package's purge job remains linked through writer expiry, the internal cache lifetime,
a second storage sweep and database cleanup. A worker failure leaves this proof pending. Delivery acknowledges
`none` only when the participant found no image locator, reserved video part, music submission or private object. Otherwise the
acknowledgement is `erased` after all proof paths complete. Copies already delivered to a device are
outside platform custody.
