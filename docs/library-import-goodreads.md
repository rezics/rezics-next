# Personal Goodreads CSV import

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
is reported explicitly. It can still offer exact
listed Editions for deliberate selection. A duplicate normalized ISBN, or a duplicate normalized title and
author for rows without an admitted identifier, reports the later row as a duplicate. The person can skip any
row and retain any existing Entry shown for the chosen Edition.

Review through `:review` accepts only a candidate from the account's observed row and a released state of that
Edition's current Library profile. The candidate list describes the catalogue at preview time. Shelf text is a hint.
Both Edition and state require an explicit choice. The row and
review tokens are signed, restricted to the authenticated account and its current authorization epoch, and valid
for one hour from preview. They contain the source digest and operands but no CSV text. The Library portability
gate and Library read and update scopes apply to every step.

Confirmation through `:apply` accepts up to eight reviewed rows from one source with distinct ordinals and
Edition IDs. It calls the existing Library Entry command with the reviewed exact canonical Edition, release and
identity epoch. A newly present Entry or changed Edition admission yields a stale row. An identical retry
carries the same native command key and operands, so an acknowledged or interrupted successful write is replayed
without another Entry, state transition or event. Apply never creates catalogue Subjects, ratings or reviews.
Existing Entries can be retained or skipped. Source replacement and departure retire the private browser visit.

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
