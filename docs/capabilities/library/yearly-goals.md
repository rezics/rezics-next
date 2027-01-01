# Yearly goals

In **Library → Activity → Statistics**, open **Yearly goals**. Choose a year, then choose
**All completions**, **Books finished**, **Pages** or **Listening time**. Each has a separate
target. To set a goal of 25½ hours, choose **Listening time**, select **Edit target**,
enter `25:30:00` and save. You can also enter a whole number of hours. A target can exceed 24 hours.
Clearing a target leaves the other three targets and the underlying history intact.

## Native contract

One authenticated Library owner can set a target per Gregorian year (1–9999) and metric.
Every completion belongs to its reported finish year. Repeats count separately. An undated
completion needs a finish year before it can contribute. The command clock never supplies it.

| Metric                                        | Positive integer target | Progress                                                                  |
| --------------------------------------------- | ----------------------: | ------------------------------------------------------------------------- |
| `completed_consumption_occurrences` (default) |                 1–1,000 | All explicit completions in the [reported year](reported-year-summary.md) |
| `books`                                       |                 1–1,000 | Completed book sessions                                                   |
| `pages`                                       |             1–1,000,000 | Logged page amounts from those sessions                                   |
| `seconds`                                     |            1–36,000,000 | Logged audiobook playback seconds from those sessions                     |

The three book metrics use the [private reading report](reading-report.md) for the year, with the
`read` cohort, activity only and no month or category filter. The goal response includes
`progress: { state: 'reading_report' }` for these metrics. Read the complete report independently.
A measured amount needs the corresponding accepted unit. A percentage, publication length or
audiobook duration cannot supply a missing progress amount. Show missing coverage with the logged
subtotal. A failed or unfinished report leaves the target editable and progress unavailable.

The `reading_progress` gate applies to reads and updates. Reading requires `progress_session:list`.
The native actions withhold editing and clearing without `progress_session:update`. The command
checks that scope and current owner authority again on each attempt, including receipt replay.

The current target revision is a separate fence from the reported-year summary generation. Clearing a target sets its
active value to null and increments its revision. The row remains as a tombstone. Recreating a target therefore cannot
make an earlier revision current again. A set or clear is an owner-scoped Library command with the existing immutable
command receipt. Retrying an uncertain request uses the same idempotency key and body to resolve its original result.
A stale expected revision returns `409 conflict` and never overwrites the current value. Reusing an idempotency key with
different input returns `422 idempotency_conflict`.

`GET /v1/libraryYearlyCompletionGoal?year=2026` reads the selected year's target and composes it with the existing
reported-year summary. The query accepts exactly one `year` without leading zeroes and at most one `metric`.
For example, `GET /v1/libraryYearlyCompletionGoal?year=2026&metric=pages` reads the separate page target.
Responses are private, uncached and limited to 20,480 bytes. Counts and revisions are decimal strings so large native
quantities stay lossless. The following all-media example omits the monthly buckets and some summary fields.

```json
{
  "year": 2026,
  "metric": "completed_consumption_occurrences",
  "viewer": {
    "state": "owner",
    "actions": {
      "editTarget": { "allowed": true },
      "clearTarget": { "allowed": false, "reason": "no_target" },
      "navigateYear": { "allowed": true }
    }
  },
  "target": { "state": "set", "target": 24, "revision": "3" },
  "progress": {
    "state": "available",
    "summary": {
      "completedOccurrences": "0",
      "repeatOccurrences": "0",
      "completedOccurrencesWithUnknownProfile": "0",
      "finishPrecision": { "year": "0", "month": "0", "day": "0" },
      "coverage": {
        "nativeSessions": "complete",
        "completedOccurrencesWithMissingFinish": "0",
        "completedOccurrencesWithUnsupportedFinish": "0",
        "otherHistory": "unavailable",
        "unitMeaning": "not_evaluated"
      },
      "currentness": { "state": "snapshot", "revision": "summary-generation" }
    }
  }
}
```

The actual summary also includes distinct completed subjects, initialized and retained session counts, calendar and
date-source labels, all twelve monthly buckets, and the unallocated month bucket. Known zero is reported as `"0"`.
Missing and unsupported finish coverage remain separate from the count. Other history remains unavailable.
The native summary generation identifies progress currentness independently of the goal revision.

