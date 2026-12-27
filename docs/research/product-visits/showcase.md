# Can one author profile introduce a reading group?

[Current contract](../../../apps/web/src/accounts/public-profile/README.md#share-a-reading-list-and-a-piece-of-work)

**Use the profile for a short, public introduction.** A friend can start with the curator’s
reading order, open a particular essay and visit the curator’s own site. The first question is
which to open. Showing the latest discussion or searching the author’s posts cannot express
that choice. Keep the ordered links beside the biography and leave the activity views intact.

## From selection to a second visit

**Give the curator control of the first destination.** Linktree’s instructions for
[reordering](https://linktr.ee/help/articles/5434144-how-to-move-and-reorder-your-links) place
the decision in its Home editor. Its [visibility controls](https://linktr.ee/help/articles/5434145-how-to-hide-or-make-a-link-inactive)
keep a hidden row for later use. In REZICS, the [Profile editor](../../../apps/web/src/settings/profile.md#order-public-links)
already moves each label with its URL by keyboard or touch. A second, unpublished set would need
private storage. Use Remove to take a link off this account. Removing a recommendation leaves the
original collection and its readers alone.

**Show what the label opens.** On [a public GitHub profile](https://github.com/torvalds) I saw Linux
and GuitarPedal in the pinned group above the contribution history. Each had a name, public status,
description and activity figures. GitHub’s [pin editor guide](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/pinning-items-to-your-profile)
describes filtering by owner or name, choosing repositories and gists, arranging up to six and
saving. I visited the public page and read both products’ instructions without using an editor
account. For a title shared by several lists, a name match would be ambiguous. Start from the
actual public collection or thread address. Check the current title against that exact ID.
A curator’s recommendation alone proves neither authorship nor ownership.

**Keep a visitor’s exit legible.** LittleLink [v3.11.0](https://github.com/sethcottle/littlelink/blob/3c9162c9f8324d5e002259ed8b4b3cc377b08486/VERSION.md)
([MIT](https://github.com/sethcottle/littlelink/blob/3c9162c9f8324d5e002259ed8b4b3cc377b08486/LICENSE.md))
uses a [navigation list of anchors](https://github.com/sethcottle/littlelink/blob/3c9162c9f8324d5e002259ed8b4b3cc377b08486/index.html)
and [responsive styles](https://github.com/sethcottle/littlelink/blob/3c9162c9f8324d5e002259ed8b4b3cc377b08486/css/style.css).
Its example assigns brands, icons and new tabs in markup. Keep native links and a visible host
for the external home. A logo cannot tell two links at the same site apart. Use the normal
destination and Back so a phone reader can open the second choice from the same introduction.

## Where replacement stops

Consider a club that publishes a reading list today, announces an essay tomorrow and conceals the
essay’s existence next week. The [local example](../../../apps/web/src/stories/account/profile/showcase.stories.tsx)
models a guest losing the essay while keeping the list. A new guest check can suppress that row.
The public Account still carries the label and URL until the curator removes them. Someone who
saved the address can keep it. A requirement to retain a hidden promotion privately, or atomically
retract its reference when the work closes, reverses the recommendation. Use a product with
private staging for the former. The latter needs publication support from the record owners.

This comparison covers five deliberate choices. It leaves link analytics, branded page design,
a searchable pin inventory and third-party destination availability outside the replacement.
