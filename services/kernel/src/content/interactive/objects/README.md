# Interactive Post object custody

An upload reserves one private version for an account and a specific destination.
The caller resolves the Thread and checks the author, destination and erasure fences
on the command transaction. The [package row](../../../../db/content/migrations/20261231183001_interactive_objects.sql)
lives on that Thread's route. Only the author can recover the opening idempotency key.
Public Post reads never select this row for ordinary text.

## Write and resume

1. Reserve the SHA-256 digests and lengths of both the canonical source ZIP and the
   single runnable document. Author tooling and Content use the same
   [packager](../../../../../../packages/interactive-web/README.md).
2. Send sequential 1 MiB source parts with a digest per part, using a shorter final
   part when needed. Resume from `nextIndex`. A duplicate with the committed digest
   succeeds. A gap or a different digest at a committed index fails.
3. [Seal](prepare.ts) reads at most 17 immutable parts, three at a time. It verifies
   each part and the full source, rebuilds from the ZIP, checks the canonical source
   and output against the reservation, writes the output and verifies it by reading
   it back. At most two seals run concurrently per process. The server owns the
   manifest, including all file digests and CSP hashes.
4. [Claim](commands.ts) checks the exact prepared object in the command transaction.
   Review and Post claims lock the same package. A held version has no expiry.
   Text-only revisions can share it on its owning Post. Ordinary Trash preserves it.

A [private write intent](stage.sql) commits before every provider PUT.
Provider calls run with no database connection checked out. Conditional creates use
opaque keys under `is/` for source parts and `i/` for runnable outputs. A failed
request or lost reply leaves the key collectible after ten minutes, longer than the
provider deadline. Local development uses the same namespaces and exclusive creates.
Only the loopback token transport serves verified outputs as opaque bytes. Source
downloads go through the separately authorized chunk operation.

## Capacity and disposal

[Post accounting](../../files/README.md#measurement-and-policy) reserves source and
output together. Committed source parts count toward physical bytes during upload.
Seal converts the reservation into one measured version. Claim moves its resource
to the owning Post without duplicating the charge. Explicit source downloads count
toward Post traffic.

Per account, the pilot permits 32 open uploads, 64 unconfirmed writes and 1,024
retained versions including cancellation receipts. Reservations plus sealed versions
are capped at 2 GiB. A separate 2 GiB ceiling includes every outstanding provider
key until confirmed deletion, including interrupted writes and retired versions.

Unclaimed reservations expire after 24 hours. Cancellation retires committed keys
immediately. The [minute worker](worker.ts) checks due keys in bounded pages, leases
deletions for two minutes and retries unknown outcomes. An unavailable provider
keeps the obligation and its byte charge. The indexed fallback visits rotating
windows of active homes if moved partitions occupy the oldest due prefix.

Expiry and [terminal account erasure](../../erasure-contract.md#account-erasure) use
the same package lock. Each step removes at most 48 decisions and one review before
removing the package and retiring up to 18 committed objects. A provider failure
keeps delivery acknowledgement pending. Restore storage connectivity and allow
the minute worker to finish before removing the schema.
