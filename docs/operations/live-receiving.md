# Provision Auth receiving custody on Platform and Main

Use this procedure only on an independently identified, running installation or during its planned
first setup. [Database recovery](database-restore.md) owns a restored image until admission. A new
promotion, changed identity, unproved lineage or missing writer fence requires isolation and recovery.

The [operator](../../services/kernel/scripts/live-receiving.ts) installs controls and independently
attested custody. The original native publishers retain responsibility for history, closure and
acknowledgement. There is no service endpoint for these operator actions. A successful command cannot
open traffic, activate a product, send mail or replace provider evidence. Keep ordinary workers and
service roles outside the owner credentials, signing keys and private evidence directory.

## Establish the three identities

1. Have each database owner confirm the actual server, database, checkpoint timeline and installation
   against independent inventory. Keep the writer fence effective through provisioning. Stop if any
   replica, restored copy or old deployment could still write under this identity. Use the release's
   native migrations first. Keep all output private.
2. For the **first** installation of a fresh Auth database, arrange a maintenance window with the
   deployment owner. Run [live-auth.sql](../../services/kernel/scripts/restore/live-auth.sql) as its
   database owner. Save the returned identity only after commit. Give the non-owner Auth service the
   separate deployment pin `AUTH_RECEIVING_INCARNATION` equal to this UUID. Once installed, a missing
   pin will close startup. If a reply is lost, reread the singleton in
   `receiving_operations.installation` as the owner. Never overwrite the identity or repeat bootstrap.
3. On a previously admitted Auth restore, retain the existing `AUTH_RESTORE_ADMISSION` pin and its
   original installation, writer fence and stamped incarnation. Omit `AUTH_RECEIVING_INCARNATION`.
   A fresh installation marker carried in a backup cannot release a restored environment.
4. For each **new, unmarked** Access database, run
   [live-access.sql](../../services/kernel/scripts/restore/live-access.sql) as the database owner,
   then [receiving.sql](../../services/kernel/scripts/restore/receiving.sql). Keep the returned
   identity for each database. For an existing installation verify the private
   `restore_operations.incarnation` singleton and the existing receiver tables. Never run
   `stamp.sql` during ordinary provisioning. It rotates the image identity during isolated recovery.
5. Keep the Access private schema and all four tables owned only by their database owner. The command
   requires separate direct database-owner connections. Do not grant owner membership, impersonation
   or installation rights to the application. The Auth command connection must be a separate read-only
   inspector. The command rejects an Auth owner or writable source credentials.

### Minimum Auth reads

Grant the Auth service and inspector usage and SELECT only on the private installation schema and
table. On an admitted restore these private reads use `restore_operations.incarnation` and
`restore_operations.auth_run`. Permit both roles to execute `pg_control_system()` and
`pg_control_checkpoint()`. Retain execution of `pg_is_in_recovery()` and
`pg_last_wal_replay_lsn()`. The Access database owners need these functions too.
Restrict these permissions to the selected roles. The operator runs the inspector with
`default_transaction_read_only=on`. Refuse public-schema CREATE and source table ownership, writes,
row filtering or grants that allow the inspector to delegate private authority.

For the inspector also permit usage of `public` and SELECT on the following Auth metadata.
Keep all access to live account contents and secrets out of this role.

| Table | Required read |
| --- | --- |
| `auth_restore_generation` | Installation declarations and inventory |
| `auth_restore_live_generation`, `auth_restore_live_work` | Admission evidence on a previously restored database |
| `auth_restore_replay` | `generation, obligation_id` |
| `auth_copy_coverage` | `singleton, version, native_covered` |
| `auth_receiving_work` | `obligation_id, control_revision, binding, restore_generation, native_xid` |
| `auth_erasure` | `id, account_id, version, kernel_version, kernel_at, barrier, source_receipt_id, source_continuation_id, source_workflow_id, source_accepted_at, source_discharged_at, source_published_at, source_route, original_native_id, native_role_version, native_phase_version, phase, user_deleted_at, native_completed_at` |

## Verify an independently authorized plan

Use the released Kernel environment and its matching offline Reylo analyses. Supply purpose-specific
values through the operator environment outside the checkout. Keep the credentials, file paths and
nonpublic evidence out of arguments and logs. Route only to the identified databases, with no pooled
role switching or failover during a run.

| Input | Meaning |
| --- | --- |
| `LIVE_RECEIVING_AUTH_READER_URL` | Restricted Auth inspector |
| `LIVE_RECEIVING_PLATFORM_OWNER_URL`, `LIVE_RECEIVING_MAIN_OWNER_URL` | The respective Access database owners |
| `LIVE_RECEIVING_RECOVERY_PUBLIC_KEY_FILE` | Independently trusted recovery authority's Ed25519 public key in PEM SPKI format |
| `LIVE_RECEIVING_CUSTODY_PUBLIC_KEY_FILE` | Distinct independently trusted custody authority's Ed25519 public key in PEM SPKI format |
| `LIVE_RECEIVING_PLAN_FILE`, `LIVE_RECEIVING_PLAN_SHA256` | Signed plan and its separately delivered lowercase SHA-256 pin |

