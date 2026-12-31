# Self-hosting Vault sync

[Vault behavior](../../docs/capabilities/vault.md) · [Wire types](../../packages/vault/src/protocol.ts) · [Account setup](identity.md)

Run one API process against a dedicated PostgreSQL 15+ database and a separate durable POSIX volume.
Compose initializes PostgreSQL 19 in a fresh `database19` volume under `/var/lib/postgresql`.
Use a fresh database for this preview. Revisions reference independently stored encrypted
attachment chunks. Earlier preview database dumps use a different schema. Keep them with the matching
service version and keep independent encrypted client exports.
The Compose example binds the API to loopback and keeps the database private. The service uses a session
advisory lock, so connect directly to PostgreSQL or through a session pooler.

## First start

Register the account provider and configure a TLS reverse proxy. Forward the entire API origin to
`127.0.0.1:8080`, including the login callback. Pass `Authorization`, `X-Vault-Device` `X-Vault-Proof`, `X-Vault-Installation` and `X-Vault-Session-Proof` through,
disable buffering for `GET /v1/events`, and allow idle connections for at least 30 seconds.
Exclude credentials, request bodies and query strings from logs. Limit unauthenticated login traffic
at the proxy and align its request size limit with the largest encrypted batch or sharing request.
Allow at least 350 KiB for a single encoded attachment chunk.

