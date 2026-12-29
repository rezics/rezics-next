# Private consumption diary

The diary navigates actual private `progress_session` occurrences across subjects. A repeat is another session ID;
incomplete, completed and abandoned sessions all remain occurrences. No Library entry, publication, public rating or
aggregate is required. The existing session engine owns recording, correction, revision checks, accepted
meaning and terminal fences. This reader creates only bounded navigation metadata.

Decision: order occurrences by immutable native recording start time descending, then full session UUID descending;
use eight expiring owner navigation slots and the existing presented session method for addressed reopening.

Decision: Web keeps at most eight admitted predecessor coordinates in one route visit. A cursorless Previous or
First cancels the replaced continuation only after the fresh window is admitted.

## Finish a book

Open **Finish or log a reading** on a work, edition or its Progress page. A status-only
change keeps its existing meaning. A finish targets exactly one active occurrence, or creates
a separate occurrence for a past read. In an active book session, **Finish with a date**
opens that exact session. **Complete without changing the journal** preserves any date
already there. In either case, **Edit finish date and journal** opens the same session,
including when it just left the Active filter. Correct the existing date there. A second
reading counts as another occurrence.

The shelf choice always names the original Subject. A Progress version can be any
reader-selected item. Its ID alone cannot establish an edition or a relationship to
the work. For [reading feedback](reading-signals.md) require the selected version's
visible, named summary, the exact version ID and type `bf:Instance` before offering that
edition. Show its own title and ID and explain that the relationship is unverified.
Otherwise offer the explicitly named original book or edition when available.
[Book privacy](visibility.md#check-a-book-or-edition) covers independent audiences.

Personal agents use an authorized `createKernelClient` for one reader. Keep
`progress_session:list` for discovery and the annual total, `progress_session:read` for
session and journal reads, `progress_session:update` for completion and journal changes
and `progress_session:create` for a new session. All use the existing `reading_progress` gate.
Inspect `client.progressSessionDiscovery.get({ query: { subjectId, state: 'active', limit: 20 } })`
one page at a time, passing `next` back as `cursor` with the same filters. Confirm the
subject, selected version, session ID and allowed actions before choosing a row. Get its current
journal with `client.progressSessions({ sessionId }).journal.get()`. A new reading needs no
existing row and starts with journal revision zero.

```ts
import { finishReading, type ReadingFinishInput } from '@rezics/client/reading-finish';

const request: ReadingFinishInput = {
  subjectId,
  keys: { start: crypto.randomUUID(), complete: crypto.randomUUID(), journal: crypto.randomUUID() },
  journal: { revision: 0, finishDate: { year: 2024, month: 2 }, assessment: { units: 17 } },
};
const result = await finishReading(client, request);
```

This creates one reading with unknown page amount and a private 8.5 score. For an existing
reading add `existing: { sessionId, revision }`, copy its non-null `versionSubjectId` if any,
and use the separate journal revision. Include only reviewed fields. The
[journal](occurrence-reflections.md) also accepts a partial `startDate` and plain
`reflection`. The finish helper rejects clears. Correct or clear a value on the addressed
journal. An importer that should skip a Subject with prior history can use
`onlyIfNoHistory: true` on a new reading. Keep the source identity and three distinct keys
stable across attempts. The helper keeps no import registry.

Each native command can commit independently. A new reading takes up to seven calls
for start, session and journal reads, completion, journal patch and both point readbacks.
An existing reading skips start. Each review holds a single discovery page, one selected
journal and one optional shelf observation. Web reads the annual total once after verification
using `client.libraryReportedYearSummary.get({ query: { year } })`. Its
[completedOccurrences](reported-year-summary.md) covers all media, including rereads.
A missing total leaves a verified reading intact.

- On `verified`, use the returned session ID to reopen the reading or correct it.
- On `uncertain`, honor `retryAt` in epoch milliseconds. Resend exactly the same request
  under the same identity while native receipts are retained. Web keeps this retry in the
  current visit, including across closing and reopening the review. After leaving, check
  the returned session or History before starting another occurrence.
- On `changed` or `refused`, check the addressed record and permissions. A failure at
  `journal` or `verify` can leave a completed reading with a missing or newer date.

Only after verification and an explicit shelf decision, use `library_entry:read` and
`library_entry:update`. Read `client.libraryEntries({ subjectId }).get({ query: { view: 'FULL' } })`
and review the current state, audience and available choices. PUT the reviewed state and
audience with `exactSubject: true`, the observed revision and any incarnation ID. Omit
both for a new entry. Give this command a separate quoted UUID idempotency key, then
read the same entry back. An uncertain shelf save retries only that command. Private
scores, reading feedback and published reviews have separate controls.

## Web window navigation

One eligible signed-in route visit holds zero to eight admitted predecessor addresses, one current address and at
most one staged target. It holds period and window coordinates only. The displayed occurrence rows remain the one
current native page. Next stages the supplied `next` cursor and adds the current address to predecessor history only
after the exact target returns ready for the same viewer, credential, permission and applicable summary/page
revision. A failed target remains staged for an explicit retry, with accepted predecessors intact. Previous rereads
its retained address, including an initial `startAt` when present. First always opens the latest entries in the same
period. Either cursorless move clears predecessor history on admission. A period change likewise starts an
independent first-page basis and cancels its replaced continuation after admission.

Direct later addresses and reloads start without predecessor coordinates. Cursor navigation replaces the current
browser entry, while period selection and the addressed occurrence return retain the ordinary route history. Viewer,
credential, permission, stale revision or route-visit replacement retires the in-memory coordinates and pending
focus. A currentness mismatch on a filtered page uses the explicit restart that drops the old revision. Movement
performs one native Diary read and retains no prior page DTO, rows or occurrence archive; this is browser navigation
metadata only and allocates no native slot by itself.

## Installed methods for the existing Web diary

The typed Eden client exposes `client.v1.libraryDiary.get({ query: { limit, cursor, startAt, year, month } })` and
`client.v1.libraryDiary.$cancel.post({ continuation })`. `GET /v1/libraryDiary` defaults to 20 rows and accepts
1–25. Omit both `cursor` and `startAt` for the latest window. Pass `next` unchanged as `cursor` with the same limit
and period for a continuation.

A fresh visit may send `startAt` with one native session UUID. Each owner observation looks up that one key under the
same account, retention and period conditions as the page. It seeks inclusively from the exact recording timestamp
and UUID, returning the requested reading first and then older entries. A missing, foreign, retired or moved reading
yields an empty window. Combining `startAt` with `cursor` is invalid. Continuations use their own exclusive boundary.

The reply is:

```ts
{
  occurrences: Array<{
    id: string;
    subjectId: string;
    versionSubjectId: string | null;
    state: 'active' | 'completed' | 'abandoned';
    revision: number;
    recordedStartedAt: string;
    recordedCompletedAt: string | null;
    reportedDates:
      | {
          availability: 'available';
          revision: number;
          startDate: { year: number; month?: number; day?: number } | null;
          finishDate: { year: number; month?: number; day?: number } | null;
        }
      | { availability: 'unavailable' };
    assessment?: { meaningRevision: 1; units: number | null };
    subject: {
      id: string;
      label: string | null;
      language: string | null;
    } | null;
    versionSubject: {
      id: string;
      label: string | null;
      language: string | null;
    } | null;
  }>;
  order: 'recorded_started_desc_id_desc';
  next: string | null;
  continuation: string | null;
  expiresAt: string | null;
}
```

`next: null` means end, including an empty first or later page. An empty first page has no continuation. Retain the
`continuation` handle until leaving this journey; it remains available on the last page. Call
`POST /v1/libraryDiary:cancel` with `{ continuation }` when clearing or replacing navigation. It returns
`{ cancelled: true }`, including a repeated cancellation or already expired handle. A `next` token is also a valid
cancellation handle. Cancel does not change sessions. Abort a superseded HTTP request and ignore its late response;
cancel an already returned navigation as well. A lost initial response can retain one slot until expiry.

Reopen exactly `GET /v1/progressSessions/{occurrence.id}?presentation=FULL&view=FULL`, or Eden
`client.v1.progressSessions({ sessionId: occurrence.id }).get({ query: { presentation: 'FULL', view: 'FULL' } })`.
This installed method returns the existing `progressSession` with current revision, exact values, accepted meaning,
current recording admission and independently authorized subject/version summaries. It verifies native owner,
partition, revision/pin and current source observations after rendering. Reopening does not require a live diary
continuation. It never selects the subject's newest session in place of the addressed occurrence.

Show `recordedStartedAt` as **Recorded start** and `recordedCompletedAt` as **Recorded completion**. Detail's existing
`startedAt` and `completedAt` have that same audit meaning. None is a person-reported historical date. The optional
historical-date owner supplies `reportedDates.availability: available`, with its independent journal
revision and accepted partial `startDate` and `finishDate`. Unknown dates remain `null`; unknown components remain
absent. Decision: project the installed journal's date columns in the same bounded session seek, preserving its
precision and independent revision while keeping recording order unchanged. Reflection remains on addressed detail.
Read or correct dates with the existing [journal methods](occurrence-reflections.md), including their exact
revision, retry and clear semantics; this reader adds no writer or historical-date sort. Navigation still works
when all dates are unknown. After a date correction, retry the current page or reopen the same journal; an edit
during page rendering yields the same `409 conflict` recovery as a progress correction.

The bounded occurrence row also returns its private `assessment:{meaningRevision:1,units}` value. Units are integers
0–20 in steps of 1 and display as `units / 2`; `null` units mean no current assessment. This field is read from the same
indexed progress-session row and is not derived from a public Subject vote or question.

Decision: unfiltered history remains readable when optional journal columns are absent; return only
`reportedDates: { availability: 'unavailable' }` when its revision/date columns are incomplete, and omit `assessment`
when its columns or stored meaning are unsupported. Available unknown dates remain null. Supported cleared assessment
units remain null and numeric zero remains a value. The response type above therefore also admits the unavailable
reported-dates object. No missing installation is repaired by GET. Addressed native progress and historical profile
presentation stay independent; journal reads/writes still require their own installed owner. A fixed nine-key catalog
probe per source observation selects only installed projections; neither reflection nor other session values are
serialized to discover installation. Recheck installation on the second observation rather than cache it.

## Currentness and recovery

Every page requires an authenticated active unfenced acting account, current authentication floor, current native
`progress_session:list` authorization and the `reading_progress` gate. There is no account selector. Continuations
bind operation, account, client, requesting principal, authentication epoch, exact scope set, limit and partition
epoch. They expire absolutely 15 minutes after navigation creation; fetching another page does not extend expiry.

This is a live keyset journey, not a historical snapshot. Corrections retain the key and expose the current revision
when revisited or reopened. Deletion between pages skips the retired occurrence. Deleting the cursor anchor does
not invalidate the seek: its exact microsecond recording time and ID are in the sealed token. Newer recordings
appear on refresh, not behind the current boundary. A newly committed recording with an older key can appear on a
later page. Edits during rendering produce `409 conflict`; retry the same cursor. No entire-library mutation fence
invalidates a journey for unrelated progress updates. Partition epoch changes, cancellation, overwritten expired
slots and expiry produce `409 stale_cursor`: clear saved tokens and restart at the first page.

Malformed, tampered, foreign-caller or changed-limit tokens produce `400 invalid_cursor`; clear them and restart.
Unknown query keys (including unsupported sorts) are `400 invalid_request`. Missing/invalid credentials are `401`;
lost scope or native permission is `403`. Clear private rows and detail on either; never fall back to another
account's cached data. Addressed missing/retired/foreign occurrences are concealed as `404`; remove the stale detail
and offer diary refresh. Detail's concurrent revision conflict is `409 conflict`; reload that occurrence.

Transient native authority, partition or catalogue failures use existing `503` problem codes, including
`semantic_not_ready`, `dependency_unavailable` and `deadline_exceeded`; preserve the last known page only while the
same account remains admitted, mark it stale and retry the same request. `503 overloaded` can also mean all eight
navigation slots are live: cancel a retained handle or wait until expiry. A cancelled or expired request cannot
revive navigation. Terminal account deletion blocks all reads/writes and the existing Library erasure worker drains
the navigation keys through its indexed owner phase. This does not claim complete shared erasure closure.

Subject/version labels come only from the native batched Semantic summary reader under current visibility. A
concealed, unavailable or unknown subject is `null`: show an unavailable-subject label with the occurrence's private
recording facts. Do not infer a title, current type or original meaning from IDs or raw unit strings. Labels are
compact (256 UTF-8 bytes, language 64); opening detail uses the full existing native presentation. Page summaries
are optional display, never authority for a session write. Missing current profile means unavailable/unsupported
recording advice at detail according to the existing accepted-meaning owner; it never guesses historical meaning.

### Film journal

A visible diary summary with current primary type `schema:Movie` includes `film: true`.
Omission leaves the ordinary diary presentation in place. This display hint says nothing
about the session's accepted profile or whether a linked version is a verified cut.
[Web viewing comparison](../../../apps/web/src/library/activity/private-diary/README.md#comparing-viewings-of-a-film)
uses only disclosed completed sessions with the same retained work ID on one page. A repeat
at row 26 belongs to the next page. The journal can separately open Progress
discovery for that subject and completed state, 20 rows per explicit page across periods.

In Progress → Completed for one exact Movie, [compare two chosen viewings](../../research/product-visits/screenreturn.md)
across pages of the same visit. Each selection or retry reads one private journal by
session ID under the current viewer’s list, session read, row open and journal read
permissions. Display the reported finish at its saved precision beside the recorded
start. An inaccessible journal cannot establish that no date was reported. Compare
linked versions only when both identities are visible. Only a current page row can
open a session and establish a return. The two readings stay in memory for this visit
and clear on departure or lost access. No automatic journal reads or writes follow
from paging.

With two dates selected, [compare private reactions](../../research/product-visits/watchnotes.md)
or refresh them explicitly. Each action reads those two [session journals](occurrence-reflections.md)
under the same permissions. The original viewing dates stay in place. Flag a newer
journal revision and show any revised finish with the affected screening. Display its exact
plain reflection and private half-point score, including zero. A cleared value,
an empty text and an unavailable journal are distinct. Hide, reselection, paging,
departure or lost admission dismiss the reactions. Neither text nor scores travel
with the dates. Open a session on the current page for the existing guarded editor.

[Planned films and viewing history](../../research/product-visits/watchlist.md) use separate
records. A planned Movie entry can coexist with completed sessions. The shelf owns the
status and audience. Progress owns each version link and completion. A private reaction
belongs to the addressed journal. A public log has its own publication action.

The same summary batch makes at most 50 constant type comparisons and adds at most
600 encoded bytes (`,"film":true` per displayed summary) inside the existing response bound.
Web History groups at most 25 rows in one pass and renders at most one comparison per film.
It retains no other pages and makes no additional reads until a person chooses a session.

#### Transfer a Letterboxd diary row

From an admitted History page, [review one screening](../../research/product-visits/screenmove.md)
or [prepare several screenings](../../research/product-visits/filmreview.md) in the
[Web transfer](../../../apps/web/src/library/activity/private-diary/film-transfer/transfer.tsx).
This requires list, read, create and complete on private sessions plus journal read and update.
An extracted eight-column UTF-8 `diary.csv` stays in the current reader visit. Opening it performs
no network request. A chosen title search uses ordinary Subject suggestions. Check the indexed
Movie, any available year and an optional version explicitly. A rewatch flag creates no extra
sessions. A known conflicting year blocks review. Missing dates remain unknown. Library never
takes dates from activity times, follows imported URLs or copies tags, scores or reviews.

Filter by source information or decision. Skip, revisit a skip, keep a draft and continue,
or review a single viewing. The next row follows that filter and wraps around. After a save,
drafts take priority. Reusing the last selected film requires an explicit choice on another
row with the same title and known year. Choose the version and date independently on each row.
Drafts and skips stay here when you close the dialog. They never run as a batch.

[Leaving a film review](../../research/product-visits/screenexit.md) counts kept and restored drafts
and skips across the whole CSV, even when a filter hides them. Clear, Open session and voluntary
History departure offer to keep working, download private progress or explicitly discard local
choices. Download leaves the decision open so you can check the file. Skipping a kept draft
asks before replacing that row alone. A verified session by itself needs no warning. Discarding
a review never removes journal records. Use Keep draft before leaving a matching form.

One confirmation starts a private minute session with no amount or total, checks its initial
active revision, completes it and optionally sets the finish at journal revision zero. This can
raise an existing entry’s activity. Its status and audience stay unchanged. These are separate
commands. An interrupted session may still need completion or correction. Retain each key and
body through uncertain replies. Read back the exact session and its journal before reporting
success. A changed record goes to the addressed editor. A lost reply can be retried in this
visit, even after dismissing the dialog. Leaving the visit loses the local file and retry state.

The short `boxd.it` code is opaque. Suppress repeated codes in the file and derive a stable start
key per account and code so the native receipt can protect a repeated submission while retained.
A different target with the same key conflicts. No permanent source registry exists. Distinct
links or manual records can describe one screening, so the viewer checks earlier viewings.
If repeated codes disagree on title, year, viewing date or rewatch, block the group.

Download [progress](../../../apps/web/src/library/activity/private-diary/film-transfer/progress-file.ts)
before leaving. Keep the CSV and private, unencrypted JSON together. Select the CSV again and
resume before making new choices. A viewer fingerprint limits accidental account mix-ups.
A source fingerprint binds choices to the same link, title, release year, log date, viewing date
and rewatch flag, independent of order. Keep the old file for missing rows. Changed draft
and skip choices drop out. Match each restored draft again and check its proposed date.

Progress files provide no authority to write. A possible prior write, even on a changed row,
leaves only inspection available. Check the recorded session against its current work, version,
completion and private date. A match describes current state only. Inspect changed source rows
in the original session. If no session ID returned, check History. Retry keys stay in the
original visit. Loss of reader, credentials or required admission retires the visit.

Work is linear in up to 2 MiB and 5,000 records, with eight displayed rows. Filtering scans the
bounded local preview. The first row beyond either limit rejects the file. Progress accepts
up to 4 MiB and 5,000 choices. Comparisons fingerprint at most 32 rows concurrently on this
device. Checking one saved reference reads one addressed session and its journal. A selected
work opens one completed Progress discovery page of 20 and its existing profile resolution. Another page
or an earlier journal needs an explicit request. A save costs one start, two addressed Progress
reads (including their bounded history and unit windows), one completion, at most one journal
patch with its own readback and a final journal read. Retry resumes at a missing response or
verification. [Native costs](../../../services/kernel/src/library/cost-progress.md#session-start)
apply to each operation independently of the file size.

## Native bounds and scenarios

The owner index is `(route, account_id, started_at DESC, session_id DESC)`. Initial and continuation statements use
separate fixed index range shapes. Each owner observation fetches at most `limit + 1` compact rows; a second bounded
observation fences concurrent edits after the shared summary batch. There is no subject scan, full-history count,
offset, per-row session read, unit/history walk or per-row release/profile read. At most 50 distinct subject/version
IDs enter one native summary batch. Native Access and Semantic maintain their own currentness/physical-work bounds.
Owner work is logarithmic index positioning plus bounded rows, independently of subject/history cardinality.

Only eight PK slots can exist per owner, including expired slots. Expired keys are logically retired and replaced
in place on fresh navigation; no unbounded age scan or new maintenance service is needed. Cancellation deletes one
exact owner/navigation key; terminal cleanup deletes at most eight. Slots contain no session facts, bearer tokens,
subject IDs or retained allow decision. Cursor input is capped at 2,048 characters; output at 65,536 encoded UTF-8
bytes, with bounded label fields and at most 25 occurrences.

`services/kernel/test/library/diary.test.ts` exercises real native session recording, multiple pages, ties, repeats,
active/completed/abandoned states, correction and addressed reopening, concealed subjects, other/anonymous/reduced
scope callers, client/limit binding, cancellation, deleted anchors, expiry and authentication fencing. Broader
frozen acceptance and the existing integrating Web diary's placement remain controller-owned.

## Opening a reported-year count

Decision: extend this same diary with `year?: number` (1–9999) and `month?: number | 'unallocated'`
(1–12 or the literal `unallocated`); omit month for the whole year. Month requires year. Preserve the
unfiltered recording-time/full-UUID order and page size, including existing callers and cancellation handles.
The actual `createKernelClient` method is `client.libraryDiary.get({ query: { year: 2020, month: 2, limit: 20 } })`;
its next request repeats year, month and limit with the opaque `cursor`. The mounted Eden method keeps its `v1` prefix.
`client.libraryDiary.$cancel.post({ continuation })` needs no filter fields. Web318 continued by Web142 remains the
only history interface; this delivery adds native filtering and client declarations, with Web adoption owned there.

Filtered rows use exactly the [reported-year summary](reported-year-summary.md) inclusion rule: valid explicit
Gregorian finish year, actual completed state and retained native occurrence identity. A year-only finish matches
only `month=unallocated` (and whole-year navigation); missing dates and incomplete occurrences match neither.
All twelve month counts and independent Subject distinctness remain summary-owned. Opening any returned `id` uses
the existing addressed Session/journal, including earlier repeats, as described above.

A filtered page includes `currentness: { state: 'snapshot', revision: string }`, comparable to the summary's
currentness. Replace the displayed summary if its revision differs before presenting the opened count as current.
The sealed cursor binds the exact year/bucket in addition to owner, authority, limit, partition and absolute expiry.
The existing all-time source revision is conservatively bound: any source mutation, even in another year,
invalidates filtered continuation with `409 stale_cursor`. A finish correction, completion change, retirement or
deletion therefore requires refreshing both counts and first page. Revision changes during rendering produce
`409 conflict`; retry the same request (a now-stale cursor still requires restart). No historical snapshot is retained.
Unfiltered navigation retains its live deletion/anchor and correction behavior. Cancellation and expiry use the
same eight slots for both forms; stale revision handles can still cancel their exact slot.

Summary and filtered diary use the installed all-time source generation, including reflection-only and assessment-only
journal corrections. Membership counts need no rebuild for these edits, but the old accepted occurrence revision
cannot remain a current navigation basis. Original command receipt replay performs no source mutation and preserves
this generation even after a newer correction. Reconcile the original receipt by its exact Session, key, body and
journal revision before reading current values; a repeat's latest Session never substitutes for that identity.
An aborted page checks its request lifetime before either observation, before allocating a slot and after encoding.
A slot committed immediately before cancellation remains bounded until original cancellation or absolute expiry.

Two partial native indexes seek `(route,account_id,journal_finish_year[,coalesced-month],started_at DESC,session_id DESC)`
for valid completed rows. Coalesced month 13 is an internal indexed key only; the public value is `unallocated`.
The whole-year and bucket queries use separate shapes, with the microsecond time/full-UUID boundary in the index range.
Source updates maintain these indexes in the same transaction as the installed summary trigger. There is no second
statistics engine or per-owner preparation on GET. Existing incomplete summary coverage yields `503 dependency_unavailable`.

For page cap L=25, each of two owner observations receives at most L+1 compact source rows (52 total), including
empty/final pages. The first observation retains at most 26 rows; response construction retains at most 25 occurrences,
50 unique Subject/version IDs and their one native summary batch. Two shared summary coverage probes each address the
installation, all-time owner, reported-year owner and shelf gate keys. Existing account locks/authority reads and native
Access/Semantic disclosure work remain charged; the second observation rechecks source rows, revision and coverage.
Serialization retains bounded compact rows plus at most 65,536 output UTF-8 bytes and 2,048 characters per input token.
Expiry, stale revision and invalid binding do no history scan; cancellation addresses one navigation key, expiry reuses
one of eight slots, and terminal cleanup deletes at most eight. No occurrence payload is retained in a slot. Request
retry repeats this bounded work and does not refresh the absolute 15-minute lifetime. PostgreSQL B-tree positioning,
lock waits, nested native authorization and summary rendering remain real costs; unrelated history increases index
depth, not page rows. One-time index installation scans the retained table and builds both indexes under migration
locking; subsequent writes pay two native index updates rather than a new aggregate or maintenance workflow.

The focused diary test now exercises typed year/month/unallocated requests, repeats across pages, summary revision
agreement, addressed reopening, filter substitution, cancellation, correction, retirement and invalid query shapes.
`services/kernel/test/library/diary-continuity.test.ts` composes maintained derivation with two repeats, partial/unknown
dates, independent private reflection/assessment, null/zero, stale revisions, exact original receipt replay after a
newer correction, year/unallocated movement, historical profile presentation, concealment, eight-slot exhaustion,
absolute expiry/reuse, original cancellation, terminal cleanup and optional journal installation.
Whole-caller rows/buffers/bytes at native64/512/4096, nested disclosure/lifecycle work and Web acceptance remain unmeasured
and deferred to integration. Reference comparison read `legacy-final:apps/web/features/library/reading-stats.tsx`
(twelve visible months), Yamtrack `src/app/statistics.py` (explicit date range selection) and Ryot
`apps/frontend/app/components/routes/media-item/displays/history-item.tsx` (individual history identity), from the
registered `shelves` reference checkouts. These supply journey comparisons only; no reference code was copied.

Decision: the all-time summary supplies no finish-precision distribution; show precision only for selected reported-year/month buckets and never infer it from received rows.