An absent target is `{ "state": "none", "revision": null }`. A cleared target remains `none` with its latest revision.
An uninstalled target table is `{ "state": "unavailable", "reason": "not_installed" }`. When the
target remains readable but the summary cannot provide a current result, progress is
`{ "state": "unavailable", "reason": "summary_unavailable" }`. The owner can still edit the target. A refresh after
summary-generation change rereads progress and does not mutate the goal.

`PUT /v1/libraryYearlyCompletionGoal` requires the `idempotency-key` header (3–1024 characters) and a body in the following format.

```json
{
  "year": 2026,
  "metric": "completed_consumption_occurrences",
  "target": 24,
  "expectedRevision": null
}
```

`expectedRevision: null` means the caller reviewed an absent target. An existing target must be edited or cleared with
its positive decimal-string revision. Set and clear both use this endpoint. Clearing requires `target: null` and a
non-null expected revision. Extra fields, fractional or coercive values, unsupported metric names, and out-of-range
years or targets are invalid. A successful response reports the accepted year, metric, nullable target and new revision.
Unauthorized, forbidden, stale-revision (`409`), reused-key (`422`), erased-receipt and unavailable dependency outcomes
remain distinct.

## Personal agents

Use the generated client with the reader’s authorization. Send an update only after the reader has reviewed the
target for this metric and year. An absent target can have a revision after a previous clear.

```ts
const goal = client.libraryYearlyCompletionGoal;
const query = { year: 2026, metric: 'pages' } as const;
const { data } = await goal.get({ query, headers: { authorization } });
if (!data || data.target.state === 'unavailable' || !data.viewer.actions.editTarget.allowed)
  throw new Error('This target cannot be edited.');
const change = { ...query, target: 12500, expectedRevision: data.target.revision };
const headers = { authorization, 'idempotency-key': JSON.stringify(crypto.randomUUID()) };
const result = await goal.put(change, { headers });
```

To compare progress with this target, call `readReadingReport(client, { year: query.year })` from
`@rezics/client/reading-report` with an authorized client. The first series carries `books`, `pages`,
`seconds` and the missing amount counts. Retain nulls and display `unsupported` separately.

For an uncertain outcome, retry the same `change` with the original `headers`. Resolve the receipt
before reading back current state. On conflict, read and review the current target before proposing a
new change. To clear, use `target: null` with the revision of the selected set target and a fresh key.

## Bounds and lifecycle

A second metric in one year requires a separate revision and a separate erasure key. The primary key includes route, owner, year and metric. Each goal read or compare-and-set
still addresses one indexed row with logarithmic seek cost. Owner checks, partition admission, command
receipts and dispatch retain their existing costs. Only the default read pays for the reported-year
summary. Book progress separately pays for every page of the reading report. The erasure phase takes
at most 100 composite keys per page, including cleared targets. At most 39,996 targets can exist per
owner, requiring at most 400 such pages, independent of session history. The shared command receipt
lifecycle remains with Library.

## Web page

The address keeps both year and metric, for example `/en/library/goals?year=2026&metric=books`.
The all-media view separates target revision from reported-year progress, shows all twelve monthly buckets and the
unallocated bucket, and links those buckets to the existing History destination. Decimal-string counts and revisions
remain strings in presentation. A missing summary does not hide an editable target.

When the summary reports missing finish dates, the link above the months opens
[History’s all-years review](../../../apps/web/src/library/activity/private-diary/README.md#reviewing-missing-finish-dates).
Returning from a correction reads the same goal year again. Its target stays independent of journal changes.

The page shows edit and clear actions only when the current native viewer actions allow them.
A stale revision, refused proposal, key conflict or erased receipt starts one read of that year's current target
and metric. Keep its distinct outcome and the proposed value for review. Load the current revision before a new
command, then wait for explicit confirmation. A failed read retries only the read. An uncertain command retains its
original body and idempotency key for exact retry. Receipt resolution precedes current-state readback. Replacing the
selected year, metric or current viewer retires callbacks and private page state.

Web uses the generated `KernelClient` through a prepared private BFF with no-store responses and
abortable browser visits. Private snapshots stay in mounted state. An uncertain retry retains the
sealed original dispatch credential, sender and encoded idempotency header.
