# Can seven days of quick notes become a weekly journal?

[Current contract](../../../apps/web/src/knowledge/writing.md#journal-in-notes)

**Use Notes when the writer wants to choose the words that survive.** Someone
who wants an automatic account of a trip, attached photos, a permanent set of
links to the originals or a scheduled review still needs another workflow.

## Compare the decisions

The evidence here comes from public help and source code. A documented
mobile action does not establish that the same control exists on the web.

| Product visit | What the reference offers | Choice for Notes |
| --- | --- | --- |
| Open a day with older material | The [Memos calendar](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/CalendarView/CalendarView.tsx) has a day detail view. Its [month reader](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/CalendarView/useMonthMemos.ts) follows continuation tokens for the month. See the [MIT licence](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE) at the same revision. | Let a writer jump to an occupied day and request a seven-day range separately. An explicit next page avoids downloading a busy month just to choose two entries. |
| Decide what returns | [flomo Daily Review](https://help.flomoapp.com/advance/lucky.html) offers inclusion and exclusion by tag, time windows and a count. A widget or notification can bring back older writing. | Let the writer pick the ending day and search within the range. Keep the choices when a different query uncovers the second passage. No background resurfacing of private text. |
| Turn a selection into an entry | [Day One Multi-Entry Summary](https://dayoneapp.com/guides/labs/ai-multi-entry-summary/) documents selection and a review sheet on iOS. Android offers a group from a day view. The generated entry can refer back to its sources. The web app can read synced summaries but cannot generate one. | Make selection, preview and writing separate decisions. Put dated plain text into the ordinary editor, where the author can add a conclusion. There is no generation, permanent link or need for another reader of the journal. |
| Start another entry | [Craft Daily Notes](https://support.craft.do/en/plan-and-do/daily-notes) distinguishes applying a template once from applying it repeatedly. | Treat this week's selection as a single draft. Returning next week should never carry forward yesterday's private text automatically. |

## The entry after the first twenty

Suppose the writer returns a book at midnight on October 26 and writes a
question about an illustration on November 1. Nineteen more notes separate
them. A first-page selection misses the return. Subtracting 168 hours from
the end of November 1, 2026 in New York also misses it. The clock moved back
during the week. One memo captured a millisecond before the first midnight
must stay out, even if it was imported later.

In the [weekly review example](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
choose November 1, select the question, then choose the imported entry on
page two. The [review](../../../apps/web/src/knowledge/memo-week-review.tsx)
keeps both choices in time order. The first read fails. Retrying reveals that
the illustration question changed. Ask to review the new version. The earlier
selection remains, the new text replaces the question in the preview, and
the entry outside the interval is absent.

An existing unsaved reflection is a second counterexample. Inspecting this
week is safe, but replacing the editor would lose work. Leave the review,
finish that reflection, then choose the sources again. A successful transfer
still needs an explicit save. Exiting Journal returns to the prior archive
location. These examples use synthetic entries in a local browser. Live synchronization
and signed-in use of the other products remain unverified.
