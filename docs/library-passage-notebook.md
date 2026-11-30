# Private Passage Notebook

The Library export page can download an owner's passage bookmarks as a local file. The Library archive recovery
page can review the file and restore selected bookmarks into the signed-in account. The operations use the existing
reading-progress gate and owner scopes. The separate `https://rezics.com/formats/passage-notebook` format uses
version `1`. The [canonical Library archive](library-export.md) retains its fixed 22 sections.

The file holds the source account and up to 128 bookmark rows within 512 KiB. Each row records a source bookmark ID,
its name, and the exact catalogue, publication revision, occurrence, body language, Post, Post revision,
digest and block start. The downloadable file and its preview remain private. The file carries no reading entitlement.

Recovery previews up to 20 explicitly addressed rows at a time. The receiver's current reading admission checks
the exact released block. The preview reports rows ready to restore, previously imported, unavailable, or blocked
by the exact Edition's bookmark limit. A restore selects original row ordinals and uses the same file, receiver
and idempotency key throughout an uncertain retry.

A restore creates a bookmark under a fresh recipient-local ID. The receiver's stored source identity uses the
source account, catalogue, publication revision and source bookmark ID. Subsequent imports keep intervening
renames and deletions. An existing recipient bookmark at the exact passage stays in place. Neither the source
account nor its bookmark ID addresses a write. Recipient account erasure removes its private import provenance.
