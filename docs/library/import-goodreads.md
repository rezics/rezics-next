# Personal Goodreads CSV import

[Compare transfer decisions in Goodreads, StoryGraph and BookWyrm](../research/product-visits/shelftransfer.md).

The private Library portability visit starts with a Goodreads-format CSV selected by its owner. The
[StoryGraph sample](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146300-bulk-import-template)
confirms the Title, Author, ISBN, ISBN13 and Exclusive Shelf headings. The CSV is UTF-8 and may contain quoted
fields, multiline text, a BOM and the spreadsheet quoting found in ISBN cells. Title is required. Author,
identifiers and the source shelf provide row context. Ratings, reviews, owned copies, notes and every other
source field are discarded. The import has no provider credentials or synchronization.

Preview through `POST /v1/libraryImports/goodreads:preview` is read-only. It exposes up to eight source rows
and eight existing exact Edition candidates per row. Valid ISBN evidence uses the public current ISBN resolver.
Without a complete matching identifier, an exact-name index read may offer a bounded window of existing Editions.
Semantic verifies the current public title and canonical Edition before disclosure. An incomplete catalogue window
is reported explicitly. The reader may still choose a listed Edition. A duplicate normalized ISBN, or a duplicate normalized title and
author for rows without an admitted identifier, reports the later row as a duplicate.
The preview carries the resolver branch in `basis` (isbn, title or duplicate) and the first matching
zero-based source ordinal in `duplicateOf` for a duplicate, otherwise null. The branch describes
the lookup even if it found nothing. Show both supplied ISBN fields and identify title-only fallback.
The person can skip any row and retain any existing Entry shown for the chosen Edition.

Review through `:review` accepts only a candidate from the account's observed row and a released state of that
Edition's current Library profile. The candidate list describes the catalogue at preview time. Shelf text is a hint.
Both Edition and state require an explicit choice. The row and review tokens are signed, restricted to the authenticated account and its current authorization epoch, and valid
for one hour from preview. They contain the source digest and operands but no CSV text. The Library portability
gate and Library read and update scopes apply to every step.

## Review across pages

A preview at `/library/import-goodreads` keeps drafts, explicit skips, retained Entries, reviewed
choices and receipts by source ordinal in this visit. The progress list returns to a saved row or opens
its exact Edition in a separate tab. A duplicate can go directly to its first occurrence even on a
page the reader has never visited. A failed read leaves the prior view and its choices intact.
The next unfinished row includes unvisited pages. A stale choice takes priority.

Confirm up to eight reviewed choices across pages in source order. Changing an operand or reopening
the choice removes its approval. A fresh preview can withdraw a changed choice. An expired batch
requires a fresh preview and new reviews. A stale result leaves the corresponding row unfinished.
On a new upload, inspect current Entries again. No approval or skip carries into a different visit.

Confirmation through `:apply` accepts up to eight reviewed rows from one source with distinct ordinals and
Edition IDs. It calls the existing Library Entry command with the reviewed exact canonical Edition, release and
identity epoch. A newly present Entry or changed Edition admission yields a stale row. An identical retry
carries the same native command key and operands, so an acknowledged or interrupted successful write is replayed
without another Entry, state transition or event. Apply never creates catalogue Subjects, ratings or reviews.
Existing Entries can be retained or skipped. Source replacement and departure retire the private browser visit.

## Cost and acceptance

The first failing case was reviewing row one, moving to row nine and losing the reviewed Edition.
The browser keeps one decision per source row and at most eight pending review tokens. The local list
sorts up to 5,000 decisions and renders eight at a time. Jumping to a row on another page costs one
preview. The normalizer already traverses the source prefix for duplicates. Recording each first
ordinal adds no resolver calls. A full forward pass at the limit requires 625 explicit previews,
resending up to 1,250 MiB of CSV before wire encoding, plus individual reviews and confirmations.
There is no background walk.

The private title read takes one exact-name index window and a bounded current Semantic read. It does not submit
an ordinary Search request or register an uploaded title for capture or recovery.
Each preview reparses up to 2 MiB of UTF-8 and 5,000 rows held in browser memory, over a JSON wire cap of
12 MiB plus 64 bytes. One visit holds one raw file and one current page, and each native page does at most eight
catalogue lookups and 64 distinct Edition profile and owner-Entry reads. Review repeats one exact profile and
owner-Entry read. Apply uses one native Entry command per admitted row. The server stores no upload or review
rows, and browser URLs or persistent storage contain no source data or tokens. Exact retry is available while
the browser visit and its review tokens are live.

Acceptance follows the mounted private route and native HTTP entry. Verify read-only preview and review,
cross-account source denial, bounded page movement, choice of the second Edition, preservation of an existing
Entry and exactly one Entry effect on the identical retry.
