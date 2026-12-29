# Can a planned film lead back to the right screening?

[Current contract](../../capabilities/library/consumption-diary.md#film-journal)

**Use Library for a private screening diary. Keep Letterboxd when the point of the visit
is to share reviews with followers.** A viewer can plan a second screening while the first
one is still in History. That makes a film's shelf state a poor substitute for the question
“Which cut did I see last September?”

## Three decisions on a film page

The Letterboxd evidence here comes from indexed official pages. The live site presented a
browser challenge. I did not sign in or perform a write.

* **Plan.** The [watchlist and lists guide](https://letterboxd.zendesk.com/hc/en-us/articles/15179261056143-What-s-the-difference-between-my-lists-and-my-watchlist)
  describes a clock control on the film or review and a poster menu. Marking watched,
  logging, reviewing or rating takes the title out of Watchlist. Visibility is configurable.
  This removes work for a one-pass queue. It would discard a plan to see another cut if a
  member rated yesterday's screening today.
* **Remember.** [Welcome](https://letterboxd.com/welcome/) distinguishes the eye on a
  poster, which adds a title to Films, from a dated log, which enters Diary.
  The [logging guide](https://letterboxd.zendesk.com/hc/en-us/articles/15178763117967-How-should-I-use-Letterboxd)
  allows a past opinion without a date. A completed title alone tells us neither how many
  screenings took place nor when.
* **Publish.** The [activity FAQ](https://letterboxd.com/faq/) describes how saving review
  text later can put an entry in followers' activity. A writer polishing a sentence in a
  private screening notebook would be surprised by that consequence. Preserve separate
  actions even when the text would be short enough for either one.

I also inspected [Yamtrack at f4180a7](https://github.com/FuzzyGrim/Yamtrack/tree/f4180a7d0a73427fd6cbff751d512192727f89a3)
([AGPL-3.0](https://github.com/FuzzyGrim/Yamtrack/blob/f4180a7d0a73427fd6cbff751d512192727f89a3/LICENSE)).
Its [media list](https://github.com/FuzzyGrim/Yamtrack/blob/f4180a7d0a73427fd6cbff751d512192727f89a3/src/app/models.py#L229-L260)
filters by user, status and search before counting rows per item and selecting the newest
matching creation. That is useful for finding a title. A search matching just one note
can suppress another viewing, so I would never interpret that count as lifetime attendance.
Its [progress handler](https://github.com/FuzzyGrim/Yamtrack/blob/f4180a7d0a73427fd6cbff751d512192727f89a3/src/app/models.py#L1007-L1025)
can set a completion time when progress reaches the provider maximum. Entering an old
ticket today illustrates why that clock cannot supply the viewer's own date. These are
source observations and inferences, independent of a deployed Yamtrack instance.

## Follow one ticket in REZICS

1. Mark the work as planned in Library. From History open **Planned films**. The
   [shelf](../../../apps/web/src/library/shelf/shelf-title-search.tsx) searches the selected
   type and state across pages. Two results named *Brazil* can have different work references.
   Inspect the work if unsure. **Viewings** opens progress for just that identity.
2. Check **Active** before starting again. **Completed** selects earlier viewings across
   periods. The [film controls](../../../apps/web/src/library/activity/progress/film-viewings.tsx)
   offer linked versions from completed sessions in this window. Search separately for a
   different version. Reusing a link copies no dates, scores or writing. A missing choice
   leaves the version unknown. Even a [single release](https://www.criterion.com/films/211)
   can contain both a director's cut and a shorter edit.
3. Start a new viewing, confirm completion on its own record and add a viewing date with
   the precision the ticket supports. This updates the session and journal separately.
   Choose whether to change the shelf status. An interrupted viewing can remain active.
   A wrong version needs a replacement record. Correcting a reaction does not.
4. Open an earlier cut by recorded time and inspect its reported date. **Edit private
   reaction** returns to that session's text. Review the changed fields, save and revisit
   the reported period or return to the filtered list. The [public log](../../../apps/web/src/library/activity/logs/logs-progress.tsx)
   requires a separate note and publication decision. Changing a private sentence leaves
   an existing public snapshot alone.

The [Web example](../../../apps/web/src/stories/library/private-data/private-diary.stories.tsx)
uses two simulated namesakes, two linked cuts, an unknown version and an unavailable one.
It does not establish catalogue coverage, upstream version accuracy or public distribution.

**Counterexample.** A club must attribute 17 admissions to the 94-minute cut and 12 to
the 143-minute cut. Both screenings link to the same disc. Even 29 complete sessions
with precise dates cannot establish that split. Keep the club's screening register until
each screening identifies an independently verified cut. A shorter title list, inferred
runtime or public review cannot resolve the ambiguity.
