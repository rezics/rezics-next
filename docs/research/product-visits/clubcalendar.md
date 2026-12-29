# Which reading moved in my calendar?

[Current contract](../../capabilities/library/collections.md#reading-club-schedules)

Use **Reading dates** for a personal selection from one public guide. Keep a meeting
organiser if an edit needs to reach everyone. A deadline file can take someone back
to the right chapter. It cannot tell a host that everyone received the change.

## A return that tests the choice

Choose Chapters 3 and 2 of the same book for January 12, skip Chapters 4–16 and
choose Chapter 17 on a later page. Save the plan when downloading. Then bring
Chapter 2 forward to January 8, take Chapter 3 off the public schedule and expose
an interlude on January 14.

The next reading after January 12 misses the moved chapter. Comparing the guide
with only the three exported titles calls thirteen skipped readings new. Looking
up the book once collapses two decisions into one. Instead, **Compare saved plan**
checks the selected occurrences even outside the current date page. It compares
the public dates with the IDs visible in the saved range. The reader can exclude
the missing deadline, choose the interlude and keep Chapter 17. The calendar
file contains only the chosen events. Nothing in the comparison establishes
whether the missing entry was deleted, hidden or simply lost its date.

## Evidence behind the decision

| Observed public documentation or source | Decision for Lists |
| --- | --- |
| [Bookclubs calendar invitation guide](https://help.bookclubs.com/support/solutions/articles/39000029205) describes opening an emailed invitation, a host sending an update and supported clients returning an RSVP. | A public reader does none of those things. Use a file with explicit instructions to correct old events manually. |
| [StoryGraph Buddy Reads](https://roadmap.thestorygraph.com/es/changelog/buddy-reads-and-readalongs-are-now-one-) combines forums with comments. Hosts can combine date and progress, readers can open early and [co-hosts can change dates](https://roadmap.thestorygraph.com/changelog/bigger-buddy-reads-community-reads-). | Verify the stop in each edition. Leave the prompt closed on return and out of the plan and file. A date says nothing about progress. |
| Hardcover Bookclub’s [Meeting model](https://github.com/TSPARR/hardcover_bookclub/blob/3615b27c970e4a90088a0b29304b0de2afdd6811/bookclub/models.py) numbers repeated meetings within a group and book. Its [update and delete handlers](https://github.com/TSPARR/hardcover_bookclub/blob/3615b27c970e4a90088a0b29304b0de2afdd6811/bookclub/views/meeting_views.py) use the meeting primary key. [GPL-3.0](https://github.com/TSPARR/hardcover_bookclub/blob/3615b27c970e4a90088a0b29304b0de2afdd6811/LICENSE), inspected at the linked commit. | Preserve the existing guide and member pair in each UID and link. Two readings can share a book, day and chapter label. Never infer identity from the summary. |
| The Nook’s [club handler](https://github.com/laurengoldstein/the_nook/blob/9e4151e21d9aadd638fcd3fec35d4df3e94c52f6/routes/clubs.js) edits the next meeting on the club. Its [README](https://github.com/laurengoldstein/the_nook/blob/9e4151e21d9aadd638fcd3fec35d4df3e94c52f6/README.md#future-features) lists a meeting calendar as future work. No licence was evident at that revision. | A single upcoming date works as a reminder on a club page. Overwriting it would discard which of the two January readings changed. Keep independent entries. |
| [Google Calendar import](https://support.google.com/calendar/answer/37118?hl=en) asks the reader to choose a file and destination calendar on desktop. [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.6.1) gives a date-only start without an end or duration one day and specifies a [persistent UID](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.8.4.7). | Reuse the single-event writer. Dates stay local calendar days across time zones. A stable UID helps identify an event but does not prescribe how an importer handles another file. |

These are public pages and source observations. No outside club, mail delivery,
hosted calendar or reader account was exercised.

## When to keep another tool

Two readers import the same plan on separate devices. One updates it, the other
keeps the old file. Even an importer that replaces matching UIDs can leave the
withdrawn chapter in both calendars. A browser snapshot cannot reach either
calendar. If a missed change matters, use an organiser with explicit delivery
and confirmation. A link to a file does not satisfy that requirement.

## Local evidence

In the [Web fixtures](../../../apps/web/src/stories/lists/collections/lists-product.stories.tsx),
save the three readings above in **Club Programme** and return to **Revised
Programme** in the same browser. The calendar link opened Chapter 2 on January 8
with the prompt still closed. **Last Minute Change** moved the date between review
and download, requiring a second decision. In **Repeated Chapter**, the book,
chapter and day match. The short occurrence references differ. Choosing the second
and retrying a failed review kept its reference, UID and URL. In clients that
display only the event title, open the public link to distinguish those copies.

Python icalendar 7.3.3 parsed the downloaded files as independent date-only
events. In an isolated [khal](https://khal.readthedocs.io/en/latest/usage.html)
0.11.3 calendar, importing the revised file in batch mode moved only Chapter 2,
kept Chapter 17 and added the interlude. Chapter 3 remained until manual removal.
This is one local client’s behaviour with fixture data. Other clients may ignore
updates or create duplicates.
