# Can two visits correct a guide without losing a page?

[Current contract](../../capabilities/zones/configuration.md#save-and-recover)

**Keep the walking club guide in Zones when its owners can review one complete
page at a time.** The organizer changes the meeting point on Home while another
visit corrects the departure on `/timetable`. The first draft still says 09:00.
Choosing the whole draft would reinstate that departure. Reloading would lose
the meeting point. Both edits belong in the guide and neither requires opening
access to anyone.

## What to borrow from a review

In [GitBook’s change request manual](https://gitbook.com/docs/collaborate/change-requests)
I looked at the Changes view and what follows review. The reviewer can limit
navigation to changed pages, step through changes and switch between inline and
split comparisons. The merge can take approved work live. An automatic merge
stops on conflict. Reverting creates another change request. Those are useful
choices for a team with a durable review queue and several reviewers. Here, a
phone already holds the author’s draft. A short list of changed pages with
expandable text fits better than two document columns. Applying a decision
should leave the ordinary audience and save controls in charge.

[MediaWiki’s edit conflict guide](https://www.mediawiki.org/wiki/Help:Edit_conflict)
covers a conflict with oneself. It distinguishes the editable current text from
the submitted copy below it. Manually transferring a wanted sentence is still
possible when a merge fails. The more interesting constraint is in
[EditPage.php in MediaWiki 1.43.0](https://github.com/wikimedia/mediawiki/blob/1.43.0/includes/editpage/EditPage.php#L2717-L2757)
([GPL-2.0-or-later](https://github.com/wikimedia/mediawiki/blob/1.43.0/COPYING)).
The merge uses the expected parent, the edit and a fresh revision, checks for
missing inputs and adopts the current parent on success. A two-way comparison
of my draft and the latest guide can show different times. It cannot establish
who changed the time. These observations come from public documentation and
source, without submitting edits to either service.

## Follow a missed save

The previous Web editor showed the cost of keeping the whole draft. In a
mounted concurrent edit, saving a site name after another visit added
`/tide-log` exposed that page as a removal. Keeping the draft carried the
removal into the next save. That warning remains useful when replacement is
deliberate.

In the [walking club examples](../../../apps/web/src/stories/zones/settings/guide-conflict.stories.tsx)
I visited the signed-in owner route through Web Storybook on desktop and at
phone width. The fixture advances a private guide before accepting a write.
The ordinary [editor session](../../../apps/web/src/features/zones/editor/model.ts)
reads the newer configuration after a failed precondition. The page review
explains these differences.

| Page | Starting version 7 | Working copy | Saved version 8 | Keep |
| --- | --- | --- | --- | --- |
| Home | Station | South entrance | Station | Draft |
| /timetable | 09:00 | 09:00 | 10:30 | Latest saved |

After applying, only Home appeared edited against version 8. I switched to
the timetable, saved privately, previewed the 10:30 departure at version 9
and returned to Home. The entrance survived. That preview used owner access.
The fixture supplies the other visit, without two production sessions or any
guest access.

The planner scans the loaded guide, at most 16 pages. Comparing the ordered
structure and text costs work proportional to the configuration size. No
per-page fetch or revision history is necessary. A successful decision copies
the reviewed pages into one new working draft. A second change before Save
still has to pass the ordinary version check. I tried that race. Version 9
moved departure to 11:00. The new review compared it to 10:30 in version 8,
which was now the base. I checked Home and saved at version 10.

## Where the recommendation breaks

Suppose the English Home paragraph changes to the south entrance and a
French editor specifies the station hall on the same page. Keeping both
strings automatically would send the groups to different places. At phone
width I could read both languages in each version, open the original and
choose a complete Home. Choosing the latest left nothing to save. To keep
parts of both, copy the wanted wording first and edit the resulting draft.
A real translation or sign-off process belongs in a tool with review history
when that evidence matters.

Even independent pages can disagree. If Home also quotes 09:00, the owner
must read both pages and correct that promise. A moved timetable, deleted
page, changed continuation or shared setting needs a structural decision.
Preserve the draft text for manual recovery and check the current guide
before editing. Page identity alone cannot prove that a new destination
still means the same thing.
