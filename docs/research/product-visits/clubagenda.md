# Can a public reading guide run the next club discussion?

[Current contract](../../capabilities/library/collections.md#reading-club-schedules)

**Use Lists for a chapter-by-chapter reading group with an existing discussion.** A
reader can start at the guide, find the next reading day, keep one assignment in a
calendar and return to that entry. Keep a meeting service when the organiser needs
a start time, invitations or an attendance list.

## Follow one meeting

A club reads the same edition twice on Tuesday. The first discussion covers
Chapter 3, the second Chapter 2. The organiser moves only Chapter 2 to Friday.
A bookmark on the book, a link to Tuesday or a reminder containing a discussion
URL alone cannot answer both “what changed?” and “where do I go now?”

| Decision | Evidence | Choice for Lists |
| --- | --- | --- |
| Choose a session | [Bookclubs meeting setup](https://help.bookclubs.com/support/solutions/articles/39000026565-how-to-create-a-book-club-meet) puts upcoming and past meetings with RSVPs. A host chooses material, time zone, duration, place or meeting link and can notify members. | Keep material, deadline and discussion together on one placement. The first visible list page may contain only the archive. Seek from the reader’s calendar day across the public guide. |
| Distinguish repeats | Hardcover Bookclub’s [Meeting model](https://github.com/TSPARR/hardcover_bookclub/blob/3615b27c970e4a90088a0b29304b0de2afdd6811/bookclub/models.py) orders by start time and ID, indexes group and start time and numbers meetings within a group and optional book. | Tie dates by guide order and occurrence ID. A second visit to the same book can have a different stopping point, link and prompt. |
| Enter the discussion | [Are.na Connections](https://help.are.na/docs/getting-started/connections) describes following a connection between channels and hovering for a preview. | Keep the curator’s explicit connection. Use a labelled link to an existing Thread or Post. Skip a preview that might reveal an ending or require a separate read. The destination checks access. |
| Change plans | Hardcover Bookclub’s [meeting handlers](https://github.com/TSPARR/hardcover_bookclub/blob/3615b27c970e4a90088a0b29304b0de2afdd6811/bookclub/views/meeting_views.py) update a meeting by ID. Joining checks membership and meeting status before writing attendance. Its “next” handler suggests a number and title for creation. | Reopen the same guide entry after an edit. A reader’s calendar file records a deadline and a return link. Opening or downloading it cannot make an attendance decision. |

The Bookclubs and Are.na evidence comes from public help pages. No authenticated
meeting, message or connection was created. The Hardcover comparison comes from
source at the linked revision ([GPL-3.0](https://github.com/TSPARR/hardcover_bookclub/blob/3615b27c970e4a90088a0b29304b0de2afdd6811/LICENSE)).
[BookWyrm’s placements](https://github.com/bookwyrm-social/bookwyrm/blob/99ffe50c970826ea2398139cfecfe9658477e847/bookwyrm/models/list.py)
also carry notes and order, but edition uniqueness would erase the second session.
That source has [restricted terms](https://github.com/bookwyrm-social/bookwyrm/blob/99ffe50c970826ea2398139cfecfe9658477e847/LICENSE.md).
The design choices are our interpretation.

## Try to disprove the fit

In the [Web examples](../../../apps/web/src/stories/lists/collections/lists-product.stories.tsx),
open **Club Programme** and choose **Reading dates** from January 1, 2027.
The two January 12 entries follow 100 ordinary placements. Open Chapter 2, leave
its prompt closed and save the date. In **Rescheduled Chapter**, request the next
page and restart. The January 8 entry has the same address. **Withdrawn Chapter**
removes it between selection and the point read. Returning a sibling would be
a disclosure error. These are simulated service responses, separate from the
external evidence.

Now move a 19:00 London video call across a daylight-saving change with a
ten-person limit. A local deadline cannot tell an overseas participant when to
join. An imported copy can still show Tuesday after the edit. No one can tell
whether the tenth seat was taken. Keep timed scheduling and RSVPs in Bookclubs
for that club. Reconsider only with a time-zone-aware event owner, explicit
membership decisions and a reliable path for delivering changes.
