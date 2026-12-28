# Private book reports

Open **Library → Activity → Statistics → Reading Insights**. **My reading** uses your
reported book finishes. The [other panels](reading-insights.md) cover all media.
Open a month from History to carry that month into Insights. The History link in
the report takes you back to the corresponding year or month.

- Select **Date range** under **Month** to include exact finish dates between two
  days. Start in the selected year and end in that year or a later one.
- Choose **Genre**, select a group and switch to **Author** to see who you read
  in that genre. Select the filter above the report to remove it. Switch **Chart**
  to **Table** for counts without bars. One book can have multiple tags or authors.
- Choose **Book** and select a work. Change the grouping to **Edition**, **Translator**
  or **Language** to compare recorded versions. **My language** accepts a language
  code you supply. It compares primary language subtags, including multilingual books
  with at least one match.
- **Another year** compares the same month or the two full years. **Planned and owned**
  compares finishes against your current shelf. **Unfinished books** compares against
  all your abandoned sessions. Choose **Reason for stopping** to explore your feedback
  on those books.
- Select a number’s label to visit the corresponding [yearly goal](yearly-goals.md).
  Goal progress always uses the complete year. Filters and comparisons stay in this visit.

## Preview an image

For a whole year or month, choose **Preview image**. Start with no books selected.
Select individual books or use **Select all books** and deselect any to withhold.
Every choice covers the included rereads of that exact selection. Finishes without an
available title are always withheld. Only the primary period contributes to the image.

The preview recalculates amounts, dates and groups for that selection. Choose the fields
to include. **Books finished** starts on. A group breakdown is optional and may reveal
personal preferences or feedback. Title and edition lists stay out of the image.
Changing books resets the field choices. **Download PNG** saves the reviewed image
locally. There is no upload or public post.

## Personal agents

Use the reader’s authorized Kernel client and a cancellable signal. The programmatic
report uses the same aggregation as Web. One call follows every required page, including
pages that contribute zero books.

```ts
import { readReadingReport, readingReportImage } from '@rezics/client/reading-report';

const report = await readReadingReport(client, {
  year: 2026, month: 3, chart: 'genre', compareYear: 2025,
  cohorts: ['planned', 'owned'], reviewBooks: true,
}, signal);
const [march, previousMarch, planned, owned] = report.series;
const overlap = report.ownedAndFinished;
const review = report.review!;

// Present review.entries privately. The reader chooses the IDs for this report.
function preview(approvedIds: ReadonlySet<string>) {
  const selected = review.selected(approvedIds);
  if (selected.books === '0') return null;
  return readingReportImage(
    { ...selected, month: report.month, filtered: true, breakdown: null },
    { books: true, pages: selected.pages !== null },
  );
}
```

Show the SVG and its alternative text to the reader before saving. Keep approval local
to this exact report. Never persist an account’s rows, book choices or cursors in a
shared cache. A new visit or changed authority starts a fresh report.

For a date interval use `{ year: 2026, range: { from: '2026-12-31', through: '2027-01-15' } }`.
Omit month and comparison year. For a custom chart, take a key from a previous
`groups` entry and pass `filters: [{ chart: 'genre', key }]` with `chart: 'author'`.
All active filters must match. A reason filter applies only to abandoned sessions.
Use the exported `readingCharts` list for supported groupings. Supply `language` for
`home` and include `abandoned` in `cohorts` for `reason`.

For an interactive agent use `createReadingReport(options)` and
`readingReportReader(client)`. Await one `walk.step(reader, signal)` at a time.
A null result means continue. Show `walk.examined` as source records checked.
Retry an interrupted step on the same walk with a fresh signal. A changed generation
or expired cursor requires a new walk. After denial, discard all private state.
Transport failure, denial and an empty population have different meanings.

## Source and interpretation

| Value | Evidence and limits |
| --- | --- |
| Books | Retained completed sessions with accepted book or edition profiles and a valid explicit finish year. Each reread counts. The [year summary](reported-year-summary.md) separately covers dates missing across all media. |
| Dates | A year-only date can contribute to the year. A month requires an explicit month. A range requires an exact day. `unallocatedDays` counts imprecise finishes in years checked before filtering. |
| Streak | Longest run of consecutive distinct reported finish days in the selection. Two finishes on one date count as one day. No exact dates means unknown. This cannot establish daily reading activity. |
| Pages and time | Sum captured scalar amounts with the accepted unit meaning. Totals, page percentages, publication lengths and clocks cannot supply missing amounts. Zero is known. Missing amounts are counted alongside a subtotal, with null when none are known. |
| First or repeat | Compare completed book sessions for the same stored Subject across years. An earlier finish must be certain. A first read needs no other possible earlier or overlapping finish. Ties and ambiguous partial dates remain unknown. |
| Shelves | Planned uses the pinned entry state role. Owned counts one selected Subject with a live owned copy, regardless of copy count or purchase history. Overlap counts distinct exact selected Subjects after filtering. |
| Catalogue | Current readable Global statements. Genre, tags and credits use direct identities. A selected version can supply edition data only with direct edition evidence. A reader selection alone cannot establish a catalogue relationship. Translation requires a translator credit. Missing credits leave translation unknown. Publication decade uses the stored Subject’s Gregorian year. |
| Publication | A configured `KERNEL_BOOK_PUBLICATION_SCHEME` and [publication evidence](../../services/kernel/src/semantic/book-lifecycle.md) distinguish serial format and status. A serial without status stays serialized. Missing evidence leaves status unknown. |
| Country | The released book profiles have no country-of-origin evidence. This chart shows unknown. Language, setting, market and the reader’s locale cannot establish origin. |
| Feedback | Current personal answers for the exact selected Subject, including unshared feedback. An explicit empty warning list means none observed. Omission remains unknown. Reasons describe present feedback on abandoned titles, independent of the abandonment date. |
| Ratings | My score is the private journal assessment for that finish. Rating difference uses the current counted standard Work vote and published Global mean on the same 0–10 scale, revision 1, with at least five ratings. The mean can include the reader. Missing votes, redirected targets, edition rollups and suppressed figures stay unknown. |

## Owner API

`GET /v1/libraryReadingReport` (`library_reading_insights.report`) exposes one
private, no-store step as `client.libraryReadingReport.get({ query })`. The
[shared contract](../../packages/operations/src/reading-report.ts) accepts a Gregorian
`year` (1–9999), a `cohort` (`read`, `planned`, `owned`, `abandoned`) and `detail`
(`activity`, `catalogue`, `feedback`, `both`). Optional fields are `titles: 'show'`,
`scores: 'compare'`, `repeat: 'classify'` and an opaque `cursor`. Catalogue detail can
include visible book and edition captions independently of the title review option.
The report omits journal reflections. The caller cannot supply an account ID.

Reading requires the current owner, `reading_progress` and `progress_session:list`.
Shelf comparisons additionally require `personal_library` with `library_entry:list`
or `copy:list` respectively. Score comparison requires `personal_library` and
`rating:vote`. Subject disclosure and rating publication keep their native checks.
Authorization and Library generation are checked again on each step. Catalogue,
ratings, goals and the other panels have independent observation times.

Follow `next` until null, passing the same parameters and identity. The cursor expires
after 15 minutes. The [cost record](../../services/kernel/src/library/cost-progress.md#private-reading-reports)
describes the page limits, date indexes, storage and coverage checks. A failure or
partial walk cannot supply a population total.
