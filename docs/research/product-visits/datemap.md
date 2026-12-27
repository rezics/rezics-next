# Which day had the map?

[Current contract](../../../apps/web/src/knowledge/writing.md#journal-in-notes)

Use **Notes → Journal → Month** when the clue is roughly when you wrote
something. A writer remembers a map from a reading group in October. A much
busier November, a year later, fills the first screen. Paging through the
archive tells the writer very little about October. If the clue is instead
a phrase in the writing, search the archive first.

## What the calendar tells you

I inspected public source and help pages. These describe different products
and platforms. I did not run a vendor client or access a private journal.

**Memos.** At [d45e355, MIT](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE),
[CalendarView](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/CalendarView/CalendarView.tsx)
keeps the month and open day in the URL. The desktop panel can close back
to the month. On a phone the day sits below the grid, defaulting to today
or the first of the viewed month. A failed read has a separate recovery path.
The [month query](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/CalendarView/useMonthMemos.ts)
combines the collection filter with a local month range, follows tokens
in batches of 500 and shares list invalidation. The [day model](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/CalendarView/dayModel.ts)
orders ties by name and counts blurred items while withholding their previews.
That makes sense for cells with excerpts and pictures. A month of 50,001
entries would need at least 101 list responses at that page size. In Notes
the month should answer which day to read without requesting any excerpts.

**flomo.** The [heatmap and statistics guide](https://help.flomoapp.com/advance/notes-graph.html)
shows weeks in columns with today outlined and the filtered date highlighted.
Open the totals to reach statistics. The monthly calendar uses intensity for
frequency, shows monthly totals and leads back to a day's list when tapped.
Keep this route from overview to writing. Give the date and count in words
to assistive technology and show numbers so two adjacent values can be
distinguished without comparing shades. A capped count cannot support
flomo's monthly totals or busiest-day comparisons.

**Day One.** The [calendar guide](https://dayoneapp.com/guides/tips-and-tutorials/calendar-view-in-day-one/)
describes journal colors and optional photos. An iPhone user can look up a
date through Search and open the day. On Android, scroll or filter by another
clue and choose Open Entries. The [Web Today view](https://dayoneapp.com/guides/tips-and-tutorials/today-view/)
uses the date to jump and separates the day's entries from earlier years.
Offer direct dates and a way past long gaps together. Keep the selected
day explicit when paging through other months. Notes needs no access to
device events and never backdates writing just because an old day is open.

## Try the two Octobers

In the [Calendar example](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
use New York time. Retry the unavailable month. From December 2026,
**Earlier with notes** finds November 1. Its 21 entries need two pages.
Step back one month. October 2026 is empty. Skip back again to October
2025 and compare the 16th and 18th. The map arrived in November 2026 but
kept its October capture date. Reopening the imported memo shows both.
A later save belongs to the revision history. Omitting **Use original dates**
during [import](../../../apps/web/src/knowledge/memo-import.md#choose-what-to-keep)
would put that copy in November instead.

The fixture adds another memo on the 16th when the writer reads that day.
In the mounted Web example I saw two change to three after **Refresh list**.
I opened the map, then **Review week**. Dismissing the October 10–16 review
returned focus to the same button. The editor, selected day and month
remained intact. This exercise used a synthetic account on desktop and phone
widths, without a live database or device sync.

The [private search](../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo)
owns visibility and counts. One indexed probe per local day stops at 21.
The Web labels that lower bound **20+**. The date range follows
[device midnights](../reading-and-writing/windows-memos.md), so the last
hour on November 1 still belongs to that Sunday. A capped day cannot consume
another day's budget. Only choosing a day asks for that list.

**When the recommendation changes.** Suppose the 16th has 21 notes and the
18th has 96. Both show 20+. For finding either date and reading its notes
the calendar works. For choosing the busier workshop or reporting the exact
month total it cannot decide. Keep the source statistics for that task.
