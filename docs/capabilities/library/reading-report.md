# Private book reports

Open **Library → Activity → Statistics → Reading Insights**. **My reading** uses your
reported book finishes. The [other panels](reading-insights.md) cover all media.
For your all-time streak, open [Reading days](reading-days.md) below the report.
Open a month from History to carry that month into Insights. The History link in
the report takes you back to the corresponding year or month.

- Select **Date range** under **Month** to include exact finish dates between two
  days. Start in the selected year and end in that year or a later one.
  Under **Compare with**, choose **Another date range** to compare two periods. The
  second period can start in any year. Set both ranges and choose **Apply**. Each
  includes its first and last day. Overlapping dates count in both columns. A partial date
  stays outside the totals. Each period reports its own missing dates.
- Choose **Genre**, select a group and switch to **Author** to see who you read
  in that genre. Select the filter above the report to remove it. Switch **Chart**
  to **Table** for counts without bars. One book can have multiple tags or authors.
- Choose **Book** and select a work. Change the grouping to **Edition**, **Translator**
  or **Language** to compare recorded versions. **My language** accepts a language
  code you supply. It compares primary language subtags, including multilingual books
  with at least one match.
- **Another year** compares the same month or the two full years. **Planned and owned**
  compares finishes against your current shelf. See how many of the matches
  include a copy you marked as purchased and how many lack an answer. **Unfinished books** compares against
  all your abandoned sessions. Choose **Reason for stopping** to explore your feedback
  on those books.
- Select a number’s label to visit the corresponding [yearly goal](yearly-goals.md).
  Goal progress always uses the complete year. Filters and comparisons stay in this visit.

## Compare book lengths

Choose **Book length (pages)**, **Word count** or **Character count** under
**Group by**. The initial group sizes are 200 pages, 50,000 words and 100,000
characters. Change the number per group and select **Apply**. The displayed
ranges belong to the applied size. **Use default** restores just this unit.

For example, enter 250,000 as `250000` in **Characters per group**. The groups
are under 250,000, 250,000–499,999, 500,000–749,999 and 750,000 or more. Select
a range and switch to **Genre** to explore just those books. Missing evidence
stays in **Unknown**. Changing the size clears that unit’s filter and starts a
fresh image selection. Other filters and group sizes stay in this visit.

Page length uses a positive whole session total or the edition’s page count.
Words and characters use separate reported counts for the exact work or edition.
A translation needs its own counts. Catalogue values must be unambiguous whole
quantities in unit `1`. A contributor may still have supplied an estimate.
No ratio converts between units. These groups do not affect recorded reading
progress or goals.

## Preview an image

For a whole year or month, choose **Preview image**. Start with no books selected.
Select individual books or use **Select all books** and deselect any to withhold.
Every choice covers the included rereads of that exact selection. Distinguish
same-title editions using their languages, publication year, last exact finish
and **Open edition** links. Leave indistinguishable records unchecked. Finishes without an
available title are always withheld. Only the primary period contributes to the image.

The preview recalculates amounts, dates and groups for that selection. Choose the fields
to include. **Books finished** starts on. A group breakdown is optional and may reveal
personal preferences or feedback. Title and edition lists stay out of the image.
Changing books resets the field choices. **Download PNG** saves the reviewed image
locally. There is no upload or public post.

## Read one page with an agent

