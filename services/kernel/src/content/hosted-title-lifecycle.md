# Hosted title lifecycle

## Ordered drafts and retained sources

A root append creates an ordered occurrence. A chapter pins either a document in this Book or a Post in
its own thread, with the exact revision and SHA-256 digest. A manuscript opening cannot be a chapter.
A Post can belong to a different route. A manuscript chapter, its revision and its catalogue share a route.
A document save changes only its private head. The author explicitly repins a chapter to select a different revision.

The catalogue and occurrence ID permanently bind the kind and source. Moving a subtree carries the pins unchanged.
A point insert requires a fresh occurrence ID, even after removal. A whole-tree revision can restore an earlier
occurrence with the same kind and source. A different document or Post requires a new occurrence. Each historical
draft and publication retains its own exact selection and remains subject to current source access.

The temporal store checks each changed index and occurrence payload against the permanent source before advancing
the generation. A new or repinned original requires an available local manuscript revision with its exact digest.
After an individual chapter is erased, the author can still append or point-publish another chapter. A structural
edit can carry the erased chapter only by copying the same value at each affected key from the selected snapshot.
A removed occurrence cannot supply that proof. The unavailable slot exposes neither title nor target.
Post attachment and release checks remain with the Post owner. Ordered reads validate decoded values against
the enclosing catalogue and occurrence.

## Terminal authority

Each page of private title erasure requires the exact opening and author. For an original catalogue the command
locks the opening manuscript and requires both erased availability and its terminal account marker. For a Post catalogue it locks the opening Post and
requires either erased availability with a purge marker or a published Post with the author-erasure marker.
A visibility change, withdrawal, revision replacement or the erasure of an individual chapter grants no such
authority. No caller-supplied status can bypass the native check.

A hosted occurrence stores an exact reference to its source. Body availability remains with the source owner.
A reader who loses access still sees the structural slot but receives neither its title nor the target. See
[release selection and exposure](hosted-reading.md#reading).

## Private title pages

[The native command](hosted-title-lifecycle.ts) checks authority before replay and gives each page its own
catalogue partition receipt, deadline and transaction. The command returns keys and redaction flags. Each range
reads up to 100 raw keys in index order. A full page continues from its last key even if every title was already
redacted or retained. Empty exhaustion ends the range.

| Range within one catalogue               | Cursor fields                   |
| ---------------------------------------- | ------------------------------- |
| Draft language bindings                  | Occurrence, language, version   |
| Language snapshots                       | Namespace, occurrence, language |
| Tree generations                         | Generation                      |
| Occurrence state in a private generation | Occurrence, sequence            |
| Index nodes in a private generation      | Index kind, node, sequence      |

Language binding facts carry private titles. Language snapshots can be redacted while their namespace is open
or sealed. An activated namespace retains its published labels for exact reads. The [ordered title pages](hosted-ordered-title-lifecycle.ts)
skip every generation referenced by a publication, including earlier releases after withdrawal. For private
generations, erasure replaces the encoded title on both occurrence and index values with null and sets
`title_redacted`. The database rejects restoration or any other change to those rows. It also refuses new
payload rows once the opening meets the terminal condition. Revision identities, exact targets, language
references, tree coordinates and membership stay intact.

Staging candidates derive titles from the selected snapshot. A candidate retains the source occurrence, order,
target and language metadata needed to verify the same selection on each read.

## Workflow integration

[Post purge](erased-post-cleanup.ts) can resume private title erasure after its own completion marker has been
recorded. [Account erasure](account-erasure-authored-hosted.ts) drains the same pages before acknowledging a
Post locator, including a delayed locator. [Manuscript erasure](manuscript-protection-erasure.ts) also finishes
the opening's hosted pages before advancing. Each receipt binds the author, opening and page cursor so a retry
can replay a committed page after a crash. The Post revision and author item budgets stay independent.

The [ordered lifecycle fixture](../../test/content/hosted-ordered-title-lifecycle.test.ts) exercises the page
boundary, interruption and public generation protection. The [account erasure fixture](../../test/content/account-erasure-authored-hosted.test.ts)
checks private titles after root appends, retained public labels and duplicate late-item delivery.

## Cancelled sealed Book candidate reclamation

Cancelled sealed whole and explicit-selection Book candidates become reclaimable at their original
expiry deadline through the existing indexed retention drain. Cancellation remains `cancelled`; only a live
sealed source reaching expiry transitions to `expired`. The durable candidate claim records the source's actual
terminal status, and step receipts read that retained status alongside their original frontier and row count.

The stage lock precedes the claim, candidate and generation locks. Both terminal states require the same exact
source seal, owner epoch, expected revisions, frozen selection input and generation head/snapshot binding.
Retained revisions, current public/draft pointers, other candidate checkpoints
and active ordered staging holds prevent the claim. Generation retirement fences new descriptors and
writes before any deletion. The cleanup transaction records its reached `generation` phase before the final
checkpoint transition, so the database fence observes that phase even when preceding pages exhaust in the same
step. Previously activated or otherwise referenced generations remain retained.

Pending insertion and bounded adoption already include cancelled stages; neither filters by terminal
state. The existing due index seeks `(available_at, route, catalogue_id, stage_id)` and also requires the stage's
expiry deadline. A deferred cancelled source resumes on its existing retry time. Each segment still scans at most
100 due keys, adopts at most 100 stage keys and advances one cleanup step of at most 100 rows; the hourly sweep
still stops after 16 segments. No stage census, new sweep or scheduling change is needed. Cleanup retains source
seals, staging inputs and observations, build pages, command receipts and public selection.
