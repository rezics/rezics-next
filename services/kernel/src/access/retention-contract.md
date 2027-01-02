# What remains after account deletion

Locate the row, its account roles and every copy. Compare [native cleanup](cleanup-contract.md) with the
[remaining retention questions](#known-retention-gaps) before accepting a completion claim.

This inventory describes current storage and implemented cleanup, including account-linked ids, digests and
payloads that remain personal data. A retention purpose describes the store's operational use, not a new legal
basis or permission for indefinite retention. “No deadline” means no enforced erasure deadline was found. Expiry
of authority, a closed validity interval or a terminal flag does not itself erase a row. Except where noted, the
[Access schema](../../db/access/schema.sql) has no account-deletion cascade. Auth has its
[own inventory](../../../auth/erasure.md#native-erasure-and-custody); other domains decide their own data lifetimes.

Use the [participant contract](../../../../docs/capabilities/accounts/deletion.md#access-and-auth-participants) to check the
effect of each command. Presence in the inventory cannot establish final erasure.

## Retention inventory

### Native Context ownership occurrences

[`shared-history-context.ts`](shared-history-context.ts) addresses original Access provenance, independently of HistoryArtifact copies and
ordinary record SourceSet/purge. The native key is `{route:number, occurrence:string}`; occurrence is a positive
canonical decimal PostgreSQL bigint. The producer records `resourceId`, `resourceType:'semantic.context'`,
`originalCreator`, `accountId`, `grantRole`, `valid`, `side:'creator'|'new'|'former'`, `grantTransaction` and
`sourceTransaction`. `contextKey` and `delivery` are receiving state. These fields are metadata, never permission.
Context initialization records its creator independently of the first grant. OLD before DELETE and NEW
after INSERT retain each holder. Both delivery and history seek and sort the native bigint. Only the
returned cursor uses decimal text, so a change of digit count cannot reorder a page.

The original deferred `resource_role_provenance_deliver` trigger calls
`access.try_deliver_resource_role_provenance(route,occurrence)`. It locks and validates the genuine native row,
then passes its literal fields to Semantic's published `semantic.enroll_context_role_provenance` SQL port.
The executor's real same-transaction editorial write basis must exist before this deferred call enrolls.
`deliverContextRoleProvenance(tx,{route,occurrence})` uses the same Access source lock, then the actual
`enrollContextRoleProvenance` TypeScript wrapper in a live same-home command. That wrapper records Source's
forthcoming native commit and its own deferred constraint validates the executor's eventual fence.

Context delivery changes only after Source returns actual enrollment with its real Context erasure key, or its explicit
native `not-applicable` policy. The update guard invokes that idempotent Source port again to verify the transition
in the same physical transaction; a key or boolean alone cannot forge delivery. Source owns the original/late
locator and generation admission. Access reads no Source tables. An unavailable SQL receiver produces the typed
`semantic-context-historical-party-receiver-unavailable` result. Unresolved receiving produces
`semantic-context-historical-party-enrollment-pending`. Both preserve pending input, including creator and unknown
roles. The immutable type classifies non-Context occurrences as `not-applicable` at insertion. Deferred delivery still locks the active home and validates each source. No artifact, candidate, account token, deletion generation or
current DATA authority is synthesized.

Each existing default `shared_history` work unit keysets one configured `core.partition` home and uses a genuine
`runOperationalTransaction` work step to select at most eight pending `(route,occurrence)` keys from
`resource_role_provenance_delivery`. It releases that transaction, connection and gate before a native platform
`runCommand` re-locks and revalidates those exact source rows in the same home and invokes the Source wrapper.
There is no Actor or human permission reconstruction. Only a changed page emits an empty native advancement event,
so its real command basis/fence validates Source enrollment; a pending-only page makes no domain write.
Home discovery also releases its connection before selection; no foreign home or SDK is entered while an occurrence
is held. Source metadata is immutable. A failure rolls back the delivery batch and preserves its scheduling cursor.
Volatile per-home cursors wrap and start over after restart, including rows skipped because another worker held
their lock. These cursors contain only native keys; there is no new journal, queue or coordinator. Delivery alone
proves neither Source's historical cut nor History receiving completeness, and does not change the account erasure
participant proof or final acknowledgement.

### Shared-history stores

The shared-history participant covers `command-receipt/v1`, `outbox-event/v1` and `durable-work/v1`. Receipt
skeletons retain receipt identity, principal and command identity, request digest, transaction and observed position,
and a versioned keyed-hash replay token; the raw idempotency key and response payload are removed. Event skeletons
retain stable partition, position and event sequence plus type and schema version, with personal payload and subject
removed. Durable-work history is canceled and deleted through supported DBOS APIs after native obligations are
settled or transferred. Locator discovery is sealed to the committed `access.erasure` obligation and visits the
fixed 4,096 partitions one at a time, seeking only the account prefix. These are required dispositions. Current
runtime includes receipt and outbox minimizers, SDK retirement and a native receiving worker. Verify each
[producer and covered copy](history-contract.md) before treating the account as complete. Semantic provenance,
media and cached delivery copies require their own evidence.

Realm claim approval associates its native receipt and outbox event with the actual approval transaction and
Realm subject; its result/event also carries the claimant account. Those shared-history artifacts retain the
same unconverted-producer custody/minimization gap. The owner role uses the existing `resource_role_grant`
inventory below. Content owns the native request, selected decision and original orphan provenance; Access
introduces no separate approval history or owner store.

## Identity and allocation stores

- [Private save storage](../private-files/README.md) binds each archive to the acting account. After the
  account fence, native erasure removes `access.private_file_chunk`, `access.private_file` and
  `access.private_file_identity` in indexed pages. Removal includes partial transfers and spent IDs.
  Chunk deletion queues private object removal. The [Content delivery proof](../content/video/erasure-proof.sql)
  waits until the provider has confirmed removal.

- `access.account`, subject profile: [the barrier](lifecycle-fence.sql) clears handle, name, avatars, biography,
  links, birth date, content preferences, suspension reason, registration and own operator/controller fields;
  public views and speaker listing become false. This is the immediate identity/write fence.
- `access.account`, subject residue: [the schema](../../db/access/schema.sql) retains id/kind, timestamps, epoch/fence,
  relation version/reservation, handle operation/change times, inverse status, rate tier and verification pointers.
  No complete residual-field purge or deadline exists; creation time is guarded against change.
- `access.account`, operator of another subject: [the barrier](lifecycle-fence.sql) changes only its own row;
  [operator lifecycle work](lifecycle.ts) handles responsibility release, without a reverse historical purge.
- `access.account`, controller of another subject: [controller history and account fields](../../db/access/schema.sql)
  retain the link; own tombstoning does not erase another account's stored relationship/history.
- `application_data.namespace`, owner: [the barrier](lifecycle-fence.sql) removes the selected account's namespaces,
  cascading to every private record and tombstone. Temporary fences preserve these rows.
- [Openings](../openings/README.md) excludes fenced organizers and participants from live planning.
  [Native cleanup](erasure-native-stores.ts) deletes private standing requests by owner and requests, seats and inbox
  notices by participant or organizer in indexed pages. Notice cleanup addresses each slot separately, including
  a retained booking update alongside a later invitation. Erasing the organizer releases shared activations, retires
  the venue and clears its owner, active round and next evaluation time. Venue descriptions, Subject links and
  aggregate attempt snapshots remain without the account key.
  Author-supplied text can still identify an organizer. No text purge deadline is enforced.
- [The barrier](lifecycle-fence.sql) deletes the owner's `access.account_preferences` row with the tombstone.
  This erases spoiler, suitability, shelf, editor, sidebar, notification and Presence settings, including the
  owner's hidden account IDs and both versions. Fencing without tombstone preserves the row. Other accounts'
  private lists retain their own choices.
- `access.agent_page`, verified account: [account-agent effects](account-agent-effect.ts) wait for reversal/unmerge
  and label synchronization; [reversal](agent-verification.ts) removes the exact receipt-bound pointer. The
  [schema](../../db/access/schema.sql) has no account reverse index or general stale-pointer erasure sweep.
- `access.handle_claim` keeps allocated spellings. [Erasure](cleanup-contract.md) strips owner, operation,
  forwarding, reservation, transaction and hold fields from retired claims. [Expiry](lifecycle-handle-expire.sql)
  can release an ordinary pending claim. An expired signup can lose its exact pending or active claim.
- Handle operations and effects retain account, transition, reservation and replay evidence until native consumers
  finish. [Cleanup](cleanup-contract.md) also discovers account-side registration expiry and fence records.
- `access.lifecycle_registration_retirement` permanently consumes one signup reservation on the handle partition.
  The [immutable key](../../db/access/schema.sql) holds route and reservation UUID only. Other records can link
  the UUID to an account. It has no erasure deadline.

## Relationships and traversal stores

- `access.organization_member`, organization subject: [organization close](organization-close-work.ts) deletes
  membership history in [pages](organization-close-page.sql), then releases member inverses; no elapsed deadline.
- `access.organization_member`, member: [membership closure](../../db/access/schema.sql) ends authority intervals;
  historical intervals in surviving organizations have no member-erasure purge or deadline.
- `access.lifecycle_membership_slot`, organization subject: [close pages](organization-close-page.sql) terminalize
  slots; [the terminal guard](../../db/access/schema.sql) preserves them and rejects their deletion.
- `access.lifecycle_membership_slot`, member: [the schema](../../db/access/schema.sql) retains historical reservations
  and terminal state in organization partitions, without member-erasure cleanup.
- `access.membership_inverse`, member: [verified release](membership-inverse-20261025093747-release.sql) removes the
  live inverse using exact terminal proof. This locates current relationships, not every historical interval.
- `access.membership_inverse`, group account: [organization-close work](organization-close-work.ts) finishes exact
  member-side release; completion depends on native work, without an erasure deadline.
- `access.membership_inverse_terminal`, member: [the schema](../../db/access/schema.sql) keeps immutable account,
  reservation and transaction release proof; no physical purge or deadline.
- `access.membership_inverse_terminal`, group account: [the schema](../../db/access/schema.sql) retains the group link
  even after the live inverse is gone; no reverse erasure cleanup.
- `access.lifecycle_coordination`, owning account: [operator release](operator-release.sql) and
  [membership release](lifecycle-membership-release.sql) delete exact holds on successful native release, without TTL.
- `access.lifecycle_coordination`, related member: [the schema](../../db/access/schema.sql) retains related-account
  reservations in the owner's partition until release, without reverse-role erasure or a deadline.
- `access.lifecycle_coordination`, related operator: [the schema](../../db/access/schema.sql) has the same hold and
  release dependency; deleting this related account does not itself purge the owner's hold.
- `access.lifecycle_coordination`, related organization: [membership release](lifecycle-membership-release.sql)
  removes the exact resolved hold; no complete historical organization-role sweep exists in the schema.
- `access.operator_relation_slot`, subject: [the schema](../../db/access/schema.sql) retains terminal relation slots,
  reservations and transactions; no account-erasure cleanup.
- `access.operator_relation_slot`, operator: [the schema](../../db/access/schema.sql) retains old operators on other
  subjects' slots, without reverse-role cleanup.
- `access.organization_close` retains the organization's handle and receipt key until native cleanup.
  [The page writer](organization-close-page.sql) stores an independent random row key and clears it after
  the final page. [The finish update](organization-close-finish.sql) marks completion.
- `access.organization_close_job` and `access.operator_fence_job` use the original receipt or continuation ID.
  [Native scheduling](../../db/access/migrations/20261230234011_main_access_continuations.sql) stores only
  the lease, retry time and prior operator page key where needed. Work retires on completion or with its
  parent. Expiry of a lease does not release the parent's obligations.
- `access.reinstated_fence` links one historical suspension or operator fence to its applied reversal
  and any original continuation IDs. It retires with that exact fence. `access.governance_delivery` keeps
  only the route, original transaction and continuation IDs and a consumed bit for replay after root retirement.
  [Native cleanup](cleanup-contract.md#confirm-the-access-participant) checks both original commands.
- `access.effect_delivery` stores the original outbox coordinates, consumer and retry state.
  [Settlement](effect-delivery.ts) removes the slot with its consumer acknowledgement. The last pending
  slot also retires the consumer's partition lease in `access.effect_delivery_home`. Older SDK copies
  retain their independent obligations.
- `access.principal_assignment`, principal/granter/creator: [the schema](../../db/access/schema.sql) constrains
  `creator_principal_id = principal_id`; revocation closes validity but preserves assignment/replay provenance.
- `access.principal_assignment`, assigned actor/delegate: [the schema](../../db/access/schema.sql) retains active and
  revoked actor links; the live speaker index excludes revoked rows and is not complete erasure discovery.

## Permission and provenance stores

The grant tables have no granter column ([schema](../../db/access/schema.sql)); granter identity is in command
provenance, inventoried under shared stores below. Erasing a granter preserves surviving recipients' permissions,
as required by the participant contract, while subject/account-resource grants are removed.

- `access.resource_grant`, identity/member/organization subject: [grant commands](grant-commands.ts) can revoke selected grants;
  [the schema](../../db/access/schema.sql) has no account-erasure purge covering every validity interval.
- `access.resource_grant`, account resource: [the schema](../../db/access/schema.sql) retains resource permissions
  without a deleted-resource purge. Sentinel subjects do not identify an account.
- `access.resource_role_grant`, identity/member/organization subject: [the schema](../../db/access/schema.sql) retains
  role/validity payload outside selected role mutations; no all-history account-erasure sweep.
- `access.resource_role_grant`, other resource types: [the schema](../../db/access/schema.sql) retains role/validity
  payload without a deleted-resource purge. Zone rows use the bounded owner port below.
- `access.current_resource_role_key`: derived current subject/resource/role and source interval key only. Native
  source deletion cascades the current key; it adds no independent subject-erasure traversal or history retention.
- `access.current_resource_role_due`: resource, source interval key and future boundary only, with the same source
  cascade. No principal payload. `access.current_resource_role_frontier` retains resource id, technical version and
  processed time under the same account-resource inventory as the authoritative roles; it carries no subject keys.
  `access.current_resource_role_install` contains only the finite technical install cut/cursor/time.
- `access.resource_denial`, subject: [the schema](../../db/access/schema.sql) retains private reasons, scope and
  temporal ban/suspension history, without an account-erasure deadline or adopted moderation exception.

Both current-role tables reference the source interval by its resource route and interval key.
Deleting a grant cascades to its retained memberships and boundaries on that route.

## Zone grant minimization

Access consumes a typed Semantic-admitted Zone branch on the same command transaction, binds a separate
grant cursor to the original home and source revisions/generation/progress/protection revision, and distinguishes
all grants on a dispositioned Zone from only the erased account's subject grants under its original barrier.

`minimizeZoneGrantPage(tx, { admission, cursor, limit })` is the Access-owned paged port. `tx` is the active
`CommandTransaction`; Semantic locks and rechecks the Zone parent and retains the returned `next` cursor with its
existing cleanup CAS in that transaction. Access does not admit branches or persist another progress row. The
account-erasure Zone writer pages both grant stores against the committed barrier and CAS-persists that cursor;
discarding `next` after the resource-grant page made role cleanup unreachable. The
opaque admission is issued by Semantic after its authentic ordinary-expiry, early-privacy, legal-order or terminal-
account branch check. It carries the exact Zone route/id/home epoch, resource and lifecycle revisions, deletion
generation, cleanup progress and protection revision. The terminal account-subject form also carries the exact
erased account, original barrier version/T and captured primary-owner evidence.

The `zone-disposition` admission removes all `resource_grant` and `resource_role_grant` rows for only that Zone.
The `terminal-account-subject` admission removes only identity rows whose subject is the erased account and whose
subject role is empty; this includes the actual owner role grant and direct/editor action grants while preserving
organization member grants, surviving owners and grants on other resources. These are separate selections. The
terminal-account-subject admission cannot widen its selection to every row on a Zone; that requires a separate
owner-admitted Zone disposition.

Each page selects K+1 raw ordered erasure keys from one grant table, K=1–100, before terminal-subject filtering; it
processes at most K and returns the last processed key so the lookahead remains untouched. The next call pages the
role table after the resource-grant table. `candidateKeys` includes the lookahead, `processedKeys` excludes it, and
the returned cursor binds the source/home, revisions, generation, progress, protection revision, branch and
terminal barrier/evidence. A source change returns a zero-effect `rebound` cursor at the new binding. Only exhausting
both tables returns `complete`; Semantic's existing CAS owns durable completion and no receipt or absence
certificate is added.

Grant creation/change takes the same native fence: Access checks the exact resource-initialization key, locks an
active identity recipient when present, then locks the exact Zone parent before inserting grant rows. A missing,
held, deleted or write-fenced Zone and a terminal identity recipient cannot receive a new Zone grant. Revocation
still locks an existing Zone parent but remains allowed. Non-Zone grant behavior is unchanged. Parent-before-child
ordering and the command's SERIALIZABLE transaction keep insertion, empty-page closure and the cleanup CAS in one
native custody chain.

Cost: one indexed candidate SELECT and at most one keyed DELETE per Access page; each candidate query selects at
most K+1 keys from the existing `erasure_resource_grant_resource_id` or
`erasure_resource_role_grant_resource_id` index. The DELETE affects at most K exact erasure keys. Role-grant deletion
also runs the existing old-role provenance trigger once per selected row and cascades at most one matching row to
each of `current_resource_role_key` and `current_resource_role_due`. No migration or new index is needed. Each
Zone grant writer adds one exact resource-initialization point read; an identity addition also locks one account
row and one Zone parent row before its existing grant mutation.

- `access.resource_denial`, account resource: [the schema](../../db/access/schema.sql) has no deleted-resource purge.
- `access.resource_initialization`, resource account: [the schema](../../db/access/schema.sql) retains initialization
  after account deletion, with no child-before-parent erasure path.
- `access.resource_initialization`, creator of a surviving resource: [the schema](../../db/access/schema.sql) requires
  creator attribution and retains it; there is no terminal minimization to a platform-origin marker.
- `access.standing_parent_installation`, account resource: [the schema](../../db/access/schema.sql) retains standing
  installation state without account-erasure cleanup; surviving resources' installations are separate obligations.
- `access.governance_bootstrap`, bootstrap actor: [the schema](../../db/access/schema.sql) retains the actor and singleton
  completion fence; no actor minimization exists. The fence prevents a second bootstrap.
- `access.governance_reach`, actor/acting human: [the schema](../../db/access/schema.sql) retains action, resource and
  transaction reach evidence without erasure cleanup.
- `access.governance_reach`, operator: [the same schema](../../db/access/schema.sql) retains operator-origin reach
  provenance; it has no separate reverse-role purge.
- `access.governance_reach`, account resource: [the schema](../../db/access/schema.sql) retains transaction-led reach
  records without resource-account erasure cleanup.
- `access.rating_counter_controller`, subject: [the controller trigger](../../db/access/schema.sql) records effective
  controller history, without account-erasure cleanup or a retention duration.
- `access.rating_counter_controller`, controller/operator: [the schema](../../db/access/schema.sql) retains historical
  links on surviving subjects; no reverse-role purge exists.

## Proof and review stores

- `access.lifecycle_fence_receipt`, subject: [the barrier](lifecycle-fence.sql) writes epoch, kind, operator and
  transaction evidence; [the schema](../../db/access/schema.sql) has no payload minimization/purge deadline.
- `access.lifecycle_fence_receipt`, prior/current operator: [the schema](../../db/access/schema.sql) retains the links
  on other subjects' receipts, with no reverse-role cleanup.
- `access.credential_floor_receipt`, credential subject: [the schema](../../db/access/schema.sql) retains opening,
  operation, epoch and transaction evidence without cleanup; linked opening human/operator roles also lead here.
- `access.credential_floor_receipt`, linked opening's acting human/operator: [the schema](../../db/access/schema.sql)
  retains the opening reference without an indexed child relation covering its full subject/route or reverse-role purge.
- `access.operator_opening_receipt`, operator: [the schema](../../db/access/schema.sql) expires authority in at most
  60 seconds but retains scope, session/credential binding, relation/reservation and transaction payload.
- `access.operator_opening_receipt`, acting human: [the schema](../../db/access/schema.sql) retains the human on a
  surviving operator's opening; no reverse-role erasure exists.
- `access.operator_opening_receipt`, subject: [the schema](../../db/access/schema.sql) retains the subject outside its
  own route, with no subject-erasure purge.
- `access.operator_opening_receipt`, requested-by principal/delegate: [the schema](../../db/access/schema.sql) retains
  the delegation reference after expiry, without a resolved account-role locator or erasure cleanup.
- `access.workflow_approval`, actor: [the schema](../../db/access/schema.sql) bounds authority to 300 seconds (60 for
  credential approval); [the expiry sweep](workflow-approvals-sweep.sql) deletes expired rows when invoked, without
  a registered completion guarantee.
- `access.workflow_approval`, operation subject/operator/member/delegate/requested-by: [the schema](../../db/access/schema.sql)
  retains operation JSON and delegation references without typed role discovery or account-erasure cleanup.
- `access.committed_continuation`, owner: [continuation commands](committed-continuations.ts) refuse expired authority
  but preserve roots through completion/renewal; no physical erasure path or deadline.
- `access.committed_continuation`, prior operator/allowlist target: [the schema](../../db/access/schema.sql) retains
  prior relation/handle, reservation, digest and target JSON, without role-complete native discovery.
- `access.committed_continuation_entry`, target/key subject: [the schema](../../db/access/schema.sql) preserves immutable
  allowlist children, without physical erasure after consumers finish.
- `access.committed_continuation_completion`, target/receipt subject: [the schema](../../db/access/schema.sql) preserves
  immutable receipt/completion payload, without a consumer-aware purge.
- `access.operator_fence_page`, continuation owner: [the schema](../../db/access/schema.sql) retains immutable finite
  allowlists and page proofs without cleanup.
- `access.operator_fence_page`, allowlisted subject/cursor account: [the schema](../../db/access/schema.sql) retains
  account-bearing cursors and allowlists even after expiry/completion, without typed role cleanup.
- `access.agent_verification_request`, subject: [review commands](agent-verification.ts) change state but retain
  statement, links, catalogue linkage, decision/problem details and receipts; no evidence-erasure deadline.
- `access.agent_verification_request`, requester: [the schema](../../db/access/schema.sql) requires requester attribution
  on surviving subjects' requests, with no requester minimization.
- `access.agent_verification_request`, reviewer/acting human: [the schema](../../db/access/schema.sql) retains reviewer,
  reason and problem details; no reverse-role erasure or adopted evidence expiry.

## Rate, completion and shared stores

- `access.write_rate_counter`, authenticated account: [identity derivation](write-rate-identity.ts) HMACs the account;
  [expiry SQL](write-rate-expiry.sql) removes eligible digests/families 48 hours after expiry. The
  [optional partition scheduler](write-rate-expiry.ts) visits one of sixteen routes per minute, sharing a 1000-row
  budget with chunks. No account-specific purge, old-secret attribution coverage or backlog deadline exists.
- `access.write_rate_chunk`, authenticated account: [the schema](../../db/access/schema.sql) stores the same digest plus
  operation/chunk key; [expiry SQL](write-rate-expiry.sql) deletes it independently in that shared budget, without a
  counter cascade or account-erasure guarantee. Anonymous transport buckets are not uniquely account-owned.
- `access.erasure`, terminal subject: [the coordinator](erasure.ts) and [schema guard](../../db/access/schema.sql) keep
  route/account, T, participant version and completion timestamp permanently; the tombstone creates the obligation.
- `access.erasure_acknowledgement`, subject/participant: [the coordinator](erasure.ts) and
  [schema guard](../../db/access/schema.sql) preserve immutable outcomes and bounded retention/resolution evidence;
  the primitive does not establish that Access's own residue phases have run.
- `core.receipt`, subject/actor/delegate/granter/operator/reviewer/member: [the core schema](../../db/schema.sql) retains
  the native keyed replay token, digest, principal and transaction/time. The default shared-history worker replaces
  preference and mechanical Library entry-retention purge response JSON with marked tombstones after their
  committed erasure barriers; other receipt kinds await their owners' native result dispositions and minimizers.
- `core.outbox`, subject/actor/delegate/granter/operator/reviewer/member: [the core schema](../../db/schema.sql) retains
  event payload and transaction/time, including non-actor event subjects, without account-erasure minimization.
- `editorial.write_basis`, actor/delegated principal/granter/operator/member: [the core schema](../../db/schema.sql)
  retains client/principal/requested-by and transaction provenance, without role-complete erasure cleanup.
- Kernel DBOS workflow/status/input/result/step/event/message copies, every business-input/result role above:
  [terminal retention](../work/retention.ts) uses `KERNEL_WORKFLOW_RETENTION_DAYS` (default 30, range 7–365), every ten
  minutes, at most 60 batches of 1000. Running work remains; there is no account-specific scrub or backlog deadline.

`membership_inverse_coverage` is a view over `account`, not another stored copy; `access.exposure_opening` stores
platform intervals without native account ids ([schema](../../db/access/schema.sql)). Its actor/granter provenance
is still personal data in shared copies.

## Progress and cleanup evidence

[Access storage](../../db/access/schema.sql) includes erasure progress, native coverage and blocked work.
[Native store selectors](erasure-native-stores.ts) and the [cleanup loop](cleanup-contract.md) determine which
records can be removed. Keep each operator opening, workflow approval, continuation role and rate digest tied
to its actual subject, operator, delegate or authenticated account for the appropriate secret generation.
A subject lookup alone misses associated actors. Retire temporary locators and progress after consumption,
preserve only the minimal terminal or refusal record outside DBOS, and separate traversal ordinals from
removable account bindings. A coverage row alone cannot prove that upstream and downstream copies are gone.

## Known retention gaps

- Distinguish field-level takedown from account deletion. Withhold only covered fields for takedown.
  [Account lifecycle](lifecycle.ts) exposes no general single-field takedown command.
- Retired handles resolve like unknown handles. Lookup by ID keeps only the three-field deleted identity.
  Confirm handle consumers, inverse membership coordination and Realm terminal evidence before retiring rows.
- Verify surviving grant provenance and requester or reviewer attribution on other accounts. Verification
  decisions require reversal and receiving evidence. Keep rating-controller history while dependent projections
  still need it. Its final retention duration needs a decision.
- Expired authority is independent of minimization. Check fence and opening receipts, approvals, continuation
  roots and children and rate digests against actual consumer progress. Governance renewal alone provides no
  alert or deadline for stuck work.
- Require separate evidence for [shared history](history-contract.md), [live copies](live-copies-contract.md),
  durable workflows, logs and telemetry. Terminal workflow retention cannot prove all copies have expired.
- Verify backup expiry, replica handling and replay of deletion barriers on restore with the storage operator.
  Kernel records alone cannot settle those conditions.
- Confirm the published privacy contact, request handling and any export path at the product boundary.
  Keep final erasure pending while any required participant or physical-copy proof is missing.
