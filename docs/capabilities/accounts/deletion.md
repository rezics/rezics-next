# Deletion

## Personal Trash and platform retention

Use the same policy for ordinary accounts, authors, delegated clients and automated work. A person can
withdraw an eligible contribution, preview it privately, restore it or give up self-service recovery.
An author credit or initial edit confers no ownership of the communal Subject. Shared history has its
own disclosure rules. Removing a follow, declining an invitation or unmounting someone else's work
changes a relationship. The referenced work stays with its owner.

| Action | What the account can do | Storage and exposure |
| --- | --- | --- |
| Withdraw owned material | Review in Settings → Account → Trash for 30 days, restore or clear | Suppress ordinary reads immediately. Keep the source identity, versions, attachments and edges. |
| Clear one or more items, empty Trash, or reach the deadline | No read, download, list entry or restoration through any personal route | Retain the withdrawn source under platform custody. There is no automatic disposal date. |
| Authorized staff return an item on request | Preview and decide again for 30 days | Rotate the ticket and keep the source withdrawn. Record actor, target, time and reason. |
| Owner confirms restoration | Resume access under today's grants, audience, quota and publication rules | Restore the same item or report a conflict. Keep moderation decisions and newer replacements intact. |

[Trash routes](../../../services/kernel/src/composition/trash.ts) list 20 references per page.
[Source commands](../../../services/kernel/src/command/trash.ts) register a new deletion identity in the
same transaction as withdrawal. The first recovery deadline is exactly 720 hours from server command time.
A repeated delete preserves that identity and deadline. Self-service requires an uncleared current ticket
and a time **strictly before** the current deadline. Expiry is a read and write rule that works with all
workers stopped. The only data consumed by a successful restore in the shared table is the reference.
Keep reply receipts and events free of original bodies.

The account subject must match for self-service. Enforce product gates and native resource checks at
the source. Use the exact episode on restore and lock the ticket for clear or return. Cursor scope binds
the current viewer, account, authentication epoch and stage. The upper bound on entry order excludes
new withdrawals and returned items from a multi-page empty operation. Process one ticket at a time,
report partial progress and refresh after an uncertain result. A subsequent deletion receives a new ticket.
A staff member needs `trash:recover` on Global and a reason to return an individual item. The retained
directory exposes references and dates. This action grants no right to open originals.

## Coverage and exclusions

Use the owning recovery command for each kind. Preserve the original payload in that store and register
only a reference in the shared index.

