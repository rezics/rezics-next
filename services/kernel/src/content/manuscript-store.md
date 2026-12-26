# Original Book storage

An author can start a Book without a community. The first [manuscript command](manuscript.md) creates a private
opening, its immutable revision, the author's manuscript grant and an empty [outline](hosted-chapters.md) in one
transaction. The Book and opening share one ID on the author's account route. The outline has its own revision.
Every chapter belongs to exactly one opening and author on that route. Saving a chapter never creates an occurrence
or selects a publication. A reader sees only the exact revision and digest selected by an eligible Book release,
using its placement title. A later private draft can coexist with that release.

## Editing and visibility

The opening has one working head and at most one published revision. An ordinary save advances the working
head even while the Book is public. Only an explicit visibility command can replace or clear the public
selection. It copies the observed head to a fresh revision so every decision consumes the edit validator.
Publishing selects the copy after checking its media. Withdrawal clears the selection even if an image is
unavailable. Both preserve the outline, chapter releases and earlier revisions.

A [title edit](manuscript.md#hand-off-the-draft-title) copies the exact opening in SQL and changes only
the title and its contributor. It checks existing image claims without acquiring any. The author owns
the document throughout. A later save of the same title carries the contributor forward, including when
restoring an exact history selection. Both visibility decisions also preserve that origin. See
[contributor erasure](manuscript-protection.md#title-contributors) for the terminal exception.

The store compares title, body digest, licence, ordered Subject references and image membership. An identical
save or a discard back to the public version keeps the source revision for comparison and restriction checks.
A new revision ID alone does not indicate a pending correction. An exact public hold still applies to a
copy after withdrawal. Hard restrictions also withhold private access to the protected source.

Takedown and restoration change eligibility and preserve both selections. Logical erasure is irreversible.
Only then can cleanup remove each revision's title, bytes, digest, licence and references. The original
identity and transaction evidence remain available to enforce historical denials.

## Transaction and retry

The writer snapshots caller input before asynchronous work. The command key, operation and authenticated account
determine opaque document and revision IDs on the account route. The receipt also binds the destination, request
body, expected revision and client attribution. Each attempt checks current account and grant authority, the
erasure fence, the opening and the affected document and revision restrictions before receipt lookup. An exact
authorized retry returns the original IDs and digest after subsequent edits. A fresh write compares the current
head inside the transaction. A stale validator, failed media claim, failed grant or outbox failure leaves the
previous state intact and creates no receipt.

Each write touches one document, its opening, fixed revision keys and at most 32 managed images. Revision history
and chapter lists have separate ordered indexes. Documents use canonical UTF-8 bytes up to 2 MiB with a checked
SHA-256 digest, a validated licence, at most 128 distinct Subject references and a title of 1–256 Unicode scalar
values. Creation and edits never walk the outline or prior revisions. Head changes, restrictions and erasure
advance publication authority in the same transaction. Outbox events contain identifiers and, for explicit
visibility decisions, the new visibility and any previous public revision. This lets [Subject discovery](hosted-catalogue-subject.md)
retire the old associations without projecting private edits. Events carry no manuscript text.

[Storage and command regression tests](../../test/content/manuscript-store.test.ts)
