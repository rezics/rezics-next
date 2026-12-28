# Personal Goodreads CSV import

[Compare transfer decisions in Goodreads, StoryGraph and BookWyrm](../research/product-visits/shelftransfer.md).

The private Library portability visit starts with a Goodreads-format CSV selected by its owner. The
[StoryGraph sample](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146300-bulk-import-template)
confirms the Title, Author, ISBN, ISBN13 and Exclusive Shelf headings. The CSV is UTF-8 and may contain quoted
fields, multiline text, a BOM and the spreadsheet quoting found in ISBN cells. Title is required. Author,
identifiers and the source shelf provide row context. The native importer discards all other fields.
Web can use Bookshelves for [private labels](#custom-shelves) and Date Read and Read Count
for a separate [private journal correction](#reading-date).
The import has no provider credentials or synchronization.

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
On a new upload, inspect current Entries again. Each new visit starts with zero approvals and no active skips.

Confirmation through `:apply` accepts up to eight reviewed rows from one source with distinct ordinals and
Edition IDs. It calls the existing Library Entry command with the reviewed exact canonical Edition, release and
identity epoch. A newly present Entry or changed Edition admission yields a stale row. An identical retry
carries the same native command key and operands, so an acknowledged or interrupted successful write is replayed
without another Entry, state transition or event. Apply never creates catalogue Subjects, ratings or reviews.
Existing Entries can be retained or skipped. Source replacement and departure retire the private browser visit.

## Save and resume

In Review, choose **Save progress** after making a choice. Keep the downloaded JSON private
alongside the CSV. To resume, choose the current CSV, open **Resume from saved progress**,
choose the JSON and preview. A CSV alone still starts a clean review. Remove an incompatible
file to continue. [Compare second visits and their limits](../research/product-visits/goodreadsresume.md).

The [device file](../../apps/web/src/library/personal-goodreads-import/progress-file.ts) is an
unencrypted, versioned list for the same account. It includes the account ID, original positions,
five supported source fields for chosen rows, ambiguity and a skip, match or keep intention.
Only matches and keeps carry Edition and status IDs. A draft can still lack a status. A prior
success becomes a suggestion to keep. Credentials, tokens, approvals, receipts and unrelated
CSV columns stay out. Treat even a matching account ID as untrusted evidence. The file stays
local and the current visit authorizes every native request.

Compare all five parsed cells exactly across the whole source. Reordered unique rows can be
located. Changed, absent and repeated rows stay in the comparison without a guessed destination.
An identical tuple on two old rows is ambiguous even if the reader chose only one. A native
duplicate cannot reuse a suggestion. **Next saved choice** finds the first located suggestion
without a decision or draft across all pages. Every jump from saved choices reads the current page.
A listed Edition with no Entry and an available status can supply a draft. Check the current
candidates before reviewing it. Keep and skip require explicit decisions. A changed status or
missing Edition leaves the ordinary review open. Downloading again covers this CSV's decisions
and uniquely located prior suggestions, with current choices taking precedence. Keep the old
file for unmatched evidence. From an applied result, **Check current status** rereads that row
and displays current Library evidence separately from the original receipt.

## Custom shelves

Use **Label a custom shelf** in review or results after **Keep existing status** or
**Apply to private Library**. [Compare Goodreads, StoryGraph and Openreads](../research/product-visits/shelfnames.md).
Choose one CSV shelf and search for an existing [private label](labels.md). Check up to eight
editions across pages. Review the edition, source author, reading status and current assignment
before adding the label. The shelf counts cover eligible decisions in this visit. Drafts,
suggestions, skipped rows and unconfirmed choices supply no memberships for this action.

Web reads the original Bookshelves cell from the admitted file. Split on commas after CSV
decoding, trim outside spaces, keep internal spaces and case, and count identical names
once per row. Exclude read, currently-reading, to-read and the row’s Exclusive Shelf
ignoring case. Ignore a malformed list as a unit, including empty names, control or format
characters, more than 64 names, a name over 256 UTF-16 units or a cell over 4,096 units.
Bookshelves with positions is a separate column and supplies no memberships. Neither
shelves nor label choices travel in the progress file. A new CSV requires a new decision.

The action requires current Goodreads preview, label list, assignment list and assignment
permissions. No label is created. Review rereads each represented CSV page once, up to eight,
and checks the exact label ID, name and revision via a literal prefix read. At most four
assignment reads run together, each for one edition with a complete window of up to 32.
Only complete current matches with unchanged Library status and available capacity
can be added. Choose a given edition only once in a batch.

Each confirmed add repeats its checks and sends one existing assignment command. Recheck the
returned relationship ID and revision. The preview, definition read and assignment are
separate operations. A concurrent rename can affect the label’s name but never redirects
the command to a different ID. An interruption stops the batch. Retry checks the original
edition alone and reuses its request key if a write is still needed. A received assignment
only needs a fresh read. Back and review again to send any remaining editions. Closing
drops the local review and retry. Completed assignments remain in Library. The shelf action
does not change reading status, dates, other labels or saved matches.

## Reading date

After **Keep existing status** or a successful **Apply to private Library**, use **Review Date Read**
on that row. Choose the exact printing even when labels agree. Compare the CSV day with the session
ID, recorded completion and reported dates. **Save finish date** fills only the missing private
finish. **Back** returns to the shelf decision. Reopen the row to see the latest value.
[Why one reading matters](../research/product-visits/readdate.md).

Web reads the selected CSV once locally after admission. It accepts a complete Gregorian day in
`YYYY/MM/DD` or `YYYY-MM-DD`. A supplied Read Count must be 1. A repeated title and author or
repeated ISBN holds both rows for manual review. Blank dates offer no action. Partial dates,
times, ambiguous formats and invalid days never become journal values. Dates and correction
requests stay out of progress JSON. Selecting another file starts a new review.

Each check repeats one bounded native preview, then reads the first [Progress](progress-discovery.md)
page of up to 20 completed sessions on the exact Edition and one private journal if eligible.
The signed-in viewer, credential, permissions, source row, complete candidate set, chosen Edition
and Library state must still agree. Require a single completion without a linked version or
continuation, known profile meaning and current recording support. Preserve any existing finish,
including partial dates. A supplied start must be a complete day on or before the proposed finish.

Saving repeats the check, then sends a separate [journal correction](../../apps/web/src/library/activity/README.md#journal-and-history-reading)
with the observed journal revision and one request key. It never starts or completes a session.
Discovery and correction are separate operations. A concurrent completion cannot redirect this
write to another session. Read the exact completion and journal again before reporting success.
Keep the dialog open to retry a lost response with the original request after rechecking.
After acknowledgement only the read repeats. An observed value alone cannot confirm who saved it.
Leaving cannot cancel a dispatched write. Reopen History to check the date before another attempt.

## Cost and acceptance

Closing after reviewing two pages previously lost both decisions. Save or compare scans the
admitted CSV once locally, indexes up to 5,000 rows and projects or compares up to 5,000 choices.
The JSON limit of 16 MiB accommodates escaping and bounded metadata. The comparison shows
eight saved rows per page and makes no background requests. Opening a saved row costs one
ordinary preview even when the source order changed.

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