| Area | What a withdrawal protects |
| --- | --- |
| [Discussion and publishing](../../../services/kernel/src/content/revisions-contract.md#deletion) | Posts, comments, reviews, author batches, eligible manuscripts and uploads. [Personal discussion items](../../../services/kernel/src/content/watches-contract.md#remove-or-restore-a-personal-discussion-item) include saved views, lists, favorites, reading positions and unread markers. |
| [Catalogue](../../../services/kernel/src/semantic/deletion-contract.md) and [Zones](../zones/lifecycle.md) | Individual contributions, eligible community Contexts and owned Zones. Collective catalogue identities remain outside personal Trash. |
| [Library](../../../services/kernel/src/library/deletion.md) and [imports](../../../services/kernel/src/library/archive-trash.ts) | Entries, copies, labels, collections and members, workspace resources, reading activity, imported evidence and review results. Restoring an upload never replays its import. |
| [Other publications and private work](../../../services/kernel/src/content/other-trash.ts) | Music, video, benchmark submissions, saved conversations, notes, documents and tables. |
| [Drive](../../../services/kernel/src/content/files/trash.ts) and [private files](../../../services/kernel/src/private-files/trash.ts) | Files, folders, versions and registered private snapshots. Keep withdrawn data outside object garbage collection. |
| [App data](../../../services/kernel/src/application-data/trash.ts), [Footprint](../../../services/kernel/src/footprint/trash.ts) and [requests](../../../services/kernel/src/openings/trash.ts) | Synced records and namespaces, game saves, activity and standing requests. Keep app and device permissions intact. |

Drive releases active file and byte quota on withdrawal and checks capacity again on restore.
Private snapshots keep their slot and bytes reserved. Clearing Trash has no additional quota effect.

The recovery unit is a saved resource. Editing a field, changing a vote or leaving a group does not
withdraw the whole resource. Caches, derived indexes, unused authentication challenges, unfinished
transfer buffers with no saved source and unsaved local drafts have separate lifetimes. A cleanup
command must prove that distinction at the point of deletion. Preserve the source and all required
dependencies even if an old task is retried. Keep the separate account-erasure barriers below.

## Independent visibility and evidence

- Preserve comment IDs, parent links, order, reply pages and existing deep links. Render a stable author
  removal label. Neither expiry nor clear alters the tree or reveals recovery status to readers.
- Keep editorial history and Wiki correction, merge, attribution and rollback rules separate. Withdrawing
  an available contribution does not withdraw the Subject, other authors' edits or accepted decisions.
- Apply the narrowest copyright or moderation restriction to any lifecycle state. Retain evidence for
  review and appeal. Lifting a restriction changes only that decision. Restoration leaves all active
  restrictions in force. Check the current source before previews, search hydration, private downloads,
  shares and exports. A report reviewer needs case access and `moderation:inspect_restricted` to inspect
  the reported original. Audit the inspection and keep original text out of receipts and events.
- A hold protects the covered source and leaves self-service deadlines unchanged. A terminal account
  fence, explicit privacy procedure or verified legal order uses its own authority and evidence.
  A Trash ticket, timer, retry or pending background cleanup grants none of those powers.

## Private memos

A memo and all its revisions leave ordinary reads together. The owner can restore the same private
head in Trash. Clearing and expiry keep the head, excerpt, revision history and Subject links under
platform custody. Account erasure covers both active and retained private material.

## Venue withdrawal and content deletion

Removing a [Realm, Page or Zone](../../products/model.md#spaces) withholds reads that depend on that product. Withdrawing a Realm publication
or unmounting a Zone source also closes the affected scoped read. Each remaining route requires its own current
authority. Erasure of the referenced content requires a separate authorized command through its owning module.
[Container removal and binding fences](../../../services/kernel/src/community/docs/erasure.md#realm-removal-and-binding-fences) ·
[Content identity, publication and routed presentation](../../architecture/scale.md#content-identity-publication-and-routed-presentation)

## Withdraw your own posts from a thread

The author's batch operation moves eligible posts in one thread to Trash in bounded steps.
Recheck each post and stop on revocation. Progress exposes processed posts, moved posts and steps.
Keep the thread, other participants, reply ordering and revision bodies. A retry cannot move a post twice.
See [Content deletion](../../../services/kernel/src/content/revisions-contract.md#deletion).

## Account erasure

The account settings flow requests approval with `POST /account-operations/approve` and submits that
approval to `POST /account-operations/execute` with the same operation key. Keep the irreversible action
separate from ordinary record deletion. The interactive request establishes the terminal barrier. Bounded
workers handle physical cleanup and retention expiry outside the request. A successful confirmation
does not certify that all copies have been erased.

The managed `GET /v1/accounts/:accountId/erasureStatus` read requires `account:read_erasure` and the
`account_erasure` gate. Responses are private and must not be cached. A stalled participant remains
pending until the workflow has the evidence described below. The status read grants no purge authority.

1. **Confirmation and T.** Account erasure is final at confirmation, with fresh authentication and the typed
   confirmation. Native execute confirmation is the account's current handle, compared after NFC and case-folding;
   Auth-page localized phrases stay a client-only gate and are not the execute field. Handleless accounts skip the
   typed execute field. The deletion-page review carries that current handle so the page can send it. A 503
   unavailable execute retries once while current; malformed output, timeout and proven refusal (including 403
   platform_closed not_applied) do not. That instant, T, is both a read and write fence: private and unlisted reads, exports, counts, media
   and producers reject the owner immediately. Every worker checks the fence before any effect. Authentication
   denial alone is not enough for public or unlisted routes. Imports and late webhooks can never recreate the
   account's data or benefits. The 30-day restore window applies to records deleted one by one; it never postpones
   account erasure. There is no account restore, and an account id is never reused.
2. **One terminal workflow.** Each account has one terminal erasure workflow, identified by the account and its
   barrier. Accounts owns the request and the overall outcome. The participant list is fixed and versioned: Access,
   Auth, Library, financial commerce, content and media, community, ratings and notices, semantic and Zones, search,
   imports, shared history (receipts, outbox events, editorial provenance, durable work), and delivery custody (media
   storage and caches). Each participant acknowledges that its cleanup actually happened or attests that no data of
   the account applies. Dispatching work or accepting an obligation is not completion; only minimized or erased
   payload is. Completion also waits for every open late item to be resolved and for the effects frontier: all
   envelopes committed before T must be delivered and their registered locator effect workflows must succeed
   or receive an explicit platform resolution.
   A minimal completion record lives in PostgreSQL outside DBOS history, so deleting workflow history
   cannot lose an unfinished obligation or let an old event reopen activity.
3. **Every role.** Cleanup follows every role the account held: author, editor, uploader, reporter, buyer, seller,
   delegate, operator, member and acting human. It is not limited to rows keyed by the account id.
4. **Shared copies.** Copies in shared stores are found through exact locators that the producing owner records
   atomically with the copy, or for a copy in another partition, by an effect behind the participant’s fence. The
   participant closes that fence before paging; an effect finding it closed records a late erasure item and handles
   the copy itself, resolving the item only after minimization or purge commits. Locators include receipt, outbox
   event, provenance transaction, durable work id, Auth record key, media
   object key, search document or import record. The store's owner minimizes them through a registered minimizer for
   that artifact type. There is no account-wide JSON scan, search for a person's name or central ownership graph.
   Every producer of personal data uses an indexed native ownership relation or records the exact locator. A new
   personal field or store needs its erasure disposition before release.
5. **Retention.** Private, unlisted and already deleted material is erased, including archived versions. Eligible
   public contributions keep only the published contribution with de-identified attribution (`Deleted account` or
   `Deleted organization`) and no author/account link. Only the authoritative deleted identity permits that label;
   missing, pending or unavailable identity remains unavailable, as defined by [public identity](identity.md#public-identity).
   Retained Collection presentation drops the curator id only after that authoritative deletion attribution is
   resolved, so a missing identity cannot become a deletion label. A dynamic Collection keeps its last completely
   published generation, never a pending one or a fresh evaluation.
   Published reading logs are erased. Financial records keep only the legally required subset, restricted and with
   an expiry. That subset is defined by the payment and tax retention schedule: jurisdiction, record categories,
   fields, purpose and expiry. The schedule remains an open external condition. Until Commerce delivers physical
   expiry purge, the terminal fixture inspects native restricted order rows and does not invent an empty readback
   while those rows remain. Anything an owner keeps beyond these categories, including
   moderation evidence (reports, decisions, bans), is a retention exception under item 7: the store, fields, purpose
   and expiry must be stated in that owner's retention inventory and purged at expiry; without one it is erased,
   including the reporter of a report, which is private material.
6. **Bounded steps.** Every phase pages with keyset seeks over a small fixed number of raw keys and explicit byte
   limits, children before parents, releasing the connection before entering another partition. Total work grows
   with the account's own records; no step grows with unrelated data. Cleanup runs under narrow platform authority
   bound to the committed erasure obligation; it never restores the deleted initiator.
7. **Completion.** The outcome distinguishes active cleanup complete, retention exceptions outstanding (each named
   by fields, purpose and expiry), and backup expiry outstanding. Unknown custody, a failed participant or an
   unresolved external write keeps it incomplete. Completion is checked by indexed existence probes, never by full
   counts. Registered locator effects have a permanent, input-free open-work row committed by the relay before
   enqueueing. Only success under that workflow id or an explicit platform resolution naming the row clears it.
   ERROR, cancellation, exhausted recovery and deletion of DBOS history leave it open. A fork never clears the
   original row. An open row whose database `opened_at` is at or before the erasure's `workflow_until` holds it,
   regardless of account. The relay commits rows before advancing the checkpoint; `workflow_until` is recorded after
   that frontier passes. Rows opened later do not hold the erasure. Done and resolved rows remain.
8. **First scope.** A coordinator plus each owner's cleanup uses the existing PostgreSQL, DBOS, OpenSearch and R2
   APIs. [Selected personal exports](../../../apps/web/src/settings/data-access.md#download-my-data) require a live account.
   Account restore, a legal-hold engine, a separate deletion service and per-account
   encryption are not built.

Each owner documents its recovery checks, storage custody and separate terminal erasure bounds.

### Realm membership at deletion entry

Realm membership is not an organization ownership or operator responsibility. Access's
[Realm transition coordination contract](../../../services/kernel/src/access/memberships-contract.md#realm-transition-coordination-and-deletion-entry)
requires an exact committed-publication or cancellation proof to close each transient hold, retaining the inverse
until authoritative leave or post-erasure cleanup. An in-flight or uncertain transition still prevents tombstone
before T, the erasure obligation and its event. The default native membership workflow now closes only its exact
committed transition, so a current member can reach genuine Auth approval, tombstone, obligation and event while
inverse and membership remain for real cleanup. Old stable holds require the stopped-old-writer barrier and bounded
resumable reconciliation described by Access; absence or uncertainty never clears them. Genuine participant cleanup,
shared history and physical custody must still complete before final acknowledgement. The new immutable transition,
source-proof and reconciliation records also remain physical retention obligations; this entry slice produces no
participant acknowledgement.

### Shared-history participant

Accounts owns the minimizers, durable locators/fences and financial-retention policy of the `shared-history` participant for `command-receipt/v1`, `outbox-event/v1` and `durable-work/v1`.
Kernel retains command/storage/request machinery and History/Work execution. Every producer declares typed account references for all copied roles and records exact locators in the artifact's
physical partition in the transaction that creates the copy. This includes foreign-partition copies; there is no
cross-partition write on the command path. The committed `access.erasure` obligation seals participant discovery.
Discovery visits all 4,096 partitions, one partition per step, and seeks only the deleted account's locator prefix.
This fixed discovery budget is paid during erasure. Receipt and event minimizers retain only their required skeletons;
durable work is removed through supported DBOS cancellation and deletion after native obligations are settled or
transferred. The participant acknowledges `erased` if any artifact was ever applied, and acknowledges `none` only
after sealed complete coverage proves that no artifact applied. An empty current prefix cannot certify a former
producer. Require its enrolled historical boundary and the disposition of each actual copy before launch.
The default thirty-day workflow-history sweep cannot establish erasure.

The default native worker now advances sealed local pages and exact receipt/outbox/SDK minimizers, recording
immutable per-artifact receiving proofs. Missing consumers do not stop independent artifacts from being minimized.
[Library bulk targets](../../../services/kernel/src/history/docs/family-coverage.md#library-bulk-targets)
commit same-route evidence with the native mutation. Remote targets require exact source acknowledgement
or terminal closure under the initiating account's committed erasure barrier. When acknowledged results expire,
Library retains only the source route, destination transaction and evidence digest for that proof.
Applied retries remain applied with their result erased.

Library owns the kind 4000 declaration and copied account roles. Hold the initiating account's erasure gate in
each remote target transaction. Accounts owns exact outcome disposition and source manifest cleanup.
The [terminal check](../../../services/kernel/src/access/erasure-history.ts) locks the routing generation,
account fence, installed source definitions, completed family proofs and the local Auth closure at the original
barrier. A routing change requires fresh verification. See [coverage](../../../services/kernel/src/access/history-contract.md#preference-history-coverage).

Platform verifies the Access producers it hosts. A foreign or unknown transferred producer blocks local
certification. Main and a combined installation require all nine families. With Main enrolled, both databases
must close shared history independently. Platform combines these proofs with the other eight Main outcomes
and its own Access and Auth outcomes. An unopened product alone cannot supply a version 1 participant's
`none` result. The managed status still reports missing evidence as pending.

A saved ordinary deletion locator cannot authorize record, grant, outbox or receipt destruction.
[Zone cleanup](../zones/lifecycle.md) requires independent platform or terminal authority. Current
holds, protected payload checks and the native writer apply to each authorized page.

### Access and Auth participants

[Access](../../../services/kernel/src/access/erasure-native.ts) verifies its native residue phases before the
participant acknowledgement. [Auth](../../../services/auth/src/erasure-acknowledgement.ts) records the receiving
control revision only after the matching acknowledgement commits. Lost replies retry the original outcome.
The receiver rechecks the current closure and exact native publication under the acknowledgement transaction.
Enqueueing, credential expiry, a declared cascade and a successful first page never prove erasure.

Access acknowledges `erased`: every terminal account has its own lifecycle row. Auth acknowledges `none` only if
its persisted initial inventory found no applicable record in any role, including client ownership, operator and
acting-human evidence, and shared-copy obligations. A missing native user alone never proves `none`. Persist
whether anything applied before deletion, outside workflow history, so retry cannot change `erased` to `none`.

No Access or Auth audit or security payload has a retention exception. Erase it unless an adopted inventory names
its fields, purpose and expiry. Encrypted credential stages, hashes, keys, denial reasons and review evidence are
personal payloads too. Only these minimal tombstone, completion and impersonation-prevention skeletons remain:

- Terminal account identity: `id`, `state: deleted`, `kind`; internally, its route, authentication epoch floor,
  fenced flag and current fence receipt/transaction identifiers needed to refuse renewed authority. Historical
  handles, operators, reservations, verification pointers and public timestamps are excluded.
- Permanent erasure obligation: `route`, `account_id`, `version`, `at` (T), `completed_at`. Its acknowledgement keeps
  `route`, `account_id`, `participant`, `outcome`, with empty `retained` and `resolutions` for Access and Auth.
- Native completion/replay refusal: obligation/barrier key, immutable initial applicability/outcome, phase/coverage
  version and terminal/done marker. Temporary progress holds only store/role, partition and independent raw-key
  boundary; it carries no historical business payload. A still-needed fence witness keeps only the current epoch
  and receipt identity until its consumer finishes.
- Retired handle allocation: route, normalized handle and permanent retired state. There is no owner, forwarding,
  reservation, hold, expected prior handle or operation/transaction provenance. The allocation represents itself;
  another real account must never stand in for the erased owner.
- Surviving resource initialization and bootstrap fences: resource key/type and initialized or bootstrap-completed
  marker, without creator/bootstrap actor attribution. They prevent reinitialization or a second bootstrap.

A permission granted by the deleted account to a surviving account stays; minimize the deleted granter's command
provenance through shared-copy locators. Remove a grant whose subject or account resource is deleted. A surviving
organization never loses its data merely because an operator, member or reviewer was deleted. Handles are retired
permanently without forwarding; sever the former owner's mapping and operation/reservation provenance.

Keep immutability and terminal-proof triggers enabled. Purges use narrowly checked platform paths bound to an
existing `access.erasure` obligation, after proof consumers finish. `access.erasure` and its acknowledgements stay
permanent. Finish committed organization, operator, membership and verification/reversal work before deleting its
locators or evidence. Preserve Auth's specific native fence/release witness until consumed; Access must not wait
for Auth's final acknowledgement. Clear residue and verify indexed absence/minimal fields before acknowledging.

Discovery of a non-owner role visits the fixed routing universe one partition at a time: a role-first index is
constrained to that partition's route interval, at most 4,096 indexed range seeks per role. This is a fixed routing
cost, never enumeration of a table, accounts or JSON. An account-owned store uses only that account's route;
route-zero stores use only partition zero. A native step selects at most 100 raw keys in one store/role/partition,
with at most 64 KiB returned and 1 KiB per locator, saves progress atomically with selected-key changes, and releases
the connection before another partition, service call or wait. Drain children first and prove indexed child absence
before deleting a parent, so a final cascade has no account-owned children.

A traversal cursor never stores an account ID, even hashed or encrypted. Assign an independent, immutable
ordinal when the row is created. Deleting that row removes the binding. Keep only ordinal boundaries and
[resume the original page](../../../services/auth/retention.md#erasure-cursors) without resetting a surviving
owner's work or revisiting unrelated accounts.

Shared history minimizes shared receipts, events and workflow payloads. Access and Auth record exact locators for
every role atomically with each copy, including child messages/results and their own erasure/acknowledgement copies.
An enqueue intent alone does not cover the actual durable copy. Wait only for durable producer handoff, never for
shared history's global acknowledgement; that would create a cycle. Global completion still requires its separate
acknowledgement.

Auth must drain owned-client and operating-session children before user deletion, then finish post-user residue and
delayed consent. [The current deletion transaction](../../../services/auth/src/service.ts) schedules a 310-second marker;
[minute maintenance](../../../services/auth/src/maintenance.ts) calls [the purge](../../../services/auth/src/consent-erasure.ts),
whose native bounded client pages persist completion without acknowledging a participant. Retain at least that delay, verify the
last possible issuance fence against token lifetime/verifier leeway: [kernel token checks](../../../services/kernel/src/access/authenticate.ts)
allow at most 300 seconds, leaving ten seconds of margin. Increase the delay if the composed lifetime/leeway exceeds
that margin. Persist the original due time and sleep without a connection. Bounded client pages must durably signal completion before Auth's local-copy completion proof
can run; missing composition fails closed. The delay is a safety minimum, never an overall completion deadline.

Logs, delivery diagnostics, backups and replicas follow Auth's adopted
[external custody and restore contract](../../../services/auth/src/external-custody-contract.md), which inventories the
actual producers and names the missing receiving and infrastructure interfaces. No configured writer is distinct
from sealed zero data, unknown custody and actual retained copies. Missing configuration, callback/row absence and
elapsed TTL never establish `none`; unresolved provider diagnostics keep erasure pending. No external legal
retention schedule is inferred.

Restore is an operational admission procedure: assign a fresh random database incarnation, rotate the Access
proof-signing key and replay deletions committed since the backup before admitting traffic or writers. Coordinated
Auth/Kernel restore uses the latest available WAL/PITR. Isolate the restored copy and retire old writers before
opening the replacement. Live and historical deletion obligations must both survive. Follow the
[operator procedure](../../operations/database-restore.md) for independent custody and generation evidence.
A database replacement cannot restore a deleted account.

Replay preserves the original obligation/version/T, captured floor, applicability and original 310-second consent
due time. A restored local completion marker cannot cover reintroduced bytes. Pending succession retains its
locators until the actual consumer finishes. Local emptiness proves neither historical coverage, terminal custody
nor financial closure. Technical negative-identity minima never waive legal or financial retention. Committed
deletion time is not downstream custody acknowledgement. Hosting/runbook restore proof remains unexercised and
unverified, distinct from ordinary dev landing; this adoption establishes no operational pass.

Library reuses existing Auth host/deletion interfaces. Consumers own orchestration, never Access-table SQL or
interpreting a denied read as absence. Existing bounded minimization, immutable source fences, writer retirement
and retained financial obligations remain required.

A complete `readErasureStatus` does not prove backup expiry or external custody;
[the coordinator](../../../services/kernel/src/access/erasure.ts) does not model it. Report active cleanup, named adopted
retention exceptions and backup expiry separately, while retaining incomplete status for unknown custody. Native
Auth completion and final trusted acknowledgement remain subject to all other requirements above.

Native residue/cursor coverage, actual copy recorders, delayed-consent completion and fixed host plumbing remain
prerequisites to their respective terminal acknowledgements. Keep progress evidence until its consumers finish.
Children and committed consumers finish before identity minimization. Shared producer handoff must not wait on a
shared-history global ACK. Missing producer, routing or physical custody evidence remains incomplete rather than
being inferred from a successful local page.

### Auth-local copies and the fixed proof boundary

Auth owns its database and `auth_dbos`; kernel `dbos` is a different store. Native
Auth checks prepare Kernel SQL once and give each native fixture a private
copy of the migrated template. Auth
records account roles and exact workflow/artifact keys in the same transaction as
SDK enqueue/message writes. App-owned native-table triggers cover subsequent
status, input, output/error, operation, event/history and message writes. Unknown
schema/artifact coverage, missing roles and unresolved result consumers stay
pending. An old registration/request intent is not native copy custody.

The private `AuthErasureProofPorts` boundary carries only
`{accountId, version, at}` and, for the specific native source dependency,
`{continuationId, receiptId}`. `readAuthErasureBarrier(accountId)` obtains the
committed kernel identity before local cleanup. `readAuthErasureSource` verifies
the original committed erase-auth-owner continuation and its authorized target.
`recordAuthNativeConsumption(source)` and `recordAuthHistoryCompletion(barrier)`
are distinct fixed Auth-only capabilities. No caller chooses a participant,
principal, locator, phase, payload or authorization flag.

Source acceptance commits atomically with the native Auth obligation under its
producer fence. Acceptance of the native obligation does **not** discharge its source. The real
Auth deletion step validates the exact source again, then commits transfer of its
complete remaining erase-auth-owner need to the existing native obligation under
the producer fence. This records the original source workflow, continuation,
receipt and immutable kernel barrier outside DBOS. Replayed exact work uses that
native transfer without rereading the former evidence. Only then can Auth publish
`native-consumed`; Access can read this specific dependency using
`readAuthNativeConsumption(pool, source)`. Other releases, approvals, openings,
children and identity evidence have their own consumers and receive no permission
from this witness.

The later `copies-erased` fact requires native/consent closure, known creation
coverage, completed actual result consumers, retired exact work, supported SDK
cancellation/deletion and raw-key absence probes. The final native producer
persists a bounded result commitment outside DBOS; caller and default recovery
consume the actual exact SDK return against it before recording readiness.
Disclosure refusal cannot prevent this native result retirement. Live, failed,
unmapped or mismatched results remain pending, regardless of workflow status.
Kernel refuses completion before its matching native-consumed phase.
Completion survives DBOS history
loss in `auth_erasure` and publication redrives idempotently after a lost reply.
Auth releases its connection before every kernel call. Kernel verifies its own
permanent erasure and terminal/fenced account, stores each immutable fact in that
account partition, and never accesses Auth's database.

Kernel shared-history acknowledgement requires both this completion fact and its own
producer and minimizer proofs. Auth's independent acknowledgement can then retry
without waiting for the aggregate. Kernel needs no Auth credential or maintenance
RPC. Search still owes its own cleanup and evidence.

Decision: platform inverse removal records erasure_source_commit and identity_epoch_native_commit in the
same home/T; capture_erasure_source_removal and validate_erasure_source_commit accept those besides
editorial write_basis. No fabricated basis. Retention capture names no plpgsql columns `kind`/`owner_id`.
Page coverage rebinds by identity while routes stay in canonical order. Live takedown keys are pointers;
`custody` is excluded from those assertions. Internal Zone purge pages bind mechanical history evidence from
the owner. Native kernel journeys and two web mapping tests pin Zone lifecycle; no Storybook stories or
expanded served walks on this landing. Catalogue commands live in lifecycle-zone-commands.ts so the
matching tsx controls keep a distinct bun --no-bundle output path.
Decision: Cross-module Zone cleanup, history evidence and web session edges use declared public entries.
New deletion helpers and the account-erasure Zone writer are import-acyclic leaves so they do not join the
command/history value cycle. Fewest tests remain the native journeys and two web mapping tests.

Decision: preserve the native Content lifecycle fallback through the public `content/cover-reference-read.ts`
leaf; cover reads and metadata validation share no value import with the claim command writer. Existing
cover claim and lifecycle journeys retain their assertions; focused fallback coverage exercises native reads
without worker composition. Internal Zone purge pages carry a unique `zone.purge` receipt and declare idle
history on no-effect paths so COMMIT can match enrolled event pages. Account-agent authorized reads prepare
Access evidence at authorize time. Native cleanup/hold commit fences, erasure effects, independent public
readback and the original browser journeys remain acceptance obligations after landing.
Decision: Subject source pages compose mapping source/control collects and Source fence children, including
hidden write_basis and outbox writes, before effects, and persist continuation so an affordable call finishes
the native all-home walk.
Decision: Account-erasure Zone grant drain uses the committed barrier version/T and persists the Access cursor
through both grant stores; empty resource-grant progress no longer stalls owner-role cleanup. The two Zone tests
pin empty owner-role drain, paging, non-1 barrier, interruption/replay, unrelated grants and persisted readback.