The recovery authority must verify the actual installation and fencing evidence before signing the
[LivePlan](../../services/kernel/scripts/restore/live-evidence.ts). Both signed documents use canonical
JSON encoded as UTF-8 with no trailing newline and a detached raw 64-byte Ed25519 signature in the file
with `.sig` appended. Each signed document must fit in 64 KiB. The implementation uses
[`canonicalize`](../../services/kernel/scripts/restore/live-evidence.ts) to verify the exact bytes.
No command generates trust roots or signs observations. Without both authorized roots, independent
evidence and a valid pin, leave the installation unprovisioned.

- Set `format` to `rezics.live-receiving/v1`. Supply `issuedAt` and `expiresAt` as absolute Unix
  milliseconds and `firstPartition` through `lastPartition` as the inclusive authorized range in 0–4095.
- Each of `auth`, `platform` and `main` names the exact `database`, decimal-string `systemIdentifier`,
  integer `timeline` and lower-case v4 UUID `incarnation`. All three identities must be distinct.
  Include `auth.admission` with JSON null for first installation or the approved restore seal digest.
- Supply `ownerInstallation` and `writerFence` as nonzero lowercase SHA-256 digests of the independent
  installation and exclusive-writer evidence. Both stores must use exactly the same Auth identity and
  these same digests. Renewing an expired plan cannot change an already provisioned control.

Run from the checkout root. Select one authorized partition explicitly for each installation.
The example uses partition 7.

```sh
bun run --cwd services/kernel scripts/live-receiving.ts verify
bun run --cwd services/kernel scripts/live-receiving.ts install 7
bun run --cwd services/kernel scripts/live-receiving.ts status 7
```

`verify` compares the connected servers with the signed inventory. `install` advances at most one
bounded Source page per store, commits the initial quarantine, then installs the same Auth identity
under each store's own Source generation, epoch, owner and control revision. No account or custody
receipt is needed at this stage. Repeat a pending installation on the same home. Keep the next
partition in the private operator record and advance only after `controls-installed`. Provision all
required homes. Existing active controls cannot be replaced by this command.

## Install a single original's custody

1. Verify existing Main enrollment and its ordinary authenticated closure worker before provisioning an
   original. Allow ordinary Auth to register work and commit native consumption against the original deletion.
   Main must have the matching lifecycle projection, local receiving obligation and authenticated
   [transfer](../../services/kernel/src/access/main-auth-closure-dispatch.ts) of that same
   `native-consumed` phase from Platform. No receiving seal is required yet.
2. Set `LIVE_RECEIVING_ACCOUNT_ID` to the original account UUID and `LIVE_RECEIVING_OBSERVATION_FILE`
   to a new private file outside the checkout. Run
   `bun run --cwd services/kernel scripts/live-receiving.ts capture`. The command writes only a
   mode-0600 observation. It checks both native consumers, Auth's current completed native transaction,
   the exact deletion time and authentication floor. The observation includes the plan digest, both
   controls, the full Platform obligation, Main's independent ordinal, and original continuation and
   native obligation IDs. Treat these records as sensitive.
3. The independent custody authority must compare that observation to its own physical, receiving and
   [external copy evidence](../../services/auth/src/external-custody-contract.md). Keep the original
   fields unchanged and add `format` equal to `rezics.live-custody/v1`, plus `physicalClosure`,
   `receivingClosure` and `externalClosure` as nonzero lowercase SHA-256 digests of the verified reports.
   Canonicalize and sign the complete record. Retain the reports, signatures and plan under independent
   custody. If the vendor or any owner cannot substantiate a report, leave the obligation pending.
4. Set `LIVE_RECEIVING_CUSTODY_FILE` to the signed document and run
   `bun run --cwd services/kernel scripts/live-receiving.ts custody`. The signed account selects the
   original. The command rereads all native evidence. It records the same two installation closure
   digests on Main first and Platform second under their independently locked current controls.
5. `custody-installed` confirms only those receipts. Auth's producer must still prove actual copy
   cleanup, consent and local History and publish the current receipt. Main must consume the matching
   authenticated closure under its own fence. Check each native acknowledgement and late-copy queue
   separately before accepting erasure completion.

Exit 2 indicates missing work or evidence. Exit 1 indicates rejection or a failed operation. Stop on
changed identity, credentials, unresolved ownership or conflicting evidence. After a lost reply or a
partial commit, retry the same valid signed record. An expired plan needs fresh authorization and
a new capture and signature. Never reset a revision or manually fill a receipt to continue.
