# Recovery operations

Run on a trusted Docker host with PostgreSQL 19 and restic. Run the database jobs on B and journal
jobs on A. Install postgres as /usr/local/sbin/rezics-postgres-recovery, offsite as
/usr/local/sbin/rezics-offsite and rehearse as /usr/local/sbin/rezics-rehearse. Use owner-only scripts,
an owner-only /etc/rezics-recovery/offsite.env, and the matching units in /etc/systemd/system.
Install the template and the check timer on both. Supply RESTIC_REPOSITORY, RESTIC_PASSWORD and the
object storage environment in that file. Use distinct private repositories, credentials and recovery
passwords. Keep recovery material separately under operator custody and verify independent access.
Initialize each new repository once. Do not log environment files or raw failed database queries.

On B add a local peer rule for the OS postgres user and replication to the cluster's HBA file.
Leave TCP replication closed. The PostgreSQL volume at /var/lib/postgresql contains a sibling
recovery directory outside PGDATA. Run the following with the backup owner.

```sh
rezics-postgres-recovery prepare
systemctl enable --now rezics-wal.service
rezics-postgres-recovery verify
systemctl start rezics-basebackup.service
systemctl start rezics-offsite@database.service
systemctl enable --now rezics-basebackup.timer rezics-offsite@database.timer rezics-offsite@check.timer
```

The physical slot has a bounded retention budget. Monitor slot loss, receiver lag, unsuccessful units,
disk usage and the newest verified offsite snapshot. On slot loss establish a new base and WAL chain.
The receiver flushes WAL as it arrives. Every fifteen minutes capture a closed segment and a verified
base in the database repository. The daily full backup is independent of per-database logical dumps.
Prune local closed WAL only after a successful upload and recent verified base. Set protected retention
and delete authorization independently in object storage. These timers never prune the offsite history.

On A, run and enable rezics-offsite@journal.service and its timer, and enable the check timer.
The journal snapshot every five minutes is an additional recovery copy. It cannot guarantee zero
loss on a host failure between copies. Keep current signed receipts through every database restore.
If continuity is uncertain, keep Sync closed and reconcile the surviving authoritative journal before
allowing reads. Never rewind the journal with the database. Follow [Vault recovery](../../../services/vault/README.md#backup-erasure-and-recovery).

## Rehearsal

Create a named PostgreSQL restore point after a successful base backup. Run the database offsite
service and retain the matching snapshot ID before a subsequent base can replace the selection.
Run these on the respective hosts, passing kernel as the last argument only for a pre-split snapshot.

```sh
rezics-rehearse database REZICS_POINT SNAPSHOT_ID platform
rezics-rehearse journal
```

The drill verifies downloaded data, the PostgreSQL manifest and WAL replay to that exact marker in a
networkless temporary server. Validate the account, authority and Vault relations there. A journal drill
downloads its own independently verified copy. Production recovery requires a separate operator decision.
Restore into new storage, preserve original data, fence writers and sessions, reconcile account lifecycles
and erasures, qualify admission and recovery, and move the service endpoints only after verification.
