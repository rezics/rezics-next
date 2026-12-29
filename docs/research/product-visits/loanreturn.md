# Which of Wednesday’s two reminders should I move?

[Current contract](../../capabilities/library/loans.md)

**Use Library → Loans → Calendar for a personal handoff to a calendar you manage.**
Two copies of one edition are due on the same day. One comes back and the second
gets another week. The household needs two recognisable events, a way to find the
old day and a decision about each event already on the phone.

## What travels with a checkout

The [LibraryThing lending announcement and replies](https://blog.librarything.com/2015/02/new-feature-lending-a-k-a-circulation/)
show where to enter a due date from the catalogue. Asked about lending three copies,
the team recommended a record for each one. A quantity could not hold three independent
loans. That was launch-era advice. Here even the copy ID alone would be wrong. If the
same paperback goes out again tonight, its new checkout deserves a new event.

The [Koha account summary](https://koha-community.org/manual/latest/en/html/opac.html#your-summary)
puts renewal under library policy. The [Koha 24.11.00 iCalendar exporter](https://github.com/Koha-Community/Koha/blob/v24.11.00/opac/opac-ics.pl#L39-L105)
([GPL-3.0-or-later](https://github.com/Koha-Community/Koha/blob/v24.11.00/opac/opac-ics.pl#L3-L16))
walks pending checkouts, passes title and barcode to a template and builds a UID
from issue ID and domain. It places overdue items on today’s calendar and treats
23:59 deadlines as all-day events. That helps someone collecting overdue books now.
It would lose the day to look up when correcting a previous download. Keep the checkout
identity here, preserve the agreed day and let the reader choose a subset and safe titles.

## What the calendar can know

[RFC 5545 on events](https://www.rfc-editor.org/rfc/rfc5545#section-3.6.1) makes the
start inclusive and the end exclusive. An event on 29 February 2028 ends at the start
of 1 March. In [ical.js 2.2.1](https://github.com/mozilla-comm/ical.js/blob/v2.2.1/lib/ical/event.js#L347-L359)
([MPL-2.0](https://github.com/mozilla-comm/ical.js/blob/v2.2.1/package.json)), the end
getter uses an explicit end or adds the duration to a copy of the start, defaulting
a date to one day. Use a date at both ends here, with a one-day duration at the
four-digit year limit. A client may have a narrower date range.

A matching [UID](https://www.rfc-editor.org/rfc/rfc5545#section-3.8.4.7) and a higher
[sequence](https://www.rfc-editor.org/rfc/rfc5545#section-3.8.7.4) can describe an extension.
The receiving calendar decides what to do. In [khal 0.11.3’s import controller](https://github.com/pimutils/khal/blob/v0.11.3/khal/controllers.py#L599-L671)
([MIT](https://github.com/pimutils/khal/blob/v0.11.3/COPYING)), a duplicate UID can
prompt for replacement or be replaced in batch mode. [Google Calendar’s instructions](https://support.google.com/calendar/answer/37118?hl=en)
ask the reader to choose the destination calendar and distinguish import from continuing
synchronisation. Those are public documentation and source observations. No patron record
or connected calendar was used.

## Repeat the visit

In the [illustrative Loans stories](../../../apps/web/src/stories/library/copies/library-loans.stories.tsx),
choose the paperback and the blue cloth copy. Compare their bindings, full identifiers
if necessary, and the short loan references beside the dates. On a phone tap the row
and review just the checked items. On a large screen scan the right-hand date column.
Keep the neutral titles on a shared calendar. An edited title can reveal what someone
is reading. The event contains the loan ID even when the optional exact link is off.

Try the later deadline story. Choose one journal, use **More** and check the cloth
copy after twenty earlier commitments. The existing owner query supplies one filtered
page per step. One focused read checks the selected copies before a local file leaves
the page. In the changed-calendar example, select both bindings and the borrowed book.
One binding has left Open and the other moved from 10 to 21 November. No partial file
should appear. Uncheck both for just the borrowed book, or refresh to drop the changed rows and choose again.
Check History before assuming a missing open loan was returned.

After an acknowledged extension, use the previous day and reference to find the old
event. Move it there or check the calendar’s replacement prompt when importing the
new file. After a return remove only that event. Keep the book’s next checkout separate.
A download cannot report who saw it or which copy of the file was imported.

**Counterexample.** A household imports Monday’s two events into three independent
calendars. On Tuesday the lender records the paperback return. On Thursday one person
imports Monday’s file again. Even a client that recognises UIDs can restore the old
reminder. If every device must lose it automatically, keep a shared calendar with a
single editor or use a circulation system with managed notices. A fresh export alone
cannot meet that requirement.