Keep the following settings in a private environment file outside the image and repository. For local
development use the primary checkout's `.temp/.vault/vault.env`. Generate separate random database passwords
and use URL-safe characters for `VAULT_DB_PASSWORD`. Select one [account configuration](identity.md).
The following example uses a confidential OpenID Connect client and independent profiles.
Leave hosted custody keys unset. The [hosted service](identity.md#profile-authority) additionally
requires both protected wrapping keys and the REZICS Account access controls.

```dotenv
POSTGRES_PASSWORD=
VAULT_DB_PASSWORD=
VAULT_ORIGINS=https://vault.example.org
VAULT_ISSUER=https://accounts.example.org
VAULT_CLIENT_ID=
VAULT_CLIENT_SECRET=
VAULT_REDIRECT_URI=https://sync.example.org/v1/login/callback
```

`VAULT_ORIGINS` accepts a comma-separated list of exact client origins, including any trusted app or
extension origin. Omit it for same-origin use. Serve the client separately and connect it to the API origin.

From the repository root, point `VAULT_ENV` at the private file and run the following commands.

```sh
vault_compose() {
  docker compose --env-file "$VAULT_ENV" -f services/vault/compose.yaml "$@"
}
vault_compose up --build -d
vault_compose ps
curl --fail http://127.0.0.1:8080/health
```

For a direct Bun deployment install workspace dependencies from the root lockfile, supply
`DATABASE_URL`, an existing private `VAULT_JOURNAL` directory, and the account and origin settings.
Run `bun services/vault/src/server.ts`. The default listener is `127.0.0.1:8080`. Set `VAULT_HOST` and
`PORT` to change the bind address. Compose binds all interfaces inside the container and publishes
only to host loopback. The database role must own the schema. On startup the service provisions the tables and reconciles destruction before opening HTTP.

## Hand over the writer

Remove the current process from proxy traffic, send SIGTERM or SIGINT and wait for a clean exit
before starting its replacement against the same database and journal. The service stops accepting
requests and closes event streams. It lets admitted writes and active alert deliveries finish
before releasing the journal's advisory lock and closing the remaining database connections.
Queued notices stay in the database for the next dispatcher. Compose allows two minutes to stop.
Increase `stop_grace_period` if the largest accepted upload or transaction needs longer.

A forced stop can interrupt a reply or a transaction. Keep the original journal attached and let
startup reconcile erasures. Check `/health` on the replacement before routing traffic. Health checks
the database. For [hosted sync](identity.md#rezics-account), also verify Access independently
before admitting devices.

## Sync and access

Authenticated requests use a bearer session and its bound UUID in `X-Vault-Device`.
Each installation pins its P-256 public key at pairing. Signed requests include the token digest,
device, method, path, query, body digest, timestamp and one-use nonce. Keep device and server clocks
within two minutes. Each retry uses a fresh proof. A stream authenticates once on open and rechecks
revocation on each heartbeat. Data mutations
require a profile signature in `X-Vault-Proof`. Preserve the exact request path, query and JSON field
order through the proxy. The owner grants
a recipient an item or a vault using a signed membership and a complete set of key envelopes at the
expected head and access epoch. Current-only sharing includes all conflicting heads and later revisions.
History sharing includes every surviving revision. Replacing a grant replaces that scope's envelopes.
An overlapping grant retains its own access.

Update the service before distributing new clients. A paired device uses `GET /v1/sync` for the
profile, visible vault directories and devices in one request. Independent pairing reads `/v1/profile`. Hosted account pairing
uses `POST /v1/login/managed`. Publishing a new vault refreshes `/v1/vaults`.

A single edit uses `POST /v1/vaults/{id}/commits` and returns `{ id, seq, recorded }`.
For 2 to 32 ordered batches in one vault,
`POST /v1/vaults/{id}/push` accepts `{ epoch, batches }` and returns `{ receipts }` with one
such receipt per batch in request order. Clients aim for 256 KiB per group and send larger
operations individually. One transaction holds the vault lock, checks each batch against
the preceding edits and emits a change hint after commit. Every new batch has its own
sequence, timestamp and audit entry. A rejected group leaves no partial writes. The client
can then retry the affected group individually to identify a refused batch.

For a fresh insert, `recorded` is the UTC timestamp from PostgreSQL. A client can append its own
submission directly when the receipt matches its operation and follows the local cursor. Pull
any gap before updating local storage. The client retries a batch using its original identity,
ciphertext, timestamp and parent links. Key envelopes can change with membership. A matching
retry returns its original sequence and `recorded: null`. Only a history read can establish the
original device and current visibility. Never reconstruct a retried commit from the draft.

For an attachment, the writer stages encrypted 256 KiB parts before submitting the batch.
`GET /v1/vaults/{id}/objects/{revision}?item={item}&batch={batch}` returns the writer's available
`[position, checksum]` pairs. An already accepted operation by that writer returns
`{ accepted: true }` so it can skip uploading the parts again. Retry the commit in either case
to verify its exact digest and obtain the receipt. A signed `PUT /v1/vaults/{id}/objects/{revision}/{position}`
carries `{ item, parts, data }` for one missing part. Positions start at zero. Each checksum
is SHA-256 over the UTF-8 bytes of the canonical base64 data. Only a complete, ordered match
against the revision's `chunks` list can be committed. A failed group leaves its parts private for retry.
Revoking the last applicable write grant removes outstanding uploads.

The first revision of a file version uses its revision ID as `fileVersion`. To reuse the bytes,
send the same version and checksums as a directly readable parent of the same item. These edits
skip staging. History pages include both fields. A `GET` at the part URL returns `{ data }` only when the
requester has a live key envelope for that exact committed revision. The same rule applies
to historical, item-only and emergency grants. PostgreSQL stores the encrypted parts and
their upload state alongside the history. Include both tables in database backups.

An operation that republishes old contents carries a signed `review` with the access epoch,
a digest covering all recipients and their keys, and an optional whole-vault sequence. Verify
the complete set of affected heads under the write lock after checking idempotency. A failed
precondition (412) keeps this operation and its descendants in private recovery. Never add new
envelopes to a reviewed batch.

Refresh the directory on an epoch conflict (409). With a current epoch, an unavailable parent
or restore source is an access refusal (403). Keep those drafts private and continue independent uploads.
Read pages through their returned cursor, including empty pages. Each page contains at most
64 visible commits and targets 2 MiB of encoded data for this reader. The cursor skips gaps
in visibility, including any trailing hidden commits. The first visible
commit always fits intact, even above that target. A changed epoch
requires fetching the directory and rescanning from zero. Event stream hints trigger another pull and can be
lost during disconnection. The stream starts with a change hint, sends a heartbeat every ten seconds
and closes after a minute. Clients reconnect after 25 seconds of silence and poll independently.
Owners can inspect `GET /v1/vaults/{id}/audit?after=0` and continue using `next`.

### Expiring unfinished uploads

After listening, one worker takes a seven-day inactivity cutoff from PostgreSQL. It selects the
oldest eligible row via `vault_staged_objects`, locks that vault and rechecks the upload against
the same cutoff. A completed upload has no timestamp. A new part refreshes the timestamp. Either
change excludes the object from the sweep. A local writer can resume with the remaining parts.

Each transaction visits one object and deletes up to 32 parts in descending primary-key order,
at most 32 × (256 KiB + 28 bytes) of stored part data. It deletes the parent only when empty.
The lock timeout is 500 ms and the statement timeout is five seconds. Each successful page yields
for 10 ms. Failure retries after 30 seconds. An empty seek schedules the next sweep in an hour.
On restart, the worker takes a fresh cutoff and continues from the remaining objects and parts.

Use `VAULT_TEST_DATABASE_URL` for the [temporary PostgreSQL fixture](tests/upload-expiry.test.ts).
For qualification vary the expired object count and parts per object independently. Race publication
and a new part against cleanup, interrupt the worker and repeat a claim. Check committed bytes and
record time to first response, longest transaction, oldest remaining upload and drain rate.

## Backup, erasure and recovery

Hosted database snapshots include encrypted managed content and signing seeds and release records.
Preserve the [two corresponding secrets](identity.md#profile-authority) separately. A database dump
alone cannot restore account recovery. Self-hosted independent profiles have no managed records.

Back up PostgreSQL and the independent `erasures` volume under separate custody. Protect both from
unauthorized reads, changes and rollback. The journal contains the installation identifier and signed
destruction receipts. Each erasure is recorded there before the database transaction commits.
Keep the journal current across database restores. A local Compose volume alone cannot survive loss of
the host. Arrange synchronous durable storage and an independently protected copy to meet the deployment's
recovery requirements. Never roll both stores back together. The server cannot detect matching stale copies.

An owner can erase a superseded revision, a whole item or a vault. SQL removes affected ciphertext,
unreferenced attachment chunks, pending uploads and key envelopes, retaining tombstones and audit metadata.
PostgreSQL backups, WAL and storage snapshots
can retain old bytes until retired under the operator's retention policy. A previously downloaded or
exported copy remains outside the service's control.

### Emergency notifications

Owner alerts appear in Vault on sync. For notifications when the app is closed, optionally configure
`VAULT_ALERT_URL` with an operator-controlled HTTPS endpoint and `VAULT_ALERT_SECRET` with a dedicated
random 32-byte base64url secret. Never reuse the pairing secret. Leave both empty to disable.
The relay must authenticate the bearer secret, map the account subject to a verified destination
and deduplicate by the `Idempotency-Key` header. The POST body contains only the event ID, owner's
account subject, event kind, role and UTC deadline. Treat those identifiers as private.

A request queues a notice immediately and a reminder 24 hours before the deadline. Claim and reset
replace pending notices. Denial, cancellation and revocation remove unsent alerts. Delivery already
in progress may finish. Return 2xx after accepting delivery. Failures retry after 30 seconds with
exponential backoff up to 32 minutes. The relay cannot approve or refuse access. Direct recipients
to open Vault and never ask for codes. Rehearse mail or push delivery before relying on it.

### Create a database backup

Use the deployment's managed PostgreSQL backup system or run the [backup command](scripts/backup.sh)
from a Linux host with an existing private directory on protected storage. Run it under the operator's
scheduler at the chosen interval. For Compose, keep `VAULT_ENV` set as above. For direct PostgreSQL,
set `PGDATABASE` to the database name and configure libpq with `PGHOST`, `PGUSER` and `PGPASSFILE`.
Use PostgreSQL client tools compatible with the server.

```sh
services/vault/scripts/backup.sh compose "$BACKUP_DIRECTORY"
# Direct PostgreSQL
services/vault/scripts/backup.sh postgres "$BACKUP_DIRECTORY"
```

Each invocation creates a distinct private directory and prints its path on success. The command
excludes sessions, pairing tickets, temporary recovery requests and queued alerts, checks for the expected tables, decodes the dump without
applying it, then publishes `SHA256SUMS`. Treat a missing checksum file as an incomplete backup.
Protect the directory, including its inventory, from disclosure or substitution. Checksums detect
accidental damage. Store the backup off the database host. Keep replicating the independent erasure
journal after each database backup. It must still cover every subsequent destruction.

For this archive format, restore only into a new empty database owned by the Vault role. Verify the
trusted backup before reading it. For example, with an isolated replacement Compose project and the
API stopped, run the following during the first recovery step. Reuse the latest independent journal
before starting the recovery job.

```sh
(cd "$SNAPSHOT" && sha256sum --check SHA256SUMS) &&
  vault_compose exec -T database pg_restore -U vault -d vault --no-owner --no-acl \
    --single-transaction --exit-on-error < "$SNAPSHOT/vault.dump"
```

### Recover the service

For disaster recovery, keep the proxy closed throughout the following procedure.

1. Stop the API with `vault_compose stop api`. Stop other writers. Restore PostgreSQL offline with the same
   database ownership. Mount the latest independent journal from this installation. If its completeness
   is uncertain, leave the service offline.
2. Start the database with `vault_compose up -d database`. Run
   `vault_compose run --rm -e VAULT_RECOVER=1 api`. This one-shot process checks the installation and
   receipt signatures, replays missing erasures, clears restored sessions, partial uploads and pending approvals, removes
   all non-owner grants, clears emergency arrangements and delegated transfers, disables trusted
   device recovery and advances access epochs. It exits without listening. On failure, preserve both
   stores and resolve the discrepancy before continuing.
3. Check the recovered data against the backup inventory. A snapshot can predate edits, password changes
   and spending of recovery codes. Reconcile those changes with the owners and issuing services. Keep
   newer device copies intact. A client may reject a directory whose sequence has moved backwards.
4. Start the API, verify health and reopen the proxy. Pair devices again and have owners review access
   before issuing fresh grants. Enroll trusted devices and confirm emergency contacts again.
