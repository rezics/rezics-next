# Erase an account or remove a Realm

[Kernel Community](../README.md)

[Container removal](../container-lifecycle.ts) preserves bindings. [Account erasure](../account-erasure.ts) follows native locators and the account fence. See [ownership succession](ownership.md#ownership-succession) for a departing owner.

## Realm removal and binding fences

Realm removal requires current `moderation:takedown` and the direct native owner or moderator role. Restoration
requires `realm:restore` and the original remover's current role, the owner role above a moderator remover, or
current platform restoration authority. The platform branch requires that exact action and its independent
Global anchor. A Realm with no catalogue needs no editorial permission to restore. For a configured Realm,
restoration and `mayRestore` require the stored Context to be live and readable. The checks run before
Realm checkout and receipt replay. An unreadable choice blocks restoration without substituting Global.

`GET /v1/realms/{realmId}/lifecycle` returns the Realm identity, lifecycle state, revision, version, removal
provenance and current action advice. `POST` to its `/removal` accepts `{expectedVersion,reason}` and
`/restoration` accepts `{expectedVersion}`. Each transition checks `If-Match` and `Idempotency-Key`.
A removal reason has 1–1,024 characters. Each transition increments the decimal lifecycle version. The
30-day restoration interval includes its final instant. Current removed-realm metadata stays private and
a later restoration retains the stored classification, revision head and publication relationships.

The Realm binding port has the closed shape
`{schemaVersion:1,realmId,contextId,realmHead,realmVersion,subjectId,publicationId}`.
`readContainerBinding` returns null for a missing or removed Realm. An active Realm without a catalogue
returns a binding with null `contextId` and `publicationId`. For a configured Realm an optional Subject
selects the exact adopted publication head and yields a null ID when absent or withdrawn. Consumers
independently authorize Realm readership and any required current Context, retain the original witness,
and call `revalidateContainerBinding` immediately before disclosure. A remove-and-restore cycle invalidates
an in-flight observation even when the revision head is unchanged.

The same-home command reads and updates the exact Realm and consults at most two direct native roles. The
optional publication lookup uses its full key. Removal advances the publication authority fence and feeds the
account-party locator. Account erasure can clear remover and reason at that exact identity while preserving
the lifecycle tombstone.

## Account erasure

The account-partition `party_locator` projects ban, membership operation, admission, ownership claim,
Realm removal and curator verdict events. Each locator names the source's exact owner-partition key. The
source rows remain authoritative. Reverse indexes on membership, transition, operation, delegated human, ban,
publication, creation and revision roles allow a missed projection to be repaired on a verified placement.
Discovery and the final check each read at most 50 raw source keys. The final check holds the complete placement
witness, the closed account fence and the exact Access erasure record. Unknown or moved homes prevent completion. Each locator effect locks the account's `community.erasure_fence` row in the
same transaction as its locator write. A pre-close locator is visible to later pages; a post-close effect writes no
locator, records an Access late item, minimizes its source and resolves the late item after that source commit. The
community participant closes the fence before paging. Each locator effect adds one locked point read, or one insert
for an account's first locator; closing the fence is one statement. Erasure runs as the platform under the committed
community erasure obligation, without restoring an initiator or holding a connection or transaction across
partitions.

`eraseAccountCommunityRecordsPage` reads at most 50 locator keys and applies these dispositions:

- Delete bans against the erased account: its identity can never return or be reused. Access owns its denials.
- Set the actor of bans issued by the account to null, preserving the ban. Empty reasons immediately when the ban
  began at least 183 days before the account's erasure T. More recent reasons are the single retention exception:
  store `community.realm_ban`, field `reason`, purpose complaint handling under Regulation (EU) 2022/2065,
  Article 20, expiry each ban's start plus 183 days. `reasonsKeptUntil` reports the latest expiry on a page;
  the participant folds it across pages.
- Delete the exact [admission](admissions.md) and its optional message for an erased applicant or invitee.
  Superseded admission IDs cannot delete a replacement. Issuer attribution lives in the membership operation.
- For terminal membership workflows, null every operation field naming the account and erase client, scopes,
  requested-by and authentication/delegation details. Read the workflow's current DBOS status using its committed
  creation id (the dispatched operation identity for manager removal), and use `TERMINAL_WORKFLOW_STATUSES` from `work/retention.ts`. Known non-terminal workflows remain
  pending, with their operation and locator unchanged.
- A membership operation with no workflow history is pending until it is strictly older than the one-hour
  `MEMBERSHIP_OPERATION_ENQUEUE_GRACE_MS`. Evaluate this grace at each page's authoritative processing time,
  so a later page can finish pending work while the account's erasure T remains fixed.
- Set curator verdict actors to null, preserving their verdicts.

An invitation commits its membership operation at issue and enqueues only when the recipient accepts.
Erasure may minimize an idle invitation operation past the grace, making it unusable. Other creating
requests commit the membership operation and enqueue before answering. The request deadline is
`DEFAULT_REQUEST_DEADLINE_MS`, far below one hour. Workflow retention deletes only terminal
workflows, at least seven days after completion. A row without history past the grace therefore either finished
long ago or was never enqueued. A later enqueue can come from invitation acceptance, an idempotent retry
or a ban resuming removal with its durable key. `loadOperation` refuses operations whose account or actor fields
are null, so authorization fails closed before any reservation.

Handled locator rows are deleted except `ban_actor`, which leaves the pending index only after the owner
returns its actual retention deadline. This disposition survives a lost page reply.
`purgeAccountBanReasonsPage` seeks at most 50 `ban_actor` keys due at or before `asOf`, ordered by `due_at`.
It empties each reason at that ban's own expiry, leaves the ban in place, removes the locator and reports the
earliest remaining expiry as `nextDueAt`.

The native tombstone consumer verifies the original event, deleted identity, version and fence receipt.
It creates the account checkpoint and queues a random job ID in the same admission transaction. No account or
personal cursor enters the erasure workflow. Each maintenance event carries only an independent random marker.
The first page closes the locator fence and persists applicability before paging memberships, authored revisions,
community records and notices, then waits for Rating's own tombstone purge. Notice pages use `pending` to
request the next page, including the board and discussion stages for an empty inbox. A terminal Notice page
settles that cursor. The final membership page rechecks retained locators and source intents. A resolved
owner no longer holds the phase open. Record pages carry unresolved work through the end of a sweep.
The Rating producer can still be running on its own queue when the consumer reaches its first check.
On the first miss, Community stores `phase_pending` and a due time five seconds after the command's
authoritative time. The step cursor commits that same time. After a lost reply or restart,
the successor waits only for the remaining interval. Further misses and other unresolved phases
wait ten minutes. Advancing to proof clears the pending marker and cursor. Both the Rating step and
final proof read [native completion](../../rating/erasure-status-read.sql) again. Acknowledgement still
requires that evidence.
The governance queue holds the next page until
its delay expires and schedules each ban-reason purge at its own due time. The preceding page can finish
as soon as its successor is durable. Repeating the handoff uses the same workflow ID and keeps the first
scheduled time. The purge checks the owner clock again before touching retained data.
Before acknowledgement the participant probes the native role indexes, member and revision locators, party
locators, notices, delivery records, watches, mutes, discussion state and unresolved late items. It also reads
and revalidates both Community and Rating History coverage. The Access transaction rechecks those proofs and
the Rating terminal and commits the final cursor atomically. A lost reply resumes from this committed step.
For late delivery a source can already be minimized on retry. The event locator and committed terminal account
allow its original unresolved item to be closed after rereading that source. It allows only
`ban_actor` locators whose reason is covered by the one retention exception. An account with no native or shared copies
and no prior vote is acknowledged as `community: none`; otherwise it is `community: erased`. Replayed
tombstones resume the same opaque job-and-phase workflow IDs and the acknowledgement is idempotent. Late locator
effects after fence closure minimize their source and resolve their own late item; the consumer repeats its proof
until that work is visible as resolved.

The participant retains only ban reasons from the last 183 days, for complaints by the banned person. The single
exception is `community.realm_ban.reason`, with purpose “Ban reasons kept for complaints by the banned person,
open six months after each ban” and the latest retained ban's own expiry. Each ban reason is emptied at its own
183-day expiry; the ban row and Access denial remain. An acknowledgement records only this participant's outcome
and exception. It does not imply that the account-wide erasure is complete while other participants or the global
effects frontier remain pending.

Memberships are closed and erased. If the account acted for another member, the immutable proof guard must
consume the full original native receipt before detaching its principal and command key. The member, generation
and transaction remain verifiable. A missing or conflicting original cannot produce this state.
Realm creator and revision author links become null under the deletion guard. Only the active, listed, public
head retains its published text. Private heads keep a neutral required title. Archives lose their title, summary
and public description. This implements item 5 of `docs/capabilities/accounts/deletion.md`. Bans against the account are deleted. The account is removed from bans it issued,
membership operations and curator verdicts. The recent ban reason above is the only Community retention exception.

### Community account-erasure phases and cost

| Phase                             | Touches and bound                                                                                                                                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fence close                       | One account-row insertion if absent, a fresh locked read and a fence update. Native discovery selects up to 50 role keys.                                                                           |
| Memberships                       | Up to 50 account grant intervals and one lookahead per discovery page, 50 idempotent locator inserts, then 50 Realm locators per page. Each owner uses a bounded Access selection segment and at most 50 intervals, 50 proofs and 50 terminal keys. One progress key per page.                     |
| Archived revisions                | At most 50 account-partition revision locator keys per page, owner-partition archive clears, and one account-partition locator cleanup and progress update. Total work is linear in the account's archived revisions.                     |
| Community records                 | At most 50 account-partition party locator keys per page and one source point update or delete per key; membership operations add one operation-key read and one DBOS status read. Growth stays independent of unrelated Realms' records. |
| Notices                           | The notice producer's bounded inbox page plus one account-partition progress-row read and update. Total work is linear in this account's notices and seen state.                                                                          |
| Rating wait                       | The rating completion read uses constant indexed probes; no rating rows are copied or purged by Community.                                                                                                                                |
| Locator proof and acknowledgement | Constant locator existence probes, one account-partition progress update and one Access acknowledgement command.                                                                                                                          |
| Ban-reason expiry                 | At most 50 due `ban_actor` locator keys per page, one owner-partition reason clear per key, then locator removal and one earliest-expiry indexed seek. Total work is linear in this account's retained reasons.                           |

Each workflow step commits one bounded command per partition and releases its connection before crossing partitions or
waiting. Progress is keyed by the account in its home partition. Total work is linear in that account's own
community, rating and notice data; no step scans unrelated Realms or account histories.
