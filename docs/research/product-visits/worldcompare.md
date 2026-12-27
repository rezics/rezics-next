# Did Old Town give away the spare key?

[Current contract](../../../apps/web/src/atlas/studio.md#compare-reader-views)

**Use Worlds to check the order of a reveal in one draft.** A writer can
isolate the effect of a chapter, an earlier date or a different branch, then
open the exact rule that needs attention. Keep a campaign system with verified
audience controls when the material must remain secret from another member.

## What the other products let an author check

- **World Anvil.** In the [Chronicles guide](https://www.worldanvil.com/learn/chronicles/chronicles),
  the author searches for a marker from an event. Opening the event can switch
  maps. The marker lists associated events. Event privacy includes subscriber
  groups. I read the indexed guide. The transferable idea is to check both
  directions. A clue on a station plan can also appear in the city pin's
  history. A timeline filter cannot stand in for group membership.
- **LegendKeeper.** I opened [Foundations Vol. 4](https://www.legendkeeper.com/foundations-vol-4/)
  and the [feature list](https://www.legendkeeper.com/features/). Project
  administrators can start View As from their avatar. The product describes
  both hiding pins from players and filtering them by tag. Viewing a project
  as a member asks a different question from testing chapter five. Worlds can
  simulate a missing Post, but cannot establish which drawings a particular
  member can open.
- **Kanka.** At [49965475](https://github.com/owlchester/kanka/tree/49965475460d7810eedc39c8976f6677a1b42e2e)
  I read the [marker model](https://github.com/owlchester/kanka/blob/49965475460d7810eedc39c8976f6677a1b42e2e/app/Models/MapMarker.php)
  alongside the [visibility scope](https://github.com/owlchester/kanka/blob/49965475460d7810eedc39c8976f6677a1b42e2e/app/Models/Scopes/VisibilityIDScope.php).
  The model's public visibility helper admits All and Member when checking
  a marker and its group, and separately inspects the linked entity. The
  ordinary unauthenticated web query scope restricts visibility to All.
  The helper alone would give an unreliable prediction of a guest visit.
  This is source inspection under the repository's
  [Commons Clause v1.0 condition](https://github.com/owlchester/kanka/blob/49965475460d7810eedc39c8976f6677a1b42e2e/LICENSE).
  No code was reused.
- **ArcGIS Experience Builder.** I read the [Timeline widget guide](https://doc.arcgis.com/en/experience-builder/latest/configure-widgets/timeline-widget.htm).
  An author chooses features at an instant, within a moving window or
  cumulatively. Those modes explain why comparing map pictures alone would
  miss a published clue. Worlds checks markers at the chosen instant but
  evaluates a dated event's destination at the time of the event.

These are observations of public material. I did not use a private workspace
or verify any vendor's membership enforcement.

## A rehearsal with two identical names

In the [local author fixture](../../../apps/web/src/stories/community/authoring/atlas-editor.stories.tsx),
the city and station markers both say Old Town. Both announcements are called
*The spare key* and occur five minutes before midnight. The station marker
requires chapter five. The city marker only requires the time to reach −5.

1. Open **Preview** and **Compare reader views**. The move from −6 to −5
   admits the city announcement. Its note reveals where Mira found the key.
   The station announcement remains absent. Comparing counts alone would
   give no way to choose the correct event.
2. Give **After** chapter five. Both announcements now appear as changes.
   Set **Before** to −5 as well. Only the station announcement changes with
   the chapter. Clear **Only visibility changes** and search for the key.
   The city clue already appears on both sides. This is the row to edit.
3. Compare **Markers** on both numbered sheets. A shared progress target
   joins their histories, but each marker owns a distinct rule. Editing
   the city event delays only its text. Editing the city marker can affect
   every event that uses it. Choose the smaller change if the station itself
   is already public knowledge.
4. Set the city event's chapter to five, preview again and repeat the
   same-date comparison. A new reader now misses both clues. A reader who
   reaches chapter five sees both. Manually revealing one entry in Preview
   is another path. Compare it against a fresh view before deciding to save.

This extends the [single-scene review](worlddesk.md) and leaves
[continuity checks](timeline.md) independent. A comparison uses the existing
validated definition and reads at most one additional drawing at a time.
[Reader links](../../../apps/web/src/atlas/reader.md#sharing-and-progress)
carry the released scene. Neither comparison inputs nor private exploration
records belong in that address.

## When the answer reverses

Suppose the key identifies an informant who must stay unknown to club members
until next month. Both rows can say a reveal is required while the released
notes still identify the informant. Even withdrawing a drawing would leave
the atlas text available. Keep that evidence outside the release until its
audience can read it. Reconsider only when a publication policy can withhold
the actual text, notes and references from an unauthorized viewer.
