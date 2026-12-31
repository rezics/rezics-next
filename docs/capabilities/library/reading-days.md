# Reading days

Open **Library → Activity → Statistics → Reading Insights**. In **Reading days**,
check **Today** and the displayed time zone. Choose a date on which you read and
select **Add check-in**. The record is private. It has no book, note or duration.

Use **Check-in history** to find an older entry. **Move check-in** changes its date.
**Remove check-in** asks for confirmation. You can also select a date directly to
see whether the journal already covers it. Correct a book’s start or finish in the
journal. Removing a check-in leaves journal dates in place.

## What counts

Each distinct calendar date through today counts once across all years. The sources
are private check-ins, exact journal start dates for retained book sessions, and
exact finish dates for completed book sessions. A date can have several sources.
A month, a year, a progress update, a planned date or a clock timestamp cannot
establish a reading day. Add check-ins for intervening days you actually read.

**Current streak** counts consecutive dates ending today, or yesterday while today
is still open. **Through** shows which one. A gap before yesterday resets the
current count to zero. **Longest streak** covers all recorded dates through today,
including past runs. Zero means there is no matching record. The [book report](reading-report.md)
separately counts consecutive **finish** dates within the chosen period.

Web uses the device’s time zone and the service clock at the latest read. Choose
**Refresh reading days** after midnight or a change on another device. Saved dates
stay fixed across time zones and daylight-saving changes. After travel a check-in
may fall after today. It can still be moved or removed and will count when its date
arrives. Adding or moving to a future date is unavailable.

## Personal agents

On the explicit `library` topic use [the Library guide](../../../apps/web/public/agents/skills/rezics-library/SKILL.md#check-a-day-or-a-streak).
With `agent_progress:read`, `library_reading_days` returns one native page and a continuation
bound to zone, source, generation and edit advice. Follow it even at the boundary between
sources. `library_reading_streak` advances the SDK walk by at most two pages per call. A
dispatcher keeps one private walk with one entry per distinct day. End a pending visit with
`cancel: true` and the same selection and cursor. Cancellation discards the evidence locally
and sends no request. A new visit replaces the previous one. After 15 minutes idle the
cursor expires. The final call orders the distinct dates.
A new process must restart or use the page tool. Discard a partial count on restart.

For an approved change, `library_reading_day_save` adds or moves a check-in and
`library_reading_day_remove` requires explicit discard access. Both require
`agent_progress:write` when paired. The service’s `canEdit` reports account access.
The returned `actions` reflect the host’s narrower tool selection. Neither authorizes a
specific change. Each command makes one PUT. Start a fresh read after receiving the receipt.

Use an authorized Kernel client with the owner’s current permission. Supply the
reader’s IANA time zone. Read before offering a change and present the exact date
and action for approval. A check-in is independent of progress and journal edits.

```ts
import { readReadingStreak, changeReadingDay } from '@rezics/client/reading-days';

const zone = 'America/Los_Angeles';
const streak = await readReadingStreak(client, zone, signal);
const { current, through, longest, days, today } = streak;
const day = streak.daysByDate.get(today);
if (streak.canEdit && !day?.revision && confirmed) {
  const change = { from: null, to: today, revision: null, zone };
  const key = crypto.randomUUID();
  const outcome = await changeReadingDay(client, change, key, signal);
  if (outcome.kind === 'applied') {
    const updated = await readReadingStreak(client, zone, signal);
    // Show the refreshed counts, including today's sources.
  }
}
```

A date’s `started` and `finished` flags record journal evidence. Only a non-null
`revision` belongs to a check-in. Use the last observed revision with
`{ from, to, revision, zone }` for an approved move or set `to: null` to remove.
Removal retains the check-in in [Trash](lifecycle.md). Restore needs a free day
and issues a fresh revision. Moving a date is a correction to the existing record.
Use a fresh key for each new intent. An occupied destination or outdated revision
returns `changed`. Read again before proposing a correction. After `uncertain`,
keep the original identity, body and key for retry. A replay acknowledges the
original write even if a later edit changed the record. Stop on `denied`,
`invalid`, `erased` or `key_conflict`.

For progress feedback use `createReadingDayWalk(zone)` and `readingDayReader(client)`.
Call `walk.step(reader, signal)` until it returns a streak. A null step means continue,
including after pages with no exact dates. `walk.examined` counts source records.
A transport retry can reuse the unconsumed page. Discard the walk on changed
generation, revoked access or caller replacement. Keep results private to the visit.

## Owner API and retention

`GET /v1/libraryReadingDays` (`library_reading_day.list`) requires `progress_session:list`.
Read both `source=checkins` and `source=journal` through their own null `next` cursors.
Use only pages with the same generation and permissions. `observedAt` is the service
clock in Unix milliseconds. The [bounded read](../../../services/kernel/src/library/cost-progress.md#reading-days)
returns dates and check-in revisions without titles, session IDs or journal text.

`PUT /v1/libraryReadingDays` (`library_reading_day.update`) requires
`progress_session:update` and a structured string `Idempotency-Key`. The SDK quotes
the key for you. Both routes require the current account and `reading_progress`.
The API accepts no account selector. A move commits both date changes together.
The private change event carries no reading dates.

The private archive’s `readingDays` section includes check-in dates and revisions.
Review each date before deliberately adding it back. A saved revision grants no
authority to change an entry. Account erasure removes check-ins. Journal dates
follow their own journal retention and corrections.
