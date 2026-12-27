# Can Mira collect a parcel while changing trains?

[Current contract](../../../apps/web/src/atlas/studio.md#follow-one-subject)

**Use Worlds for a continuity pass on one draft with recurring Subjects.** A
writer can check two accounts against each other, correct the one with the
wrong date and reopen the first scene. Keep a dedicated timeline if changing
a departure has to move other events or the evidence spans several calendars.

## Follow the evidence

The [World Anvil timeline guide](https://www.worldanvil.com/learn/timelines/timelines)
describes placing events in parallel, editing start and end dates and connecting
characters and organizations. Its [introductory lesson](https://www.worldanvil.com/learn/beginner-tutorials/get-started-timelines)
switches between a scaled view with columns and a list. The [historical event
editor](https://www.worldanvil.com/learn/timelines/events) distinguishes those
events from Chronicles. A single edit can change several timelines. An alternative
display date can mask the stored date. I read indexed official guidance. A
browser challenge blocked the live lesson. I did not use a private editor.

Aeon Timeline’s [version 2 Relationship View](https://help.aeontimeline.com/article/36-relationship-view)
places dated events in rows and entities in columns. A relationship can specify
a role such as witness. On a smaller screen a group can restrict rows while the
columns show another entity type. [Version 3 dependencies and constraints](https://help.timeline.app/article/142-dependencies-and-constraints)
go further. An author can tie dates together with an offset, see a violation and
choose whether to adjust related dates automatically. I read both help pages
directly. Those operations depend on different kinds of evidence. A link alone
establishes neither physical presence nor the minimum time between events.

Two open source implementations sharpen the distinction. I read the following
files at the named releases, without running either desktop application.

- [novelWriter 2.8 outline](https://github.com/saga-soft/novelWriter/blob/v2.8/novelwriter/gui/outline.py)
  (GPL-3.0-or-later) gets references for a selected heading and presents links.
  Double-clicking requests an edit using the document handle and heading.
  The transferable operation is returning to a precise scene after inspecting
  its context. A title shared by two scenes cannot identify that destination.
- [Gramps 6.0.0 date model](https://github.com/gramps-project/gramps/blob/v6.0.0/gramps/gen/lib/date.py)
  (GPL-2.0-or-later) distinguishes range, span and text-only modifiers, separately
  from quality. The [Gramps 5.1 manual](https://www.gramps-project.org/wiki/images/7/7b/Gramps5.1UserManual.pdf#page=120)
  gives examples of an occurrence somewhere between two dates and a posting
  lasting throughout a period. I read the indexed manual. Neither meaning
  follows from an Atlas display window.

## What the writer can move

In the [Lantern Bay example](../../../apps/web/src/stories/community/authoring/lantern-chronology.ts),
the platform clock has stopped. At −5 the ledger puts Mira at the dock. The
station entrance appears on two drawings. Mira disputes part of the story.
The events belong to an invented draft. The following decisions are mine.

| Decision | Route through Worlds | Boundary |
| --- | --- | --- |
| Which records belong together? | Edit the intended revision under **My atlases**. Select **A five-minute transfer** in **Sheets and events**. Open **Subject timeline** beside Mira. | The same event Subject ID joins all sheets. A Subject in a marker, a mention in prose and a different draft stay outside the comparison. |
| Is the jump worth checking? | Choose **Compare places** on the ledger. Step from the transfer to the driver’s account. The entrance and its alias count as one place. The dock differs on the Ferry branch. | Two readings of −5 justify looking. Equal calendar ticks need not describe the same instant. No map scale or travel time is implied. |
| Is an account missing? | Clear **Only possible conflicts**. Continue to the undated ticket on page two. Read its visible interval of −7 through −3. | That interval includes −5. Assigning that date would turn missing information into a claim. A scene with no marker also stays out of the conflict filter. |
| Which account changes? | Choose **Edit** on the ledger, inspect the dock on its sheet and compare the note with the receipt. If persuaded, set the date to −2. Return to the transfer and check again. | An editor may retain both accounts. Notes become readable with the release. Keep confidential evidence outside the atlas. |
| What reaches readers? | Preview the chosen scene. Save and review the new draft against the released version before deciding whether to publish. | An edit leaves older versions intact. A public link addresses a scene. It cannot distinguish coincident events. Reader exploration and private notes supply no evidence to the check. |

A date and a title can repeat. Four sightings of a station bell have both in
common. Two markers even share the same label and layer. Match the event number
within its sheet and the pin number within its drawing before editing. If a pin
is missing, a similar name on the map gives no reason to move the event there.

The comparison checks one existing definition. Opening a pin or comparing a
pair reads the relevant drawings under the writer’s own access. It never loads
the whole atlas of maps or infers presence from someone’s visits.
The [editor](../../../apps/web/src/atlas/studio.md#follow-one-subject) owns the
comparison and its return. The [reader review](worlddesk.md) answers a different
question about which account a reader can discover.

## When the recommendation reverses

Suppose the receipt establishes only that Mira boarded **between** −7 and −3.
The train crew place her on duty **throughout** that interval. A second witness
mentions Mira but never saw her. A single Subject field and a pair of visibility
bounds lose both the role and the distinction between those intervals. Even a
clean review at −5 cannot clear that itinerary. Keep the source records in a
tool that preserves the date semantics and roles needed for the decision.
Reconsider if the writer can supply those facts explicitly and inspect the
resulting comparisons without rewriting either account.
