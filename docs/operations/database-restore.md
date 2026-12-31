# Database restore before traffic

Use [server recovery](https://github.com/rezics/ops/blob/main/docs/recovery.md) for physical recovery,
WAL replay and isolation. This procedure governs the recovered application's authority to serve traffic.
The full admission process still needs a rehearsal. Backup freshness alone cannot establish admission.
For the first setup or new deletions on an existing admitted installation, follow
[ordinary Auth receiving custody](live-receiving.md).

The policy owners are [architecture](../architecture/scale.md), [deletion](../capabilities/accounts/deletion.md#account-erasure),
[Auth admission](../../services/auth/restore.md#restored-database-admission),
[Access replay](../../services/kernel/src/access/auth-erasure-contract.md#auth-obligation-discovery) and
[external copies](../../services/auth/src/external-custody-contract.md#restore-admission-and-replay).

## 1. Close admission and establish the recovery boundary

1. Keep the target isolated before restoring bytes. Block public and internal serving, issuer startup, old and new
   application executors, scheduled/DBOS recovery, mail/log collectors and replica promotion. Permit only the
   recovery operator and explicitly isolated replay composition. Fence old deployments too; a load-balancer switch
   alone cannot fence their writers. Verify those gates through the selected hosting controls before proceeding.
2. Inventory each affected database and every replica, WAL archive, snapshot, dump and derived restore. Record its
   nonsecret database identity, source cluster/timeline, backup capture point, recoverable committed tail and storage
   entry/version outside the restored image. Keep credentials and private keys in their respective owners' stores.
   Preserve surviving source evidence before recovery overwrites anything; an old snapshot cannot establish it.
   In a [standalone installation](../../services/platform/README.md#persistence), Platform holds the Access ledger.
   When restoring Platform, verify its timeline and replay LSN against its independently retained WAL boundary.
   Main's recovery point cannot establish which grants Platform revoked.
3. For an Auth-only restore, retain an independently current Access source and recover Auth's original committed
   progress beyond its backup. For a joint Auth/kernel restore, require **point-in-time recovery to the latest WAL**
   for both databases, including every committed erasure confirmation and Auth native continuation. Verify each
   timeline and final replay LSN against its independently retained WAL boundary. A matching pair of old snapshots,
   or merely the end of an incomplete archive, is insufficient. Missing WAL or an unproved latest boundary stops
   recovery; do not choose an earlier convenient point or treat an absent obligation as no deletion.
4. Restore PostgreSQL and replay WAL with all gates closed. Verify the exact recovery boundary
   independently before continuing. The workspace `db migrate` and `db dump` commands handle schema only.

### Rehearse a grant revoked after capture

Use a disposable, isolated installation with synthetic accounts, an unrelated living control and a
[direct unbounded Vault grant](../../services/kernel/src/access/gates/README.md#grant-or-revoke-without-main).
Use the released Kernel environment with its matching offline Reylo analyses.
Run from the repository root. Supply secret values through the operator's environment, never arguments.
Use a new private `RESTORE_EVIDENCE_DIR` outside the checkout and keep the original `KERNEL_RECEIPT_KEYS`.
Use `RESTORE_SOURCE_URL` for read-only Platform observations, `RESTORE_EXERCISE_OWNER_URL` for the disposable
source's preparation, and set `RESTORE_GOVERNOR_ID`, `RESTORE_READER_ID`, `RESTORE_FIRST_ERASURE_ID`
to three distinct accounts. Keep the reader active and unfenced at the same authentication floor.

1. Initialize the first deletion's home before backup. Repeat until `prepared`. Each call to the native
   initializer processes up to 48 missing obligations, including the empty-home case. Then capture the active grant.

   ```sh
   bun run --cwd services/kernel scripts/restore.ts prepare-exercise 100
   bun run --cwd services/kernel scripts/restore.ts capture-grant
   ```

2. Have the independent operator capture the backup and retain its actual WAL cut. After that cut is flushed
   on the same source, while the grant and the first account are still live, run
   `bun run --cwd services/kernel scripts/restore.ts capture-active`. Keep both observation files.
   The second read binds the grant's original transaction, generation, floor, epoch and partition head to a
   lower WAL bound. It also records the first deletion home's generation, epoch, owner and immutable high water.
3. Revoke on the disposable source once using the original grant transaction ID from `grant.json` as the
   revoke key. Use the [governor procedure](../../services/kernel/src/access/gates/README.md#grant-or-revoke-without-main).
   Leave the grant revoked. Complete the first account's normal erasure on the source and retain its Auth
   continuation. Run `bun run --cwd services/kernel scripts/restore.ts capture-revoke`. Preserve the three files,
   the individual capture boundaries and the committed WAL tail independently. Capture commands create new
   private files exclusively. Do not overwrite evidence after a partial write.
4. Verify the independent observations and put the contents of `exercise.json` in the signed plan's
   `revocations` field. Physically replay the Platform image. The operator requires the original retained
   receipt above the **second** head, an identical request digest, transaction, key, epoch and position, and
   a separate [native read](../../services/kernel/src/access/gates/vault-admission.ts) with no active grant.
   Verify refusal for a missing signature, an insufficient replay LSN and a cut taken after revocation.
   Never reissue a command on a recovery target to repair absent evidence.
5. Use `rehearse` in section 4. Interrupt and restart it with the same pin and image. After the second
   deletion's home is sealed, commit that different synthetic deletion through the original isolated producer
   and retain its real native Auth progress on the independent tail. Keep serving disabled. Observe the live
   enrollment and resume from the saved cursor. Use a surviving, isolated Auth source capable of recording the
   second continuation. A frozen copy without that continuation must remain pending.
6. Use `prove` with the signed exercise seal in section 5. It checks both account closures, verifies the first
   ordinal is above its recorded backup watermark and within its finite cut, and requires the second ordinal
   beyond its own finite cut. It cannot create an admission. Keep the exercise isolated for disposal.

## 2. Give every restored database a new incarnation

Use the [operator stamp](../../services/kernel/scripts/restore/stamp.sql) once for each materialization,
after promotion and before PostgreSQL restarts. Run as that database's owner through
[psql](https://www.postgresql.org/docs/current/app-psql.html) with `-X --set=ON_ERROR_STOP=1` and the selected
operator connection. Reserve `restore_operations` for these receipts. Refuse conflicting ownership or shape.
Capture the returned values off-image and reconnect to verify them. Keep the same stamp across command restarts.
A replacement gets a new stamp. A surviving source must also have its own independently inventoried stamp.
Use a restricted, independently recovered Auth copy or an authorized isolated survivor for the native tail.

| Isolated database | Owner setup after stamp | Command connection |
| --- | --- | --- |
| Restored Auth | [auth.sql](../../services/kernel/scripts/restore/auth.sql) | `RESTORE_AUTH_URL` |
| Independent native Auth tail | Grant restricted read access to the stamp and original erasure rows | `RESTORE_TAIL_URL` |
| Platform | [receiving.sql](../../services/kernel/scripts/restore/receiving.sql) | `RESTORE_PLATFORM_URL` |
| Main | [receiving.sql](../../services/kernel/scripts/restore/receiving.sql) | `RESTORE_MAIN_URL` |

Use explicit PostgreSQL URLs without `options`. Apply the release's matching application schemas first.
Both Access installations require the shared migrations. Only the database owner can install their isolated
receiving controls. Keep ordinary roles out of their operator schema. The tail and capture connections use
read-only transactions. Readers require access to PostgreSQL [control information](https://www.postgresql.org/docs/current/functions-info.html)
including `pg_control_system()` and `pg_control_checkpoint()`. Check `fsync`, `full_page_writes` and
`synchronous_commit` are on for Platform and Main, and Main has 1–256 prepared transaction slots.

The [database owner adapter](../../services/auth/src/restore-database.ts) checks database name, system identifier,
promotion timeline, prior and fresh incarnation and the independently required committed tail on each image.
For replayed images the stamp records [the last replay LSN](https://www.postgresql.org/docs/current/functions-admin.html).
It must cover the required boundary and match any still-visible replay observation. A normal restart can clear
that observation. Local writes after promotion cannot establish the original WAL tail. Only a signed survivor on
the original timeline can use its flush LSN. Ops verifies the archive chain, branch ancestry, isolation, old writers
and latest committed boundaries before signing. The application cannot infer those facts from PostgreSQL alone.

### Prepare the trusted records

Use separate recovery and custody Ed25519 trust roots, provisioned independently of the evidence directory
as PEM public keys in `RESTORE_RECOVERY_PUBLIC_KEY_FILE` and `RESTORE_CUSTODY_PUBLIC_KEY_FILE`. Keep all
signing keys outside the command. Supply `RESTORE_PLAN_SHA256` independently as the lowercase SHA-256 of
the exact `plan.json` bytes. Each signed document is a regular UTF-8 JSON file up to 64 KiB. Append `.sig`
to its full name for its raw 64-byte [detached signature](https://nodejs.org/api/crypto.html#cryptoverifyalgorithm-data-key-signature-callback)
over those unchanged bytes. Write complete files atomically. The command never signs its own observations.

The [record types and validation](../../services/kernel/scripts/restore/evidence.ts) define the wire format.
Retain the actual reports named by each nonzero, lowercase SHA-256 digest. An owner signs only after verifying
the referenced records, including receiver identity and the result of each probe. A digest alone cannot identify
who collected the evidence. Supply the following records only for the selected operation.

| File and signer | Required binding |
| --- | --- |
| `plan.json`, recovery | `rezics.restore/v1` with four [PostgreSQL images](../../services/auth/src/restore-database.ts), isolation, writer fence, owner installation, proof inventory and backup custody digests. Production uses `revocations.kind=ledger` with the independently reconciled revocation inventory digest. A drill uses the complete exercise object. |
| `custody/<accountId>.json`, custody | `rezics.restore-custody/v1` with plan digest, current cut ID, exact Access obligation including ordinal, original receipt, floor and PostgreSQL timestamp text, Platform control revision and physical, receiving and external custody record digests. |
| `mail/<hash>.json`, custody | `rezics.restore-mail/v1` with plan digest, exact account ID, delivery ID and kind, state `erased` and receiver receipt digest. The filename hash covers UTF-8 `JSON.stringify([accountId,deliveryId,kind])`. |
| `participants/<accountId>.json`, custody | `rezics.restore-participants/v1` with the signed custody file's SHA-256, Main revision as a decimal string and outcomes with receipt digests for all [fixed participants](../../services/kernel/src/access/contract/erasure.ts) plus `main-shared-history`. Both local History proofs are mandatory. |
| `seal.json`, recovery | `rezics.restore-seal/v1` under the final freeze described in section 5. |

The Auth target and tail must name the same database, source cluster, source timeline, archive lineage and
committed boundary with distinct incarnations. Use canonical PostgreSQL LSN text, versioned inventory locators
and the actual prior stamp or JSON null. Do not use an image-local checklist as an independent record.
Keep private account locators, backup metadata, proofs and keys out of Git and application logs.

## 3. Invalidate proofs before any issuer or verifier serves

Rotate the **Access proof-signing key**, including every trusted composition's proof/reference sealing ring.
Installed Access references use HMAC-SHA-256 through
[`KeyRing`, `seal` and `unseal`](../../services/kernel/src/tokens/seal.ts), with `referenceKeys` supplied to
[`createRegistrationProofBindings`](../../services/kernel/src/access/registration-proof.ts) and other capability
factories. Supply a fresh random key of at least 32 bytes, choose its active ID (0–255), and remove every pre-restore
proof key from every verifier's accepted ring. Selecting a new active key while retaining the old verification
keys still accepts old proofs. Recreate all affected instances and caches under the closed gate; fence old instances
and secret versions so they cannot rejoin. `KERNEL_SESSION_KEYS` configures the server's token ring, but does not
prove that separately injected `referenceKeys` were replaced. Inventory and rotate those compositions explicitly.

There is no global Access proof-key rotation CLI or production secret-distribution operation here. If any minting
or verification composition cannot be identified and replaced, stop. Do not erase `KERNEL_RECEIPT_KEYS`: those are
separate permanent receipt-lookup keys needed to recover original obligations, retained until receipts are re-keyed.
Auth's ES256 `signing: { activeKid, privateKeys }` is also separate; ordinary Auth JWKS rollover retaining old keys
does not perform Access proof invalidation. Preserve Auth's owner rules and current account fences.

In isolated verification, require a saved pre-restore Access proof to fail at every affected verifier and a newly
minted proof to verify cryptographically while still obeying current authority. Retain both test reports for the signed seal.
Missing fixtures or an unexercised verifier keep traffic closed.

## 4. Replay post-backup erasures and close the live tail

Use the permanent Access erasure ledger through the independently recovered latest boundary. Replay **every erasure
committed after each backup point before traffic**, and revisit earlier obligations whose bytes/completion markers
the image reintroduced. Preserve original route/account/version/T, captured floor, applicability and first consent
due time. Never resurrect an account, reuse its ID, reset an obligation or restart the original 310-second delay.

Run one [isolated operator](../../services/kernel/scripts/restore/command.ts) at a time under the verified writer fence.
Commands report JSON without account locators or connection details. A batch accepts 1–100,000 bounded turns,
defaulting to one. Exit code 2 means pending. Exit code 1 means the operation failed closed. A successful preflight,
capture, status read, replay batch or exercise gives no permission to serve.

```sh
bun run --cwd services/kernel scripts/restore.ts verify
bun run --cwd services/kernel scripts/restore.ts replay 100
bun run --cwd services/kernel scripts/restore.ts status
```

Use `rehearse 100` for an exercise plan. Repeat until `awaiting-freeze`.
Observe the original cut ID, partition and ordinal checkpoint, Main lifecycle cursor, verified and live counts
and pending queues. No command starts a server, workflow executor, queue worker or delivery agent.

1. Preflight verifies signatures, WAL and image identities. Settle prepared writes and accepted decisions
   through the [original Main recovery port](../../services/kernel/src/access/main-recovery.ts). An unresolved
   decision stops lifecycle replay. The operator enables receipt delivery on Platform before progressing Main.
2. Auth closes its Kind consent frontier and uses the permanent Access ledger. The scheduler visits all
   4,096 homes with up to 48 original obligations per Source page, alternating with existing native pages.
   The independent Auth tail supplies actual acceptance, discharge, native cursor and first consent evidence.
   A missing continuation remains pending. A post-cut append requires the original locked live enrollment,
   matching source fence, consumed ordinal and a fresh verification. A sealed page alone cannot prove closure.
3. Use the actual stored tuple, cut and revision when preparing custody records. The operator installs
   receiving controls on the current stamped images and replays the native Auth engine. Only its private
   producer may publish completion. Main consumes the same original tombstone through its lifecycle feed
   and verifies the Platform Auth closure against Main's own current binding. Each control revision belongs
   to one store.
4. The [participant scheduler](../../services/kernel/scripts/restore/participants.ts) rotates indexed owner
   keys and advances available native Access, Library, Commerce, Semantic, Search, Imports and History pages.
   Only mutable replay opens one schedule-preserving work client per store. It binds the native Work and
   History execution ports before a cleanup operation can record a durable intent. It installs each store's
   native History registry and alternates the Platform erasure step with Main's due work, enrolling
   families, advancing supported original consumers and checking the separate History acknowledgement.
   Account copies, Library resources and Semantic links each receive a separate turn. Imports checks
   its current family certificate and the dispositions of previous SDK deliveries.
   For frozen collection cleanup supply the isolated worker's `RESTORE_ROUTE_KEY`, `RESTORE_SESSION_KEYS`,
   `RESTORE_AUTH_ISSUER`, `RESTORE_AUTH_AUDIENCE` and `RESTORE_AUTH_JWKS_URL`. The worker loads only
   these deployment settings and the receipt ring for collection work. Set `RESTORE_RATING_COUNTER_SECRET`
   from the isolated installation to advance admitted Rating deliveries, terminal dispatch and erasure
   on separate turns. Without it the scheduler cannot advance those pages. Outstanding Rating evidence
   still blocks promotion. Frozen verification never starts these services. Block production egress throughout recovery.
   The scheduler reads Main's
   nine-owner evidence, including its effects frontier, late items, retentions and resolutions. It requires
   separate Platform Access, Auth and local History and re-locks native family coverage. Provide the signed
   participant record only after the owners confirm this image's custody.
5. Some operations still need an original producer outside this command. Workflow-only Community,
   Content and Delivery work, held SDK consumers, Search engine copies, vendor erasure and missing
   History coverage require their real owner's isolated recovery operation. Do not launch ordinary executors
   to force progress. Missing owner ports, unsupported retirement, pending effects, absent signed proofs,
   retained rows without resolution or unfinished local acknowledgements keep the target isolated. Never fill
   those gaps with a fabricated ACK, a cleared cursor, an empty page or a restored completion marker.

### Verify the restored Subject census

For a restored Kernel, stop writers on the isolated target after native erasure replay. Run
`bun run --cwd services/kernel search subject-census` against that database. Follow
[Search census recovery](../../services/kernel/src/search/discovery-index.md#restoring-an-imported-subject-census)
for confirmed drift, then verify a clean audit before starting isolated Search publication. A repaired count alone
cannot establish native identity, erasure, replay or current disclosure.

## 5. Verify, release or recover

Freeze every remaining mutation source, including isolated producers, while keeping live enrollment installed.
Hold this freeze through verification and cutover. Retain the writer exclusion and the deployment's single-operator
lease externally. The recovery signer verifies all of the following against independent records before issuing
the final seal.

- Each database has the expected image/lineage, latest required WAL boundary and newly read-back incarnation.
- Every old proof key and old executor is excluded; stale proofs fail and fresh proofs retain current fence checks.
- Every relevant erasure through the recovered boundary has replayed in this image, including reintroduced payload;
  original native evidence and consent timing agree. Erased accounts cannot authenticate or disclose personal data,
  late retries cannot revive them, and unrelated living accounts retain their data.
- Required native, receiving and external cleanup has completed, and live Source enrollment prevents a deletion
  racing release. Record outstanding isolated backup expiry separately; it never permits serving restored payload.
- The actual deployment gates admit only this recovered generation and keep old replicas/writers fenced.

Bind `seal.json` to `planDigest`, `cutId` and the exact `freezeRequest` UUID from `awaiting-freeze`.
Returning to replay retires that UUID even when the cut and all database identities stay unchanged.
Include integer Unix milliseconds `issuedAt` and `expiresAt`
inside the guaranteed freeze interval. Include report digests `freeze`, `oldWritersExcluded`,
`retiredProofsRejected`, `replacementProofsVerified`, `erasureProbes`, `livingAccountProbe`,
`replicaInventory`, `subjectCensus`, `liveCopyLineage` and `deploymentGate`. Exercises also bind the two
specific IDs as `exercise.afterBackup` and `exercise.duringReplay`.

For a drill, repeat `bun run --cwd services/kernel scripts/restore.ts prove 100` until `rehearsed`.
For production only, use the following command under the same uninterrupted freeze.

```sh
bun run --cwd services/kernel scripts/restore.ts admit 100
```

Each batch rechecks the signed seal, resumes its fixed home sweep and then revisits every staged account by
native obligation ID. It rereads the current source, custody evidence, Main revision and native outcomes.
A different seal starts a new sweep. A return to mutable replay invalidates the partial seal. A lost freeze,
a new deletion, a late copy, a changed receipt or expiry requires renewed reconciliation and fresh evidence.
Do not reuse a signed freeze after its guarantees have lapsed. A failed or unknown result keeps traffic closed.

Only `admitted` after the final atomic write and readback permits deployment review. After a lost reply,
use `status` on the same isolated images. Compare the returned `admission` with the independently verified
seal file's SHA-256. Supply this exact value as `AUTH_RESTORE_ADMISSION` to the new Auth service through
the deployment controller. Remove any old `AUTH_RECEIVING_INCARNATION` pin. Give its non-owner role
only schema usage and SELECT on the Auth incarnation
and run receipts, plus the control-function execution privileges above. Keep the operator's write privileges
private. The [startup gate](../../services/auth/src/restore-release.ts) verifies the actual server and
promotion timeline, latest declared generation, stamp, cut and pending queues before constructing an issuer.
A copied stamp and an old pin cannot release a subsequent promotion. The deployment owner must keep every
unmarked restore isolated before it is stamped and must enforce the same release for Platform, Main and
background work. The command never opens traffic, distributes keys or changes hosting controls.

On a crash, resume the same isolated image, incarnation and durable replay checkpoints. On wrong lineage, missing
WAL, mismatched immutable evidence or failed cleanup, quarantine that image and recover again from verified inputs.
Rollback may return traffic only to an independently current deployment that already enforces every committed
erasure and the new proof-key boundary. Otherwise remain offline. Never roll back to an old snapshot/key set,
clear permanent fences or lower an epoch to regain availability. A replacement restore repeats this procedure.