In the [reading topic](../../../apps/web/public/agents/skills/rezics-reading/SKILL.md#read-one-page-with-an-agent),
ask which records the reader wants this host and model to see. Call `reading_report`
with the approved `selection`. For example, this request returns reported finish
dates and amounts for one page of 2026 book completions, including rereads.

```json
{"selection":{"year":2026,"cohort":"read","detail":"activity"}}
```

Every page needs a current reader and, for a paired host, `agent_progress:read`.
The year is required for every cohort. Only `read` uses it as a filter.
`abandoned` covers all years. `planned` and `owned` cover the current Library
and each needs `agent_library:read`. For a saved host rule set `tool` to
`reading_report` and `read` to the full object above. This fixes the selection
and leaves the top-level `cursor` available for paging.

Ask separately before adding any of these fields to the selection.
The trusted host receives the native page, which can already contain journal
scores on finishes, purchase answers on holdings and warnings or reasons in
feedback. The tool applies the `include` options locally before returning
evidence to the model.

| Selection | Evidence released to the agent |
| --- | --- |
| `detail: "catalogue"` | Current dimensions, including readable book and edition identifiers and labels even without `titles`. |
| `detail: "feedback"` | Current private mood, pace, difficulty and focus answers, including unshared answers. Only `abandoned` includes reasons for stopping. Use `"both"` for catalogue and feedback. |
| `includeWarnings: true` | Potential spoilers with feedback or both. |
| `titles: "show"` | A readable title and optional edition caption. |
| `repeat: "classify"` | For `read`, first or repeat across years when known. |
| `includeAssessments: true` | For `read`, private journal `assessmentUnits` for that finish. Divide by two for a score out of ten. |
| `scores: "compare"` | Requires `agent_ratings:read` for the current counted Work vote and published Global mean. Compare `ownUnits / 2` with `globalMean`. A null pair stays unknown, even with a journal assessment. |
| `match: "owned"` | For `read`, check version compatibility and return an equality key. Progress read access suffices for this step. It reads no holdings. |
| `includePurchases: true` | For `owned`, the reader’s purchase answer for the holding, including unknown. |

Keep the same account, session and selection. Pass the complete `next` as
`cursor` until null, even when `booksOnPage` is zero. Count each successful
page once. `examined` and `unsupported` describe source coverage. A count-only
planned or abandoned page omits `rows`. Preserve exact decimal strings, zeros
and partial dates. Retry an interrupted page with the same arguments after any
indicated delay. On changed access, revision, invalid or expired cursor or a
repeated position discard partial results. Restart only with current approval.

For a holding comparison, complete separate `read` and `owned` walks with the
same Library revision. Count distinct matching `key` values. A finish key alone
can never confirm ownership. An unverified edition can prevent a match. Keep
these keys, cursors and evidence private to this visit. Ratings and catalogue
facts can change between requests. Report partial coverage if stopped early.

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
const { ownedAndFinished, purchasedAndFinished, unknownPurchaseAndFinished } = report;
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

Use each review entry’s optional `editionCaption` and `lastFinish` for private
identification. An entry ID is only an equality key within this observation.
Show the SVG and its alternative text to the reader before saving. Keep approval local
to this exact report. Never persist an account’s rows, book choices or cursors in a
shared cache. A new visit or changed authority starts a fresh report.

For a date interval use `{ year: 2026, range: { from: '2026-12-31', through: '2027-01-15' } }`.
Omit month and comparison year. To compare another interval on the same Library revision,
add `compareRange: { from: '2026-01-01', through: '2026-01-16' }`. Each interval walks its own
year indexes, including when the periods start in the same year. Only the first requests titles
for image review when enabled. For a custom chart, take a key from a previous
`groups` entry and pass `filters: [{ chart: 'genre', key }]` with `chart: 'author'`.
All active filters must match. A reason filter applies only to abandoned sessions.
Use the exported `readingCharts` list for supported groupings. Supply `language` for
`home` and include `abandoned` in `cohorts` for `reason`.

The SDK uses `length` for pages, `words` for words and `characters` for characters.
Set `bucketWidths` independently with integer sizes from 1 through 1,000,000,000.
The SDK applies these to all series and to the approved image subset. Use the
selected subset’s groups for an image and give the breakdown a title naming the
unit. Four intervals bound each distribution, and an image includes at most three
rows. Keep the whole group key when filtering. The key carries its unit and
original width. Supplying a conflicting width or unit raises a range error.

```ts
import { readingLengthRanges } from '@rezics/client/reading-report';

const characters = 250_000;
const ranges = readingLengthRanges('characters', characters);
const sizes = await readReadingReport(client, {
  year: 2026, chart: 'characters', bucketWidths: { characters },
}, signal);
const genres = await readReadingReport(client, {
  year: 2026, chart: 'genre',
  filters: [{ chart: 'characters', key: ranges[1]!.key }],
}, signal);
```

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
| Shelves | Planned uses the pinned entry state role. Owned counts one selected Subject with a live owned copy, regardless of copy count or purchase history. Overlap counts distinct exact selections after filtering. Among these, purchase means at least one live owned copy marked purchased. If none is marked purchased and any lacks an answer, purchase is unknown. Otherwise the owner recorded other acquisition methods. This is self-reported. All three counts are null without the owned comparison. |
| Catalogue | Current readable Global statements. Genre, tags and credits use direct identities. Direct editions share the **Book** group only through a single readable direct Global `schema:exampleOfWork` relation to the same Book. Each edition keeps its own identity, language, publication year, translator and length. A version on a work session must pass that same relation check. Otherwise the work retains its finish and no version title, feedback or holding match is inferred. Translation requires a translator credit. Missing credits leave translation unknown. Publication decade uses the resolved work’s Gregorian year, falling back to the directly recorded edition for unlinked editions. |
| Publication | A configured `KERNEL_BOOK_PUBLICATION_SCHEME` and [publication evidence](../../../services/kernel/src/semantic/book-lifecycle.md) distinguish serial format and status. A serial without status stays serialized. Missing evidence leaves status unknown. |
| Country | Use the Book’s direct Global `schema:countryOfOrigin` statements with readable Country targets. More than one origin can count. Missing evidence remains unknown. Language, setting, market and the reader’s locale cannot establish origin. |
| Feedback | Current personal answers for the exact selected Subject, including unshared feedback. An explicit empty warning list means none observed. Omission remains unknown. Reasons describe present feedback on abandoned titles, independent of the abandonment date. |
| Ratings | My score is the private journal assessment for that finish. Rating difference uses the current counted standard Work vote and published Global mean on the same 0–10 scale, revision 1, with at least five ratings. The mean can include the reader. Missing votes, redirected targets, edition rollups and suppressed figures stay unknown. |

## Owner API

`GET /v1/libraryReadingReport` (`library_reading_insights.report`) exposes one
private, no-store step as `client.libraryReadingReport.get({ query })`. The
[shared contract](../../../packages/operations/src/reading-report.ts) accepts a Gregorian
`year` (1–9999), a `cohort` (`read`, `planned`, `owned`, `abandoned`) and `detail`
(`activity`, `catalogue`, `feedback`, `both`). Optional fields are `titles: 'show'`,
`scores: 'compare'`, `repeat: 'classify'`, `match: 'owned'` and an opaque `cursor`.
Request `match` on the read series before matching it to holdings. This checks
version relationships even for activity-only requests. Without these checks,
a work paired with a version cannot share a holding key. Catalogue detail can
include visible book and edition captions independently of the title review option.
The report omits journal reflections. The caller cannot supply an account ID.

Reading requires the current owner, `reading_progress` and `progress_session:list`.
Shelf comparisons additionally require `personal_library` with `library_entry:list`
or `copy:list` respectively. Score comparison requires `personal_library` and
`rating:vote`. Subject disclosure and rating publication keep their native checks.
Authorization and Library generation are checked again on each step. Catalogue,
ratings, goals and the other panels have independent observation times.

Follow `next` until null, passing the same parameters and identity. The cursor expires
after 15 minutes. The [cost record](../../../services/kernel/src/library/cost-progress.md#private-reading-reports)
describes the page limits, date indexes, storage and coverage checks. A failure or
partial walk cannot supply a population total.
