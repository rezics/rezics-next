# Can a reader discover the transfer without the station plan?

[Current contract](../../../apps/web/src/atlas/studio.md#check-a-scene-before-publication)

**Use Worlds to rehearse a dated route through a shared history. Keep a campaign
tool with audience controls if the history itself is secret.** A city pin and a
station entrance can represent the same place. A reader can follow a train
between them and learn the time of a transfer even when the plan never opens.

## What the other tools do

The [World Anvil Chronicles guide](https://www.worldanvil.com/learn/chronicles/chronicles)
describes creating a marker, searching for it from the event editor and opening
the result in either direction. The event focuses its marker, switching maps when
necessary. The marker opens a panel of linked events. The author can edit from
an event summary. In the event’s privacy settings the author can restrict a
private event to subscriber groups. I read the indexed official guide. The live
page challenged the browser. I did not use a paid editor or test subscriber access.

The [Kanka marker guide](https://docs.kanka.io/en/latest/entries/maps/markers.html)
lets an author supply a name, a linked entry or both. A local name wins for
display. Selecting a marker can show custom text and the linked entry preview.
That separates the name on one map from what the marker represents.

I also read Kanka’s [MapMarker model at 49965475](https://github.com/owlchester/kanka/blob/49965475460d7810eedc39c8976f6677a1b42e2e/app/Models/MapMarker.php).
The model stores map, group, entity and visibility separately. Its `visible()`
rejects a group reference without a resolved group and a linked entity that
cannot resolve or is missing its child. The separate `isPubliclyVisible()`
considers marker and group visibility and checks the entity’s privacy. That
method accepts both All and Member for a visibility check. Its name alone
cannot establish what a guest endpoint returns. I inspected public documentation
and source, without a live campaign. The [license at this revision](https://github.com/owlchester/kanka/blob/49965475460d7810eedc39c8976f6677a1b42e2e/LICENSE)
contains Commons Clause v1.0 restrictions. The implementation here is independent.

## Where the operations land

| Decision | Worlds operation | What survives |
| --- | --- | --- |
| Is Old Town the same place as Main entrance? | In Studio, share progress between the two markers. Select either and preview. | An explicit location joins their histories. A nearby tram stop called Old Town stays separate. |
| Can the reader find a transfer? | Check the actual timeline at −5. Open Author review for exclusions. | The dated view limits search and reveal prompts. The author can inspect the first rule excluding each draft event. |
| Can the reader see the drawing? | Simulate losing access to the station Post. Follow the signal to the city and back. | The plan, marker names and Post link disappear together. The atlas owns the event title. A different Post still gets its own read. |
| Which edit should change? | Preview another event from the list. Dismiss to resume, or choose Edit on a specific row. | The editor tracks the event key through renames. A public link selects a version and scene. Two simultaneous events can share that link. |

This is a comparison of operations, based on the [Lantern Bay fixture](../../../apps/web/src/stories/community/authoring/lantern-transfer.ts)
and the [reader’s place history](../../../apps/web/src/atlas/reader.md#follow-one-place).
The map stays in the reader. The extra list belongs to the author because it
includes excluded titles. It would be misleading to put them in reader search
or assume an editor’s successful Post read tells us what someone else can open.
The editor cannot issue a share link for an unsaved change. Save, review the
release audience, publish the intended version and use **Share this view** there.

## A counterexample that changes the recommendation

Suppose a club must keep the driver’s identity from new members until chapter
five. A spoiler flag can hide the call from the opening timeline and the
station Post can be private. A member with the atlas release can still inspect
the authored note, or reveal the event. Giving the note a neutral title would
leave the identity in its body. Keep the identity outside that release or choose
a tool with verified event permissions. Reconsider when the publication owner
can withhold event text and references from an unauthorized reader across
current and historical reads. A cleaner preview cannot establish that property.
