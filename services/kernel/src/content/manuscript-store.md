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

## Published estimates

For a chapter save, [count the existing validated text](../../../../packages/document/src/text-counts.ts)
in one pass, bounded by the 2 MiB document limit. Store non-whitespace Unicode code points, including
punctuation, as `character_count_v1`. Store runs of Unicode letters and numbers joined by internal straight
or curly apostrophes as `word_count_v1`. When script boundaries require locale segmentation, leave words
unknown for that revision. A blank chapter has two observed zeros. No opening contributes to either
count. An unpublished save never changes the selected revision.

[Direct publication](hosted-publication.md#direct-publication) groups the bounded, admitted
canonical selection by document and revision. [Prepared publication](hosted-preparation.md#build-and-seal)
uses the same grouping on each page of up to 20 placements. Each full selection owns its pins
by Book and generation. Two candidates and the live Book can reuse the same revision independently.
Each pin stores the number of canonical uses. The lowest eligible revision UUID contributes
once per document.

The [candidate calculation](hosted-manuscript-estimate-prepare.sql) starts with the first tree
write. It updates the sequence, use count, chapter count, two totals and two missing counts in
the page transaction. For each distinct document on that page, indexed probes find the previous
winner and the lowest remaining revision. A change reads at most two saved measurement pairs.
An earlier UUID can replace a winner from another page. A canonical Post breaks coverage for
the rest of that build. A page replay returns its original receipt before changing any counts.

Candidate pins assume every selected target will pass the independent activation proof. A
temporary restriction on a live pin therefore cannot poison another generation after restoration.
Only [activation](hosted-preparation.md#activate-a-candidate) moves complete figures into the
one current summary. The switch needs no chapter reads. Old full selections can retain one
inert pin per distinct exact revision alongside retained history. A point publication advances
the exact predecessor in the same generation and changes at most two multiplicities on one
document. It drops the last unused pin after reselection. A translation-only update advances
the publication ID alone.

A document takedown, exact restriction, head hold, restoration or logical erasure reselects
one document under the current summary lock. Update the active pin, chapter count and both
measurements in the same transaction. [Physical cleanup](manuscript-redact-page.sql) handles
up to 25 pins across generations and 25 available revisions per step. It invalidates at most
25 private summaries touched by those pins. Continue while either page is full. The
[public read](hosted-reading.md#current-original-estimates) looks up one current summary,
with no chapter fetch, draft traversal or per-reader recount.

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
