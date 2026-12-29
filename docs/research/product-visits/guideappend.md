# Can I correct the entrance and keep a new page?

[Current contract](../../capabilities/zones/configuration.md#save-and-recover)

**Start from the newly saved private guide and carry across just the reviewed
text.** The walking club secretary corrects Home to say “South entrance” and
changes departure to 09:15. Meanwhile a second visit adds the route back
over the footbridge. Neither earlier copy contained that page. Reapplying
the old guide removes it. Discarding the draft loses both corrections.

## Recognize the addition before deciding

In [GitBook’s change request documentation](https://gitbook.com/docs/collaborate/change-requests)
I followed the description of the Changes tab. It separates additions,
modifications and deletions before a reviewer opens the detail. A reviewer
can switch between the full context and changed pages, track which ones
they have seen and work in a single column. Merging an approved request
can put it live. The useful part here is identifying *what was added* while
the current draft is still safe. A local recovery needs neither a second
approval queue nor a record that every page was viewed.

[Git 2.47.0’s merge-ort implementation](https://github.com/git/git/blob/v2.47.0/merge-ort.c#L4296-L4316)
([GPL v2](https://github.com/git/git/blob/v2.47.0/COPYING)) carries the mode
and object identity from the side that added a file. A directory/file
conflict or conflicting path can still prevent a clean result. This is a
useful distinction for guides. A unique ID can still have an address that
collides with an old alias. A path can also be reused by a new page after
deletion. These observations come from the public manual and tagged source.
I did not make a change request or modify an external repository.

## Where an extra page changes the answer

The [earlier text review](guideconflict.md) handles changes to existing
pages. The baseline Web examples exposed two separate risks. In a private
guide a move required manual recovery, while keeping a site name edit in
an advanced site would remove a newer page. Neither example established
whether a private guide with an additional page could keep both edits.

I used the signed-in [Zone editor](../../../apps/web/src/features/zones/editor/route.tsx)
with the [walking club stories](../../../apps/web/src/stories/zones/settings/guide-conflict.stories.tsx).
A fixture supplies the competing save before the ordinary revision check.
Here is what I saw with a keyboard on desktop and on the compact touch layout.

| Moment | What I could verify |
| --- | --- |
| Save against version 7 | The current private version was 8. Home and `/timetable` appeared under edits, `/walk-back` under additions. |
| Open the review | The footbridge instructions were visible in English and French. I expanded both earlier pages to compare my wording with version 7. |
| Cancel and reopen | Escape and the phone’s Cancel returned focus to Review pages. My unsaved correction remained. |
| Apply | The editor still showed private version 8. Only the two original pages appeared edited. The third page was selectable. |
| Save privately | Version 9 previewed the footbridge. I switched back through Home and the timetable, then selected French on the new page. |

The short list keeps the effect of replacing the whole guide separate from
the proposed draft. On the phone, expanding both originals pushed the
apply action off screen. Showing new text immediately and keeping original
text available on demand let me see the addition, both choices and the
action together. This was an owner preview with recorded data. It says
nothing about whether a guest can open this private guide.

## When to stop and ask for another decision

I let a further save arrive after applying the first review. Version 9
introduced `/weather`, changed the timetable to 10:30 and edited Home
in French. The next review used version 8 as its base. Choosing my Home
meant keeping the **whole** page including its previous French text. I
cancelled after making that choice. Reopening required a fresh choice.
I checked 10:30, the existing footbridge and the rain instructions before
saving at version 10. If both translations matter, copy the needed wording
before choosing a page and reconcile them in the draft.

Consider a new `/access` page that sorts before `/timetable`. The earlier
pages would no longer occupy the same positions. This review deliberately
stops there even if the author describes the operation as adding a page.
Moving the timetable to `/departures` while keeping the old alias also
required manual recovery. A newer removal must never be reversed merely
because the old draft still contains the page.

The [planner](../../../apps/web/src/features/zones/editor/guide-conflict.ts)
works on the three loaded copies of at most 16 pages, with no history or
per-page requests. The ordinary [owner read](../../../services/kernel/src/zones/resource-reads.ts)
can return a readable configuration after write permission is lost. That
read alone cannot authorize review or save. A change to unlisted also
leaves this path. The original narrower audience still blocks a save after
whole-draft reapplication until the author resolves visibility.
