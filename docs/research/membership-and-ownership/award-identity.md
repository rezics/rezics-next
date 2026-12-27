# Which award did I open?

[Current contract](../../products/personal/achievements.md#inspect-recognition)

## What the other interfaces show

[Moodle distinguishes site and course badges](https://docs.moodle.org/501/en/Badges).
Its [guidance on duplicate names](https://docs.moodle.org/501/en/Using_badges#Duplicate_badge_names)
allows two badges to share a name even within one course. The
[issued badge template](https://github.com/moodle/moodle/blob/MOODLE_501_STABLE/public/badges/templates/issued_badge.mustache#L139-L225)
puts the issue time and course, when supplied, before criteria. Version is an optional detail.
A course name answers where someone participated, but may still leave two awards to choose from.

On the public [Discourse Basic page](https://meta.discourse.org/badges/1/basic), the description
precedes recipients. The grant date stays with each recipient as the desktop grid becomes
one column on a phone. The [badge template](https://github.com/discourse/discourse/blob/main/frontend/discourse/app/templates/badges/show.gjs)
also attaches a topic and post link to a grant when it has a post number. The public example
establishes the layout. The conditional link comes from the source.

## What to keep in REZICS

- Compare a Realm's current description before checking in. Two chapters of a reading club
  may reuse the same introduction. Keep a distinguishing reference through the selection
  and its activity, including when the other choice leaves the page. Fetching every membership
  to enforce unique names would make the first choice depend on the last page.
- Compare the original earning time and version directly beside the member's display choices.
  Two definitions could qualify on the same post at the same instant. Keep a distinguishing
  key on both return controls even when a filter leaves only one visible result.
  Requiring different titles would do nothing for awards already issued.
- Keep contribution references private. [Award evidence](../../../services/kernel/src/achievement/README.md)
  can outlive a source's availability. A public recipient directory or a link guessed from
  that reference would assume access that the member history cannot establish.
