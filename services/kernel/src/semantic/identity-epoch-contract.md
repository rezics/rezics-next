# Native identity publication

**Start with the original Subject.** Admission reserves bounded local capacity. Publication waits for
durable mapping and both fixed participants. A successful redirect, current point read or complete local step
cannot settle the other obligations. [Semantic](docs/identity.md) describes the user-visible result.

This is the sole owning specification for concurrent identity admission, publication and native cutover.
[Canonical lists](../../../../docs/capabilities/search/filtered-lists.md#canonical-identity-and-personal-references) own list semantics;
[Library owner queries](../../../../docs/capabilities/library/owner-queries.md) own structural private support;
[private follow counts](../../../../docs/capabilities/library/private-follow-counts.md) own private contributions and counts.
The initial production capacity is P=1: one admitted or PREPARING job reservation per native control partition, charged once per (home, job). Capacity is local; recovery, cancellation and reclamation require no new reservation.

`identity-epoch-contract.ts` exposes storage; controlPartition is bootstrap topology, while job IDs encode home. `readEpoch(client, partition)` observes that
home independently. Require actual native growth evidence and receipts. Keep a missing producer pending
until its owner can prove the required observation or effect.

## Invariants

A permanent catalogue original is never reused. Creation requires actual Global `subject:create`, import batch
authority where applicable and native revision 1, independently of Search. Only duplicate identity is mergeable;
editions, translations and formats keep separate identities and relations. Published redirects are direct to an
active terminal; a requested larger-UUID survivor is legal. Link and relation `related` maps keep the original key;
the authorized fill is the survivor's `RelatedSubjectSummary` and `redirect` names that survivor. Stored personal originals, occurrence IDs, notes,
dates, order, multiplicity and accepting pins are preserved. Only derived mappings and canonical indexes rekey.

Merge, unmerge, repoint, account-agent verification and reversal use the same native job mechanism. Changed
**disjoint group sets run concurrently**. Pending claims and capacity are partitioned by changed groups, with a
fixed per-partition cap P. `identity_epoch_busy` means overlapping groups only, including a PREPARING claim.
Local capacity or reclamation pressure is retryable local unavailability, not overlap and not a global lock.
No sole pending job, whole-job global lock, global active marker or universal read-page gate is allowed.

Each resulting group has at most **4096 originals**, counting terminal/self and all unselected members, counting
overlap once. Missing, incomplete, moved, retired or unsealed evidence is unavailable, never zero or self.
Initial `409 identity_group_overflow` at 4097 precedes ALL new Semantic effects: job, binding history, claim,
capacity slot, control, epoch allocation, receipt, outbox, revision, mapping, participant and reader revision.
Safe preparation is durable recovery work; later drift, capacity loss, cancellation or RPC uncertainty cannot be
relabelled effect-free overflow or `not_applied`. Replay always retains the same original intent and receipt.

A crash resumes retained native frontiers. Leases, timeouts, elapsed time, ordinary projection checkpoints and
failed I/O cannot publish or erase work. Publication requires exact native mapping custody and both fixed
version-1 identity participants, `search-canonical-index` and `library-private-follow-counts`. Source export,
local completion, function return and overall account erasure are different boundaries. Every prior withdrawal,
addition and fence must have receiving native custody before its owning participant can ACK.

Current ORIGINAL and terminal privacy are independent of identity metadata. A public terminal cannot launder a
hidden original; neither mapping nor a job receipt grants Access or SourceAccess. Complete excluded/NOT/order
and FOREIGN physical-query safety remain required before enumeration. No anonymous downgrade, permission
certificate, per-ID positive sample, new cursor vector/cryptography or replacement query engine is introduced.

## Follow a job

1. Check the [native and HTTP callers](docs/identity-callers.md), including the paired guard for a reviewed Person.
2. Establish [concurrent admission](docs/identity-admission.md), [indexed pre-arm](identity-prearm-protocol.md)
   and [scoped reader publication](docs/identity-readers.md). Keep the [committed receipt](identity-scope-committed-receipt.md).
3. Apply the [native effects](docs/identity-effects.md) and [mapping units](docs/identity-mapping.md).
   Check [complete participant coverage](docs/identity-participants.md), [Search capture](identity-search-receiving-capture.md)
   and [Rating currentness](identity-rating-currentness.md).
4. For public output, follow [capture and settlement](docs/identity-output.md). For Accounts, follow
   [source intent and erasure](docs/identity-accounts.md), [consumer custody](identity-source-consumer-custody-contract.md)
   and [terminal closure](identity-terminal-closure.md).

For installation or recovery start with [bootstrap and cutover](docs/identity-bootstrap.md).
Inspect [home bindings and receipts](docs/identity-homes.md) and [source images and pending outputs](docs/identity-images.md)
before reclaiming an old generation.

## Producers required for publication

| Producer                  | Required surface / evidence                                                                                                  | Present                                                                                                                                                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Semantic STORE            | identityEpochStore; cap/index/control records, creation self mapping, bounded all-home bootstrap, P=1 fences, native custody | Implemented; full publication still awaits the producers below                                                                                                                                                 |
| Semantic native step      | stepIdentityEpochMapping; scoped effect receipts and bounded mapping/redirect/member/link work                               | Ordinary merge and Accounts verify/unverify mapping drain from original Access source; participant ACKs remain required for publication                                                                        |
| Search participant        | version-1 search-canonical-index IdentityEpochStep; actual physical target/incarnation/canonical ACK                         | Coordinator installs same-Pool receiving, six native operations and directory-complete ACK                                                                                                                     |
| Library participant       | version-1 library-private-follow-counts IdentityEpochStep; ALL canonical records/directories, first-apply custody and fences | Six-driver planner bound; empty-home coverage seal ACK; collection rebuild still requires Source manifests                                                                                                     |
| Commerce ordering         | same-transaction owner counter and entry.owner_write_seq producers; legacy readiness policy                                  | Set, clear and Undo allocate on the same command. A missing sequence cannot select a winner.                                                                                                                   |
| Final coordinator/callers | resumeIdentityEpochJob, waitIdentityEpochPublished, fixed WorkModule/default composition and unchanged Accounts step binding | Coordinator module exports resume/wait; Accounts `deliverAccountIdentity` binds those two names. The public Semantic barrel does not re-export them. Native Search/Library publication proof remains required. |

Store/native-step acceptance must not require a fake
Search or Library completion. It can prove pending and refusal to publish independently. Full successful publication
and full persona/API/default-worker/growth coverage remain required until all actual consumer ports exist.

## Cost

Use the [statement, operation and storage bounds](docs/identity-cost.md) for every attempted step.
Verify the [native schedules](docs/identity-acceptance.md), including overflow, interruption, replay,
cancellation, revalidation and physical retention.
