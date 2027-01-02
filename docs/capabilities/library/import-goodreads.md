# Import StoryGraph or Goodreads books

Open **Library → Import → StoryGraph or Goodreads** at `/library/import-goodreads` while signed in.
Choose your UTF-8 CSV and **Match all books**. Review the unique ISBN matches as a group, inspect
**Needs review**, then **Confirm changes**. Unselected rows stay out. Check the private details you
want and choose **Import**. A completed shelf status alone never creates a reading.

To see books in a year report, select **Record dated readings in History**. Results link to **Reading
Insights** for the latest verified finish year and from each dated row to its own year. Insights counts
all your retained readings for that year. The import counts only the editions and details confirmed
in this selection, including matching dates, ratings, reflections and memberships already present.
**Check** flags selected rows with source omissions or a result to reconcile and can overlap **Added**
or **Kept**. Use **Needs review** for those rows and any unselected books.

## Recognizing the export

Use the original provider export. The [StoryGraph Goodreads-format template](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146300-bulk-import-template)
describes a different layout from [a native StoryGraph export](https://github.com/mateusz-bak/openreads/issues/525).
[Independent export evidence](https://github.com/Mozzo1000/booklogr/issues/108) and
[Openreads' StoryGraph reader](https://github.com/mateusz-bak/openreads/blob/56f38aa2c6b11fdc985ab1cb4528d972707a9ee8/lib/core/helpers/backup/csv_import_storygraph.dart#L128-L268)
inform the [synthetic fixtures](../../../packages/client/tests/book-transfer-source.test.ts).
[Compare shelf transfers](../../research/product-visits/shelftransfer.md) and
[export evidence](../../research/product-visits/shelfexport.md).

| Meaning            | StoryGraph                             | Goodreads                               |
| ------------------ | -------------------------------------- | --------------------------------------- |
| Required           | Title, Read Status                     | Title, Exclusive Shelf                  |
| Edition evidence   | Authors, ISBN/UID                      | Author, ISBN, ISBN13                    |
| Reported reading   | Last Date Read, Dates Read, Read Count | Date Read, Read Count                   |
| Private assessment | Star Rating, in quarter stars          | My Rating, whole stars, 0 means unrated |
| Private reflection | Review                                 | My Review                               |
| Private labels     | Tags                                   | Bookshelves, excluding status shelves   |

Choose at most 5,000 rows, 64 nonempty unique headings and 16 MiB. Quoted commas, quotes, multiline
fields, a BOM and spreadsheet-wrapped ISBN cells are supported. Every row requires a title and the
declared number of fields. Each catalogue field has a limit of 1,024 UTF-16 units. **Columns left out**
names unsupported headings, including Date Added, moods, warnings, owned copies and Private Notes.
Only five matching cells per row travel in a preview. Provider credentials, background synchronization,
persistent browser storage and hosted AI are never involved.

## Edition and status review

After every preview returns, bulk selection requires a single complete current ISBN candidate, a matching
title after normalizing case, whitespace and Unicode, and a released status agreeing with any existing
Entry. The source maps read, to-read, currently-reading, paused and did-not-finish to completed,
planned, in progress, paused and dropped. A title-only result, invalid UID, two different valid identifiers,
duplicate or incomplete match, unknown status or conflicting current status needs individual review.
The source comparison recognizes equivalent ISBN-10 and ISBN-13 values across pages. Repeated source
identifiers disqualify both rows, even when the last row repeats the first. A target can be chosen once.

Inspect the edition and exact ID for same-title printings. Choose a current status for an absent Entry
or retain the existing one. A missing catalogue edition stays out. Each confirmed group gets a fresh
native preview. The client compares the selected ID, edition label, matching method and state, reviews
only missing Entries and checks the current status before any separately approved effects.
Changed evidence leaves a row to review. The private import never edits an existing status, creates a
catalogue subject or sends a public rating, review or log.

## Private details and interruption

All four choices start off. The source stays local until the relevant choice is confirmed.

- **Dated readings** require a nonduplicate read row and completed edition, with one complete Gregorian
  day in `YYYY/MM/DD` or `YYYY-MM-DD`. A supplied Read Count must be 1. StoryGraph can supply a single
  day or a start–finish pair such as `2023/12/31-2024/02/29`. Any Last Date Read must agree.
  Reverse ranges, partial or open dates, repeated reads and invalid days never become one guessed reading.
  A supported new reading uses the shared private start, complete and journal commands with the exact
  edition and a reported finish. Its creation time never substitutes for that day.
- **Ratings** use the private journal assessment. A quarter star is one of twenty units, so 4.25/5
  appears as 8.5/10. Invalid values stay out without rounding.
- **Review text** is literal private journal text. The limit is 2,000 Unicode code points and
  4,096 UTF-8 bytes. Longer text stays out in full. Nothing is published.
- **Labels** use exact private names. Split comma-separated tags or [custom shelves](#custom-shelves)
  once per row. StoryGraph tags have no reserved shelf names. Reuse matching names or create missing
  definitions and verify each membership. Skip malformed names, special wishlist targets and capacity
  conflicts. A definition may remain if assignment fails.

A rating or reflection alone can fill an empty journal field on a single verified completion with the
same full date. Nothing overwrites an existing value. Check multiple sessions, version-linked readings,
different dates and conflicting values in History. A shelf or label can still succeed separately.

For example, a reader finished Work W using Edition E and then imports the ISBN of E. The transfer
holds the reading, score and reflection for review even if the dates match. It leaves the original
reading on W and adds no second completion to the report. This also works in reverse when a guarded
start names W with version E after a reading directly on E. Active and abandoned sessions count
as history until retired.

On every attempt, request `checkHistory=VERSION` on the exact subject page of
`GET /v1/progressSessions`. Require `hasVersionHistory: false` before using the page. The flag checks
all retained sessions with that version, independently of paging. The list itself still returns only
direct readings. A guarded start uses `onlyIfNoHistory: true`. Completion and journal writes use
`onlyIfNoOtherHistory: true` to [recheck both IDs](../../../services/kernel/src/library/cost-progress.md#session-start)
and exclude only the session being completed or dated. All guarded commands require list access
alongside create or update, including on replay. A conflict sends the reading back to History.

A redirect requires a fresh choice. Before changing the matched edition or importing after a
catalogue merge, check History for the original ID. A work with no recorded version and a different
printing can each represent a separate reading. The report counts retained occurrences. Neither
the title nor a shared finish date proves that two readings are the same. Record intentional rereads
outside transfer.

**Pause** stops after the current request. **Resume** continues from the first unacknowledged group.
A fresh read can recognize an Entry or membership even if the previous reply was lost. Stable command
keys for the same edition and day can recover a guarded start and completion during receipt retention.
The client never adopts an active or undated session based on a list result. After receipt expiry,
reconcile an unfinished reading in History. After closing, reselect the same CSV and review again.
Each new visit requires fresh choices and consents. No background task keeps running. Previously
accepted effects survive and can count as kept. A group can partially succeed.

## Personal agents

Use the same [typed operations](../../../packages/client/src/book-transfer/index.ts) with one authenticated
`KernelClient` per reader. Keep CSV text and selections private. Display the projected choices, issue
names, ignored headings, and each opt-in separately. Pass only the confirmed selection to the write
step. A host can keep the next batch index in the current visit. After losing that state, read the
source and confirm again. Stop on access loss or transport uncertainty and honor Retry-After.

```ts
import {
  applyBookBatch,
  bookChoice,
  bookLookup,
  bookTransferBatches,
  parseBookTransfer,
  previewBookBatch,
  recordBookOutcomes,
  reliableBookChoices,
  selectBookFields,
  type BookMatch,
  type BookOutcome,
} from '@rezics/client/book-transfer';

const source = parseBookTransfer(csv);
const matches: BookMatch[] = [];
for (let i = 0; i < source.rows.length; i += 8) {
  matches.push(...(await previewBookBatch(client, source.rows.slice(i, i + 8).map(bookLookup))));
}
const suggested = reliableBookChoices(source.rows, matches);
// The host collects named Edition/status choices and four independent permissions.
const { choices, consent } = await reviewWithReader(source, matches, suggested, bookChoice);
const selection = source.rows.flatMap((row) => {
  const choice = choices.get(row.ordinal);
  return choice ? [selectBookFields(row, choice, consent)] : [];
});
const results = new Map<number, BookOutcome>();
if (selection.length && (await confirmWithReader(selection))) {
  for (const rows of bookTransferBatches(selection)) {
    const outcomes = await applyBookBatch(client, { confirmed: true, rows });
    recordBookOutcomes(results, rows, outcomes);
  }
}
const report = await client.libraryReportedYearSummary.get({ query: { year } });
```

The two reader prompts belong to the host. For a manual choice, call `bookChoice(match, targetId, stateId)`
and require a non-null result. Use `consent.completions`, `ratings`, `reviews` and `labels` as separate
booleans. Inspect the receipt for each effect and the year response for errors. Source ordinal zero
means the first book. A native batch has its own local ordinals. Only the client maps them back.
Use `readReadingReport(client, { year })` from `@rezics/client/reading-report` for the book
breakdown shown in Insights. The reported-year summary counts all supported subjects.

## Whole-file cost and acceptance

Matching scans the CSV locally once and sends each set of eight projected rows once. A thousand
rows take 125 preview requests even with large private reviews. The visit retains the rows,
matches and decisions and mounts at most eight rows at a time. Confirmation sends groups of up to
eight shelf choices, four dated choices or one edition with up to eight labels. Larger label sets
use successive chunks. Without retries each group takes up to two native previews, one review per
missing entry and one entry apply. Each new dated reading adds a session list and seven finish
calls. A label chunk costs up to 34 calls, including readback.

A thousand new dated readings without labels take 250 apply groups and 3,250 write requests.
The [ordinary write budget](../../../services/kernel/src/access/write-rate-budgets.ts) applies to every
write. At 30 writes per minute this can take nearly two hours or more. Keep the visit open.
Web waits for Retry-After on rate limits and pauses after three successive automatic retries of one
group. A retry starts with a fresh observation. No account gets an import exemption.

Use [Book Transfer / Interrupted](../../../apps/web/src/stories/library/imports/book-transfer.stories.tsx).
In the synthetic 1,000-row file, select 996 reliable matches, inspect the two editions, missing UID
match and repeated book, then enable all four options and resume. Expect 995 added, one kept, four
skipped, two with omitted fields, 993 reported 2024 readings, 331 scores, one reflection and 51 label
memberships. On a second import expect 996 kept and the same details. The
[native journey](../../../services/kernel/test/library/list-import-goodreads-http.test.ts) covers a lost
completion response, another provider naming the same edition, a dated work linked to an ISBN
edition, the reported year and unchanged public facts. [Guarded start coverage](../../../services/kernel/test/library/profile-session-command.test.ts)
exercises competing requests, access and replay.

## Native preview and page-by-page Goodreads review

Choose **Preview Goodreads by page** for the original Goodreads workflow or a saved review.
It accepts a UTF-8 CSV up to 2 MiB with Title required. Native preview uses Author, ISBN, ISBN13 and
Exclusive Shelf for context and discards the other fields. This mode sends the full file to private
preview. Its separate label assignment and missing-date correction are described below.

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

### Review across pages

A preview at `/library/import-goodreads` keeps drafts, explicit skips, retained Entries, reviewed
choices and receipts by source ordinal in this visit. The progress list returns to a saved row or opens
its exact Edition in a separate tab. A duplicate can go directly to its first occurrence even on a
page the reader has never visited. A failed read leaves the prior view and its choices intact.
The next unfinished row includes unvisited pages. A stale choice takes priority.

Confirm up to eight reviewed choices across pages in source order. Changing an operand or reopening
the choice removes its approval. An expired review or batch reads the same preview page once with the
already submitted CSV. A failed read offers recovery. Recheck affected choices against current matches
before a fresh confirmation. This observation cannot settle an uncertain write. A stale result leaves
the corresponding row unfinished.
On a new upload, inspect current Entries again. Each new visit starts with zero approvals and no active skips.

Confirmation through `:apply` accepts up to eight reviewed rows from one source with distinct ordinals and
Edition IDs. It calls the existing Library Entry command with the reviewed exact canonical Edition, release and
identity epoch. A newly present Entry or changed Edition admission yields a stale row. An identical retry
carries the same native command key and operands, so an acknowledged or interrupted successful write is replayed
without another Entry, state transition or event. Apply never creates catalogue Subjects, ratings or reviews.
Existing Entries can be retained or skipped. Source replacement and departure retire the private browser visit.

### Save and resume

In Review, choose **Save progress** after making a choice. Keep the downloaded JSON private
alongside the CSV. To resume, choose the current CSV, open **Resume from saved progress**,
choose the JSON and preview. A CSV alone still starts a clean review. Remove an incompatible
file to continue. [Compare second visits and their limits](../../research/product-visits/goodreadsresume.md).

The [device file](../../../apps/web/src/library/personal-goodreads-import/progress-file.ts) is an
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
file for unmatched evidence. Results retain the original receipt. The page checks the current
Library status once for each distinct applied Edition, up to eight serial private Entry reads.
The check sends only the target identity and expected reader credentials. It waits while
hidden or offline, stops on refusal or an unreadable reply and never resubmits the CSV.
**Open source row** returns to the current preview for that row.

### Custom shelves

Use **Label a custom shelf** in review or results after **Keep existing status** or
**Apply to private Library**. [Compare Goodreads, StoryGraph and Openreads](../../research/product-visits/shelfnames.md).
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

### Reading date

After **Keep existing status** or a successful **Apply to private Library**, use **Review Date Read**
on that row. Choose the exact printing even when labels agree. Compare the CSV day with the session
ID, recorded completion and reported dates. **Save finish date** fills only the missing private
finish. **Back** returns to the shelf decision. Reopen the row to see the latest value.
[Why one reading matters](../../research/product-visits/readdate.md).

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

Saving repeats the check, then sends a separate [journal correction](../../../apps/web/src/library/activity/README.md#journal-and-history-reading)
with the observed journal revision, `onlyIfNoOtherHistory: true` and one request key. The guarded
write also checks readings linked by version and all other non-retired sessions, including those
absent from the completed page. It never starts or completes a session.
Discovery and correction are separate operations. A concurrent completion cannot redirect this
write to another session. Read the exact completion and journal again before reporting success.
Keep the dialog open to retry a lost response with the original request after rechecking.
After acknowledgement only the read repeats. An observed value alone cannot confirm who saved it.
Leaving cannot cancel a dispatched write. Reopen History to check the date before another attempt.

### Cost and acceptance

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
